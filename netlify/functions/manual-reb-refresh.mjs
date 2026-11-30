import { hasValidStatsSession } from "../../shared/sessions.mjs";

const REPO = "marine26k-sys/aptsum";
const WORKFLOWS = {
  prices: "collect-reb-apartment-prices.yml",
  "weekly-index": "collect-reb-weekly-index.yml",
};
const PREVIEW_ORIGIN = /^https:\/\/deploy-preview-\d+--aptsum\.netlify\.app$/;
const ALLOWED_ORIGINS = /^https:\/\/(?:www\.)?aptsum\.kr$/;
const lastDispatchAt = new Map();

export const config = { path: "/api/manual-reb-refresh" };

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache", Vary: "Cookie" },
  });
}

export default async request => {
  if (request.method !== "POST") return json({ message: "POST 요청만 허용됩니다." }, 405);

  const origin = request.headers.get("origin") || "";
  if (PREVIEW_ORIGIN.test(origin)) return json({ message: "수동 수집은 운영 사이트에서만 실행할 수 있습니다." }, 403);
  if (!ALLOWED_ORIGINS.test(origin)) return json({ message: "허용되지 않은 요청입니다." }, 403);

  const sessionSecret = process.env.SUBSCRIBER_SESSION_SECRET;
  if (!sessionSecret || !process.env.STATS_ACCESS_CODE) return json({ message: "관리자 인증 설정이 필요합니다." }, 503);
  if (!hasValidStatsSession(request, sessionSecret)) return json({ message: "관리자 로그인 후 다시 시도해주세요." }, 401);

  const token = process.env.GITHUB_ACTIONS_TOKEN;
  if (!token) return json({ message: "수동 수집 연동 설정이 필요합니다." }, 503);

  let dataset;
  try {
    dataset = (await request.json())?.dataset;
  } catch {
    return json({ message: "요청 내용을 확인해주세요." }, 400);
  }
  if (typeof dataset !== "string" || !Object.hasOwn(WORKFLOWS, dataset)) {
    return json({ message: "요청한 통계 자료를 확인할 수 없습니다." }, 400);
  }
  const workflow = WORKFLOWS[dataset];

  const lastDispatch = lastDispatchAt.get(dataset) || 0;
  if (Date.now() - lastDispatch < 60_000) {
    return json({ message: "이미 수집 요청을 보냈습니다. 잠시 후 다시 시도해주세요." }, 429);
  }
  lastDispatchAt.set(dataset, Date.now());

  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status !== 204) throw new Error(`GitHub workflow dispatch failed: ${workflow}`);
    const message = dataset === "prices"
      ? "매매가격 자료 갱신을 실행했습니다."
      : "한국부동산원 지수 갱신을 실행했습니다.";
    return json({ ok: true, message });
  } catch {
    // GitHub가 요청을 수락한 뒤 응답이 끊겼을 수 있으므로 실패해도 쿨다운을 유지한다.
    return json({ message: "GitHub 갱신 요청에 실패했습니다. 1분 후 다시 확인해주세요." }, 502);
  }
};
