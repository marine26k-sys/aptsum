import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('평형 갭과 갈아타기는 갈아타기 메뉴 아래 두 알약으로 묶고 갈아타기를 기본 선택한다',()=>{
  assert.match(html,/id="tabLGAP" href="\/naver-complex\?view=upgrade"[^>]*>[\s\S]*?갈아타기<\/a>/);
  const tabs=html.slice(html.indexOf('id="listingCombinedViews"'),html.indexOf('</nav>',html.indexOf('id="listingCombinedViews"')));
  assert.match(tabs,/data-view="upgrade" href="\/naver-complex\?view=upgrade" aria-selected="true">갈아타기[\s\S]*data-view="listinggap" href="\/area-gap" aria-selected="false">평형 갭/);
  assert.match(html,/listingMoveUpParent=requestedMode==='listingbudget'&&p\.get\('view'\)==='upgrade'/);
  assert.match(html,/m==='listinggap'\|\|\(m==='listingbudget'&&listingMoveUpParent\)/);
  assert.match(html,/#searchBox\[data-mode="listinggap"\] #listingCombinedViews,#searchBox\[data-moveup-parent="true"\] #listingCombinedViews\{display:flex\}/);
  assert.match(readFileSync(new URL('../stats.html',import.meta.url),'utf8'),/\["tabLGAP","갈아타기"\]/);
});

test('갈아타기 안내는 핵심 조건을 강조해 보여준다',()=>{
  const start=html.indexOf('id="listingUpgradeIntro"');
  const end=html.indexOf('</div>',html.indexOf('listing-upgrade-guide-foot',start));
  const guide=html.slice(start,end);
  assert.match(guide,/내 단지보다 비싸면서, 가격 차이가 줄어든 단지/);
  assert.match(guide,/과거 1년 평균 갭 <b>3억 이상<\/b>/);
  assert.match(guide,/현재 최저 실매물 갭 <b>0\.5억 이상 축소<\/b>/);
  assert.match(guide,/중층 이상 기준/);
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
    UPGRADE_REGION_MAX:5,listingUpgradeAreaChoice:'84',listingUpgradeRegions:[{lawd:'11680',name:'강남구'}],
    listingNameSelected:null,esc:value=>String(value),
  });
  vm.runInContext(source,ctx);
  const panel=ctx.listingUpgradePanelHTML({individual:true,nameSearch:true,individualTarget:{apt:'현재 단지',region:'안양시',umd:'비산동'},rows:[{ex:59,py:25},{ex:84,py:34}]});
  assert.match(panel,/현재 단지 · 안양시 · 비산동/);
  assert.match(panel,/현재 단지 평형/);
  assert.match(panel,/34평 \(전용 84㎡\)/);
  assert.match(panel,/강남구/);
  assert.match(panel,/최대 5곳 · 1곳 선택/);
  assert.match(panel,/갈아타기 후보 찾기/);
  assert.match(panel,/과거 1년 평균 갭이 3억 이상/);
  assert.doesNotMatch(panel,/급지|상급지|층/);
});

