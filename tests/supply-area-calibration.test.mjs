import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import { applyNaverSupplyAreas,applyKBTypeSupplyPyeong,applySupplyAreaOverrides,correctPresaleSupplyAreas,supplyAreaToPy } from '../shared/supply-area-loader.mjs';
const row={apt:'단지',hh:100,exclusiveArea:194.98,supplyArea:232};
test('presale supply correction preserves raw exclusive areas when another KB type overlaps',()=>{
 const records=[
  {apt:'평촌엘프라우드',hh:497,exclusiveArea:84.97,supplyArea:110.44},
  {apt:'평촌엘프라우드',hh:12,exclusiveArea:110.57,supplyArea:149.36},
 ];
 const large={apt:'평촌 엘프라우드',umd:'비산동',area:110.4045,py:45,amt:14.7};
 assert.deepEqual(correctPresaleSupplyAreas([large],records,'41173'),[large]);
 const supply={apt:'평촌 엘프라우드',umd:'비산동',area:110.44,py:42};
 assert.deepEqual(correctPresaleSupplyAreas([supply],records,'41173'),[supply]);
 assert.equal(correctPresaleSupplyAreas([supply],[records[0]],'41173')[0].area,84.97);
 const saved=JSON.parse(readFileSync(new URL('../data/presale/41173/202407.json',import.meta.url)));
 const deals=saved.items.filter(t=>t.apt==='평촌 엘프라우드'&&t.amt===14.7&&t.ym==='202407');
 assert.equal(deals.length,2);
 assert.ok(deals.every(t=>t.area===110.4045&&t.py===45&&t.d==='31'));
});
test('runtime refreshes changed supply mappings after the five-minute cache expires',async()=>{
 const priorFetch=globalThis.fetch,priorNow=Date.now;let now=1_000,supply=232;
 try{
  Date.now=()=>now;
  globalThis.fetch=async url=>url.includes('supply-area-naver')?Response.json([{...row,supplyArea:supply}]):Response.json({items:{}});
  const items=[{apt:'단지',area:194.98,py:77}];
  assert.equal((await applySupplyAreaOverrides(items,'41173','https://refresh-calibration.test'))[0].py,70);
  supply=250;now+=299_999;
  assert.equal((await applySupplyAreaOverrides(items,'41173','https://refresh-calibration.test'))[0].py,70);
  now+=2;
  assert.equal((await applySupplyAreaOverrides(items,'41173','https://refresh-calibration.test'))[0].py,75);
 }finally{globalThis.fetch=priorFetch;Date.now=priorNow;}
});
test('parallel first lookups all receive the supply mapping data',async()=>{
 const priorFetch=globalThis.fetch;
 try{
  globalThis.fetch=async url=>{
   await new Promise(resolve=>setTimeout(resolve,5));
   return url.includes('supply-area-naver')?Response.json([{...row,supplyArea:232}]):Response.json({items:{}});
  };
  const items=[{apt:'단지',area:194.98,py:77}];
  const results=await Promise.all(Array.from({length:4},()=>applySupplyAreaOverrides(items,'41173','https://parallel-calibration.test')));
  assert.deepEqual(results.map(result=>result[0].py),[70,70,70,70]);
 }finally{globalThis.fetch=priorFetch;}
});
test('Pyeongchon Xi Persnity KB type mapping covers presale decimal precision',()=>{
 const kb=JSON.parse(readFileSync(new URL('../data/complex-type-households/41173.json',import.meta.url)));
 const trades=[{apt:'평촌자이 퍼스니티',area:53.9578,py:22},{apt:'평촌자이 퍼스니티',area:59.9833,py:25}];
 const withDong=trades.map(t=>({...t,umd:'비산동'}));
 assert.deepEqual(applyKBTypeSupplyPyeong(withDong,kb).map(t=>t.py),[21,24]);
 assert.equal(kb.items['평촌자이퍼스니티|비산동']['53'][0].supplyAreaFloor,72);
});
test('KB 타입을 유일하게 정할 수 없는 거래의 공급평은 임의로 바꾸지 않는다',()=>{
 const hill=JSON.parse(readFileSync(new URL('../data/complex-type-households/11440.json',import.meta.url)));
 const doosan=JSON.parse(readFileSync(new URL('../data/complex-type-households/11620.json',import.meta.url)));
 assert.equal(applyKBTypeSupplyPyeong([{apt:'힐스테이트마포더퍼스트',umd:'신수동',area:84.98,py:34}],hill)[0].py,34);
 assert.equal(applyKBTypeSupplyPyeong([{apt:'두산',umd:'봉천동',area:114.99,py:44}],doosan)[0].py,44);
});
test('revised Naver mapping floors supply pyeong including values just below 21',()=>{
 assert.equal(supplyAreaToPy(68.62),20);
 assert.equal(supplyAreaToPy(69.42),20);
 const records=[
  {apt:'평촌자이아이파크',hh:2737,exclusiveArea:45.5844,supplyArea:68.62},
  {apt:'평촌자이아이파크',hh:2737,exclusiveArea:49.9668,supplyArea:69.42},
 ];
 const trades=[{apt:'평촌자이아이파크',area:45.5844,py:21},{apt:'평촌자이아이파크',area:49.9668,py:21}];
 assert.deepEqual(applyNaverSupplyAreas(trades,records).map(t=>t.py),[20,20]);
});
test('Pyeongchon Raemian Prugio exclusive 59 follows the workbook supply area',()=>{
 const records=[{apt:'평촌래미안푸르지오',hh:1199,exclusiveArea:59.93,supplyArea:85.55}];
 const trades=[{apt:'평촌래미안푸르지오',area:59.93,py:26},{apt:'평촌래미안푸르지오',area:59.96,py:26}];
 assert.deepEqual(applyNaverSupplyAreas(trades,records,'41173').map(t=>t.py),[25,25]);
 assert.deepEqual(applyNaverSupplyAreas(trades,records,'41171').map(t=>t.py),[25,25]);
});
test('verified supply areas can correct large interpolation errors',()=>{
 assert.equal(applyNaverSupplyAreas([{apt:'단지',area:194.98,py:77}],[row])[0].py,70);
 assert.equal(applyNaverSupplyAreas([{apt:'단지',area:194.98,py:77,hh:101}],[row])[0].py,77);
});
test('exact exclusive areas use the matching Naver type before rounded-area fallback',()=>{
 const records=[
  {apt:'복합단지',hh:500,exclusiveArea:59.18,supplyArea:70.13},
  {apt:'복합단지',hh:500,exclusiveArea:59.20,supplyArea:76.58},
 ];
 const trades=[{apt:'복합단지',area:59.18,py:25},{apt:'복합단지',area:59.20,py:25},{apt:'복합단지',area:59.19,py:25}];
 assert.deepEqual(applyNaverSupplyAreas(trades,records).map(t=>t.py),[21,23,25]);
});
test('confirmed Naver mapping replaces an older spreadsheet supply area for the same type',()=>{
 const records=JSON.parse(readFileSync(new URL('../data/supply-area-naver/11530.json',import.meta.url)));
 const hit=records.find(r=>r.apt==='뉴홍현솔레디움'&&r.exclusiveArea===84.86);
 assert.equal(hit.supplyArea,110.54);
 assert.equal(applyNaverSupplyAreas([{apt:hit.apt,area:84.86,py:31}],[hit])[0].py,33);
 assert.equal(applyNaverSupplyAreas([{apt:hit.apt,area:84.69,py:31}],[hit])[0].py,31);
});
test('ambiguous rounded types and household conflicts preserve the existing estimate',()=>{
 const items=[{apt:'단지',area:194.98,py:77}];
 for(const rows of [[row,{...row,supplyArea:250}],[row,{...row,hh:101}],[{...row,hh:0}],[{...row,supplyArea:194}],[{...row,exclusiveArea:NaN}]])assert.equal(applyNaverSupplyAreas(items,rows)[0].py,77);
});
test('runtime uses the same calibration for split districts and tolerates absent files',async()=>{
 const prior=globalThis.fetch;
 try{globalThis.fetch=async url=>url.includes('supply-area-naver')?Response.json([row]):new Response('',{status:404});
 assert.equal((await applySupplyAreaOverrides([{apt:'단지',area:194.98,py:77}],'HS-동탄구','https://fixture-calibration.test'))[0].py,70);
 globalThis.fetch=async()=>{throw new Error('offline');};
 assert.equal((await applySupplyAreaOverrides([{apt:'단지',area:194.98,py:77}],'11680','https://fixture-offline.test'))[0].py,77);
 }finally{globalThis.fetch=prior;}
});
test('all exported Naver supply data has four fields and unique exact area keys',()=>{
 const dir=new URL('../data/supply-area-naver/',import.meta.url);
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.json'))){
  const rows=JSON.parse(readFileSync(new URL(f,dir)));const keys=new Set();
  for(const r of rows){assert.deepEqual(Object.keys(r).sort(),['apt','exclusiveArea','hh','supplyArea']);assert.ok(r.hh>0&&r.supplyArea>r.exclusiveArea);const k=r.apt+'|'+r.exclusiveArea.toFixed(2);assert.equal(keys.has(k),false,`${f} ${k}`);keys.add(k);}
 }
});

