import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

// Size cap (default 2 GiB — Krea LoRAs run up to ~1.5 GB). Override via CUSTOM_LORA_MAX_BYTES.
const MAX_BYTES = Number(process.env.CUSTOM_LORA_MAX_BYTES) || 2_147_483_648;

// Public HuggingFace resolve URL for a .safetensors, restricted to injection-safe chars
// (no spaces/quotes/metachars) so it can be embedded in the remote shell command safely.
const HF_LORA_RE =
  /^https:\/\/huggingface\.co\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/resolve\/[A-Za-z0-9._-]+\/[A-Za-z0-9._/-]+\.safetensors$/;

// The box that runs ComfyUI (local bench only — the serverless handler downloads in-worker).
const BOX_SSH = process.env.BOX_SSH ?? "root@140.150.159.1";
const BOX_SSH_PORT = process.env.BOX_SSH_PORT ?? "29823";
const BOX_SSH_KEY = process.env.BOX_SSH_KEY ?? `${process.env.HOME}/.ssh/vastai_key`;
const BOX_LORA_DIR = process.env.BOX_LORA_DIR ?? "/workspace/ComfyUI/models/loras/_custom";

/**
 * Downloads a public HF LoRA onto the ComfyUI box and returns the lora_name to use
 * in a LoraLoaderModelOnly node (e.g. "_custom/Krea2-realism-V2.safetensors").
 * Throws (→ 400) on a bad URL or an oversize file. Cached: a repeat URL is instant.
 */
export async function fetchCustomLora(rawUrl: string): Promise<string> {
  const url = rawUrl.trim();
  if (!HF_LORA_RE.test(url)) {
    throw new Error("Custom LoRA must be a public huggingface.co /resolve/ .safetensors URL");
  }

  // Best-effort size guard before pulling (the box's --max-filesize is the hard cap).
  try {
    const head = await fetch(url, { method: "HEAD", redirect: "follow" });
    const len = Number(head.headers.get("x-linked-size") ?? head.headers.get("content-length") ?? 0);
    if (len && len > MAX_BYTES) {
      throw new Error(`Custom LoRA too large (${(len / 1e9).toFixed(2)} GB > ${(MAX_BYTES / 1e9).toFixed(1)} GB limit)`);
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Custom LoRA too large")) throw e;
    // HEAD failed (CORS/redirect quirk) — proceed; the box enforces the size cap.
  }

  const file = url.split("/").pop() as string; // safe: regex forbids quotes/metachars
  const remote =
    `mkdir -p ${BOX_LORA_DIR} && cd ${BOX_LORA_DIR} && ` +
    `if [ ! -f '${file}' ]; then curl -fsSL --max-filesize ${MAX_BYTES} -o '${file}.part' '${url}' && mv '${file}.part' '${file}'; fi && ` +
    `echo DL_OK`;

  try {
    const { stdout } = await exec(
      "ssh",
      ["-p", BOX_SSH_PORT, "-i", BOX_SSH_KEY, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15",
       "-o", "StrictHostKeyChecking=accept-new", BOX_SSH, remote],
      { timeout: 180_000, maxBuffer: 1 << 20 },
    );
    if (!stdout.includes("DL_OK")) throw new Error("download did not complete");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`Custom LoRA download failed on the box: ${msg.slice(0, 200)}`);
  }

  return `_custom/${file}`;
}
