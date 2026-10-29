// The ONE LLM transport (2026-09-24): every vision/text call — the swap prompt writer (chatText,
// 2026-09-29), the Wan 3.0 analysis and the carousel reading (chatJson) — goes through
// OpenRouter's OpenAI-compatible chat endpoint. (The image pipeline's bulk captions, studio
// "Describe → prompt" and carousel planner went on 2026-09-26; the Describe tab's describeImage
// went with the Describe page on 2026-10-06, Daniel's decision.) It replaced two providers: xAI
// (grok.ts, gone) and Atlas chat (Luna, gone). Model ids live in llm-models.ts; this file does not
// care which model a caller picks. The key (OPENROUTER_API_KEY) is server-only, never logged, and
// never reaches the browser.
//
// What carried over from grok.ts, because it was earned: every failure is typed — imageDl (the
// provider could not fetch a media URL we passed), transient (429 / 5xx / network / empty: worth
// one retry) and refused — and the first attempt is capped at 110 s to fit the routes'
// maxDuration=120. The retry is each caller's. The inline-image recovery (fetch the image
// ourselves, resend it as a data URL, one delayed retry under a 45 s budget) served only the
// Describe tab and went with it (2026-10-06).
// New here: real cost per call (OpenRouter returns usage.cost when asked) and a
// refusal guard — Gemini declines suggestive images more readily than Grok did,
// and a refusal must never be stored as a caption.

import { BRAND } from "@/lib/brand";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export function openrouterKeySet(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

// ── message shapes (OpenAI-compatible; video_url is OpenRouter's extension) ──
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "high" | "low" | "auto" } }
  | { type: "video_url"; video_url: { url: string } }
  /** a sound file, inline (OpenAI-compatible `input_audio`: the bytes as base64 — no data: prefix — and the format);
   *  the workflows' llm node sends it to a model that hears audio (2026-10-08, slice AD) */
  | { type: "input_audio"; input_audio: { data: string; format: "wav" | "mp3" } };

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
  /** sent as `seed` when given (the swap prompt writer sends 0, as its ComfyUI node did) */
  seed?: number;
  timeoutMs?: number;
};

type ChatUsage = {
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
  /** the provider could not fetch a media URL we passed (a caller may resend it inline) */
  imageDl?: boolean;
  /** 429 / 5xx / network / empty — worth exactly one retry */
  transient?: boolean;
  /** the model declined this input — never retry, never store */
  refused?: boolean;
};
type ChatResult = ChatOk | ChatErr;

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

/** The request body one chat completion sends, built from its args — exactly what goes on the wire (the key and the
 *  timeout are not in it). Exported (2026-10-07, the workflows' RAW llm node — Daniel: "we have to see every call exactly
 *  how it is") so a caller can store the literal request beside the answer; chat() builds its body here, so the two
 *  can never differ. Pure. */
export function chatBody(args: ChatArgs): Record<string, unknown> {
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
  if (args.seed !== undefined) body.seed = args.seed;
  return body;
}

/** One chat completion. Never throws; every failure is a typed ChatErr. */
async function chat(args: ChatArgs): Promise<ChatResult> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { ok: false, error: "OPENROUTER_API_KEY not set", status: 500 };

  const body = chatBody(args);

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": BRAND.appUrl,
        "X-Title": BRAND.name,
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

/** One plain-text chat completion for a caller that builds its own messages and owns its retry
 *  policy (the swap prompt writer, src/lib/swapPrompt.ts): no inline fallback, no retry here.
 *  Content with a missing usage block or an odd finish_reason (the swap golden run's reply came
 *  back "finish=error, 0 tokens" with its full text) is still a success; only no text, a
 *  content_filter / refusal, or an error envelope fails. `responseFormat` may be given (2026-10-07, the workflows' RAW
 *  llm node: it keeps the answer's raw text and parses it itself) — chat() sends it as chatJson does; the text comes
 *  back unparsed. */
export function chatText(args: ChatArgs): Promise<ChatOk | ChatErr> {
  return chat(args);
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
