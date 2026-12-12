// Workflows node `llm` — RAW (docs/WORKFLOWS_RAW.md "The contract", 2026-10-07, slice S2 — Daniel: "the point of this is
// to be able to see the exact prompt that goes into every LLM"; "everything needs to be raw … we have to see every call
// exactly how it is — exactly which text gets into Gemini. JSON or not is just a matter of the prompt"; "one call is one
// node"; "the point of the workflow is to see exactly what's happening"). ONE chat call on the acting user's OWN
// OpenRouter key (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md: no app key; none saved → 428, NO_LLM_KEY's words, nothing
// sent; a missing ATLAS_KEY_SECRET → 503 with the store's words), instant. The step's fields ARE the request as the model
// receives it (the key is the Authorization header only — `request` below never carries it):
//   model            an id of the LLM catalog (src/lib/workflows/llmCatalog.ts; default DEFAULT_LLM) — ADAPTIVE, below
//   system           the system message ({{key}} blanks from the step's fields / vars — template.ts's renderer); empty =
//                    no system message
//   user             the user message's text ({{key}} blanks), then its files in this order: `images` (≤ 10 of the
//                    user's own pictures — a list built from references: an empty entry left out, a nested list spread),
//                    `video` (one clip ≤ 14 s — `maxSeconds` below), `audio` (one sound ≤ 10 min); no file = the content
//                    is the plain string
//   parts            OR the user message as an ORDERED list — { "text": "…" } | { "file": "<own-storage URL>", "kind"?:
//                    "image" | "video" | "audio", "image"?: { "edge": n } | { "megapixels": x, "format": "png" } } — for a
//                    message that interleaves text and files (a script builds it; its texts are sent as written, no blanks
//                    filled). Exclusive with user / images / video / audio. A file's kind: `kind`, else its extension
//                    (.mp4 .mov .webm .m4v a clip · .mp3 .wav .m4a .aac .ogg .flac .aif(f) .opus a sound · else a picture)
//   each file's prep = the app's own transports, chosen by the entry: a picture → prepImageForLlm (≤ 1024 px, JPEG 85);
//                    image.edge → prepImageForLlm(url, { edge }) (the carousel reader's 1536); image.megapixels + format
//                    "png" → preparePicture (the swap writer's PNG, lanczos3 — the bytes fetched as the writer's); a clip →
//                    downloaded, measured by ffmpeg (over 14 s refused), prepClipFileForLlm; a sound → prepAudioForLlm
//                    (slice AD: wav / mp3 as they are, else a small mp3). Every file is the user's own (ownStoragePathError,
//                    before any fetch); ≤ 10 pictures, ≤ 1 clip, ≤ 1 sound; the model must take each kind.
//   maxSeconds       (SD1, 2026-10-15) the longest clip this step sends, in seconds: absent = 14 (the Wan cap, its
//                    words); Video · Seedance 2.5 says 30 (the writer watches the whole reel), Seedance creative 120
//                    (LS1). 1–120 — a clip of one message is inlined (re-encoded to 720p over 8 MB, at most 48 MB), and
//                    the model's own ceiling on a video part is the transport's
//   temperature      0–2 (the field's default 0.7 = the transport's: absent, the request carries 0.7) · max_tokens · seed
//   reasoning        true → the request's `reasoning: { "enabled": true }`
//   response_format  EXACTLY the request field: { "type": "json_schema", "json_schema": { "name": "<name>", "strict": true,
//                    "schema": { … } } } (`strict` absent = true; anything else refused in words; a model without
//                    structured outputs refuses it) — with it the answer is parsed into `json` (a non-JSON answer is a
//                    transient failure, retried once); without it `json` = the answer parsed when it is JSON, else null
//   usdOnRow         (Fable, 2026-10-07): on, the call's cost is ONLY `outputs.usd` (the step's own usd 0) — the paid step
//                    that reads it as its `analysisUsd` stamps it on its row, counted once by the daily cap; off (the
//                    default), the step carries it and `outputs.usd` says 0 (wired into a paid row it can never count
//                    twice). `response.usage.cost` is the answer's own figure, as it came — never a cost to wire on.
// Every model of the catalog runs (Daniel, 2026-10-25: the curated-only rule removed). usdOnRow decides only where the cost
// is SHOWN (the step's usd or its outputs.usd). H2's worst-case claim on the app's daily cap is retired (PK1, 2026-10-30:
// the call runs on the user's own key).
// GONE (2026-10-07): the app's three named calls behind one field (the Wan analysis, the swap prompt writer, the carousel
// reader — analyzeOwnClip / writeSwapPrompt / readPhoto stay in code for the old bars and are not called from here) with
// their fields; `output`; `schema` (→ response_format); `prompt` (→ user). A step that still writes `prompt` / `schema` /
// `output` is told what replaced it (the shape's `refused`, and again at the start); any other stray key gets the shape's
// own words.
// Outputs: text (the answer as it came — always the raw text), json, usd, model (the one that served), tokens { in, out },
// and the literal call: `request` = the body as sent (chatBody — the transport's own builder) with each media data URL
// replaced by { type, file: <the own-storage URL>, bytes: <the data's decoded size>, mime, width?, height?, seconds?,
// format? (a sound's) }; `response` = { content, finish_reason, model, usage: { prompt_tokens, completion_tokens, cost } }
// — "what went in" / "what came out" on the board and in the run view.
// One retry on a transient failure (429 / 5xx / network / empty / no JSON when asked for), never on a refusal (a
// refusal is `{ ok: false, refused: true }` — the runner never retries it). The call's deadline is the caller's less a
// margin, and a call is never started with less than LLM_MIN_CALL_MS on it: `{ deferred: true }` (E1 — the step goes
// back to pending, the next pass starts it; the media prepared for it is prepared again then). Every word is the LLM provider's-name-free
// (llmWords scrubs what the transport says).
// ADAPTIVE (slice AD — Daniel: "it can't even accept images if the model can't take images"): `shape(with)` =
// llmShapeFor — the node's exact ports for its model: images only when it reads pictures, video when it watches video,
// audio when it hears audio, response_format when it takes a JSON schema; `parts` always; one value port per {{key}} of a
// literal system / user text. The static `inputs` below stay the kind's base (open, "*"); the run-time refusals stay a
// second net. `minStartLeftMs`: 45 s with a clip among the files, 15 s otherwise.

import { spawn } from "node:child_process";
import { open, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import {
  chatBody, chatText,
  type ChatArgs, type ChatErr, type ChatMessage, type ChatOk, type ContentPart, type JsonSchemaFormat,
} from "@/lib/openrouter";
import { ProviderKeyConfigError, getActiveProviderKey } from "@/lib/providerKeyStore";
import { ownerSetOf } from "@/lib/storageOwners";
import { SWAP_REF_MEGAPIXELS, preparePicture } from "@/lib/swapPrompt";
import { ownStoragePathError } from "@/lib/upscaleStart";
import {
  MAX_CLIP_BYTES, MAX_PICTURE_BYTES, WanMediaError, downloadOwnMedia, dropTempDir, fetchOwnMedia, makeTempDir,
  prepClipFileForLlm, prepImageForLlm, probeClip,
} from "@/lib/wan/media";
import { clipIsTooLong, clipTooLong } from "@/lib/wan/request";
import {
  DEFAULT_LLM, estimateLlmUsd, getLlmModel, listLlmModels,
  type LlmModel,
} from "@/lib/workflows/llmCatalog";
import { renderTemplate } from "@/lib/workflows/nodes/template";
import { NEON_VIDEO_ALLOWED, NEON_VIDEO_OFF, REEL_NEON } from "@/lib/reels/definition";
import { ANY_FIELD } from "@/lib/workflows/validate";
import { isLiteralWrapper, type NodeCtx, type NodeDef, type NodeEstimate, type NodeInput, type NodeOutput, type NodeShape, type NodeStartResult } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });

