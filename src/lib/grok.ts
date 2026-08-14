// Shared Grok (xAI) captioner for the character-aware i2i prompt — used by both
// bulk (src/app/api/bulk/caption) and the studio i2i describe
// (src/app/api/i2i/describe). One source of truth for the system prompt and the
// call, so the two paths can never drift. Grok only; the key (GROK_API) is
// server-only. Captions cost no credits and touch no GPU.

const XAI_URL = "https://api.x.ai/v1/chat/completions";
const MODEL = "grok-4.6";

// Verbatim from PHASE_K_BULK_GENERATION.md §2 — [INPUT CHARACTER FEATURES] is
// substituted with the run's `features`.
const SYSTEM_PROMPT = `You are a prompt generator for image-to-image generation using a trained character LoRA. Given a reference image, your job is to write a text-to-image prompt that recreates the SCENE — pose, setting, lighting, clothing, composition, camera style — while describing the subject only with a fixed set of core traits, since the character LoRA supplies the actual likeness.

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

export function grokKeySet(): boolean {
  return Boolean(process.env.GROK_API);
}

export type GrokCaption =
  | { ok: true; caption: string }
  | { ok: false; error: string; status: number };

// xAI downloads the image itself from the URL we pass, and its fetcher
// sometimes drops mid-transfer (a 400 image_download_interrupted took out half
// a bulk batch on 2026-08-14). On that class of error we fetch the image
// ourselves and resend it inline as a data URL — one extra round trip, and
// their fetcher is out of the loop. Other transient failures (429/5xx/network)
// get one bounded retry. grok-4.6 can think for well over a minute on a
// vision call under load (Daniel, 2026-08-14: raise it to ~2min), so callers
// run behind maxDuration=120 routes; recovery only starts if <45s have
// elapsed and the second call is capped at 60s: worst case ≈ 45 + 10 + 60 =
// 115s, and a full slow first attempt (110s) still returns inside the budget.
const IMAGE_DL_RE = /image_download|image_fetch|failed to download/i;
const INLINE_MAX_BYTES = 15 * 1024 * 1024; // xAI's own cap is 20MiB

type PostOut =
  | { ok: true; caption: string }
  | { ok: false; error: string; status: number; imageDl?: boolean; transient?: boolean };

async function postVision(
  key: string,
  messages: unknown[],
  timeoutMs = 110_000,
): Promise<PostOut> {
  let res: Response;
  try {
    res = await fetch(XAI_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4096,
        temperature: 0.7,
        messages,
      }),
    });
  } catch (e) {
    return {
      ok: false,
      error: `xAI unreachable: ${e instanceof Error ? e.message : String(e)}`,
      status: 502,
      transient: true,
    };
  }
  if (!res.ok) {
    const detail = await res.text();
    return {
      ok: false,
      error: `xAI ${res.status}: ${detail.slice(0, 300)}`,
      status: 502,
      imageDl: IMAGE_DL_RE.test(detail),
      transient: res.status === 429 || res.status >= 500,
    };
  }
  const data = await res.json();
  const caption: string | undefined = data?.choices?.[0]?.message?.content?.trim();
  if (!caption) return { ok: false, error: "empty response from xAI", status: 502 };
  return { ok: true, caption };
}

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

async function visionWithInlineFallback(
  key: string,
  imageUrl: string,
  build: (url: string) => unknown[],
): Promise<GrokCaption> {
  const startedAt = Date.now();
  const budgetLeft = () => Date.now() - startedAt < 45_000;
  let out = await postVision(key, build(imageUrl));
  if (!out.ok && out.imageDl && budgetLeft()) {
    const dataUrl = await fetchAsDataUrl(imageUrl);
    if (dataUrl) out = await postVision(key, build(dataUrl), 60_000);
  } else if (!out.ok && out.transient && budgetLeft()) {
    await new Promise((r) => setTimeout(r, 2000));
    out = await postVision(key, build(imageUrl), 60_000);
  }
  return out.ok ? out : { ok: false, error: out.error, status: out.status };
}

// General image→text for the /describe tab (Phase A): the user's instruction
// drives the call directly — unlike grokCaption there is no character-LoRA
// framing. Same model, same key, no credits.
export async function grokDescribe(
  imageUrl: string,
  instruction: string,
): Promise<GrokCaption> {
  const key = process.env.GROK_API;
  if (!key) return { ok: false, error: "GROK_API not set", status: 500 };
  if (!/^https:\/\//.test(imageUrl)) {
    return { ok: false, error: "a public https image URL is required", status: 400 };
  }
  return visionWithInlineFallback(key, imageUrl.trim(), (url) => [
    {
      role: "user",
      content: [
        { type: "text", text: instruction.trim() || "Describe this image in detail." },
        { type: "image_url", image_url: { url, detail: "high" } },
      ],
    },
  ]);
}

// One Grok vision call: a public image URL + the fixed subject `features` →
// the scene prompt (no trigger prefix — the caller prepends whatever it wants).
export async function grokCaption(
  imageUrl: string,
  features: string,
): Promise<GrokCaption> {
  const key = process.env.GROK_API;
  if (!key) return { ok: false, error: "GROK_API not set", status: 500 };
  const feats = features.trim();
  if (!feats) return { ok: false, error: "features required", status: 400 };
  if (!/^https:\/\//.test(imageUrl)) {
    return { ok: false, error: "a public https image URL is required", status: 400 };
  }
  return visionWithInlineFallback(key, imageUrl, (url) => [
    {
      role: "system",
      content: SYSTEM_PROMPT.replace("[INPUT CHARACTER FEATURES]", feats),
    },
    {
      role: "user",
      content: [
        {
          type: "image_url",
          // Public URL (R2) on the first try — no base64 unless xAI's
          // fetcher fails to pull it.
          image_url: { url, detail: "high" },
        },
      ],
    },
  ]);
}
