import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { recordListingRequest, listListingUsage } from '../shared/listing-usage.mjs';
import { hasListingsAccess, handleListings } from '../netlify/functions/listings.mjs';

const now=Date.parse('2026-12-12T10:01:00Z');
function fixture(){
  const data=new Map();
  const store={
    getWithMetadata:async key=>data.has(key)?{data:structuredClone(data.get(key)),etag:'etag'}:null,
    setJSON:async(key,value)=>{data.set(key,value);return {modified:true}},
    list:async()=>({blobs:[...data.keys()].map(key=>({key}))}),
    get:async key=>data.get(key)
  };
  const hit=(did,lawd='11680',offset=0,id='test')=>recordListingRequest(store,id,{lawd,did,now:now+offset*60000,secret:'test-secret'});
  const read=async()=> (await listListingUsage(store,[],now))[0];
  return {data,hit,read};
}
test('같은 세션의 다지역 요청은 한 번으로 세고 다른 세션이 두 분 구간에 겹치면 표시한다',async()=>{
  const {data,hit,read}=fixture();
  for(const minute of [-1,0]){
    await hit('fixture-first','11680',minute);
    await hit('fixture-first','11740',minute);
  }
  assert.equal((await read()).peakSessions,1);
  await hit('fixture-second','11740',-1);
  assert.equal((await read()).suspicious,false);
  await hit('fixture-second','11740');
  const item=await read();
  assert.deepEqual(item.reasons,['세션 중복 조회']);
  assert.equal(item.overlapMinutes,2);
  assert.equal(item.lastOverlapAt,now);
  assert.equal(item.peakSessions,2);
  assert.doesNotMatch(JSON.stringify([...data.values()]),/fixture-|test-secret/);
  assert.doesNotMatch(JSON.stringify(item),/sessionMinutes|[a-f0-9]{24}/);
});
test('동일 지역 10회 경계와 48시간 밖 제외, 기록 후에도 허용',async()=>{
  const {hit,read}=fixture();
  await hit('old','11680',-2881);
  for(let i=0;i<9;i++)await hit('one');
  assert.equal((await read()).suspicious,false);
  assert.equal((await hit('one')).allowed,true);
  const result=await read();
  assert.equal(result.requests48h,10);
  assert.equal(result.repeatMinutes,1);
  assert.deepEqual(result.reasons,['동일 지역 반복']);
});
test('공용 코드에는 세션 태그를 기록하지 않는다',async()=>{
  const {hit,read,data}=fixture();
  await hit('fake','11680',0,'shared');
  assert.equal((await read()).peakSessions,0);
  assert.equal([...data.values()][0].sessionMinutes,undefined);
});
test('기존 개인·공용 권한 유지, 잘못된 세션 및 다른 상품은 거절',()=>{
  for(const scope of [undefined,'all','listings'])assert.ok(hasListingsAccess({kind:'personal',sub:{id:'x',scope}}));
  assert.ok(hasListingsAccess({kind:'shared'}));
  for(const s of [null,{}, {kind:'personal'}, {kind:'other',sub:{id:'x'}}, {kind:'personal',sub:{id:'x',scope:'other'}}])assert.equal(hasListingsAccess(s),false);
});
test('미인증 상태에서 관리자 기록·전국 검색·유료 지역 현재와 이력 접근 제한, 체험 지역 한정',async t=>{
  const old=process.env.SUBSCRIBER_SESSION_SECRET;
  process.env.SUBSCRIBER_SESSION_SECRET='test-only';
  t.after(()=>{if(old===undefined)delete process.env.SUBSCRIBER_SESSION_SECRET;else process.env.SUBSCRIBER_SESSION_SECRET=old});
  const reads=[];
  const storeFor=name=>{
    assert.equal(name,'listings');
    return {get:async key=>{reads.push(key);return null}};
  };
  const get=q=>handleListings(new Request('https://example.test/api/listings?'+q),storeFor);
  for(const q of ['usage=1','meta=1','search=example','lawd=11740','lawd=11740&trial=1&history=1']){
    const res=await get(q);
    assert.equal(res.status,401);
    assert.match(res.headers.get('cache-control'),/no-store/);
  }
  assert.equal((await get('search=example&trial=1')).status,200);
  assert.deepEqual(reads.filter(k=>k.startsWith('lawd:')),['lawd:11680']);
});
test('관리자 순위는 개인 계정 조회량 순으로 표시하며 이름을 이스케이프한다',()=>{
  const html=readFileSync(new URL('../stats.html',import.meta.url),'utf8');
  const ctx=vm.createContext({});
  vm.runInContext(html.match(/const esc = .*;/)[0]+html.slice(html.indexOf('function usageRankingHtml'),html.indexOf('function subRow(')),ctx);
  const str=ctx.usageRankingHtml(['a','b','shared','deleted'].map((accountId,i)=>({accountId,name:'<'+accountId+'>',requests48h:i+1})),new Set(['a','b']));
  assert.match(str,/1\. &lt;b&gt;/);
  assert.doesNotMatch(str,/shared|deleted|<a>/);
});