export const LLM_MAX_IMAGES = 10;
/** a `parts` list's length cap (the Wan who's-who message, the longest the app sends, is ≈ 30) */
export const LLM_MAX_PARTS = 64;
const CALL_MAX_MS = 110_000;
/** the call's deadline is the caller's less this (the answer still has to be written back) … */
export const LLM_DEADLINE_MARGIN_MS = 5_000;
/** … and a call is never started with less than this left on it: answered `deferred` (E1 — the runner puts the step
 *  back to pending and the next pass starts it; until E1 a transient failure, which failed every step without `retry`) */
export const LLM_MIN_CALL_MS = 10_000;
/** the transport's temperature when the field is absent (chatBody's `?? 0.7`) — the field's default says the same */
export const LLM_DEFAULT_TEMPERATURE = 0.7;
const VIDEO_EST_SECONDS = 14; // an unmeasured clip is estimated at the longest taken (the step's maxSeconds when it says one)
/** SD1 (2026-10-15): a step's `maxSeconds` — the longest clip it sends; absent = the Wan cap (14 s, clipIsTooLong's words) */
export const LLM_DEFAULT_MAX_SECONDS = 14;
/** the most a step may ask for: Seedance creative's Neon watches up to 120 s (LS1, 2026-12-12: a long reel condensed) */
export const LLM_MAX_SECONDS_CAP = 120;
/** the clip over the step's cap, in words: the Wan cap in today's words, any other cap alike (measure.ts's shape) */
export const llmClipTooLong = (seconds: number, max: number): string =>
  max === LLM_DEFAULT_MAX_SECONDS ? clipTooLong(seconds) : `The clip is ${seconds.toFixed(1)} s. This step takes at most ${max} s — trim it first.`;
/** the cap a step's fields say (absent or not a number in range = 14) */
export function llmMaxSeconds(w: Record<string, unknown>): number {
  const v = w.maxSeconds;
  return typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= LLM_MAX_SECONDS_CAP ? v : LLM_DEFAULT_MAX_SECONDS;
}

// ── the files' kinds ──────────────────────────────────────────────────────────────────────────────────────────
export type LlmFileKind = "image" | "video" | "audio";
const VIDEO_EXT = new Set(["mp4", "mov", "webm", "m4v"]);
const AUDIO_EXT = new Set(["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "aif", "aiff"]);
/** a file's kind by its URL's extension: a clip, a sound, else a picture */
export function fileKindOf(url: string): LlmFileKind {
  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
    /* not a URL: its own text */
  }
  const ext = /\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? "";
  return VIDEO_EXT.has(ext) ? "video" : AUDIO_EXT.has(ext) ? "audio" : "image";
}

/** How much time this step's start wants (types.ts NodeDef.minStartLeftMs): 45 s with a clip among the files
 *  (`video`, or a clip in `parts` — the download, ffmpeg and a long answer), 15 s otherwise. */
export function llmMinStartLeftMs(w: Record<string, unknown>): number {
  if (typeof w.video === "string" && w.video.trim()) return 45_000;
  if (Array.isArray(w.parts)) {
    for (const p of w.parts) {
      if (!isObj(p) || typeof p.file !== "string") continue;
      if (p.kind === "video" || (p.kind === undefined && fileKindOf(p.file) === "video")) return 45_000;
    }
  }
  return 15_000;
}
/** E1 (2026-10-12): `deferred` — nothing was sent, the runner does not fail the step (types.ts NodeStartResult);
 *  `transient` stays for a caller that only knows that flag */
const tooLate = (leftMs: number): NodeStartResult => ({
  ok: false,
  status: 503,
  error: `Only ${Math.max(0, Math.floor(leftMs / 1000))} s were left for the model, too little to answer — nothing was sent; the step starts again shortly.`,
  transient: true,
  deferred: true,
});

// ── audio (slice AD, 2026-10-08) ──────────────────────────────────────────────────────────────────────────────
/** the longest sound a step sends (10 min) */
export const LLM_MAX_AUDIO_SECONDS = 600;
const MAX_AUDIO_BYTES = 200 * 1024 * 1024; // = MAX_CLIP_BYTES: a 10-min WAV fits
/** wav / mp3 up to this go as they are; anything bigger (or another format) is re-encoded to a small mp3 */
const AUDIO_INLINE_MAX = 20 * 1024 * 1024;
/** the estimate: an unmeasured sound at 2 minutes, ≈ 32 tokens a second (Gemini's rate), as prompt text */
const AUDIO_EST_SECONDS = 120;
const AUDIO_TOKENS_PER_SECOND = 32;
export const audioTooLong = (s: number) =>
  `The audio is ${Math.round(s * 10) / 10} s long; a step takes at most ${LLM_MAX_AUDIO_SECONDS / 60} minutes (${LLM_MAX_AUDIO_SECONDS} s).`;
const AUDIO_KINDS = "The audio must be a sound file (WAV, MP3, M4A, AAC, OGG, FLAC, AIFF) or a clip with sound (MP4, MOV, WebM).";
/** a model hears audio (its input modalities, as the catalog read them live) */
export const hearsAudio = (m: Pick<LlmModel, "modalities">): boolean => m.modalities.input.includes("audio");

// ISO-BMFF box types at bytes 4–8 (media.ts's rule: MP4 / MOV / M4A)
const ISO_BOXES = new Set(["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"]);
type AudioKind = { demuxer: string; format: "wav" | "mp3" | null };
/** the file's kind from its magic bytes — the demuxer is FORCED (media.ts's rule: ffmpeg never picks one from the
 *  content, so a playlist dressed up as a sound cannot make it fetch anything); `format` = sendable as it is */
async function audioKind(path: string): Promise<AudioKind> {
  const fh = await open(path, "r");
  try {
    const h = Buffer.alloc(12);
    const { bytesRead: n } = await fh.read(h, 0, 12, 0);
    const at = (a: number, b: number) => (n >= b ? h.toString("latin1", a, b) : "");
    if (at(0, 4) === "RIFF" && at(8, 12) === "WAVE") return { demuxer: "wav", format: "wav" };
    if (at(0, 3) === "ID3" || (n >= 2 && h[0] === 0xff && (h[1] & 0xe0) === 0xe0 && (h[1] & 0x06) !== 0)) return { demuxer: "mp3", format: "mp3" };
    if (n >= 2 && h[0] === 0xff && (h[1] & 0xf6) === 0xf0) return { demuxer: "aac", format: null }; // ADTS
    if (at(0, 4) === "fLaC") return { demuxer: "flac", format: null };
    if (at(0, 4) === "OggS") return { demuxer: "ogg", format: null };
    if (at(0, 4) === "FORM" && /^AIF[FC]$/.test(at(8, 12))) return { demuxer: "aiff", format: null };
    if (ISO_BOXES.has(at(4, 8))) return { demuxer: "mov,mp4,m4a,3gp,3g2,mj2", format: null };
    if (n >= 4 && h.readUInt32BE(0) === 0x1a45dfa3) return { demuxer: "matroska,webm", format: null };
  } finally {
    await fh.close();
  }
  throw new WanMediaError(AUDIO_KINDS);
}

/** media.ts's spawn pattern (its runFfmpeg is private): stderr kept (≤ 64 KB), SIGKILL on timeout */
function ffmpeg(args: string[], timeoutMs: number): Promise<{ code: number | null; stderr: string; timedOut: boolean }> {
  if (!ffmpegPath) return Promise.reject(new Error("ffmpeg binary unavailable"));
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
    let buf = "";
    let timedOut = false;
    p.stderr.on("data", (d) => {
      if (buf.length < 65536) buf += d.toString();
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, timeoutMs);
    p.on("error", (e) => {
      clearTimeout(killer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      resolve({ code, stderr: buf, timedOut });
    });
  });
}

/** One of the user's sound files (or a clip's sound) → the `input_audio` part a model that hears audio gets: the
 *  file downloaded into `tmp`, measured (over 10 min refused), sent as it is when it is a WAV / MP3 of ≤ 20 MB, else
 *  re-encoded to a mono 64 kbps mp3 (10 min ≈ 5 MB) — a copy for the call, never stored. */
export async function prepAudioForLlm(url: string, tmp: string): Promise<{ part: ContentPart; seconds: number }> {
  const path = join(tmp, "audio");
  await downloadOwnMedia(url, path, MAX_AUDIO_BYTES, "The audio");
  const kind = await audioKind(path);
  const probe = await ffmpeg(["-hide_banner", "-nostdin", "-protocol_whitelist", "file", "-f", kind.demuxer, "-i", path], 30_000);
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(probe.stderr);
  const seconds = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  if (!(seconds > 0)) throw new WanMediaError("The audio's length could not be read; it may not be a playable sound file.");
  if (seconds > LLM_MAX_AUDIO_SECONDS) throw new WanMediaError(audioTooLong(seconds));
  let src = path;
  let format = kind.format;
  if (!format || (await stat(path)).size > AUDIO_INLINE_MAX) {
    const out = join(tmp, "audio-llm.mp3");
    const r = await ffmpeg(
      ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-protocol_whitelist", "file", "-f", kind.demuxer, "-i", path,
        "-vn", "-ac", "1", "-ar", "22050", "-c:a", "libmp3lame", "-b:a", "64k", out],
      180_000,
    );
    if (r.code !== 0 || r.timedOut) throw new WanMediaError("The audio could not be prepared for the model — does the file have a sound track?");
    src = out;
    format = "mp3";
  }
  // `src` is a temp-folder join, never a project file (media.ts's NFT lesson)
  const bytes = await readFile(/*turbopackIgnore: true*/ src);
  return { part: { type: "input_audio", input_audio: { data: bytes.toString("base64"), format } }, seconds };
}

