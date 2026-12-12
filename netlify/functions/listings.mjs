import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";
import { hasValidStatsSession } from "../../shared/sessions.mjs";
import { getSubscriberSession } from "../../shared/subscribers.mjs";
import { REGIONS, ALL_LAWDS } from "../../shared/regions.mjs";
import { LISTING_USAGE_WARN_PER_HOUR, LISTING_UNIQUE_REGION_WARN_PER_HOUR, listListingUsage, recordListingRequest } from "../../shared/listing-usage.mjs";

// 구독 전용 "저평가 실매물 (입주가능, 중층 이상)" 탭 데이터 — 2026.09 신규.
//
// 운영자가 stats.html에서 네이버 실매물 크롤링 엑셀을 올리면, 브라우저가 단지·전용면적별로 요약(조회 시점까지
// 실거래 최고가 + 입주가능·중층 이상 최저 호가)한 결과만 이 함수로 보내고, 여기서 지역(lawd)별로 Netlify Blobs에 저장한다.
// 원본 엑셀·요약 데이터 모두 GitHub(=정적 배포 루트)에 올리지 않기 위한 구조다.
//
//   GET  ?lawd=<코드>   구독자(또는 관리자) 세션 필요 — 그 지역 요약 {asOf, items}. nid+umd를 주면 해당 단지만 반환. 단 설정된 무료체험 지역은 누구나
//   GET  ?lawd=<코드>&history=1   같은 지역 인증 규칙으로 최근 2주의 최저 호가 이력 조회
//   GET  ?meta=1        관리자 세션 필요 — 마지막 업로드 정보
//   GET  ?usage=1       관리자 세션 필요 — 최근 48시간 구독자별 API 조회량·이상 사용 현황
//   POST {action:"put", uploadId, asOf, regions:{"시|구": items[]}}  관리자 — 지역 묶음 저장(여러 번 나눠 보냄)
//   POST {action:"finish", uploadId, asOf, lawds[], rows, types}     관리자 — 이번 업로드에 없는 지역 삭제·메타 기록
//
// Blob 이력 저장이 길어지지 않도록 put은 지역별로 나눠 보낸다.
export const config = {
  path: "/api/listings",
  // Edge-enforced ceiling that slows automated bulk extraction while allowing ordinary browsing.
  rateLimit: {
    windowLimit: 240,
    windowSize: 60,
    aggregateBy: ["ip"],
  },
};

const LAWDS = new Set(ALL_LAWDS);
const DEFAULT_TRIAL_LAWD = "11680";
const TRIAL_CITY_PREFIX = "CITYALL:";
const TRIAL_REGION_KEY = "config:trial-region";
const GU_TO_LAWD = new Map();
for (const [si, list] of REGIONS) for (const [gu, code] of list) GU_TO_LAWD.set(`${si}|${gu}`, code);

function trialCityGroups() {
  const 경기 = REGIONS.find(([province]) => province === "경기")?.[1] || [];
  const groups = new Map();
  for (const [name, lawd] of 경기) {
    const split = name.indexOf(" ");
    if (split < 1) continue;
    const city = name.slice(0, split);
    if (!groups.has(city)) groups.set(city, []);
    groups.get(city).push(lawd);
  }
  return new Map([...groups].filter(([, lawds]) => lawds.length > 1));
}

function trialRegionInfo(value) {
  const selected = String(value || "");
  const city = selected.startsWith(TRIAL_CITY_PREFIX) ? selected.slice(TRIAL_CITY_PREFIX.length) : "";
  const cityLawds = city ? trialCityGroups().get(city) : null;
  const lawds = cityLawds?.length ? cityLawds : LAWDS.has(selected) ? [selected] : [];
  if (!lawds.length) return null;
  const entries = REGIONS.flatMap(([province, regions]) => regions
    .filter(([, lawd]) => lawds.includes(lawd))
    .map(([name]) => ({ province, name })));
  const groupedCity = [...trialCityGroups()].find(([, codes]) => codes.length === lawds.length && codes.every(code => lawds.includes(code)))?.[0];
  const name = groupedCity ? `${groupedCity}시 전체` : entries.length === 1 ? entries[0].name : `${entries.length}개 지역`;
  const province = entries[0]?.province || "경기";
  const selectedValue = groupedCity ? `${TRIAL_CITY_PREFIX}${groupedCity}` : lawds[0];
  return { lawd: selectedValue, lawds, province, name, label: groupedCity ? name : `${province} ${name}` };
}

