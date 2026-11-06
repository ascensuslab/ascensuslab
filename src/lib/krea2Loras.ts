// The Krea 2 worker's identity LoRAs (K2, 2026-11-06 — opus5-changes/2026-11-06-krea2/PLAN.md decisions 7–8) — PURE,
// CLIENT-SAFE: no Node built-ins, no Supabase. Daniel, 2026-11-06: "only the character LoRAs that are available" → the LoRAs
// are BAKED into the worker's image (diobrando0/krea2-worker) and picked BY NAME — never a link, never a download at run
// time. A character carries one of these ids in characters.lora_name (supabase/phase-cf-character-lora.sql), with her
// strength (0–2, null = 1) and her trigger word (null = the LoRA's own); null = Krea 2 is not available for her.
// K2c (Daniel, 2026-11-06: "for now only the latest anna and katsu loras are good"): TWO, both from Daniel's own Hugging Face —
// anna_lush = AI-MODELS/annalush_krea2_v2_2026-10-26, step 4000 · katzu = AI-MODELS/katzu_krea2_v1_2026-11-02, step 4000 (this
// week's training; its trigger is "katzu"). Aria and elena/valentine have none for now (Krea 2 is not offered for them).
// The worker repo's workflow/loras.json mirrors this list (K3's golden pins the two equal). A new LoRA = one more entry
// here AND a thin rebuild of the image — never one without the other.

export const KREA2_LORAS = [
  { id: "anna_lush", file: "krea/anna_lush.safetensors", trigger: "anna lush", name: "Anna Lush" },
  { id: "katzu", file: "krea/katzu.safetensors", trigger: "katzu", name: "Katzu" },
] as const;

export type Krea2Lora = (typeof KREA2_LORAS)[number];
export type Krea2LoraId = Krea2Lora["id"];

/** the baked ids, in the list's order */
export const KREA2_LORA_IDS: readonly Krea2LoraId[] = KREA2_LORAS.map((l) => l.id);

/** a value is one of the baked ids (exactly — no case folding: the column's check is lower-case) */
export const isKrea2LoraId = (v: unknown): v is Krea2LoraId => typeof v === "string" && (KREA2_LORA_IDS as readonly string[]).includes(v);

/** the baked LoRA of an id, else null */
export function krea2LoraOf(id: unknown): Krea2Lora | null {
  return isKrea2LoraId(id) ? (KREA2_LORAS.find((l) => l.id === id) ?? null) : null;
}

/** her strength (strength_model) when none is stored */
export const KREA2_LORA_STRENGTH_DEFAULT = 1;
export const KREA2_LORA_STRENGTH_MIN = 0;
export const KREA2_LORA_STRENGTH_MAX = 2;
/** her trigger word's length (the phase-cf check) */
export const KREA2_LORA_TRIGGER_MAX = 200;

/** the words (the page's toasts, the route's 400 / 403, the MCP's refusals) */
export const KREA2_LORA_WORDS = {
  /** a name that is not one of the baked ids */
  unknown: "That LoRA is not in the image.",
  badShape: "lora must be { name, strength?, trigger? } or null.",
  badStrength: `The LoRA's strength is a number from ${KREA2_LORA_STRENGTH_MIN} to ${KREA2_LORA_STRENGTH_MAX}.`,
  badTrigger: `The trigger word is 1 to ${KREA2_LORA_TRIGGER_MAX} characters on one line.`,
} as const;
// Who may set it: any active seat — an ordinary character edit, like her name (Fable, 2026-11-06: the LoRAs are baked and picked by
// name, so the keys' owners-only reason does not apply; Daniel's own seat in the team is a member).

/** her LoRA as stored: the three columns (all null = none) */
export type LoraColumns = { lora_name: string | null; lora_strength: number | null; lora_trigger: string | null };

/** The PATCH body's / the MCP's `lora` → the three columns to write, or why not. Absent → undefined (unchanged); null → all
 *  three cleared; { name, strength?, trigger? } → name one of KREA2_LORA_IDS, strength 0–2 (absent / null = 1), trigger 1–200
 *  characters on one line, trimmed (absent / null / blank = the LoRA's own trigger). */
export function readLora(v: unknown): { lora?: LoraColumns } | { error: string } {
  if (v === undefined) return {};
  if (v === null) return { lora: { lora_name: null, lora_strength: null, lora_trigger: null } };
  if (typeof v !== "object" || Array.isArray(v)) return { error: KREA2_LORA_WORDS.badShape };
  const o = v as Record<string, unknown>;
  const lora = krea2LoraOf(o.name);
  if (!lora) return { error: KREA2_LORA_WORDS.unknown };
  let strength: number = KREA2_LORA_STRENGTH_DEFAULT;
  if (o.strength !== undefined && o.strength !== null) {
    const n = o.strength;
    if (typeof n !== "number" || !Number.isFinite(n) || n < KREA2_LORA_STRENGTH_MIN || n > KREA2_LORA_STRENGTH_MAX) return { error: KREA2_LORA_WORDS.badStrength };
    strength = n;
  }
  let trigger: string = lora.trigger;
  if (o.trigger !== undefined && o.trigger !== null) {
    if (typeof o.trigger !== "string") return { error: KREA2_LORA_WORDS.badTrigger };
    const t = o.trigger.trim();
    if (t.length > KREA2_LORA_TRIGGER_MAX || /[\r\n]/.test(t)) return { error: KREA2_LORA_WORDS.badTrigger };
    if (t) trigger = t;
  }
  return { lora: { lora_name: lora.id, lora_strength: strength, lora_trigger: trigger } };
}
