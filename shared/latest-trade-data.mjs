// Snapshot each data revision for five minutes; concurrent month reads share it.
const REPO='marine26k-sys/aptsum';const revisions=new Map();
const monthSnapshots=new Map();
const MONTH_CACHE_MS=300000;
const EMPTY_MONTH_CACHE_MS=60000;
const MAX_MONTH_CACHE_ENTRIES=24;
function rememberMonth(key,data,ttl){
 monthSnapshots.delete(key);
 monthSnapshots.set(key,{data,expires:Date.now()+ttl});
 while(monthSnapshots.size>MAX_MONTH_CACHE_ENTRIES)monthSnapshots.delete(monthSnapshots.keys().next().value);
 return data;
}
async function latestRevision(origin){
 const preview=String(origin||'').match(/^https?:\/\/deploy-preview-(\d+)--/i)?.[1]||'';
 const key=preview?`pr-${preview}`:'main';
 const cached=revisions.get(key);
 if(cached?.sha&&cached.expires>Date.now())return cached.sha;
 if(cached?.pending)return cached.pending;
 const pending=(async()=>{
  const url=preview?`https://api.github.com/repos/${REPO}/pulls/${preview}`:`https://api.github.com/repos/${REPO}/commits/main`;
  const r=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('revision');const d=await r.json();
  const sha=preview?d?.head?.sha:d?.sha;
  if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('revision');
  revisions.set(key,{sha,expires:Date.now()+300000});return sha;
 })();
 revisions.set(key,{pending});
 try{return await pending;}finally{if(revisions.get(key)?.pending===pending)revisions.delete(key);}
}
function matchesMonth(data, ym){
 return Array.isArray(data?.items) && (data.ym === undefined || data.ym === ym)
  && data.items.every(item => item?.ym === ym);
}
export async function latestTradeMonth(origin,kind,lawd,ym){
 if(!['analyze','presale','rent'].includes(kind)||!/^(?:\d{5}|(?:BC|HS|IC)-[가-힣]+)$/.test(lawd)||!/^\d{6}$/.test(ym))return null;
 const path=`data/${kind}/${encodeURIComponent(lawd)}/${ym}.json`;
 let sha='';
 try{sha=await latestRevision(origin);}catch{}
 const key=`${origin}|${sha||'current'}|${path}`;
 const cached=monthSnapshots.get(key);
 if(cached?.pending)return cached.pending;
 if(cached&&cached.expires>Date.now()){
  monthSnapshots.delete(key);monthSnapshots.set(key,cached);return cached.data;
 }
 const pending=(async()=>{
  if(sha){
   try{const r=await fetch(`https://raw.githubusercontent.com/${REPO}/${sha}/${path}`,{signal:AbortSignal.timeout(15000)});if(r.ok){const d=await r.json();if(matchesMonth(d, ym))return d;}}catch{}
  }
  // Keep the already deployed snapshot available during a temporary upstream outage.
  try{const r=await fetch(`${origin}/${path}`,{signal:AbortSignal.timeout(10000)});const d=r.ok?await r.json():null;return matchesMonth(d, ym)?d:null;}catch{return null;}
 })();
 monthSnapshots.set(key,{pending});
 try{
  const data=await pending;
  return rememberMonth(key,data,data?MONTH_CACHE_MS:EMPTY_MONTH_CACHE_MS);
 }catch{
  monthSnapshots.delete(key);return null;
 }
}
