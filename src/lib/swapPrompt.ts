// The swap prompt writer — SERVER ONLY (docs/SWAP_PROMPT.md). A TypeScript port of the qwen21
// HANDOFF's ComfyUI node (instances/qwen21/HANDOFF/prompt-writer/ComfyUI-OpenRouter/nodes.py,
// "OpenRouter Chat", node 609 of the golden graph) plus the Concatenate node in front of it
// (node 666): pictures + the user's task in, the finished Qwen Image 2.1 prompt out.
//
//   template (bfs_fullbody)  → readTemplate: the @prefix block (the BFS LoRA trigger) + the body
//   composeSystem            → body + the fixed "Your output is appended directly after …" paragraph
//   buildMessages            → user message: "<imageN>" + picture, …, "Images, in order: …" + task
//   Gemini 3.8 Flash         → temperature 0.4, max_tokens 8192, seed 0 (the golden run's settings)
//   writer output            → prefix + " " + reply.strip()
//   assembleFinalPrompt      → SWAP_APPENDS + SWAP_DELIMITER ("") + writer output = what Qwen reads
//
// Byte-exact with the node for every string (npm run swap:prompt-golden proves it offline against
// fixtures made by the node's own Python). Python's str.strip() and regex \s are ported with
// Python's exact whitespace set (pyStrip / PY_WS), not JS trim(). The pictures are the one part
// that cannot be byte-exact: they are prepared the way the golden graph prepared them — ComfyUI
// LoadImage (EXIF transpose, convert("RGB"): alpha DROPPED, not composited; ICC ignored), the
// graph's Resize node (nodes 619–622: "scale total pixels", lanczos, 1.4 MP canvas / 1.0 MP refs),
// then the node's _data_url (PIL thumbnail to ≤ 1536 px long side, PNG) — with the SAME output
// sizes (ported formulas, checked against PIL in the golden) but libvips' lanczos3 and PNG encoder
// instead of Pillow's, so pixels differ by rounding only.
//
// Every picture URL must be on OUR storage (isOwnStorageUrl) — the SSRF guard sits here, in
// front of every fetch, not only in the route.

import sharp from "sharp";
import { MODELS } from "@/lib/llm-models";
import { isOwnStorageUrl } from "@/lib/media";
import { NO_OPENROUTER_KEY, chatText, type ChatMessage, type ContentPart } from "@/lib/openrouter";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { sheetFor, type SheetItem, type SheetRole } from "@/lib/swap/sheet";
import { SWAP_APPENDS, SWAP_DELIMITER } from "@/lib/swap/swapAppends";

// ── the node's settings (golden graph node 609) ──────────────────────────────────
export const SWAP_PROMPT_MODEL = MODELS.swapPrompt;
export const SWAP_PROMPT_TEMPERATURE = 0.4;
export const SWAP_PROMPT_MAX_TOKENS = 8192;
export const SWAP_PROMPT_SEED = 0;
/** the node's image_max_side: pictures go at most this big on the long side */
export const SWAP_IMAGE_MAX_SIDE = 1536;
/** the node's MAX_IMAGES (image_1 … image_10) */
export const SWAP_MAX_IMAGES = 10;
/** the prompt box: a short task ("body swap, her skin is pale white, …"), capped here */
export const SWAP_TASK_MAX = 2000;
/** golden graph nodes 619 (canvas, = the output size of node 613) and 620–622 (the references):
 *  ResizeImageMaskNode "scale total pixels", lanczos. The same resized pictures go to Gemini and to
 *  Qwen, so <imageN> means the same picture to both — keep these equal to the RunPod graph's. */
export const SWAP_CANVAS_MEGAPIXELS = 1.4;
export const SWAP_REF_MEGAPIXELS = 1.0;

// ── Python-exact string helpers ──────────────────────────────────────────────────
/** Python's whitespace (str.isspace / re \s on str): JS trim() differs — it strips U+FEFF, and
 *  keeps U+001C–U+001F and U+0085, which Python strips. */
