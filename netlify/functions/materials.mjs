import { randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { hasValidStatsSession } from "../../shared/sessions.mjs";

export const config = {
  path: "/api/materials",
  rateLimit: { windowLimit: 180, windowSize: 60, aggregateBy: ["ip"] },
};

export const MAX_FILE_SIZE = 4 * 1024 * 1024;
const META_PREFIX = "meta:";
const FILE_PREFIX = "file:";
const SAMPLE_KEY = "sample:selection";
const TYPES = new Map([
  ["pdf", "application/pdf"],
  ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ["xls", "application/vnd.ms-excel"],
  ["csv", "text/csv; charset=utf-8"],
  ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ["doc", "application/msword"],
  ["pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ["ppt", "application/vnd.ms-powerpoint"],
  ["hwp", "application/x-hwp"],
  ["hwpx", "application/vnd.hancom.hwpx"],
  ["zip", "application/zip"],
  ["html", "text/html; charset=utf-8"],
  ["htm", "text/html; charset=utf-8"],
]);

const json = (body, status = 200, headers = {}) => Response.json(body, {
  status,
  headers: { "Cache-Control": "no-store", Vary: "Cookie", ...headers },
});

function cleanFilename(value) {
  return String(value || "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function downloadHeaders(item) {
  const extension = item.name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase() || "bin";
  const fallback = `download.${extension}`;
  return {
    "Cache-Control": "public, max-age=300, stale-while-revalidate=60",
    "Content-Type": TYPES.get(extension) || "application/octet-stream",
    "Content-Disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(item.name)}`,
    "Content-Length": String(item.size),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
}

async function listMaterials(store) {
  const { blobs } = await store.list({ prefix: META_PREFIX });
  const files = (await Promise.all(blobs.map(({ key }) => store.get(key, { type: "json", consistency: "strong" }).catch(() => null))))
    .filter(item => item && typeof item.id === "string" && typeof item.name === "string" && Number.isFinite(item.size))
    .sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
  return files;
}

function sampleFileMetadata(metadata) {
  if (!metadata || typeof metadata.name !== "string" || !Number.isFinite(Number(metadata.size))) return null;
  return { name: metadata.name, size: Number(metadata.size), uploadedAt: String(metadata.uploadedAt || "") };
}

function selectionSampleHeaders(file) {
  return {
    "Cache-Control": "no-store",
    "Content-Type": "text/html; charset=utf-8",
    'Content-Disposition': 'inline; filename="selection-sample.html"',
    "Content-Length": String(file.size),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; font-src data: https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  };
}

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export async function handleMaterials(request, {
  secret = process.env.SUBSCRIBER_SESSION_SECRET,
  accessCode = process.env.STATS_ACCESS_CODE,
  store = getStore("free-materials"),
} = {}) {
  const url = new URL(request.url);

  if (request.method === "GET") {
    try {
      const sample = url.searchParams.get("sample");
      if (sample === "meta") {
        if (!secret || !hasValidStatsSession(request, secret)) return json({ error: "stats_auth_required" }, 401);
        const record = await store.getMetadata(SAMPLE_KEY, { consistency: "strong" });
        return json({ file: sampleFileMetadata(record?.metadata), source: record ? "uploaded" : "static" });
      }
      if (sample === "info") {
        const record = await store.getMetadata(SAMPLE_KEY, { consistency: "strong" });
        return json({ name: sampleFileMetadata(record?.metadata)?.name || null });
      }
      if (sample === "1") {
        const record = await store.getWithMetadata(SAMPLE_KEY, { type: "blob", consistency: "strong" });
        const file = sampleFileMetadata(record?.metadata);
        if (!record || !file) return Response.redirect(new URL("/samples/selection-sample.html", url.origin), 302);
        return new Response(record.data.stream(), { headers: selectionSampleHeaders(file) });
      }
      const id = url.searchParams.get("download");
      if (!id) return json({ files: await listMaterials(store) }, 200, {
        "Cache-Control": "public, max-age=0, must-revalidate",
        Vary: "Accept-Encoding",
      });
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "not_found" }, 404);
      const item = await store.get(`${META_PREFIX}${id}`, { type: "json", consistency: "strong" });
      if (!item || item.id !== id) return json({ error: "not_found" }, 404);
      const file = await store.get(`${FILE_PREFIX}${id}`, { type: "blob" });
      if (!file) return json({ error: "not_found" }, 404);
      return new Response(file.stream(), { headers: downloadHeaders(item) });
    } catch (error) {
      console.error("materials read failed", error?.message || error);
      return json({ error: "materials_unavailable" }, 503);
    }
  }

  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  if (!secret || !accessCode) return json({ error: "auth_not_configured" }, 503);
  if (!hasValidStatsSession(request, secret)) return json({ error: "stats_auth_required" }, 401);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);

  try {
    if (request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!file || typeof file.arrayBuffer !== "function") return json({ error: "file_required" }, 400);
      const name = cleanFilename(file.name);
      const extension = name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
      if (form.get("kind") === "selection-sample") {
        if (!extension || !["html", "htm"].includes(extension)) return json({ error: "sample_file_type_not_allowed" }, 415);
        if (!file.size) return json({ error: "empty_file" }, 400);
        if (file.size > MAX_FILE_SIZE) return json({ error: "file_too_large", maxBytes: MAX_FILE_SIZE }, 413);
        const item = { name, size: file.size, uploadedAt: new Date().toISOString() };
        await store.set(SAMPLE_KEY, new Blob([await file.arrayBuffer()], { type: "text/html; charset=utf-8" }), { metadata: item });
        return json({ file: item }, 200);
      }
      if (!extension || !TYPES.has(extension)) return json({ error: "file_type_not_allowed" }, 415);
      if (!file.size) return json({ error: "empty_file" }, 400);
      if (file.size > MAX_FILE_SIZE) return json({ error: "file_too_large", maxBytes: MAX_FILE_SIZE }, 413);

      const id = randomUUID();
      const item = { id, name, size: file.size, uploadedAt: new Date().toISOString() };
      await store.set(`${FILE_PREFIX}${id}`, new Blob([await file.arrayBuffer()], { type: TYPES.get(extension) }));
      try {
        await store.setJSON(`${META_PREFIX}${id}`, item);
      } catch (error) {
        await store.delete(`${FILE_PREFIX}${id}`).catch(() => {});
        throw error;
      }
      return json({ file: item }, 201);
    }

    const body = await request.json().catch(() => null);
    if (body?.action === "delete-sample") {
      await store.delete(SAMPLE_KEY);
      return json({ ok: true, source: "static" });
    }
    if (body?.action !== "delete" || !/^[0-9a-f-]{36}$/i.test(String(body?.id || ""))) return json({ error: "invalid_request" }, 400);
    const key = `${META_PREFIX}${body.id}`;
    const item = await store.get(key, { type: "json", consistency: "strong" });
    if (!item) return json({ error: "not_found" }, 404);
    await store.delete(key);
    await store.delete(`${FILE_PREFIX}${body.id}`);
    return json({ ok: true });
  } catch (error) {
    console.error("materials write failed", error?.message || error);
    return json({ error: "materials_write_failed" }, 503);
  }
}

export default request => handleMaterials(request);
