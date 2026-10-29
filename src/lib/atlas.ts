// Atlas Cloud transport — the Wan 3.0 video generator (from 2026-09-24). Async
// model calls, all on the CALLER's own Atlas key: Wan 3.0 Prime
// (alibaba/wan-3.0-prime/reference-to-video, generateVideo) replaces people in
// a clip — see src/lib/wan/. (Carousel v2's Nano Banana slide edits —
// submitNano, fetchAsDataUri — went with the image pipeline on 2026-09-26; tag
// image-pipeline-final.) Carousels came back 2026-10-04 (docs/CAROUSELS.md):
// submitNanoEdit — Nano Banana 2 edit, one 3:4 slide per generateImage call.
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
// Upscale (2026-09-30, docs/UPSCALE.md): BytePlus's video upscaler
// (byteplus/video/upscaler) goes through the same generateVideo + /prediction
// (submitUpscale beside submitWan; one transport, postGenerateVideo) and settles
// through the same path (wanSettle).
// Models (2026-10-06, docs/MODELS.md — Daniel: "full access to every tool that's available … for the
// agent, through the MCP"): the generic run (src/lib/models/run.ts) submits ANY model through the one
// transport, postGenerate (exported; generateAudio joins the endpoints), and polls on the model's own
// result path (getPrediction's `resultPath`: /model/prediction/{id} for most, /model/result/{id} for
// Kling, Veo 3.1 …). A done answer with more than one output carries every output (`urls`, `nsfwEach`).

import { userAgent } from "@/lib/brand";
import { NANO_EDIT_MODEL } from "@/lib/carousel/types";
import type { UpscaleResolution } from "@/lib/pricing";
import type { WanSettings } from "@/lib/wan/types";

const IMAGE_BASE = "https://api.atlascloud.ai/api/v1";

/** Cloudflare in front of Atlas refuses some default client signatures (HTTP 403, error code
 *  1010 — the WAN3.0 handoff §6.2 hit it with Python's urllib), so EVERY Atlas request says it
 *  is a browser-like client. Node's fetch passes today; this keeps it that way. */
