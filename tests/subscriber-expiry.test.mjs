import test from 'node:test';
import assert from 'node:assert/strict';
import {expiryFromDate,isActive} from '../shared/subscribers.mjs';

test('구독 만료일은 실제 달력 날짜만 허용하고 KST 만료 시각과 해지를 적용한다',()=>{
  for(const date of ['2026-02-29','2026-04-31','2026-13-01']) assert.ok(Number.isNaN(expiryFromDate(date)));
  assert.equal(expiryFromDate(''),null);
  const expiresAt=expiryFromDate('2028-02-29');
  assert.equal(expiresAt,Date.parse('2028-02-29T14:59:59Z'));
  assert.equal(isActive({expiresAt},expiresAt-1),true);
  assert.equal(isActive({expiresAt},expiresAt),false);
  assert.equal(isActive({revoked:true,expiresAt},expiresAt-1),false);
});
