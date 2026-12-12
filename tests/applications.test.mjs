import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAIM_MAX_AGE_MS, claimCanRevealCode, validateApplication, createClaim, readClaim, newApplication, saveApplication, handleFeedback, applyConfig, applyProducts, expiryDateAfter, createPaymentRef, readPaymentRef, createPaymentParameters,
} from '../shared/applications.mjs';

function fakeStore() {
  const m = new Map(),versions=new Map();let version=0;
  return {
    m,
    async get(key, opts) { const v = m.get(key); return v === undefined ? null : (opts?.type === 'json' ? structuredClone(v) : JSON.stringify(v)); },
    async getWithMetadata(key){return m.has(key)?{data:structuredClone(m.get(key)),etag:versions.get(key)}:null;},
    async setJSON(key, v, opts) {
      if (opts?.onlyIfNew && m.has(key)) return { modified: false };
      if(opts?.onlyIfMatch&&opts.onlyIfMatch!==versions.get(key))return {modified:false};
      m.set(key, structuredClone(v));versions.set(key,String(++version)); return { modified: true };
    },
    async delete(key) { m.delete(key); },
    async list({ prefix }) { return { blobs: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }; },
  };
}

const ENV = { PAYAPP_USERID: 'aptsum', PAYAPP_LINKKEY: 'KEY', PAYAPP_LINKVAL: 'VAL' };
const FORM = { region: '서울시 관악구', budget: '5~7억', size: '30평대', movein: '입주 예정', condition: '중층 이상 / 300세대 이상 / 30년차 이하', phone: '010-1234-5678', email: 'a@b.com', agree: true };

test('validates the application form', () => {
  const ok = validateApplication(FORM);
  assert.equal(ok.data.phone, '01012345678');
  assert.equal(validateApplication({ ...FORM, region: ' ' }).error, 'region_required');
  assert.equal(validateApplication({ ...FORM, phone: '02-123-4567' }).error, 'invalid_phone');
  assert.equal(validateApplication({ ...FORM, email: 'nope' }).error, 'invalid_email');
  assert.equal(validateApplication({ ...FORM, agree: 'true' }).error, 'agree_required');
});

test('claim tokens are bound to the secret and id', () => {
  const claim = createClaim('s3cret', 'abc');
  assert.equal(readClaim('s3cret', claim), 'abc');
  assert.equal(readClaim('other', claim), null);
  assert.equal(readClaim('s3cret', 'xyz.' + claim.split('.')[1]), null);
  assert.equal(readClaim('s3cret', ''), null);
});

test('config defaults to 9,900 won for 30 days, the PayApp payment link, and needs all PayApp keys', () => {
  assert.deepEqual(applyConfig({}), { price: 9900, days: 30, payUrl: 'https://www.payapp.kr/L/z4l7c4', paymentEnabled: false });
  assert.equal(applyConfig(ENV).paymentEnabled, true);
  assert.equal(applyConfig({ ...ENV, APPLY_PRICE: '12000' }).price, 12000);
  assert.equal(applyConfig({ ...ENV, PAYAPP_LINK_URL: 'https://www.payapp.kr/L/other' }).payUrl, 'https://www.payapp.kr/L/other');
});

const NOW = Date.parse('2026-09-24T10:00:00+09:00');
async function setup({ createdAt = NOW - 60000 } = {}) {
  const appStore = fakeStore(), subStore = fakeStore();
  const app = newApplication(validateApplication(FORM).data, 9900, createdAt);
  await saveApplication(app, appStore);
  const feed = (extra, now = NOW) => handleFeedback({ userid: 'aptsum', linkkey: 'KEY', linkval: 'VAL', recvphone: '01012345678', mul_no: '777', price: '9900', ...extra },
    { env: ENV, appStore, subStore, now });
  const subs = () => [...subStore.m.keys()].filter(k => k.startsWith('sub:'));
  return { appStore, subStore, app, feed, subs };
}