async function currentTrialRegion(store) {
  const config = await store.get(TRIAL_REGION_KEY, { type: "json", consistency: "strong" });
  return trialRegionInfo(config?.lawd) || trialRegionInfo(DEFAULT_TRIAL_LAWD);
}

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "Vary": "Cookie" },
  });
}

export function hasListingsAccess(session) {
  if (!session) return false;
  if (session.kind === "shared") return true;
  // Missing scope is retained for legacy full-access subscribers.
  if (session.kind !== "personal" || !session.sub?.id) return false;
  const scope = session.sub.scope;
  return scope == null || scope === "" || scope === "all" || scope === "listings";
}

async function checkListingUsage(storeFor, session, lawd, route) {
  // Admin and subscriber cookies can coexist. Count requests only when a valid
  // subscriber session is present, attributing personal and shared codes correctly.
  if (!session) return null;
  const accountId = session.kind === "personal" ? session.sub.id : "shared";
  try {
    return await recordListingRequest(storeFor("listing-usage"), accountId, { lawd, route, did: session.did, secret: process.env.SUBSCRIBER_SESSION_SECRET });
  } catch (error) {
    // Tracking is for review only; logging failures must not interrupt subscriber access.
    console.error("listing_usage_tracking_failed");
    return null;
  }
}

const str = (v, max = 200) => String(v ?? "").slice(0, max);
const num = (v) => (Number.isFinite(+v) ? +v : null);
const historyKey = (lawd, uploadId) => `history:${lawd}:${uploadId}`;
const historyIndexKey = (lawd) => `history-index:${lawd}`;
const askMapKey = (lawd) => `ask-map:${lawd}`;

