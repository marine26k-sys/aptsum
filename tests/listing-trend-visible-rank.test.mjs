import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('function listingTrendSortRows('),html.indexOf('function listingTrendPeakMatch(')),context);

test('호가 변동은 화면에 표시되는 0.1억 단위 금액으로 먼저 정렬한다',()=>{
 assert.equal(Number((0.05).toFixed(1)),0.1);
 assert.equal(Number((0.45).toFixed(1)),0.5);
 const rows=[
  {name:'0.05억 · 변동률 0.9%',drop:0.05,dropPct:0.9},
  {name:'0.1억 · 변동률 1.4%',drop:0.1,dropPct:1.4},
  {name:'0.45억 · 변동률 8.2%',drop:0.45,dropPct:8.2},
  {name:'0.5억 · 변동률 4.9%',drop:0.5,dropPct:4.9},
 ];
 const result=context.listingTrendSortRows(rows);
 assert.deepEqual(Array.from(result,row=>row.name),[
  '0.45억 · 변동률 8.2%',
  '0.5억 · 변동률 4.9%',
  '0.1억 · 변동률 1.4%',
  '0.05억 · 변동률 0.9%',
 ]);
});

test('화면상 표시 금액이 같으면 변동률로 정렬한다',()=>{
 const rows=[
  {name:'0.05억 · 2.5%',drop:0.05,dropPct:2.5},
  {name:'0.1억 · 1.4%',drop:0.1,dropPct:1.4},
 ];
 assert.deepEqual(Array.from(context.listingTrendSortRows(rows),row=>row.name),[
  '0.05억 · 2.5%',
  '0.1억 · 1.4%',
 ]);
});
