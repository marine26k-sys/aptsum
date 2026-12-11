import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const nextStart = html.indexOf('function lsPyPillNextRange(');
const nextEnd = html.indexOf('function lsPyPillBounds(', nextStart);
const boundsEnd = html.indexOf('function lsPyPillSet(', nextEnd);
const normalizeStart = html.indexOf('function lsNormalizePyRange(');
const normalizeEnd = html.indexOf('function lsSet(', normalizeStart);

test('평형대 알약 선택은 선택한 구간 사이를 연속 범위로 조회한다', () => {
  const context = vm.createContext({ LS_PY_MIN: 10, lsPyBaseMax: () => 60 });
  vm.runInContext(html.slice(nextStart, boundsEnd), context);

  const twenties = context.lsPyPillNextRange(null, 20);
  const twentiesAndThirties = context.lsPyPillNextRange(twenties, 30);
  assert.deepEqual(Array.from(twentiesAndThirties), [20, 30]);
  assert.deepEqual(Array.from(context.lsPyPillBounds(twentiesAndThirties)), [20, 39]);
  assert.deepEqual(Array.from(context.lsPyPillBounds(context.lsPyPillNextRange(null, 40))), [40, 49]);
});

test('알약 범위는 양끝을 줄이고 내부 구간을 눌렀을 때 해당 평형대로 좁힌다', () => {
  const context = vm.createContext({});
  vm.runInContext(html.slice(nextStart, nextEnd), context);

  assert.deepEqual(Array.from(context.lsPyPillNextRange([20, 40], 20)), [30, 40]);
  assert.deepEqual(Array.from(context.lsPyPillNextRange([20, 40], 40)), [20, 30]);
  assert.deepEqual(Array.from(context.lsPyPillNextRange([20, 40], 30)), [30, 30]);
  assert.equal(context.lsPyPillNextRange([20, 20], 20), null);
});

test('기존 숫자 범위는 가까운 평형대 범위로 복원하고 50평대 단독 조건은 전체로 바꾼다', () => {
  const context = vm.createContext({ LS_PY_MIN: 10, mode: 'listingbudget', lsPyBaseMax: () => 60 });
  vm.runInContext(html.slice(normalizeStart, normalizeEnd), context);

  assert.deepEqual(Array.from(context.lsNormalizePyRange(23, 27)), [20, 29]);
  assert.deepEqual(Array.from(context.lsNormalizePyRange(40, 60)), [40, 49]);
  assert.deepEqual(Array.from(context.lsNormalizePyRange(50, 60)), [10, 60]);
  assert.deepEqual(Array.from(context.lsNormalizePyRange(10, 60)), [10, 60]);
});

test('실매물 평형 알약은 전체와 10·20·30·40평대만 한 줄로 제공한다', () => {
  const markup = html.slice(html.indexOf('<div id="listingPyBandPills"'), html.indexOf('</div>', html.indexOf('<div id="listingPyBandPills"')));
  assert.match(markup, /data-py-band="all"[^>]*>전체/);
  assert.match(markup, /data-py-band="10"[^>]*>10평대/);
  assert.match(markup, /data-py-band="20"[^>]*>20평대/);
  assert.match(markup, /data-py-band="30"[^>]*>30평대/);
  assert.match(markup, /data-py-band="40"[^>]*>40평대/);
  assert.doesNotMatch(markup, /50평대/);
});
