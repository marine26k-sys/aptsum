import test from 'node:test';
import assert from 'node:assert/strict';
import { recordTabs, TAB_IDS } from '../netlify/functions/tab-clicks.mjs';
import { readFileSync } from 'node:fs';

// Netlify Blobs의 조건부 쓰기(etag)를 흉내 내는 메모리 저장소
function fakeStore() {
  const m = new Map(); let ver = 0;
  return {
    m,
    async getWithMetadata(key) { const v = m.get(key); return v ? { data: v.data, etag: v.etag } : null; },
    async set(key, data, opts = {}) {
      const cur = m.get(key);
      if (opts.onlyIfNew && cur) return { modified: false };
      if (opts.onlyIfMatch && (!cur || cur.etag !== opts.onlyIfMatch)) return { modified: false };
      m.set(key, { data, etag: String(++ver) }); return { modified: true };
    },
  };
}
const count = (s, day) => JSON.parse(s.m.get(`count:${day}`)?.data || '{}');

test('counts each tab once per visitor per day', async () => {
  const s = fakeStore();
  assert.deepEqual(await recordTabs(s, '2026-09-24', 'v1', ['tabC', 'tabR']), ['tabC', 'tabR']);
  assert.deepEqual(await recordTabs(s, '2026-09-24', 'v1', ['tabR', 'tabGap']), ['tabGap']);
  assert.deepEqual(await recordTabs(s, '2026-09-24', 'v2', ['tabR']), ['tabR']);
  assert.deepEqual(await recordTabs(s, '2026-09-24', 'v1', ['tabC']), []);
  assert.deepEqual(count(s, '2026-09-24'), { tabC: 1, tabR: 2, tabGap: 1 });
  // 다음 날은 다시 센다
  await recordTabs(s, '2026-09-25', 'v1', ['tabC']);
  assert.deepEqual(count(s, '2026-09-25'), { tabC: 1 });
});

test('concurrent visitors do not overwrite each other', async () => {
  const s = fakeStore();
  await Promise.all(Array.from({ length: 5 }, (_, i) => recordTabs(s, '2026-09-24', `v${i}`, ['tabC'])));
  assert.deepEqual(count(s, '2026-09-24'), { tabC: 5 });
});

test('every tab id in index.html is tracked', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/class="tab[^"-][^"]*" id="(tab[A-Za-z0-9]+)"|class="tab" id="(tab[A-Za-z0-9]+)"/g)].map(m => m[1] || m[2]);
  const trackedLinks = [...html.matchAll(/data-track-tab="([A-Za-z0-9]+)"/g)].map(m => m[1]);
  const standalone = ['move-in.html','reb-apartment-prices.html','reb-weekly-index.html','listing-ask-map.html']
    .map(file => readFileSync(new URL('../'+file, import.meta.url), 'utf8')).join('\n');
  const standaloneLinks = [...standalone.matchAll(/data-track-tab="([A-Za-z0-9]+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set([...ids, ...trackedLinks, ...standaloneLinks])].sort(), [...TAB_IDS].filter(id=>!['tabLPD','tabPrivateRegionalChange'].includes(id)).sort());
});


test('business clicks use the tab ledger and deduplicate with other tab clicks', async () => {
  const s = fakeStore();
  assert.ok(TAB_IDS.includes('tabBusiness'));
  await recordTabs(s, '2026-10-08', 'v1', ['tabBusiness', 'tabC']);
  assert.deepEqual(await recordTabs(s, '2026-10-08', 'v1', ['tabBusiness']), []);
  await recordTabs(s, '2026-10-08', 'v2', ['tabBusiness']);
  assert.deepEqual(count(s, '2026-10-08'), { tabBusiness: 2, tabC: 1 });
});

test('stats lists current top-level tabs without duplicate child choices',async()=>{const {default:vm}=await import('node:vm');const html=readFileSync(new URL('../stats.html',import.meta.url),'utf8');const source=html.slice(html.indexOf('const TAB_LABELS ='),html.indexOf('let tabData ='));const groups=vm.runInNewContext(source+';TAB_LABELS');const rows=groups.flatMap(g=>g[1]);const ids=Array.from(rows,r=>r[0]);assert.deepEqual(ids.sort(),['tabApply','tabBusiness','tabC','tabCY','tabCmp','tabFreeMaterials','tabGap','tabJLTR','tabLBG','tabLFAV','tabLGAP','tabLIC','tabLPL','tabLTR','tabLTRD','tabLUR','tabNL','tabNH','tabNewDeals','tabPBR','tabR','tabRegionalChange','tabSL','tabSub','tabTM','tabUV','tabV'].sort());assert.equal(new Set(ids).size,ids.length);assert.ok(ids.every(id=>TAB_IDS.includes(id)));assert.equal(rows.find(r=>r[0]==='tabR')[1],'단지 랭킹');assert.equal(rows.find(r=>r[0]==='tabNewDeals')[1],'오늘 발표');assert.equal(rows.find(r=>r[0]==='tabNH')[1],'신고가 (1개월 이내)');assert.equal(rows.find(r=>r[0]==='tabUV')[1],'저평가');});