// 업로드 완료 시 한 번만 계산해 저장하는 공개 지도용 집계입니다.
export async function buildAskMap(store, lawd, suppliedIndex) {
  const index = suppliedIndex ?? (await store.get(historyIndexKey(lawd), { type: "json", consistency: "strong" })) ?? [];
  const weeks = new Map();
  const snapshots = await Promise.all(dailyHistoryIndex(index).map(entry => store.get(historyKey(lawd, entry.uploadId), { type: "json", consistency: "strong" })));
  for (const data of snapshots) {
    if (!data) continue;
    const date = new Date(String(data.asOf).replaceAll('.', '-') + 'T00:00:00Z');
    if (!Number.isFinite(+date)) continue;
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    const key = date.toISOString().slice(0, 10);
    if (!weeks.has(key)) weeks.set(key, { last: data.asOf, items: new Map() });
    const week = weeks.get(key);
    if (data.asOf > week.last) week.last = data.asOf;
    for (const item of listingItemsForFloor(data.items, 'available', 'mid')) {
      if (!(item.ask > 0)) continue;
      const itemKey = listingTypeHistoryKey(item);
      const values = week.items.get(itemKey) || [];
      values.push(item.ask);
      week.items.set(itemKey, values);
    }
  }
  const groups = [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const weekly = groups.map(([weekStart, week], i) => {
    const previous = groups[i - 1]?.[1], previousWeekStart = groups[i - 1]?.[0], byComplex = new Map(), byBand = new Map();
    const consecutiveWeek = previousWeekStart && Date.parse(weekStart) - Date.parse(previousWeekStart) === 7 * 86400000;
    if (previous) for (const [itemKey, values] of week.items) {
      const old = previous.items.get(itemKey);
      if (!old?.length) continue;
      const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
      const before = mean(old);
      if (!(before > 0)) continue;
      const nid = itemKey.split('|')[0], currentMean = mean(values), rate = (currentMean / before - 1) * 100;
      const rates = byComplex.get(nid) || [];
      rates.push(rate);
      byComplex.set(nid, rates);
      if (consecutiveWeek) {
        const boundarySafeMean = currentMean + 4 * Number.EPSILON * Math.max(1, Math.abs(currentMean));
        const band = boundarySafeMean < 4 ? 'under4' : String(Math.floor(boundarySafeMean));
        if (!byBand.has(band)) byBand.set(band, new Map());
        const complexes = byBand.get(band), bandRates = complexes.get(nid) || [];
        bandRates.push(rate); complexes.set(nid, bandRates);
      }
    }
    const values = [...byComplex.values()].map(rates => rates.reduce((sum, value) => sum + value, 0) / rates.length);
    const priceBands = Object.fromEntries([...byBand].map(([band, complexes]) => {
      const means = [...complexes.values()].map(rates => rates.reduce((sum, value) => sum + value, 0) / rates.length);
      return [band, { count: means.length, rate: means.length ? means.reduce((sum, value) => sum + value, 0) / means.length : null }];
    }));
    return { weekStart, asOf: week.last, previousAsOf: previous?.last || null, count: values.length, rate: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null, priceBands };
  });
  const current = weekly.at(-1), previous = weekly.at(-2);
  return { lawd, rate: current?.rate ?? null, count: current?.count || 0, asOf: current?.asOf || null, previousAsOf: previous?.asOf || null, weekly, sourceUploadId: index.at(-1)?.uploadId || null, priceBandVersion: 5 };
}

// 각 캐시가 실제로 사용한 이력 색인을 기록해, 오래 걸린 이전 계산이 최신 집계를 덮어써도 재사용하지 않는다.
function askMapHistoryVersion(index) {
  return createHash('sha256').update(JSON.stringify(index)).digest('hex');
}
export async function loadCurrentAskMap(store, lawd) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const index = (await store.get(historyIndexKey(lawd), {type:'json', consistency:'strong'})) || [];
    const historyVersion = askMapHistoryVersion(index);
    const cached = await store.get(askMapKey(lawd), {type:'json', consistency:'strong'});
    if (cached?.priceBandVersion === 5 && cached.historyVersion === historyVersion) return cached;
    const aggregate = {...await buildAskMap(store, lawd, index), historyVersion};
    await store.setJSON(askMapKey(lawd), aggregate);
    const current = (await store.get(historyIndexKey(lawd), {type:'json', consistency:'strong'})) || [];
    if (askMapHistoryVersion(current) === historyVersion) return aggregate;
  }
  throw new Error('호가 이력이 계속 변경되어 집계를 다시 시도해야 합니다.');
}

// 같은 기준일을 다시 올려도 직전 날짜와 비교할 수 있게 날짜별 마지막 업로드만 조회한다.
// 원본 스냅샷과 색인은 모두 보존한다.
export function dailyHistoryIndex(index) {
  const days = new Map();
  for (const x of index) {
    const date = String(x.asOf || "").replace(/[^0-9]/g, "");
    const key = date.length === 8 ? date : `upload:${x.uploadId}`;
    days.set(key, x);
  }
  return [...days.values()];
}

export function recentListingHistory(index, now = Date.now()) {
  const day = new Date(now + 9 * 3600000).toISOString().slice(0,10);
  const end=Date.parse(day+'T00:00:00Z'), start=end-13*86400000;
  return dailyHistoryIndex(index).filter(x=>{
    const digits=String(x.asOf||'').replace(/[^0-9]/g,'');
    if(digits.length!==8)return false;
    const time=Date.parse(`${digits.slice(0,4)}-${digits.slice(4,6)}-${digits.slice(6,8)}T00:00:00Z`);
    return time>=start&&time<=end;
  });
}

export async function saveSnapshot(store, lawd, data) {
  if (!data?.uploadId || !Array.isArray(data.items)) return;
  const indexKey = historyIndexKey(lawd);
  const index = (await store.get(indexKey, { type: "json", consistency: "strong" })) || [];
  if (index.some(x => x.uploadId === data.uploadId)) return;
  await store.setJSON(historyKey(lawd, data.uploadId), data);
  index.push({ uploadId: data.uploadId, asOf: data.asOf || "" });
  await store.setJSON(indexKey, index);
}