test('payment link completion is matched to the application by phone and issues exactly one code', async () => {
  const { appStore, subStore, app, feed, subs } = await setup();
  assert.equal((await feed({ pay_state: '1' })).result, 'ignored');
  const r = await feed({ pay_state: '4', recvphone: '010-1234-5678' });
  assert.equal(r.result, 'issued');
  assert.equal(r.appId, app.id);
  const saved = await appStore.get(`app:${app.id}`, { type: 'json' });
  assert.equal(saved.status, 'paid');
  assert.equal(saved.mulNo, '777');
  const sub = await subStore.get(`sub:${saved.subId}`, { type: 'json' });
  assert.match(sub.code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(sub.orderId, app.id);
  assert.equal(sub.name, '신청 5678');
  assert.equal(sub.expiresAt, Date.parse('2026-10-24T23:59:59+09:00'));
  assert.ok(await subStore.get(`code:${sub.code.replace('-', '')}`, { type: 'json' }));
  // PayApp 재통보 — 코드를 또 만들지 않는다
  assert.equal((await feed({ pay_state: '4' })).result, 'already_issued');
  assert.equal(subs().length, 1);
});

test('payment without a matching application still issues a code for the operator', async () => {
  const { appStore, subStore, app, feed, subs } = await setup();
  const r = await feed({ pay_state: '4', recvphone: '01099998888', mul_no: '888' });
  assert.equal(r.result, 'issued_unmatched');
  const orphan = await appStore.get(`app:${r.appId}`, { type: 'json' });
  assert.equal(orphan.unmatched, true);
  assert.equal(orphan.phone, '01099998888');
  assert.equal((await subStore.get(`sub:${r.subId}`, { type: 'json' })).name, '결제 8888');
  // 원래 신청서는 그대로 결제 대기
  assert.equal((await appStore.get(`app:${app.id}`, { type: 'json' })).status, 'pending');
  assert.equal((await feed({ pay_state: '4', recvphone: '01099998888', mul_no: '888' })).result, 'already_issued');
  assert.equal(subs().length, 1);
});

test('an application older than 24 hours is not matched', async () => {
  const { app, appStore, feed } = await setup({ createdAt: NOW - 25 * 3600000 });
  assert.equal((await feed({ pay_state: '4' })).result, 'issued_unmatched');
  assert.equal((await appStore.get(`app:${app.id}`, { type: 'json' })).status, 'pending');
});

test('refund revokes the issued code', async () => {
  const { appStore, subStore, app, feed } = await setup();
  await feed({ pay_state: '4' });
  assert.equal((await feed({ pay_state: '9' })).result, 'refunded');
  const saved = await appStore.get(`app:${app.id}`, { type: 'json' });
  assert.equal(saved.status, 'refunded');
  assert.equal((await subStore.get(`sub:${saved.subId}`, { type: 'json' })).revoked, true);
  assert.equal((await feed({ pay_state: '64', mul_no: '12345' })).result, 'unknown_payment');
});

test('ignores other products and rejects wrong credentials', async () => {
  const { appStore, subStore, app, feed } = await setup();
  assert.deepEqual(await feed({ pay_state: '4', linkval: 'nope' }), { ok: false, reason: 'bad_credentials' });
  assert.deepEqual(await feed({ pay_state: '4', userid: 'someone' }), { ok: false, reason: 'bad_credentials' });
  assert.equal((await feed({ pay_state: '4', price: '30000' })).result, 'other_product');
  assert.equal((await appStore.get(`app:${app.id}`, { type: 'json' })).status, 'pending');
  assert.equal(subStore.m.size, 0);
});

test('a newer application by the same phone receives the payment', async () => {
  const { appStore, feed } = await setup();
  const newer = newApplication(validateApplication({ ...FORM, region: '수원시' }).data, 9900, NOW - 1000);
  await saveApplication(newer, appStore);
  assert.equal((await feed({ pay_state: '4' })).appId, newer.id);
});

test('concurrent duplicate notifications issue only one code', async () => {
  const { feed, subs } = await setup();
  const results = await Promise.all([feed({ pay_state: '4' }), feed({ pay_state: '4' })]);
  assert.equal(results.filter(r=>r.result==='issued').length,1);
  assert.equal(results.filter(r=>r.reason==='issuance_in_progress'||r.result==='already_issued').length,1);
  assert.equal((await feed({pay_state:'4'})).result,'already_issued');
  assert.equal(subs().length, 1);
});

test('a canceled payment request marks the application canceled, and a later payment still matches it', async () => {
  const { appStore, app, feed } = await setup();
  assert.equal((await feed({ pay_state: '8', mul_no: '' })).result, 'canceled');
  assert.equal((await appStore.get(`app:${app.id}`, { type: 'json' })).status, 'canceled');
  assert.equal((await feed({ pay_state: '16', mul_no: '' })).result, 'ignored');
  const r = await feed({ pay_state: '4' });
  assert.equal(r.result, 'issued');
  assert.equal(r.appId, app.id);
});

test('expiry date is counted in KST', () => {
  assert.equal(expiryDateAfter(30, Date.parse('2026-09-24T23:30:00+09:00')), '2026-10-24');
});


test('two products use their own payment links and mail requirements', () => {
  const [basic, premium] = applyProducts(ENV);
  assert.equal(basic.price, 4900);
  assert.equal(basic.payUrl, 'https://www.payapp.kr/L/z4lCk5');
  assert.equal(basic.paymentEnabled, true);
  assert.equal(basic.includesMail, false);
  assert.equal(premium.price, 9900);
  assert.equal(premium.includesMail, true);
  assert.equal(applyProducts({})[0].paymentEnabled, false);
  const validated = validateApplication({ product: 'listings', phone: FORM.phone, agree: true });
  assert.equal(validated.data.email, '');
  assert.equal(validated.data.region, '');
  assert.equal(validateApplication({ ...FORM, product: 'unknown' }).error, 'invalid_product');
});

test('same phone applications are matched by price and cancellation targets the right product', async () => {
  const appStore = fakeStore(), subStore = fakeStore();
  const basic = newApplication(validateApplication({ product: 'listings', phone: FORM.phone, agree: true }).data, 4900, NOW);
  const premium = newApplication(validateApplication(FORM).data, 9900, NOW);
  await saveApplication(basic, appStore);
  await saveApplication(premium, appStore);
  const feedback = extra => handleFeedback({ userid: ENV.PAYAPP_USERID, linkkey: ENV.PAYAPP_LINKKEY, linkval: ENV.PAYAPP_LINKVAL, recvphone: FORM.phone, ...extra }, { env: ENV, appStore, subStore, now: NOW });
  await feedback({ pay_state: '8', price: '4900' });
  assert.equal(appStore.m.get(`app:${basic.id}`).status, 'canceled');
  assert.equal(appStore.m.get(`app:${premium.id}`).status, 'pending');
  const result = await feedback({ pay_state: '4', price: '4900', mul_no: 'basic-payment' });
  assert.equal(result.appId, basic.id);
  assert.equal(appStore.m.get(`app:${basic.id}`).includesMail, false);
  assert.equal(subStore.m.get(`sub:${result.subId}`).scope, 'listings');
  const second = await feedback({ pay_state: '4', price: '9900', mul_no: 'premium-payment' });
  assert.equal(second.appId, premium.id);
  assert.equal(appStore.m.get(`app:${premium.id}`).includesMail, true);
  await feedback({ pay_state: '9', mul_no: 'basic-payment' });
  assert.equal(subStore.m.get(`sub:${result.subId}`).revoked, true);
  assert.equal(subStore.m.get(`sub:${second.subId}`).revoked, false);
});


test('phone-free applications match signed order references, preserve conditions, and support refund/retry', async()=>{
  const appStore=fakeStore(),subStore=fakeStore();
  const env={...ENV,SUBSCRIBER_SESSION_SECRET:'secret'};
  const app=newApplication(validateApplication({...FORM,phone:undefined}).data,9900,NOW);
  app.paymentMode='order';await saveApplication(app,appStore);
  assert.equal(app.phone,'');assert.equal([...appStore.m.keys()].some(k=>k.startsWith('phone:')),false);
  const ref=createPaymentRef('secret',app.id);
  assert.equal(readPaymentRef('secret',ref),app.id);
  assert.equal(readClaim('secret',ref.replace('aptsum:','')),null);
  const feed=extra=>handleFeedback({userid:ENV.PAYAPP_USERID,linkkey:ENV.PAYAPP_LINKKEY,linkval:ENV.PAYAPP_LINKVAL,var1:ref,price:'9900',recvphone:'01099998888',mul_no:'new-payment',...extra},{env,appStore,subStore,now:NOW});
  assert.equal((await feed({pay_state:'4',var1:ref+'x'})).reason,'invalid_payment_ref');
  assert.equal((await feed({pay_state:'4',price:'4900'})).reason,'payment_product_mismatch');
  assert.equal((await feed({pay_state:'4',mul_no:''})).reason,'invalid_payment_details');
  assert.equal((await feed({pay_state:'8'})).result,'canceled');
  const paid=await feed({pay_state:'4'});assert.equal(paid.appId,app.id);
  const saved=appStore.m.get(`app:${app.id}`);assert.equal(saved.phone,'01099998888');assert.equal(saved.email,FORM.email);assert.equal(saved.region,FORM.region);assert.equal(saved.unmatched,undefined);
  assert.equal((await feed({pay_state:'4'})).result,'already_issued');
  assert.equal((await feed({pay_state:'9'})).result,'refunded');
  assert.equal((await feed({pay_state:'9'})).result,'refunded');
  assert.equal((await feed({pay_state:'4'})).result,'refunded');
  assert.equal(subStore.m.get(`sub:${paid.subId}`).revoked,true);
});
test('same buyer phone cannot replace signed order matching for different purchases',async()=>{
  const appStore=fakeStore(),subStore=fakeStore(),env={...ENV,SUBSCRIBER_SESSION_SECRET:'secret'};
  const first=newApplication(validateApplication({...FORM,phone:undefined}).data,9900,NOW);
  const second=newApplication(validateApplication({...FORM,phone:undefined,region:'부산'}).data,9900,NOW);
  await saveApplication(first,appStore);await saveApplication(second,appStore);
  const r=await handleFeedback({userid:ENV.PAYAPP_USERID,linkkey:ENV.PAYAPP_LINKKEY,linkval:ENV.PAYAPP_LINKVAL,price:'9900',pay_state:'4',recvphone:FORM.phone,mul_no:'order-first',var1:createPaymentRef('secret',first.id)},{env,appStore,subStore,now:NOW});
  assert.equal(r.appId,first.id);assert.equal(appStore.m.get(`app:${second.id}`).status,'pending');
  const conflict=await handleFeedback({userid:ENV.PAYAPP_USERID,linkkey:ENV.PAYAPP_LINKKEY,linkval:ENV.PAYAPP_LINKVAL,price:'9900',pay_state:'4',recvphone:FORM.phone,mul_no:'order-first',var1:createPaymentRef('secret',second.id)},{env,appStore,subStore,now:NOW});
  assert.equal(conflict.reason,'payment_order_mismatch');
});

test('checkout parameters go directly to payment methods without a request message',()=>{
  for(const product of ['listings','selection']){
    const price=product==='listings'?4900:9900;
    const app={id:'order123',product,price};
    const env={...ENV,SUBSCRIBER_SESSION_SECRET:'secret'};
    const p=createPaymentParameters(app,env,'https://preview.test');
    assert.equal(p.redirectpay,'1');assert.equal(p.smsuse,'n');
    assert.equal(p.price,price);assert.equal(readPaymentRef('secret',p.var1),app.id);
    assert.equal(p.returnurl,'https://preview.test/apply.html');
    assert.equal('recvphone' in p,false);assert.equal('linkkey' in p,false);assert.equal('linkval' in p,false);
  }
});

test('a delayed duplicate arriving after the payment index is claimed does not issue twice',async()=>{
  const {appStore,feed,subs}=await setup();
  const original=appStore.setJSON;let resume,claimed;
  const barrier=new Promise(r=>claimed=r),wait=new Promise(r=>resume=r);
  appStore.setJSON=async(key,value,opts)=>{const result=await original(key,value,opts);if(key==='mul:777'&&opts?.onlyIfNew){claimed();await wait;}return result;};
  const first=feed({pay_state:'4'});await barrier;
  const second=await feed({pay_state:'4'});assert.equal(second.reason,'issuance_in_progress');
  resume();assert.equal((await first).result,'issued');assert.equal(subs().length,1);
  assert.equal((await feed({pay_state:'4'})).result,'already_issued');
});
test('expired issuance locks allow retry after an interrupted worker',async()=>{
  const {appStore,feed,subs}=await setup();
  await appStore.setJSON('issue:777',{owner:'interrupted',expiresAt:NOW-1});
  assert.equal((await feed({pay_state:'4'})).result,'issued');assert.equal(subs().length,1);
});

test('refund overlapping code issuance retries and then revokes the issued code',async()=>{
  const {appStore,subStore,feed}=await setup();const original=appStore.setJSON;let resume,claimed;
  const barrier=new Promise(r=>claimed=r),wait=new Promise(r=>resume=r);
  appStore.setJSON=async(key,value,opts)=>{const result=await original(key,value,opts);if(key==='mul:777'&&opts?.onlyIfNew){claimed();await wait;}return result;};
  const paid=feed({pay_state:'4'});await barrier;
  assert.equal((await feed({pay_state:'9'})).reason,'issuance_in_progress');
  resume();const result=await paid;
  assert.equal((await feed({pay_state:'9'})).result,'refunded');
  assert.equal(subStore.m.get(`sub:${result.subId}`).revoked,true);
});

 test('결제 확인 토큰 만료와 재발급 차단은 개인 세션을 변경하지 않는다',()=>{
 const now=Date.now(), app={createdAt:now};
 const token=createClaim('synthetic-secret','test-id',now);
 assert.equal(readClaim('synthetic-secret',token,now),'test-id');
 assert.equal(readClaim('synthetic-secret',token,now+CLAIM_MAX_AGE_MS),null);
 assert.equal(claimCanRevealCode(app,{gen:1},now),true);
 assert.equal(claimCanRevealCode(app,{gen:2},now),false);
 assert.equal(claimCanRevealCode(app,{gen:1},now+CLAIM_MAX_AGE_MS),false);
 });

test('두 상품의 결제 통보 HTTP 처리와 코드 발급, 중복 승인, 환불, 지연 승인을 연속 검증한다',async()=>{
  const {processFeedbackRequest}=await import('../netlify/functions/payapp-feedback.mjs');
  const {isActive}=await import('../shared/subscribers.mjs');
  const env={...ENV,SUBSCRIBER_SESSION_SECRET:'test-only'};
  const appStore=fakeStore(),subStore=fakeStore();
  for(const product of applyProducts(env)){
    const app=newApplication({...FORM,phone:'',product:product.id},product.price,NOW);
    app.paymentMode='order';
    await saveApplication(app,appStore);
    const params=createPaymentParameters(app,env,'https://preview.example');
    const send=async(pay_state,price=params.price)=>{
      const body=new URLSearchParams({pay_state,price,userid:params.userid,var1:params.var1,
        linkkey:env.PAYAPP_LINKKEY,linkval:env.PAYAPP_LINKVAL,recvphone:'01000000000',mul_no:'fixture-'+product.id});
      const response=await processFeedbackRequest(new Request(params.feedbackurl,{method:'POST',body}),
        p=>handleFeedback(p,{env,appStore,subStore,now:NOW}));
      return [response.status,await response.text()];
    };
    const ok=[200,'SUCCESS'];
    const read=()=>appStore.m.get('app:'+app.id);
    assert.deepEqual(await send('1'),ok);
    assert.deepEqual(await send('4',1),[403,'FAIL']);
    assert.equal(read().status,'pending');
    assert.deepEqual(await send('4'),ok);
    const subId=read().subId;
    const sub=()=>subStore.m.get('sub:'+subId);
    assert.equal(read().status,'paid');
    assert.equal(sub().product,product.id);
    assert.equal(sub().scope,'listings');
    assert.equal(isActive(sub(),NOW),true);
    assert.equal(read().includesMail,product.includesMail);
    assert.deepEqual(await send('4'),ok);
    assert.equal(read().subId,subId);
    for(const state of ['9','64','4']) {
      assert.deepEqual(await send(state),ok);
      assert.equal(read().status,'refunded');
      assert.equal(isActive(sub(),NOW),false);
    }
  }
  assert.equal([...subStore.m.keys()].filter(k=>k.startsWith('sub:')).length,2);
});

test('결제번호가 없는 결제 완료 통보는 이용권을 만들지 않는다',async()=>{
  const {feed,subs}=await setup();
  for(const mul_no of ['', '   '])assert.equal((await feed({pay_state:'4',mul_no})).ok,false);
  assert.equal(subs().length,0);
});
test('환불 직후 기존 로그인 권한이 회수되고 중복 통보로 재발급되지 않는다',async()=>{
  const {createPersonalSession,getSubscriberSession}=await import('../shared/subscribers.mjs');
  const {COOKIE_NAME}=await import('../shared/sessions.mjs');
  const {feed,subStore,subs}=await setup({createdAt:Date.now()-1000});
  const now=Date.now(),secret='test-session';
  await feed({pay_state:'4'},now);
  const sub=await subStore.get(subs()[0],{type:'json'});
  const {token}=createPersonalSession(secret,sub);
  const request=new Request('https://example.test',{headers:{cookie:COOKIE_NAME+'='+token}});
  const current=()=>getSubscriberSession(request,secret,subStore);
  assert.ok(await current());
  for(const state of ['64','9','4']){
    await feed({pay_state:state},now+1000);
    assert.equal(await current(),null);
  }
  assert.equal(subs().length,1);
});
