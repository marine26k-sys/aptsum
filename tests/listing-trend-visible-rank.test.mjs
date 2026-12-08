import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('function listingAmountRound('),html.indexOf('function listingTrendPeakMatch(')),context);

test('호가 변동은 0.05억까지 두 자리, 0.06억부터 한 자리 표시 기준으로 정렬한다',()=>{
 assert.equal(Number((0.05).toFixed(1)),0.1);
 assert.equal(Number((0.45).toFixed(1)),0.5);
 const binaryEdge=12.5-12.05;
 assert.equal(context.listingAmountText(binaryEdge,1),'0.5');
 assert.equal(context.listingAmountRound(binaryEdge),0.5);
 assert.equal(context.listingAmountText(11.95,1),'12.0');
 assert.equal(context.listingTrendAmountText(0.01),'0.01');
 assert.equal(context.listingTrendAmountText(0.05),'0.05');
 assert.equal(context.listingTrendAmountText(0.06),'0.1');
 const rows=[
  {name:'0.05억 · 변동률 2%',drop:0.05,dropPct:2,ask:10.05,prevAsk:10},
  {name:'0.06억 · 변동률 0.9%',drop:0.06,dropPct:0.9,ask:10.06,prevAsk:10},
  {name:'0.1억 · 변동률 1.4%',drop:0.1,dropPct:1.4,ask:10.1,prevAsk:10},
  {name:'0.45억 · 변동률 8.2%',drop:binaryEdge,dropPct:8.2,ask:10.45,prevAsk:10},
  {name:'0.5억 · 변동률 4.9%',drop:0.5,dropPct:4.9,ask:10.5,prevAsk:10},
 ];
 const result=context.listingTrendSortRows(rows);
 assert.deepEqual(Array.from(result,row=>row.name),[
  '0.45억 · 변동률 8.2%',
  '0.5억 · 변동률 4.9%',
  '0.1억 · 변동률 1.4%',
  '0.06억 · 변동률 0.9%',
  '0.05억 · 변동률 2%',
 ]);
});

test('화면상 표시 금액이 같으면 변동률로 정렬한다',()=>{
 const rows=[
  {name:'0.06억 · 2.5%',drop:0.06,dropPct:2.5,ask:10.06,prevAsk:10},
  {name:'0.1억 · 1.4%',drop:0.1,dropPct:1.4,ask:10.1,prevAsk:10},
 ];
 assert.deepEqual(Array.from(context.listingTrendSortRows(rows),row=>row.name),[
  '0.06억 · 2.5%',
  '0.1억 · 1.4%',
 ]);
});

test('같은 표시 변동액에서는 하락과 상승을 묶고 각 방향 안에서 변동률 순으로 정렬한다',()=>{
 const rows=[
  {name:'상승 3%',drop:0.7,dropPct:3,ask:10.7,prevAsk:10},
  {name:'하락 4%',drop:0.7,dropPct:4,ask:9.3,prevAsk:10},
  {name:'상승 6%',drop:0.7,dropPct:6,ask:10.7,prevAsk:10},
  {name:'하락 5%',drop:0.7,dropPct:5,ask:9.3,prevAsk:10},
 ];
 assert.deepEqual(Array.from(context.listingTrendSortRows(rows),row=>row.name),[
  '하락 5%',
  '하락 4%',
  '상승 6%',
  '상승 3%',
 ]);
});

test('보합 그룹은 현재 호가가 낮은 단지부터 정렬한다',()=>{
 const rows=[
  {name:'보합 9.0억',drop:0,dropPct:0,ask:9,prevAsk:9},
  {name:'보합 4.5억',drop:0,dropPct:0,ask:4.5,prevAsk:4.5},
  {name:'보합 5.0억',drop:0,dropPct:0,ask:5,prevAsk:5},
 ];
 assert.deepEqual(Array.from(context.listingTrendSortRows(rows),row=>row.name),[
  '보합 4.5억',
  '보합 5.0억',
  '보합 9.0억',
 ]);
});
