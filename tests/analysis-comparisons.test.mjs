import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const months=['202612','202611'];
function analysis(name,extra={}){
  const start=html.indexOf('function '+name+'(');
  assert.ok(start>=0);
  const code=html.slice(start,html.indexOf('\n}',start)+2);
  return vm.runInNewContext('('+code+')',{
    R1:x=>Math.round(x*10)/10,ymLabel:String,yearsLabel:()=>'',representativePy:()=>33,
    exclusiveAreaKey:t=>Math.floor(t.area),isRecentDeal:()=>true,undervalueAreaGroup:()=>84,
    LISTING_MIN_HH:300,...extra
  });
}

test('신저가 10% 하락은 포함하고 25% 하락과 저층·직거래는 제외한다',()=>{
  const rows=[10,9,7.5,8,8.1].map((amt,i)=>({apt:'A',area:84,amt,floor:i===3?5:6,d:'01',ym:months[0],direct:i===4}));
  const [low]=analysis('analyzeNewLow')(rows,months).newLow;
  assert.equal(low.amt,9);
  assert.equal(low.gapPct,10);
  assert.equal(low.n,3);
});
test('전세 장기 상승 순위는 기존 계산 순서로 100개를 표시한다',()=>{
  const rows=Array.from({length:101},(_,i)=>i);
  const result=analysis('analyzeJeonseLongTermRise',{analyzeLongTermRise:()=>({rows})})([],months,12);
  assert.deepEqual(result.rows,rows.slice(0,100));
  assert.equal(result.mode,'jeonselongtermrise');
});
test('실매물 저평가는 같은 구의 비교 호가 중앙값을 분모로 쓴다',()=>{
  const rows=[9,10,10,11].map((ask,nid)=>({ask,nid,ex:84,hh:500,peak:10,lawd:nid===3?'B':'A'}));
  const run=analysis('analyzeListingUndervalue');
  assert.equal(run(rows)[0].gapPct,-10);
  assert.equal(run(rows.slice(1)).length,0);
  assert.equal(run(rows.filter(x=>x.nid!==1)).length,0);
});
for(const [name,builder] of [['Short','buildRepRows'],['Peak','buildPeakRows'],['LongPeak','buildLongPeakRows']]){
  test(name+' 저평가는 유사 단지 중앙값 10억 대비 9억을 -10%로 계산한다',()=>{
    const build=()=>[9,10,10].map((v,i)=>({apt:'단지'+i,gu:'구',umd:'동',area:84,py:33,n:6,p3avg:10,r3avg:v,p3max:10,r3max:v,r3n:3,p3n:3}));
    const run=analysis('analyze'+name+'Undervalue',{[builder]:build});
    const [row]=run([],months,[],false).divergence;
    assert.equal(row.gapPct,-10);
    assert.equal(row.r3median,10);
    assert.equal(row.gapAmt,1);
  });
}