// ── words ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** PK1: the step's words when the account has no OpenRouter key (status 428) — the one place the node names it. */
export const NO_LLM_KEY = "No OpenRouter key on this account — add one in Settings › Keys.";
/** The transport's words with the LLM provider's name taken out (its host, its name); its "no key" code → NO_LLM_KEY. */
export function llmWords(text: string): string {
  if (/\bno_openrouter_key\b/.test(text)) return NO_LLM_KEY;
  return text
    .replace(/^OpenRouter unreachable:\s*/i, "The LLM could not be reached: ")
    .replace(/\bhttps?:\/\/\S*openrouter\S*/gi, "")
    .replace(/\bopen[ -]?router(?:\.ai)?(?:'s)?\b/gi, "the LLM service")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
const notOwn = (what: string) => `${what} must be one of your own files on our storage.`;
/** the fields that went on 2026-10-07 (RAW) — a step that still writes one (not as a {{blank}}) is told what replaced it */
export const LLM_GONE_FIELDS: Readonly<Record<string, string>> = {
  prompt: "`prompt` is now `user`: the user message's text, as sent ({{key}} blanks filled).",
  schema: "`schema` is now `response_format`, the request field as sent: { \"type\": \"json_schema\", \"json_schema\": { \"name\": \"…\", \"strict\": true, \"schema\": { … } } }.",
  output: "`output` is gone: with `response_format` the answer is parsed into `json`; without it `json` is the answer parsed when it is JSON (else null) — `text` is always the answer as it came.",
};
const RF_SHAPE = "response_format is the request field as sent: { \"type\": \"json_schema\", \"json_schema\": { \"name\": \"<name>\", \"strict\": true, \"schema\": { … } } }";
const NEED_MESSAGE = "The step needs `user` (the user message's text) or `parts` (the message as a list of texts and files).";
const BOTH_MESSAGES = "`user` and `parts` are exclusive — the user message is one or the other.";
const PARTS_AND_FILES = "`parts` carries its own files, in their place in the list — leave images / video / audio out of a step with parts.";

// ── the field readers (pure; the start, the static problems and the shape share them) ──────────────────────────
const present = (v: unknown): boolean => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
/** a value as written, a { $literal } unwrapped */
const plain = (v: unknown): unknown => (isLiteralWrapper(v) ? v.$literal : v);
const isRefText = (v: unknown): boolean => typeof v === "string" && v.startsWith("$");
/** = template.ts's TOKEN_RE (its renderer): {{ key }} or {{ key.path.0 }} — the head is the field */
const TOKEN_RE = /\{\{\s*([A-Za-z_][\w-]*)(?:\.[\w-]+)*\s*\}\}/g;
/** the {{key}} heads of the literal system / user texts */
function blanksOf(w: Obj): string[] {
  const heads: string[] = [];
  for (const t of [plain(w.system), plain(w.user)]) {
    if (typeof t !== "string") continue;
    for (const x of t.matchAll(TOKEN_RE)) if (!heads.includes(x[1])) heads.push(x[1]);
  }
  return heads;
}
/** the first gone field the step still writes (one that is not a {{blank}} of its texts), with its words */
function goneField(w: Obj): { field: string; message: string } | null {
  const blanks = blanksOf(w);
  for (const [k, words] of Object.entries(LLM_GONE_FIELDS)) {
    if (!Object.prototype.hasOwnProperty.call(w, k) || !present(w[k])) continue;
    if (blanks.includes(k)) continue;
    return { field: k, message: words };
  }
  return null;
}

/** `response_format` as written → the transport's { name, schema }, or why it is not the request field. Pure. */
export function readResponseFormat(v: unknown): { ok: true; format: JsonSchemaFormat } | { ok: false; error: string } {
  const no = (why: string) => ({ ok: false as const, error: `${RF_SHAPE} — ${why}.` });
  if (!isObj(v)) return no("it is not an object");
  const extra = Object.keys(v).filter((k) => k !== "type" && k !== "json_schema");
  if (extra.length) return no(`it has ${extra.map((k) => `"${k}"`).join(", ")}, which the request does not send`);
  if (v.type !== "json_schema") return no(`"type" is ${JSON.stringify(v.type ?? null)}, not "json_schema"`);
  const js = v.json_schema;
  if (!isObj(js)) return no("\"json_schema\" is not an object");
  const extraJs = Object.keys(js).filter((k) => k !== "name" && k !== "strict" && k !== "schema");
  if (extraJs.length) return no(`"json_schema" has ${extraJs.map((k) => `"${k}"`).join(", ")}, which the request does not send`);
  if (typeof js.name !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(js.name)) return no("\"name\" must be 1–64 letters, digits, _ or -");
  if (js.strict !== undefined && js.strict !== true) return no("\"strict\" is always true (leave it out, or write true)");
  if (!isObj(js.schema)) return no("\"schema\" must be a JSON schema (an object)");
  return { ok: true, format: { name: js.name, schema: js.schema } };
}

/** One file of the message: where it is, its kind, its prep */
type ImagePrep = { how: "default" } | { how: "edge"; edge: number } | { how: "png"; megapixels: number };
type FileItem =
  | { kind: "image"; url: string; what: string; prep: ImagePrep }
  | { kind: "video"; url: string; what: string }
  | { kind: "audio"; url: string; what: string };
type Item = { kind: "text"; text: string } | FileItem;

/** A `parts` list → the message's items in order, or the first thing wrong with it (words). `staticCheck`: the list as
 *  a definition writes it — an entry or a file that is a reference is not judged (a script / an earlier step gives it).
 *  Pure: the own-storage check and the model's modalities are the caller's. */
export function readParts(v: unknown, staticCheck = false): { ok: true; items: Item[] } | { ok: false; error: string } {
  if (!Array.isArray(v)) return { ok: false, error: "parts must be a list: [{ \"text\": \"…\" }, { \"file\": \"<URL>\" }, …]." };
  if (!v.length) return { ok: false, error: "parts is empty — the user message needs at least one part." };
  if (v.length > LLM_MAX_PARTS) return { ok: false, error: `parts has ${v.length} entries; a message takes at most ${LLM_MAX_PARTS}.` };
  const items: Item[] = [];
  for (const [i, raw] of v.entries()) {
    const n = i + 1;
    const at = (why: string) => ({ ok: false as const, error: `Part ${n}: ${why}` });
    if (staticCheck && isRefText(raw)) continue;
    const p = plain(raw);
    if (!isObj(p)) return at("a part is { \"text\": \"…\" } or { \"file\": \"<URL>\", \"kind\"?, \"image\"? }.");
    if ("text" in p) {
      if (Object.keys(p).length !== 1) return at("a text part is { \"text\": \"…\" } and nothing else.");
      if (typeof p.text !== "string") return at("\"text\" must be text.");
      items.push({ kind: "text", text: p.text });
      continue;
    }
    if (!("file" in p)) return at("a part is { \"text\": \"…\" } or { \"file\": \"<URL>\", \"kind\"?, \"image\"? }.");
    const extra = Object.keys(p).filter((k) => k !== "file" && k !== "kind" && k !== "image");
    if (extra.length) return at(`a file part takes "file", "kind" and "image" — not ${extra.map((k) => `"${k}"`).join(", ")}.`);
    if (typeof p.file !== "string" || !p.file) return at("\"file\" must be a file's URL.");
    if (p.kind !== undefined && p.kind !== "image" && p.kind !== "video" && p.kind !== "audio") return at("\"kind\" is image, video or audio.");
    const fileRef = staticCheck && isRefText(p.file);
    const kind: LlmFileKind = (p.kind as LlmFileKind | undefined) ?? (fileRef ? "image" : fileKindOf(p.file));
    const what = `Part ${n}`;
    if (kind !== "image") {
      if (p.image !== undefined) return at(`"image" (the picture's prep) is for a picture; this part is a ${kind === "video" ? "clip" : "sound"}.`);
      items.push({ kind, url: p.file, what });
      continue;
    }
    let prep: ImagePrep = { how: "default" };
    if (p.image !== undefined) {
      const im = p.image;
      if (!isObj(im)) return at("\"image\" is { \"edge\": n } or { \"megapixels\": x, \"format\": \"png\" }.");
      const bad = Object.keys(im).filter((k) => k !== "edge" && k !== "megapixels" && k !== "format");
      if (bad.length) return at(`"image" takes "edge", or "megapixels" + "format" — not ${bad.map((k) => `"${k}"`).join(", ")}.`);
      if (im.edge !== undefined && (im.megapixels !== undefined || im.format !== undefined)) return at("\"image\" is { \"edge\": n } OR { \"megapixels\": x, \"format\": \"png\" }, not both.");
      if (im.edge !== undefined) {
        if (typeof im.edge !== "number" || !Number.isInteger(im.edge) || im.edge < 16 || im.edge > 4096) return at("\"image.edge\" is the long side in pixels, a whole number from 16 to 4096.");
        prep = { how: "edge", edge: im.edge };
      } else if (im.megapixels !== undefined || im.format !== undefined) {
        if (im.format !== "png") return at("\"image.megapixels\" goes with \"format\": \"png\" (the swap writer's PNG).");
        const mp = im.megapixels === undefined ? SWAP_REF_MEGAPIXELS : im.megapixels;
        if (typeof mp !== "number" || !Number.isFinite(mp) || mp < 0.05 || mp > 4) return at("\"image.megapixels\" is a number from 0.05 to 4.");
        prep = { how: "png", megapixels: mp };
      }
    }
    items.push({ kind: "image", url: p.file, what, prep });
  }
  const count = (k: LlmFileKind) => items.filter((x) => x.kind === k).length;
  if (count("image") > LLM_MAX_IMAGES) return { ok: false, error: `At most ${LLM_MAX_IMAGES} pictures.` };
  if (count("video") > 1) return { ok: false, error: "One clip at most in a message." };
  if (count("audio") > 1) return { ok: false, error: "One sound at most in a message." };
  return { ok: true, items };
}

/** A number field: undefined (absent), the number, or the words */
function num(w: Obj, k: string, lo: number, hi: number, int: boolean): number | undefined | { error: string } {
  const v = w[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v) || (int && !Number.isInteger(v)) || v < lo || v > hi) {
    return { error: `${k} must be ${int ? "a whole number" : "a number"} from ${lo} to ${hi}.` };
  }
  return v;
}
const NUMBERS: [string, number, number, boolean][] = [
  ["temperature", 0, 2, false],
  ["maxSeconds", 1, LLM_MAX_SECONDS_CAP, false],
  ["max_tokens", 1, 200_000, true],
  ["seed", 0, Number.MAX_SAFE_INTEGER, true],
];

/** What a definition can already be told is wrong with an llm step's fields (literal values only; a reference is not
 *  judged) — the field and the words, for validate.ts / the MCP to report with their paths. Pure. */
export function llmFieldProblems(w: Obj): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  const lit = (v: unknown) => v !== undefined && v !== null && !isRefText(v);
  const gone = goneField(w);
  if (gone) out.push(gone);
  const model = plain(w.model);
  if (lit(model) && model !== "" && (typeof model !== "string" || !getLlmModel(model))) {
    out.push({ field: "model", message: `No LLM "${String(model)}" in the catalog.` });
  }
  const hasUser = present(w.user);
  const hasParts = present(w.parts);
  if (!hasUser && !hasParts) out.push({ field: "user", message: NEED_MESSAGE });
  if (hasUser && hasParts) out.push({ field: "parts", message: BOTH_MESSAGES });
  if (hasParts && ["images", "video", "audio"].some((k) => present(w[k]))) out.push({ field: "parts", message: PARTS_AND_FILES });
  if (lit(w.user) && typeof plain(w.user) !== "string") out.push({ field: "user", message: "user must be text." });
  if (lit(w.system) && typeof plain(w.system) !== "string") out.push({ field: "system", message: "system must be text." });
  if (hasParts && !isRefText(w.parts)) {
    const r = readParts(plain(w.parts), true);
    if (!r.ok) out.push({ field: "parts", message: r.error });
  }
  if (Array.isArray(w.images) && (flatPictures(w.images) as unknown[]).length > LLM_MAX_IMAGES) out.push({ field: "images", message: `At most ${LLM_MAX_IMAGES} pictures.` });
  if (lit(w.response_format)) {
    const rf = readResponseFormat(plain(w.response_format));
    if (!rf.ok) out.push({ field: "response_format", message: rf.error });
  }
  const rVal = plain(w.reasoning);
  if (lit(w.reasoning) && typeof rVal !== "boolean" && rVal !== "low" && rVal !== "medium" && rVal !== "high") {
    out.push({ field: "reasoning", message: "reasoning is true, false, or low/medium/high." });
  }
  for (const [k, lo, hi, int] of NUMBERS) {
    if (!lit(w[k])) continue;
    const r = num({ [k]: plain(w[k]) }, k, lo, hi, int);
    if (isObj(r)) out.push({ field: k, message: (r as { error: string }).error });
  }
  return out;
}

/** A pictures field as written in a definition → the list: an empty entry (a reference that came out empty — no
 *  clothing) is left out and a nested list (`$inputs.extras`) is spread, one level. Anything else is returned as it
 *  is, for the caller's own check. Pure. */
export function flatPictures(v: unknown): unknown {
  if (!Array.isArray(v)) return v;
  const out: unknown[] = [];
  for (const x of v) {
    if (Array.isArray(x)) {
      for (const y of x) if (y !== null && y !== undefined && y !== "") out.push(y);
    } else if (x !== null && x !== undefined && x !== "") out.push(x);
  }
  return out;
}

// ── results ───────────────────────────────────────────────────────────────────────────────────────────────────
const refuse = (error: string, status = 400): NodeStartResult => ({ ok: false, status, error });
const r6 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 1e6) / 1e6;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** a transport failure as the runner reads it: a refusal is never retried, a transient one may be */
function chatFailure(e: ChatErr): NodeStartResult {
  if (e.refused) return { ok: false, status: 422, error: llmWords(e.error), refused: true };
  return { ok: false, status: e.status === 500 ? 500 : 502, error: llmWords(e.error), ...(e.transient ? { transient: true } : {}) };
}
/** the words for a kind of file the model does not take (the shape says the same of its ports) */
const MODALITY: Record<LlmFileKind, { verb: string; takes: (m: LlmModel) => boolean }> = {
  image: { verb: "does not read pictures", takes: (m) => m.vision },
  video: { verb: "does not watch video", takes: (m) => m.video },
  audio: { verb: "does not hear audio", takes: (m) => hearsAudio(m) },
};
const unfence = (s: string) => s.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");

