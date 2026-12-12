import test from 'node:test';import assert from 'node:assert/strict';
test('concurrent month reads share a revision and never query RTMS; unavailable upstream uses saved snapshot',async()=>{const prior=globalThis.fetch;try{const calls=[],sha='a'.repeat(40);globalThis.fetch=async url=>{calls.push(url);if(url.includes('api.github.com'))return Response.json({sha});if(url.includes('202609'))return Response.json({items:[{ym:'202609'}]});if(url.includes('raw.githubusercontent.com'))return new Response('',{status:503});return Response.json({items:[{ym:'202608',saved:true}]});};const {latestTradeMonth}=await import('../shared/latest-trade-data.mjs');const data=await Promise.all(['202609','202608'].map(ym=>latestTradeMonth('https://site.test','analyze','11680',ym)));assert.equal(calls.filter(x=>x.includes('api.github.com')).length,1);assert.ok(calls.filter(x=>x.includes('raw.githubusercontent.com')).every(x=>x.includes(sha)));assert.equal(data[1].items[0].saved,true);assert.ok(calls.every(x=>!x.includes('apis.data.go.kr')));assert.equal(await latestTradeMonth('https://site.test','analyze','../bad','202609'),null);}finally{globalThis.fetch=prior;}});

test('다른 달 거래가 섞이면 배포본을 확인하고 배포본도 잘못되면 실패로 반환한다', async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('api.github.com')) return Response.json({sha:'b'.repeat(40)});
    if(url.includes('raw.githubusercontent.com')) return Response.json({items:[{ym:'202601'},{ym:'202602'}]});
    return Response.json({ym:'202601', items:[]});
  });
  const {latestTradeMonth}=await import('../shared/latest-trade-data.mjs?month-check');
  const load=ym=>latestTradeMonth('https://site.test','rent','11680',ym);
  assert.deepEqual(await load('202601'),{ym:'202601',items:[]});
  assert.equal(await load('202602'),null);
});
