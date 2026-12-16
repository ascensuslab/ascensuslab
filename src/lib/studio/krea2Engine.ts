// Krea 2 i2i in the Image Studio (K2, 2026-12-06) — CLIENT-SAFE & PURE.
// Self-hosted Krea 2 raw bf16 i2i on RunPod RTX 5090 with dynamic Hugging Face LoRA chaining.
// Reads her predefined LoRAs + trigger word from characters.settings.krea2 (set on the Character page),
// uses her full-body reference (slot 08) for off-GPU Qwen3.8 Flash auto-prompting, and supports
// optional manual prompt override, stop-before-generating, per-run extra chained LoRAs, and denoise/steps/cfg/MP overrides.

import type { CharacterWithAssets } from "@/lib/characters";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import type { ProviderId } from "@/lib/providers";
import { KREA2_MAX_TAKES } from "@/lib/krea2/definition";
import { KREA2_DEFAULTS, KREA2_LIMITS, estKrea2Usd } from "@/lib/krea2/constants";
import { timesLine, type PriceLine } from "@/lib/studio/priceLines";
import {
  KREA2_MAX_LORAS,
  checkKrea2Loras,
  cleanTrigger,
  readKrea2Config,
  type Krea2CharacterConfig,
  type Krea2Lora,
} from "@/lib/krea2/loras";
import {
  KREA2_READER_DEFAULT,
  KREA2_READER_NAME,
  KREA2_READER_USD,
  krea2MetapromptFor,
  type Krea2LookHint,
} from "@/lib/krea2/template";
import { SWAP_STOP_AFTER, type SwapReuse, type SwapStampPart } from "@/lib/studio/characterSwap";
import type { StudioPic, StudioStamp, StudioValue } from "@/lib/studio/play";

export const KREA2_ENGINE = "custom:krea2";
export const KREA2_NAME = "Krea 2";
export const isKrea2Engine = (id: string | null | undefined): boolean => id === KREA2_ENGINE;

export const KREA2_WORDS = {
  tag: "Self-hosted Krea 2 i2i · dynamic LoRAs",
  pane: "Drop one or more photos to recreate. Qwen3.8 Flash writes the prompt off-GPU from the photo + her reference, then your RunPod RTX 5090 runs Krea 2 raw bf16 with her predefined Hugging Face LoRAs (plus any extra chained LoRAs in Settings).",
  empty: "Pick a character with Krea 2 LoRAs, drop a photo in the bar, then Generate.",
} as const;

export type Krea2Settings = {
  /** pause after OpenRouter writes the prompt so you can inspect/edit before running on RTX 5090 */
  stop: boolean;
  /** skip OpenRouter auto-prompting and send manualPrompt directly */
  useManualPrompt: boolean;
  manualPrompt: string;
  /** OpenRouter describe model ("" = KREA2_READER_DEFAULT = qwen/qwen3.8-flash) */
  reader: string;
  denoise: number;
  steps: number;
  cfg: number;
  megapixels: number;
  /** optional extra Hugging Face LoRAs chained AFTER her character LoRAs for this run */
  extraLoras: Krea2Lora[];
  /** optional override for her character LoRA strength multiplier (null = use character's saved strength) */
  charStrength: number | null;
};

export const KREA2_SETTINGS_DEFAULTS: Krea2Settings = {
  stop: false,
  useManualPrompt: false,
  manualPrompt: "",
  reader: "",
  denoise: KREA2_DEFAULTS.denoise,
  steps: KREA2_DEFAULTS.steps,
  cfg: KREA2_DEFAULTS.cfg,
  megapixels: KREA2_DEFAULTS.megapixels,
  extraLoras: [],
  charStrength: null,
};

const MODEL_ID_RE = /^[\w.~-]+\/[\w.:/~-]{1,150}$/;
const clampNum = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};

/** Parse extra LoRAs serialized in Studio draft settings ("url<TAB>strength" per line). */
function parseExtraLoras(raw: unknown): Krea2Lora[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const items: Krea2Lora[] = [];
  for (const line of raw.split("\n")) {
    const [url, sRaw] = line.split("\t");
    if (!url?.trim()) continue;
    const strength = sRaw !== undefined && sRaw.trim() !== "" && Number.isFinite(Number(sRaw)) ? Number(sRaw) : 1;
    items.push({ url: url.trim(), strength });
  }
  const checked = checkKrea2Loras(items);
  return checked.ok ? checked.loras : items.slice(0, KREA2_MAX_LORAS);
}