// ── the media: the wire part + what the `request` output shows in its place ───────────────────────────────────
type Prepared = { part: ContentPart; view: Obj };
const DATA_URL_RE = /^data:([^;,]+);base64,/;
/** a picture's data URL → its view: the file, the sent bytes, the type, the sent size (sharp reads the header) */
async function imageView(url: string, dataUrl: string, size?: { width: number; height: number }): Promise<Obj> {
  const m = DATA_URL_RE.exec(dataUrl);
  const b64 = m ? dataUrl.slice(m[0].length) : "";
  const bytes = Buffer.from(b64, "base64");
  const view: Obj = { type: "image_url", file: url, bytes: bytes.length, mime: m?.[1] ?? "application/octet-stream" };
  if (size) return { ...view, width: size.width, height: size.height };
  try {
    const meta = await sharp(bytes, { failOn: "none" }).metadata();
    if (meta.width && meta.height) return { ...view, width: meta.width, height: meta.height };
  } catch {
    /* not a picture sharp reads (the original went as it is): no size */
  }
  return view;
}

async function prepFile(it: FileItem, tmpDir: () => Promise<string>, maxSeconds = LLM_DEFAULT_MAX_SECONDS): Promise<Prepared> {
  if (it.kind === "image") {
    if (it.prep.how === "png") {
      // the swap writer's picture: the bytes as fetched (= its fetchOwnPicture's), then preparePicture (PNG, lanczos3)
      const { bytes } = await fetchOwnMedia(it.url, MAX_PICTURE_BYTES, it.what);
      let pic: Awaited<ReturnType<typeof preparePicture>>;
      try {
        pic = await preparePicture(bytes, it.prep.megapixels, it.what);
      } catch (e) {
        throw new WanMediaError(e instanceof Error ? e.message : String(e));
      }
      return { part: { type: "image_url", image_url: { url: pic.dataUrl } }, view: await imageView(it.url, pic.dataUrl, pic) };
    }
    const dataUrl = await prepImageForLlm(it.url, it.prep.how === "edge" ? { what: it.what, edge: it.prep.edge } : { what: it.what });
    return { part: { type: "image_url", image_url: { url: dataUrl } }, view: await imageView(it.url, dataUrl) };
  }
  const tmp = await tmpDir();
  if (it.kind === "video") {
    const path = join(tmp, "clip");
    await downloadOwnMedia(it.url, path, MAX_CLIP_BYTES, it.what);
    const seconds = (await probeClip(path)).seconds;
    // the Wan cap keeps its own test and words; another cap (SD1: Seedance's 30 s) the same 0.05 s grace
    const tooLong = maxSeconds === LLM_DEFAULT_MAX_SECONDS ? clipIsTooLong(seconds) : seconds > maxSeconds + 0.05;
    if (tooLong) throw new WanMediaError(llmClipTooLong(seconds, maxSeconds));
    const dataUrl = await prepClipFileForLlm(path, tmp);
    const m = DATA_URL_RE.exec(dataUrl);
    const bytes = Buffer.byteLength(m ? dataUrl.slice(m[0].length) : "", "base64");
    return {
      part: { type: "video_url", video_url: { url: dataUrl } },
      view: { type: "video_url", file: it.url, bytes, mime: m?.[1] ?? "video/mp4", seconds },
    };
  }
  const { part, seconds } = await prepAudioForLlm(it.url, tmp);
  const audio = part.type === "input_audio" ? part.input_audio : { data: "", format: "mp3" as const };
  return {
    part,
    view: {
      type: "input_audio", file: it.url, bytes: Buffer.byteLength(audio.data, "base64"),
      mime: audio.format === "wav" ? "audio/wav" : "audio/mpeg", format: audio.format, seconds,
    },
  };
}

