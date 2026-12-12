import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {dashboardPath} from '../netlify/functions/dashboard-data.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const fields=['apt','umd','area','py','amt','ym','d','floor','build','direct','firstSeenAt','kind','ownership','sourceApt'];
const row=['가상','가동',84,33,12,'202612','03','5',2012,0,null,null,null,'가상'];
const data={day:'2026-12-12',generatedAt:Date.parse('2026-12-12T01:00Z'),version:1,mode:'newdeals',fields,regions:{11680:{rows:[row],households:{}}}};
const regions=[['서울',[['강남구','11680'],['강동구','11740']]]];
const target={lawd:'11680',name:'강남구'};
async function load(payload,targets=[target]){
  const c=vm.createContext({location:{hostname:'aptsum.kr'},collectedDayKST:()=>data.day,
    fetch:async url=>{
      assert.equal(url,'/api/dashboard-data?kind=trade-feed-newdeals&lawd=11-0');
      return Response.json(payload);
    }});
  vm.runInContext(read('assets/trade-feed.js'),c);
  return c.loadTradeFeed('newdeals',targets,regions);
}
test('신규 거래 묶음은 선택한 구와 원본 거래 필드를 보존한다',async()=>{
  assert.equal(dashboardPath('trade-feed-newdeals','11-0'),'data/trade-feed/newdeals-11-0.json');
  const result=await load(data);
  assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].amt,12);
  assert.equal(result.rows[0].gu,'강남구');
  assert.equal(result.rows[0].lawd,'11680');
});
test('이전 날짜·잘못된 자료·누락 지역은 월별 조회로 전환하고 빈 지역은 허용한다',async()=>{
  for(const bad of [{day:'2026-12-11'},{version:0},{mode:'newhigh'},{fields:[]},{regions:{11680:{rows:[[]],households:{}}}}])
    assert.equal(await load({...data,...bad}),null);
  assert.equal(await load(data,[target,{lawd:'11740'}]),null);
  assert.equal((await load({...data,regions:{11680:{rows:[],households:{}}}})).rows.length,0);
});
test('거래 조회 일부 실패 시 이전 캐시로 전체 결과를 확정하지 않는다',async()=>{
  for(const [fn,end] of [['ensureMonths','// ── 분양권'],['ensureMonthsP','const monthCacheJ']]){
    const start=html.indexOf('async function '+fn+'(');
    const cache={A:{202612:{t:1,items:[{ym:'202612',amt:12}]}}};
    const c=vm.createContext({lsLoad(){},lsLoadP(){},lsSave(){},lsSaveP(){},monthCache:cache,monthCacheP:cache,
      lastMonthsYm:()=>['202612'],postFetch(){},postFetchP(){},fetchChunksLimited:async()=>[{chunk:['202612'],items:null}]});
    vm.runInContext(html.slice(html.indexOf('function applyMonthResults('),html.indexOf('async function fetchChunksLimited('))+html.slice(start,html.indexOf('\n}',start)+2),c);
    await assert.rejects(c[fn]('A',1,true,true),/일부 월/);
    assert.equal(cache.A['202612'].t,1);
  }
});

test('거래 묶음은 60초만 재사용하고 조회별 수정과 자정 이후 자료를 격리한다',async()=>{
  let now=0,day=data.day,calls=0;
  const c=vm.createContext({location:{hostname:'aptsum.kr'},Date:{now:()=>now},collectedDayKST:()=>day,
    fetch:async()=>{calls++;return Response.json({...data,day})}});
  vm.runInContext(read('assets/trade-feed.js'),c);
  const readFeed=()=>c.loadTradeFeed('newdeals',[target],regions);
  (await readFeed()).rows[0].amt=0;
  assert.equal((await readFeed()).rows[0].amt,12);
  assert.equal(calls,1);
  now=60000;await readFeed();assert.equal(calls,2);
  day='2026-12-13';await readFeed();assert.equal(calls,3);
});
