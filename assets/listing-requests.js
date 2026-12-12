// 실매물 응답은 메모리에서만 공유한다. 조회 취소와 구독 상태 변경을 구분한다.
const listingRequests = (() => {
  const cache = new Map(), pending = new Map();
  let generation = 0;
  function clear(){
    generation++;
    cache.clear();
    pending.clear();
  }
  async function read(url, {trial, signal, retain}){
    const key = (trial ? 'trial:' : 'member:') + url;
    signal?.throwIfAborted();
    const cached = cache.get(key);
    if(cached && cached.until > Date.now()) return cached.data;
    cache.delete(key);
    const active = pending.get(key);
    if(active && active.signal === signal) return active.promise;
    const started = generation;
    const promise = (async()=>{
      const r = await fetch(url,{credentials:'same-origin',cache:'no-store',signal});
      if(r.status===401 || r.status===403) throw Object.assign(new Error('비공개 탭 인증이 필요합니다.'),{auth:true});
      if(!r.ok) throw await listingApiError(r);
      const data = await r.json();
      signal?.throwIfAborted();
      if(started!==generation) throw new DOMException('구독 상태 변경','AbortError');
      if(retain){
        cache.set(key,{data,until:Date.now()+60000});
        if(cache.size>24)cache.delete(cache.keys().next().value);
      }
      return data;
    })();
    pending.set(key,{signal,promise});
    try {return await promise;}
    finally {if(pending.get(key)?.promise===promise) pending.delete(key);}
  }
  return {read,clear};
})();
