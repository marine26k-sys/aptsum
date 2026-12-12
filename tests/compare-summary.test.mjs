import {analysisPage} from './analysis-page.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=analysisPage;
test('지하철·학교 비교 열 너비는 시세 비교 표와 같은 열 계산을 쓴다',()=>{
 const nearby=html.slice(html.indexOf('async function loadCompareNearby('),html.indexOf('function cmpSeries(',html.indexOf('async function loadCompareNearby(')));
 assert.match(nearby,/class="cmp-summary-table cmp-nearby-table"><colgroup><col>\$\{d\.complexes\.map\(\(\)=>/);
 assert.match(nearby,/fitCompareSummaryTables\(\)/);
});
function setup(){
 const c=vm.createContext({matchComplex:all=>({hits:all}),naverNameOf:()=>null,markOutliers:a=>a,exclusiveAreaKey:t=>Math.floor(t.area),representativePy:()=>34,avgA:a=>a.reduce((s,t)=>s+t.amt,0)/a.length,R1:n=>Math.round(n*10)/10,ymLabel:s=>s.slice(2,4)+'.'+s.slice(4),yearsLabel:()=>'',esc:s=>String(s??'').replace(/[<>&"]/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[x])),complexBuildLabel:y=>y+'년',formatWalkDisplay:x=>x,CMP_COLORS:['teal','red'],cmpPyMap:{0:84,1:84}});
 // compareSummaryHTML calls the same display-name helper as the live page.
 // Keep its production fallback behavior in this isolated VM context.
 c.complexDisplayName=(lawd,apt,umd)=>c.naverNameOf(lawd,apt,umd)||apt||'';
 vm.runInContext(html.slice(html.indexOf('function complexTradeBuild('),html.indexOf('function calendarMonths('))+html.slice(html.indexOf('function complexCompletionYear('),html.indexOf('let complexCompletionFallbackPromise')),c);
 vm.runInContext(html.slice(html.indexOf('function calendarMonths('),html.indexOf('function analyzeComplex(')),c);
 vm.runInContext(html.slice(html.indexOf('function analyzeCompare('),html.indexOf('function esc(')),c);
 vm.runInContext(html.slice(html.indexOf('function compareSummaryHTML('),html.indexOf('function drawCompare(')),c);
 return c;
}
test('comparison statistics use the selected exclusive area and actual contract chronology',()=>{
 const c=setup(),base={apt:'가상단지',umd:'가상동',area:84.99,py:34,build:'2020',floor:12};
 const data=[{...base,ym:'202610',d:1,amt:19},{...base,ym:'202610',d:15,amt:20},{...base,ym:'202609',d:2,amt:18},{...base,ym:'202606',d:3,amt:16},{...base,area:59.9,ym:'202610',d:16,amt:9}];
 const result=c.analyzeCompare({'11111':data},[{lawd:'11111',name:'가상단지'}],['202610','202609','202608','202607','202606','202605'],Date.parse('2026-10-20T00:00:00Z'));
 const p=result.complexes[0].pys.find(p=>p.area===84);
 assert.equal(p.latest.price,20);assert.equal(p.latest.day,15);assert.equal(p.high.price,20);assert.equal(p.low.price,16);assert.equal(p.avg3.v,17.8);assert.equal(p.avg3.n,3);assert.equal(p.prev3,null);assert.equal(p.n,4);assert.equal(p.median,18.5);
});
test('summary renders side-by-side fields, exact school details and missing values safely',()=>{
 const c=setup();const a={name:'가상<A>',umd:'가상동',count:4,build:'2020',hh:{hhcnt:1000,far:250,bcr:20,dongCnt:10,subwayWalk:'10분이내'},schoolInfo:{schools:[{name:'가상초',level:'초',distance:123,type:'공립'}]},pys:[{area:84,py:'34평',n:4,avg3:{v:19,n:3},max:20,latest:{price:20,ym:'202610',day:15,floor:12}}]};
 const b={name:'가상B',pys:[],count:0};const result=c.compareSummaryHTML({complexes:[a,b],period:'26.05 ~ 26.10'});
 assert.match(result,/<table/);assert.match(result,/scope="row">평수/);assert.match(result,/34평 \(전용 84\)/);assert.equal((result.match(/scope="row"/g)||[]).length,19);assert.match(result,/scope="col"/);assert.match(result,/가상&lt;A&gt;/);assert.match(result,/건폐율[^]*20%/);assert.doesNotMatch(result,/가상초|초등학교|중학교|고등학교/);assert.doesNotMatch(result,/지하철 도보/);assert.match(result,/<td>—<\/td>/);assert.doesNotMatch(result,/NaN|undefined|Infinity/);
 assert.match(result,/class="cmp-high3-row"><th scope="row">최근 3년 최고가/);
 c.cmpPyMap[0]=59;assert.doesNotMatch(c.compareSummaryHTML({complexes:[a,b]}),/20.0억/);
});

test('latest comparison trade requires floor three or higher and excludes direct sales even on raw fallback',()=>{
 const c=setup(),base={apt:'가상단지',umd:'가상동',area:84,py:34,ym:'202610',amt:10};
 c.markOutliers=()=>[];
 const records=[{...base,d:1,floor:3,direct:0},{...base,d:2,floor:2,direct:0},{...base,d:3,floor:12,direct:1},{...base,d:4,floor:null,direct:0}];
 const analyze=items=>c.analyzeCompare({'11111':items},[{lawd:'11111',name:'가상단지'}],['202610']).complexes[0].pys[0];
 const p=analyze(records);assert.equal(p.latest.day,1);assert.equal(p.latest.floor,3);assert.equal(analyze(records.slice(1)).latest,null);
});

test('all comparison averages and monthly graph points use the existing outlier rule without raw fallback',()=>{
 const c=setup();c.median=a=>{const s=a.slice().sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
 vm.runInContext(html.slice(html.indexOf('function markOutliers('),html.indexOf('// ── 층별 가격 프리미엄',html.indexOf('function markOutliers('))),c);
 const base={apt:'가상단지',umd:'가상동',area:84,py:34,ym:'202610',floor:12,direct:0};
 const analyze=items=>c.analyzeCompare({'11111':items},[{lawd:'11111',name:'가상단지'}],['202610','202609','202608','202607','202606','202605','202604','202603','202602','202601','202512','202511'],Date.parse('2026-10-20T00:00:00Z')).complexes[0].pys[0];
 const p=analyze([{...base,ym:'202609',amt:13,d:1},...[12,13,14,5].map((amt,i)=>({...base,amt,d:i+1})),{...base,amt:50,d:5,direct:1},{...base,amt:100,d:6,floor:1}]);
 assert.equal(p.avg1.v,13);assert.equal(p.avg1.n,3);for(const key of ['avg3','avg6','avg12','avg24'])assert.equal(p[key],null);
 assert.equal(p.monthly.at(-1).avg,13);assert.equal(p.monthly.at(-1).n,3);assert.equal(p.avgAll,null);
 const none=analyze([{...base,amt:50,d:1,direct:1}]);for(const key of ['avg1','avg3','avg6','avg12','avg24','avgAll'])assert.equal(none[key],null);assert.equal(none.monthly.length,0);
});

test('recent averages use calendar months, carry missing months and weight months equally independently of chart window',()=>{
 const c=setup(),base={apt:'가상단지',umd:'가상동',area:84,py:34,floor:12,direct:0};
 const records=[['202610',19,30],['202609',19,10],['202609',18,20],['202607',21,40],['202607',20,50],['202604',22,60],['202604',21,70],['202510',19,80],['202510',18,90],['202410',1,5],['202610',20,999]].map(([ym,d,amt])=>({...base,ym,d,amt}));
 const result=c.analyzeCompare({'11111':records},[{lawd:'11111',name:'가상단지'}],['202610'],Date.parse('2026-10-18T15:30:00Z')).complexes[0].pys[0];
 for(const [key,price,n] of [['avg1',30,1],['avg3',30,3],['avg6',44.2,5],['avg12',62.9,7],['avg24',37.3,9]]){assert.equal(result[key].v,price,key);assert.equal(result[key].n,n,key);}
 assert.equal(result.monthly.length,1);assert.equal(result.monthly[0].avg,30);assert.equal(result.monthly[0].n,1);
});

test('short-term trend compares consecutive calendar quarters at floor five and above with carry-forward',()=>{
 const c=setup(),base={apt:'가상단지',umd:'가상동',area:84,py:34,floor:5,direct:0};
 const records=[{...base,ym:'202604',d:1,amt:10},{...base,ym:'202610',d:1,amt:20},{...base,ym:'202607',d:21,amt:20},{...base,ym:'202607',d:20,amt:10},{...base,ym:'202606',d:1,amt:10},{...base,ym:'202609',d:1,amt:100,floor:4}];
 const get=items=>c.analyzeCompare({'11111':items},[{lawd:'11111',name:'가상단지'}],['202610','202609','202608','202607','202606'],Date.parse('2026-10-19T00:00:00Z')).complexes[0].pys[0];
 const trend=get(records).trend;assert.equal(trend.prevAvg,11.7);assert.equal(trend.recentAvg,16.7);assert.equal(trend.pct,43);assert.equal(trend.prevN,3);assert.equal(trend.recentN,1);
 assert.equal(get(records.filter(t=>t.ym!=='202604'&&t.ym!=='202606'&&!(t.ym==='202607'&&t.d===20))).trend,null);
});

test('comparison summary shows current price then ordered period changes without trend or period averages',()=>{
 const c=setup(),result=c.compareSummaryHTML({complexes:[{name:'가상단지',pys:[{area:84,currentPrice:{v:12,n:0,ym:"202610"},changes:{m1:{basePrice:10,from:"202609",amount:2,pct:20},m3:{basePrice:13,from:"202607",amount:-1,pct:-7.7},m9:{basePrice:12,from:"202512",amount:0,pct:0}}}]}]});
 assert.match(result,/최근 시세/);assert.match(result,/scope="row">1개월 전<br>[^]*?\(26.09\)/);assert.match(result,/10.0억/);assert.match(result,/▲2.0억 \(20%\)/);assert.match(result,/▼1.0억 \(8%\)/);assert.match(result,/0.0억 \(0%\)/);
 assert.doesNotMatch(result,/최근 거래|단기 추세|개월 평균|조회 기간 최고가/);assert.match(result,/class="cmp-current-row"><th scope="row">최근 시세<br>[^]*?\(26.10\)/);
 const labels=[...result.matchAll(/scope="row">([^<]+)/g)].map(m=>m[1]);assert.deepEqual(labels.slice(-12),['최저 실매물','최근 3년 최고가','최근 시세','1개월 전','3개월 전','6개월 전','9개월 전','1년 전','2년 전','3년 전','4년 전','5년 전']);
});
test('단지 비교는 같은 법정동·단지·전용면적의 네이버 매물을 찾아 최저 호가로 표시한다',()=>{
 const c=setup();c.listingAmountText=value=>(Math.round((Number(value)+1e-9)*10)/10).toFixed(1);
 vm.runInContext(html.slice(html.indexOf('function compareListingNameKey('),html.indexOf('function selectCmpPyFor(')),c);
 const complex={lawd:'11111',umd:'가상동',name:'가상단지',complexIndexEntry:{names:['실거래별칭']}};
 assert.equal(c.compareListingMatchesComplex({apt:'가상단지',umd:'가상동'},complex),true);
 assert.equal(c.compareListingMatchesComplex({apt:'가상단지',umd:'다른동'},complex),false);
 const result=c.compareSummaryHTML({listingAskState:'ready',complexes:[{...complex,listingAskByArea:{'84':{ask:11.95,n:2,url:'https://fin.land.naver.com/complex/1'}},pys:[{area:84,py:'34평'}]}]});
 assert.match(result,/class="cmp-current-row cmp-listing-ask-row"><th scope="row">최저 실매물<br>\(중층 이상\)/);assert.match(result,/12\.0억/);assert.doesNotMatch(result,/<td>[^<]*12\.0억[^<]*<div/);assert.doesNotMatch(result,/중층 이상 최저 호가|개 매물/);assert.match(result,/class="lnk"[^>]+title="네이버 매물 보기"[^>]*><svg width="11" height="11"/);assert.doesNotMatch(result,/ ↗/);
});
test('단지 비교는 세션 복원 뒤 일반 매물과 분양권 매물을 조회해 평형을 매칭한다',async()=>{
 const c=setup(),d={complexes:[{lawd:'11111',umd:'가상동',name:'가상단지'}]};let releaseSession;const requested=[];
 c.aptsumSubscriberGate={ready:new Promise(resolve=>{releaseSession=resolve;})};c.searchToken=1;c.lastData=d;c.mode='compare';c.drawCompare=()=>{};c.fetchListings=async(_lawd,_complex,options)=>{requested.push(options.occupancy);return {items:options.occupancy==='presale'?[{apt:'가상단지',umd:'가상동',ex:59.9,ask:11.95,n:1,url:'https://fin.land.naver.com/complex/1'}]:[]};};
 vm.runInContext(html.slice(html.indexOf('function compareListingNameKey('),html.indexOf('function selectCmpPyFor(')),c);
 const pending=c.loadCompareListingAsks(d,1);await Promise.resolve();assert.equal(requested.length,0);
 releaseSession();await pending;assert.deepEqual(requested.sort(),['available','presale']);assert.equal(d.complexes[0].listingAskByArea['59'].ask,11.95);
});
test('단지 비교 그래프는 두 단지일 때 최근 12개월 공통 월평균 가격 차이를 표시한다',()=>{
 const c=setup();
 vm.runInContext(readFileSync(new URL('../assets/listing-upgrade.js',import.meta.url),'utf8'),c);
 vm.runInContext(html.slice(html.indexOf('function chartMulti('),html.indexOf('function cmpSeries(')),c);
 const months=Array.from({length:13},(_,i)=>{const date=new Date(Date.UTC(2025,11+i,1));return {ym:String(date.getUTCFullYear()).slice(-2)+'.'+String(date.getUTCMonth()+1).padStart(2,'0'),avg:i===0?10:10};});
 const left={label:'가상A',color:'#00828A',monthly:months},right={label:'가상B',color:'#DC2626',monthly:months.map((month,i)=>({...month,avg:i===0?110:12}))};
 assert.equal(c.compareOneYearAverageGap([left,right]),2);
 assert.equal(c.compareOneYearAverageGap([left,right,{...right,label:'가상C'}]),null);
 assert.equal(c.compareOneYearAverageGap([{...left,monthly:left.monthly.slice(2)},right]),null);
 assert.equal(c.compareOneYearAverageGap([left,{...right,monthly:right.monthly.slice(-1)}]),null);
 vm.runInContext(html.slice(html.indexOf('function chartMulti('),html.indexOf('function cmpSeries(')),c);
 assert.match(c.chartMulti([left,right]),/class="cmp-year-gap-badge">최근 1년 평균 가격 차이 <strong>2\.0억<\/strong>/);
 assert.match(html,/\.cmp-summary-table \.cmp-listing-ask-row th,\.cmp-summary-table \.cmp-listing-ask-row td\{background:#FFF8E8\}/);
 assert.doesNotMatch(html,/\.cmp-summary-table \.cmp-listing-ask-row th\{font-size:/);
 assert.match(html,/\.cmp-year-gap-badge\{[^}]*border:1px solid #E8B42A[^}]*background:#FFF8E8[^}]*color:#92701E/);
 assert.doesNotMatch(c.chartMulti([left,right,{...right,label:'가상C'}]),/최근 1년 평균 가격 차이/);
});
test('comparison changes use the current calendar month and exact prior months including nine months ago',()=>{
 const c=setup(),base={apt:'가상단지',umd:'가상동',area:84,py:34,floor:10,direct:0,d:1};
 const records=[['202109',3],['202110',4],['202209',4],['202309',5],['202310',6],['202410',8],['202510',10],['202512',12],['202604',15],['202607',16],['202609',18]].map(([ym,amt])=>({...base,ym,amt}));
 const p=c.analyzeCompare({'11111':records},[{lawd:'11111',name:'가상단지'}],['202610','202609'],Date.parse('2026-10-20T00:00:00Z')).complexes[0].pys[0];
 assert.equal(p.currentPrice.v,18);assert.equal(p.currentPrice.n,0);
 for(const [key,amount,pct,from] of [['m1',0,0,'202609'],['m3',2,12.5,'202607'],['m6',3,20,'202604'],['m9',6,50,'202601'],['y1',8,80,'202510'],['y2',10,125,'202410'],['y3',12,200,'202310'],['y4',14,350,'202210'],['y5',14,350,'202110']]){
 assert.equal(p.changes[key].basePrice,18-amount,key);assert.equal(p.changes[key].amount,amount,key);assert.equal(p.changes[key].pct,pct,key);assert.equal(p.changes[key].from,from,key);}
});

test('comparison region includes city, district and neighborhood without subway row',()=>{
 const c=setup();c.REGIONS=[['경기',[['안양 동안구','41173']]],['서울',[['마포구','11440']]]];
 const result=c.compareSummaryHTML({complexes:[{name:'가상A',lawd:'41173',umd:'비산동',pys:[]},{name:'가상B',lawd:'11440',umd:'아현동',pys:[]}]});
 assert.match(result,/scope="row">지역/);assert.match(result,/안양시 동안구 비산동/);assert.match(result,/서울시 마포구 아현동/);assert.doesNotMatch(result,/법정동|지하철/);
});

test('three-year high uses actual eligible trades independently of graph query period',()=>{
 const c=setup(),base={apt:'가상단지',umd:'가상동',area:84,py:34,floor:10,direct:0,d:1};
 const records=[['202310',50],['202311',22],['202609',18],['202610',20]].map(([ym,amt])=>({...base,ym,amt}));
 records.push({...base,ym:'202609',amt:99,direct:1});
 const p=c.analyzeCompare({'11111':records},[{lawd:'11111',name:'가상단지'}],['202610'],Date.parse('2026-10-20T00:00:00Z')).complexes[0].pys[0];
 assert.equal(p.high3.price,22);assert.equal(p.high3.ym,'202311');assert.equal(p.high.price,20);assert.equal(p.currentPrice.ym,'202610');
});

test('common dates stay in row headings even when a selected complex lacks that period price',()=>{
 const c=setup(),result=c.compareSummaryHTML({asOfYm:'202610',complexes:[{name:'가상A',pys:[]},{name:'가상B',pys:[{area:84,currentPrice:{v:12,ym:'202610'},changes:{m1:{basePrice:12,from:'202609',amount:0,pct:0}}}]}]});
 const rows=[...result.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m=>m[1]);
 for(const [label,date] of [['최근 시세','26.10'],['1개월 전','26.09'],['3개월 전','26.07'],['9개월 전','26.01'],['5년 전','21.10']]){
  const row=rows.find(r=>r.includes('scope="row">'+label+'<br>'));assert.ok(row);assert.ok(row.split('</th>')[0].includes(date));assert.ok(!row.split('</th>')[1].includes(date));
 }
 assert.match(result,/<tr class="cmp-current-row">/);
});
test('backfilled Acro River Park 59sqm history supplies four- and five-year baseline prices',()=>{
 const c=setup();
 const seed=JSON.parse(readFileSync(new URL('../data/analyze/11650/202106.json',import.meta.url),'utf8')).items.filter(t=>t.apt==='아크로리버파크'&&Math.floor(t.area)===59);
 assert.ok(seed.length>0);
 const latest={...seed[0],ym:'202610',d:1,amt:45.7};
 const p=c.analyzeCompare({'11650':[...seed,latest]},[{lawd:'11650',name:'아크로리버파크'}],['202610'],Date.parse('2026-10-20T00:00:00Z')).complexes[0].pys[0];
 assert.equal(p.changes.y4.basePrice,27);assert.equal(p.changes.y5.basePrice,27);assert.equal(p.changes.y4.from,'202210');assert.equal(p.changes.y5.from,'202110');
});

test('Byeongjeom presale history and occupancy rights are merged into historical comparison prices',()=>{
 const c=setup();c.median=a=>{const s=a.slice().sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
 vm.runInContext(readFileSync(new URL('../shared/complex-identity.js',import.meta.url),'utf8'),c);
 vm.runInContext(html.slice(html.indexOf('function markOutliers('),html.indexOf('// ── 층별 가격 프리미엄')),c);
 const presales=JSON.parse(readFileSync(new URL('../data/presale/HS-병점구/202105.json',import.meta.url),'utf8')).items.filter(t=>t.apt.replace(/\s/g,'')==='병점역아이파크캐슬'&&Math.floor(t.area)===59);
 assert.ok(presales.length>0);
 const current={...presales[0],apt:'병점역아이파크캐슬',ym:'202610',d:1,amt:7};
 const merged=c.aptsumComplexIdentity.mergeSources([current],presales,{},'HS-병점구');
 assert.ok(merged.filter(t=>t.ym==='202105').every(t=>t.kind==='분양권'));
 const p=c.analyzeCompare({'HS-병점구':merged},[{lawd:'HS-병점구',name:'병점역아이파크캐슬'}],['202610'],Date.parse('2026-10-20T00:00:00Z')).complexes[0].pys[0];
 assert.equal(p.changes.y4.basePrice,4.9);assert.equal(p.changes.y5.basePrice,4.9);
 const rights=c.aptsumComplexIdentity.mergeSources([current],[{...presales[0],ownership:'입주권',amt:6}],{},'HS-병점구');
 const q=c.analyzeCompare({'HS-병점구':rights},[{lawd:'HS-병점구',name:'병점역아이파크캐슬'}],['202610'],Date.parse('2026-10-20T00:00:00Z')).complexes[0].pys[0];
 assert.equal(rights[1].kind,'입주권');assert.equal(q.changes.y5.basePrice,6);
});

test('selected pyeong row belongs to the shaded header so it scrolls with complex names',()=>{
 const c=setup(),result=c.compareSummaryHTML({complexes:[{name:'가상단지',pys:[{area:84,py:'34평'}]}]});
 const head=result.match(/<thead>([\s\S]*?)<\/thead>/)[1],body=result.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
 assert.match(head,/<tr class="cmp-size-row"><th scope="row">평수/);assert.match(head,/34평 \(전용 84\)/);assert.doesNotMatch(body,/scope="row">평수/);
});

 test('comparison uses the same completion year as complex analysis when approval year differs',()=>{
 const c=setup(),record={apt:'가상단지',umd:'가상동',area:84,py:34,build:'2022',floor:10,ym:'202610',d:1,amt:10};
 const result=c.analyzeCompare({'11111':[record]},[{lawd:'11111',name:'가상단지'}],['202610']);
 const complex=result.complexes[0];complex.hh={useDate:'20211105',built:'2022.03'};
 assert.equal(c.complexCompletionYear(complex),2022);
 const output=c.compareSummaryHTML(result);
 assert.match(output,/준공·년차<[^]*2022년/);assert.doesNotMatch(output,/2021년/);
 assert.equal(c.complexCompletionYear({build:'',hh:{useDate:'20211105'}}),2021);
 });

test('comparison includes sizes without query-window trades using historical monthly prices only',()=>{
 const c=setup(),record={apt:'가상단지',umd:'가상동',area:84,py:34,build:'2020',floor:12,ym:'202401',d:1,amt:8};
 const r=c.analyzeCompare({'11111':[record]},[{lawd:'11111',name:'가상단지'}],['202610','202609','202608'],Date.parse('2026-10-21T00:00:00Z'));
 assert.equal(r.found,true);assert.equal(r.complexes[0].count,0);
 const p=r.complexes[0].pys[0];assert.equal(p.n,0);assert.equal(p.currentPrice.v,8);assert.equal(p.currentPrice.n,0);
 assert.equal(p.max,null);assert.equal(p.high,null);assert.equal(p.latest,null);assert.equal(p.min,null);assert.equal(p.median,null);
 assert.equal(p.monthly.length,3);assert.ok(p.monthly.every(x=>x.n===0&&x.avg===8));
 assert.doesNotMatch(c.compareSummaryHTML(r),/NaN|Infinity|undefined/);
});

test('전세만 있는 단지는 비교에 포함하고 전세 보증금을 매매 가격으로 사용하지 않는다',()=>{
 const c=setup();
 vm.runInContext(html.slice(html.indexOf('function filterComplexRecords('),html.indexOf('function complexCandidateIdentityKey(',html.indexOf('function filterComplexRecords('))),c);
 c.matchComplex=(records,name)=>({hits:records.filter(row=>row.apt===name.replace(/ \[[^\]]+\]$/, ''))});
 c.analyzeComplex=(rows,name,months,raw,lawd)=>rows.length?{found:true,name:'지축역북한산비바힐스',umd:'지축동',build:'2024',byPy:[{sizeKey:59,py:'25평'}]}:{found:false};
 const target={lawd:'41281',name:'지축역북한산비바힐스 [지축동]',indexEntry:{name:'지축역북한산비바힐스',umd:'지축동',names:['지축역북한산비바힐스']}};
 const rents={'41281':[{apt:'지축역북한산비바힐스',umd:'지축동',area:59,amt:4,ym:'202609',d:19}]};
 const result=c.analyzeCompare({},[target],['202610','202609'],Date.parse('2026-10-20T00:00:00Z'),rents);
 assert.equal(result.found,true);assert.equal(result.complexes[0].pys[0].area,59);
 assert.equal(result.complexes[0].pys[0].max,null);assert.equal(result.complexes[0].pys[0].currentPrice,undefined);
 assert.equal(result.complexes[0].pys[0].monthly.length,0);
});

test('12개월 가격 비교는 누락 가격, 비정상 월, 0원 거래를 계산에서 제외한다',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(readFileSync(new URL('../assets/listing-upgrade.js',import.meta.url),'utf8'),ctx);
 const monthly=Array.from({length:12},(_,i)=>({ym:String(202601+i),avg:10}));
 const target=monthly.map(p=>({...p,avg:12.5}));
 const gap=()=>ctx.compareOneYearAverageGap([{monthly},{monthly:target}]);
 assert.equal(gap(),2.5);
 for(const avg of [null,'',0,-1,NaN,Infinity]){
   target[11].avg=avg;
   assert.equal(gap(),null);
   assert.equal(ctx.listingUpgradeMonthlyPrices(monthly,target).length,0);
 }
 target[11]={ym:'202700',avg:12.5};
 assert.equal(gap(),null);
});
