import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../netlify/functions/listings.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export const /g,'const ').replace(/export async function /g,'async function ').replace(/export function /g,'function ').replace('export default async (request) =>','handler = async (request) =>');
function setup(authorized,trialLawd='11680',regions=[['서울',[['강남구','11680']]],['경기',[['동안구','41173']]]],admin=false){let reads=0,writes=[];const c=vm.createContext({Response,URL,process:{env:{SUBSCRIBER_SESSION_SECRET:'test'}},REGIONS:regions,ALL_LAWDS:regions.flatMap(([,items])=>items.map(([,lawd])=>lawd)),hasValidStatsSession:()=>admin,getSubscriberSession:async()=>authorized?{kind:"personal",sub:{id:"example",scope:"listings"}}:null,getStore:()=>({get:async key=>{reads++;return key==='config:trial-region'?{lawd:trialLawd}:{asOf:'2026.10.13',items:[{nid:key,apt:'같은 단지',occupancy:'available',ask:10},{apt:'같은 단지',occupancy:'tenant',ask:9},{apt:'다른 단지',ask:8}]};},setJSON:async(key,value)=>writes.push({key,value})})});vm.runInContext(source,c);return {c,reads:()=>reads,writes:()=>writes};}
test('global name search spans regions, preserves identities and filters occupancy',async()=>{const {c}=setup(true);const r=await c.handler({method:'GET',url:'https://example.test/api/listings?search=같은단지&lawd=11680'});const d=await r.json();assert.equal(d.items.length,2);assert.deepEqual(d.items.map(x=>x.lawd).sort(),['11680','41173']);assert.equal(d.items[1].gu,'경기 동안구');});
test('global lookup rejects anonymous and short or invalid occupancy queries before reading data',async()=>{for(const [auth,query,status] of [[false,'search=같은단지',401],[true,'search=가',400],[true,'search=같은단지&occupancy=bad',400]]){const {c,reads}=setup(auth);const r=await c.handler({method:'GET',url:'https://example.test/api/listings?'+query});assert.equal(r.status,status);assert.equal(reads(),0);}});

