#!/usr/bin/env node
// 국토부 실거래(매매/분양권/전세) 월별 데이터를 지원 지역 전체(서울·경기·인천·부산)에 대해 미리 수집해
// data/<kind>/<lawd>/<ym>.json 으로 저장한다. Netlify 함수(analyze/presale/rent.mjs)는 이 정적 파일이
// 있으면 국토부 API를 호출하지 않고 그대로 서빙한다 (netlify/functions/_static.mjs 참고).
//
// 사용법:
//   DATA_GO_KR_KEY=xxx node scripts/collect-trades.mjs [--kinds=analyze,presale,rent] [--months=73] [--refresh=4] [--force] [--only=11680,HS-동탄구]
// 수집이 끝나면 같은 실행에서 data/tier-map.json도 최근 36개월 기준으로 다시 생성한다.
//
// - months: 오늘 기준 과거 몇 개월치를 확보할지 (기본 73 = 5년 전 기준월 + 직전 거래월 여유 12개월)
// - refresh: 최근 N개월은 이미 파일이 있어도 항상 다시 조회 (실거래 신고 지연으로 뒤늦게 채워지는 값을 잡기 위함,
//   정기 배치는 하루 세 번(한국시간 05:00·12:00·18:00) 최근 4개월을 다시 확인한다)
// - force: 전체를 무조건 재수집 (최초 백필 재실행 등)
// - only: 특정 지역 코드만 (콤마 구분) — 디버그/부분 재수집용

import { inspectTradeMonth } from '../shared/trade-integrity.mjs';
import { mkdir, writeFile, readFile, access, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync, execSync } from "node:child_process";
import path from "node:path";
import { recentTradeMonths, coversFullTradeBatch, TRADE_HISTORY_MONTHS } from "../shared/trade-batch-policy.mjs";
import { ALL_LAWDS, SPLIT_REGIONS } from "../shared/regions.mjs";
import { fetchText, parseTrade, parsePresale, parseRent } from "../shared/rtms-parse.mjs";
import { preserveTradeFirstSeen } from "../shared/trade-first-seen.mjs";
import { correctPresaleSupplyAreas } from "../shared/supply-area-loader.mjs";

// GitHub Actions가 300분 타임아웃으로 죽거나 스크립트가 도중에 죽어도(API 장애 등) 그때까지
// 받아온 데이터는 살아남도록, kind 하나가 끝날 때마다(또는 catch 시) 바로 커밋·푸시해버린다.
// 커밋 identity(git config user.name/email)는 워크플로의 앞단 스텝에서 미리 설정돼 있어야 함.
// collect-hhcnt.mjs와 동일한 취지: 다른 워크플로(collect-hhcnt 등)가 동시에 main에 푸시해
// "rejected (fetch first)"가 나는 경우를 대비해 push 실패 시 fetch + rebase 후 재시도한다
// (data/analyze|presale|rent는 collect-hhcnt.mjs가 건드리는 data/hhcnt와 경로가 겹치지 않으므로
// rebase 충돌 가능성이 거의 없음).
const PUSH_RETRIES = 5;

function pushWithRetry() {
  for (let attempt = 1; attempt <= PUSH_RETRIES; attempt++) {
    try {
      execSync("git push", { stdio: "inherit" });
      return;
    } catch (e) {
      if (attempt === PUSH_RETRIES) throw e;
      console.error(`  push 거절됨, fetch+rebase 후 재시도 (${attempt}/${PUSH_RETRIES})`);
      execSync("git fetch origin main", { stdio: "inherit" });
      execSync("git rebase origin/main", { stdio: "inherit" });
    }
  }
}

