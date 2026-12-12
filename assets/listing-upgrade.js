// 갈아타기 검색과 단지 비교의 공통 월별 가격 계산. 지역 상태 초기화는 REGIONS 설정 후 index.html에서 수행한다.
function listingUpgradeTradeLawds(sourceLawd,candidates){
  return [...new Set([sourceLawd,...candidates.map(item=>item.lawd)])];
}
const LISTING_UPGRADE_REGION_CACHE_KEY='apc:listingUpgradeRegions';
const LISTING_UPGRADE_AREA_CACHE_KEY='apc:listingUpgradeAreaChoice';
const LISTING_UPGRADE_REGION_FAVORITES_KEY='apc:listingUpgradeRegionFavorites';
function getListingUpgradeRegionFavorites(){try{const rows=JSON.parse(localStorage.getItem(LISTING_UPGRADE_REGION_FAVORITES_KEY)||'[]');return Array.isArray(rows)?rows.filter(x=>x&&Array.isArray(x.regions)&&x.regions.length&&typeof x.name==='string').slice(0,20):[];}catch{return [];}}
function saveListingUpgradeRegionFavorites(rows){try{localStorage.setItem(LISTING_UPGRADE_REGION_FAVORITES_KEY,JSON.stringify(rows.slice(0,20)));return true;}catch{return false;}}
function selectListingUpgradeRegionFavorite(index){const favorite=getListingUpgradeRegionFavorites()[index];if(!favorite)return;listingUpgradeRegions=favorite.regions.slice(0,UPGRADE_REGION_MAX).map(x=>({lawd:x.lawd,name:x.name}));saveListingUpgradeRegions();renderListingUpgradeForm();}
function deleteListingUpgradeRegionFavorite(index){const rows=getListingUpgradeRegionFavorites();if(index<0||index>=rows.length)return;rows.splice(index,1);if(saveListingUpgradeRegionFavorites(rows))renderListingUpgradeForm();}
function loadListingUpgradeAreaChoice(){
  try{const area=Number(localStorage.getItem(LISTING_UPGRADE_AREA_CACHE_KEY));return Number.isFinite(area)&&area>0?Math.floor(area):null;}catch{return null;}
}
function saveListingUpgradeAreaChoice(area){
  try{if(Number.isFinite(Number(area))&&Number(area)>0)localStorage.setItem(LISTING_UPGRADE_AREA_CACHE_KEY,String(Math.floor(Number(area))));else localStorage.removeItem(LISTING_UPGRADE_AREA_CACHE_KEY);}catch{}
}
function loadListingUpgradeRegions(){
  try{
    const rows=JSON.parse(localStorage.getItem(LISTING_UPGRADE_REGION_CACHE_KEY)||'[]');
    if(!Array.isArray(rows))return [];
    const known=new Set(REGIONS.flatMap(([,items])=>items.map(([,lawd])=>lawd)));
    return [...new Map(rows.filter(row=>row&&known.has(String(row.lawd))).map(row=>[String(row.lawd),{lawd:String(row.lawd),name:regionNameByLawd(String(row.lawd))}])).values()].slice(0,UPGRADE_REGION_MAX);
  }catch{return [];}
}
function saveListingUpgradeRegions(regions=listingUpgradeRegions){
  try{
    const known=new Set(REGIONS.flatMap(([,items])=>items.map(([,lawd])=>lawd)));
    const rows=[...new Map((regions||[]).filter(row=>row&&known.has(String(row.lawd))).map(row=>[String(row.lawd),{lawd:String(row.lawd),name:regionNameByLawd(String(row.lawd))}])).values()].slice(0,UPGRADE_REGION_MAX);
    localStorage.setItem(LISTING_UPGRADE_REGION_CACHE_KEY,JSON.stringify(rows));
  }catch{}
}
function listingUpgradeNameKey(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/아파트$/,'').replace(/[^0-9a-z가-힣]/g,'');}
function listingUpgradeArea(value){const n=Number(value);return Number.isFinite(n)&&n>0?Math.floor(n):null;}
function listingUpgradeSellPriceKey(source,area){
  const lawd=String(source?.lawd||listingNameSelected?.lawd||''),identity=String(source?.nid||listingNameSelected?.nid||listingUpgradeNameKey(source?.apt||listingNameSelected?.apt||''));
  return `${lawd}|${identity}|${listingUpgradeArea(area)??''}`;
}
function loadListingUpgradeSellPrice(source,area){
  try{const saved=JSON.parse(localStorage.getItem('apc:listingUpgradeSellPrices')||'{}'),value=Number(saved[listingUpgradeSellPriceKey(source,area)]?.value);return Number.isFinite(value)&&value>0?Math.round(value*10)/10:null;}catch{return null;}
}
function saveListingUpgradeSellPriceValue(source,area,value){
  try{
    const saved=JSON.parse(localStorage.getItem('apc:listingUpgradeSellPrices')||'{}'),key=listingUpgradeSellPriceKey(source,area);
    saved[key]={value:Math.round(value*10)/10,updatedAt:Date.now()};
    const entries=Object.entries(saved).sort((a,b)=>Number(b[1]?.updatedAt||0)-Number(a[1]?.updatedAt||0)).slice(0,50);
    localStorage.setItem('apc:listingUpgradeSellPrices',JSON.stringify(Object.fromEntries(entries)));return true;
  }catch{return false;}
}
function listingUpgradeAliases(lawd,item){return [...new Set([item.apt,naverNameOf(lawd,item.apt,item.umd)].filter(Boolean).map(listingUpgradeNameKey))];}
function listingUpgradeAliasKey(lawd,name,umd,area){return `${lawd}|${listingUpgradeNameKey(name)}|${listingUpgradeNameKey(umd)}|${area===null?'*':area}`;}
function listingUpgradeEntityKey(lawd,item,area){const canonical=naverNameOf(lawd,item.apt,item.umd)||item.apt,itemArea=area===null?listingUpgradeArea(item.ex??item.area):listingUpgradeArea(area);return listingUpgradeAliasKey(lawd,canonical,item.umd,itemArea)+(item.nid?"|nid:"+item.nid:"");}
function listingUpgradeEntityIndex(lawd,items,area=null){
  const areaScope=listingUpgradeArea(area);
  const entities=new Map(),aliases=new Map();
  for(const item of items||[]){
    const itemArea=listingUpgradeArea(item.ex??item.area);
    if(itemArea===null||(areaScope!==null&&itemArea!==areaScope)||!(Number(item.ask)>0))continue;
    const keyArea=areaScope??itemArea,key=listingUpgradeEntityKey(lawd,item,keyArea),previous=entities.get(key);
    if(!previous||Number(item.ask)<Number(previous.ask))entities.set(key,{...item,lawd,area:itemArea,entityKey:key});
    for(const name of listingUpgradeAliases(lawd,item)){
      const alias=listingUpgradeAliasKey(lawd,name,item.umd,keyArea),known=aliases.get(alias);
      aliases.set(alias,known===undefined||known===key?key:null);
    }
  }
  return {entities,aliases,areaScope};
}
function listingUpgradeFindEntity(index,lawd,item,area){
  const itemArea=listingUpgradeArea(area??item.ex??item.area);
  if(itemArea===null||(index.areaScope!==null&&itemArea!==index.areaScope))return null;
  const scope=index.areaScope===null?itemArea:index.areaScope;
  // 동명 단지의 별칭이 여러 단지 ID를 가리키면 거래를 임의로 귀속하지 않는다.
  const matches=new Set();
  for(const name of listingUpgradeAliases(lawd,item)){
    const key=index.aliases.get(listingUpgradeAliasKey(lawd,name,item.umd,scope));
    if(key===null)return null;
    if(key)matches.add(key);
  }
  if(matches.size!==1)return null;
  const [key]=matches,linked=index.entities.get(key);
  if(item.nid&&linked?.nid&&String(item.nid)!==String(linked.nid))return null;
  return key;
}
function listingUpgradeMonthlySeries(key,months,historyMonths,monthlyByEntity){
  const trades=monthlyByEntity.get(key)||[];
  if(!trades.length)return [];
  const clean=markOutliers(trades.map(trade=>({...trade})),priceHistoryMonths(trades,historyMonths));
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10),validToday=trade=>{
    const ym=String(trade.ym||''),day=Number(trade.d);
    if(!/^\d{6}$/.test(ym)||!Number.isInteger(day)||day<1||day>31)return false;
    const date=Date.UTC(Number(ym.slice(0,4)),Number(ym.slice(4,6))-1,day),label=new Date(date).toISOString().slice(0,10);
    return label===`${ym.slice(0,4)}-${ym.slice(4,6)}-${String(day).padStart(2,'0')}`&&label<=today;
  };
  const graphHistory=clean.filter(trade=>!trade.direct&&parseInt(trade.floor,10)!==1&&validToday(trade));
  const byMonth=new Map();
  for(const trade of graphHistory){
    if(trade.ym>months.at(-1))continue;
    if(!byMonth.has(trade.ym))byMonth.set(trade.ym,[]);
    byMonth.get(trade.ym).push(trade);
  }
  const graphMonths=[...new Set([...months,...byMonth.keys()])].sort();
  return fillMonthlyChartGaps(graphMonths.map(ym=>{
    const monthTrades=byMonth.get(ym)||[];
    return monthTrades.length?{ym:ymLabel(ym),avg:R1(avgA(monthTrades)),n:monthTrades.length}:null;
  }).filter(Boolean),graphMonths).filter(point=>months.some(ym=>ymLabel(ym)===point.ym));
}
function listingUpgradeActualThreeYearPeak(key,historyMonths,monthlyByEntity){
  const trades=monthlyByEntity.get(key)||[];
  if(!trades.length)return null;
  const clean=markOutliers(trades.map(trade=>({...trade})),priceHistoryMonths(trades,historyMonths));
  const cutoff=historyMonths.at(-36)||historyMonths[0],today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const valid=clean.filter(trade=>{
    const ym=String(trade.ym||''),day=Number(trade.d),amount=Number(trade.amt);
    if(ym<cutoff||!/^[0-9]{6}$/.test(ym)||!Number.isFinite(amount)||amount<=0||!Number.isInteger(day)||day<1||day>31||trade.direct)return false;
    const date=Date.UTC(Number(ym.slice(0,4)),Number(ym.slice(4,6))-1,day),label=new Date(date).toISOString().slice(0,10);
    return label===`${ym.slice(0,4)}-${ym.slice(4,6)}-${String(day).padStart(2,'0')}`&&label<=today;
  });
  if(!valid.length)return null;
  const peak=valid.reduce((best,trade)=>Number(trade.amt)>Number(best.amt)?trade:best,valid[0]);
  const dayKey=t=>String(t.ym)+String(t.d).padStart(2,'0');
  const latest=valid.reduce((a,b)=>dayKey(a)>dayKey(b)?a:b);
  const count12=valid.filter(t=>t.ym>=(historyMonths.at(-12)||historyMonths[0])).length;
  return {price:Number(peak.amt),ym:ymLabel(peak.ym),count12,latest:{price:Number(latest.amt),date:dayKey(latest)}};
}
async function listingUpgradeTradeMonths(lawd,months){
  const cacheKey=`${lawd}|${months.join(',')}`;
  const {history,limit}=listingUpgradeCache;
  const cached=history.get(cacheKey);
  history.delete(cacheKey);
  if(cached && cached.expires>Date.now()){
    history.set(cacheKey,cached);
    return cached.rows;
  }
  // 검색 도중 새 검색이 시작돼도 기존 작업은 원래 취소 신호만 사용한다.
  const signal=searchAbortController?.signal;
  const rows=Array(months.length);
  let next=0, stopped=false;
  async function readMonth(kind,ym){
    const response=await fetch(`/data/${kind}/${encodeURIComponent(lawd)}/${ym}.json`,{cache:'default',signal});
    if(response.status===404)return [];
    if(!response.ok)throw new Error(`실거래 월 자료를 불러오지 못했습니다 (${response.status}).`);
    const data=await response.json();
    if(!Array.isArray(data?.items)||(data.ym!==undefined&&data.ym!==ym)||!data.items.every(item=>item?.ym===ym))
      throw new Error(`${ym} 실거래 월 자료 형식 오류`);
    return data.items;
  }
  async function worker(){
    while(!stopped && next<months.length){
      signal?.throwIfAborted();
      const i=next++,ym=months[i];
      const [saleItems,presaleItems]=await Promise.all([readMonth('analyze',ym),readMonth('presale',ym)]);
      rows[i]={ym,items:mergeTradeAndPresaleForRanking(saleItems,presaleItems,lawd)};
    }
  }
  try{
    await Promise.all(Array.from({length:Math.min(5,months.length)},worker));
    signal?.throwIfAborted();
  }finally{stopped=true;}
  // 기준 지역과 비교 지역 한 세트까지만 보관한다.
  history.set(cacheKey,{rows,expires:Date.now()+300000});
  if(history.size>limit)history.delete(history.keys().next().value);
  return rows;
}
function listingUpgradePanelHTML(data){
  if(!data?.individual||!data.nameSearch)return '';
  if(listingUpgradeRegions.length>UPGRADE_REGION_MAX)listingUpgradeRegions=listingUpgradeRegions.slice(0,UPGRADE_REGION_MAX);
  const areas=[...new Map((data.rows||[]).filter(x=>listingUpgradeArea(x.ex??x.area)!==null).map(x=>{const area=listingUpgradeArea(x.ex??x.area);return [area,{area,py:Number(x.py)||Math.round(area/3.3058)}]})).values()].sort((a,b)=>a.area-b.area);
  if(!areas.length)return '';
  const source=data.individualTarget||listingNameSelected||{};
  const choice=Number(listingUpgradeAreaChoice),chosen=Number.isFinite(choice)&&choice>0?areas.find(x=>x.area===choice)||null:null;
  const areaLabel=chosen?`${chosen.py}평 (전용 ${chosen.area}㎡)`:'평형을 선택해 주세요';
  const lowestAsk=chosen?listingUpgradeLowestAsk(data.rows,chosen.area):null;
  const savedSellPrice=chosen?loadListingUpgradeSellPrice(source,chosen.area):null;
  const sellPriceMode=savedSellPrice===null?'lowest':'custom';
  const sourceLabel=[source.apt,source.region,source.umd].filter(Boolean).join(' · ');
  const chips=listingUpgradeRegions.map(x=>`<span class="mup-region-chip">${esc(x.name)}<button type="button" aria-label="${esc(x.name)} 제거" onclick="listingUpgradeRemoveRegion('${esc(x.lawd)}')">×</button></span>`).join('');
  const regionFavorites=getListingUpgradeRegionFavorites();
  const regionFavoriteHTML=regionFavorites.length?`<div class="mup-region-favorites"><span class="mup-region-favorites-label">갈아타기 지역 즐겨찾기</span>${regionFavorites.map((x,i)=>`<span class="mup-region-favorite"><button type="button" class="load" onclick="selectListingUpgradeRegionFavorite(${i})">★ ${esc(x.name)}</button><button type="button" class="remove" onclick="deleteListingUpgradeRegionFavorite(${i})" aria-label="${esc(x.name)} 즐겨찾기 삭제">×</button></span>`).join('')}</div>`:'';
  const regionLabel=listingUpgradeRegions.length?regionScopeLabel(listingUpgradeRegions):'지역을 선택하세요';
  const areaPills=areas.map(item=>`<button type="button" data-area="${item.area}" aria-pressed="${Boolean(chosen&&chosen.area===item.area)}" onclick="listingUpgradeSelectArea('${item.area}')">${item.py}평</button>`).join('');
  const bands=(typeof listingUpgradePyeongBands!=='undefined'?listingUpgradePyeongBands:[]).slice().sort((a,b)=>a-b);
  const bandLabel=bands.length?bands.map(x=>`${x}평대`).join(' · '):'전체';
  const bandPills=[['all','전체'],[10,'10평대'],[20,'20평대'],[30,'30평대'],[40,'40평대'],[50,'50평대']].map(([value,label])=>{const pressed=value==='all'?!bands.length:bands.includes(value);return `<button type="button" data-band="${value}" aria-pressed="${pressed}" onclick="listingUpgradeToggleBand('${value}')">${label}</button>`;}).join('');
  return `<section class="mup-panel" id="listingUpgradePanel"><div class="mup-panel-head"><h3>갈아타기</h3></div>
    <div class="mup-selection-summary" role="note" aria-label="기준 단지"><span>기준 단지</span><strong>${esc(sourceLabel||'')}</strong></div>
    <div class="mup-controls"><div class="mup-area-control"><div class="ls-hd"><span>현재 단지 평형</span><b id="listingUpgradeAreaText">${areaLabel}</b></div><div class="mup-area-pills" role="group" aria-label="현재 단지 평형">${areaPills}</div><div class="mup-sell-price"><div class="ls-hd"><span>기준 매도 예상가</span><b>기본은 현재 최저 호가</b></div><div class="mup-sell-options" role="radiogroup" aria-label="기준 매도 예상가 선택"><label><input type="radio" name="listingUpgradeSellPriceMode" value="lowest" ${sellPriceMode==='lowest'?'checked':''} onchange="listingUpgradeSellModeChange()">현재 최저 호가 <b id="listingUpgradeLowestAskText">${lowestAsk===null?'매물 없음':listingUpgradeAsk(lowestAsk)}</b></label><label><input type="radio" name="listingUpgradeSellPriceMode" value="custom" ${sellPriceMode==='custom'?'checked':''} onchange="listingUpgradeSellModeChange()">직접 입력</label></div><div class="mup-sell-custom-row"><input class="mup-sell-custom" id="listingUpgradeSellPriceCustom" type="number" min="0.1" step="0.1" inputmode="decimal" placeholder="매도 예상가 입력 (억)" aria-label="매도 예상가 직접 입력" value="${savedSellPrice===null?'':savedSellPrice.toFixed(1)}" ${sellPriceMode==='lowest'?'hidden':''} oninput="listingUpgradeSellPriceChanged()" onkeydown="if(event.key==='Enter'){event.preventDefault();listingUpgradeSaveSellPrice()}"><button type="button" class="mup-sell-save" id="listingUpgradeSellPriceSave" onclick="listingUpgradeSaveSellPrice()" ${sellPriceMode==='lowest'?'hidden':''}>저장</button></div><div class="mup-sell-save-status" id="listingUpgradeSellPriceStatus" role="status">${savedSellPrice===null?'':`저장된 매도 예상가 ${listingUpgradeAsk(savedSellPrice)}`}</div></div></div></div>
<div class="mup-targets"><div class="mup-targets-title">갈아타기 지역 <span>최대 ${UPGRADE_REGION_MAX}곳 · ${listingUpgradeRegions.length}곳 선택</span></div><button type="button" class="rgpick mup-region-select" onclick="listingUpgradePickRegions()"><span>${esc(regionLabel)}</span><b>▼</b></button><div class="mup-region-chips">${chips}</div>${regionFavoriteHTML}</div>
    <div class="mup-area-control"><div class="ls-hd"><span>비교할 평형대</span><b id="listingUpgradeBandText">${bandLabel}</b></div><div class="mup-area-pills" role="group" aria-label="비교할 평형대">${bandPills}</div></div>
    <button type="button" class="mup-run"${chosen?'':' disabled'} onclick="searchListingUpgradeFromIndividual()"><span>갈아타기 후보 찾기</span><span class="mup-run-status" id="listingUpgradeRunStatus" role="status" aria-live="polite" hidden></span></button><div class="mup-output" id="listingUpgradeOutput" aria-live="polite"></div></section>`;
}
function renderListingUpgradeForm(){const panel=document.getElementById('listingUpgradePanel');if(panel)panel.outerHTML=listingUpgradePanelHTML(lastData)||'';}
function listingUpgradeSelectArea(value){
  const area=value==='all'?null:listingUpgradeArea(value);
  listingUpgradeAreaChoice=area;
  saveListingUpgradeAreaChoice(area);
  const rows=(typeof lastData!=='undefined'&&lastData?.rows)||[];
  const chosen=area===null?null:rows.find(row=>listingUpgradeArea(row.ex??row.area)===area)||null;
  const label=chosen?`${Number(chosen.py)||Math.round(area/3.3058)}평 (전용 ${area}㎡)`:'평형을 선택해 주세요';
  const text=document.getElementById('listingUpgradeAreaText');if(text)text.textContent=label;
  const lowest=listingUpgradeLowestAsk(rows,area),lowestText=document.getElementById('listingUpgradeLowestAskText');if(lowestText)lowestText.textContent=lowest===null?'매물 없음':listingUpgradeAsk(lowest);
  const savedSellPrice=area===null?null:loadListingUpgradeSellPrice(lastData?.individualTarget||listingNameSelected,area);
  const customRadio=document.querySelector('#listingUpgradePanel input[name="listingUpgradeSellPriceMode"][value="custom"]'),lowestRadio=document.querySelector('#listingUpgradePanel input[name="listingUpgradeSellPriceMode"][value="lowest"]'),customInput=document.getElementById('listingUpgradeSellPriceCustom'),saveButton=document.getElementById('listingUpgradeSellPriceSave'),saveStatus=document.getElementById('listingUpgradeSellPriceStatus');
  if(customRadio)customRadio.checked=savedSellPrice!==null;if(lowestRadio)lowestRadio.checked=savedSellPrice===null;
  if(customInput){customInput.value=savedSellPrice===null?'':savedSellPrice.toFixed(1);customInput.hidden=savedSellPrice===null;}
  if(saveButton)saveButton.hidden=savedSellPrice===null;if(saveStatus)saveStatus.textContent=savedSellPrice===null?'':`저장된 매도 예상가 ${listingUpgradeAsk(savedSellPrice)}`;
  const run=document.querySelector('#listingUpgradePanel .mup-run');if(run)run.disabled=area===null;
  for(const button of document.querySelectorAll('#listingUpgradePanel [data-area]')){button.setAttribute('aria-pressed',String(Number(button.dataset.area)===area));}
}
function listingUpgradeLowestAsk(rows,area){
  const asks=(rows||[]).filter(row=>listingUpgradeArea(row.ex??row.area)===Number(area)).map(row=>Number(row.ask)).filter(value=>Number.isFinite(value)&&value>0);
  return asks.length?Math.min(...asks):null;
}
function listingUpgradeSellModeChange(){
  const custom=document.getElementById('listingUpgradeSellPriceCustom'),button=document.getElementById('listingUpgradeSellPriceSave'),manual=document.querySelector('#listingUpgradePanel input[name="listingUpgradeSellPriceMode"][value="custom"]')?.checked;
  if(custom){custom.hidden=!manual;if(manual)custom.focus();}
  if(button)button.hidden=!manual;
  if(manual)listingUpgradeSellPriceChanged();
}
function listingUpgradeSellPriceChanged(){
  const status=document.getElementById('listingUpgradeSellPriceStatus');if(status)status.textContent='입력 후 저장하면 다음에도 사용할 수 있습니다.';
}
function listingUpgradeSaveSellPrice(){
  const data=lastData,source=data?.individualTarget||listingNameSelected,area=listingUpgradeAreaChoice,input=document.getElementById('listingUpgradeSellPriceCustom'),status=document.getElementById('listingUpgradeSellPriceStatus');
  const value=Number(input?.value);
  if(!source||!area){if(status)status.textContent='현재 단지 평형을 먼저 선택해 주세요.';return false;}
  if(!Number.isFinite(value)||value<=0){if(status)status.textContent='매도 예상가를 억 단위로 입력해 주세요.';input?.focus();return false;}
  const normalized=Math.round(value*10)/10;
  if(normalized<=0){if(status)status.textContent='매도 예상가는 0.1억 이상 입력해 주세요.';input?.focus();return false;}
  if(!saveListingUpgradeSellPriceValue(source,area,normalized)){if(status)status.textContent='저장하지 못했습니다. 브라우저 저장 공간 설정을 확인해 주세요.';return false;}
  const custom=document.querySelector('#listingUpgradePanel input[name="listingUpgradeSellPriceMode"][value="custom"]');if(custom)custom.checked=true;
  if(input)input.value=normalized.toFixed(1);
  if(status)status.textContent=`매도 예상가 ${listingUpgradeAsk(normalized)} 저장됨`;
  return true;
}
function listingUpgradeToggleBand(value){
  const band=value==='all'?null:Number(value);
  if(band===null)listingUpgradePyeongBands=[];
  else if(!listingUpgradePyeongBands.includes(band))listingUpgradePyeongBands=[...listingUpgradePyeongBands,band].sort((a,b)=>a-b);
  else listingUpgradePyeongBands=listingUpgradePyeongBands.filter(x=>x!==band);
  const label=listingUpgradePyeongBands.length?listingUpgradePyeongBands.map(x=>`${x}평대`).join(' · '):'전체';
  const text=document.getElementById('listingUpgradeBandText');if(text)text.textContent=label;
  for(const button of document.querySelectorAll('#listingUpgradePanel [data-band]')){const key=button.dataset.band;button.setAttribute('aria-pressed',String(key==='all'?!listingUpgradePyeongBands.length:listingUpgradePyeongBands.includes(Number(key))));}
}
function syncListingIndividualView(){
  const upgrade=listingIndividualView==='upgrade';
  document.getElementById('searchBox').dataset.listingView=listingIndividualView;
  document.getElementById('listingNameDialogTitle').textContent=upgrade?'내 단지 검색':'단지 개별 검색';
  const prices=document.getElementById('listingIndividualPrices'),finder=document.getElementById('listingIndividualUpgrade');
  if(prices)prices.hidden=upgrade;
  if(finder)finder.hidden=!upgrade;
  syncTabIntro();
}
function syncListingCombinedViews(){
  const active=mode==='listinggap'?'listinggap':(mode==='listingbudget'&&listingMoveUpParent?'upgrade':'');
  for(const button of document.querySelectorAll('#listingCombinedViews [role="tab"]'))button.setAttribute('aria-selected',String(button.dataset.view===active));
}
function listingUpgradePickRegions(){
  if(!lastData?.individual)return;
  listingUpgradePickerOpen={regions:regionSel,lawd:sel.value};regionSel=listingUpgradeRegions.slice();openRegionPicker();
}
function listingUpgradeRemoveRegion(lawd){listingUpgradeRegions=listingUpgradeRegions.filter(x=>x.lawd!==lawd);saveListingUpgradeRegions();renderListingUpgradeForm();}
function listingUpgradePrice(value){const n=Number(value);if(!Number.isFinite(n))return '-';const rounded=Math.round(Math.abs(n)*100)/100,display=rounded<=0.05?rounded.toFixed(2):(Math.round(rounded*10)/10).toFixed(1);return `${display}억`;}
function listingUpgradeAsk(value){const n=Number(value);if(!Number.isFinite(n))return '-';return `${n.toFixed(1)}억`;}
function listingUpgradeNarrowingEligible(value){const n=Number(value);return Number.isFinite(n)&&n>=0.5-1e-9;}
function listingUpgradeAskBounds(rows){const values=(rows||[]).map(row=>Number(row.target?.ask)).filter(value=>Number.isFinite(value)&&value>0);if(!values.length)return null;return {min:Math.floor(Math.min(...values)*20)/20,max:Math.ceil(Math.max(...values)*20)/20};}
function listingUpgradeAskSync(el){
  const minInput=document.getElementById('listingUpgradeAskMin'),maxInput=document.getElementById('listingUpgradeAskMax'),dual=document.getElementById('listingUpgradeAskDual');if(!minInput||!maxInput||!dual)return;
  if(+minInput.value>+maxInput.value){if(el===minInput)maxInput.value=minInput.value;else minInput.value=maxInput.value;}
  const min=Number(minInput.value),max=Number(maxInput.value),low=Number(minInput.min),high=Number(minInput.max),span=high-low,pct=value=>span>0?Math.max(0,Math.min(100,(value-low)/span*100)):0;
  dual.style.setProperty('--lo',`${pct(min)}%`);dual.style.setProperty('--hi',`${span>0?pct(max):100}%`);
  minInput.setAttribute('aria-valuetext',`최소 매매가 ${listingUpgradeAsk(min)}`);maxInput.setAttribute('aria-valuetext',`최대 매매가 ${listingUpgradeAsk(max)}`);
  const label=document.getElementById('listingUpgradeAskLabel');if(label)label.textContent=`${listingUpgradeAsk(min)} ~ ${listingUpgradeAsk(max)}`;
}
function listingUpgradeApplyAskFilter(){
  const data=listingUpgradeResultData,output=document.getElementById('listingUpgradeOutput');if(!data||!output)return;
  const bounds=listingUpgradeAskBounds(data.rows),minInput=document.getElementById('listingUpgradeAskMin'),maxInput=document.getElementById('listingUpgradeAskMax');if(!bounds||!minInput||!maxInput)return;
  listingUpgradeAskRange={min:Number(minInput.value),max:Number(maxInput.value)};renderListingUpgrade(data,output);
}
function listingUpgradeResetAskFilter(){listingUpgradeAskRange=null;if(listingUpgradeResultData)renderListingUpgrade(listingUpgradeResultData);}
// 후보 행과 기준 헤더의 지역 줄에 연차·세대수·(매물) 층수를 금액대별 실매물과 같은 순서로 붙인다.
function listingUpgradeTargetMeta(target, includeFloor=true){
  if(!target)return '';
  const parts=[];
  if(target.built&&typeof buildAgeLabel==='function'){const age=buildAgeLabel(target.built);if(age)parts.push(age);}
  if(Number(target.hh)>0)parts.push(`${Number(target.hh).toLocaleString()}세대`);
  if(includeFloor&&target.fl){const fl=String(target.fl);parts.push(/층$/.test(fl)?fl:`${fl}층`);}
  return parts.length?` · ${parts.map(esc).join(' · ')}`:'';
}
function listingUpgradeChartNearestIndex(e){
  const svg=e.currentTarget.closest('svg'),xs=(svg?.dataset.monthXs||'').split(',').map(Number),bounds=svg?.getBoundingClientRect();
  if(!svg||!xs.length||!bounds.width)return 0;
  const x=(e.clientX-bounds.left)/bounds.width*360;let bestIndex=0,bestDistance=Infinity;
  xs.forEach((value,index)=>{const distance=Math.abs(value-x);if(distance<bestDistance){bestDistance=distance;bestIndex=index;}});
  return bestIndex;
}
function listingUpgradeChartSetMonth(svg,index){
  const xs=(svg?.dataset.monthXs||'').split(',').map(Number),line=svg?.querySelector('.mup-price-hover-line');
  if(line&&Number.isFinite(xs[index])){line.setAttribute('x1',xs[index]);line.setAttribute('x2',xs[index]);line.style.opacity=1;}
}
function listingUpgradeChartTip(e,svg,index){
  const point=svg?.querySelector(`.mup-price-point[data-month-index="${index}"]`);
  if(point)showTip(e,point.getAttribute('data-tip'));
}
function listingUpgradeChartHoverAt(e){
  const svg=e.currentTarget.closest('svg'),index=listingUpgradeChartNearestIndex(e);
  listingUpgradeChartSetMonth(svg,index);listingUpgradeChartTip(e,svg,index);
}
function listingUpgradeChartHoverEnd(e){
  const svg=e.currentTarget.closest('svg'),pinned=Number(svg?.dataset.pinnedIndex??-1),line=svg?.querySelector('.mup-price-hover-line');
  // 터치 후 pointerleave 좌표가 (0,0)으로 오는 브라우저가 있어, 고정 툴팁을 화면 맨 위로 옮기지 않는다.
  if(pinned>=0){listingUpgradeChartSetMonth(svg,pinned);return;}
  if(line)line.style.opacity=0;hideTip();
}
function listingUpgradeChartClick(e){
  const svg=e.currentTarget.closest('svg'),index=listingUpgradeChartNearestIndex(e),pinned=Number(svg?.dataset.pinnedIndex??-1);
  if(pinned===index){svg.dataset.pinnedIndex='-1';const line=svg.querySelector('.mup-price-hover-line');if(line)line.style.opacity=0;hideTip();return;}
  svg.dataset.pinnedIndex=String(index);listingUpgradeChartSetMonth(svg,index);listingUpgradeChartTip(e,svg,index);
}
function listingUpgradeMonthlyPrices(sourceMonthly,targetMonthly){
  const toMonth=value=>{
    const text=String(value||'');let match=text.match(/^(\d{4})(\d{2})$/);
    if(match)return Number(match[2])>=1&&Number(match[2])<=12?Number(match[1])*12+Number(match[2])-1:null;
    match=text.match(/^(\d{2}|\d{4})[./-](\d{2})$/);
    if(!match)return null;
    const month=Number(match[2]);if(month<1||month>12)return null;
    const year=Number(match[1]);return (match[1].length===2?2000+year:year)*12+month-1;
  };
  const byMonth=[sourceMonthly,targetMonthly].map(series=>new Map((series||[]).flatMap(point=>{
    const month=toMonth(point.ym),avg=Number(point.avg);return month!==null?[[month,{avg,carried:Boolean(point.carriedFrom)}]]:[];
  })));
  const latest=Math.max(...byMonth.flatMap(map=>[...map.keys()]));if(!Number.isFinite(latest))return [];
  const prices=[];
  for(let month=latest-11;month<=latest;month++){
    const source=byMonth[0].get(month),target=byMonth[1].get(month);if(!source||!target||![source.avg,target.avg].every(n=>Number.isFinite(n)&&n>0))return [];
    const year=Math.floor(month/12),monthNumber=month%12+1;
    prices.push({ym:`${String(year).slice(-2)}.${String(monthNumber).padStart(2,'0')}`,source:source.avg,target:target.avg,sourceCarried:source.carried,targetCarried:target.carried,gap:Math.abs(source.avg-target.avg)});
  }
  return prices;
}
function compareOneYearAverageGap(series){
  if(series.length!==2||series.some(item=>!Array.isArray(item.monthly)))return null;
  const prices=listingUpgradeMonthlyPrices(series[0].monthly,series[1].monthly);
  return prices.length===12?prices.reduce((sum,point)=>sum+point.gap,0)/12:null;
}
function listingFreshness(asOf,uploadedAt){
  const stamp=Date.parse(uploadedAt);
  const time=Number.isFinite(stamp)?new Date(stamp+9*3600000).toISOString().slice(0,16).replace('T',' ').replaceAll('-','.'):null;
  return '매물 기준일 '+esc(asOf||'미상')+(time?' · 저장 '+time+' KST':'');
}
function listingEvidenceHTML(item,history,now=Date.now()){
  const ask=Number(item.ask),second=Number(item.secondAsk);
  if(!(ask>0))return '';
  const sale=history===undefined?item.latestSale:history?.latest;
  const badges=[],facts=[];
  const difference=(price)=>((ask-price)/price*100);
  const pct=value=>(value>0?'+':'')+Number(value.toFixed(1))+'%';
  if(second>=ask){
    facts.push('두 번째 호가 '+Number(second.toFixed(2))+'억 대비 '+pct(difference(second)));
    if(ask<=second*.9)badges.push('호가 차이 10% 이상');
  }
  if(sale?.price>0){
    const date=String(sale.date||'');
    const label=date.replace(/^(\d{4})(\d\d)(\d\d)?$/,(_,y,m,d)=>y+'.'+m+(d?'.'+d:''));
    facts.push('최근 실거래 '+Number(Number(sale.price).toFixed(2))+'억 ('+esc(label)+') 대비 '+pct(difference(sale.price)));
    if(ask<=sale.price*.8)badges.push('최근 거래보다 20% 이상 낮음');
    if(/^\d{6}(\d{2})?$/.test(date)){
      const y=+date.slice(0,4),m=+date.slice(4,6),d=+date.slice(6);
      const end=d?Date.UTC(y,m-1,d):Date.UTC(y,m,0);
      if(Math.floor((now+9*3600000-end)/86400000)>=180)badges.push('최근 거래 180일 이상 경과');
    }
  }
  if(history!==undefined){
    facts.push('최근 12개월 유효 거래 '+Number(history?.count12||0)+'건');
    if(!(history?.count12>=3))badges.push('거래 표본 부족 (3건 미만)');
  }
  if(history===undefined&&!badges.length)return '';
  const warning=badges.length?'<b style="color:#925400">확인 필요 · '+badges.join(' · ')+'</b>':'';
  if(history===undefined)return '<span style="display:block;white-space:normal">'+warning+'</span>';
  return '<div style="margin:6px 0 8px 27px;font-size:11.5px;line-height:1.65;color:var(--sub);overflow-wrap:anywhere">'+
    warning+facts.map(text=>'<div>'+text+'</div>').join('')+'<div>'+listingFreshness(item.asOf,item.uploadedAt)+'</div></div>';
}
function listingUpgradePriceChartHTML(prices,sourceName,targetName,actualPeaks,averageGap,targetAsk){
  if(!Array.isArray(prices)||prices.length!==12||!Number.isFinite(Number(averageGap)))return '';
  const W=360,H=154,P={t:14,r:9,b:25,l:34},values=prices.flatMap(point=>[point.source,point.target]),lo=Math.max(0,Math.floor(Math.min(...values)*.92*10)/10),hi=Math.max(lo+.5,Math.ceil(Math.max(...values)*1.08*10)/10);
  const x=index=>P.l+index*(W-P.l-P.r)/(prices.length-1),y=value=>P.t+(hi-value)/(hi-lo)*(H-P.t-P.b),fmt=value=>Number(value).toFixed(1);
  const grid=[0,.5,1].map(fr=>{const gy=P.t+fr*(H-P.t-P.b),value=hi-fr*(hi-lo);return `<line x1="${P.l}" y1="${gy}" x2="${W-P.r}" y2="${gy}" stroke="#DFE7ED"/><text x="${P.l-5}" y="${gy+3}" text-anchor="end" font-size="8.5" fill="#718198">${fmt(value)}</text>`;}).join('');
  const series=[{key:'source',name:sourceName,color:'#00858B'},{key:'target',name:targetName,color:'#102B3A'}];
  const summary=series.filter(item=>item.key==='target').map(item=>{
    const peak=actualPeaks?.[item.key],latest=Number(targetAsk);
    if(!Number.isFinite(latest)||latest<=0)return '';
    if(!peak||!Number.isFinite(Number(peak.price))||Number(peak.price)<=0)return '';
    const change=(latest/Number(peak.price)-1)*100,tone=change>0.05?'up':change<-.05?'down':'flat',changeLabel=tone==='up'?`▲${Math.abs(change).toFixed(0)}%`:tone==='down'?`▼${Math.abs(change).toFixed(0)}%`:'보합 0%';
    return `<div class="mup-gap-chart-summary-row"><span class="mup-gap-chart-summary-name" style="color:${item.color}">${esc(item.name)}</span><span>최근 3년 실거래 전고점 <b>${listingUpgradePrice(peak.price)}</b> (${esc(peak.ym)})</span><span>전고점 대비 매물가격 변동률 <b class="mup-chart-change ${tone}">${changeLabel}</b> · 현재 최저 호가 <b>${listingUpgradePrice(latest)}</b></span></div>`;
  }).filter(Boolean).join('');
  const lines=series.map(item=>`<polyline points="${prices.map((point,index)=>`${x(index).toFixed(1)},${y(point[item.key]).toFixed(1)}`).join(' ')}" fill="none" stroke="${item.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
  const circles=series.map(item=>prices.map((point,index)=>{
    const rows=[{name:sourceName,price:point.source},{name:targetName,price:point.target}].sort((a,b)=>b.price-a.price),tooltip=`<b>${esc(point.ym)}</b><br>${rows.map(row=>`${fmt(row.price)}억 ${esc(row.name)}`).join('<br>')}<br><strong style="color:#7FD4D9">${fmt(point.gap)}억 갭</strong>`;
    return `<circle class="mup-price-point" data-month-index="${index}" cx="${x(index).toFixed(1)}" cy="${y(point[item.key]).toFixed(1)}" r="8" fill="transparent" pointer-events="all" tabindex="0" role="button" aria-label="${esc(`${point.ym} ${item.name} ${fmt(point[item.key])}억원, 두 단지 가격 차이 ${fmt(point.gap)}억원`)}" data-tip="${esc(tooltip)}"/><circle cx="${x(index).toFixed(1)}" cy="${y(point[item.key]).toFixed(1)}" r="2.7" fill="${item.color}" stroke="#fff" stroke-width="1.2" pointer-events="none"/>`;
  }).join('')).join('');
  const labels=prices.map((point,index)=>index===0||index===prices.length-1||index%3===0?`<text x="${x(index)}" y="${H-7}" text-anchor="middle" font-size="8" fill="#718198">${point.ym}</text>`:'').join('');
  const monthXs=prices.map((_,index)=>x(index).toFixed(1)).join(','),plotHeight=H-P.t-P.b;
  return `<details class="mup-gap-chart"><summary>최근 1년 월별 평균 실거래가 <b aria-hidden="true"></b></summary><div class="mup-gap-chart-body"><div class="mup-gap-chart-summary" aria-label="후보 단지의 최근 3년 실거래 전고점 대비 매물가격 변동률">${summary}</div><svg viewBox="0 0 ${W} ${H}" data-month-xs="${monthXs}" data-pinned-index="-1" role="img" aria-label="최근 12개월 두 단지의 월별 평균 실거래가">${grid}${lines}${circles}${labels}<text x="3" y="${P.t-4}" text-anchor="start" font-size="8" fill="#718198">억</text><line class="mup-price-hover-line" x1="${x(0)}" y1="${P.t}" x2="${x(0)}" y2="${H-P.b}" stroke="#0F2B3D" stroke-width="1" stroke-dasharray="3 3" opacity="0" style="pointer-events:none;transition:opacity .1s"/><rect class="chart-hover-capture mup-price-chart-capture" x="${P.l}" y="${P.t}" width="${W-P.l-P.r}" height="${plotHeight}" fill="transparent" tabindex="0" role="button" aria-label="그래프에서 월을 누르면 시세와 갭을 고정해 표시합니다" onpointerdown="listingUpgradeChartHoverAt(event)" onpointermove="listingUpgradeChartHoverAt(event)" onpointerleave="listingUpgradeChartHoverEnd(event)" onclick="listingUpgradeChartClick(event)"/></svg><div class="mup-gap-chart-legend">${series.map(item=>`<span><i style="border-color:${item.color}"></i>${esc(item.name)}</span>`).join('')}</div><p class="mup-gap-chart-note">참고용 전고점은 최근 3년간 실제 신고된 거래 중 최고가이며, 변동률은 후보 단지 해당 평형의 현재 최저 호가를 그 가격과 비교한 값입니다. 그래프는 최근 12개월 월평균 실거래가입니다. 각 점을 누르면 해당 월의 두 단지 시세와 가격 차이를 확인할 수 있습니다. 거래 없는 달은 직전 월 시세를 이어 계산합니다. 최근 1년 평균 갭 ${listingUpgradePrice(averageGap)}.</p></div></details>`;
}
function renderListingUpgrade(data,output=document.getElementById('listingUpgradeOutput')){
  if(!output)return;
  const allRows=data.rows||[],bounds=listingUpgradeAskBounds(allRows);
  if(bounds&&!listingUpgradeAskRange)listingUpgradeAskRange={...bounds};
  if(!bounds)listingUpgradeAskRange=null;
  const range=bounds?listingUpgradeAskRange||bounds:null,filteredRows=bounds?allRows.filter(row=>Number(row.target?.ask)>=range.min-1e-9&&Number(row.target?.ask)<=range.max+1e-9):allRows;
  const rows=filteredRows.map((row,index)=>{const targetPyeong=Number(row.target.py),targetSize=`${targetPyeong>0?`${Math.round(targetPyeong)}평 `:''}(전용 ${esc(String(row.target.area??row.target.ex))}㎡)`,priceChart=listingUpgradePriceChartHTML(row.monthlyPrices,row.source?.apt||'기준 단지',row.target.apt,row.actualPeaks,row.averageGap,row.target.ask);return `<article class="mup-row"><div class="rk"><span class="no${index<3?' top3':''}">${index+1}</span><span class="nm"><span class="mup-row-heading"><span class="mup-row-name">${listingNameHTML({apt:row.target.apt,umd:row.target.umd,lawd:row.target.lawd,gu:row.target.region,url:row.target.url},true)}</span><span class="mup-row-size">${targetSize}</span><b class="mup-row-ask">${listingUpgradeAsk(row.target.ask)}</b></span><small class="mup-row-region">${esc(row.target.region)} ${esc(row.target.umd||'')}${listingUpgradeTargetMeta(row.target)}</small></span></div><div class="mup-row-gap"><div class="mup-gap-lines"><span class="mup-gap-line"><em>최근 1년 평균 갭</em><b>${listingUpgradePrice(row.averageGap)}</b></span><span class="mup-gap-line"><em>현재 갭</em><b>${listingUpgradePrice(row.currentGap)}</b></span></div><b class="mup-gap-cut">갭 ${listingUpgradePrice(row.narrowed)} 축소</b></div>${listingEvidenceHTML(row.target,row.actualPeaks?.target??null)}${priceChart}</article>`;}).join('');
  const sources=data.sources|| (data.source?[data.source]:[]),source=sources[0];
  const sourcePyeongs=[...new Set(sources.map(x=>Number(x.py)).filter(x=>x>0))].sort((a,b)=>a-b);
  const sourceAreas=[...new Set(sources.map(x=>Number(x.ex??x.area)).filter(x=>x>0))].sort((a,b)=>a-b);
  const sourceSizes=sourcePyeongs.length===0?'평형 정보 없음':(sourcePyeongs.length===1&&sourceAreas.length===1)?`${sourcePyeongs[0]}평 (전용 ${sourceAreas[0]}㎡)`:`${sourcePyeongs[0]}~${sourcePyeongs.at(-1)}평`;
  const sourceAsks=sources.map(x=>Number(x.ask)).filter(x=>x>0),askLabel=data.sourceSellPrice!==null&&data.sourceSellPrice!==undefined&&Number.isFinite(Number(data.sourceSellPrice))?listingUpgradeAsk(data.sourceSellPrice):sourceAsks.length?sourceAsks.length===1?listingUpgradeAsk(sourceAsks[0]):`${listingUpgradeAsk(Math.min(...sourceAsks))}~${listingUpgradeAsk(Math.max(...sourceAsks))}`:'-';
  const sourceSummary=source?`<div class="card-hd mup-source"><div class="mup-source-top"><span class="mup-source-brand"><svg viewBox="0 0 28 28" aria-hidden="true"><rect x="2" y="15" width="5" height="11" rx="1" fill="#83D1D2" opacity=".55"/><rect x="11" y="9" width="5" height="17" rx="1" fill="#83D1D2" opacity=".8"/><rect x="20" y="2" width="5" height="24" rx="1" fill="#83D1D2"/></svg><span>아파트썸</span></span><span class="mup-source-badge">갈아타기 기준</span><span></span></div><h2>${esc(source.apt)}</h2>${source.region||source.umd?`<div class="mup-source-loc">${esc(source.region||'')} ${esc(source.umd||'')}${listingUpgradeTargetMeta(source,false)}</div>`:''}<div class="meta"><span class="mup-source-size">${sourceSizes}</span><strong class="mup-source-ask">${askLabel}</strong><span class="mup-source-price-mode">${data.sourceSellPriceMode==='custom'?'직접 입력한 매도 예상가':'중층 이상 현재 최저 호가 기준'}</span></div><div class="mup-source-conditions"><span>입주가능</span><span>중층이상 실매물</span>${data.asOf?`<span>${listingFreshness(data.asOf,data.uploadedAt)}</span>`:''}</div></div>`:'';
  const askPct=value=>bounds&&bounds.max>bounds.min?Math.max(0,Math.min(100,(value-bounds.min)/(bounds.max-bounds.min)*100)):0,askLoPct=bounds?askPct(range.min):0,askHiPct=bounds?(bounds.max===bounds.min?100:askPct(range.max)):100;
  const askFilter=bounds?`<section class="mup-gap-filter" aria-label="매매가 필터"><div class="ls-hd"><span>매매가 범위</span><b id="listingUpgradeAskLabel">${listingUpgradeAsk(range.min)} ~ ${listingUpgradeAsk(range.max)}</b></div><div class="ls-dual${bounds.min===bounds.max?' single':''}" id="listingUpgradeAskDual" style="--lo:${askLoPct}%;--hi:${askHiPct}%"><input type="range" id="listingUpgradeAskMin" min="${bounds.min.toFixed(2)}" max="${bounds.max.toFixed(2)}" step="0.05" value="${range.min.toFixed(2)}" aria-label="매매가 최소" aria-valuetext="최소 매매가 ${listingUpgradeAsk(range.min)}" oninput="listingUpgradeAskSync(this)" onchange="listingUpgradeApplyAskFilter()"><input type="range" id="listingUpgradeAskMax" min="${bounds.min.toFixed(2)}" max="${bounds.max.toFixed(2)}" step="0.05" value="${range.max.toFixed(2)}" aria-label="매매가 최대" aria-valuetext="최대 매매가 ${listingUpgradeAsk(range.max)}" oninput="listingUpgradeAskSync(this)" onchange="listingUpgradeApplyAskFilter()">${bounds.min===bounds.max?'<span class="ls-single-end" aria-hidden="true"></span>':''}</div><div class="mup-gap-filter-foot"><span>${listingUpgradeAsk(bounds.min)} <span aria-hidden="true">~</span> ${listingUpgradeAsk(bounds.max)} · <span class="mup-gap-filter-count">${filteredRows.length} / ${allRows.length}개 표시</span></span><button type="button" onclick="listingUpgradeResetAskFilter()">전체</button></div></section>`:'';
  const emptyMessage=allRows.length?'선택한 매매가 범위에 맞는 후보가 없습니다. 범위를 넓혀 주세요.':'조건에 맞는 단지가 없습니다. 최근 1년 평균 갭 2억 이상, 기준 매도 예상가보다 현재 최저 실매물가가 높은 단지 중 갭이 0.5억 이상 줄어든 경우만 표시합니다.';
  output.innerHTML=`${sourceSummary}${askFilter}${rows?listingLinkLegend():''}${rows||`<div class="mup-empty">${emptyMessage}</div>`}<section class="mup-method" aria-label="비교 기준"><h4>비교 기준</h4><ul><li><b>확인 필요</b><span>두 번째 호가는 같은 평형·입주 조건·층 범위의 매물을 가격순으로 정렬한 두 번째 값입니다. 저가 매물은 층과 매물 조건을 확인하세요. 거래 건수는 직거래·저가 이상치를 제외합니다.</span></li><li><b>계산 기준</b><span>선택한 평형의 중층 이상 최저 실매물을 기본 기준으로 삼으며, 직접 입력한 매도 예상가도 기준으로 사용할 수 있습니다. 최근 12개월의 월별 평균 실거래가 차이를 평균하고, 거래가 없는 달은 직전 월 시세를 이어 계산합니다. 직거래와 저가 이상치는 제외합니다.</span></li><li><b>후보 조건</b><span>최근 1년 평균 갭 2억 이상 · 후보 단지의 현재 최저 호가가 기준 매도 예상가보다 높음 · 현재 갭 0.5억 이상 축소</span></li><li><b>표시 순서</b><span>갭 축소 폭이 큰 순입니다. 후보 단지는 선택한 평형대에서 평형별로 비교하며, 연차·세대수·층수는 해당 평형의 최저 실매물 기준입니다.</span></li></ul></section>`;
}
function scrollListingUpgradeHeader(output){
  const target=output?.querySelector('.mup-source')||output;if(!target)return;
  // 모바일 웹뷰에서 sticky 요소의 scrollIntoView가 무시되는 경우가 있어
  // 실제 화면 좌표로 문서 스크롤 위치를 계산해 결과 헤더를 화면 맨 위에 맞춘다.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const rect=target.getBoundingClientRect?.();
    if(rect&&Number.isFinite(rect.top)){
      const y=(window.scrollY||document.documentElement.scrollTop||0)+rect.top;
      window.scrollTo(0,Math.max(0,y));
    }else target.scrollIntoView?.({behavior:'auto',block:'start'});
  }));
}

// 갈아타기 조회 진행률 — 단계가 끝날 때마다 퍼센트를 올려 보여 준다.
function listingUpgradeProgress(output,pct){
  if(!output)return;
  const n=Math.max(0,Math.min(100,Math.round(pct)));
  output.innerHTML=`<div class="mup-empty mup-progress">실거래와 실매물을 비교하고 있습니다… <b>${n}%</b></div>`;
  const status=document.getElementById('listingUpgradeRunStatus');
  if(status){status.hidden=false;status.textContent=`${n}%`;}
}
async function searchListingUpgradeFromIndividual(){
  const output=document.getElementById('listingUpgradeOutput'),button=document.querySelector('#listingUpgradePanel .mup-run'),data=lastData,selected=data?.individualTarget||listingNameSelected;
  if(!data?.individual||!selected){showError('단지 호가에서 현재 단지를 먼저 조회해 주세요.');return;}
  const areaChoice=Number(listingUpgradeAreaChoice),areaPick=Number.isFinite(areaChoice)&&areaChoice>0?areaChoice:null,bands=(typeof listingUpgradePyeongBands!=='undefined'?listingUpgradePyeongBands:[]).slice();
  if(areaPick===null){showError('현재 단지의 평형을 먼저 선택해 주세요.');return;}
  const customPriceMode=document.querySelector('#listingUpgradePanel input[name="listingUpgradeSellPriceMode"][value="custom"]')?.checked||false;
  const customPrice=Number(document.getElementById('listingUpgradeSellPriceCustom')?.value);
  if(customPriceMode&&(!Number.isFinite(customPrice)||customPrice<=0)){showError('매도 예상가를 억 단위로 입력해 주세요.');document.getElementById('listingUpgradeSellPriceCustom')?.focus();return;}
  const sourceSellPriceOverride=customPriceMode?Math.round(customPrice*10)/10:null;
  const targets=[...new Map(listingUpgradeRegions.filter(x=>x?.lawd&&!isAllScope(x.lawd)).map(x=>[x.lawd,{lawd:x.lawd,name:x.name||regionNameByLawd(x.lawd)}])).values()];
  if(!targets.length){showError('갈아타기 지역을 한 곳 이상 선택해 주세요.');return;}
  if(targets.length>UPGRADE_REGION_MAX){showError(`갈아타기 지역은 최대 ${UPGRADE_REGION_MAX}곳까지 선택할 수 있습니다.`);return;}
  listingUpgradeResultData=null;listingUpgradeAskRange=null;button.disabled=true;listingUpgradeProgress(output,5);
  const myToken=++searchToken;beginSearchRequests();
  try{
    await Promise.all([ensureNaverNames(selected.lawd),...targets.map(t=>ensureNaverNames(t.lawd))]);
    if(myToken!==searchToken)return;
    listingUpgradeProgress(output,15);
    const sourceData=await fetchListings(selected.lawd,{nid:selected.nid,umd:selected.umd},{occupancy:'available',floorScope:'mid'});
    if(myToken===searchToken)listingUpgradeProgress(output,30);
    const sourceHistoryIndex=listingUpgradeEntityIndex(selected.lawd,sourceData.items||[]);
    const availableAreas=new Set([...sourceHistoryIndex.entities.values()].map(item=>listingUpgradeArea(item.ex??item.area)).filter(area=>area!==null));
    const chosenArea=availableAreas.has(areaPick)?areaPick:null;
    if(chosenArea===null)throw new Error(`${areaPick}㎡ 평형의 중층 이상 매물을 찾지 못했습니다. 다른 평형을 선택해 주세요.`);
    const sources=[...sourceHistoryIndex.entities.values()].filter(item=>chosenArea===null||listingUpgradeArea(item.ex??item.area)===chosenArea).map(item=>({...item,region:regionNameByLawd(selected.lawd)}));
    if(!sources.length)throw new Error(chosenArea===null?'현재 단지에서 중층 이상 매물을 찾지 못했습니다.':`현재 단지에서 ${chosenArea}㎡ 평형의 중층 이상 매물을 찾지 못했습니다.`);
    const sourceAsks=sources.map(item=>Number(item.ask)).filter(value=>Number.isFinite(value)&&value>0);
    if(!sourceAsks.length)throw new Error('선택한 평형의 현재 최저 호가를 확인하지 못했습니다.');
    const sourceSellPrice=sourceSellPriceOverride??Math.min(...sourceAsks);
    const areaRange=`${Math.round(Number(sources[0]?.py)||chosenArea/3.3058)}평 (전용 ${chosenArea}㎡)`;
    const sourceHistoryKeys=new Set(sources.map(item=>item.entityKey));
    let listingDone=0;
    const listingResults=await Promise.all(targets.map(async target=>{
      const result=await fetchListings(target.lawd,null,{occupancy:'available',floorScope:'mid'});
      listingDone+=1;if(myToken===searchToken)listingUpgradeProgress(output,30+20*listingDone/targets.length);
      return {target,data:result};
    }));
    if(myToken!==searchToken)return;
    const indexes=new Map([[selected.lawd,sourceHistoryIndex]]),candidates=[];
    for(const {target,data:result} of listingResults){
      // 같은 지역이면 기준 단지와 후보를 한 색인에 넣어 양쪽 거래를 모두 연결한다.
      const sameRegion=target.lawd===selected.lawd;
      const items=sameRegion?[...sourceData.items,...(result.items||[])]:result.items;
      const index=listingUpgradeEntityIndex(target.lawd,items);
      indexes.set(target.lawd,index);
      for(const item of index.entities.values()){
        if(sourceHistoryKeys.has(item.entityKey) || (sameRegion&&selected.nid&&String(item.nid)===String(selected.nid)))continue;
        if(bands.length&&!bands.some(band=>{const py=Number(item.py);return Number.isFinite(py)&&py>=band&&py<band+10;}))continue;
        candidates.push({...item,region:target.name,asOf:result.asOf,uploadedAt:result.uploadedAt});
      }
    }
    if(!candidates.length){listingUpgradeResultData={rows:[],sources,areaRange,asOf:sourceData.asOf,uploadedAt:sourceData.uploadedAt,sourceSellPrice,sourceSellPriceMode:customPriceMode?'custom':'lowest'};renderListingUpgrade(listingUpgradeResultData,output);scrollListingUpgradeHeader(output);return;}
    const historyMonthKeys=lastMonthsYm(73).slice().reverse(),monthKeys=historyMonthKeys.slice(-12);
    const tradeLawds=listingUpgradeTradeLawds(selected.lawd,candidates);let tradeDone=0;
    const tradeResults=await Promise.all(tradeLawds.map(async lawd=>{
      const months=await listingUpgradeTradeMonths(lawd,historyMonthKeys);
      tradeDone+=1;if(myToken===searchToken)listingUpgradeProgress(output,50+40*tradeDone/tradeLawds.length);
      return {lawd,months};
    }));
    if(myToken!==searchToken)return;
    const eligibleKeys=new Set([...sourceHistoryKeys,...candidates.map(x=>x.entityKey)]),monthlyByEntity=new Map();
    for(const {lawd,months} of tradeResults){
      const index=indexes.get(lawd);
      if(!index)continue;
      for(const month of months)for(const trade of month.items){
        if(!Number.isFinite(Number(trade.amt))||Number(trade.amt)<=0)continue;
        const key=listingUpgradeFindEntity(index,lawd,trade);if(!key||!eligibleKeys.has(key))continue;
        let entityTrades=monthlyByEntity.get(key);if(!entityTrades)monthlyByEntity.set(key,entityTrades=[]);
        entityTrades.push({...trade,ym:month.ym,amt:Number(trade.amt)});
      }
    }
    const monthlyFor=key=>listingUpgradeMonthlySeries(key,monthKeys,historyMonthKeys,monthlyByEntity);
    const actualPeakByEntity=new Map([...eligibleKeys].map(key=>[key,listingUpgradeActualThreeYearPeak(key,historyMonthKeys,monthlyByEntity)]));
    const rows=[];
    for(const source of sources){
      const sourceMonthly=monthlyFor(source.entityKey);
      for(const candidate of candidates){
        const targetMonthly=monthlyFor(candidate.entityKey),averageGap=compareOneYearAverageGap([{monthly:sourceMonthly},{monthly:targetMonthly}]);
        if(!Number.isFinite(averageGap)||averageGap<2-1e-9)continue;
        if(Number(candidate.ask)<=sourceSellPrice)continue;
        const currentGap=Number(candidate.ask)-sourceSellPrice,narrowed=averageGap-currentGap;
        if(listingUpgradeNarrowingEligible(narrowed))rows.push({source,sourceSellPrice,target:candidate,averageGap,currentGap,narrowed,monthlyPrices:listingUpgradeMonthlyPrices(sourceMonthly,targetMonthly),actualPeaks:{source:actualPeakByEntity.get(source.entityKey),target:actualPeakByEntity.get(candidate.entityKey)},coverage:12});
      }
    }
    rows.sort((a,b)=>b.narrowed-a.narrowed||b.averageGap-a.averageGap||a.target.ask-b.target.ask);
    if(myToken===searchToken)listingUpgradeProgress(output,95);
    listingUpgradeResultData={rows,sources,areaRange,asOf:sourceData.asOf,uploadedAt:sourceData.uploadedAt,sourceSellPrice,sourceSellPriceMode:customPriceMode?'custom':'lowest'};renderListingUpgrade(listingUpgradeResultData,output);scrollListingUpgradeHeader(output);
  }catch(error){
    if(myToken===searchToken)reportAnalysisFailure('upgrade',error);
    if(error.auth)aptsumSubscriberGate.recheck();
    if(myToken===searchToken){output.innerHTML=`<div class="mup-empty">갈아타기 후보를 불러오지 못했습니다. ${esc(error.message||'잠시 후 다시 시도해 주세요.')}</div>`;}
  }finally{if(myToken===searchToken){button.disabled=false;const status=document.getElementById('listingUpgradeRunStatus');if(status){status.hidden=true;status.textContent='';}}}
}
