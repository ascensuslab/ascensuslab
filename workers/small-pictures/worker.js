// CF1 (2026-12-30): the Cloudflare Worker behind `https://storage.ascensuslab.com/small/<width>/<the original's path>`.
// It answers a grid tile's small picture: the stored copy (`small/<width>/<key>.webp` in the bucket); when there is none
// yet, the app makes it (GET /api/media/small — sharp needs more than a free Worker's 10 ms); when that fails, the original,
// for five minutes. So the URL always shows the picture. Why, and the numbers: docs/changes/2026-12-30-small-pictures-cf1.md.
// Bindings: BUCKET (R2, the public bucket) · APP_URL · SMALL_PICTURES_SECRET. Deployed by scripts/ops/small-pictures-worker.mjs.
// Its route must be set to "fail open": past the free 100,000 requests a day the URL is then a plain 404 and the page's
// thumbFallback loads the original.

const PATH_RE = /^\/small\/(64|200|400)\/(.+)$/;
const KEEP = "public, max-age=31536000, immutable";
const RETRY_SOON = "public, max-age=300";
const APP_TIMEOUT_MS = 20_000;

const picture = (body, type, cacheControl) =>
  new Response(body, { headers: { "Content-Type": type, "Cache-Control": cacheControl, "X-Content-Type-Options": "nosniff" } });
const none = (status) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

const worker = {
  async fetch(request, env, ctx) {
    if (request.method !== "GET" && request.method !== "HEAD") return none(405);
    const url = new URL(request.url);
    const hit = PATH_RE.exec(url.pathname);
    if (!hit) return none(404);
    const width = hit[1];
    let key;
    try {
      key = decodeURIComponent(hit[2]);
    } catch {
      return none(400);
    }

    // the edge's own copy — one entry per picture and width, whatever query the page's URL carries
    const cache = caches.default;
    const entry = new Request(`${url.origin}${url.pathname}`);
    const cached = await cache.match(entry);
    if (cached) return cached;
    const keep = (response) => {
      ctx.waitUntil(cache.put(entry, response.clone()));
      return response;
    };

    const stored = await env.BUCKET.get(`small/${width}/${key}.webp`);
    if (stored) return keep(picture(stored.body, "image/webp", KEEP));

    try {
      const made = await fetch(`${env.APP_URL}/api/media/small?w=${width}&key=${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${env.SMALL_PICTURES_SECRET}` },
        redirect: "manual",
        signal: AbortSignal.timeout(APP_TIMEOUT_MS),
      });
      if (made.ok) return keep(picture(await made.arrayBuffer(), "image/webp", KEEP));
      if (made.status === 404) return none(404);
    } catch {
      // the app was not reached: the original below
    }
    const original = await env.BUCKET.get(key);
    const type = original?.httpMetadata?.contentType ?? "";
    if (!original || !type.startsWith("image/")) return none(404);
    return keep(picture(original.body, type, RETRY_SOON));
  },
};

export default worker;
