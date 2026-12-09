import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('let lookupProgressToken=');
const end = html.indexOf('function beginSearchRequests(', start);

function progressContext(token) {
  let loading = true;
  const elements = {
    loadMsg: { textContent: '조회 중… 0%' },
    btn: { dataset: {}, textContent: '조회', disabled: false },
    loading: { classList: { contains: () => loading, add: () => { loading = true; }, remove: () => { loading = false; } } }
  };
  const ctx = vm.createContext({
    searchToken: token,
    document: { getElementById: id => elements[id] || null }
  });
  vm.runInContext(html.slice(start, end), ctx);
  return { ctx, elements, finish: () => { loading = false; } };
}

test('조회가 끝난 뒤 늦게 끝난 병렬 요청은 조회 버튼을 진행률로 되돌리지 않는다', async () => {
  const { ctx, elements, finish } = progressContext(1);
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  const pending = ctx.lookupProgressMap([0, 1], async item => {
    if (item === 1) { await slow; return item; }
    throw Object.assign(new Error('무료 체험 지역이 아닙니다.'), { auth: true });
  });
  await assert.rejects(Promise.all(pending), /무료 체험 지역이 아닙니다/);
  // 검색이 끝나면 실행부가 로딩을 닫고 버튼을 되돌린다.
  finish();
  elements.btn.textContent = '조회';
  const finishedMessage = elements.loadMsg.textContent;
  release();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(elements.btn.textContent, '조회');
  assert.equal(elements.loadMsg.textContent, finishedMessage);
});

test('조회 중에는 병렬 요청 진행률을 버튼에 표시한다', async () => {
  const { ctx, elements } = progressContext(3);
  const pending = ctx.lookupProgressMap([0, 1, 2], async item => item);
  await Promise.all(pending);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(elements.btn.textContent, '조회 중… 95%');
  assert.equal(elements.btn.dataset.idleLabel, '조회');
});