/** chatBody's body with each media part replaced by its view (the parts are matched by identity: chatBody passes the
 *  messages through as given) — the `request` output */
function requestView(sent: Obj, views: Map<ContentPart, Obj>): Obj {
  const messages = Array.isArray(sent.messages) ? (sent.messages as ChatMessage[]) : [];
  return {
    ...sent,
    messages: messages.map((m) =>
      Array.isArray(m.content) ? { ...m, content: m.content.map((p) => (p.type === "text" ? p : (views.get(p) ?? { type: p.type }))) } : m,
    ),
  };
}

// ── the call ──────────────────────────────────────────────────────────────────────────────────────────────────
type Answer = { ok: true; r: ChatOk; json: unknown };

async function call(ctx: NodeCtx, w: Obj): Promise<NodeStartResult> {
  const gone = goneField(w);
  if (gone) return refuse(gone.message);
  const modelId = typeof w.model === "string" && w.model.trim() ? w.model.trim() : DEFAULT_LLM;
  const model = getLlmModel(modelId);
  if (!model) return refuse(`No LLM "${modelId}" — the LLM catalog lists the ones there are.`);
  const hasUser = present(w.user);
  const hasParts = present(w.parts);
  if (hasUser && hasParts) return refuse(BOTH_MESSAGES);
  if (!hasUser && !hasParts) return refuse(NEED_MESSAGE);
  if (hasParts && ["images", "video", "audio"].some((k) => present(w[k]))) return refuse(PARTS_AND_FILES);

  let system = "";
  if (w.system !== undefined && w.system !== null) {
    if (typeof w.system !== "string") return refuse("system must be text.");
    const s = renderTemplate(w.system, w);
    if (!s.ok) return refuse(s.error);
    system = s.text;
  }
  const nums: Record<string, number | undefined> = {};
  for (const [k, lo, hi, int] of NUMBERS) {
    const r = num(w, k, lo, hi, int);
    if (isObj(r)) return refuse((r as { error: string }).error);
    nums[k] = r as number | undefined;
  }
  if (w.reasoning !== undefined && w.reasoning !== null && typeof w.reasoning !== "boolean" && w.reasoning !== "low" && w.reasoning !== "medium" && w.reasoning !== "high") {
    return refuse("reasoning is true, false, or low/medium/high.");
  }
  const maxR = num(w, "maxSeconds", 1, LLM_MAX_SECONDS_CAP, false);
  if (isObj(maxR)) return refuse((maxR as { error: string }).error);
  const maxSeconds = (maxR as number | undefined) ?? LLM_DEFAULT_MAX_SECONDS;
  let format: JsonSchemaFormat | null = null;
  if (w.response_format !== undefined && w.response_format !== null) {
    const rf = readResponseFormat(w.response_format);
    if (!rf.ok) return refuse(rf.error);
    if (!model.structuredOutputs) return refuse(`${model.name} cannot answer to a JSON schema — leave response_format out, or pick a model that can.`);
    format = rf.format;
  }

  // the message: the items in the order they are sent
  const items: Item[] = [];
  if (hasUser) {
    if (typeof w.user !== "string") return refuse("user must be text.");
    const u = renderTemplate(w.user, w);
    if (!u.ok) return refuse(u.error);
    items.push({ kind: "text", text: u.text });
    const images = w.images === undefined || w.images === null ? [] : flatPictures(w.images);
    if (!Array.isArray(images) || !images.every((x) => typeof x === "string" && x)) return refuse("images must be a list of picture URLs.");
    if (images.length > LLM_MAX_IMAGES) return refuse(`At most ${LLM_MAX_IMAGES} pictures.`);
    (images as string[]).forEach((url, i) => items.push({ kind: "image", url, what: `Picture ${i + 1}`, prep: { how: "default" } }));
    if (present(w.video)) {
      if (typeof w.video !== "string" || !w.video.trim()) return refuse("video must be a clip's URL.");
      items.push({ kind: "video", url: w.video.trim(), what: "The clip" });
    }
    if (present(w.audio)) {
      if (typeof w.audio !== "string" || !w.audio.trim()) return refuse("audio must be a sound file's URL.");
      items.push({ kind: "audio", url: w.audio.trim(), what: "The audio" });
    }
  } else {
    const p = readParts(w.parts);
    if (!p.ok) return refuse(p.error);
    items.push(...p.items);
  }
  // every file the user's own (OF1: the run's account's owner-id set), and of a kind the model takes — before anything is fetched
  const owners = ownerSetOf(ctx);
  for (const it of items) {
    if (it.kind === "text") continue;
    if (ownStoragePathError(it.url, owners)) return refuse(notOwn(it.what));
    // PR1: Neon watching a clip is off for its cost (NEON_VIDEO_OFF) — whoever asks, before anything is fetched; SC1: but
    // in the workflows the owner turned it back on for (NEON_VIDEO_ALLOWED, the run's slug)
    if (it.kind === "video" && NEON_VIDEO_OFF && model.id === REEL_NEON && !NEON_VIDEO_ALLOWED.has(ctx.workflowSlug ?? "")) return refuse(NEON_VIDEO_OFF);
    if (!MODALITY[it.kind].takes(model)) {
      const which = hasUser ? "" : ` (${it.what.toLowerCase()} is ${it.kind === "image" ? "a picture" : it.kind === "video" ? "a clip" : "a sound"})`;
      return refuse(`${model.name} ${MODALITY[it.kind].verb}${which} — pick a model that does.`);
    }
  }
  // PK1: the acting user's own key — none → 428 before any file is fetched or anything is sent
  let key: string;
  try {
    const k = await getActiveProviderKey(ctx.admin, ctx.userId, "openrouter");
    if (!k) return refuse(NO_LLM_KEY, 428);
    key = k.key;
  } catch (e) {
    if (e instanceof ProviderKeyConfigError) return refuse(e.message, 503);
    throw e;
  }

  let tmp: string | null = null;
  try {
    const tmpDir = async () => (tmp ??= await makeTempDir());
    const views = new Map<ContentPart, Obj>();
    const content: ContentPart[] = [];
    for (const it of items) {
      if (it.kind === "text") {
        content.push({ type: "text", text: it.text });
        continue;
      }
      const prepared = await prepFile(it, tmpDir, maxSeconds);
      views.set(prepared.part, prepared.view);
      content.push(prepared.part);
    }
    // the `user` path with no file sends the plain string (as every text call of the app); `parts` always a list
    const userContent: string | ContentPart[] = hasUser && content.length === 1 && content[0].type === "text" ? content[0].text : content;
    const messages: ChatMessage[] = [...(system ? [{ role: "system" as const, content: system }] : []), { role: "user", content: userContent }];
    // the call's own deadline: the caller's less the margin (never under LLM_MIN_CALL_MS when a call starts)
    const left = () => ctx.deadlineMs - LLM_DEADLINE_MARGIN_MS - ctx.now();
    if (left() < LLM_MIN_CALL_MS) return tooLate(left()); // the media took the time: nothing sent
    const args: ChatArgs = {
      key,
      model: model.id,
      messages,
      ...(nums.temperature !== undefined ? { temperature: nums.temperature } : {}),
      ...(nums.max_tokens !== undefined ? { maxTokens: nums.max_tokens } : {}),
      ...(format ? { responseFormat: format } : {}),
      ...(w.reasoning === true || w.reasoning === "low" || w.reasoning === "medium" || w.reasoning === "high" ? { reasoning: w.reasoning } : {}),
      ...(nums.seed !== undefined ? { seed: nums.seed } : {}),
    };
    const once = async (): Promise<Answer | ChatErr> => {
      const timeoutMs = Math.max(LLM_MIN_CALL_MS, Math.min(CALL_MAX_MS, left()));
      const r = await chatText({ ...args, timeoutMs });
      if (!r.ok) return r;
      let json: unknown = null;
      try {
        json = JSON.parse(unfence(r.content)) as unknown;
      } catch {
        // asked for JSON and none came: worth one retry (chatJson's rule); otherwise the answer is text
        if (format) return { ok: false, error: `${model.id} did not answer with JSON${r.finishReason === "length" ? " (truncated)" : ""}`, status: 502, transient: true };
      }
      return { ok: true, r, json };
    };
    let a = await once();
    // one retry on a transient failure, never on a refusal — the house rule (src/lib/openrouter.ts)
    if (!a.ok && a.transient && !a.refused && left() > 25_000) { // the house rule's 30 s, the margin already out
      await pause(2_000);
      a = await once();
    }
    if (!a.ok) return chatFailure(a);
    const { r, json } = a;
    const usd = r6(r.usage.usd);
    return {
      ok: true,
      outputs: {
        text: r.content,
        json,
        usd,
        model: r.usage.model,
        tokens: { in: r.usage.promptTokens, out: r.usage.completionTokens },
        request: requestView(chatBody(args), views),
        response: {
          content: r.content,
          finish_reason: r.finishReason,
          model: r.usage.model,
          usage: { prompt_tokens: r.usage.promptTokens, completion_tokens: r.usage.completionTokens, cost: r.usage.usd },
        },
      },
      usd,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof WanMediaError) return refuse(message);
    return { ok: false, status: 500, error: llmWords(message) };
  } finally {
    await dropTempDir(tmp);
  }
}

