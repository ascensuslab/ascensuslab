// Krea 2 character LoRA configuration — CLIENT-SAFE & PURE.
// Stored under `characters.settings.krea2` (zero schema migration).
// Enforces the exact same Hugging Face `/resolve/.../*.safetensors` URL rules as the RunPod worker
// (krea2-worker/handler.py validate_hf_lora_url) so bad links are caught in the browser before a job runs.

export const KREA2_MAX_LORAS = 8;
export const KREA2_STRENGTH_MIN = -5;
export const KREA2_STRENGTH_MAX = 5;
export const KREA2_DEFAULT_STRENGTH = 1;
export const KREA2_TRIGGER_MAX = 120;
export const KREA2_DETAILS_MAX = 1000;

export type Krea2Lora = {
  /** canonical https://huggingface.co/<owner>/<repo>/resolve/<rev>/<path>.safetensors URL */
  url: string;
  /** model LoRA strength (-5..5, default 1) */
  strength: number;
};

export type Krea2CharacterConfig = {
  /** trigger word prepended to the prompt, e.g. "aria,", "elena,", "ariaof,", "anna lush," */
  trigger: string;
  /** ordered chain of 1..8 Hugging Face LoRAs (applied after turbo 0.7 -> snofs 1.4 -> bypass) */
  loras: Krea2Lora[];
  /** optional mandatory character details injected into Krea 2's Qwen3.8 Flash metaprompt (e.g. bust/figure/hair) */
  details?: string;
};

/** Known verified Hugging Face checkpoints in diobrando0/AI-MODELS/krea2-final (quick-pick presets). */
export const KREA2_KNOWN_LORAS: readonly { id: string; name: string; trigger: string; url: string }[] = [
  {
    id: "aria_3500",
    name: "Aria · step 3500",
    trigger: "aria,",
    url: "https://huggingface.co/diobrando0/AI-MODELS/resolve/main/krea2-final/aria_krea2_step3500.safetensors",
  },
  {
    id: "elena_3750",
    name: "Elena / Valentine · step 3750",
    trigger: "elena,",
    url: "https://huggingface.co/diobrando0/AI-MODELS/resolve/main/krea2-final/elena_krea2_step3750.safetensors",
  },
  {
    id: "katzu_3750",
    name: "Katzu (Aug 14) · step 3750",
    trigger: "ariaof,",
    url: "https://huggingface.co/diobrando0/AI-MODELS/resolve/main/krea2-final/katzu_krea2_aug14_step3750.safetensors",
  },
  {
    id: "katzu_3500",
    name: "Katzu (Aug 14) · step 3500",
    trigger: "ariaof,",
    url: "https://huggingface.co/diobrando0/AI-MODELS/resolve/main/krea2-final/katzu_krea2_aug14_step3500.safetensors",
  },
  {
    id: "anna_lush_4000",
    name: "Anna Lush v2 · step 4000",
    trigger: "anna lush,",
    url: "https://huggingface.co/diobrando0/AI-MODELS/resolve/main/krea2-final/anna_lush_krea2_v2_step4000.safetensors",
  },
  {
    id: "isabelle_4000",
    name: "Isabelle · step 4000",
    trigger: "isabelle,",
    url: "https://huggingface.co/diobrando0/AI-MODELS/resolve/main/krea2-final/isabelle_krea2_step4000.safetensors",
  },
];

const HF_HOSTS = new Set(["huggingface.co", "hf.co"]);
const HF_LORA_PATH_RE =
  /^\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/resolve\/[A-Za-z0-9._-]+\/(?:[A-Za-z0-9._+()%-]+\/)*[A-Za-z0-9._+()%-]+\.safetensors$/;