for(const kind of ['analyze','presale','rent'])test(`${kind}: actual API returns the calibrated pyeong for historical transactions`,async()=>{
 const priorFetch=globalThis.fetch;const priorKey=process.env.DATA_GO_KR_KEY;
 try{
  process.env.DATA_GO_KR_KEY='test-only';
  globalThis.fetch=async url=>{
   const path=new URL(url).pathname;
   if(path.includes('/data/supply-area-naver/'))return Response.json([{apt:'반포자이',hh:3410,exclusiveArea:194.692,supplyArea:232}]);
   if(path.includes('/data/supply-area/'))return Response.json({items:{}});
   if(path.includes(`/data/${kind}/`))return Response.json({items:[{apt:'반포자이',umd:'반포동',area:194.692,py:77,amt:50,ym:'202501'}]});
   throw Error('unexpected network path');
  };
  const {default:handler}=await import(`../netlify/functions/${kind}.mjs`);
  const response=await handler(new Request(`https://${kind}-calibration.example/api/${kind}?lawd=11650&yms=202501&v=14`));
  assert.equal(response.status,200);
  const data=await response.json();assert.deepEqual(data.failedMonths,[]);assert.equal(data.items.length,1);assert.equal(data.items[0].py,70);
 }finally{globalThis.fetch=priorFetch;if(priorKey===undefined)delete process.env.DATA_GO_KR_KEY;else process.env.DATA_GO_KR_KEY=priorKey;}
});