const PY_WS_CODES = new Set<number>([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
]);

/** Python's s.strip(). */
export function pyStrip(s: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && PY_WS_CODES.has(s.charCodeAt(a))) a++;
  while (b > a && PY_WS_CODES.has(s.charCodeAt(b - 1))) b--;
  return s.slice(a, b);
}

/** nodes.read_template's re.match(r"@prefix\s*\n(.*?)\n@end\s*\n", text, re.S), with Python's \s. */
const PREFIX_BLOCK_RE =
  /^@prefix[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]*\n([\s\S]*?)\n@end[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]*\n/;

/** nodes.read_template: a template's text → the @prefix block (glued verbatim in front of the LLM's
 *  output, so the LoRA trigger never depends on the LLM copying it) and the rest (the system
 *  prompt). No block → no prefix, the whole stripped text is the body. */
export function readTemplate(text: string): { prefix: string; body: string } {
  const t = pyStrip(text);
  const m = PREFIX_BLOCK_RE.exec(t);
  if (!m) return { prefix: "", body: t };
  return { prefix: pyStrip(m[1]), body: pyStrip(t.slice(m[0].length)) };
}

/** nodes.compose_system: the template body, plus — when there is a prefix — the fixed paragraph
 *  that shows the LLM the prefix it continues from; then the optional extra system prompt. */
export function composeSystem(template: string, userSystem = ""): { prefix: string; system: string } {
  const { prefix, body } = readTemplate(template);
  let tpl = body;
  if (prefix) {
    tpl +=
      "\n\nYour output is appended directly after this fixed text, which the editing model " +
      "reads first:\n\n" +
      prefix +
      "\n\nWrite only what follows it. Do not repeat or " +
      "paraphrase it, and do not contradict it.";
  }
  return { prefix, system: [tpl, pyStrip(userSystem)].filter((s) => s).join("\n\n") };
}

/** nodes.build_messages: each picture preceded by its <imageN> tag (the numbering
 *  TextEncodeQwenImage21 uses, so the LLM's references line up with Qwen's), then the line
 *  "Images, in order: <image1>, …." and a blank line before the task. No system message when the
 *  system prompt is empty. */
export function buildMessages(system: string, task: string, images: readonly { dataUrl: string }[]): ChatMessage[] {
  const user: ContentPart[] = [];
  images.forEach((img, i) => {
    user.push({ type: "text", text: `<image${i + 1}>` });
    user.push({ type: "image_url", image_url: { url: img.dataUrl } });
  });
  let prompt = task;
  if (images.length) {
    const tags = images.map((_, i) => `<image${i + 1}>`).join(", ");
    prompt = `Images, in order: ${tags}.\n\n${task}`;
  }
  user.push({ type: "text", text: prompt });
  const messages: ChatMessage[] = system ? [{ role: "system", content: system }] : [];
  messages.push({ role: "user", content: user });
  return messages;
}

/** OpenRouterChat.run's output: the prefix, one space, the (stripped) reply — or the reply alone. */
export function joinPrefix(prefix: string, reply: string): string {
  return prefix ? `${prefix} ${reply}` : reply;
}

/** Node 666 (StringConcatenate): delimiter.join([string_a, string_b]) = the appends, the empty
 *  delimiter, the writer's output — the prompt Qwen reads. */
export function assembleFinalPrompt(writerOutput: string): string {
  return SWAP_APPENDS + SWAP_DELIMITER + writerOutput;
}

