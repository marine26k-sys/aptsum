import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const bandsStart=html.indexOf('const LISTING_BUDGET_BANDS = [');
const bandsEnd=html.indexOf('let listingBudgetSel =',bandsStart);
const bandOfStart=html.indexOf('function listingBudgetBandOf(',bandsEnd);
const bandOfEnd=html.indexOf('\n}',bandOfStart)+2;
const bandByValueStart=html.indexOf('function listingBudgetBandByValue(',bandOfEnd);
const bandByValueEnd=html.indexOf('\n}',bandByValueStart)+2;
const context=vm.createContext({});
const amountRoundStart=html.indexOf('function listingAmountRound(');
const amountRoundEnd=html.indexOf('\n',amountRoundStart);
vm.runInContext(html.slice(amountRoundStart,amountRoundEnd)+html.slice(bandsStart,bandsEnd)+html.slice(bandOfStart,bandOfEnd)+html.slice(bandByValueStart,bandByValueEnd)+';globalThis.testBands=LISTING_BUDGET_BANDS;globalThis.testBandOf=listingBudgetBandOf;globalThis.testBandByValue=listingBudgetBandByValue;',context);

test('예산별 실매물은 20억대부터 25억대까지 1억 단위로 나눈다',()=>{
  const bands=Array.from(context.testBands,({v,l,lo,hi})=>({v,l,lo,hi}));
  assert.deepEqual(bands.filter(b=>b.lo>=20&&b.lo<26).map(b=>b.l),['20억대','21억대','22억대','23억대','24억대','25억대']);
  assert.deepEqual(bands.filter(b=>b.lo>=20&&b.lo<26).map(b=>b.v),['20-21','21-22','22-23','23-24','24-25','25-26']);
  assert.deepEqual(bands.find(b=>b.v==='26-30'),{v:'26-30',l:'26~30억',lo:26,hi:30});
  const legacy=context.testBandByValue('20-30');
  assert.deepEqual({v:legacy.v,l:legacy.l,lo:legacy.lo,hi:legacy.hi},{v:'20-30',l:'20~30억',lo:20,hi:30});
});

test('가격 경계에서 모든 매물이 정확한 구간에 한 번만 들어간다',()=>{
  const cases=[[19.9,'19-20'],[20,'20-21'],[20.9,'20-21'],[21,'21-22'],[25,'25-26'],[25.9,'25-26'],[26,'26-30'],[29.9,'26-30'],[30,'30-'],[11.94,'11-12'],[11.95,'12-13']];
  for(const [ask,expected] of cases)assert.equal(context.testBandOf(ask)?.v,expected,`${ask}억`);
});
