import { createHmac } from "node:crypto";
import { ALL_REGIONS } from "./regions.mjs";

export const LISTING_USAGE_WARN_PER_HOUR = 120;
export const LISTING_UNIQUE_REGION_WARN_PER_HOUR = 12;
export const LISTING_USAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const LISTING_USAGE_WINDOW_MS = 48 * 60 * 60 * 1000;

const REPEAT_WARN = 10;
const OVERLAP_WARN = 2;
const regionNames = new Map(ALL_REGIONS.map(([name, code]) => [code, name]));
const hourStamp = time => new Date(time).toISOString().slice(0, 13).replace(/[-T:]/g, "");
const hourStart = stamp => Date.parse(`${stamp.slice(0,4)}-${stamp.slice(4,6)}-${stamp.slice(6,8)}T${stamp.slice(8,10)}:00:00Z`);
const minuteStamp = time => new Date(time).toISOString().slice(0, 16).replace(/[-T:]/g, "");
const minuteStart = stamp => Date.parse(`${stamp.slice(0,4)}-${stamp.slice(4,6)}-${stamp.slice(6,8)}T${stamp.slice(8,10)}:${stamp.slice(10,12)}:00Z`);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// One aggregate blob per account and UTC hour. ETag conditional writes avoid lost increments
// when a subscriber opens several regions at once.
export async function recordListingRequest(store, accountId, { lawd = "search", route = "current", did, secret, now = Date.now() } = {}) {
  const stamp = hourStamp(now);
  // Spread parallel multi-region reads across 16 account-hour shards. One blob per
  // account-hour made every region contend on the same ETag write; one blob per
  // region would create too many blobs for the seven-day retention window.
  const shard = [...String(lawd)].reduce((hash, ch) => (hash * 31 + ch.charCodeAt(0)) >>> 0, 0) % 16;
  const key = `hour:${accountId}:${shard}:${stamp}`;
  for (let attempt = 0; attempt < 64; attempt++) {
    const prior = await store.getWithMetadata(key, { type: "json", consistency: "strong" });
    const data = prior?.data;
    const next = data ? { ...data } : { accountId, hour: stamp, requests: 0, regions: {}, routes: {}, minutes: {}, regionMinutes: {}, lastAt: 0 };
    // Older deploys could set these fields; clear them so monitoring never keeps blocking a user.
    delete next.blockedAt;
    delete next.blockedReason;
    next.requests++;
    next.lastAt = Math.max(next.lastAt || 0, now);
    next.regions[lawd] = (next.regions[lawd] || 0) + 1;
    next.routes[route] = (next.routes[route] || 0) + 1;
    const minute = minuteStamp(now);
    next.minutes[minute] = (next.minutes[minute] || 0) + 1;
    next.regionMinutes[minute] ||= {};
    next.regionMinutes[minute][lawd] = (next.regionMinutes[minute][lawd] || 0) + 1;
    // A minute-specific tag deduplicates parallel calls across shards without storing the session ID.
    if (accountId !== "shared" && did && secret) {
      const tag = createHmac("sha256", secret).update(JSON.stringify(["listing", accountId, minute, did])).digest("hex").slice(0, 24);
      next.sessionMinutes ||= {};
      const tags = next.sessionMinutes[minute] ||= [];
      if (!tags.includes(tag)) tags.push(tag);
    }
    const result = prior
      ? await store.setJSON(key, next, { onlyIfMatch: prior.etag })
      : await store.setJSON(key, next, { onlyIfNew: true });
    if (result.modified) return { allowed: true, requests: next.requests };
    await delay(Math.min(60, 4 + attempt * 2) + Math.random() * 12);
  }
  throw new Error("listing_usage_write_conflict");
}

