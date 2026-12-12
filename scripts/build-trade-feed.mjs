import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {REGIONS} from '../shared/regions.mjs';
import {recentTradeMonths} from '../shared/trade-batch-policy.mjs';
import {localSupplyTables,prepareLocalTrades} from '../shared/supply-area-loader.mjs';
import {areaToPy} from '../shared/rtms-parse.mjs';
import {householdLookup} from '../netlify/functions/hhcnt.mjs';
import '../shared/complex-identity.js';
const identity=globalThis.aptsumComplexIdentity;
const now=Date.now(), months=recentTradeMonths(73,now);
const kst=t=>new Date(t+32400000).toISOString().slice(0,10);
const day=kst(now);
const fields=['apt','umd','area','py','amt','ym','d','floor','build','direct','firstSeenAt','kind','ownership','sourceApt'];
const norm=s=>String(s||'').normalize('NFKC').replace(/\s/g,'').replace(/아파트$/,'');
function read(path){
  try{return JSON.parse(readFileSync('data/'+path+'.json','utf8'));}
  catch(e){if(e.code==='ENOENT')return null;throw e;}
}
function region(lawd){
  const shard=kind=>read(kind+'/'+lawd);
  const names=shard('naver-names')||{};
  const tables=localSupplyTables(shard('supply-area'),shard('supply-area-naver'),shard('complex-type-households'));
  const hh=householdLookup(lawd,shard('hhcnt')?.items||[],shard('hhcnt-naver'));
  const load=kind=>months.map(ym=>{
    const d=read(kind+'/'+lawd+'/'+ym);
    if(d?.ym!==ym||!Array.isArray(d.items)||d.items.some(t=>t.ym!==ym))throw Error('월 자료 누락 '+kind+' '+lawd+' '+ym);
    const rows=prepareLocalTrades(d.items.map(t=>({...t,py:areaToPy(Math.round(t.area))})),lawd,tables,kind==='presale');
    return rows.filter(t=>!(t.apt&&t.umd&&norm(t.apt)===norm(t.umd))&&(kind!=='presale'||!identity.isKnownExceptionalPresaleTrade(t,lawd,names)));
  });
  const sales=load('analyze'),presales=load('presale');
  const output={};
  for(const [mode,n] of [['newdeals',73],['newhigh',36]]){
    const merged=identity.mergeSources(sales.slice(0,n).flat(),presales.slice(0,n).flat(),names,lawd);
    const key=t=>JSON.stringify([t.apt,t.umd,Math.floor(t.area)]);
    const needed=new Set(),tops=new Map();
    for(const t of merged){
      if(mode==='newdeals'){
        const seen=Date.parse(t.firstSeenAt);
        if(Number.isFinite(seen)&&kst(seen)===day)needed.add(key(t));
      }else if(!t.direct){
        const k=key(t),prev=tops.get(k);
        if(!prev||t.amt>prev.amt||(t.amt===prev.amt&&t.ym+t.d>prev.ym+prev.d))tops.set(k,t);
      }
    }
    // 경계일은 넉넉히 포함하고 화면의 30일·7일 판정을 그대로 사용한다.
    for(const [k,t] of tops)if(Date.UTC(+t.ym.slice(0,4),+t.ym.slice(4)-1,+t.d)>=now-32*86400000)needed.add(k);
    const rows=[],households=Object.create(null);
    for(const t of merged){
      if(!needed.has(key(t)))continue;
      const id=JSON.stringify([t.apt,mode==='newdeals'?t.umd||'':'']);
      if(!(id in households))households[id]=hh(t.apt,mode==='newdeals'?t.umd:null);
      rows.push(fields.map(f=>t[f]));
    }
    output[mode]={rows,households};
  }
  return output;
}
mkdirSync('data/trade-feed',{recursive:true});
const staged=[];
for(const [province,areas] of REGIONS){
  const feeds={newdeals:{},newhigh:{}};
  for(const [,lawd] of areas){
    const result=region(lawd);
    for(const mode in feeds)feeds[mode][lawd]=result[mode];
  }
  const code=areas.find(([,id])=>/^[0-9]/.test(id))[1].slice(0,2);
  for(const [mode,regions] of Object.entries(feeds)){
    const size=code==='41'?10:areas.length;
    for(let offset=0;offset<areas.length;offset+=size){
      const file='data/trade-feed/'+mode+'-'+code+'-'+Math.floor(offset/size)+'.json';
      const part=Object.fromEntries(areas.slice(offset,offset+size).map(([,id])=>[id,regions[id]]));
      const data=JSON.stringify({version:1,generatedAt:now,day,mode,fields,regions:part});
      if(Buffer.byteLength(data)>5500000)throw Error('거래 묶음 용량 초과 '+file);
      staged.push([file,data]);console.log(province,mode,data.length);
    }
  }
}
for(const [file,data] of staged){writeFileSync(file+'.tmp',data);renameSync(file+'.tmp',file);}