export function readKrea2Settings(v: Record<string, StudioValue> | undefined): Krea2Settings {
  const r = typeof v?.reader === "string" && v.reader !== KREA2_READER_DEFAULT && MODEL_ID_RE.test(v.reader) ? v.reader : "";
  const cs = typeof v?.charStrength === "number" && Number.isFinite(v.charStrength) ? v.charStrength : null;
  return {
    stop: v?.stop === true,
    useManualPrompt: v?.useManualPrompt === true,
    manualPrompt: typeof v?.manualPrompt === "string" ? v.manualPrompt : "",
    reader: r,
    denoise: Math.round(clampNum(v?.denoise, KREA2_LIMITS.denoise.min, KREA2_LIMITS.denoise.max, KREA2_DEFAULTS.denoise) * 100) / 100,
    steps: Math.round(clampNum(v?.steps, KREA2_LIMITS.steps.min, KREA2_LIMITS.steps.max, KREA2_DEFAULTS.steps)),
    cfg: Math.round(clampNum(v?.cfg, KREA2_LIMITS.cfg.min, KREA2_LIMITS.cfg.max, KREA2_DEFAULTS.cfg) * 10) / 10,
    megapixels: Math.round(clampNum(v?.megapixels, KREA2_LIMITS.megapixels.min, KREA2_LIMITS.megapixels.max, KREA2_DEFAULTS.megapixels) * 100) / 100,
    extraLoras: parseExtraLoras(v?.extraLoras),
    charStrength: cs,
  };
}

export function krea2SettingsValue(s: Krea2Settings): Record<string, StudioValue> {
  return {
    stop: s.stop,
    useManualPrompt: s.useManualPrompt,
    ...(s.manualPrompt ? { manualPrompt: s.manualPrompt } : {}),
    ...(s.reader ? { reader: s.reader } : {}),
    denoise: s.denoise,
    steps: s.steps,
    cfg: s.cfg,
    megapixels: s.megapixels,
    ...(s.extraLoras.length
      ? { extraLoras: s.extraLoras.map((l) => `${l.url}\t${l.strength}`).join("\n") }
      : {}),
    ...(s.charStrength !== null ? { charStrength: s.charStrength } : {}),
  };
}

/** Pick her best reference picture for Image 2 (hair + figure) of the Krea 2 metaprompt:
 *  Slot 08 (body ★), else first body, else Slot 01 (face ★), else first face, else any asset. Pure. */
export function krea2CharRefOf(c: CharacterWithAssets | null | undefined): { url: string; label: string } | null {
  if (!c) return null;
  const pick = (list: readonly { url: string; is_default?: boolean; slot?: number | null; label?: string | null }[], fallbackLabel: string) => {
    const def = list.find((a) => a.is_default) ?? list[0];
    return def ? { url: def.url, label: def.label || fallbackLabel } : null;
  };
  return (
    pick(c.assets.body ?? [], "Her body ref") ??
    pick(c.assets.face ?? [], "Her face ref") ??
    pick(c.assets.extra ?? [], "Her ref") ??
    null
  );
}

/** Resolve the character's saved Krea 2 LoRAs + any per-run extra chained LoRAs. Pure. */
export function effectiveKrea2Loras(
  charCfg: Krea2CharacterConfig | null,
  s: Pick<Krea2Settings, "extraLoras" | "charStrength">,
): Krea2Lora[] {
  const base = (charCfg?.loras ?? []).map((l) => ({
    url: l.url,
    strength: s.charStrength !== null ? s.charStrength : l.strength,
  }));
  const combined = [...base];
  for (const ex of s.extraLoras) {
    if (combined.length >= KREA2_MAX_LORAS) break;
    if (!ex.url.trim()) continue;
    combined.push({ url: ex.url.trim(), strength: ex.strength });
  }
  return combined;
}

/** Estimated cost per press (OpenRouter once when auto-prompting + RunPod RTX 5090 per try). Pure. */
export function krea2PressUsd(tries: number, steps: number = KREA2_DEFAULTS.steps, autoPrompt = true, readerUsd = KREA2_READER_USD): number {
  const n = Math.max(1, Math.min(KREA2_MAX_TAKES, tries));
  return (autoPrompt ? readerUsd : 0) + n * estKrea2Usd(steps);
}

/** PB1: a Krea 2 press step by step (Generate's hover; the price = their total): per picture, the reader's prompt (none
 *  with a manual prompt) and the GPU job per try on the account's RunPod (≈: its seconds vary). Pure. */
export function krea2PriceLines(o: { pictures: number; tries: number; steps?: number; autoPrompt?: boolean; readerUsd?: number; readerName?: string }): PriceLine[] {
  const n = Math.max(1, Math.min(KREA2_MAX_TAKES, o.tries));
  const k = Math.max(1, o.pictures);
  const steps = o.steps ?? KREA2_DEFAULTS.steps;
  return [
    ...(o.autoPrompt !== false ? [timesLine({ name: "Prompt", model: o.readerName ?? KREA2_READER_NAME, usd: o.readerUsd ?? KREA2_READER_USD, approx: true, payer: "openrouter" }, k)] : []),
    { name: "Picture", times: n * k, model: `${KREA2_NAME} · ${steps} steps`, usd: Math.round(n * k * estKrea2Usd(steps) * 10000) / 10000, approx: true, payer: "runpod" },
  ];
}

/** The RunPod worker a Krea 2 run uses (runpod.json; the definition's gpu step) */
export const KREA2_WORKER = "krea2";

