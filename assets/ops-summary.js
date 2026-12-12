// 관리자용 집계. 개별 결제 및 계정 식별자를 보관하지 않는다.
const opsSummary = (() => {
  const day=86400000, kst=9*3600000;
  const date=t=>new Date(t+kst).toISOString().slice(0,10);
  function revenue(apps,now=Date.now()){
    const result={today:0,month:0,count:0,repeat:0,listings:0,selection:0};
    const today=date(now);
    for(const app of apps){
      const paid=Number(app.paidAt), price=Number(app.price);
      if(app.status!=='paid'||!(paid>0&&paid<=now&&price>0&&Number.isFinite(price)))continue;
      const when=date(paid);
      if(when.slice(0,7)!==today.slice(0,7))continue;
      result.month+=price;
      if(when===today)result.today+=price;
      result.count++;
      if(Number(app.paymentNumber)>1)result.repeat++;
      if(['listings','selection'].includes(app.product))result[app.product]+=price;
    }
    return result;
  }
  function usage(items){
    const personal=items.filter(x=>x.accountId!=='shared'&&x.requests48h>0);
    return {accounts:personal.length,requests:personal.reduce((n,x)=>n+x.requests48h,0),
      flagged:personal.filter(x=>x.suspicious).length,peak:Math.max(0,...personal.map(x=>x.peakHour))};
  }
  function batch(report,now=Date.now()){
    const started=Date.parse(report?.startedAt),end=Date.parse(report?.finishedAt);
    const failed=report?.failedMonths?.length||0,steps=report?.failedSteps?.length||0;
    if(!(started<=end&&end<=now+60000))return ['warn','상태 확인 필요'];
    if(report.status!=='success'||failed||steps)return ['warn',`수집 오류 · 지역·월 ${failed}건 · 후속 작업 ${steps}건`];
    if(!report.fullScope)return ['warn','부분 수집 · 전체 수집 확인 필요'];
    const midnight=Math.floor((now+kst)/day)*day-kst;
    const slot=[-6,5,12,18].map(h=>midnight+h*3600000).filter(t=>t<=now).at(-1);
    if(started<slot)return now-slot>=3600000?['warn','예정 시각 1시간 경과 · 수집 확인 필요']:['waiting','이번 회차 완료 대기'];
    return ['ok','정상'];
  }
  function show(id,values,note){
    const box=document.getElementById(id);
    if(!box)return;
    box.replaceChildren();
    for(const [label,value] of values){
      const card=document.createElement('div'),b=document.createElement('b');
      card.textContent=label;b.textContent=value;card.append(b);box.append(card);
    }
    if(note){const p=document.createElement('small');p.textContent=note;box.append(p);}
  }
  function payments(apps){
    const r=revenue(apps),won=n=>n.toLocaleString('ko-KR')+'원';
    show('opsRevenue',[['오늘 결제액',won(r.today)],['이번 달 결제액',won(r.month)],['이번 달 결제',r.count+'건'],['재결제 비중',r.count?(100*r.repeat/r.count).toFixed(1)+'%':'—']],
      `이번 달 실매물 ${won(r.listings)} · 선별 메일 포함 ${won(r.selection)} · 환불 제외, 보관 중인 결제 건수 기준`);
  }
  function subscribers(subs,items){
    const now=Date.now(),soon=subs.filter(x=>!x.revoked&&x.expiresAt>now&&x.expiresAt<=now+7*day).length;
    const rows=[['7일 내 만료',soon+'개']];
    if(items){
      const u=usage(items);
      rows.push(['48시간 개인 계정',u.accounts+'개'],['개인 계정 요청',u.requests.toLocaleString()+'회'],['조회량 확인 대상',u.flagged+'개']);
    }
    show('opsUsage',rows,items?'공용 코드 제외 · 여러 지역을 한 번에 조회해도 경고가 표시될 수 있습니다.':'사용량 조회 실패');
  }
  let timer;
  async function analysisStatus(){
    const box=document.getElementById('opsAnalysis');
    if(!box)return;
    const labels={trade:'실거래',listing:'실매물',upgrade:'갈아타기'};
    try{
      const response=await fetch('/api/analysis-health',{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error();
      const {alerts}=await response.json();
      box.dataset.level=alerts.length?'warn':'ok';
      box.textContent=alerts.length?'최근 24시간 분석 오류 신고 · '+alerts.map(x=>labels[x.kind]+' '+new Date(x.at+kst).toISOString().slice(5,16).replace('T',' ')).join(' / ')+' KST':'최근 24시간 분석 오류 신고 없음';
    }catch{box.dataset.level='warn';box.textContent='분석 오류 기록을 불러오지 못했습니다.';}
  }
  function monitor(){
    clearInterval(timer);
    const box=document.getElementById('opsBatch');
    if(!box)return;
    let busy=false;
    async function refresh(){
      if(!box.isConnected){clearInterval(timer);return;}
      if(document.hidden||busy)return;
      busy=true;
      const health=analysisStatus();
      try{
        const r=await fetch('/api/dashboard-data?kind=trade-status',{cache:'no-store',signal:AbortSignal.timeout(15000)});
        if(!r.ok)throw Error();
        const d=await r.json(),[level,text]=batch(d);
        box.dataset.level=level;
        box.textContent='실거래 수집 · '+text;
        if(Number.isFinite(Date.parse(d.finishedAt)))box.textContent+=' · '+new Date(Date.parse(d.finishedAt)+kst).toISOString().slice(5,16).replace('T',' ')+' KST';
      }catch{box.dataset.level='warn';box.textContent='실거래 수집 상태를 불러오지 못했습니다.';}
      finally{await health;busy=false;}
    }
    refresh();timer=setInterval(refresh,300000);
  }
  return {revenue,usage,batch,payments,subscribers,monitor};
})();
