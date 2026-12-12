import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentSequences } from '../shared/payment-sequences.mjs';
import { recordPaymentNumber } from '../shared/applications.mjs';

function fakeStore() {
  const data = new Map(), versions = new Map();
  let version = 0;
  return {
    data,
    async getWithMetadata(key) {
      return data.has(key) ? { data: structuredClone(data.get(key)), etag: versions.get(key) } : null;
    },
    async setJSON(key, value, options = {}) {
      if (options.onlyIfNew && data.has(key)) return { modified: false };
      if (options.onlyIfMatch && versions.get(key) !== options.onlyIfMatch) return { modified: false };
      data.set(key, structuredClone(value));
      versions.set(key, String(++version));
      return { modified: true };
    },
  };
}

test('same-phone payments share one sequence across 9,900-won and 4,900-won products', () => {
  const rows = [
    { id: 'first', phone: '010-1234-5678', product: 'selection', price: 9900, status: 'paid', paidAt: 100 },
    { id: 'second', phone: '01012345678', product: 'listings', price: 4900, status: 'paid', paidAt: 200 },
    { id: 'refunded', phone: '01012345678', product: 'selection', price: 9900, status: 'refunded', paidAt: 300 },
    { id: 'pending', phone: '01012345678', product: 'listings', price: 4900, status: 'pending', createdAt: 400 },
    { id: 'other-buyer', phone: '010-9876-5432', product: 'selection', price: 9900, status: 'paid', paidAt: 150 },
  ];
  const sequences = paymentSequences(rows);
  assert.equal(sequences.get('first'), 1);
  assert.equal(sequences.get('second'), 2);
  assert.equal(sequences.get('refunded'), 3);
  assert.equal(sequences.has('pending'), false);
  assert.equal(sequences.get('other-buyer'), 1);
});

test('payment counter handles concurrent products and repeated notifications without exposing identifiers', async () => {
  const store = fakeStore();
  const secret = 'test-only-secret';
  const [first, second] = await Promise.all([
    recordPaymentNumber(store, secret, '010-1234-5678', 'payment-9900'),
    recordPaymentNumber(store, secret, '01012345678', 'payment-4900'),
  ]);
  assert.deepEqual([first, second].sort(), [1, 2]);
  assert.equal(await recordPaymentNumber(store, secret, '010 1234 5678', 'payment-9900'), first);
  const stored = JSON.stringify([...store.data.entries()]);
  assert.equal(stored.includes('01012345678'), false);
  assert.equal(stored.includes('payment-9900'), false);
  assert.equal(stored.includes('payment-4900'), false);
});

test('결제 시각이 비어 있는 행은 다음 구매의 회차를 밀지 않는다',()=>{
  const rows=[null,'',' ',0,-1,'100'].map((paidAt,id)=>({id,phone:'00000000000',status:'paid',paidAt}));
  assert.deepEqual([...paymentSequences(rows)],[[5,1]]);
});
