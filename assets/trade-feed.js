// 광역 조회에 필요한 거래 그룹만 묶어 전송한다. 필터와 판정은 월별 조회와 동일하다.
// 공개 거래 묶음만 보관한다. 매 조회마다 행을 다시 만들어 필터·정렬 변경을 격리한다.
const tradeFeedCache=new Map();
async function loadTradeFeed(mode,targets,regions,signal){
  const paths=new Map();
  for(const [,areas] of regions){
    const code=areas.find(([,id])=>/^[0-9]/.test(id))[1].slice(0,2);
    areas.forEach(([,id],i)=>paths.set(id,code+'-'+(code==='41'?Math.floor(i/10):0)));
  }
  const keys=[...new Set(targets.map(t=>paths.get(t.lawd)))];
  if(keys.includes(undefined))return null;
  try{
    const preview=location.hostname.startsWith('deploy-preview-');
    const day=collectedDayKST(Date.now());
    const cacheKey=JSON.stringify([day,mode,keys]);
    signal?.throwIfAborted?.();
    const cached=tradeFeedCache.get(cacheKey);
    const feeds=cached&&cached.until>Date.now()?cached.feeds:await Promise.all(keys.map(async key=>{
      const path=preview?'/data/trade-feed/'+mode+'-'+key+'.json':
        '/api/dashboard-data?kind=trade-feed-'+mode+'&lawd='+key;
      const r=await fetch(path,{signal});
      if(!r.ok)throw Error('missing');
      return r.json();
    }));
    const fields=['apt','umd','area','py','amt','ym','d','floor','build','direct','firstSeenAt','kind','ownership','sourceApt'];
    const all=new Map();
    for(const f of feeds){
      if(f.version!==1||f.mode!==mode||f.day!==day||!Number.isFinite(f.generatedAt)||
        f.generatedAt!==feeds[0].generatedAt||JSON.stringify(f.fields)!==JSON.stringify(fields))return null;
      for(const [code,region] of Object.entries(f.regions))all.set(code,region);
    }
    const rows=[],households=[];
    for(const {lawd,name} of targets){
      const part=all.get(lawd);
      if(!Array.isArray(part?.rows)||!part.households)return null;
      for(const values of part.rows){
        if(!Array.isArray(values)||values.length!==fields.length||!values[0]||!(values[2]>0)||!(values[4]>0)||!/^\d{6}$/.test(values[5]))return null;
        const item={lawd,gu:name};
        for(let i=0;i<fields.length;i++)if(values[i]!=null)item[fields[i]]=values[i];
        rows.push(item);
      }
      for(const [key,value] of Object.entries(part.households)){
        const [apt,umd]=JSON.parse(key);
        if(value?.found)households.push([lawd+'|'+apt+'|'+umd,{...value}]);
      }
    }
    signal?.throwIfAborted?.();
    if(keys.length===1&&feeds!==cached?.feeds){
      tradeFeedCache.set(cacheKey,{feeds,until:Date.now()+60000});
      if(tradeFeedCache.size>2)tradeFeedCache.delete(tradeFeedCache.keys().next().value);
    }
    return {rows,households};
  }catch(error){
    if(signal?.aborted)throw error;
    return null;
  }
}
