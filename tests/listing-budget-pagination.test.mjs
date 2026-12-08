import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function setup(n,occupancy='available'){
 const result={innerHTML:'',classList:{add(){}}};
 const d={mode:'listingbudget',rows:Array.from({length:n},(_,i)=>({ask:n-i,peak:0,apt:`item${n-i}`,py:33,area:84,ex:84}))};
 const c=vm.createContext({mode:'listingbudget',lastData:d,saveQueriedSliders(){},listingBudgetSel:'all',shortRegionLabel:()=>'',document:{getElementById:()=>result},regionMulti:()=>false,listingNameHTML:x=>x.apt,listingInfoHTML:(_x,_m,hidePyeong)=>{assert.equal(hidePyeong,true);return '';},esc:String,rkSep:()=>'',listingHeaderHTML:()=>'',listingFloorLabel:()=>'중층 이상',listingOccupancy:()=>occupancy,listingOccupancyLabel:()=>occupancy==='presale'?'분양권':'입주 가능',hint:()=>'',listingLinkLegend:()=>'',LISTING_BUDGET_MIN_HH:100});
 vm.runInContext(html.slice(html.indexOf('function listingAmountRound('),html.indexOf('function listingTrendPeakMatch(')),c);
 vm.runInContext(`const LISTING_BUDGET_BANDS=[{v:'0-11',l:'11억 미만',lo:0,hi:11},{v:'11-12',l:'11억대',lo:11,hi:12},{v:'12-13',l:'12억대',lo:12,hi:13},{v:'13-201',l:'13~201억',lo:13,hi:201},{v:'high',l:'고가',lo:201,hi:Infinity}];function listingBudgetBandOf(ask){const rounded=listingAmountRound(ask);return LISTING_BUDGET_BANDS.find(b=>rounded>=b.lo&&rounded<b.hi)||null;}function listingBudgetBandByValue(value){return LISTING_BUDGET_BANDS.find(b=>b.v===value)||null;}`,c);
 vm.runInContext(html.slice(html.indexOf('function setListingBudgetBand('),html.indexOf('function renderLongPeak(')),c);
 c.renderListingBudget(d);return {c,result,d};
}
test('budget lists all prices in ascending order and adds 100 per click',()=>{
 const {c,result,d}=setup(205,'presale');
 const count=()=>[...result.innerHTML.matchAll(/class="rk"/g)].length;
 assert.equal(count(),100);assert.ok(result.innerHTML.indexOf('item1<')<result.innerHTML.indexOf('item100<'));assert.ok(!result.innerHTML.includes('onclick="setListingBudgetBand'));
 assert.match(result.innerHTML,/33평 \(전용 84\)<\/span> 1\.0억/);
 c.showMoreListingBudget();assert.equal(count(),200);
 c.showMoreListingBudget();assert.equal(count(),205);assert.ok(!result.innerHTML.includes('id="listingBudgetMore"'));
 assert.equal(d.rows[0].ask,205);
 c.renderListingBudget(d);assert.equal(count(),100);

 c.mode='listingurgent';c.showMoreListingBudget();assert.equal(count(),100);
});
test('the public all-band sentinel includes low and high prices and can be selected again',()=>{
 const {c,result}=setup(205);
 assert.match(result.innerHTML,/전체 금액대 매물/);
 assert.ok(result.innerHTML.includes("setListingBudgetBand('all')"));
 c.setListingBudgetBand('high');
 assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,5);
 assert.ok(result.innerHTML.includes("setListingBudgetBand('all')"));
 c.setListingBudgetBand('all');c.showMoreListingBudget();c.showMoreListingBudget();
 assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,205);
});
test('100 or fewer results need no more button, including empty results',()=>{
 for(const n of [0,1,100]){const {result}=setup(n);assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,n);assert.ok(!result.innerHTML.includes('id="listingBudgetMore"'));}
});

test('금액대별 실매물은 11.95억 호가를 12.0억으로 반올림해 표시한다',()=>{
 const {c,result,d}=setup(1,'presale');d.rows[0].ask=11.95;c.renderListingBudget(d);
 assert.match(result.innerHTML,/12\.0억/);assert.doesNotMatch(result.innerHTML,/11\.9억/);
});

test('11.95억 매물은 표시 가격과 동일하게 12억대 알약에 포함한다',()=>{
 const {c,result,d}=setup(1);d.rows[0].ask=11.95;c.renderListingBudget(d);
 assert.match(result.innerHTML,/12억대 <span[^>]*>1<\/span>/);
 c.setListingBudgetBand('12-13');
 assert.match(result.innerHTML,/item1/);assert.match(result.innerHTML,/12\.0억/);
});

test('only presale omits price pills and shows all price ranges',()=>{
 const {c,result}=setup(205,'presale');
 assert.ok(!result.innerHTML.includes('onclick="setListingBudgetBand'));
 assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,100);
 c.showMoreListingBudget();c.showMoreListingBudget();
 assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,205);
 for(const occupancy of ['available','tenant'])assert.ok(setup(20,occupancy).result.innerHTML.includes('onclick="setListingBudgetBand'));
});

test('changing a regular price band resets pagination',()=>{
 const {c,result}=setup(205);
 c.showMoreListingBudget();assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,200);
 c.setListingBudgetBand('high');assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,5);
 c.setListingBudgetBand('all');assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,100);
});


test('name search and selected price ranges omit pills and include all matching price bands',()=>{
 for(const flag of ['nameSearch','askRangeSelected']){
  const {c,result,d}=setup(205);d[flag]=true;c.renderListingBudget(d);
  assert.ok(!result.innerHTML.includes('onclick="setListingBudgetBand'));
  c.showMoreListingBudget();c.showMoreListingBudget();
  assert.equal([...result.innerHTML.matchAll(/class="rk"/g)].length,205);
  d[flag]=false;c.renderListingBudget(d);
  assert.ok(result.innerHTML.includes('onclick="setListingBudgetBand'));
 }
});