export const ATLAS_UA =
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ${userAgent}`;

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
    return { valid: false, reason: "the key could not be checked (no answer) — try again" };
  }
  if (res.status === 401 || res.status === 403) {
    return { valid: false, reason: "the key was refused" };
  }
  return { valid: true };
}

// ── the key's balance (Costs › Keys, 2026-09-26 — Daniel: "just convenient") ──
// Atlas's Billing Public API lives on its own prefix, NOT under /api/v1: GET
// https://api.atlascloud.ai/public/v1/balance (verified 2026-09-26 — every /api/v1 variant 404s).
// The answer is money objects, value as a STRING: { object: "balance", available: { value:
// "29.695968", currency: "usd" }, cash, bonus, subscription_bonus, frozen, credit_grant: {…} }.
// `available` is what the key can still spend; bonus = bonus + subscription_bonus (Atlas's
// promotional money, also USD — there is no separate "credits" unit). A free read: no charge.

const BILLING_BASE = "https://api.atlascloud.ai/public/v1";

export type AtlasBalance =
  | { ok: true; balance: number; cash?: number; bonus?: number; frozen?: number; currency?: string }
  | { ok: false; error: string; status: number }; // status 0 = no answer (network / timeout)

/** A money field → a number: { value: "1.23" } or a bare "1.23" / 1.23; else undefined. */
function money(v: unknown): number | undefined {
  const raw = v && typeof v === "object" ? (v as { value?: unknown }).value : v;
  if (typeof raw !== "number" && typeof raw !== "string") return undefined;
  if (typeof raw === "string" && raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** GET /public/v1/balance on this key. 10 s budget; the key is never logged or echoed. */
export async function getAtlasBalance(key: string): Promise<AtlasBalance> {
  let res: Response;
  try {
    res = await fetch(`${BILLING_BASE}/balance`, {
      headers: { Authorization: `Bearer ${key}`, "User-Agent": ATLAS_UA, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    return { ok: false, error: isTimeout(e) ? "the balance did not answer in 10 s" : "the balance could not be read", status: 0 };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, error: "the key was refused", status: res.status };
  if (!res.ok) return { ok: false, error: `atlas /balance ${res.status}`, status: res.status };
  let data: Record<string, unknown>;
  try {
    const body: unknown = await res.json();
    data = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return { ok: false, error: "Atlas returned a non-JSON balance", status: res.status };
  }
  const balance = money(data.available) ?? money(data.balance);
  if (balance === undefined) return { ok: false, error: "no balance in Atlas's answer", status: res.status };
  const bonus = money(data.bonus);
  const subBonus = money(data.subscription_bonus);
  const avail = data.available && typeof data.available === "object" ? (data.available as { currency?: unknown }) : {};
  const currency = typeof avail.currency === "string" ? avail.currency.toLowerCase() : undefined;
  return {
    ok: true,
    balance,
    cash: money(data.cash),
    bonus: bonus === undefined && subBonus === undefined ? undefined : (bonus ?? 0) + (subBonus ?? 0),
    frozen: money(data.frozen),
    currency,
  };
}

// ── a submit's answer + the poll ───────────────────────────────────────────
export type AtlasSubmit =
  | { ok: true; id: string }
  /** `httpStatus` = Atlas's own answer when it answered (401/403 = the key was refused); absent = no answer */
  | { ok: false; error: string; status: number; httpStatus?: number };

export type AtlasPrediction =
  | { state: "processing" }
  /** `url` / `nsfw` = the first output (every caller before 2026-10-06 reads these). A prediction with MORE
   *  than one output (a Kling pair, n images) also carries all of them, in Atlas's order: `urls` (urls[0] =
   *  url) and `nsfwEach` (one flag per url). One output: neither is set — the answer is the pre-2026-10-06
   *  shape byte for byte (upscale:golden deep-compares it). Readers take `urls ?? [url]`. */
  | { state: "done"; url: string; nsfw: boolean; urls?: string[]; nsfwEach?: boolean[] }
  | { state: "failed"; error: string }
  | { state: "error"; error: string }; // transient — next tick retries

/** Where a prediction is read (docs/MODELS.md; the model's schema names it): /model/prediction/{id} for
 *  most models, /model/result/{id} for some (Kling, Veo 3.1, lipsync …). Same answer shape on both. */
export type AtlasResultPath = "prediction" | "result";

/** The statuses a prediction ends on without an output (read from a non-2xx answer too). */
const ENDED_WITHOUT_OUTPUT = new Set(["failed", "canceled", "cancelled", "expired", "timeout"]);

/** A finished prediction's `outputs` (+ `has_nsfw_contents`) → the done answer, or "completed with no
 *  output". Every item is read — a URL string (Wan, the upscalers) or an `{ url }` object (as the shell
 *  recipe reads it); an item that is neither is skipped, and each flag stays with ITS output's index.
 *  Shared by the poll (getPrediction) and the webhook (/api/webhooks/atlas). Pure. */
export function predictionDone(outputs: unknown, nsfwFlags: unknown): AtlasPrediction {
  const list = Array.isArray(outputs) ? outputs : [];
  const flags = Array.isArray(nsfwFlags) ? nsfwFlags : [];
  const urls: string[] = [];
  const nsfwEach: boolean[] = [];
  list.forEach((item, i) => {
    const url = typeof item === "string" ? item
      : item && typeof item === "object" && typeof (item as { url?: unknown }).url === "string" ? (item as { url: string }).url : "";
    if (!url) return;
    urls.push(url);
    nsfwEach.push(flags[i] === true);
  });
  if (!urls.length) return { state: "failed", error: "completed with no output" };
  return urls.length > 1
    ? { state: "done", url: urls[0], nsfw: nsfwEach[0], urls, nsfwEach }
    : { state: "done", url: urls[0], nsfw: nsfwEach[0] };
}

/** GET /model/<resultPath>/{id} on the key the prediction was submitted on → its state. */
export async function getPrediction(key: string, id: string, resultPath: AtlasResultPath = "prediction"): Promise<AtlasPrediction> {
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/${resultPath === "result" ? "result" : "prediction"}/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}`, "User-Agent": ATLAS_UA },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    return { state: "error", error: e instanceof Error ? e.message : String(e) };
  }
  // Atlas answers a FAILED task with an HTTP error status — 400, then 500 on later reads — and the
  // task itself in the body: data.status "failed", data.error the reason (seen 2026-09-30 on the
  // upscalers, SCRIPTS/video_upscale.sh reads the body for that reason). So the body is read
  // whatever the status: a non-2xx carrying a task that ENDED is that ending; any other non-2xx
  // (a 401, a 404, a 5xx without a task) stays transient — the next tick asks again.
  // The task is the body's `data` (Atlas's wrapper, { code, message, data }); a flat body — the task at the
  // top level, as some /result answers may come — is read too (2026-10-06: a body with a `status` and no
  // `data` object IS the task).
  let data: {
    status?: string;
    outputs?: unknown[];
    has_nsfw_contents?: boolean[];
    error?: unknown;
    error_message?: string;
  };
  const where = resultPath === "result" ? "/result" : "/prediction";
  try {
    const body = (await res.json()) as { data?: unknown; status?: unknown } | null;
    data = body?.data && typeof body.data === "object" ? (body.data as typeof data)
      : body && typeof body === "object" && typeof body.status === "string" ? (body as typeof data) : {};
  } catch {
    return { state: "error", error: res.ok ? "atlas returned non-JSON prediction" : `atlas ${where} ${res.status}` };
  }
  if (!res.ok && !ENDED_WITHOUT_OUTPUT.has(data.status ?? "")) return { state: "error", error: `atlas ${where} ${res.status}` };
  switch (data.status) {
    case "completed":
    case "succeeded":
      // every output (predictionDone): a URL string (Wan, the upscalers) or an { url } object
      return predictionDone(data.outputs, data.has_nsfw_contents);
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

// ── Wan 3.0 Prime: upload + submit (WAN3.0 atlas.py, handoff §6.1) ──────────
// Settling (poll / webhook → R2 mirror) is src/lib/wanSettle.ts; getPrediction
// above serves both models.

const WAN_MODEL = "alibaba/wan-3.0-prime/reference-to-video";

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
  let last = "the upload failed";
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
      last = `could not upload ${filename}: ${e instanceof Error ? e.message : String(e)}`;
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
 *  (postGenerateVideo: only a 429 is retried.) */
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
  return postGenerateVideo(key, body, args.timeoutMs);
}