// 클라이언트가 보낸 항목을 필요한 필드만 남겨 정리한다(엉뚱한 값·과대 문자열이 저장되지 않도록).
export function listingSearchMatch(item,region,query){
  const norm=value=>String(value||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
  const fields=[item?.apt,item?.umd,region].map(norm);
  const abbreviated=word=>{if([...word].length<4)return false;let offset=0;for(const letter of word){const at=fields[0].indexOf(letter,offset);if(at<0)return false;offset=at+letter.length;}return true;};
  return String(query||'').trim().split(/\s+/).filter(Boolean).every(word=>{const key=norm(word);return fields.some(field=>field.includes(key))||abbreviated(key);});
}

function secondOffer(x){
  const price=num(x?.secondAsk);
  return num(x?.n)>=2 && price>=num(x.ask) && price>0 ? {secondAsk:price} : {};
}
export function cleanItem(x) {
  const peak = num(x?.peak), ask = num(x?.ask), ex = num(x?.ex);
  if ((!(peak > 0) && x?.occupancy !== "presale") || !(ask > 0) || !(ex > 0)) return null;
  const latest=x.latestSale,latestDate=str(latest?.date,8);
  const validLatest=num(latest?.price)>0 && /^\d{6}(\d{2})?$/.test(latestDate) && Number(latestDate.slice(4,6))>=1 && Number(latestDate.slice(4,6))<=12;
  const subwayRaw=x?.subwayMinutes;
  const subwayMinutes=subwayRaw===null||subwayRaw===undefined||String(subwayRaw).trim()===""?null:num(subwayRaw);
  const url = str(x.url, 300);
  return {
    nid: str(x.nid, 20), apt: str(x.apt, 80), umd: str(x.umd, 30), hh: num(x.hh), built: str(x.built, 10),
    ...(subwayMinutes!==null&&subwayMinutes>=0?{subwayMinutes}:{}),
    midAvailable:x.midAvailable!==false,
    ...(x.allFloors && num(x.allFloors.ask)>0 ? {allFloors:{...secondOffer(x.allFloors),ask:num(x.allFloors.ask),n:num(x.allFloors.n)||1,fl:str(x.allFloors.fl,12),dong:str(x.allFloors.dong,20),d:str(x.allFloors.d,8),urgent:x.allFloors.urgent?1:0,url:/^https:\/\/(fin\.land|new\.land|m\.land|land)\.naver\.com\//.test(str(x.allFloors.url,300))?str(x.allFloors.url,300):""}}:{}),
    occupancy: ["tenant", "presale"].includes(x.occupancy) ? x.occupancy : "available",
    ...(num(x.rentMean)>0?{rentMean:num(x.rentMean),rentCount:num(x.rentCount)>0?Math.floor(num(x.rentCount)):null}:{}),
    ...(validLatest?{latestSale:{price:num(latest.price),date:latestDate,floor:latest.floor!==null&&latest.floor!==undefined&&String(latest.floor).trim()!==""&&Number.isInteger(Number(latest.floor))?Number(latest.floor):null}}:{}),
    ex, py: num(x.py),
    ...(x.supplyAreaFloor!==null&&x.supplyAreaFloor!==undefined&&Number.isInteger(num(x.supplyAreaFloor))?{supplyAreaFloor:num(x.supplyAreaFloor)}:{}),
    ...(x.groupVersion==='supply-pyeong-exclusive-v1'?{groupVersion:'supply-pyeong-exclusive-v1'}:{}),
    peak: peak > 0 ? peak : 0, peakYm: str(x.peakYm, 6), ask, ...secondOffer(x), n: num(x.n) || 1,
    fl: str(x.fl, 12), dong: str(x.dong, 20), d: str(x.d, 8), urgent: x.urgent ? 1 : 0,
    url: /^https:\/\/(fin\.land|new\.land|m\.land|land)\.naver\.com\//.test(url) ? url : "",
  };
}

export function listingItemsForFloor(items,occupancy,floorScope='mid'){
  return (items||[]).filter(x=>(x.occupancy||'available')===occupancy && (floorScope==='all'?x.allFloors?.ask>0:x.midAvailable!==false)).map(x=>{
    const {allFloors,...base}=x;
    if(floorScope==='all'){delete base.secondAsk;return {...base,...allFloors};}
    return base;
  });
}
export function listingTypeHistoryKey(item){
  const identity=String(item?.nid||'')+'|'+item?.ex;
  const py=Number(item?.py);
  // Production snapshots predate groupVersion but already contain the source Naver supply pyeong.
  if(Number.isFinite(py)&&py>0&&(!item?.groupVersion||['supply-pyeong-exclusive-v1','supply-area-floor-v1'].includes(item.groupVersion)))return `${identity}|p${py}`;
  if(item?.groupVersion==='supply-pyeong-exclusive-v1')return `${identity}|unmatched`;
  return `${identity}|legacy`;
}
export function snapshotForHistory(data, occupancy, details = false) {
  if (!data) return null;
  const items = listingItemsForFloor(data.items,occupancy);
  return { asOf:data.asOf, uploadId:data.uploadId, ...(data.uploadedAt?{uploadedAt:data.uploadedAt}:{}),
    items:details ? items : items.map(i => ({nid:i.nid, ex:i.ex, ask:i.ask, py:i.py,supplyAreaFloor:i.supplyAreaFloor,groupVersion:i.groupVersion})) };
}

export function prepareListingUpload(regions) {
  const batches = [], unknown = [];
  for (const [key, items] of Object.entries(regions || {})) {
    const lawd = GU_TO_LAWD.get(key);
    if (!lawd) { unknown.push(key); continue; }
    const clean = Array.isArray(items) ? items.map(cleanItem).filter(Boolean) : [];
    if (!clean.length) return {error:"empty_region"};
    batches.push({lawd,clean});
  }
  return {batches,unknown};
}

export function validListingRegions(lawds) {
  return Array.isArray(lawds) && lawds.length>0 && lawds.every(code=>LAWDS.has(code));
}

export default async (request) => handleListings(request, getStore);

export async function handleListings(request, storeFor) {
  const secret = process.env.SUBSCRIBER_SESSION_SECRET;
  if (!secret) return json({ error: "auth_not_configured" }, 503);
  const store = storeFor("listings");
  const isAdmin = hasValidStatsSession(request, secret);

  if (request.method === "GET") {
    const q = new URL(request.url).searchParams;
    if (q.get("trialRegion") === "1") {
      return json(await currentTrialRegion(store));
    }
    if (q.get("trialRegionAdmin") === "1") {
      if (!isAdmin) return json({ error: "stats_auth_required" }, 401);
      return json({ ...await currentTrialRegion(store), regions: REGIONS.flatMap(([province, regions]) => regions.map(([name, code]) => ({ province, name, lawd: code }))) });
    }
    if (q.get("askMapVersion") === "1") {
      const meta = await store.get("meta", { type: "json", consistency: "strong" });
      const active = Array.isArray(meta?.lawds) ? meta.lawds : (await store.list({prefix:"lawd:"})).blobs.map(blob=>blob.key.slice(5));
      return json({ uploadId: meta?.uploadId || null, lawds: [...new Set(active.map(String))].sort() });
    }
    if (q.get("meta")) {
      if (!isAdmin) return json({ error: "stats_auth_required" }, 401);
      return json((await store.get("meta", { type: "json", consistency: "strong" })) || null);
    }
    if (q.get("usage") === "1") {
      if (!isAdmin) return json({ error: "stats_auth_required" }, 401);
      const subscribersStore = storeFor("subscribers");
      const { blobs } = await subscribersStore.list({ prefix: "sub:" });
      const subscribers = (await Promise.all(blobs.map(({ key }) => subscribersStore.get(key, { type: "json", consistency: "strong" })))).filter(Boolean);
      return json({
        items: await listListingUsage(storeFor("listing-usage"), subscribers),
        warnPerHour: LISTING_USAGE_WARN_PER_HOUR,
        warnRegionsPerHour: LISTING_UNIQUE_REGION_WARN_PER_HOUR,
      });
    }
    const floorScope=q.get("floorScope")||"mid";
    if(!["mid","all"].includes(floorScope))return json({error:"invalid_floor_scope"},400);
    if(q.has("search")) {
      const trial=q.get("trial")==="1";
      const trialLawds = new Set(trial ? (await currentTrialRegion(store)).lawds : []);
      const session=await getSubscriberSession(request,secret);
      if(!trial&&!isAdmin&&!hasListingsAccess(session))return json({error:"subscriber_required"},401);
      const query=str(q.get("search"),80).normalize("NFKC").trim();
      if(query.replace(/\s/g,"").length<2)return json({error:"query_too_short"},400);
      const occupancy=q.get("occupancy")||"available";
      if(!["available","tenant","presale"].includes(occupancy))return json({error:"invalid_occupancy"},400);
      await checkListingUsage(storeFor, session, "search", "search");
      const matches=new Map(),failed=[],floorMissing=[];
      const entries=REGIONS.flatMap(([si,list])=>list.map(([gu,lawd])=>({gu:`${si} ${gu}`,lawd}))).filter(t=>!trial||trialLawds.has(t.lawd));
      for(let start=0;start<entries.length;start+=10)await Promise.all(entries.slice(start,start+10).map(async t=>{
        try{
          const data=await store.get(`lawd:${t.lawd}`,{type:"json",consistency:"strong"});
          if(floorScope==='all'&&(data?.items||[]).some(x=>!x.allFloors&&(x.occupancy||'available')===occupancy&&listingSearchMatch(x,t.gu,query)))floorMissing.push(t.gu);
          for(const x of listingItemsForFloor(data?.items,occupancy,floorScope))if(listingSearchMatch(x,t.gu,query)){
            // Broad name search returns only one minimal candidate per complex; details are fetched after selection.
            const key=`${t.lawd}|${x.nid}|${x.umd||''}`;
            if(!matches.has(key))matches.set(key,{nid:x.nid,apt:x.apt,umd:x.umd||'',...t,asOf:data?.asOf||null});
          }
        }catch(e){failed.push(t.gu);}
      }));
      return json({items:[...matches.values()],failedRegions:failed,floorMissing,trial});
    }
    const lawd = q.get("lawd") || "";
    if (!LAWDS.has(lawd) && !(q.get("askMap") === "1" && q.get("all") === "1")) return json({ error: "invalid_lawd" }, 400);
    // 공개 지도는 원본 매물 대신 단지별 동일 비중의 집계만 제공한다.
    if (q.get("askMap") === "1" && q.get("all") === "1") {
      const regions = await Promise.all([...LAWDS].map(async code => {
        try {
          return await loadCurrentAskMap(store, code);
        } catch { return { lawd: code, rate: null, count: 0, asOf: null, previousAsOf: null, weekly: [], error: true }; }
      }));
      return json({ regions });
    }
    if(q.get("askMap")==="1"){
      return json(await loadCurrentAskMap(store, lawd));
    }
    // 무료 체험 지역은 한 곳만 인증 없이 조회 가능 — 나머지는 구독자·관리자만
    const session=await getSubscriberSession(request,secret);
    if (!isAdmin && !hasListingsAccess(session) && !(await currentTrialRegion(store)).lawds.includes(lawd)) return json({ error: "subscriber_required" }, 401);
    const occupancy = q.get("occupancy") || "available";
    if (!["available", "tenant", "presale"].includes(occupancy)) return json({error:"invalid_occupancy"},400);
    await checkListingUsage(storeFor, session, lawd, new URL(request.url).searchParams.get("history") === "1" ? "history" : "current");
    const selectedItems = items => listingItemsForFloor(items,occupancy,floorScope);
    if (q.get("history") === "1") {
      const index = (await store.get(historyIndexKey(lawd), { type: "json", consistency: "strong" })) || [];
      // 한국시간 오늘 포함 최근 14일. 저장된 스냅샷은 삭제하지 않는다.
      const recent = recentListingHistory(index);
      const recentIds = new Set(recent.map(x => x.uploadId));
      const detailIds = new Set(index.filter(x => recentIds.has(x.uploadId)).slice(-3).map(x => x.uploadId));
      const snapshots = await Promise.all(recent.map(async x => {
        const data = await store.get(historyKey(lawd, x.uploadId), { type: "json", consistency: "strong" });
        return snapshotForHistory(data, occupancy, q.get("detail") === "1" && detailIds.has(x.uploadId));
      }));
      return json({ snapshots: snapshots.filter(Boolean) });
    }
    const data = await store.get(`lawd:${lawd}`, { type: "json", consistency: "strong" });
    if(!data)return json({asOf:null,items:[],floorDataAvailable:true}); // 업로드된 엑셀에 없는 지역 — 오류가 아니라 "매물 없음"
    let items=selectedItems(data.items);
    if(q.has("nid")){
      const nid=q.get("nid"),umd=q.get("umd");
      if(!nid||umd===null)return json({error:"invalid_complex"},400);
      items=items.filter(x=>String(x.nid)===nid&&String(x.umd||"")===umd);
    }
    return json({...data,items,floorDataAvailable:floorScope!=="all"||data.items.every(x=>!!x.allFloors)});
  }

  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!isAdmin) return json({ error: "stats_auth_required" }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
  if (body?.action === "setTrialRegion") {
    const selected = str(body.lawd, 40);
    const region = trialRegionInfo(selected);
    if (!region || (!LAWDS.has(selected) && !selected.startsWith(TRIAL_CITY_PREFIX)) || (selected.startsWith(TRIAL_CITY_PREFIX) && region.lawd !== selected)) return json({ error: "invalid_trial_region" }, 400);
    const config = { lawd: region.lawd, lawds: region.lawds, updatedAt: new Date().toISOString() };
    await store.setJSON(TRIAL_REGION_KEY, config);
    return json({ ok: true, ...region, updatedAt: config.updatedAt });
  }
  const uploadId = str(body?.uploadId, 40), asOf = str(body?.asOf, 10);
  if (!uploadId) return json({ error: "invalid_upload" }, 400);

  if (body.action === "put") {
    const prepared = prepareListingUpload(body.regions);
    if (prepared.error) return json({error:prepared.error},400);
    const saved = [], {unknown,batches} = prepared;
    for (const {lawd,clean} of batches) {
      const latestKey = `lawd:${lawd}`;
      const previous = await store.get(latestKey, { type: "json", consistency: "strong" });
      // 배포 전 최신본도 첫 새 업로드 때 이력으로 편입한다.
      if (previous) await saveSnapshot(store, lawd, previous);
      const next = { asOf, uploadId, uploadedAt:new Date().toISOString(), items: clean };
      await saveSnapshot(store, lawd, next);
      await store.setJSON(latestKey, next);
      // 화면을 열 때 과거 이력을 계산하지 않도록 업로드 직후 공개용 집계를 미리 갱신한다.
      try {
        await loadCurrentAskMap(store, lawd);
      } catch {
        // 다음 조회에서 이력 버전을 확인하고 다시 계산한다.
      }
      saved.push(lawd);
    }
    return json({ saved, unknown });
  }

  if (body.action === "finish") {
    if (!validListingRegions(body.lawds)) return json({error:"invalid_regions"},400);
    const keep = new Set(body.lawds);
    // 이전 업로드에만 있던 지역은 지워야 옛 호가가 계속 보이지 않는다.
    const { blobs } = await store.list({ prefix: "lawd:" });
    const removed = [];
    for (const b of blobs) {
      const lawd = b.key.slice(5);
      if (!keep.has(lawd)) {
        await store.delete(b.key);
        await store.delete(askMapKey(lawd));
        removed.push(lawd);
      }
    }
    const cachedMaps = await store.list({ prefix: "ask-map:" });
    for (const b of cachedMaps.blobs) {
      if (!keep.has(b.key.slice(8))) await store.delete(b.key);
    }
    // 지도 집계는 조회 시 필요한 지역만 계산한다. 전체 지역 이력을 여기서 다시 읽으면
    // 업로드 마무리가 시간 제한을 넘길 수 있다. put 단계에서 기존 캐시는 이미 지웠다.
    const meta = {
      uploadId, asOf, uploadedAt: new Date().toISOString(), regions: keep.size, lawds: [...keep].sort(),
      rows: num(body.rows), types: num(body.types), fileName: str(body.fileName, 120),
    };
    await store.setJSON("meta", meta);
    return json({ ok: true, removed, meta });
  }

  return json({ error: "invalid_action" }, 400);
}
