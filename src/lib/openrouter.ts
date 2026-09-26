// The ONE LLM transport (2026-09-24): every vision/text call — bulk captions,
// the studio "Describe → prompt", the Describe tab, the carousel planner and
// the Wan 3.0 analysis — goes through OpenRouter's OpenAI-compatible chat
// endpoint. It replaced two providers: xAI (grok.ts, gone) and Atlas chat
// (Luna, gone). Model ids live in llm-models.ts; this file does not care which
// model a caller picks. The key (OPENROUTER_API_KEY) is server-only, never
// logged, and never reaches the browser.
//
// What carried over from grok.ts, verbatim in spirit, because it was earned:
//   · a provider's own image fetcher can drop mid-transfer — on that class of
//     error we fetch the image ourselves and resend it inline as a data URL;
//   · one bounded retry on transient failures (429 / 5xx / network);
//   · a time budget that fits the routes' maxDuration=120: first attempt 110 s,
//     recovery only if <45 s have elapsed, second call capped at 60 s.
// New here: real cost per call (OpenRouter returns usage.cost when asked) and a
// refusal guard — Gemini declines suggestive images more readily than Grok did,
// and a refusal must never be stored as a caption.

import { MODELS } from "@/lib/llm-models";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export function openrouterKeySet(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

// ── message shapes (OpenAI-compatible; video_url is OpenRouter's extension) ──
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "high" | "low" | "auto" } }
  | { type: "video_url"; video_url: { url: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
};

export type JsonSchemaFormat = { name: string; schema: Record<string, unknown> };

export type ChatArgs = {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  /** strict structured output — OpenRouter `response_format: json_schema` */
  responseFormat?: JsonSchemaFormat;
  /** let the model think first (OpenRouter `reasoning: {enabled}`) */
  reasoning?: boolean;
  timeoutMs?: number;
};

export type ChatUsage = {
  /** real dollars for this call, from OpenRouter's usage.cost (0 when absent) */
  usd: number;
  promptTokens: number;
  completionTokens: number;
  /** the model that actually served it (OpenRouter may route variants) */
  model: string;
};

export type ChatOk = { ok: true; content: string; finishReason: string | null; usage: ChatUsage };
export type ChatErr = {
  ok: false;
  error: string;
  /** HTTP status for the route to return — 502 upstream, 422 refusal, 500 config */
  status: number;
  /** the provider could not fetch a media URL we passed — resend it inline */
  imageDl?: boolean;
  /** 429 / 5xx / network / empty — worth exactly one retry */
  transient?: boolean;
  /** the model declined this input — never retry, never store */
  refused?: boolean;
};
export type ChatResult = ChatOk | ChatErr;

type OpenRouterResponse = {
  model?: string;
  choices?: {
    finish_reason?: string | null;
    native_finish_reason?: string | null;
    message?: { content?: string | { type?: string; text?: string }[] | null; refusal?: string | null };
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { message?: string; code?: number | string };
};

// Provider-side media fetch failures arrive as prose whose wording differs per
// provider — match the idea, not one string.
const IMAGE_DL_RE =
  /image_download|image_fetch|failed to (?:download|fetch)|could not (?:download|fetch|load|retrieve)|unable to (?:download|fetch|load|retrieve)|error (?:fetching|downloading)|invalid (?:image|video) url|unsupported (?:image|url)/i;
// A refusal delivered as ordinary text. Checked on plain-text results only
// (a structured-output refusal fails the schema and surfaces as an error).
const REFUSAL_RE =
  /^\s*(?:I(?:['’]m| am)?\s+(?:sorry|can(?:no|')t|unable|not able)|Sorry,|I cannot|I can['’]t|As an AI)/i;
const SAFETY_RE = /content_filter|safety|blocked|prohibited/i;

// content is a string for every model we use; some return text parts.
function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (p && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : ""))
      .join("");
  }
  return "";
}

/** One chat completion. Never throws; every failure is a typed ChatErr. */
export async function chat(args: ChatArgs): Promise<ChatResult> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { ok: false, error: "OPENROUTER_API_KEY not set", status: 500 };

  const body: Record<string, unknown> = {
    model: args.model,
    messages: args.messages,
    temperature: args.temperature ?? 0.7,
    usage: { include: true }, // → usage.cost in the reply: real $, not an estimate
  };
  if (args.maxTokens) body.max_tokens = args.maxTokens;
  if (args.responseFormat) {
    body.response_format = {
      type: "json_schema",
      json_schema: { name: args.responseFormat.name, strict: true, schema: args.responseFormat.schema },
    };
  }
  if (args.reasoning) body.reasoning = { enabled: true };

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://www.realstagram.ai",
        "X-Title": "Realstagram",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(args.timeoutMs ?? 110_000),
    });
  } catch (e) {
    return {
      ok: false,
      error: `OpenRouter unreachable: ${e instanceof Error ? e.message : String(e)}`,
      status: 502,
      transient: true,
    };
  }

  const text = await res.text();
  let data: OpenRouterResponse | null = null;
  try {
    data = JSON.parse(text) as OpenRouterResponse;
  } catch {
    /* non-JSON envelope — handled as an error below */
  }

  // OpenRouter reports provider failures either as an HTTP error or as a 200
  // whose body carries `error` — treat both the same way.
  const providerError = data?.error;
  if (!res.ok || providerError || !data) {
    const message = String(providerError?.message ?? text.slice(0, 300));
    const code = res.ok ? Number(providerError?.code) || 502 : res.status;
    const refused = SAFETY_RE.test(message);
    return {
      ok: false,
      error: `${args.model} ${code}: ${message.slice(0, 300)}`,
      status: refused ? 422 : 502,
      imageDl: IMAGE_DL_RE.test(message),
      transient: !refused && (code === 429 || code >= 500),
      refused,
    };
  }

  const choice = data.choices?.[0];
  const content = extractText(choice?.message?.content).trim();
  const finishReason = choice?.finish_reason ?? choice?.native_finish_reason ?? null;
  const usage: ChatUsage = {
    usd: Number(data.usage?.cost ?? 0) || 0,
    promptTokens: Number(data.usage?.prompt_tokens ?? 0) || 0,
    completionTokens: Number(data.usage?.completion_tokens ?? 0) || 0,
    model: data.model ?? args.model,
  };

  if (finishReason === "content_filter" || choice?.message?.refusal) {
    return {
      ok: false,
      error: `${args.model} declined this input (${finishReason ?? "refusal"})`,
      status: 422,
      refused: true,
    };
  }
  if (!content) {
    return { ok: false, error: `empty response from ${args.model}`, status: 502, transient: true };
  }
  if (!args.responseFormat && REFUSAL_RE.test(content)) {
    return { ok: false, error: `${args.model} declined this input`, status: 422, refused: true };
  }
  return { ok: true, content, finishReason, usage };
}

