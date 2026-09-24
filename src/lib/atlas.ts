// Atlas Cloud transport (Carousel v2, and from 2026-09-24 the Wan 3.0 video
// generator). Async model calls, all on the CALLER's own Atlas key:
//   · Nano Banana (google/nano-banana-2/edit-developer, generateImage) renders
//     one carousel slide per prompt — ALWAYS from the original source image;
//   · Wan 3.0 Prime (alibaba/wan-3.0-prime/reference-to-video, generateVideo)
//     replaces people in a clip — see src/lib/wan/.
// The carousel PLANNER used to be Atlas chat (GPT-5.6 Luna) — it moved to
// OpenRouter / Gemini (src/lib/carouselPlan.ts); no chat calls remain here.
// Settling: Atlas HAS webhooks (docs/en/webhooks) — submits carry webhook_url
// when ATLAS_WEBHOOK_BASE_URL is set (prod), and /api/webhooks/atlas settles
// the row the moment it finishes. Polling /prediction/{id} remains the
// local-dev path (Atlas requires a public https callback) and the documented
// fallback. Signed output URLs are never logged; settling mirrors them to R2
// immediately.
//
// BYOK (Phase Z3): every call takes the CALLER's Atlas key explicitly — there
// is no ambient env key. Routes resolve it per user via atlasKeyStore; keys
// are never logged.

import type { WanSettings } from "@/lib/wan/types";

const IMAGE_BASE = "https://api.atlascloud.ai/api/v1";
const NANO_MODEL = "google/nano-banana-2/edit-developer";

/** Cloudflare in front of Atlas refuses some default client signatures (HTTP 403, error code
 *  1010 — the WAN3.0 handoff §6.2 hit it with Python's urllib), so EVERY Atlas request says it
 *  is a browser-like client. Node's fetch passes today; this keeps it that way. */
export const ATLAS_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Realstagram/1.0";

/** Save-time key check: hit an authenticated endpoint with a throwaway id.
 *  ONLY 401/403 mean "bad key" — 404/400/200 all prove the key authenticated.
 *  Network trouble is its own answer (don't store a key we couldn't test). */
