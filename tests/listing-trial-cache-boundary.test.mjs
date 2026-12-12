import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const cache=readFileSync(new URL('../assets/listing-requests.js',import.meta.url),'utf8');
function setup(fetch) {
  const c=vm.createContext({trial:false,fetch,URLSearchParams,DOMException,searchAbortController:null,
    listingTrialAllows:lawd=>lawd==='11680',currentListingTrialLabel:()=> '강남구',
    listingOccupancy:()=> 'available',listingFloor:()=> 'mid',isListingMode:m=>m==='listingbudget',mode:'region',needsSubscriberSession:()=>false,
    viewStack:[{data:{mode:'listingbudget'}},{data:{mode:'region'}}],pendingReturnView:null,
    NATIVE_REGION_CONTEXT:'context',NATIVE_REGION_RESULT:'result',readNativeRegion:()=>null});
  vm.runInContext(cache+'\nfunction isListingTrial(){return trial;}\n'+html.slice(html.indexOf('function clearPrivateListingResults('),html.indexOf('function listingGapBandLabel(')),c);
  return c;
}
test('구독 조회 결과와 체험 조회를 분리하고 다른 지역은 캐시 접근 전 차단한다',async()=>{
  let reads=0;
  const c=setup(async()=>Response.json({n:++reads}));
  for(const load of [c.fetchListings,c.fetchListingHistory]){
    c.trial=false;
    await load('11740');
    const paid=await load('11680');
    c.trial=true;
    await assert.rejects(load('11740'),e=>e.auth===true);
    assert.notEqual((await load('11680')).n,paid.n);
  }
  assert.equal(reads,6);
});
test('현재·이력은 별도 조회하며 동시 요청은 공유하고 구독 해제 뒤 늦게 온 응답은 버린다',async()=>{
  let reads=0;
  const c=setup(async()=>Response.json({n:++reads}));
  await Promise.all(Array.from({length:20},()=>c.fetchListings('11680')));
  await Promise.all(Array.from({length:20},()=>c.fetchListingHistory('11680')));
  assert.equal(reads,2);
  const old=c.fetchListings('11740');
  c.clearPrivateListingResults();
  assert.equal(c.viewStack[0].data,null);
  assert.equal(c.viewStack[1].data.mode,"region");
  await assert.rejects(old,{name:'AbortError'});
  assert.equal((await c.fetchListings('11740')).n,4);
});
test('실패 후 재조회 가능하며 단지별 조회 결과는 저장하지 않는다',async()=>{
  let reads=0;
  const c=setup(async()=>++reads===1?new Response(null,{status:401}):Response.json({n:reads}));
  await assert.rejects(c.fetchListings('11680'),e=>e.auth);
  await c.fetchListings('11680');
  for(let i=0;i<2;i++)await c.fetchListings('11680',{nid:'example'});
  assert.equal(reads,4);
});
test('실매물 캐시는 60초 이후 갱신하고 최대 24개만 보관한다',async()=>{
  let reads=0,now=0;
  const c=setup(async()=>Response.json({n:++reads}));
  c.Date={now:()=>now};
  await c.fetchListings('11680');
  now=59999;
  assert.equal((await c.fetchListings('11680')).n,1);
  now=60000;
  assert.equal((await c.fetchListings('11680')).n,2);
  for(let i=0;i<24;i++)await c.fetchListings(String(20000+i));
  assert.equal((await c.fetchListings('11680')).n,27);
});
