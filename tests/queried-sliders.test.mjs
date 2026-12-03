import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function setup(){const store=new Map(),ids=['monthsN','floorMin','risePeriodN','priceBandPeriodN','priceBandN','subwayWalkMax','buildYear'],els=Object.fromEntries(ids.map(id=>[id,{value:'12',options:[{value:'3'},{value:'12'},{value:'24'},{value:'36'},{value:'60'},{value:'0'}],querySelector:()=>({value:'12'})}]));const ls={p0:22,p1:34,q0:5,q1:12,a0:3,a1:15,h:500,h1:1800,r0:-20,r1:0},limits={ask:{min:1,max:70},py:{min:15,max:70}};const facets=Object.fromEntries(['py','ask','age','hh','rate'].map(name=>[name,{ids:[name+'Min',name+'Max']}]));for(const f of Object.values(facets))for(const id of f.ids)els[id]={min:0,max:1,disabled:true};
const c=vm.createContext({newHighPriceRange:()=>[0,100],mode:'region',newHighWeekOnly:false,pyBandMultiSel:['32-36'],listingBudgetSel:null,listingManualFacets:new Set(),localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},document:{getElementById:id=>els[id]},isListingMode:m=>m.startsWith('listing')||m==='longpeaklisting',lsGet:()=>ls,lsSavedLimits:()=>limits,listingGapBands:()=>({smallBand:20,largeBand:40}),lsHhBase:()=>100,lsPyBaseMax:()=>60,LS_PY_MIN:10,LS_PY_MAX:60,LS_AGE_MAX:40,LS_RATE_MIN:-30,LS_RATE_MAX:30,LS_FACETS:facets,setBuildYearValue:v=>{els.buildYear.value=v;},lsRestoreLimits:v=>{c.restoredLimits=v;},lsRestoreManualFacets:v=>{c.restoredManualFacets=v;},lsAlignUnadjustedToBounds(){},lsSet:v=>{c.restoredLs=v;},listingGapSet:(a,b)=>{c.gap=[a,b];}});const a=html.indexOf('function queriedSliderKey(');vm.runInContext(html.slice(a,html.indexOf('function getPyBandMultiPref(',a)),c);return {c,store,els,ls};}
test('region ranking defaults to three years and restores a selected period up to five years',()=>{
 const {c,store,els}=setup();
 assert.equal(c.analysisMonthsForMode('region','3'),'36');
 assert.equal(c.analysisMonthsForMode('region','12'),'12');
 assert.equal(c.analysisMonthsForMode('region','60'),'60');
 assert.equal(c.analysisMonthsForMode('region','72'),'36');
 assert.equal(c.analysisMonthsForMode('volume','3'),'3');
 els.monthsN.value='60';els.floorMin.value='24';els.buildYear.value='5-15';c.saveQueriedSliders();
 assert.equal(c.getQueriedSliderPref('region').selects.monthsN,'60');
 c.mode='volume';els.monthsN.value='24';c.pyBandMultiSel=['40-45'];c.saveQueriedSliders();
 c.restoreQueriedSliders('region');
 assert.equal(els.monthsN.value,'60');assert.equal(els.floorMin.value,'24');assert.equal(els.buildYear.value,'5-15');
 store.set(c.queriedSliderKey('region'),JSON.stringify({bands:['32-36'],selects:{monthsN:'3'},by:'5-15'}));
 c.restoreQueriedSliders('region');assert.equal(els.monthsN.value,'36');
 c.restoreQueriedSliders('volume');assert.equal(els.monthsN.value,'24');
 assert.equal(JSON.stringify(c.getQueriedSliderPref('region').bands),'["32-36"]');
 assert.equal(JSON.stringify(c.getQueriedSliderPref('volume').bands),'["40-45"]');
});
test('listing price, size, age, households and change rates restore with their original bounds',()=>{const {c,ls}=setup();c.mode='listingbudget';c.saveQueriedSliders();c.restoreQueriedSliders('listingbudget');assert.equal(JSON.stringify(c.restoredLs),JSON.stringify(ls));assert.equal(c.restoredLimits.ask.max,70);assert.equal(c.restoredLimits.py.max,70);c.mode='listinggap';c.saveQueriedSliders();c.restoreQueriedSliders('listinggap');assert.equal(JSON.stringify(c.gap),'[20,40]');});
test('the 1-month and 7-day new-high pills share filters and invalid storage is ignored',()=>{const {c,store}=setup();c.mode='newhigh';c.pyBandMultiSel=[];c.saveQueriedSliders();c.newHighWeekOnly=true;c.pyBandMultiSel=['20-25'];c.saveQueriedSliders();assert.equal(JSON.stringify(c.getQueriedSliderPref('newhigh').bands),'["20-25"]');c.newHighWeekOnly=false;assert.equal(JSON.stringify(c.getQueriedSliderPref('newhigh').bands),'["20-25"]');store.set(c.queriedSliderKey('region'),'{"bands":["36-20"]}');assert.equal(c.getQueriedSliderPref('region'),null);c.localStorage.getItem=()=>{throw Error('blocked');};c.localStorage.setItem=()=>{throw Error('blocked');};assert.equal(c.getQueriedSliderPref('region'),null);assert.doesNotThrow(()=>c.saveQueriedSliders());});
test('complex change starts at twelve months despite a previously saved longer comparison',()=>{
 const {c,els}=setup();c.mode='longtermrise';els.risePeriodN.value='60';els.monthsN.value='24';c.saveQueriedSliders();
 c.restoreQueriedSliders('longtermrise');assert.equal(els.risePeriodN.value,'12');assert.equal(els.monthsN.value,'24');
});

test('new-high saved price uses the range captured at query time',()=>{const {c}=setup();c.mode='newhigh';c.saveQueriedSliders([10,20]);assert.deepEqual(Array.from(c.getQueriedSliderPref('newhigh').newHighPrice),[10,20]);});