export async function validateAtlasKey(key: string): Promise<{ valid: boolean; reason?: string }> {
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/prediction/key-check`, {
      headers: { Authorization: `Bearer ${key}`, "User-Agent": ATLAS_UA },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { valid: false, reason: "could not reach Atlas Cloud to verify the key — try again" };
  }
  if (res.status === 401 || res.status === 403) {
    return { valid: false, reason: "Atlas rejected this key" };
  }
  return { valid: true };
}

// ── Nano Banana: submit + poll ─────────────────────────────────────────────
export type AtlasSubmit =
  | { ok: true; id: string }
  | { ok: false; error: string; status: number };

export async function submitNano(key: string, args: {
  prompt: string;
  imageDataUri: string;
  aspectRatio: string; // "4:5" | "3:4" | "9:16"
  /** public https callback — when set, Atlas POSTs the terminal event there */
  webhookUrl?: string;
}): Promise<AtlasSubmit> {
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/generateImage`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "User-Agent": ATLAS_UA },
      body: JSON.stringify({
        model: NANO_MODEL,
        prompt: args.prompt,
        images: [args.imageDataUri],
        aspect_ratio: args.aspectRatio,
        resolution: "2k",
        enable_sync_mode: false,
        enable_base64_output: false,
        ...(args.webhookUrl ? { webhook_url: args.webhookUrl } : {}),
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (e) {
    return { ok: false, error: `atlas submit failed: ${e instanceof Error ? e.message : String(e)}`, status: 502 };
  }
  const body = await res.text();
  if (!res.ok) return { ok: false, error: `atlas ${res.status}: ${body.slice(0, 300)}`, status: 502 };
  try {
    const id = JSON.parse(body)?.data?.id;
    if (typeof id === "string" && id) return { ok: true, id };
    return { ok: false, error: `atlas returned no prediction id: ${body.slice(0, 200)}`, status: 502 };
  } catch {
    return { ok: false, error: `atlas returned non-JSON: ${body.slice(0, 200)}`, status: 502 };
  }
}

export type AtlasPrediction =
  | { state: "processing" }
  | { state: "done"; url: string; nsfw: boolean }
  | { state: "failed"; error: string }
  | { state: "error"; error: string }; // transient — next tick retries

export async function getPrediction(key: string, id: string): Promise<AtlasPrediction> {
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/prediction/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}`, "User-Agent": ATLAS_UA },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    return { state: "error", error: e instanceof Error ? e.message : String(e) };
  }
  if (!res.ok) return { state: "error", error: `atlas /prediction ${res.status}` };
  let data: {
    status?: string;
    outputs?: string[];
    has_nsfw_contents?: boolean[];
    error?: unknown;
    error_message?: string;
  };
  try {
    data = (await res.json())?.data ?? {};
  } catch {
    return { state: "error", error: "atlas returned non-JSON prediction" };
  }
  switch (data.status) {
    case "completed":
    case "succeeded": {
      const url = data.outputs?.[0];
      if (!url) return { state: "failed", error: "completed with no output" };
      return { state: "done", url, nsfw: data.has_nsfw_contents?.[0] === true };
    }
    case "failed":
      return { state: "failed", error: atlasFailureReason(data) };
    case "canceled":
    case "cancelled":
    case "expired":
    case "timeout":
      // ended at Atlas with no output: fail it now, not at the settle timeout (45 min for Wan)
      return { state: "failed", error: atlasFailureReason(data, `${data.status} at Atlas`) };
    default:
      return { state: "processing" }; // created / processing / unknown
  }
}

/** Atlas puts the human reason in error_message; `error` can be a whole task
 *  object. Surface the sentence, never a JSON blob — it lands on the tile.
 *  `fallback` when Atlas gave no reason at all. */
export function atlasFailureReason(
  data: { error?: unknown; error_message?: string },
  fallback = "generation failed",
): string {
  if (data.error_message) return String(data.error_message).slice(0, 300);
  const err = data.error;
  if (err && typeof err === "object") {
    const inner = (err as { error_message?: string; message?: string }).error_message ??
      (err as { message?: string }).message;
    if (inner) return String(inner).slice(0, 300);
    return JSON.stringify(err).slice(0, 200);
  }
  if (err) return String(err).slice(0, 300);
  return fallback;
}

/** Server-side: fetch our R2 source and inline it as a data URI (the spec's
 *  input form for both Luna and Nano). ~2 MB images → ~2.7 MB base64. */
export async function fetchAsDataUri(url: string): Promise<{ ok: true; dataUri: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { ok: false, error: `source fetch ${res.status}` };
    const mime = res.headers.get("content-type")?.split(";")[0] || "image/png";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 15_000_000) return { ok: false, error: "source image too large (15 MB cap)" };
    return { ok: true, dataUri: `data:${mime};base64,${buf.toString("base64")}` };
  } catch (e) {
    return { ok: false, error: `source fetch failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

// ── Wan 3.0 Prime: upload + submit (WAN3.0 atlas.py, handoff §6.1) ──────────
// Settling (poll / webhook → R2 mirror) is src/lib/wanSettle.ts; getPrediction
// above serves both models.

export const WAN_MODEL = "alibaba/wan-3.0-prime/reference-to-video";

/** One reference for generateVideo: pictures in @Image1…N order, then the clip. */
export type WanRefer = { url: string; type: "image" | "video" };
export type AtlasUpload = { ok: true; url: string } | { ok: false; error: string };

// atlas.py retries these (and network errors) with a growing pause
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTimeout = (e: unknown) =>
  e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

/** POST /model/uploadMedia (multipart, field `file`) → a URL Atlas can read. Up to 3 tries on
 *  429 / 5xx / network trouble, like atlas.py (an extra upload is harmless); a timeout is final
 *  (the caller's time budget is spent). The URL comes back as url | data.url | data.download_url. */
export async function uploadMedia(
  key: string,
  bytes: Buffer,
  filename: string,
  contentType: string,
  opts: { timeoutMs?: number } = {},
): Promise<AtlasUpload> {
  let last = "the upload to Atlas failed";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await pause(3000 * attempt);
    const form = new FormData();
    // a Buffer from fetch/readFile sits on a plain ArrayBuffer (never a SharedArrayBuffer), which
    // is what BlobPart's type wants — the cast saves copying a clip of up to 200 MB once more
    form.append("file", new Blob([bytes as Uint8Array<ArrayBuffer>], { type: contentType || "application/octet-stream" }), filename);
    let res: Response;
    try {
      res = await fetch(`${IMAGE_BASE}/model/uploadMedia`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "User-Agent": ATLAS_UA, Accept: "application/json" },
        body: form,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 180_000),
      });
    } catch (e) {
      last = `could not reach Atlas to upload ${filename}: ${e instanceof Error ? e.message : String(e)}`;
      if (isTimeout(e)) break;
      continue;
    }
    const text = await res.text();
    if (!res.ok) {
      last = `atlas uploadMedia ${res.status}: ${text.slice(0, 300)}`;
      if (RETRY_STATUS.has(res.status)) continue;
      return { ok: false, error: last };
    }
    let data: { url?: unknown; data?: { url?: unknown; download_url?: unknown } } | null = null;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, error: `atlas uploadMedia returned non-JSON: ${text.slice(0, 200)}` };
    }
    const inner = data?.data && typeof data.data === "object" ? data.data : {};
    const url = [data?.url, inner.url, inner.download_url].find((u) => typeof u === "string" && u);
    if (typeof url === "string") return { ok: true, url };
    return { ok: false, error: `Atlas took ${filename} but returned no URL: ${text.slice(0, 300)}` };
  }
  return { ok: false, error: last };
}