/** THE generateVideo transport (Wan and the upscaler): the JSON body as given → the prediction id.
 *  Only a 429 is retried: a 5xx or a timeout may already have started a PAID prediction on the
 *  user's key, and a second submit would bill twice. */
async function postGenerateVideo(key: string, body: string, timeoutMs = 60_000): Promise<AtlasSubmit> {
  return postGenerate(key, "generateVideo", body, timeoutMs);
}

/** The provider's three submit endpoints (the model's schema names its one — docs/MODELS.md). */
export type AtlasEndpoint = "generateVideo" | "generateImage" | "generateAudio";

/** The one submit transport — generateVideo (Wan, the upscaler), generateImage (carousel slides,
 *  submitNanoEdit) and, for the generic model run (src/lib/models/run.ts), any of the three: the same
 *  answer shape, the same 429-only retry. `body` is the JSON as it goes on the wire. */
export async function postGenerate(
  key: string,
  endpoint: AtlasEndpoint,
  body: string,
  timeoutMs = 60_000,
): Promise<AtlasSubmit> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${IMAGE_BASE}/model/${endpoint}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "User-Agent": ATLAS_UA,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      return { ok: false, error: `atlas submit failed: ${e instanceof Error ? e.message : String(e)}`, status: 502 };
    }
    const text = await res.text();
    if (res.status === 429 && attempt < 2) {
      await pause(3000 * (attempt + 1));
      continue;
    }
    if (!res.ok) return { ok: false, error: `atlas ${res.status}: ${text.slice(0, 300)}`, status: 502, httpStatus: res.status };
    try {
      const data = JSON.parse(text) as { id?: unknown; data?: { id?: unknown } } | null;
      const id = data?.data?.id ?? data?.id;
      if ((typeof id === "string" && id) || typeof id === "number") return { ok: true, id: String(id) };
      return { ok: false, error: `atlas returned no prediction id: ${text.slice(0, 200)}`, status: 502, httpStatus: res.status };
    } catch {
      return { ok: false, error: `atlas returned non-JSON: ${text.slice(0, 200)}`, status: 502, httpStatus: res.status };
    }
  }
}

