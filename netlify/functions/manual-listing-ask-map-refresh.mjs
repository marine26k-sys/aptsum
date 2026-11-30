import { hasValidStatsSession } from "../../shared/sessions.mjs";

const REPO='marine26k-sys/aptsum';
const WORKFLOW='build-listing-ask-map.yml';
const PREVIEW_ORIGIN=/^https:\/\/deploy-preview-\d+--aptsum\.netlify\.app$/;
const ALLOWED_ORIGINS=/^https:\/\/(?:www\.)?aptsum\.kr$/;
let lastDispatchAt=0;
export const config={path:'/api/manual-listing-ask-map-refresh'};

function json(data,status=200){
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','Pragma':'no-cache','Vary':'Cookie'}});
}

export default async request=>{
  if(request.method!=='POST')return json({message:'POST 요청만 허용됩니다.'},405);
  const origin=request.headers.get('origin')||'';
  if(PREVIEW_ORIGIN.test(origin))return json({message:'수동 갱신은 운영 사이트에서만 실행할 수 있습니다.'},403);
  if(!ALLOWED_ORIGINS.test(origin))return json({message:'허용되지 않은 요청입니다.'},403);
  const sessionSecret=process.env.SUBSCRIBER_SESSION_SECRET;
  if(!sessionSecret||!process.env.STATS_ACCESS_CODE)return json({message:'관리자 인증 설정이 필요합니다.'},503);
  if(!hasValidStatsSession(request,sessionSecret))return json({message:'관리자 로그인 후 다시 시도해주세요.'},401);
  const token=process.env.GITHUB_ACTIONS_TOKEN;
  if(!token)return json({message:'수동 갱신 연동 설정이 필요합니다.'},503);
  if(Date.now()-lastDispatchAt<60_000)return json({message:'이미 갱신을 요청했습니다. 잠시 후 다시 시도해주세요.'},429);
  lastDispatchAt=Date.now();
  try{
    const response=await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,{
      method:'POST',
      headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
      body:JSON.stringify({ref:'main'}),
      signal:AbortSignal.timeout(15_000),
    });
    if(response.status!==204)throw new Error('GitHub workflow dispatch failed');
    return json({ok:true,message:'네이버 호가지수 수동 갱신을 실행했습니다.'});
  }catch{
    // GitHub may accept the request even if its response is interrupted, so keep the cooldown.
    return json({message:'GitHub 갱신 실행 요청에 실패했습니다. 잠시 후 다시 시도해주세요.'},502);
  }
};