for(const kind of ['analyze','presale','rent'])test(`${kind}: split district live responses use the logical district calibration`,async()=>{
 const priorFetch=globalThis.fetch,priorKey=process.env.DATA_GO_KR_KEY;
 try{
  process.env.DATA_GO_KR_KEY='test-only';
  globalThis.fetch=async url=>{
   const u=new URL(url),path=u.pathname;
   if(path.includes('/data/supply-area-naver/'))return Response.json(path.includes('HS-')?[{apt:'병점역아이파크캐슬',hh:2666,exclusiveArea:59.89,supplyArea:79}]:[]);
   if(path.includes('/data/supply-area/'))return Response.json({items:{}});
   if(u.hostname.includes('apis.data.go.kr'))return new Response('<response><header><resultCode>000</resultCode></header><body><totalCount>1</totalCount><pageNo>1</pageNo><numOfRows>2000</numOfRows><items><item><aptNm>병점역아이파크캐슬</aptNm><umdNm>병점동</umdNm><excluUseAr>59.89</excluUseAr><dealAmount>70,000</dealAmount><dealYear>2026</dealYear><dealMonth>10</dealMonth><dealDay>1</dealDay><floor>10</floor><buildYear>2021</buildYear><deposit>70,000</deposit><monthlyRent>0</monthlyRent></item></items></body></response>');
   return new Response('',{status:404});
  };
  const {default:handler}=await import(`../netlify/functions/${kind}.mjs`);
  const response=await handler(new Request(`https://${kind}-split-calibration.example/api/${kind}?lawd=HS-%EB%B3%91%EC%A0%90%EA%B5%AC&yms=202610&v=15&live=1`));
  assert.equal(response.status,200);const data=await response.json();assert.ok(data.items.length>0);assert.ok(data.items.every(t=>t.py===23));
 }finally{globalThis.fetch=priorFetch;if(priorKey===undefined)delete process.env.DATA_GO_KR_KEY;else process.env.DATA_GO_KR_KEY=priorKey;}
});
test('KB 원본 평형을 별칭 단지와 실거래 소수 면적에도 적용한다',()=>{
 for(const [lawd,apt,area,py] of [['41173','평촌래미안푸르지오',97.9024,39],['11260','성원',84.91,30],['41281','햇빛주공23',59.93,25],['11410','극동',84.98,31]]){
  const records=JSON.parse(readFileSync(new URL('../data/supply-area-naver/'+lawd+'.json',import.meta.url),'utf8'));
  const kb=JSON.parse(readFileSync(new URL('../data/complex-type-households/'+lawd+'.json',import.meta.url),'utf8'));
  const umd={'41173':'비산동','11260':'신내동','41281':'행신동','11410':'홍은동'}[lawd];
  assert.equal(applyKBTypeSupplyPyeong(applyNaverSupplyAreas([{apt,umd,area,py:99}],records,lawd),kb)[0].py,py);
 }
});