/** Convert a pasted HF `/blob/` link to `/resolve/` (used by a 1-click helper button in the UI). */
export function blobToResolveUrl(raw: string): string | null {
  const s = raw.trim();
  if (!/^https:\/\/(?:huggingface\.co|hf\.co)\/[^/]+\/[^/]+\/blob\//i.test(s)) return null;
  return s.replace(/\/blob\//i, "/resolve/");
}

/** Validate a Hugging Face LoRA URL. Returns canonical https://huggingface.co/... URL or an error message. */
export function validateKrea2LoraUrl(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, error: "LoRA URL is empty." };
  }
  const s = raw.trim();
  if (/[\x00-\x1f\x7f]/.test(s)) return { ok: false, error: "LoRA URL contains control characters." };

  let parsed: URL;
  try {
    parsed = new URL(s);
  } catch {
    return { ok: false, error: "LoRA URL is not a valid URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "LoRA URL must start with https://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "LoRA URL must not include credentials." };
  }
  if (parsed.port) {
    return { ok: false, error: "LoRA URL must not include a custom port." };
  }
  const host = parsed.hostname.toLowerCase();
  if (!HF_HOSTS.has(host)) {
    return { ok: false, error: `Host "${host}" is not allowed — only huggingface.co / hf.co links are accepted.` };
  }
  if (parsed.hash) {
    return { ok: false, error: "LoRA URL must not contain a #fragment." };
  }
  if (parsed.search) {
    const keys = [...parsed.searchParams.keys()];
    const dl = parsed.searchParams.get("download");
    if (keys.length !== 1 || keys[0] !== "download" || (dl !== "true" && dl !== "1")) {
      return { ok: false, error: "LoRA URL query string is not allowed (only ?download=true is accepted)." };
    }
  }

  const path = parsed.pathname;
  const lower = path.toLowerCase();
  if (path.includes("\\") || path.includes("//") || lower.includes("%2f") || lower.includes("%5c") || lower.includes("%00")) {
    return { ok: false, error: "LoRA URL path contains invalid separators." };
  }
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return { ok: false, error: "LoRA URL has malformed percent-encoding." };
  }
  if (decoded.includes("\\") || decoded.includes("\x00")) {
    return { ok: false, error: "LoRA URL path contains forbidden characters." };
  }
  const segs = path.split("/").filter(Boolean).map((seg) => decodeURIComponent(seg));
  if (segs.some((seg) => seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\"))) {
    return { ok: false, error: "LoRA URL path traversal is not allowed." };
  }
  if (segs[2] === "blob") {
    return { ok: false, error: "Use a Hugging Face /resolve/ link, not /blob/ (replace /blob/ with /resolve/)." };
  }
  if (!HF_LORA_PATH_RE.test(path)) {
    return {
      ok: false,
      error: "Expected https://huggingface.co/<owner>/<repo>/resolve/<rev>/<file>.safetensors.",
    };
  }
  return { ok: true, url: `https://huggingface.co${path}` };
}

/** Readable short label for a LoRA URL (known preset name, else filename without .safetensors). */
export function loraLabelOf(url: string): string {
  const known = KREA2_KNOWN_LORAS.find((k) => k.url === url);
  if (known) return known.name;
  try {
    const leaf = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
    return leaf.replace(/\.safetensors$/i, "") || url;
  } catch {
    return url;
  }
}

/** Normalize a trigger word cleanly (trims whitespace; preserves trailing comma if present). */
export function cleanTrigger(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, KREA2_TRIGGER_MAX) : "";
}

/** Normalize optional Krea 2 prompt character details. */
export function cleanKrea2Details(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, KREA2_DETAILS_MAX) : "";
}

/** Validate a Krea 2 LoRA list. */
export function checkKrea2Loras(raw: unknown): { ok: true; loras: Krea2Lora[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "LoRAs must be a list." };
  if (raw.length > KREA2_MAX_LORAS) return { ok: false, error: `At most ${KREA2_MAX_LORAS} chained LoRAs.` };
  const out: Krea2Lora[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `LoRA #${i + 1} must be an object with url and strength.` };
    }
    const o = item as Record<string, unknown>;
    const v = validateKrea2LoraUrl(o.url);
    if (!v.ok) return { ok: false, error: `LoRA #${i + 1}: ${v.error}` };
    const s = o.strength === undefined || o.strength === null ? KREA2_DEFAULT_STRENGTH : Number(o.strength);
    if (!Number.isFinite(s) || s < KREA2_STRENGTH_MIN || s > KREA2_STRENGTH_MAX) {
      return {
        ok: false,
        error: `LoRA #${i + 1}: strength must be between ${KREA2_STRENGTH_MIN} and ${KREA2_STRENGTH_MAX}.`,
      };
    }
    out.push({ url: v.url, strength: Math.round(s * 100) / 100 });
  }
  return { ok: true, loras: out };
}

/** Validate a full Krea2CharacterConfig before saving to characters.settings.krea2. Empty config -> null (cleared). */
export function checkKrea2Config(
  raw: unknown,
): { ok: true; config: Krea2CharacterConfig | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) return { ok: true, config: null };
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Krea 2 settings must be an object." };
  }
  const o = raw as Record<string, unknown>;
  const trigger = cleanTrigger(o.trigger);
  const details = cleanKrea2Details(o.details);
  const rawLoras = Array.isArray(o.loras) ? o.loras : [];
  if (!trigger && !details && rawLoras.length === 0) return { ok: true, config: null };
  const checked = checkKrea2Loras(rawLoras);
  if (!checked.ok) return checked;
  return { ok: true, config: { trigger, loras: checked.loras, ...(details ? { details } : {}) } };
}

/** Lenient reader for stored characters.settings.krea2 JSONB. Returns null when absent or empty. */
export function readKrea2Config(raw: unknown): Krea2CharacterConfig | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const trigger = cleanTrigger(o.trigger);
  const details = cleanKrea2Details(o.details);
  const rawLoras = Array.isArray(o.loras) ? o.loras : [];
  const loras: Krea2Lora[] = [];
  for (const item of rawLoras) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const x = item as Record<string, unknown>;
    const v = validateKrea2LoraUrl(x.url);
    if (!v.ok) continue;
    const s = typeof x.strength === "number" && Number.isFinite(x.strength) ? x.strength : KREA2_DEFAULT_STRENGTH;
    const clamped = Math.max(KREA2_STRENGTH_MIN, Math.min(KREA2_STRENGTH_MAX, Math.round(s * 100) / 100));
    loras.push({ url: v.url, strength: clamped });
    if (loras.length >= KREA2_MAX_LORAS) break;
  }
  if (!trigger && !details && loras.length === 0) return null;
  return { trigger, loras, ...(details ? { details } : {}) };
}
