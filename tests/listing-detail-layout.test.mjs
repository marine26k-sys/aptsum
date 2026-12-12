import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const upgrade=readFileSync(new URL('../assets/listing-upgrade.js',import.meta.url),'utf8');
const evidence=upgrade.slice(upgrade.indexOf('function listingFreshness('),upgrade.indexOf('function listingUpgradePriceChartHTML('));
const context=()=>vm.createContext({esc:String,peakYmLabel:ym=>/^\d{6}$/.test(ym||'')?`${ym.slice(2,4)}.${ym.slice(4)}`:'',listingNameHTML:()=>'<span class="nm-title">가상 단지</span>',listingInfoHTML:x=>`${x.py}평 (전용 ${x.ex})`,listingTrendPeakChangeHTML:()=>'',listingTrendDate:x=>x});
test('individual rows without price history keep transaction, high, floor and heading layout',()=>{
 const c=context();vm.runInContext(html.slice(html.indexOf('function listingWithoutHistoryHTML('),html.indexOf('function individualListingTrend(')),c);
 const row=c.listingWithoutHistoryHTML({apt:'가상 단지',py:34,ex:84,ask:20,peak:22,peakYm:'202501',latestSale:{price:19.8,date:'20260915',floor:12}},0,false,'2026.10.19');
 assert.match(row,/34평 \(전용 84\)/);assert.match(row,/\(26.09\).*최신<\/span> <b>19.8억<\/b>.*\(12층\)/);assert.match(row,/\(25.01\).*전고점/);
 assert.ok(row.indexOf('최신')<row.indexOf('전고점'));assert.match(row,/직전 이력 없음/);assert.doesNotMatch(row,/보합|20260915/);
});
test('metadata moves area only in the new layout and keeps floor text unaccented',()=>{
 const c=vm.createContext({esc:String,buildAgeLabel:()=> '10년차',guShort:x=>x,listingSubwayHTML:()=>''});vm.runInContext(evidence+html.slice(html.indexOf('function listingInfoHTML('),html.indexOf('function listingHeaderHTML(')),c);
 const item={py:34,ex:84,umd:'가상동',built:'201601',hh:500,fl:'중/25'};
 const normal=c.listingInfoHTML(item,false),moved=c.listingInfoHTML(item,false,true);
 assert.match(normal,/34평 \(전용 84\)/);assert.doesNotMatch(moved,/34평|전용 84/);assert.match(moved,/가상동.*10년차.*500세대.*중\/25층/);assert.doesNotMatch(moved,/<b[^>]*>중\/25층<\/b>/);
});

test('individual header contains common building details while rows keep only their own floor',()=>{
 const c=vm.createContext({esc:String,buildAgeLabel:()=> '5년차',hdTop:()=>'',listingOccupancyLabel:()=> '입주 가능',listingFloorLabel:()=> '중층 이상',listingTrialBadgeHTML:()=>'',guShort:x=>x,listingSubwayHTML:(x,color,separator=' · ')=>x?.subwayMinutes?`<span>${separator}지하철 ${x.subwayMinutes}분</span>`:''});
 vm.runInContext(evidence+html.slice(html.indexOf('function listingInfoHTML('),html.indexOf('function listingTrendDate(')),c);
 const item={umd:'가상동',built:'202101',hh:1313,fl:'고/36',subwayMinutes:10};
 const header=c.listingHeaderHTML({individual:true,complexName:'가상 단지',complexRegion:'경기 가상시 가상동',rows:[item]},'단지 분석');
 assert.match(header,/경기 가상시 가상동/);assert.match(header,/5년차 · 1,313세대 · <span>지하철 10분<\/span>/);
 const row=c.listingInfoHTML(item,false,true,true);assert.match(row,/고\/36층/);assert.doesNotMatch(row,/가상동|5년차|1,313세대/);
 assert.doesNotMatch(c.listingInfoHTML({...item,fl:''},false,true,true),/층/);
});

test('호가 차이와 최근 거래 하락률 경계, 180일 경과, 12개월 표본 수를 구분한다',()=>{
 const c=vm.createContext({esc:String});
 vm.runInContext(evidence,c);
 const now=Date.parse('2026-12-12T01:00:00Z');
 const item={ask:9,secondAsk:10,asOf:'2026.12.11',uploadedAt:'2026-12-11T16:00:00Z'};
 const history={count12:2,latest:{price:11.25,date:'20260615'}};
 const out=c.listingEvidenceHTML(item,history,now);
 for(const label of ['10% 이상','20% 이상','180일 이상','표본 부족','2026.12.12 01:00 KST','거래 2건'])assert.ok(out.includes(label),label);
 assert.doesNotMatch(c.listingEvidenceHTML({...item,ask:9.1},{count12:3,latest:{price:11.25,date:'20260616'}},now),/확인 필요/);
 assert.doesNotMatch(c.listingEvidenceHTML({ask:9},null,now),/두 번째 호가|KST|최근 실거래/);
 assert.equal(c.listingEvidenceHTML({ask:9}),"");
});
