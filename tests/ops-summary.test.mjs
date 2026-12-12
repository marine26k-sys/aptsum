import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {listListingUsage} from '../shared/listing-usage.mjs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const ops=vm.runInNewContext(read('assets/ops-summary.js')+';opsSummary');
test('KST 월초와 환불, 재결제 및 상품별 결제액',()=>{
  const now=Date.parse('2026-12-01T00:01:00+09:00');
  const paid={status:'paid',price:4900,paidAt:now,product:'listings'};
  const r=ops.revenue([paid,{...paid,price:9900,product:'selection',paymentNumber:2},
    {...paid,paidAt:now-61000},{...paid,status:'refunded'},{...paid,status:'pending'}],now);
  assert.deepEqual({...r},{today:14800,month:14800,count:2,repeat:1,listings:4900,selection:9900});
});
test('수집 대기·지연·실패와 자정 직후 전날 회차 판정',()=>{
  const now=Date.parse('2026-12-12T18:00:00+09:00');
  const report={startedAt:new Date(now).toISOString(),finishedAt:new Date(now+60000).toISOString(),status:'success',fullScope:true};
  assert.equal(ops.batch(report,now+7*3600000)[0],'ok');
  assert.equal(ops.batch(report,now+11*3600000)[0],'waiting');
  assert.equal(ops.batch(report,now+12*3600000)[0],'warn');
  assert.equal(ops.batch({...report,failedMonths:[{}]},now+100000)[0],'warn');
});
test('분당 조회량은 지역별 저장 기록을 합산하고 공용 계정은 개인 요약에서 제외한다',async()=>{
  const now=Date.parse('2026-12-12T09:10:00Z');
  const blobs=[1,2].map(n=>({key:'hour:example:'+n+':2026121209'}));
  const store={list:async()=>({blobs}),get:async()=>({accountId:'example',lastAt:now,minutes:{202612120908:3,202612120909:2}})};
  const items=await listListingUsage(store,[],now);
  assert.equal(items[0].peakMinute,6);
  assert.equal(ops.usage([...items,{accountId:'shared',requests48h:300}]).requests,10);
});
test('동일 동·이름에 단지 ID가 여러 개면 실거래를 임의 배정하지 않는다',()=>{
  const c=vm.createContext({naverNameOf:()=>null});
  vm.runInContext(read('assets/listing-upgrade.js'),c);
  const row={apt:'가상',umd:'가동',area:84.95,ask:10};
  const idx=c.listingUpgradeEntityIndex('00000',[{...row,nid:'A'},{...row,nid:'B',ask:11}]);
  assert.equal(idx.entities.size,2);
  assert.equal(c.listingUpgradeFindEntity(idx,'00000',row),null);
});
test('사이트맵은 대표 주소가 있는 공개 페이지로만 구성된다',()=>{
  const routes=read('_redirects');
  const urls=[...read('sitemap.xml').matchAll(/<loc>https:\/\/aptsum.kr(.*?)<\/loc>/g)].map(m=>m[1]);
  assert.equal(new Set(urls).size,9);
  for(const path of urls){
    const file=path==='/'?'index.html':routes.split('\n').find(x=>x.startsWith(path+' ')&&x.endsWith(' 200')).split(' ')[1].slice(1);
    const html=read(file);
    assert.ok(html.includes('rel="canonical" href="https://aptsum.kr'+path+'"'),path);
    assert.ok(html.includes('name="description"'));
  }
});