// ── BytePlus video upscaler (2026-09-30, docs/UPSCALE.md) ────────────────────
// Daniel: "Our winner was BytePlus 720p/60fps. Just add BytePlus with 720p and 1080p, 60 fps."
// The body is the shell recipe's (SCRIPTS/video_upscale.sh, the byteplus branch of upscale_one)
// with v1's fixed choices — only the resolution varies; `npm run upscale:golden` holds it to the
// recipe's own jq output, key order included. `video_url` is our own storage URL as it is (Atlas's
// model page: "Must be a publicly accessible HTTP(S) URL … BytePlus fetches the video before
// processing"; the recipe passes URLs through the same way). Output: data.outputs[0], an mp4 URL.

export const UPSCALE_MODEL = "byteplus/video/upscaler";
/** v1's fixed settings (not in the UI): standard engine (professional is ~10× the price), high
 *  bitrate, the "common" scene, 60 fps frame interpolation */
export const UPSCALE_FIXED = { engine: "byteplus", toolVersion: "standard", bitrate: "high", scene: "common", fps: 60 } as const;

/** generateVideo's body for one upscale — the recipe's jq object: model, video_url, tool_version,
 *  resolution, bitrate_level, then scene (the standard engine only), then fps — plus webhook_url
 *  (prod) last, as submitWan adds it. */
export function upscaleRequestBody(videoUrl: string, resolution: UpscaleResolution, webhookUrl?: string): Record<string, unknown> {
  return {
    model: UPSCALE_MODEL,
    video_url: videoUrl,
    tool_version: UPSCALE_FIXED.toolVersion,
    resolution,
    bitrate_level: UPSCALE_FIXED.bitrate,
    scene: UPSCALE_FIXED.scene,
    fps: UPSCALE_FIXED.fps,
    ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
  };
}

/** Submit one upscale on the user's key → the prediction id (postGenerateVideo: a 429 retried, nothing else). */
export async function submitUpscale(key: string, args: {
  /** our own storage URL (the caller checked it) */
  videoUrl: string;
  resolution: UpscaleResolution;
  /** public https callback — when set, Atlas POSTs the terminal event there */
  webhookUrl?: string;
  timeoutMs?: number;
}): Promise<AtlasSubmit> {
  return postGenerateVideo(key, JSON.stringify(upscaleRequestBody(args.videoUrl, args.resolution, args.webhookUrl)), args.timeoutMs);
}

// ── Nano Banana 2 edit — carousel slides (2026-10-04, docs/CAROUSELS.md) ─────
// One 3:4 photo per call, 1K, on the user's own key: image 1 = the source photo, image 2 = the
// character's face reference (left out when the face is hidden). The body is the doc's Settings row
// (make_carousels.py → ab_run.generate), key order included — `npm run carousel:golden` holds it —
// plus webhook_url (prod) last, as submitWan adds it. Output: data.outputs[0], an image URL.
// The settle (wanSettle) is the Wan one: the same "atlas:" prefix, the same /prediction.

export { NANO_EDIT_MODEL };

/** generateImage's body for one slide (the doc's Settings row) + webhook_url when given, last. */
export function nanoEditRequestBody(prompt: string, images: string[], webhookUrl?: string): Record<string, unknown> {
  return {
    model: NANO_EDIT_MODEL,
    prompt,
    images,
    resolution: "1k",
    aspect_ratio: "3:4",
    seed: -1,
    top_p: 0.95,
    temperature: 1,
    thinking_level: "default",
    enable_sync_mode: false,
    enable_web_search: false,
    enable_base64_output: false,
    ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
  };
}

/** Submit one slide on the user's key → the prediction id. POST /model/generateImage; only a 429
 *  is retried (twice, 3 s / 6 s) — a 5xx or a timeout may already have started a PAID job (the
 *  doc: "Never retry the submit"). 401/403 come back with httpStatus (the key was refused). */