// ── the estimate (pure) ───────────────────────────────────────────────────────────────────────────────────────
function estimateLlm(w: Obj): NodeEstimate {
  const model = typeof w.model === "string" && w.model && !isRefText(w.model) ? w.model : DEFAULT_LLM;
  const chars = (v: unknown) => (typeof v === "string" && !isRefText(v) ? v.length : 0);
  let promptChars = chars(w.system) + chars(w.user);
  let images = Array.isArray(w.images) ? (flatPictures(w.images) as unknown[]).length : 0;
  let clips = present(w.video) ? 1 : 0;
  let sounds = present(w.audio) ? 1 : 0;
  if (Array.isArray(w.parts)) {
    for (const p of w.parts) {
      if (!isObj(p)) continue;
      if (typeof p.text === "string") promptChars += p.text.length;
      else if (typeof p.file === "string") {
        const kind = p.kind === "image" || p.kind === "video" || p.kind === "audio" ? p.kind : isRefText(p.file) ? "image" : fileKindOf(p.file);
        if (kind === "video") clips = 1;
        else if (kind === "audio") sounds = 1;
        else images++;
      }
    }
  }
  // a sound: ≈ 32 tokens a second over 2 minutes, priced as prompt text (the catalog's token rule has no audio term)
  const audioChars = sounds ? AUDIO_EST_SECONDS * AUDIO_TOKENS_PER_SECOND * 4 : 0;
  const maxTokens = typeof w.max_tokens === "number" && Number.isFinite(w.max_tokens) ? w.max_tokens : undefined;
  const clipSeconds = typeof w.maxSeconds === "number" ? llmMaxSeconds(w) : VIDEO_EST_SECONDS;
  const input = { promptChars: promptChars + audioChars, images, videoSeconds: clips ? clipSeconds : 0, maxTokens };
  const e = estimateLlmUsd(model, input);
  return { usd: e.usd, estimated: true, text: `${e.text} · your key`, paidBy: "key" };
}

