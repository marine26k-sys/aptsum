import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const context=vm.createContext({
  lastMonthsYm:()=>['202612','202611'],ymLabel:v=>v.slice(2,4)+'.'+v.slice(4),yearsLabel:()=>'',
  collectedDayKST:v=>v?.slice(0,10),exclusiveAreaKey:t=>Math.floor(t.area),representativePy:()=>33,
  isRecentDeal:t=>t.ym==='202612',R1:n=>Math.round(n*10)/10,dkey:t=>t.ym+t.d
});
for(const name of ['analyzeNewHigh','analyzeNewDeals']){
  const start=html.indexOf('function '+name+'(');
  vm.runInContext(html.slice(start,html.indexOf('\n}',start)+2),context);
}
test('고정 거래 표본의 신규 거래와 신고가, 이전 최고가, 직전 거래, 상승폭이 기준값과 일치한다',()=>{
  const trades=[10,9,12].map((amt,i)=>({apt:'예시',umd:'가동',gu:'가구',area:84.96,amt,
    ym:i===2?'202612':'202611',d:String(10+i),firstSeenAt:i===2?'2026-12-12':'2026-11-12'}));
  const result=context.analyzeNewDeals(trades,'2026-12-12');
  const row=result.newDeals[0];
  assert.deepEqual([result.count,row.amt,row.previousPeak.amt,row.previousDeal.amt,row.isNewHigh],[1,12,10,9,true]);
  const highs=context.analyzeNewHigh(trades,['202612','202611'],false,[0,100]).newHigh;
  assert.deepEqual([highs.length,highs[0].gapAmt,highs[0].gapPct],[1,2,20]);
});