function commitProgress(message) {
  message += " [skip netlify]";
  try {
    // 아직 한 건도 성공 못 해서 폴더 자체가 없는 kind가 섞여 있으면 git add가 그 경로에서
    // "pathspec did not match any files"로 죽어버리므로(exit 128), 존재하는 디렉토리만 add
    const paths = ["data/trade-feed", "data/analyze", "data/presale", "data/rent", "data/tier-map.json", "data/regional-change.json", "data/regional-samples.json", "data/regional-all-samples.json", "data/regional-change-details", "data/trade-batch-status.json", "data/complex-index.json"].filter((d) => existsSync(d));
    if (!paths.length) return;
    execSync(`git add ${paths.join(" ")}`, { stdio: "inherit" });
    const diff = execSync("git diff --cached --name-only").toString().trim();
    if (!diff) return; // 변경 없으면 커밋 안 함
    execSync(`git commit -m ${JSON.stringify(message)}`, { stdio: "inherit" });
    pushWithRetry();
    console.log(`  (중간 커밋 완료: ${message})`);
  } catch (e) {
    // 커밋 실패해도 데이터 수집 자체는 계속 진행 (다음 중간 커밋이나 워크플로의 always() 스텝이 재시도)
    console.error("  중간 커밋 실패(계속 진행):", e.message);
    // rebase 도중 충돌 등으로 중단된 상태면 다음 커밋을 위해 정리
    try { execSync("git rebase --abort", { stdio: "ignore" }); } catch {}
  }
}

const KIND_CONFIG = {
  analyze: { url: "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev", parse: parseTrade, dir: "data/analyze" },
  presale: { url: "https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade", parse: parsePresale, dir: "data/presale" },
  rent:    { url: "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent", parse: parseRent, dir: "data/rent" },
};

function parseArgs() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  }));
  return {
    kinds: args.kinds ? String(args.kinds).split(",") : Object.keys(KIND_CONFIG),
    months: parseInt(args.months, 10) || TRADE_HISTORY_MONTHS,
    refresh: parseInt(args.refresh, 10) || 4,
    force: !!args.force,
    only: args.only ? String(args.only).split(",") : null,
  };
}