// ── picture sizes (ported formulas; the golden checks them against PIL) ──────────
/** Python 3's round() for a positive float: half to even. */
function pyRound(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/** ComfyUI's scale_total_pixels (comfy_extras/nodes_post_processing.py @ f02c1452, the box's
 *  ComfyUI): total = int(MP·1024·1024), s = sqrt(total / (w·h)), round(w·s) × round(h·s). Up- or
 *  down-scales to that pixel count. */
export function scaleTotalPixelsSize(w: number, h: number, megapixels: number): [number, number] {
  const total = Math.trunc(megapixels * 1024 * 1024);
  const s = Math.sqrt(total / (w * h));
  return [Math.max(1, pyRound(w * s)), Math.max(1, pyRound(h * s))];
}

/** nodes._data_url's size: PIL Image.thumbnail((max, max)) when the long side is over max —
 *  only ever shrinks, keeps the aspect, and picks floor or ceil of the short side, whichever keeps
 *  the aspect closer (Pillow's preserve_aspect_ratio / round_aspect). */
export function thumbnailSize(w: number, h: number, maxSide: number): [number, number] {
  if (!maxSide || Math.max(w, h) <= maxSide) return [w, h];
  const roundAspect = (n: number, key: (v: number) => number) => {
    const lo = Math.floor(n);
    const hi = Math.ceil(n);
    return Math.max(key(lo) <= key(hi) ? lo : hi, 1); // Python min(): the first on a tie
  };
  const aspect = w / h;
  let x = maxSide;
  let y = maxSide;
  if (x / y >= aspect) x = roundAspect(y * aspect, (n) => Math.abs(aspect - n / y));
  else y = roundAspect(x / aspect, (n) => (n === 0 ? 0 : Math.abs(aspect - x / n)));
  return [x, y];
}

/** The size a picture of w×h (after EXIF orientation) is sent at, in a slot of `megapixels`. */
export function sentSize(w: number, h: number, megapixels: number): [number, number] {
  const [sw, sh] = scaleTotalPixelsSize(w, h, megapixels);
  return thumbnailSize(sw, sh, SWAP_IMAGE_MAX_SIDE);
}

// ── pictures ─────────────────────────────────────────────────────────────────────
/** A picture the caller has to change (not ours, unreadable, too big) — or storage trouble. */
class SwapInputError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const MAX_PICTURE_BYTES = 32 * 1024 * 1024; // = /api/upload/presign's image cap
const FETCH_TIMEOUT_MS = 30_000;
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** One of OUR storage files → its bytes (redirects refused, ≤ 32 MB). */
async function fetchOwnPicture(url: string, what: string): Promise<Buffer> {
  if (!isOwnStorageUrl(url)) throw new SwapInputError(`${what} must be one of your uploaded files.`, 400);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "image/*,*/*;q=0.8" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (e) {
    throw new SwapInputError(`${what} could not be fetched: ${e instanceof Error ? e.message : String(e)}`, 502);
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new SwapInputError(`${what} could not be fetched (HTTP ${res.status}).`, res.status < 500 ? 400 : 502);
  }
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_PICTURE_BYTES) {
    await res.body?.cancel().catch(() => {});
    throw new SwapInputError(`${what} is more than 32 MB.`, 400);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length) throw new SwapInputError(`${what} is empty.`, 400);
  if (bytes.length > MAX_PICTURE_BYTES) throw new SwapInputError(`${what} is more than 32 MB.`, 400);
  return bytes;
}

export type PreparedPicture = { dataUrl: string; width: number; height: number };

/** A picture's bytes → the PNG data URL the node sent, prepared as the golden graph did (see the
 *  header): pass 1 decodes like ComfyUI's LoadImage — EXIF orientation applied, alpha dropped
 *  (the RGB under it kept, as PIL's convert("RGB") does — a cut-out head stays on whatever its
 *  transparent pixels hold, black for Photoroom), the embedded ICC profile ignored, 8-bit sRGB
 *  bands; pass 2 resizes straight to the sent size (lanczos3) and encodes PNG. Two passes so the
 *  alpha is gone before the resize (libvips would premultiply it otherwise). First frame only. */