export async function submitNanoEdit(key: string, args: {
  prompt: string;
  /** Atlas-readable URLs (uploadMedia's): [photo] or [photo, face] */
  images: string[];
  /** public https callback — when set, Atlas POSTs the terminal event there */
  webhookUrl?: string;
  timeoutMs?: number;
}): Promise<AtlasSubmit> {
  const body = JSON.stringify(nanoEditRequestBody(args.prompt, args.images, args.webhookUrl));
  return postGenerate(key, "generateImage", body, args.timeoutMs);
}

// ── the QUOTE (QP1, 2026-10-21 — Daniel: "is there a way to get active prices or do we have to calculate these things?")
// POST /api/v1/model/calculate on the CALLER's key, the SAME body as a submit (`model` + the inputs): creates no task,
// charges nothing, answers { code: 200, msg: "succeed", data: { price: "1.26", origin_price: "1.4", discount: "90",
// estimated?: true, estimate_partial?: true, estimated_tokens?: 152100 } } — `price` is AFTER the account's own discount
// (`discount` = the % of the list price the account pays: 90 = 10 % off; 100 = none); every number a string. Documented
// on the provider's billing page, "Estimating cost before you generate". src/lib/models/quote.ts is the one caller (its
// 60 s cache, the words); a quote never blocks a run: any trouble → null and one logged line.

export type AtlasQuote = {
  /** what the run costs on THIS key (after the account's discount), USD */
  usd: number;
  /** the list price before the account's discount (origin_price) */
  listUsd: number | null;
  /** the fraction of the list price the account pays: 0.9 = 10 % off; null when the answer had none */
  discount: number | null;
  /** the provider estimates it (token-billed models: the real charge comes from the run) */
  estimated: boolean;
  /** part of the price is still unknown (estimate_partial — e.g. a reference video's own tokens are not in it yet) */
  partial: boolean;
  /** the tokens the estimate is made on, when the answer says */
  tokens: number | null;
};

const QUOTE_TIMEOUT_MS = 8_000;
const numOf = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** The quote answer → an AtlasQuote, strictly: code 200 (when given) + a `data` object whose `price` is a finite
 *  number ≥ 0 (string or number); `discount` "90" → 0.9 (a value already ≤ 1 is taken as the fraction); anything else
 *  → null. Pure (the golden pins it on the measured answers). */
export function readQuote(json: unknown): AtlasQuote | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const top = json as { code?: unknown; data?: unknown };
  if (top.code !== undefined && Number(top.code) !== 200) return null;
  const d = top.data;
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const data = d as Record<string, unknown>;
  const usd = numOf(data.price);
  if (usd === null || usd < 0) return null;
  const listUsd = numOf(data.origin_price);
  const pct = numOf(data.discount);
  const discount = pct === null || pct <= 0 ? null : pct > 1 ? Math.round(pct * 100) / 10_000 : pct;
  const tokens = numOf(data.estimated_tokens);
  return {
    usd,
    listUsd: listUsd !== null && listUsd >= 0 ? listUsd : null,
    discount,
    estimated: data.estimated === true || data.estimated === "true",
    partial: data.estimate_partial === true || data.estimate_partial === "true",
    tokens: tokens !== null && tokens >= 0 ? tokens : null,
  };
}

/** Ask the provider what `body` would cost on this key (free). 8 s budget (less when `timeoutMs` says so); never
 *  throws: a non-200, an unreadable answer, a timeout → null + one logged line (never the key, never the body). */
export async function quotePrice(key: string, body: Record<string, unknown>, opts: { timeoutMs?: number } = {}): Promise<AtlasQuote | null> {
  const model = typeof body.model === "string" ? body.model : "?";
  const timeoutMs = Math.max(500, Math.min(QUOTE_TIMEOUT_MS, opts.timeoutMs ?? QUOTE_TIMEOUT_MS));
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/calculate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "User-Agent": ATLAS_UA, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    console.warn(`[quote] ${model}: no answer (${isTimeout(e) ? `timeout ${timeoutMs} ms` : e instanceof Error ? e.message : String(e)})`);
    return null;
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  const q = res.ok ? readQuote(json) : null;
  if (!q) {
    const msg = json && typeof json === "object" && typeof (json as { msg?: unknown }).msg === "string" ? (json as { msg: string }).msg.slice(0, 120) : "";
    console.warn(`[quote] ${model}: HTTP ${res.status}${msg ? ` (${msg})` : ""} — not a quote`);
  }
  return q;
}
