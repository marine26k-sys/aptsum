import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('function filterRegionRankItems(');
const end = html.indexOf('// ═══ 신고가 탭 ═══', start);
const helperSource = html.slice(start, end);

test('평당가 랭킹은 이전에 선택한 숨겨진 평형 필터를 무시한다', () => {
  const allItems = [{ pyeong: 10 }, { pyeong: 30 }];
  const context = vm.createContext({
    regionRankView: 'pyprice',
    pyBandMultiFilter: items => items.filter(item => item.pyeong === 10),
  });
  vm.runInContext(helperSource, context);

  assert.deepEqual(Array.from(context.filterRegionRankItems(allItems)), allItems);
});

test('단지 랭킹에는 선택한 평형 필터가 계속 적용된다', () => {
  const allItems = [{ pyeong: 10 }, { pyeong: 30 }];
  const context = vm.createContext({
    regionRankView: 'complex',
    pyBandMultiFilter: items => items.filter(item => item.pyeong === 10),
  });
  vm.runInContext(helperSource, context);

  assert.deepEqual(Array.from(context.filterRegionRankItems(allItems)), [allItems[0]]);
});

test('단일·복수 지역 조회가 같은 지역 랭킹 필터 처리를 사용한다', () => {
  assert.equal((html.match(/items=filterRegionRankItems\(items\)/g) || []).length, 2);
});