test('갈아타기 지역 선택은 다른 탭과 같은 알약 크기를 쓰고 같은 지역을 포함해 최대 5곳을 고른다',()=>{
  assert.match(html,/id="listingCombinedViews" class="listing-tab-pills" role="tablist"/);
  assert.match(html,/\.analysis-mode-nav \[role=tab\],\.listing-tab-pills \[role=tab\]/);
  assert.match(html,/\.analysis-mode-nav \[role=tab\]\[aria-selected=true\],\.listing-tab-pills \[role=tab\]\[aria-selected=true\]/);
  assert.match(html,/const UPGRADE_REGION_MAX=5/);
  assert.match(html,/갈아타기 지역 \(\$\{regionSel.length\}\/\$\{regionSelMax\(\)\}\)/);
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

test('후보 단지는 이름·동 기준으로 연결하고 평형이 달라도 거래를 묶는다',()=>{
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
  const anyArea=ctx.listingUpgradeEntityIndex('41173',[
    {apt:'후보단지',umd:'비산동',ex:84,ask:12},
    {apt:'후보단지',umd:'비산동',ex:59,ask:9},
  ]);
  assert.equal(anyArea.entities.size,1);
  assert.equal(anyArea.entities.values().next().value.ask,9);
  assert.equal(ctx.listingUpgradeFindEntity(anyArea,'41173',{apt:'후보단지',umd:'비산동',area:84}),ctx.listingUpgradeFindEntity(anyArea,'41173',{apt:'후보단지',umd:'비산동',area:59}));
  assert.doesNotMatch(source,/tier-map|listingUpgradeTier|급지/);
});

test('후보 조건은 최근 1년 월평균 가격차 3억 이상이며 현재 격차가 더 좁아진 조합이다',()=>{
  const start=html.indexOf('async function searchListingUpgradeFromIndividual(){');
  const end=html.indexOf('\nfunction ',start+10);
  const source=html.slice(start,end);
  assert.match(source,/averageGap<3/);
  assert.match(source,/if\(Number\(candidate\.ask\)<=Number\(source\.ask\)\)continue/);
  assert.match(source,/listingUpgradeNarrowingEligible\(narrowed\)/);
  assert.match(source,/floorScope:'mid'/);
  assert.match(source,/Number\(trade\.direct\)>0\|\|Number\(trade\.floor\)===1/);
  assert.match(source,/lastMonthsYm\(73\)/);
  assert.match(source,/listingUpgradeMonthlySeries\(key,monthKeys,historyMonthKeys,monthlyByEntity\)/);
  assert.doesNotMatch(source,/공통 거래/);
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
  const ctx=vm.createContext({});
  vm.runInContext(html.slice(start,end),ctx);
  const history=['202601','202602','202603','202604'];
  const months=history.slice(1);
  const monthly=new Map([
    ['source',new Map([['202601',[10]],['202603',[12]]])],
    ['target',new Map([['202601',[14]],['202603',[15]]])],
  ]);
  const source=ctx.listingUpgradeMonthlySeries('source',months,history,monthly);
  const target=ctx.listingUpgradeMonthlySeries('target',months,history,monthly);
  assert.deepEqual(Array.from(source),[10,12,12]);
  assert.deepEqual(Array.from(target),[14,15,15]);
  const monthlyGaps=Array.from(source,(price,index)=>Math.abs(price-target[index]));
  assert.deepEqual(monthlyGaps,[4,3,3]);
  assert.equal(monthlyGaps.reduce((sum,gap)=>sum+gap,0)/monthlyGaps.length,10/3);
});

test('갈아타기 결과는 축소 폭순 단지 목록과 현재 매물 가격을 보여준다',()=>{
  const start=html.indexOf('function listingUpgradePrice(');
  const end=html.indexOf('\nasync function searchListingUpgradeFromIndividual()',start);
  const source=html.slice(start,end);
  const output={innerHTML:''};
  const ctx=vm.createContext({
    listingNameHTML:item=>item.apt,
    esc:value=>String(value),
    document:{getElementById:()=>output},
  });
  vm.runInContext(source,ctx);
  ctx.renderListingUpgrade({source:{apt:'현재 단지',area:84,ask:9.2},rows:[{
    target:{apt:'후보 단지',umd:'중앙동',lawd:'41111',region:'수원시',area:84,py:34,ask:8.1},
    averageGap:3.7,currentGap:1.1,narrowed:2.6,coverage:8,
  }]},output);
  assert.match(output.innerHTML,/현재 단지/);
  assert.match(output.innerHTML,/후보 단지/);
  assert.match(output.innerHTML,/3\.7억/);
  assert.match(output.innerHTML,/1\.1억/);
  assert.match(output.innerHTML,/갭 2\.6억 축소/);
  assert.doesNotMatch(output.innerHTML,/월별 시세 비교/);
  assert.match(output.innerHTML,/과거 1년 평균 갭/);
  assert.match(output.innerHTML,/<div class="rk">/);
  assert.match(output.innerHTML,/class="no top3"/);
});
