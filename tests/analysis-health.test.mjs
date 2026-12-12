import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisHealth} from '../netlify/functions/analysis-health.mjs';

test('분석 오류는 분당 한 번 저장하고 관리자에게만 최근 24시간을 표시한다',async t=>{
  const old=process.env.SUBSCRIBER_SESSION_SECRET;
  process.env.SUBSCRIBER_SESSION_SECRET='fixture';
  t.after(()=>{if(old===undefined)delete process.env.SUBSCRIBER_SESSION_SECRET;else process.env.SUBSCRIBER_SESSION_SECRET=old});
  const records=new Map();
  const store={get:async k=>records.get(k),getWithMetadata:async k=>records.has(k)?{data:records.get(k),etag:'v'}:null,setJSON:async(k,v)=>records.set(k,v)};
  const origin='https://example.test',now=Date.now();
  const call=(method,kind,offset=0,admin=false)=>analysisHealth(new Request(origin+'/?kind='+kind,{method,headers:{origin}}),()=>store,()=>admin,now+offset);
  assert.equal((await call('POST','invalid')).status,400);
  await call('POST','listing');
  await call('POST','listing',59000);
  assert.deepEqual([...records.values()],[{at:now}]);
  assert.equal((await call('GET','')).status,401);
  const read=async offset=>(await (await call('GET','',offset,true)).json()).alerts;
  assert.deepEqual(await read(0),[{kind:'listing',at:now}]);
  assert.deepEqual(await read(86400000),[]);
});
