import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { browserRouteEnv } from './browser-route-env.mjs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('function parseCmpShareItems(');
const source=html.slice(start,html.indexOf('// 공유 링크는 접속한 주소',start));
function page(pathOrSearch){
  const href=pathOrSearch.startsWith('/')?`https://aptsum.kr${pathOrSearch}`:`https://aptsum.kr/${pathOrSearch}`;
  const browser=browserRouteEnv(href);
  const elements=new Map(),rows=[];
  const ctx=vm.createContext({...browser,URLSearchParams, calls:0, mode:null,
    URL_MODES:Object.keys(browser.window.APTSUM_TAB_ROUTES.modeToPath),
    modeFromURL:value=>browser.window.APTSUM_TAB_ROUTES.modeFromURL(value||browser.location.href),
    isIndividualListing:()=>browser.window.APTSUM_TAB_ROUTES.isIndividualURL(browser.location.href),
    addCmpRow(){rows.push({});},
    document:{querySelectorAll(){return rows;},getElementById(id){if(!elements.has(id))elements.set(id,{value:'',checked:false,dataset:{}});return elements.get(id);}},
    sel:{value:'11680'},regionSel:[{lawd:'11680',name:'강남구'}],
    aptsumSubscriberGate:{ready:Promise.resolve()},needsSubscriberSession:()=>false,isListingTrial:()=>false,isListingMode:m=>['listingfavorites','longpeaklisting','listingbudget','listingurgent','listingtrend','listingrise','listinggap','listingaskmap'].includes(m),
    setMode(m){ctx.mode=m;return true;}, search(){ctx.calls++;},showError(){throw Error('unexpected auth error');},
    syncListingOccupancyPills(){},syncListingTrendDirectionPills(){},syncListingFloor(){},syncListingTrendBelowPeak(on){ctx.belowPeak=on;},resetQueriedSliderDefaults(){},syncRegionPickBtn(){},restoreNewDealsRegions(){},regionSelMax:()=>25,saveRegionSel(){},renderRegionChips(){},renderPyBandMultiBtn(){},lsSet(value){ctx.restoredListingFilters=value;},listingGapSet(){},setBuildYearValue(){}
  });
  vm.runInContext(html.slice(html.indexOf('function normalizeListingOccupancy('),html.indexOf('function listingOccupancy(){'))+source,ctx);return {ctx,elements};
}
test('tab entry URLs stay idle except favorites, which must load its saved list',async()=>{
  const links=[...html.matchAll(/<a\b[^>]*>/g)].map(match=>match[0]).filter(tag=>/\bclass="tab(?:\s[^"]*)?"/.test(tag)).map(tag=>tag.match(/\bhref="([^"]+)"/)?.[1]).filter(href=>href&&href.startsWith('/')&&browserRouteEnv(`https://aptsum.kr${href}`).window.APTSUM_TAB_ROUTES.modeFromURL(`https://aptsum.kr${href}`));
  assert.equal(links.length,19,'all current main-menu analysis routes are covered');
  for(const link of links){const {ctx}=page(link);await ctx.initFromURL();const route=browserRouteEnv(`https://aptsum.kr${link}`).window.APTSUM_TAB_ROUTES;const mode=route.modeFromURL(`https://aptsum.kr${link}`);assert.equal(ctx.calls,mode==='listingfavorites'?1:0,link);assert.ok(ctx.mode);}
});
test('shared result URL restores filters and performs exactly one query',async()=>{
  for(const query of ['?m=region&r=11680&by=under10','?m=subway&rs=11680:강남구','?m=listingbudget&r=11680&lbn=1','?m=complex&r=11680&q=래미안']){
    const {ctx,elements}=page(query);await ctx.initFromURL();assert.equal(ctx.calls,1,query);
    if(query.includes('q='))assert.equal(elements.get('q').value,'래미안');
    if(query.includes('lbn='))assert.ok(!elements.get('listingBudgetNewOnly')?.checked);
  }
});

test('legacy shared real-trade URL restores at most 25 regions',async()=>{
  const rs=Array.from({length:47},(_,i)=>`${41000+i}:지역${i}`).join('|');
  const {ctx}=page('?m=region&rs='+encodeURIComponent(rs));
  await ctx.initFromURL();assert.equal(ctx.regionSel.length,25);assert.equal(ctx.calls,1);
});

test('clean aliases open the same move-up and unit-price-ranking views as their legacy query URLs',async()=>{
  const moveup=page('/move-up');
  await moveup.ctx.initFromURL();
  assert.equal(moveup.ctx.mode,'listingbudget');
  assert.equal(moveup.ctx.listingMoveUpParent,true);
  assert.equal(moveup.ctx.calls,0,'opening a tab alone must not start a search');

  const legacyMoveup=page('/naver-complex?view=upgrade');
  await legacyMoveup.ctx.initFromURL();
  assert.equal(legacyMoveup.ctx.mode,'listingbudget');
  assert.equal(legacyMoveup.ctx.listingMoveUpParent,true);

  const unitRank=page('/unit-rank');
  await unitRank.ctx.initFromURL();
  assert.equal(unitRank.ctx.mode,'region');
  assert.equal(unitRank.ctx.regionRankView,'pyprice');

  const legacyUnitRank=page('?m=region&rrv=pyprice');
  await legacyUnitRank.ctx.initFromURL();
  assert.equal(legacyUnitRank.ctx.mode,'region');
  assert.equal(legacyUnitRank.ctx.regionRankView,'pyprice');
});


test('name-only shared listing query does not introduce a zero percent rate filter',async()=>{
 const {ctx}=page('?m=listingbudget&lnq=단지&lnk=41173%7C1%7C동');
 ctx.isListingMode=()=>true;
 await ctx.initFromURL();
 assert.equal(ctx.restoredListingFilters.r0,undefined);
 assert.equal(ctx.restoredListingFilters.r1,undefined);
 assert.equal(ctx.calls,1);
});


test('shared ranking restores the price view and regional scope codes', async()=>{
  const rs='ALL:서울:서울 전체|CITYALL:성남시:성남시 전체|11680:강남구';
  const {ctx}=page('?m=region&rrv=pyprice&rs='+encodeURIComponent(rs));
  await ctx.initFromURL();
  assert.equal(ctx.regionRankView,'pyprice');
  assert.deepEqual(Array.from(ctx.regionSel, ({lawd,name})=>[lawd,name]), [
    ['ALL:서울','서울 전체'], ['CITYALL:성남시','성남시 전체'], ['11680','강남구']
  ]);
  assert.equal(ctx.calls,1);
});

test('shared listing trend applies the below-peak filter before searching', async()=>{
  const {ctx}=page('?m=listingtrend&r=11680&ltbp=1');
  ctx.search=()=>{assert.equal(ctx.belowPeak,true);ctx.calls++;};
  await ctx.initFromURL();
  assert.equal(ctx.calls,1);
});