// ── the ports ─────────────────────────────────────────────────────────────────────────────────────────────────
/** the kind's BASE (types.ts NodeDef.inputs): every field an llm step may take — the media ports and response_format
 *  depend on the model (`dependsOn: ["model"]`); open ("*") for the {{key}} values. Exported (PV1) for the goldens: the
 *  Playground's LLM page shows every one of these but the page's hidden ones (llmPageView.LLM_PAGE_HIDDEN) */
export const LLM_INPUTS: NodeInput[] = [
  F("model", "text", "Model", "An id of the LLM catalog; empty = the default.", { default: DEFAULT_LLM, widget: "model-pick" }),
  F("system", "textarea", "System", "The system message, as sent; {{key}} takes the step's field `key` (or vars.key). Empty = no system message.", { maxLength: 50_000, widget: "textarea" }),
  F("user", "textarea", "User", "The user message's text, as sent; {{key}} takes the step's field `key` (or vars.key). The files below go after it, in order.", { maxLength: 100_000, widget: "textarea" }),
  F("images", "uploads", "Pictures", `Up to ${LLM_MAX_IMAGES} of your pictures, after the text — a model that reads pictures.`, { accept: "image", maxItems: LLM_MAX_IMAGES, nullable: true, widget: "uploads", dependsOn: ["model"] }),
  F("video", "upload", "Clip", "One of your clips, at most 14 s (or the step's maxSeconds), after the pictures — a model that watches video.", { accept: "video", nullable: true, widget: "clip", dependsOn: ["model"] }),
  F("audio", "upload", "Audio", `One of your sound files (or a clip's sound), at most ${LLM_MAX_AUDIO_SECONDS / 60} minutes, last — a model that hears audio.`, { accept: "audio", nullable: true, widget: "upload", dependsOn: ["model"] }),
  F("parts", "json", "Message parts", "Instead of `user` + files: the user message as an ordered list — { \"text\": \"…\" } or { \"file\": \"<your file's URL>\", \"kind\"?: image | video | audio, \"image\"?: { \"edge\": n } | { \"megapixels\": x, \"format\": \"png\" } } — texts sent as written.", { nullable: true, widget: "json" }),
  F("maxSeconds", "number", "Longest clip", `The longest clip the message may carry, in seconds (1–${LLM_MAX_SECONDS_CAP}); empty = 14.`, { nullable: true, min: 1, max: LLM_MAX_SECONDS_CAP, widget: "number", advanced: true }),
  F("temperature", "number", "Temperature", "0–2; empty = 0.7.", { default: LLM_DEFAULT_TEMPERATURE, nullable: true, min: 0, max: 2, step: 0.1, widget: "slider", advanced: true }),
  F("max_tokens", "integer", "Max tokens", "The longest answer, in tokens; empty = the model's own limit.", { nullable: true, min: 1, max: 200_000, widget: "number", advanced: true }),
  F("seed", "integer", "Seed", "Empty = none sent.", { nullable: true, min: 0, widget: "seed", advanced: true }),
  F("reasoning", "boolean", "Reasoning", "On: the model thinks first (the request's reasoning: { enabled: true }).", { default: false, nullable: true, widget: "checkbox", advanced: true }),
  F("response_format", "json", "Response format", "The request field as sent: { \"type\": \"json_schema\", \"json_schema\": { \"name\": \"…\", \"strict\": true, \"schema\": { … } } } — the answer must follow the schema and is parsed into `json`. A model that answers to one.", { nullable: true, widget: "json", dependsOn: ["model"] }),
  F("usdOnRow", "boolean", "cost stamped on the paid row", "On: the cost is only this step's `usd` output — the paid step that takes it (analysisUsd) carries it on its row, counted once.", {
    default: false,
    advanced: true,
    widget: "checkbox",
  }),
  F("vars", "json", "Values", "Values for {{key}} besides the step's own fields.", { widget: "json" }),
  // the open field (validate.ts ANY_FIELD): any other key is a {{key}} value of the user / system text
  F(ANY_FIELD, "json", "Any other field", "A value for {{key}} in the user or system text.", { hidden: true }),
];
const LLM_OUTPUTS: NodeOutput[] = [
  { key: "text", type: "text", description: "the answer, as it came" },
  { key: "json", type: "json", description: "the answer parsed (with response_format: always; without: when it is JSON, else null)" },
  { key: "usd", type: "number", description: "with usdOnRow: what the call cost the app (for the paid step that keeps it on its row); without: 0 — the step itself carries the cost" },
  { key: "model", type: "text", description: "the model that answered" },
  { key: "tokens", type: "json", description: "{ in, out }" },
  { key: "request", type: "json", description: "what went in: the request body as sent, each file as { file, bytes, mime, … } in its place" },
  { key: "response", type: "json", description: "what came out: { content, finish_reason, model, usage: { prompt_tokens, completion_tokens, cost } }" },
];