export async function preparePicture(bytes: Buffer, megapixels: number, what = "A picture"): Promise<PreparedPicture> {
  let decoded: { data: Buffer; info: { width: number; height: number; channels: number } };
  try {
    decoded = await sharp(bytes, { failOn: "none", autoOrient: true, ignoreIcc: true })
      .removeAlpha()
      .toColourspace("srgb")
      .raw({ depth: "uchar" })
      .toBuffer({ resolveWithObject: true });
  } catch (e) {
    throw new SwapInputError(`${what} could not be read as a picture (${e instanceof Error ? e.message : String(e)}).`, 400);
  }
  const { data, info } = decoded;
  if (info.channels !== 3 || !info.width || !info.height) {
    throw new SwapInputError(`${what} could not be read as an RGB picture (${info.channels} channels).`, 400);
  }
  const [width, height] = sentSize(info.width, info.height, megapixels);
  let img = sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } });
  if (width !== info.width || height !== info.height) {
    img = img.resize(width, height, { kernel: "lanczos3", fit: "fill" });
  }
  const png = await img.png().toBuffer();
  return { dataUrl: `data:image/png;base64,${png.toString("base64")}`, width, height };
}

// ── the call ─────────────────────────────────────────────────────────────────────
export type SwapPromptInput = {
  /** PK1 (2026-10-30): the acting user's own OpenRouter key — the caller resolves it (getActiveProviderKey); empty →
   *  { status: 428, error: "no_openrouter_key" } before anything is fetched */
  key: string;
  /** an absolute deadline (ms since the epoch) the writer must respect — the workflows' llm node passes its own;
   *  absent = the writer's own 112 s budget (2026-10-07 glue) */
  deadlineMs?: number;
  /** the LLM model id (the workflows' llm node may pick another; absent = SWAP_PROMPT_MODEL — 2026-10-07 glue) */
  model?: string;
  /** slot order = <image1>, <image2>, …: canvas, head (face), body, expressions, then the optional
   *  clothing and extra references. Own-storage URLs only; 1–10. */
  imageUrls: readonly string[];
  /** AR1: what each picture is, parallel to imageUrls (swapGraph.swapRefsOf's roles) — the instruction sheet follows
   *  them (src/lib/swap/sheet.ts); absent = today's standard order (canvas, head, body, expressions, the rest extra).
   *  EX1: a slot may carry the kind of her picture in it and an extra's label (kind ≠ slot, the extra lines). */
  roles?: readonly SheetItem[];
  /** the prompt box: the user's short task text, sent as-is (the node does not strip it); ≤ 2000 */
  task: string;
  /** per-slot resize target (MP); default 1.4 for <image1>, 1.0 for the rest (graph nodes
   *  619–622). Pass the RunPod graph's value when a slot is resized differently there. */
  megapixels?: readonly (number | undefined)[];
};

export type SwapPromptResult =
  | {
      ok: true;
      /** the node's output: the head_swap trigger + " " + Gemini's continuation */
      geminiOutput: string;
      /** what Qwen reads: SWAP_APPENDS + geminiOutput */
      prompt: string;
      /** real dollars for the call that answered (OpenRouter usage.cost; 0 when not reported) */
      usd: number;
      /** the model that served it */
      model: string;
    }
  | { ok: false; error: string; status: number; refused?: boolean };

// Time budget for a route with maxDuration = 120: the first call gets what is left of 112 s (at
// most 100 s); one retry, only on a transient failure and only when < 45 s have gone by, capped at
// 60 s — the house rule of src/lib/openrouter.ts.
const BUDGET_MS = 112_000;
const FIRST_CALL_MAX_MS = 100_000;
const RETRY_IF_UNDER_MS = 45_000;
const RETRY_MAX_MS = 60_000;
const MIN_CALL_MS = 10_000;

/** Pictures + task → the finished swap prompt (one Gemini call, one retry on transient trouble,
 *  never on a refusal). Never throws: every failure is { ok: false, error, status } — 400 a
 *  picture or input to change, 422 the model declined, 502 upstream, 428 no key given (PK1). */
