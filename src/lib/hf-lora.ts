// Custom-LoRA URL rules — shared by the studio generate path, the characters
// CRUD, and bulk batch start. The regex mirrors the guard the RunPod handler
// enforces server-side (public HF /resolve/ .safetensors only). checkHfLora
// adds the Phase K fail-fast probe: reject a private/gated/missing/oversized
// LoRA before any credits or GPU are spent — but ONLY on a definitive answer.
// An unreachable Hugging Face fails OPEN (see below).

export const HF_LORA_RE =
  /^https:\/\/huggingface\.co\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/resolve\/[A-Za-z0-9._-]+\/[A-Za-z0-9._/-]+\.safetensors$/;

export const HF_LORA_URL_ERROR =
  "custom LoRA must be a public huggingface.co /resolve/ .safetensors URL";

export const MAX_LORA_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

export type HfLoraCheck =
  | { ok: true; bytes: number | null }
  | { ok: false; error: string };

export async function checkHfLora(url: string): Promise<HfLoraCheck> {
  if (!HF_LORA_RE.test(url)) {
    return { ok: false, error: HF_LORA_URL_ERROR };
  }
  // This probe is a fail-fast OPTIMIZATION, not a security boundary — the
  // regex above and the worker's own public-HF rule are the guards. So an
  // unreachable Hugging Face must never read as "your LoRA is invalid":
  // during HF's 2026-08-08 CDN degradation this probe 400'd every faceswap
  // submit from Vercel's IPs while home connections worked, and it gates bulk
  // starts, character saves and WAN video too. Definitive answers (private/
  // gated/missing/oversized) reject; transient or ambiguous ones (network
  // error, timeout, 429, 5xx) retry once and then fail OPEN — worst case a
  // genuinely dead LoRA costs one failed generation that auto-refunds, the
  // same risk i2i has always taken by not probing at all.
  let lastFailure = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "HEAD",
        redirect: "follow",
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      lastFailure = e instanceof Error ? e.message : String(e);
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        error: `LoRA repo is private or gated (HTTP ${res.status}) — a public file is required`,
      };
    }
    if (res.status === 404 || res.status === 410) {
      return { ok: false, error: `LoRA URL returned HTTP ${res.status}` };
    }
    if (!res.ok) {
      lastFailure = `HTTP ${res.status}`;
      continue;
    }
    const len = Number(res.headers.get("content-length"));
    if (Number.isFinite(len) && len > 0) {
      if (len > MAX_LORA_BYTES) {
        return {
          ok: false,
          error: `LoRA is ${(len / 1024 ** 3).toFixed(2)} GB — the 2 GB limit protects worker cold-start`,
        };
      }
      return { ok: true, bytes: len };
    }
    return { ok: true, bytes: null };
  }
  console.warn(`checkHfLora: could not verify ${url} (${lastFailure}) — allowing through unverified`);
  return { ok: true, bytes: null };
}
