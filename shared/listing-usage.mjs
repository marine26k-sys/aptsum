import { ALL_REGIONS } from "./regions.mjs";

export const LISTING_USAGE_WARN_PER_HOUR = 120;
export const LISTING_UNIQUE_REGION_WARN_PER_HOUR = 12;
export const LISTING_USAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const LISTING_USAGE_WINDOW_MS = 48 * 60 * 60 * 1000;

const regionNames = new Map(ALL_REGIONS.map(([name, code]) => [code, name]));
const hourStamp = time => new Date(time).toISOString().slice(0, 13).replace(/[-T:]/g, "");
const hourStart = stamp => Date.parse(`${stamp.slice(0,4)}-${stamp.slice(4,6)}-${stamp.slice(6,8)}T${stamp.slice(8,10)}:00:00Z`);
const minuteStamp = time => new Date(time).toISOString().slice(0, 16).replace(/[-T:]/g, "");
const minuteStart = stamp => Date.parse(`${stamp.slice(0,4)}-${stamp.slice(4,6)}-${stamp.slice(6,8)}T${stamp.slice(8,10)}:${stamp.slice(10,12)}:00Z`);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// One aggregate blob per account and UTC hour. ETag conditional writes avoid lost increments
// when a subscriber opens several regions at once.
export async function recordListingRequest(store, accountId, { lawd = "search", route = "current", now = Date.now() } = {}) {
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
    next.lastAt = now;
    next.regions[lawd] = (next.regions[lawd] || 0) + 1;
    next.routes[route] = (next.routes[route] || 0) + 1;
    const minute = minuteStamp(now);
    next.minutes[minute] = (next.minutes[minute] || 0) + 1;
    next.regionMinutes[minute] ||= {};
    next.regionMinutes[minute][lawd] = (next.regionMinutes[minute][lawd] || 0) + 1;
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
    const entry = grouped.get(data.accountId) || { accountId: data.accountId, requests48h: 0, peakHour: 0, peakHours: new Map(), minuteCounts: new Map(), peakRegionsHour: 0, searches48h: 0, regions: new Map(), regionsByHour: new Map(), lastAt: 0 };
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
    for (const [minute, regions] of Object.entries(data.regionMinutes || {})) {
      const minuteTime = minuteStart(minute);
      if (minuteTime < windowStart || minuteTime > now) continue;
      for (const [code, count] of Object.entries(regions || {})) {
        if (code === "search") entry.searches48h += Number(count) || 0;
        else {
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
  return [...grouped.values()].map(entry => ({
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
    suspicious: entry.peakHour >= LISTING_USAGE_WARN_PER_HOUR || entry.peakRegionsHour >= LISTING_UNIQUE_REGION_WARN_PER_HOUR,
  })).sort((a, b) => Number(b.suspicious) - Number(a.suspicious) || b.requests48h - a.requests48h);
}
