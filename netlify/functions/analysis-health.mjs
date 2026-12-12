import {getStore} from '@netlify/blobs';
import {hasValidStatsSession} from '../../shared/sessions.mjs';

export const config={path:'/api/analysis-health'};
const kinds=['trade','listing','upgrade'];
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});
export default request=>analysisHealth(request,()=>getStore('analysis-health'),hasValidStatsSession);

export async function analysisHealth(request,open,authorized,now=Date.now()){
  const url=new URL(request.url);
  const scope=url.hostname.endsWith('.netlify.app')&&url.hostname!=='aptsum.netlify.app'?'preview':'live';
  // 고정된 세 종류의 마지막 오류 시각만 기록한다. 요청 본문·주소·검색 조건은 저장하지 않는다.
  if(request.method==='POST'){
    const kind=url.searchParams.get('kind');
    if(request.headers.get('origin')!==url.origin||!kinds.includes(kind))return reply({ok:false},400);
    const store=open(),key=scope+':'+kind;
    const prev=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
    if(!prev||now-prev.data.at>=60000){
      await store.setJSON(key,{at:now},prev?{onlyIfMatch:prev.etag}:{onlyIfNew:true});
    }
    return reply({ok:true});
  }
  if(request.method!=='GET')return reply({ok:false},405);
  const secret=process.env.SUBSCRIBER_SESSION_SECRET;
  if(!secret||!authorized(request,secret))return reply({ok:false},401);
  const store=open();
  const alerts=await Promise.all(kinds.map(async kind=>{
    const data=await store.get(scope+':'+kind,{type:'json',consistency:'strong'});
    return data?.at>now-86400000&&data.at<=now?{kind,at:data.at}:null;
  }));
  return reply({alerts:alerts.filter(Boolean).sort((a,b)=>b.at-a.at)});
}