export async function writeSwapPrompt(input: SwapPromptInput): Promise<SwapPromptResult> {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  try {
    const urls = input.imageUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > SWAP_MAX_IMAGES) {
      return { ok: false, error: `1 to ${SWAP_MAX_IMAGES} pictures are needed.`, status: 400 };
    }
    if (typeof input.task !== "string") return { ok: false, error: "task must be text.", status: 400 };
    if (input.task.length > SWAP_TASK_MAX) {
      return { ok: false, error: `The task is longer than ${SWAP_TASK_MAX} characters.`, status: 400 };
    }
    if (typeof input.key !== "string" || !input.key.trim()) return { ok: false, error: NO_OPENROUTER_KEY, status: 428 };
    const mps = urls.map((_, i) => {
      const mp = input.megapixels?.[i];
      return typeof mp === "number" && mp >= 0.05 && mp <= 4 ? mp : i === 0 ? SWAP_CANVAS_MEGAPIXELS : SWAP_REF_MEGAPIXELS;
    });

    const what = (i: number) => `Picture ${i + 1} (<image${i + 1}>)`;
    const foreign = urls.findIndex((u) => !isOwnStorageUrl(u));
    if (foreign >= 0) return { ok: false, error: `${what(foreign)} must be one of your uploaded files.`, status: 400 };
    // fetch in parallel (network-bound), prepare one at a time (a decoded original can be large)
    const bytes = await Promise.all(urls.map((u, i) => fetchOwnPicture(u, what(i))));
    const pictures: PreparedPicture[] = [];
    for (let i = 0; i < bytes.length; i++) pictures.push(await preparePicture(bytes[i], mps[i], what(i)));

    // AR1: the sheet for THESE pictures (the standard set = the template, byte for byte)
    const roles: SheetItem[] = input.roles && input.roles.length === urls.length
      ? [...input.roles]
      : urls.map((_, i): SheetRole => (["canvas", "head", "body", "expressions"] as const)[i] ?? "extra");
    let sheet = BFS_FULLBODY_TEMPLATE; // fewer than the photo and the face: the template as it is (as before AR1)
    if (roles.length >= 2) {
      try {
        sheet = sheetFor(BFS_FULLBODY_TEMPLATE, roles);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e), status: 400 };
      }
    }
    const { prefix, system } = composeSystem(sheet);
    const messages = buildMessages(system, input.task, pictures);
    const call = (timeoutMs: number) =>
      chatText({
        key: input.key,
        model: input.model ?? SWAP_PROMPT_MODEL,
        messages,
        temperature: SWAP_PROMPT_TEMPERATURE,
        maxTokens: SWAP_PROMPT_MAX_TOKENS,
        seed: SWAP_PROMPT_SEED,
        timeoutMs,
      });

    const left = () => (input.deadlineMs ? input.deadlineMs - Date.now() : BUDGET_MS - elapsed());
    let r = await call(Math.max(MIN_CALL_MS, Math.min(FIRST_CALL_MAX_MS, left())));
    if (!r.ok && !r.refused && r.transient && elapsed() < RETRY_IF_UNDER_MS) {
      await new Promise((res) => setTimeout(res, 2000));
      r = await call(Math.max(MIN_CALL_MS, Math.min(RETRY_MAX_MS, left())));
    }
    if (!r.ok) return { ok: false, error: r.error, status: r.status, ...(r.refused ? { refused: true } : {}) };

    const geminiOutput = joinPrefix(prefix, pyStrip(r.content));
    return { ok: true, geminiOutput, prompt: assembleFinalPrompt(geminiOutput), usd: r.usage.usd, model: r.usage.model };
  } catch (e) {
    if (e instanceof SwapInputError) return { ok: false, error: e.message, status: e.status };
    return { ok: false, error: e instanceof Error ? e.message : String(e), status: 500 };
  }
}