/** The key a Krea 2 press would be refused for — the run route's own pre-check (ST-5): the run bills OpenRouter (its
 *  describe step has no `when`, so the route always counts it) and RunPod, whose active key needs an endpoint for the
 *  krea2 worker. `states` null (outside the shell, not read yet) → null: the server's 428 still stands behind it. Pure. */
export function krea2MissingKey(states: ProviderKeyStates | null | undefined): { provider: ProviderId; words: string } | null {
  if (!states) return null;
  if (!states.openrouter.keys.some((k) => k.active)) {
    return { provider: "openrouter", words: "No OpenRouter key on this account — add one in Settings › Keys (it writes the prompt)" };
  }
  const rp = states.runpod.keys.find((k) => k.active);
  if (!rp) return { provider: "runpod", words: "No RunPod key on this account — add one in Settings › Keys" };
  if (!rp.extra?.endpoints?.[KREA2_WORKER]) {
    return { provider: "runpod", words: "Your RunPod key has no Krea 2 endpoint — add it to the key in Settings › Keys" };
  }
  return null;
}

/** Why Generate is disabled (null = ready to send). `keys` = the shell's key states (krea2MissingKey). Pure. */
export function krea2Blocked(
  place: StudioPic | null,
  character: CharacterWithAssets | null,
  settings: Krea2Settings,
  keys?: ProviderKeyStates | null,
): string | null {
  const missing = krea2MissingKey(keys);
  if (missing) return missing.words;
  if (!place) return "Add a photo to recreate";
  if (!character) return "Pick a character";
  const cfg = readKrea2Config(character.settings?.krea2);
  const loras = effectiveKrea2Loras(cfg, settings);
  if (loras.length === 0) {
    return `${character.name} has no Krea 2 LoRA set — add one on her Character page (or in Settings → Extra LoRAs)`;
  }
  const checked = checkKrea2Loras(loras);
  if (!checked.ok) return checked.error;
  if (settings.useManualPrompt && !settings.manualPrompt.trim()) {
    return "Write a manual prompt (or turn off Manual prompt to auto-prompt with Qwen3.8 Flash)";
  }
  return null;
}

export type Krea2Request = {
  id: string;
  place: StudioPic;
  characterId: string;
  charRef: { url: string; label: string } | null;
  trigger: string;
  look?: Krea2LookHint | null;
  details?: string | null;
  loras: readonly Krea2Lora[];
  tries: number;
  settings: Krea2Settings;
  reuse?: Pick<SwapReuse, "paragraph" | "prompt">;
  from?: SwapStampPart["from"];
};

/** Build the POST /api/studio/krea2 request body (stamped with studio.swap so SwapTry renders it seamlessly). Pure. */
export function krea2Body(r: Krea2Request): {
  id: string;
  inputs: Record<string, unknown>;
  characterId: string;
  note: string;
  stopAfter?: string;
  studio: StudioStamp & { swap: SwapStampPart };
} {
  const reuse = r.reuse ?? {};
  const manualPrompt = r.settings.useManualPrompt ? r.settings.manualPrompt.trim() : "";
  const prompt = (reuse.prompt ?? "").trim() || manualPrompt;
  const paragraph = (reuse.paragraph ?? "").trim();
  const reused = (["paragraph", "prompt"] as const).filter((k) => !!reuse[k]);
  const trigger = cleanTrigger(r.trigger);
  const label = r.place.label ? ` · ${r.place.label}` : "";

  return {
    id: r.id,
    ...(r.settings.stop && !prompt ? { stopAfter: SWAP_STOP_AFTER } : {}),
    characterId: r.characterId,
    note: `Studio · ${KREA2_NAME}${label}`,
    inputs: {
      place: r.place.url,
      characterId: r.characterId,
      ...(r.charRef ? { charRef: r.charRef.url } : {}),
      ...(trigger ? { trigger } : {}),
      loras: r.loras.map((l) => ({ url: l.url, strength: l.strength })),
      reader: r.settings.reader || KREA2_READER_DEFAULT,
      system: krea2MetapromptFor(r.look, r.details),
      denoise: r.settings.denoise,
      steps: r.settings.steps,
      cfg: r.settings.cfg,
      megapixels: r.settings.megapixels,
      takes: Math.max(1, Math.min(KREA2_MAX_TAKES, r.tries)),
      ...(paragraph ? { paragraph } : {}),
      ...(prompt ? { prompt } : {}),
    },
    studio: {
      v: 1,
      model: KREA2_ENGINE,
      prompt,
      pictures: [{ url: r.place.url, kind: "image", label: r.place.label, from: r.place.from, ...(r.place.origin ? { origin: r.place.origin } : {}) }],
      characterId: r.characterId,
      settings: krea2SettingsValue(r.settings),
      template: null,
      edited: false,
      swap: {
        tries: Math.max(1, Math.min(KREA2_MAX_TAKES, r.tries)),
        ...(r.from ? { from: r.from } : {}),
        ...(reused.length ? { reused } : {}),
      },
    },
  };
}