test('익명 체험 검색은 요청 지역을 무시하고 설정된 무료체험 지역만 읽는다',async()=>{
 const {c,reads}=setup(false,'41173');const r=await c.handler({method:'GET',url:'https://example.test/api/listings?search=같은단지&trial=1&lawd=11680'});
 const d=await r.json();assert.equal(r.status,200);assert.equal(d.trial,true);assert.equal(reads(),2);assert.deepEqual(d.items.map(x=>x.lawd),['41173']);
});
test('회원 쿠키가 있어도 명시적인 체험 요청은 설정된 무료체험 지역으로 제한한다',async()=>{
 const {c}=setup(true,'41173');const d=await (await c.handler({method:'GET',url:'https://example.test/api/listings?search=같은단지&trial=1'})).json();
 assert.equal(d.trial,true);assert.equal(d.items.length,1);assert.equal(d.items[0].lawd,'41173');
});
test('시 전체 무료체험 설정은 용인시 하위 구 전체를 검색하고 무료체험 지역 정보에 시 단위 이름을 표시한다',async()=>{
 const regions=[['경기',[['용인 기흥구','41463'],['용인 수지구','41465'],['화성 동탄구','HS-동탄구'],['화성 병점구','HS-병점구']]]];
 const {c,reads}=setup(false,'CITYALL:용인',regions);
 const info=await (await c.handler({method:'GET',url:'https://example.test/api/listings?trialRegion=1'})).json();
 assert.equal(info.label,'용인시 전체');assert.deepEqual(info.lawds,['41463','41465']);
 const d=await (await c.handler({method:'GET',url:'https://example.test/api/listings?search=같은단지&trial=1'})).json();
 assert.deepEqual(d.items.map(item=>item.lawd).sort(),['41463','41465']);assert.equal(reads(),4);
});
test('시 전체 무료체험은 하위 구별 API 요청을 허용하고 다른 시는 계속 차단한다',async()=>{
 const regions=[['경기',[['용인 기흥구','41463'],['용인 수지구','41465'],['화성 동탄구','HS-동탄구'],['화성 병점구','HS-병점구']]]];
 const {c}=setup(false,'CITYALL:화성',regions);
 assert.equal((await c.handler({method:'GET',url:'https://example.test/api/listings?lawd=HS-동탄구'})).status,200);
 assert.equal((await c.handler({method:'GET',url:'https://example.test/api/listings?lawd=41463'})).status,401);
});
test('관리자는 시 전체를 무료체험 지역으로 저장할 수 있고 미등록 시 토큰은 거부한다',async()=>{
 const regions=[['경기',[['용인 기흥구','41463'],['용인 수지구','41465'],['화성 동탄구','HS-동탄구'],['화성 병점구','HS-병점구']]]];
 const {c,writes}=setup(false,'11680',regions,true);
 const save=await c.handler({method:'POST',url:'https://example.test/api/listings',json:async()=>({action:'setTrialRegion',lawd:'CITYALL:화성'})});
 const saved=await save.json();assert.equal(save.status,200);assert.equal(saved.label,'화성시 전체');assert.deepEqual(saved.lawds,['HS-동탄구','HS-병점구']);
 assert.deepEqual(Array.from(writes()[0].value.lawds),['HS-동탄구','HS-병점구']);
 const invalid=await c.handler({method:'POST',url:'https://example.test/api/listings',json:async()=>({action:'setTrialRegion',lawd:'CITYALL:없는시'})});
 assert.equal(invalid.status,400);
});
test('지역·동·단지명을 공백으로 조합하고 순서를 바꿔 검색한다',()=>{
 const {c}=setup(true),item={apt:'동아아파트',umd:'성수동1가'};
 assert.equal(c.listingSearchMatch(item,'서울 성동구','성수동 동아'),true);
 assert.equal(c.listingSearchMatch(item,'서울 성동구','동아 성수동'),true);
 assert.equal(c.listingSearchMatch(item,'서울 성동구','광진구 동아'),false);
 assert.equal(c.listingSearchMatch({apt:'동아',umd:'광장동'},'서울 광진구','광진구 동아'),true);
 assert.equal(c.listingSearchMatch({apt:'평촌 래미안 푸르지오',umd:'비산동'},'경기 안양 동안구','동안구 평촌래미안'),true);
});
test('API는 지역과 단지명을 함께 검색해 해당 지역만 반환한다',async()=>{
 const {c}=setup(true);const d=await (await c.handler({method:'GET',url:'https://example.test/api/listings?search='+encodeURIComponent('동안구 같은단지')})).json();assert.equal(d.items.length,1);assert.equal(d.items[0].lawd,'41173');
});

test('단지명 중간 단어를 생략해도 입력한 글자 순서로 검색된다',()=>{
 const {c}=setup(true),item={apt:'롯데캐슬골드파크',umd:'독산동'};
 assert.equal(c.listingSearchMatch(item,'서울 금천구','롯데골드'),true);
 assert.equal(c.listingSearchMatch(item,'서울 금천구','금천구 롯데골드'),true);
 assert.equal(c.listingSearchMatch(item,'서울 금천구','롯데 골드'),true);
 assert.equal(c.listingSearchMatch(item,'서울 금천구','골드롯데'),false);
 assert.equal(c.listingSearchMatch(item,'서울 금천구','광진구 롯데골드'),false);
});

test('짧은 단지명은 떨어진 글자를 연결하지 않는다',()=>{
 const {c}=setup(true);
 assert.equal(c.listingSearchMatch({apt:'광교호반베르디움트라엘',umd:'이의동'},'경기 수원 영통구','르엘'),false);
 assert.equal(c.listingSearchMatch({apt:'잠실르엘',umd:'신천동'},'서울 송파구','르엘'),true);
 assert.equal(c.listingSearchMatch({apt:'대치르엘',umd:'대치동'},'서울 강남구','르엘'),true);
 assert.equal(c.listingSearchMatch({apt:'롯데캐슬골드파크'},'서울 금천구','롯데골드'),true);
});