export type JsonOk<T> = { ok: true; data: T; usage: ChatUsage };

/** A chat completion that must come back as JSON matching `responseFormat`. */
export async function chatJson<T>(
  args: Omit<ChatArgs, "responseFormat"> & { responseFormat: JsonSchemaFormat },
): Promise<JsonOk<T> | ChatErr> {
  const r = await chat(args);
  if (!r.ok) return r;
  const unfenced = r.content.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  try {
    return { ok: true, data: JSON.parse(unfenced) as T, usage: r.usage };
  } catch {
    return {
      ok: false,
      error: `${args.model} returned non-JSON despite json_schema${r.finishReason === "length" ? " (truncated)" : ""}`,
      status: 502,
      transient: true,
    };
  }
}

// ── vision helpers ────────────────────────────────────────────────────────────

const INLINE_MAX_BYTES = 15 * 1024 * 1024; // comfortably under provider caps

async function fetchAsDataUrl(imageUrl: string): Promise<string | null> {
  try {
    const res = await fetch(imageUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > INLINE_MAX_BYTES) return null;
    const mime = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Run a vision call on a public image URL with the earned recovery rules:
 *  inline the image ourselves when the provider can't fetch it, one delayed
 *  retry on transient trouble, never past the 120 s route budget. */
export async function visionWithInlineFallback(
  imageUrl: string,
  build: (url: string) => ChatArgs,
): Promise<ChatResult> {
  const startedAt = Date.now();
  const budgetLeft = () => Date.now() - startedAt < 45_000;
  let out = await chat(build(imageUrl));
  if (!out.ok && out.refused) return out; // a refusal is final — retrying won't change it
  if (!out.ok && out.imageDl && budgetLeft()) {
    const dataUrl = await fetchAsDataUrl(imageUrl);
    if (dataUrl) out = await chat({ ...build(dataUrl), timeoutMs: 60_000 });
  } else if (!out.ok && out.transient && budgetLeft()) {
    await new Promise((r) => setTimeout(r, 2000));
    out = await chat({ ...build(imageUrl), timeoutMs: 60_000 });
  }
  return out;
}

// ── the two caption products ──────────────────────────────────────────────────

// Verbatim from archive/docs/PHASE_K_BULK_GENERATION.md §2 (unchanged since the Grok days) —
// [INPUT CHARACTER FEATURES] is substituted with the run's `features`.
const CAPTION_SYSTEM_PROMPT = `You are a prompt generator for image-to-image generation using a trained character LoRA. Given a reference image, your job is to write a text-to-image prompt that recreates the SCENE — pose, setting, lighting, clothing, composition, camera style — while describing the subject only with a fixed set of core traits, since the character LoRA supplies the actual likeness.

Core Principles

Scene Is the Priority
Describe in detail: body pose and position, camera angle/distance and framing, environment/background, lighting, clothing (or lack of it), any props or objects, composition, and overall mood/style. This is where your effort goes — be precise and vivid.

Minimal Fixed Subject Description
For the subject, use ONLY this fixed description — do not expand on it or add anything else about her appearance:
[INPUT CHARACTER FEATURES], That's it. No further physical detail is needed — the LoRA handles everything else about how she looks.

Ignore the Actual Subject's Features
Do not describe or reference anything specific to the person in the reference image: her face, tattoos, piercings, scars, hairstyle, hair color/length/texture, ethnicity, age, or any other distinguishing feature. None of this should appear in your output — it would only fight against the LoRA.

Output Format
Output a single continuous prompt: a short block of comma-separated tags (pose, setting, lighting, clothing, camera/style, mood) followed by one flowing natural-language sentence describing the full scene, with the fixed subject description worked in naturally. No labels, no headers — just the prompt, ready to paste into generation.`;

export type CaptionResult =
  | { ok: true; caption: string; usd: number; model: string }
  | { ok: false; error: string; status: number; refused?: boolean };

function toCaption(r: ChatResult): CaptionResult {
  return r.ok
    ? { ok: true, caption: r.content, usd: r.usage.usd, model: r.usage.model }
    : { ok: false, error: r.error, status: r.status, refused: r.refused };
}

/** One vision call: a public image URL + the fixed subject `features` → the
 *  scene prompt (no trigger prefix — the caller prepends whatever it wants).
 *  Used by bulk captioning and the studio "Describe → prompt". */
export async function captionForCharacter(imageUrl: string, features: string): Promise<CaptionResult> {
  if (!openrouterKeySet()) return { ok: false, error: "OPENROUTER_API_KEY not set", status: 500 };
  const feats = features.trim();
  if (!feats) return { ok: false, error: "features required", status: 400 };
  if (!/^https:\/\//.test(imageUrl)) {
    return { ok: false, error: "a public https image URL is required", status: 400 };
  }
  return toCaption(
    await visionWithInlineFallback(imageUrl, (url) => ({
      model: MODELS.caption,
      temperature: 0.7,
      maxTokens: 4096,
      messages: [
        { role: "system", content: CAPTION_SYSTEM_PROMPT.replace("[INPUT CHARACTER FEATURES]", feats) },
        { role: "user", content: [{ type: "image_url", image_url: { url, detail: "high" } }] },
      ],
    })),
  );
}

/** General image → text for the Describe tab: the user's instruction drives
 *  the call directly — no character-LoRA framing. */
export async function describeImage(imageUrl: string, instruction: string): Promise<CaptionResult> {
  if (!openrouterKeySet()) return { ok: false, error: "OPENROUTER_API_KEY not set", status: 500 };
  if (!/^https:\/\//.test(imageUrl)) {
    return { ok: false, error: "a public https image URL is required", status: 400 };
  }
  return toCaption(
    await visionWithInlineFallback(imageUrl.trim(), (url) => ({
      model: MODELS.describe,
      temperature: 0.7,
      maxTokens: 4096,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: instruction.trim() || "Describe this image in detail." },
            { type: "image_url", image_url: { url, detail: "high" } },
          ],
        },
      ],
    })),
  );
}