export async function listListingUsage(store, subscribers, now = Date.now()) {
  const windowStart = now - LISTING_USAGE_WINDOW_MS;
  const queryStart = windowStart - 60 * 60 * 1000;
  const cutoff = now - LISTING_USAGE_RETENTION_MS;
  const { blobs } = await store.list({ prefix: "hour:" });
  const grouped = new Map();
  const staleKeys = [];
  for (let offset = 0; offset < blobs.length; offset += 50) await Promise.all(blobs.slice(offset, offset + 50).map(async ({ key }) => {
    const stamp = key.slice(-10);
    const timestamp = hourStart(stamp);
    if (!Number.isFinite(timestamp)) return;
    if (timestamp < cutoff) {
      if (staleKeys.length < 100) staleKeys.push(key);
      return;
    }
    if (timestamp < queryStart || timestamp > now) return;
    const data = await store.get(key, { type: "json", consistency: "strong" });
    if (!data) return;
    if ((Number(data.lastAt) || 0) < windowStart) return;
    const entry = grouped.get(data.accountId) || { accountId: data.accountId, requests48h: 0, peakHour: 0, peakHours: new Map(), minuteCounts: new Map(), sessions: new Map(), peakRepeat: 0, repeatMinutes: new Set(), peakRegionsHour: 0, searches48h: 0, regions: new Map(), regionsByHour: new Map(), lastAt: 0 };
    entry.lastAt = Math.max(entry.lastAt, Number(data.lastAt) || 0);
    for (const [minute, count] of Object.entries(data.minutes || {})) {
      const minuteTime = minuteStart(minute);
      if (minuteTime >= windowStart && minuteTime <= now) {
        const requests = Number(count) || 0;
        entry.requests48h += requests;
        entry.minuteCounts.set(minute,(entry.minuteCounts.get(minute)||0)+requests);
        entry.peakHours.set(hourStamp(minuteTime), (entry.peakHours.get(hourStamp(minuteTime)) || 0) + requests);
      }
    }
    for (const [minute, tags] of Object.entries(data.sessionMinutes || {})) {
      const t = minuteStart(minute);
      if (!(t >= windowStart && t <= now) || !Array.isArray(tags) || data.accountId === "shared") continue;
      const unique = entry.sessions.get(minute) || new Set();
      for (const tag of tags) unique.add(tag);
      entry.sessions.set(minute, unique);
    }
    for (const [minute, regions] of Object.entries(data.regionMinutes || {})) {
      const minuteTime = minuteStart(minute);
      if (minuteTime < windowStart || minuteTime > now) continue;
      for (const [code, count] of Object.entries(regions || {})) {
        if (code === "search") entry.searches48h += Number(count) || 0;
        else {
          entry.peakRepeat = Math.max(entry.peakRepeat, Number(count) || 0);
          if (count >= REPEAT_WARN) entry.repeatMinutes.add(minute);
          entry.regions.set(code, (entry.regions.get(code) || 0) + (Number(count) || 0));
          const hour = hourStamp(minuteTime);
          entry.regionsByHour.set(hour, entry.regionsByHour.get(hour) || new Set());
          entry.regionsByHour.get(hour).add(code);
        }
      }
    }
    entry.peakHour = Math.max(entry.peakHour, ...entry.peakHours.values(), 0);
    entry.peakRegionsHour = Math.max(entry.peakRegionsHour, ...[...entry.regionsByHour.values()].map(regions => regions.size), 0);
    grouped.set(data.accountId, entry);
  }));
  await Promise.all(staleKeys.map(key => store.delete(key).catch(() => {})));

  const names = new Map(subscribers.map(sub => [sub.id, sub.name]));
  return [...grouped.values()].map(entry => {
    const overlaps = [...entry.sessions].filter(([, tags]) => tags.size >= 2);
    const reasons = [];
    if (entry.peakHour >= LISTING_USAGE_WARN_PER_HOUR) reasons.push("시간당 요청량");
    if (entry.peakRegionsHour >= LISTING_UNIQUE_REGION_WARN_PER_HOUR) reasons.push("다지역 조회");
    if (entry.repeatMinutes.size) reasons.push("동일 지역 반복");
    if (overlaps.length >= OVERLAP_WARN) reasons.push("세션 중복 조회");
    return {
      reasons,
      peakRepeat: entry.peakRepeat,
      repeatMinutes: entry.repeatMinutes.size,
      overlapMinutes: overlaps.length,
      lastOverlapAt: Math.max(0, ...overlaps.map(([minute]) => minuteStart(minute))),
      peakSessions: Math.max(0, ...[...entry.sessions.values()].map(tags => tags.size)),
      accountId: entry.accountId,
      name: entry.accountId === "shared" ? "공용 코드" : (names.get(entry.accountId) || "삭제된 구독자"),
      requests48h: entry.requests48h,
      peakMinute: Math.max(0,...entry.minuteCounts.values()),
      peakHour: entry.peakHour,
      peakRegionsHour: entry.peakRegionsHour,
      searches48h: entry.searches48h,
      regions48h: entry.regions.size,
      regions: [...entry.regions].map(([code, requests]) => ({ code, name: regionNames.get(code) || code, requests })).sort((a, b) => a.name.localeCompare(b.name, "ko")),
      lastAt: entry.lastAt,
      suspicious: reasons.length > 0,
    };
  }).sort((a, b) => Number(b.suspicious) - Number(a.suspicious) || b.requests48h - a.requests48h);
}
