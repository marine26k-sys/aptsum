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

test('개인 구독의 연장·해지·재발급과 조회 실패를 현재 저장 정보에 따라 반영한다',async()=>{
  const {createPersonalSession,getSubscriberSession}=await import('../shared/subscribers.mjs');
  const {COOKIE_NAME}=await import('../shared/sessions.mjs');
  const {hasListingsAccess}=await import('../netlify/functions/listings.mjs');
  const secret='fixture-only';
  const sub={id:'example',scope:'listings',gen:1,revoked:false,expiresAt:Date.now()+60000};
  const {token}=createPersonalSession(secret,sub);
  const req=new Request('https://example.test',{headers:{Cookie:COOKIE_NAME+'='+token}});
  const store={get:async()=>({...sub})};
  const allowed=async()=>hasListingsAccess(await getSubscriberSession(req,secret,store));
  assert.equal(await allowed(),true);
  sub.expiresAt=Date.now()-1;
  assert.equal(await allowed(),false);
  sub.expiresAt=Date.now()+60000;
  assert.equal(await allowed(),true);
  sub.revoked=true;
  assert.equal(await allowed(),false);
  sub.revoked=false;
  sub.scope='other';
  assert.equal(await allowed(),false);
  sub.scope='listings';
  sub.gen++;
  assert.equal(await allowed(),false);
  sub.gen--;
  store.get=async()=>{throw Error('unavailable')};
  assert.equal(await allowed(),false);
});