/** POST /model/generateVideo → the prediction id. The body is atlas.py's request: model, prompt,
 *  refers (pictures in @Image order, then the clip), then the settings as they are (resolution,
 *  duration, ratio, audio, enable_thinking, seed only when set), plus webhook_url when given.
 *  Only a 429 is retried: a 5xx or a timeout may already have started a PAID prediction on the
 *  user's key, and a second submit would bill twice. */
export async function submitWan(key: string, args: {
  prompt: string;
  refers: WanRefer[];
  settings: WanSettings;
  /** public https callback — when set, Atlas POSTs the terminal event there */
  webhookUrl?: string;
  timeoutMs?: number;
}): Promise<AtlasSubmit> {
  const body = JSON.stringify({
    model: WAN_MODEL,
    prompt: args.prompt,
    refers: args.refers,
    ...args.settings,
    ...(args.webhookUrl ? { webhook_url: args.webhookUrl } : {}),
  });
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${IMAGE_BASE}/model/generateVideo`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "User-Agent": ATLAS_UA,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(args.timeoutMs ?? 60_000),
      });
    } catch (e) {
      return { ok: false, error: `atlas submit failed: ${e instanceof Error ? e.message : String(e)}`, status: 502 };
    }
    const text = await res.text();
    if (res.status === 429 && attempt < 2) {
      await pause(3000 * (attempt + 1));
      continue;
    }
    if (!res.ok) return { ok: false, error: `atlas ${res.status}: ${text.slice(0, 300)}`, status: 502 };
    try {
      const data = JSON.parse(text) as { id?: unknown; data?: { id?: unknown } } | null;
      const id = data?.data?.id ?? data?.id;
      if ((typeof id === "string" && id) || typeof id === "number") return { ok: true, id: String(id) };
      return { ok: false, error: `atlas returned no prediction id: ${text.slice(0, 200)}`, status: 502 };
    } catch {
      return { ok: false, error: `atlas returned non-JSON: ${text.slice(0, 200)}`, status: 502 };
    }
  }
}