const recentYms = recentTradeMonths;
const presaleAreaMaps = new Map();
async function correctPresaleAreasForLawd(items, lawd) {
  if (!presaleAreaMaps.has(lawd)) {
    const promise = readFile(`data/supply-area-naver/${lawd}.json`, "utf8")
      .then(raw => JSON.parse(raw))
      .catch(() => []);
    presaleAreaMaps.set(lawd, promise);
  }
  return correctPresaleSupplyAreas(items, await presaleAreaMaps.get(lawd), lawd);
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

// 지역코드(lawd) → 실제 조회에 필요한 raw 코드 묶음 해석. 결과: [{code, ymFilter?, dongFilter?}] 형태가 아니라
// analyze.mjs와 동일하게 "이 ym이 신규코드 구간인지 과거 통합코드 구간인지"를 판단해 그때그때 병합한다.
function failInfo(...results) {
  return results.find((r) => r.failed)?.info || "unknown";
}

async function fetchMergedMonth(cfg, key, lawd, ym) {
  if (lawd.startsWith("IC-")) return fetchIncheonMonth(cfg, key, lawd.slice(3), ym);
  const prefix = Object.keys(SPLIT_REGIONS).find((p) => lawd.startsWith(p));
  if (!prefix) {
    const r = await fetchText(cfg.url, key, lawd, ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym);
  }
  const scfg = SPLIT_REGIONS[prefix];
  const gu = lawd.slice(prefix.length);
  const code = scfg.codes[gu];
  const dongs = scfg.dongs[gu];
  if (ym >= scfg.split) {
    const r = await fetchText(cfg.url, key, code, ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym);
  }
  const [rNew, rOld] = await Promise.all([fetchText(cfg.url, key, code, ym), fetchText(cfg.url, key, scfg.oldCode, ym)]);
  if (rNew.failed || rOld.failed) throw new Error(failInfo(rNew, rOld));
  const a = cfg.parse(rNew.text, ym);
  const b = cfg.parse(rOld.text, ym).filter((t) => dongs.includes(t.umd));
  const seen = new Set();
  const merged = [];
  for (const t of [...a, ...b]) {
    const k = `${t.apt}|${t.umd}|${t.area}|${t.amt}|${t.ym}|${t.d}|${t.floor}`;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(t);
  }
  return merged;
}

async function fetchIncheonMonth(cfg, key, guName, ym) {
  const scfg = SPLIT_REGIONS["IC-"];
  const code = scfg.codes[guName];
  if (ym >= scfg.split) {
    const r = await fetchText(cfg.url, key, code, ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym);
  }
  if (guName === "제물포구") {
    const [c110, c140] = await Promise.all([fetchText(cfg.url, key, "28110", ym), fetchText(cfg.url, key, "28140", ym)]);
    if (c110.failed || c140.failed) throw new Error(failInfo(c110, c140));
    const mainland = cfg.parse(c110.text, ym).filter((t) => !scfg.islandDongs.includes(t.umd));
    const dong = cfg.parse(c140.text, ym);
    return [...mainland, ...dong];
  }
  if (guName === "영종구") {
    const r = await fetchText(cfg.url, key, "28110", ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym).filter((t) => scfg.islandDongs.includes(t.umd));
  }
  if (guName === "서해구") {
    const r = await fetchText(cfg.url, key, "28260", ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym).filter((t) => !scfg.geomdanDongs.includes(t.umd));
  }
  if (guName === "검단구") {
    const r = await fetchText(cfg.url, key, "28260", ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym).filter((t) => scfg.geomdanDongs.includes(t.umd));
  }
  throw new Error(`알 수 없는 인천 구: ${guName}`);
}

// 동시 실행 개수 제한 큐 (data.go.kr에 과도한 동시요청 방지)
async function pool(items, limit, worker) {
  let i = 0, ok = 0, fail = 0;
  async function run() {
    while (i < items.length) {
      const idx = i++;
      try { await worker(items[idx]); ok++; }
      catch (e) { fail++; console.error("  실패:", items[idx], e.message); }
    }
  }
  await Promise.all(Array.from({ length: limit }, run));
  return { ok, fail };
}

async function main() {
  const startedAt = new Date().toISOString();
  const opt = parseArgs();
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) { console.error("DATA_GO_KR_KEY 환경변수가 없습니다."); process.exit(1); }

  const lawds = opt.only || ALL_LAWDS;
  const yms = recentYms(opt.months);
  const refreshSet = new Set(yms.slice(0, opt.refresh)); // 최신 N개월
  const failedMonths=[];
  const failedKinds = []; // 실패가 한 건이라도 있었던 kind — 끝에서 실행 결과를 실패로 표시하는 데 씀

  for (const kind of opt.kinds) {
    const cfg = KIND_CONFIG[kind];
    if (!cfg) { console.error(`알 수 없는 kind: ${kind}`); continue; }
    console.log(`\n=== ${kind} 수집 시작 (지역 ${lawds.length}개 × 최대 ${yms.length}개월) ===`);

    const tasks = [];
    for (const lawd of lawds) {
      for (const ym of yms) {
        tasks.push({ lawd, ym });
      }
    }

    // 동시 실행 수: 예전엔 8이었는데, data.go.kr RTMS API의 초당/동시 요청 제한에 걸려 8개씩
    // 한꺼번에 실패하는 현상이 있었음(일일 트래픽 한도는 운영 계정이라 넉넉함에도 발생 — 2026.09).
    // 다른 배치(collect-hhcnt.mjs)가 쓰는 3과 동일하게 낮춤.
    const { ok, fail } = await pool(tasks, 3, async ({ lawd, ym }) => {
      const dir = path.join(cfg.dir, lawd);
      const file = path.join(dir, `${ym}.json`);
      if (!opt.force && !refreshSet.has(ym) && (await exists(file))) return; // 과거월 + 이미 있음 → 스킵

      // 실패 사유(resultCode 등)를 그대로 던져 로그에 남긴다 — 실패는 파일을 안 남겨서 다음 실행 때 재시도됨
      let items;
      for(let attempt=0;attempt<2;attempt++){
        try{
          items=await fetchMergedMonth(cfg,key,lawd,ym);
          if (kind === 'presale') items = await correctPresaleAreasForLawd(items, lawd);
          const {zeroDeposits}=inspectTradeMonth(kind,ym,items);
          if(zeroDeposits) console.warn(`${kind} ${lawd} ${ym}: 보증금 0 표시 ${zeroDeposits}건 확인 필요`);
          break;
        }
        catch(error){if(attempt===1){failedMonths.push({kind,lawd,ym});throw error;}console.warn(`${kind} ${lawd} ${ym}: 30초 후 재시도`);await new Promise(resolve=>setTimeout(resolve,30000));}
      }

      await mkdir(dir, { recursive: true });
      let previousItems=[];
      try{
        const previous=JSON.parse(await readFile(file,"utf8"));
        if(Array.isArray(previous?.items))previousItems=previous.items;
      }catch{}
      const collectedAt=new Date().toISOString();
      items=preserveTradeFirstSeen(previousItems,items,collectedAt);
      const temp=file+".tmp";
      await writeFile(temp, JSON.stringify({ ym, items, updatedAt: collectedAt }));
      await rename(temp,file);
    });
    console.log(`${kind}: 성공 ${ok}건, 실패 ${fail}건 (총 ${tasks.length}건 중 스킵 제외)`);
    if (fail > 0) failedKinds.push(`${kind} ${fail}건`);

    // 종류별 중간 결과는 보존하되, 마지막 급지 데이터까지 만든 뒤 한 번만 빌드되도록 한다.
    commitProgress(`chore: ${kind} 실거래 배치 수집 중간 커밋 ${new Date().toISOString()} [skip ci]`);
  }

  // 자동/수동 수집 모두 같은 실행에서 급지 대시보드를 갱신한다. 매매·분양권 파일을
  // 이미 중간 커밋했더라도 현재 작업 디렉터리의 최신 파일을 읽어 최종 커밋에 포함한다.
  // 한 대시보드 생성이 실패해도 다른 대시보드는 최신 수집 자료로 갱신한다.
  for (const [label, args] of [
    ["신규 거래·신고가", ["scripts/build-trade-feed.mjs"]],
    ["단지 검색 목록", ["scripts/build-complex-index.mjs"]],
    ["급지 대시보드", ["scripts/build-tier-map.mjs", "--months=36"]],
    ["지역 변동률", ["scripts/build-regional-change.mjs"]],
  ]) {
    console.log(`\n=== ${label} 데이터 갱신 ===`);
    try { execFileSync(process.execPath, args, { stdio: "inherit" }); }
    catch { failedKinds.push(`${label} 생성 실패`); console.error(`${label} 생성 실패 — 기존 자료 유지`); }
  }
  await writeFile('data/trade-batch-status.json',JSON.stringify({startedAt,fullScope:coversFullTradeBatch(opt),finishedAt:new Date().toISOString(),status:failedKinds.length?'partial_failure':'success',failedMonths,failedSteps:failedKinds}));
  commitProgress(`chore: 실거래 수집 후 급지·지역 변동률 대시보드 갱신 ${new Date().toISOString()}`);

  // 2026.09 추가 — 예전엔 요청이 전부 실패해도(예: run 35799731728, 양주시 180건 전부
  // UND_ERR_CONNECT_TIMEOUT) 스크립트가 정상 종료해서 Actions에 "성공"으로 떴다(운영자 지적).
  // 한 건이라도 실패하면 exit code 1로 끝내 실행을 빨간색(실패)으로 표시한다. 성공한 데이터는 위에서
  // kind마다 이미 커밋했고, 실패한 달은 파일을 남기지 않아 다음 실행(또는 Re-run) 때 자동으로 다시 받는다.
  // process.exit 대신 exitCode를 써서 남은 출력이 잘리지 않게 한다.
  if (failedKinds.length) {
    console.error(`\n⚠️  수집 실패가 있습니다 (${failedKinds.join(", ")}) — 실패한 달은 다음 실행 때 자동 재시도됩니다. 바로 채우려면 이 워크플로를 다시 실행하세요.`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  commitProgress(`chore: 실거래 배치 수집 중단 시점까지 커밋 ${new Date().toISOString()}`); // 죽기 직전까지라도 커밋
  process.exit(1);
});
