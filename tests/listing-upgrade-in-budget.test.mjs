import {analysisPage} from './analysis-page.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const upgrade=readFileSync(new URL('../assets/listing-upgrade.js',import.meta.url),'utf8');
const page=analysisPage;
const html=page.replace('function listingTrendChoices(',()=>upgrade+'\nfunction listingTrendChoices(');

test('평형 갭과 갈아타기는 갈아타기 메뉴 아래 두 알약으로 묶고 갈아타기를 기본 선택한다',()=>{
  assert.match(html,/id="tabLGAP" href="\/move-up"[^>]*>[\s\S]*?갈아타기<\/a>/);
  const tabs=html.slice(html.indexOf('id="listingCombinedViews"'),html.indexOf('</nav>',html.indexOf('id="listingCombinedViews"')));
  assert.match(tabs,/data-view="upgrade" href="\/move-up" aria-selected="true">갈아타기[\s\S]*data-view="listinggap" href="\/area-gap" aria-selected="false">평형 갭/);
  assert.match(html,/listingMoveUpParent=requestedMode==='listingbudget'&&\(p\.get\('view'\)==='upgrade'\|\|window\.APTSUM_TAB_ROUTES\.isMoveUpURL\(\)\)/);
  assert.match(html,/inp\.listingMoveUpParent\?'\/move-up':'\/naver-complex'/);
  assert.match(html,/m==='listinggap'\|\|\(m==='listingbudget'&&listingMoveUpParent\)/);
  assert.match(html,/m==='listinggap'\?'평형 갭':\(m==='listingbudget'&&listingMoveUpParent\?'갈아타기'/);
  assert.match(html,/#searchBox\[data-mode="listinggap"\] #listingCombinedViews,#searchBox\[data-moveup-parent="true"\] #listingCombinedViews\{display:flex\}/);
  assert.match(readFileSync(new URL('../stats.html',import.meta.url),'utf8'),/\["tabLGAP","갈아타기"\]/);
});

test('랭킹의 평당가 하위 탭은 전용 경로로 열고 이전 rrv 링크도 유지한다',()=>{
  const routes=readFileSync(new URL('../assets/tab-routes.js',import.meta.url),'utf8');
  const redirects=readFileSync(new URL('../_redirects',import.meta.url),'utf8');
  assert.match(routes,/['"]\/unit-rank['"]:\s*'region'/);
  assert.match(routes,/function isUnitPriceRankURL/);
  assert.match(html,/regionRankView=p\.get\('rrv'\)==='pyprice'\|\|window\.APTSUM_TAB_ROUTES\.isUnitPriceRankURL\(\)\?'pyprice':'complex'/);
  assert.match(html,/inp\.mode==='region'&&inp\.regionRankView==='pyprice'[\s\S]*?'\/unit-rank'/);
  assert.match(redirects,/^\/unit-rank \/index\.html 200$/m);
  assert.match(redirects,/^\/move-up \/index\.html 200$/m);
});

test('갈아타기와 평당가 랭킹 공유 링크는 조건 쿼리 대신 고유 경로를 사용한다',()=>{
  const routeSource=readFileSync(new URL('../assets/tab-routes.js',import.meta.url),'utf8');
  const routeContext=vm.createContext({URL,location:new URL('https://aptsum.kr/'),window:{}});
  vm.runInContext(routeSource,routeContext);
  const context=vm.createContext({
    URLSearchParams,
    window:routeContext.window,
    location:{pathname:'/naver-complex'},
    isIndividualListing:()=>true,
    analysisMonthsForMode:(_mode,value)=>String(value),
    isListingMode:()=>true,
    lsAskLimits:()=>({min:0,max:50}),
    lsActive:()=>false,
    lsRateActive:()=>false,
    LS_SUBWAY_ALL:60,
  });
  const start=html.indexOf('function buildShareURL(');
  const end=html.indexOf('const modeFromURL =',start);
  vm.runInContext(html.slice(start,end),context);
  assert.equal(context.buildShareURL({mode:'listingbudget',listingMoveUpParent:true,mN:'12',fM:'0'}),'/move-up');
  assert.equal(context.buildShareURL({mode:'region',regionRankView:'pyprice',mN:'36',fM:'0'}),'/unit-rank');
});

test('갈아타기 안내는 핵심 조건을 강조해 보여준다',()=>{
  assert.doesNotMatch(html,/listingUpgradeIntro|listing-upgrade-guide-flow/);
  assert.match(html,/최근 1년 평균 갭이 2억 이상이었던 비교 단지 중 현재 갭이 0\.5억 이상 줄어든 곳/);
});

test('단지 호가 화면에는 갈아타기 전환을 중복 노출하지 않는다',()=>{
  assert.doesNotMatch(html,/id="listingIndividualViews"|setListingIndividualView\(/);
  assert.match(html,/id="listingCombinedViews" class="listing-tab-pills" role="tablist"/);
  assert.match(html,/#searchBox\[data-moveup-parent="true"\] #listingCombinedViews\{display:flex\}/);
});

test('갈아타기 선택창은 현재 단지의 전용면적을 고르고 여러 비교 지역을 보여준다',()=>{
  const start=html.indexOf('function listingUpgradePanelHTML(data){');
  const end=html.indexOf('\nfunction renderListingUpgradeForm()',start);
  const source=html.slice(start,end);
  const ctx=vm.createContext({
    listingUpgradeArea:value=>Number(value)>0?Math.floor(Number(value)):null,
    UPGRADE_REGION_MAX:10,listingUpgradeAreaChoice:'84',listingUpgradeRegions:[{lawd:'11680',name:'강남구'}],
    listingNameSelected:null,esc:value=>String(value),regionScopeLabel:items=>items.map(item=>item.name).join(' · '),
    listingUpgradeLowestAsk:()=>11.9,loadListingUpgradeSellPrice:()=>null,listingUpgradeAsk:value=>`${value}억`,getListingUpgradeRegionFavorites:()=>[],
  });
  vm.runInContext(source,ctx);
  const panel=ctx.listingUpgradePanelHTML({individual:true,nameSearch:true,individualTarget:{apt:'현재 단지',region:'안양시',umd:'비산동'},rows:[{ex:59,py:25},{ex:84,py:34}]});
  assert.match(panel,/현재 단지 · 안양시 · 비산동/);
  assert.match(panel,/현재 단지 평형/);
  assert.match(panel,/34평 \(전용 84㎡\)/);
  assert.match(panel,/강남구/);
  assert.match(panel,/최대 10곳 · 1곳 선택/);
  assert.match(panel,/기준 단지/);
  assert.match(panel,/매도 예상가 입력 \(억\)/);
  assert.match(panel,/>저장<\/button>/);
  assert.match(panel,/value="lowest" checked/);
  assert.match(panel,/id="listingUpgradeSellPriceSave"[^>]*hidden/);
  assert.match(panel,/갈아타기 후보 찾기/);
  assert.doesNotMatch(panel,/과거 1년 평균 갭/);
  ctx.loadListingUpgradeSellPrice=()=>11.2;
  const savedPanel=ctx.listingUpgradePanelHTML({individual:true,nameSearch:true,individualTarget:{apt:'현재 단지',region:'안양시',umd:'비산동'},rows:[{ex:59,py:25},{ex:84,py:34}]});
  assert.match(savedPanel,/value="custom" checked/);
  assert.match(savedPanel,/value="11\.2"/);
  assert.match(savedPanel,/id="listingUpgradeSellPriceSave" onclick="listingUpgradeSaveSellPrice\(\)"\s*>저장<\/button>/);
});

test('직접 입력한 매도 예상가는 단지와 평형별로 저장하고 다시 불러온다',()=>{
  const start=html.indexOf('function listingUpgradeNameKey('),end=html.indexOf('function listingUpgradeAliases(',start);
  const values=new Map();
  const localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  const ctx=vm.createContext({localStorage,listingNameSelected:null});
  vm.runInContext(html.slice(start,end),ctx);
  const source={lawd:'41173',nid:'apt-123',apt:'기준 단지'};
  assert.equal(ctx.loadListingUpgradeSellPrice(source,59),null);
  assert.equal(ctx.saveListingUpgradeSellPriceValue(source,59,13.26),true);
  assert.equal(ctx.loadListingUpgradeSellPrice(source,59),13.3);
  assert.equal(ctx.loadListingUpgradeSellPrice(source,84),null);
  assert.equal(ctx.loadListingUpgradeSellPrice({...source,nid:'apt-456'},59),null);
});

test('갈아타기 지역 선택은 다른 탭과 같은 알약 크기를 쓰고 같은 지역을 포함해 최대 10곳을 고른다',()=>{
  assert.match(html,/id="listingCombinedViews" class="listing-tab-pills" role="tablist"/);
  assert.match(html,/\.analysis-mode-nav \[role=tab\],\.listing-tab-pills \[role=tab\]/);
  assert.match(html,/\.analysis-mode-nav \[role=tab\]\[aria-selected=true\],\.listing-tab-pills \[role=tab\]\[aria-selected=true\]/);
  assert.match(html,/const UPGRADE_REGION_MAX=10/);
  assert.match(html,/multi \? `지역 선택 \(최대 \$\{regionSelMax\(\)\}개\)` : '지역 선택'/);
  assert.match(html,/listingUpgradeRegions\.filter\(x=>x\?\.lawd&&!isAllScope\(x\.lawd\)\)/);
  assert.doesNotMatch(html,/listingUpgradeRegions\.filter\(x=>x\?\.lawd&&!isAllScope\(x\.lawd\)&&x\.lawd!==selected\.lawd\)/);

  const start=html.indexOf('function pickRegion(v){');
  const end=html.indexOf('\n}',start)+2;
  const context=vm.createContext({
    listingUpgradePickerOpen:{},mode:'listingfavorites',cmpPickerRow:null,regionSel:[],
    isAllScope:()=>false,addRegion:v=>context.regionSel.push({lawd:v}),removeRegion:()=>{},
    buildRegionPicker:()=>{},syncRegionPickBtn:()=>{},saveNativeRegionResult:()=>{},
    sel:{value:''},closeRegionPicker:()=>{context.closed=true;},
  });
  vm.runInContext(html.slice(start,end),context);
  vm.runInContext("pickRegion('41173')",context);
  assert.equal(context.regionSel[0].lawd,'41173');
  assert.equal(context.closed,undefined);
});

test('후보 단지는 이름·동과 전용면적으로 연결해 평형별로 거래를 분리한다',()=>{
  const start=html.indexOf('function listingUpgradeNameKey(');
  const end=html.indexOf('async function listingUpgradeTradeMonths(',start);
  const source=html.slice(start,end);
  const ctx=vm.createContext({
    naverNameOf:(_lawd,name)=>name==='별칭'?'후보단지':name,
  });
  vm.runInContext(source,ctx);
  const index=ctx.listingUpgradeEntityIndex('41173',[
    {apt:'후보단지',umd:'비산동',ex:84,ask:10},
    {apt:'다른평형',umd:'비산동',ex:59,ask:8},
  ],84);
  assert.ok(ctx.listingUpgradeFindEntity(index,'41173',{apt:'별칭',umd:'비산동'},84));
  assert.equal(ctx.listingUpgradeFindEntity(index,'41173',{apt:'후보단지',umd:'비산동'},59),null);
  const selectedSource=ctx.listingUpgradeEntityIndex('41173',[
    {apt:'현재단지',umd:'비산동',ex:59,ask:24},
    {apt:'현재단지',umd:'비산동',ex:84,ask:38},
  ],59);
  assert.equal(selectedSource.entities.size,1);
  assert.ok(ctx.listingUpgradeFindEntity(selectedSource,'41173',{apt:'현재단지',umd:'비산동',ex:59}));
  assert.equal(ctx.listingUpgradeFindEntity(selectedSource,'41173',{apt:'현재단지',umd:'비산동',ex:84}),null);
  const anyArea=ctx.listingUpgradeEntityIndex('41173',[
    {apt:'후보단지',umd:'비산동',ex:84,ask:12},
    {apt:'후보단지',umd:'비산동',ex:59,ask:9},
  ]);
  assert.equal(anyArea.entities.size,2);
  assert.equal(anyArea.entities.get(ctx.listingUpgradeFindEntity(anyArea,'41173',{apt:'후보단지',umd:'비산동',ex:84})).ask,12);
  assert.equal(anyArea.entities.get(ctx.listingUpgradeFindEntity(anyArea,'41173',{apt:'후보단지',umd:'비산동',ex:59})).ask,9);
  assert.notEqual(ctx.listingUpgradeFindEntity(anyArea,'41173',{apt:'후보단지',umd:'비산동',ex:84}),ctx.listingUpgradeFindEntity(anyArea,'41173',{apt:'후보단지',umd:'비산동',ex:59}));
  assert.doesNotMatch(source,/tier-map|listingUpgradeTier|급지/);
});

test('후보 조건은 최근 1년 월평균 가격차 2억 이상이며 현재 격차가 더 좁아진 조합이다',()=>{
  const start=html.indexOf('async function searchListingUpgradeFromIndividual(){');
  const end=html.indexOf('\nfunction ',start+10);
  const source=html.slice(start,end);
  assert.match(source,/averageGap<2/);
  assert.match(source,/if\(Number\(candidate\.ask\)<=sourceSellPrice\)continue/);
  assert.match(source,/listingUpgradeNarrowingEligible\(narrowed\)/);
  assert.match(source,/floorScope:'mid'/);
  assert.match(source,/compareOneYearAverageGap\(\[\{monthly:sourceMonthly\},\{monthly:targetMonthly\}\]\)/);
  assert.doesNotMatch(source,/Number\(trade\.floor\)===1/);
  assert.match(source,/lastMonthsYm\(73\)/);
  assert.match(source,/listingUpgradeMonthlySeries\(key,monthKeys,historyMonthKeys,monthlyByEntity\)/);
  assert.match(source,/listingUpgradeEntityIndex\(target\.lawd,items\)/);
  const tradeMonths=html.slice(html.indexOf('async function listingUpgradeTradeMonths('),html.indexOf('\nfunction listingUpgradePanelHTML('));
  assert.match(tradeMonths,/mergeTradeAndPresaleForRanking\(saleItems,presaleItems,lawd\)/);
  assert.doesNotMatch(source,/공통 거래/);
});

test('거래 자료 요청 실패를 무거래 달로 오인하지 않는다',async()=>{
  const start=html.indexOf('async function listingUpgradeTradeMonths('),end=html.indexOf('\nfunction listingUpgradePanelHTML(',start);
  const source=html.slice(start,end);
  const makeContext=fetch=>vm.createContext({listingUpgradeCache:{history:new Map()},searchAbortController:null,encodeURIComponent,fetch,mergeTradeAndPresaleForRanking:(sale,presale)=>[...sale,...presale]});
  const notFound=makeContext(async()=>({status:404,ok:false}));
  vm.runInContext(source,notFound);
  const empty=await notFound.listingUpgradeTradeMonths('41173',['202612']);
  assert.deepEqual(Array.from(empty[0].items),[]);
  const unavailable=makeContext(async url=>url.includes('/analyze/')?({status:503,ok:false}):({status:404,ok:false}));
  vm.runInContext(source,unavailable);
  await assert.rejects(unavailable.listingUpgradeTradeMonths('41173',['202612']),/실거래 월 자료를 불러오지 못했습니다/);
  const networkFailure=makeContext(async()=>{throw new Error('network unavailable');});
  vm.runInContext(source,networkFailure);
  await assert.rejects(networkFailure.listingUpgradeTradeMonths('41173',['202612']),/network unavailable/);
});

test('갈아타기 결과는 실제 갭 축소가 0.5억 이상인 단지만 포함한다',()=>{
  const start=html.indexOf('function listingUpgradeNarrowingEligible(');
  const end=html.indexOf('\nfunction renderListingUpgrade(',start);
  const ctx=vm.createContext({});
  vm.runInContext(html.slice(start,end),ctx);
  assert.equal(ctx.listingUpgradeNarrowingEligible(0.49),false);
  assert.equal(ctx.listingUpgradeNarrowingEligible(0.5),true);
  assert.equal(ctx.listingUpgradeNarrowingEligible(0.7),true);
  assert.equal(ctx.listingUpgradeNarrowingEligible(Number.NaN),false);
});

test('거래가 없는 달은 직전 월평균 시세를 이어 과거 1년 평균 갭을 계산한다',()=>{
  const start=html.indexOf('function listingUpgradeMonthlySeries(');
  const end=html.indexOf('\nasync function listingUpgradeTradeMonths(',start);
  const ctx=vm.createContext({R1:x=>Math.round(x*10)/10,avgA:items=>items.length?items.reduce((sum,item)=>sum+item.amt,0)/items.length:null,ymLabel:ym=>`${ym.slice(2,4)}.${ym.slice(4)}`,priceHistoryMonths:(_trades,months)=>months,fillMonthlyChartGaps:(actual,months)=>{const values=new Map(actual.map(item=>[item.ym,item]));let previous=null;return months.flatMap(ym=>{const key=`${ym.slice(2,4)}.${ym.slice(4)}`,item=values.get(key);if(item){previous=item;return [item];}return previous?[{ym:key,avg:previous.avg,n:0,carriedFrom:previous.ym}]:[];});},markOutliers:trades=>trades.filter(item=>!item.direct)});
  vm.runInContext(html.slice(start,end),ctx);
  const history=['202512','202601','202602','202603','202604'];
  const months=history.slice(1);
  const monthly=new Map([
    ['source',[{ym:'202601',d:15,amt:10},{ym:'202603',d:15,amt:12}]],
    ['target',[{ym:'202601',d:15,amt:14},{ym:'202603',d:15,amt:15}]],
  ]);
  const source=ctx.listingUpgradeMonthlySeries('source',months,history,monthly);
  const target=ctx.listingUpgradeMonthlySeries('target',months,history,monthly);
  assert.deepEqual(Array.from(source,point=>point.avg),[10,10,12,12]);
  assert.deepEqual(Array.from(target,point=>point.avg),[14,14,15,15]);
});

test('갈아타기 월평균 그래프와 갭 계산은 단지 분석처럼 1층 거래를 제외한다',()=>{
  const start=html.indexOf('function listingUpgradeMonthlySeries('),end=html.indexOf('\nfunction listingUpgradeActualThreeYearPeak(',start);
  const ctx=vm.createContext({
    Date,R1:x=>Math.round(x*10)/10,avgA:items=>items.reduce((sum,item)=>sum+item.amt,0)/items.length,
    ymLabel:ym=>`${ym.slice(2,4)}.${ym.slice(4)}`,priceHistoryMonths:(_trades,history)=>history,
    fillMonthlyChartGaps:(actual,history)=>{const values=new Map(actual.map(item=>[item.ym,item]));let previous=null;return history.flatMap(ym=>{const label=`${ym.slice(2,4)}.${ym.slice(4)}`,point=values.get(label);if(point){previous=point;return [point];}return previous?[{ym:label,avg:previous.avg,n:0,carriedFrom:previous.ym}]:[];});},
    markOutliers:trades=>trades.filter(trade=>!trade.direct),
  });
  vm.runInContext(html.slice(start,end),ctx);
  const months=['202601','202602'],trades=new Map([
    ['source',[{ym:'202601',d:10,amt:50,floor:'1'},{ym:'202601',d:12,amt:10,floor:'2'},{ym:'202602',d:10,amt:60,floor:'1'},{ym:'202602',d:12,amt:12,floor:'2'}]],
  ]);
  const series=ctx.listingUpgradeMonthlySeries('source',months,months,trades);
  assert.deepEqual(Array.from(series,point=>point.avg),[10,12]);
  assert.deepEqual(Array.from(series,point=>point.n),[1,1]);
});

test('갈아타기 평균 갭은 단지 비교와 동일한 12개월 계산이며 다른 평형을 섞지 않는다',()=>{
  const identityStart=html.indexOf('function listingUpgradeNameKey('),identityEnd=html.indexOf('\nfunction listingUpgradeMonthlySeries(',identityStart);
  const seriesStart=html.indexOf('function listingUpgradeMonthlySeries('),seriesEnd=html.indexOf('\nasync function listingUpgradeTradeMonths(',seriesStart);
  const compareStart=html.indexOf('function listingUpgradeMonthlyPrices('),compareEnd=html.indexOf('function listingUpgradePriceChartHTML(',compareStart);
  const months=Array.from({length:13},(_,index)=>{const date=new Date(Date.now()+9*3600000);date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()-12+index);return date.toISOString().slice(0,7).replace('-','');});
  const ctx=vm.createContext({
    naverNameOf:(_lawd,name)=>name,R1:x=>Math.round(x*10)/10,avgA:items=>items.length?items.reduce((sum,item)=>sum+item.amt,0)/items.length:null,
    ymLabel:ym=>`${ym.slice(2,4)}.${ym.slice(4)}`,priceHistoryMonths:(_trades,history)=>history,
    fillMonthlyChartGaps:(actual,history)=>{const byMonth=new Map(actual.map(item=>[item.ym,item]));let previous=null;return history.flatMap(ym=>{const label=`${ym.slice(2,4)}.${ym.slice(4)}`,point=byMonth.get(label);if(point){previous=point;return [{...point}];}return previous?[{ym:label,avg:previous.avg,n:0}]:[];});},
    markOutliers:trades=>trades.filter(trade=>!trade.direct),
  });
  vm.runInContext(html.slice(identityStart,identityEnd)+html.slice(seriesStart,seriesEnd)+html.slice(compareStart,compareEnd),ctx);
  const listings=ctx.listingUpgradeEntityIndex('11170',[
    {apt:'한남더힐',umd:'한남동',ex:59.99,ask:39.4},
    {apt:'한남더힐',umd:'한남동',ex:244.98,ask:100},
  ]);
  const sourceKey='source',smallKey=ctx.listingUpgradeFindEntity(listings,'11170',{apt:'한남더힐',umd:'한남동',ex:59.99}),largeKey=ctx.listingUpgradeFindEntity(listings,'11170',{apt:'한남더힐',umd:'한남동',ex:244.98});
  const trades=new Map([
    [sourceKey,months.slice(1).map(ym=>({ym,d:'15',amt:24.8,area:59.99,apt:'올림픽파크포레온',umd:'둔촌동'}))],
    [smallKey,months.slice(1).map(ym=>({ym,d:'15',amt:38.3,area:59.99,apt:'한남더힐',umd:'한남동'}))],
    [largeKey,months.slice(1).map(ym=>({ym,d:'15',amt:100,area:244.98,apt:'한남더힐',umd:'한남동'}))],
  ]);
  const sourceSeries=ctx.listingUpgradeMonthlySeries(sourceKey,months.slice(-12),months,trades);
  const smallSeries=ctx.listingUpgradeMonthlySeries(smallKey,months.slice(-12),months,trades);
  const largeSeries=ctx.listingUpgradeMonthlySeries(largeKey,months.slice(-12),months,trades);
  assert.ok(Math.abs(ctx.compareOneYearAverageGap([{monthly:sourceSeries},{monthly:smallSeries}])-13.5)<1e-9);
  assert.ok(Math.abs(ctx.compareOneYearAverageGap([{monthly:sourceSeries},{monthly:largeSeries}])-75.2)<1e-9);
  assert.equal(sourceSeries.length,12);
});

test('갈아타기 펼친 그래프 위 참고란은 최근 3년 실제 최고 거래가와 현재 최저 호가 변동률을 표시한다',()=>{
  const start=html.indexOf('function listingUpgradePriceChartHTML('),end=html.indexOf('\nfunction renderListingUpgrade(',start);
  const ctx=vm.createContext({esc:String,listingUpgradePrice:value=>`${Number(value).toFixed(1)}억`});
  vm.runInContext(html.slice(start,end),ctx);
  const prices=Array.from({length:12},(_,index)=>({ym:`26.${String(index+1).padStart(2,'0')}`,source:10+index*.2,target:14+Math.min(index,8)*.125,gap:4}));
  prices[11].source=10.8;prices[11].target=15;
  const peaks={source:{price:15,ym:'24.03'},target:{price:20,ym:'23.11'}};
  const render=ask=>ctx.listingUpgradePriceChartHTML(prices,'기준 단지','후보 단지',peaks,4.5,ask);
  const chart=render(18);
  assert.match(ctx.listingUpgradePriceChartHTML(prices,"기준","아크로리버파크",{target:{price:95,ym:"25.07"}},84.5,50),/▼47%.*현재 최저 호가 <b>50\.0억/);
  assert.match(render(22),/▲10%/);
  assert.match(render(20),/보합 0%/);
  for(const ask of [null,undefined,0])assert.doesNotMatch(render(ask),/mup-chart-change/);
  assert.match(html,/row\.actualPeaks,row\.averageGap,row\.target\.ask\)/);
  assert.match(chart,/mup-gap-chart-summary/);
  assert.match(chart,/후보 단지[\s\S]*최근 3년 실거래 전고점 <b>20\.0억<\/b> \(23\.11\)[\s\S]*전고점 대비 매물가격 변동률 <b class="mup-chart-change down">▼10%<\/b> · 현재 최저 호가 <b>18\.0억<\/b>/);
  assert.match(chart,/style="color:#102B3A"/);
  assert.match(chart,/stroke="#102B3A"/);
  assert.doesNotMatch(chart,/color:#E52E2E|stroke="#E52E2E"/);
  const summary=chart.match(/<div class="mup-gap-chart-summary"[^>]*>([\s\S]*?)<\/div><svg/)[1];
  assert.doesNotMatch(summary,/기준 단지/);
  assert.match(summary,/후보 단지/);
  assert.ok(chart.indexOf('mup-gap-chart-summary')<chart.indexOf('<svg'));
  assert.match(chart,/최근 3년간 실제 신고된 거래 중 최고가/);
  assert.doesNotMatch(chart,/전고점은 최근 12개월 월평균 최고가/);
});

test('최근 3년 실제 전고점은 직거래·저가 이상치와 기간 밖 거래를 제외한 최고 실거래다',()=>{
  const start=html.indexOf('function listingUpgradeActualThreeYearPeak('),end=html.indexOf('\nasync function listingUpgradeTradeMonths(',start);
  const ctx=vm.createContext({
    Date,ymLabel:ym=>`${ym.slice(2,4)}.${ym.slice(4)}`,priceHistoryMonths:(_trades,months)=>months,
    markOutliers:trades=>trades.filter(trade=>!trade.direct&&!trade.ex),
  });
  vm.runInContext(html.slice(start,end),ctx);
  const history=Array.from({length:73},(_,index)=>{const date=new Date(Date.now()+9*3600000);date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()-72+index);return date.toISOString().slice(0,7).replace('-','');});
  const recent=history.slice(-36),trades=new Map([['apt',[
    {ym:recent[2],d:10,amt:17},{ym:recent[10],d:10,amt:20},{ym:recent[11],d:10,amt:18,direct:true},
    {ym:recent[14],d:10,amt:16,ex:'저가'},{ym:history[history.length-37],d:10,amt:30},
  ]]]);
  const peak=ctx.listingUpgradeActualThreeYearPeak('apt',history,trades);
  assert.equal(peak.count12,0);
  assert.deepEqual({...peak.latest},{price:20,date:recent[10]+'10'});
  assert.deepEqual({price:peak.price,ym:peak.ym},{price:20,ym:`${recent[10].slice(2,4)}.${recent[10].slice(4)}`});
});

test('갈아타기 결과는 축소 폭순 단지 목록과 현재 매물 가격을 보여준다',()=>{
  const start=html.indexOf('function listingUpgradePrice(');
  const end=html.indexOf('\nasync function searchListingUpgradeFromIndividual()',start);
  const source=html.slice(start,end);
  const output={innerHTML:''};
  const ctx=vm.createContext({
    listingNameHTML:item=>item.apt,
    listingLinkLegend:()=>'<div>단지명 옆 아이콘을 누르면 네이버 실매물 바로 보기</div>',
    listingUpgradeAskRange:null,
    esc:value=>String(value),
    document:{getElementById:()=>output},
  });
  vm.runInContext(source,ctx);
  ctx.renderListingUpgrade({source:{apt:'현재 단지',area:84,py:34,ask:9.2},rows:[{
    target:{apt:'후보 단지',umd:'중앙동',lawd:'41111',region:'수원시',area:84,py:34,ask:8.1},
    averageGap:3.7,currentGap:1.1,narrowed:2.6,coverage:8,
  }]},output);
  assert.match(output.innerHTML,/현재 단지/);
  assert.match(output.innerHTML,/34평 \(전용 84㎡\)/);
  assert.match(output.innerHTML,/class="card-hd mup-source"/);
  assert.match(output.innerHTML,/mup-source-badge">갈아타기 기준/);
  assert.match(output.innerHTML,/mup-source-brand[\s\S]*아파트썸/);
  assert.match(output.innerHTML,/<h2>현재 단지<\/h2>/);
  assert.match(output.innerHTML,/34평 \(전용 84㎡\)[\s\S]*mup-source-ask\">9\.2억/);
  assert.match(output.innerHTML,/mup-source-conditions"><span>입주가능<\/span><span>중층이상 실매물<\/span>/);
  assert.doesNotMatch(output.innerHTML,/mup-chip/);
  assert.match(html,/#?\.card-hd\{[^}]*position:sticky;top:0;z-index:5/);
  assert.match(output.innerHTML,/후보 단지/);
  const candidateHeading=output.innerHTML.slice(output.innerHTML.indexOf('mup-row-heading'),output.innerHTML.indexOf('mup-row-region'));
  assert.match(candidateHeading,/mup-row-name[\s\S]*mup-row-size[\s\S]*mup-row-ask/);
  assert.match(output.innerHTML,/단지명 옆 아이콘을 누르면 네이버 실매물 바로 보기/);
  assert.match(output.innerHTML,/3\.7억/);
  assert.match(output.innerHTML,/1\.1억/);
  assert.match(output.innerHTML,/갭 2\.6억 축소/);
  assert.doesNotMatch(output.innerHTML,/월별 시세 비교/);
  assert.match(output.innerHTML,/최근 1년 평균 갭/);
  assert.match(output.innerHTML,/<div class="rk">/);
  assert.match(output.innerHTML,/class="no top3"/);
});

test('갈아타기 검색과 결과 완료 시 공용 sticky 헤더 위치로 스크롤한다',()=>{
  const start=html.indexOf('function scrollListingUpgradeHeader('),end=html.indexOf('\nasync function searchListingUpgradeFromIndividual()',start);
  const calls=[],header={getBoundingClientRect:()=>({top:175})},output={querySelector:selector=>selector==='.mup-source'?header:null};
  const ctx=vm.createContext({requestAnimationFrame:callback=>callback(),window:{scrollY:400,scrollTo:(x,y)=>calls.push([x,y])},document:{documentElement:{scrollTop:0}}});
  vm.runInContext(html.slice(start,end),ctx);
  ctx.scrollListingUpgradeHeader(output);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],[0,575]);
  const search=html.slice(end,html.indexOf('\nfunction listingTrendChoices',end));
  assert.match(search,/button\.disabled=true;listingUpgradeProgress\(output,5\);/);
  assert.equal((search.match(/renderListingUpgrade\([\s\S]*?scrollListingUpgradeHeader\(output\)/g)||[]).length,2);
  assert.match(html,/\.mup-source\{[^}]*position:sticky;top:0;z-index:5;margin:10px -16px 8px;padding:15px 18px/);
  assert.match(html,/\.mup-source\{margin:10px -13px 8px;padding:15px 14px/);
});

test('갈아타기 후보 조회 진행률을 결과 영역과 조회 버튼 배지에 함께 표시한다',()=>{
  const start=html.indexOf('function listingUpgradeProgress('),end=html.indexOf('\nasync function searchListingUpgradeFromIndividual()',start);
  const status={hidden:true,textContent:''};
  const ctx=vm.createContext({document:{getElementById:id=>id==='listingUpgradeRunStatus'?status:null}});
  vm.runInContext(html.slice(start,end),ctx);
  const output={innerHTML:''};ctx.listingUpgradeProgress(output,47.4);
  assert.match(output.innerHTML,/비교하고 있습니다… <b>47%<\/b>/);
  assert.equal(status.hidden,false);
  assert.equal(status.textContent,'47%');
  assert.match(html,/class="mup-run-status" id="listingUpgradeRunStatus" role="status" aria-live="polite" hidden/);
  assert.match(html,/\.mup-run-status:before\{content:"";width:8px;height:8px/);
});

test('갈아타기 기준 지역과 후보가 있는 지역만 한 번씩 조회한다',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(html.match(/function listingUpgradeTradeLawds[^]+?\n}/)[0],ctx);
  assert.deepEqual([...ctx.listingUpgradeTradeLawds('A',[{lawd:'B'},{lawd:'A'},{lawd:'B'}])],['A','B']);
});

test('갈아타기 월별 오류는 재시도하며 캐시 크기와 유효 시간을 제한한다',async()=>{
  let now=0,calls=0,wrong=true;
  const history=new Map();
  const ctx=vm.createContext({listingUpgradeCache:{history,limit:2},searchAbortController:null,Date:{now:()=>now},
    fetch:async()=>{calls++;return {ok:true,json:async()=>({items:[{ym:wrong?'202601':'202602'}]})};},
    mergeTradeAndPresaleForRanking:(a,b)=>[...a,...b]});
  vm.runInContext(html.match(/async function listingUpgradeTradeMonths[^]+?\n}/)[0],ctx);
  const load=code=>ctx.listingUpgradeTradeMonths(code,['202602']);
  await assert.rejects(load('A'),/형식 오류/);
  assert.equal(history.size,0);
  wrong=false;
  await load('A');await load('B');await load('A');
  assert.equal(calls,6);
  await load('C');
  assert.deepEqual([...history.keys()],['A|202602','C|202602']);
  now=300000;
  await load('C');
  assert.equal(calls,10);
});