// ── the shape (slice AD) ──────────────────────────────────────────────────────────────────────────────────────
/** the selector field the shape reads */
export const LLM_SELECTORS = ["model"] as const;
/** the ports a model may or may not have */
export const LLM_MEDIA_PORTS = ["images", "video", "audio"] as const;
/** what a model takes, port by port: pictures (vision), video, audio (its live input modalities), a JSON schema */
export function llmTakes(m: LlmModel): { images: boolean; video: boolean; audio: boolean; schema: boolean } {
  return { images: m.vision, video: m.video, audio: hearsAudio(m), schema: m.structuredOutputs };
}
const MODEL_PORTS = [...LLM_MEDIA_PORTS, "response_format"] as const;
type ModelPort = (typeof MODEL_PORTS)[number];
const isModelPort = (k: string): k is ModelPort => (MODEL_PORTS as readonly string[]).includes(k);
const MISSING_WORDS: Record<ModelPort, string> = {
  images: "it does not read pictures",
  video: "it does not watch video",
  audio: "it does not hear audio",
  response_format: "it cannot answer to a JSON schema",
};
const takesPort = (t: ReturnType<typeof llmTakes>, k: ModelPort) => (k === "response_format" ? t.schema : t[k]);
const port = (name: string, more: Partial<NodeInput> = {}): NodeInput => {
  const f = LLM_INPUTS.find((x) => x.name === name);
  if (!f) throw new Error(`llm: no port ${name}`);
  const { dependsOn: _d, ...rest } = f;
  void _d;
  return { ...rest, ...more };
};
const curatedOptions = () => listLlmModels().map((m) => ({ value: m.id, label: m.name }));

/** The llm node's exact ports for the step's fields (types.ts NodeShape). Pure: the LLM catalog is the committed
 *  snapshot (`lookup` is injectable for the goldens). model (absent = DEFAULT_LLM; unknown = the selector only + a
 *  problem) → system, user (required unless the step has `parts`), the media ports by what the model reads, parts,
 *  the sampling fields, reasoning, response_format when the model answers to a JSON schema, usdOnRow, vars — and a
 *  value port per {{key}} of a literal system / user text (required unless vars has it); when a text is a reference,
 *  every other key of the step is taken as a value (the model's ports, parts and the gone fields excepted). A key the
 *  shape does not take gets its words in `refused` (a model port the model lacks, a gone field, a stray key). */
export function llmShapeFor(w: Record<string, unknown>, lookup: (id: string) => LlmModel | null = getLlmModel): NodeShape {
  const givenModel = plain(w.model);
  const id = typeof givenModel === "string" && givenModel.trim() ? givenModel.trim() : DEFAULT_LLM;
  const m = lookup(id);
  if (!m) {
    return {
      inputs: [port("model", { options: curatedOptions() })],
      outputs: [],
      model: null,
      problemAt: "model",
      problems: [`No LLM "${id}" in the catalog — list_workflows {nodes: true} lists the curated ones (the LLM catalog has them all).`],
    };
  }
  const takes = llmTakes(m);
  const hasParts = present(plain(w.parts));
  const inputs: NodeInput[] = LLM_INPUTS.filter((f) => f.name !== ANY_FIELD && (!isModelPort(f.name) || takesPort(takes, f.name))).map((f) =>
    f.name === "model" ? port("model", { options: curatedOptions() }) : f.name === "user" ? port("user", { required: !hasParts }) : port(f.name),
  );
  const names = new Set(inputs.map((f) => f.name));
  // the {{key}} values: one port each, from the literal texts; any other key when a text is a reference
  const texts = [plain(w.user), plain(w.system)];
  const literalTexts = texts.every((t) => t === undefined || t === null || (typeof t === "string" && !t.startsWith("$")));
  const vars = plain(w.vars);
  const varsRef = isRefText(plain(w.vars));
  const value = (name: string, required: boolean): NodeInput =>
    F(name, "json", `{{${name}}}`, `A value for {{${name}}} in the user or system text.`, { required, nullable: !required, widget: "json" });
  const notValue = (k: string) => isModelPort(k) || k === "parts" || Object.prototype.hasOwnProperty.call(LLM_GONE_FIELDS, k);
  for (const h of blanksOf(w)) {
    if (names.has(h) || isModelPort(h) || h === "parts") continue;
    const inVars = !!vars && typeof vars === "object" && !Array.isArray(vars) && Object.prototype.hasOwnProperty.call(vars, h);
    inputs.push(value(h, !varsRef && !inVars));
    names.add(h);
  }
  if (!literalTexts) {
    for (const k of Object.keys(w)) {
      if (names.has(k) || notValue(k)) continue;
      inputs.push(value(k, false));
      names.add(k);
    }
  }
  const refused: Record<string, string> = {};
  for (const k of Object.keys(w)) {
    if (names.has(k)) continue;
    refused[k] = isModelPort(k)
      ? `${m.name} does not take \`${k}\` (${MISSING_WORDS[k]}) — pick a model that does.`
      : Object.prototype.hasOwnProperty.call(LLM_GONE_FIELDS, k)
        ? LLM_GONE_FIELDS[k]
        : `\`${k}\` is not a port of llm · ${m.name}, and {{${k}}} is not in its user or system text — its ports: ${inputs.map((f) => f.name).join(", ")}.`;
  }
  return {
    inputs,
    outputs: LLM_OUTPUTS,
    model: { id: m.id, name: m.name, ...(m.vendor ? { vendor: m.vendor } : {}), provider: "openrouter" },
    ...(Object.keys(refused).length ? { refused } : {}),
  };
}

export const llmNode: NodeDef = {
  kind: "llm",
  title: "LLM",
  description: "One chat call on your key: the system text, the user text with its files (or the message as a list of parts), the model, the sampling fields and the answer's format — what goes in and what comes out is stored with the run.",
  paid: false,
  timeoutS: 120,
  maxTimeoutS: 300,
  minStartLeftMs: llmMinStartLeftMs,
  retryable: true,
  inputs: LLM_INPUTS,
  outputs: LLM_OUTPUTS,
  shape: (w) => llmShapeFor(w),
  shapeBy: [...LLM_SELECTORS],
  fieldProblems: llmFieldProblems, // validate.ts rule 4b (Fable glue, 2026-10-07): user-or-parts, response_format, the numbers
  estimate: estimateLlm,
  start: async (ctx, w): Promise<NodeStartResult> => {
    try {
      // never start a call that cannot finish: the caller's deadline less the margin, at least LLM_MIN_CALL_MS
      const callLeft = ctx.deadlineMs - LLM_DEADLINE_MARGIN_MS - ctx.now();
      if (callLeft < LLM_MIN_CALL_MS) return tooLate(callLeft);
      const r = await call(ctx, w);
      if (!r.ok) return r;
      // the cost rides on the paid row instead (its analysisUsd): the output keeps it, the step does not
      if (w.usdOnRow === true) return { ...r, usd: 0 };
      // the step keeps it: what the outputs hand on says 0 (a paid row that took it would count it a second time)
      return { ...r, outputs: { ...(r.outputs ?? {}), usd: 0 } };
    } catch (e) {
      return { ok: false, status: 500, error: llmWords(e instanceof Error ? e.message : String(e)) };
    }
  },
};
