// Custom-LoRA URL rules — shared by the studio generate path, the characters
// CRUD, and bulk batch start. The regex mirrors the guard the RunPod handler
// enforces server-side (public HF /resolve/ .safetensors only). checkHfLora
// adds the Phase K fail-fast probe: a HEAD request expecting 200 and
// content-length ≤ 2 GB, so a private/gated/oversized LoRA is rejected before
// any credits or GPU are spent.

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
  let res: Response;
  try {
    res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    return {
      ok: false,
      error: `LoRA URL unreachable: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      error: `LoRA repo is private or gated (HTTP ${res.status}) — bulk needs a public file`,
    };
  }
  if (!res.ok) {
    return { ok: false, error: `LoRA URL returned HTTP ${res.status}` };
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
