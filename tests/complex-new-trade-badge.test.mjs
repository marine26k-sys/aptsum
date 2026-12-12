import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('function isNewlyCollectedDeal');
const end=html.indexOf('// 준공연도',start);
const context={Date};
vm.createContext(context);
vm.runInContext(html.slice(start,end),context);

test('최초 확인 후 7일 이내만 신규 거래로 표시한다',()=>{
  const now=Date.parse('2026-10-21T03:00:00.000Z');
  assert.equal(context.isNewlyCollectedDeal({firstSeenAt:'2026-10-15T03:00:00.000Z'},7,now),true);
  assert.equal(context.isNewlyCollectedDeal({firstSeenAt:'2026-10-14T02:59:59.000Z'},7,now),false);
  assert.equal(context.isNewlyCollectedDeal({},7,now),false);
});

test('신규 거래 N 배지는 평형·최고가 열에 청록색으로 표시한다',()=>{
  const start=html.indexOf('function tradesHTML');
  const end=html.indexOf('function showMoreTrades',start);
  const source=html.slice(start,end);
  assert.match(source,/<td>\$\{esc\(t\.date\|\|'-'\)\}<\/td><td>[\s\S]*trade-new-badge/);
  assert.doesNotMatch(source,/\$\{esc\(t\.date\)\}\$\{isNewlyCollectedDeal/);
  assert.match(html,/\.trade-new-badge\{[^}]*color:#fff!important;[^}]*background:var\(--teal\)!important;/);
});

test('신규 거래 결과는 평형 배지 없이 거래일을 표시하고 최신 가격 행은 만들지 않는다',()=>{
  const start=html.indexOf('function renderNewDeals(');
  const end=html.indexOf('function setRegionRankView(',start);
  const source=html.slice(start,end);
  assert.match(source,/newTradeResultRowHTML\(x,i/);
  assert.doesNotMatch(source,/최신/);
  assert.match(html,/\.new-deal-contract-date\{/);
  assert.match(html,/거래일 \$\{esc\(date\)\}/);
  assert.match(html,/new-deal-left-stack[\s\S]*?new-deal-location[\s\S]*?new-deal-price-stack[\s\S]*?new-deal-area/);
  assert.match(html,/\.new-deal-heading \.nm-title\{[^}]*font-size:inherit;font-weight:inherit;line-height:1\.2/);
  assert.match(html,/class="new-deal-area new-deal-area-badge"/);
  assert.match(html,/const meta=\[built,hh,floor,kind\]/);
  assert.doesNotMatch(html,/x\.hh\?\.subwayWalk/);
});

test('신규 거래와 신고가는 50평대를 빼고 같은 한 줄 평형 알약을 쓴다',()=>{
  const start=html.indexOf('<div id="newDealsPyPills"');
  const end=html.indexOf('</div>',html.indexOf('</div>',start)+6)+6;
  const controls=html.slice(start,end);
  assert.match(controls,/평형/);
  assert.deepEqual([...controls.matchAll(/data-band="([^"]+)"/g)].map(x=>x[1]),['all','10','20','30','40']);
  assert.match(html,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(html,/style\.display=\(m==='newdeals'\|\|m==='newhigh'\)\?'block':'none'/);
  assert.match(controls,/class="ls-filters new-deals-py-pills"/);
  assert.match(controls,/class="ls-hd"><span>평형<\/span><b id="resultPyBandText">전체<\/b>/);
  assert.match(controls,/class="analysis-period-pill"/);
});

test('신고가의 금액대·연식 슬라이드는 숨기고 신고가 평형대는 배지로 표시한다',()=>{
  assert.match(html,/document\.getElementById\('newHighPriceFilters'\)\.style\.display='none'/);
  assert.match(html,/if\(m==='newhigh'\)setBuildYearValue\(''\)/);
  assert.match(html,/\|\|m==='newhigh'\)\?'block':'none'/);
  assert.match(html,/class="new-deal-area new-deal-area-badge"/);
  const start=html.indexOf('function renderNewHigh('),end=html.indexOf('function renderNewLow(',start);
  const render=html.slice(start,end);
  assert.match(render,/resultPyeongHeaderLabel\(d\.pyBand\)/);
  assert.doesNotMatch(render,/d\.pyBand\? ` · <b style="color:#7FD4D9">/);
});

test('신규 거래와 신고가 공용 결과 행은 거래일·전고점·차액 순으로 표시한다',()=>{
  const start=html.indexOf('function newDealChangeHTML(');
  const end=html.indexOf('function renderNewDeals(',start);
  const context={R1:x=>Math.round(x*10)/10,esc:String,ymLabel:()=> '26.06',areaToPy:()=>24,buildAgeLabel:()=> '10년차',aptLabel:()=> '테스트단지',guShort:x=>x};
  vm.createContext(context);
  vm.runInContext(html.slice(start,end),context);
  const row=context.newTradeResultRowHTML({apt:'테스트단지',umd:'역삼동',gu:'강남구',lawd:'11680',amt:1.6,ym:'202606',d:'12',area:59,py:24,floor:'9',build:2010,previousPeak:{amt:1.9,date:'25.02.03'}},0);
  assert.ok(row.indexOf('거래일 26.06.12')<row.indexOf('전고점'));
  assert.ok(row.indexOf('전고점')<row.indexOf('▼0.3억 (16%)'));
  assert.match(row,/9층/);
  assert.doesNotMatch(row,/최신/);
  assert.match(row,/class="clickable" onclick="quick\('테스트단지','강남구','11680','역삼동'\)"/);
  assert.doesNotMatch(row,/new-deal-link-mark|↗/);
  const flat=context.newTradeResultRowHTML({apt:'테스트단지',umd:'역삼동',gu:'강남구',lawd:'11680',amt:1.9,ym:'202606',d:'12',area:59,py:24,isNewHigh:true,previousPeak:{amt:1.9,date:'25.02.03'}},0);
  assert.doesNotMatch(flat,/new-deal-high-badge/);
  const exceeded=context.newTradeResultRowHTML({apt:'테스트단지',umd:'역삼동',gu:'강남구',lawd:'11680',amt:2.0,ym:'202606',d:'12',area:59,py:24,isNewHigh:true,previousPeak:{amt:1.9,date:'25.02.03'}},0);
  assert.match(exceeded,/new-deal-high-badge/);
  const high=context.newTradeResultRowHTML({apt:'테스트단지',umd:'역삼동',gu:'강남구',lawd:'11680',amt:2.1,ym:'202606',d:'12',area:59,py:24,fresh7:true},0,{high:true,showFreshBadge:true});
  assert.match(high,/class="clickable" onclick="quick\('테스트단지','강남구','11680','역삼동'\)"/);
  assert.doesNotMatch(high,/new-deal-link-mark|↗/);
});

test('신규 거래 단지명은 단지 랭킹과 같은 크기·클릭 분석 방식으로 표시한다',()=>{
  assert.match(html,/\.new-deal-main>\.nm\{[^}]*font-size:12px;font-weight:500/);
  assert.match(html,/\.new-deal-heading \.nm-title\{[^}]*font-size:inherit;font-weight:inherit;line-height:1\.2/);
  assert.match(html,/\.new-deal-heading \.clickable\{cursor:pointer;border-bottom:1px dotted var\(--sub\)\}/);
  assert.match(html,/\.rk \.nm \.clickable\{cursor:pointer;border-bottom:1px dotted var\(--sub\)\}/);
});

test('신고가 분석은 직전 최고 거래의 날짜도 보존한다',()=>{
  const start=html.indexOf('function analyzeNewHigh(');
  const end=html.indexOf('// ═══ 신저가 탭',start);
  const context={
    dkey:t=>`${t.ym}${t.d}`,
    exclusiveAreaKey:t=>Math.floor(t.area),
    isRecentDeal:()=>true,
    R1:x=>Math.round(x*10)/10,
    representativePy:()=>24,
    ymLabel:ym=>`${ym.slice(2,4)}.${ym.slice(4,6)}`,
    yearsLabel:()=> '3년',
  };
  vm.createContext(context);
  vm.runInContext(html.slice(start,end),context);
  const all=[
    {apt:'테스트',umd:'역삼동',area:59,amt:2.1,ym:'202612',d:'10',floor:'12',lawd:'11680'},
    {apt:'테스트',umd:'역삼동',area:59,amt:1.9,ym:'202502',d:'03',floor:'8',lawd:'11680'},
    {apt:'테스트',umd:'역삼동',area:59,amt:1.8,ym:'202401',d:'02',floor:'5',lawd:'11680'},
  ];
  const result=context.analyzeNewHigh(all,['202612'],false,[0,100]).newHigh[0];
  assert.equal(result.previousPeak.amt,1.9);
  assert.equal(result.previousPeak.date,'25.02.03');
  assert.equal(result.previousPeak.floor,'8');
});

test('신규 거래와 신고가 제목에 선택한 평형대를 붙이고 메타 문장은 줄바꿈한다',()=>{
  const start=html.indexOf('function resultPyeongHeaderLabel(');
  const end=html.indexOf('function newTradeResultRowHTML(',start);
  const context={};
  vm.createContext(context);
  vm.runInContext(html.slice(start,end),context);
  assert.equal(context.resultPyeongHeaderLabel('10~19평'),'10평대');
  assert.equal(context.resultPyeongHeaderLabel('26~34평'),'26~34평');
  assert.match(html,/const headerName=\[shortRegionLabel\(regionName\),selectedBands\.length\?selectedLabel:''\]/);
  assert.match(html,/\$\{esc\(\[shortRegionLabel\(regionName\),resultPyeongHeaderLabel\(d\.pyBand\)\]\.filter\(Boolean\)\.join\(' '\)\)\}/);
  assert.match(html,/\.new-deal-subdetail\{[^}]*white-space:normal/);
});

test('신규 거래·신고가 평형 선택은 중복 선택하고 인접 평형대를 범위로 표시한다',()=>{
  const start=html.indexOf('function normalizeResultPyBands(');
  const end=html.indexOf('\ntry{\n  const savedNewDealsPyBands',start);
  const context={};vm.createContext(context);vm.runInContext(html.slice(start,end),context);
  assert.equal(context.resultPyBandsLabel([20,30]),'20~39평');
  assert.equal(context.resultPyBandsLabel([10,30]),'10평대 · 30평대');
  assert.equal(context.resultPyBandsLabel([]),'전체');
  assert.match(html,/if\(band==='all'\)selected\.splice\(0,selected\.length\)/);
  assert.match(html,/selectedBands\.some\(band=>py>=band&&py<band\+10\)/);
  assert.match(html,/newHighPyBands\.map\(value=>`\$\{value\}-\$\{value\+9\}`\)/);
  const changeStart=html.indexOf('function setResultPyBand('),changeEnd=html.indexOf('\nfunction buildRegionPicker(',changeStart);
  assert.doesNotMatch(html.slice(changeStart,changeEnd),/\bsearch\(\)|renderNewDeals\(lastData\)/);
});
