// Qwen 2.1 in the Image Studio (Q21, 2026-12-14) — CLIENT-SAFE & PURE.
// The Qwen 2.1 BFS head-swap worker (docs/SWAP_QWEN21.md) as an Engine-menu entry beside Krea 2: a photo in the bar and
// her → Gemini 3.8 Flash writes the swap prompt from the photo and her face, body and expressions (the Image built-in's
// writer), then one Qwen 2.1 job per try on the account's RunPod endpoint. Her pictures are her picks for Qwen 2.1
// (pickAsset with the worker as the consumer — the same rule the run's character step applies), sent by id.
// The run: the system workflow "qwen21-swap" (src/lib/qwen21/definition.ts), POST /api/studio/qwen21.
// Q21o (2026-12-15, the owner: "Qwen had an option to change clothing too … can we add that back?"): under each photo its
// outfit slot, as Pose control's (PC2): the old Image Studio's Clothing, back. The outfit goes to the writer and to the
// worker as the clothing picture after her pictures; an empty slot = she keeps the photo's clothes.

import { pickAsset, type AssetConsumer, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { herKneeUp } from "@/lib/characterSwap/herBody";
import { estSwapUsd } from "@/lib/pricing";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import type { ProviderId } from "@/lib/providers";
import { QWEN21_DEFAULT_STEPS, QWEN21_MAX_TAKES, QWEN21_NAME, QWEN21_STEP_CHOICES, QWEN21_WRITER_NAME, QWEN21_WRITER_USD } from "@/lib/qwen21/constants";
import { SWAP_STOP_AFTER, readSwapOutfits, swapOutfitsValue, type SwapOutfit, type SwapReuse, type SwapStampPart } from "@/lib/studio/characterSwap";
import type { StudioPic, StudioStamp, StudioValue } from "@/lib/studio/play";
import { timesLine, type PriceLine } from "@/lib/studio/priceLines";

export const QWEN21_ENGINE = "custom:qwen21";
export const isQwen21Engine = (id: string | null | undefined): boolean => id === QWEN21_ENGINE;
/** the RunPod worker a Qwen 2.1 run uses (runpod.json; the definition's gpu step) */
export const QWEN21_WORKER = "qwen21-bfs";
export { QWEN21_NAME, QWEN21_WRITER_NAME, QWEN21_WRITER_USD };
/** the consumer her pictures are picked for (nodes/character.ts consumerOf("qwen21-bfs")) */
export const QWEN21_USE: AssetConsumer = { model: QWEN21_WORKER, kind: "image" };

export const QWEN21_WORDS = {
  tag: "Self-hosted Qwen 2.1 · BFS head swap",
  pane: "Her into your photo on our own GPU. Gemini 3.8 Flash writes the swap prompt from the photo and her face, body and expressions, then Qwen 2.1 runs on your RunPod endpoint.",
  empty: "Pick her, drop a photo in the bar, then Generate.",
} as const;

export type Qwen21Steps = (typeof QWEN21_STEP_CHOICES)[number];
export type Qwen21Settings = {
  /** pause after Gemini writes the prompt, before the GPU */
  stop: boolean;
  steps: Qwen21Steps;
  /** Q21o: the outfit under each photo, by the photo's url (none = she keeps that photo's clothes) — Pose control's */
  outfits: Record<string, SwapOutfit>;
};
export const QWEN21_SETTINGS_DEFAULTS: Qwen21Settings = { stop: false, steps: QWEN21_DEFAULT_STEPS, outfits: {} };

const stepsOf = (v: unknown): Qwen21Steps =>
  (QWEN21_STEP_CHOICES as readonly number[]).includes(v as number) ? (v as Qwen21Steps) : QWEN21_DEFAULT_STEPS;

export function readQwen21Settings(v: Record<string, StudioValue> | undefined): Qwen21Settings {
  return { stop: v?.stop === true, steps: stepsOf(v?.steps), outfits: readSwapOutfits(v?.outfits) };
}
export const qwen21SettingsValue = (s: Qwen21Settings): Record<string, StudioValue> => ({
  stop: s.stop,
  steps: s.steps,
  ...(Object.keys(s.outfits).length ? { outfits: swapOutfitsValue(s.outfits) } : {}),
});

// ── her pictures ──
export const QWEN21_ROLES = ["face", "body", "expressions"] as const;
export type Qwen21Role = (typeof QWEN21_ROLES)[number];
export const QWEN21_ROLE_NAMES: Record<Qwen21Role, string> = { face: "Her face", body: "Her body", expressions: "Her expressions" };
export type Qwen21Pic = { role: Qwen21Role; asset: Pick<CharacterAsset, "id" | "url"> };

/** her face, body and expressions for Qwen 2.1, in the worker's order (a role she has no picture for is left out). Her
 *  body is her knee-up (slot 07, KU1 — the owner, 2026-12-15: "Quen takes the expressions and the knee-up"), unless
 *  one of her body pictures is tagged for Qwen 2.1; else her body pick as before. The run's character step takes any of
 *  her pictures by id (refAssets). Pure. */
export function qwen21PicsOf(c: CharacterWithAssets | null | undefined): Qwen21Pic[] {
  if (!c) return [];
  return QWEN21_ROLES.flatMap((role) => {
    const p = pickAsset(c, role, QWEN21_USE);
    const a = role === "body" && p?.rule !== "model" ? (herKneeUp(c) ?? p?.asset) : p?.asset;
    return a ? [{ role, asset: { id: a.id, url: a.url } }] : [];
  });
}
/** the run's refAssets: the id per role the bar shows (the server reads the same pictures). Pure. */
export const qwen21RefAssetsOf = (pics: readonly Qwen21Pic[]): Partial<Record<Qwen21Role, string>> =>
  Object.fromEntries(pics.map((p) => [p.role, p.asset.id]));

// ── the price ──
/** one press: the writer once (unless the prompt is reused) + one Qwen 2.1 job per try. Pure. */
export function qwen21PressUsd(tries: number, steps: number = QWEN21_DEFAULT_STEPS, writes = true): number {
  const n = Math.max(1, Math.min(QWEN21_MAX_TAKES, tries));
  return (writes ? QWEN21_WRITER_USD : 0) + n * estSwapUsd(steps, 1);
}

/** PB1: a Qwen 2.1 press step by step (Generate's hover; the price = their total): per picture, the writer's prompt and
 *  the head swap per try on the account's RunPod (≈: its seconds vary). Pure. */
export function qwen21PriceLines(o: { pictures: number; tries: number; steps?: number }): PriceLine[] {
  const n = Math.max(1, Math.min(QWEN21_MAX_TAKES, o.tries));
  const k = Math.max(1, o.pictures);
  const steps = o.steps ?? QWEN21_DEFAULT_STEPS;
  return [
    timesLine({ name: "Prompt", model: QWEN21_WRITER_NAME, usd: QWEN21_WRITER_USD, approx: true, payer: "openrouter" }, k),
    { name: "Head swap", times: n * k, model: `${QWEN21_NAME} · ${steps} steps`, usd: Math.round(n * k * estSwapUsd(steps, 1) * 10000) / 10000, approx: true, payer: "runpod" },
  ];
}

// ── what blocks Generate ──
/** The key a Qwen 2.1 press would be refused for — the run route's own pre-check (ST-5): OpenRouter (the writer) and a
 *  RunPod key with an endpoint for the qwen21-bfs worker. `states` null (not read yet) → null: the server's 428 still
 *  stands behind it. Pure. */
export function qwen21MissingKey(states: ProviderKeyStates | null | undefined): { provider: ProviderId; words: string } | null {
  if (!states) return null;
  if (!states.openrouter.keys.some((k) => k.active)) {
    return { provider: "openrouter", words: "No OpenRouter key on this account — add one in Settings › Keys (it writes the prompt)" };
  }
  const rp = states.runpod.keys.find((k) => k.active);
  if (!rp) return { provider: "runpod", words: "No RunPod key on this account — add one in Settings › Keys" };
  if (!rp.extra?.endpoints?.[QWEN21_WORKER]) {
    return { provider: "runpod", words: "Your RunPod key has no Qwen 2.1 endpoint — add it to the key in Settings › Keys" };
  }
  return null;
}

/** Why Generate is disabled (null = ready to send). Pure. */
export function qwen21Blocked(place: StudioPic | null, character: CharacterWithAssets | null, keys?: ProviderKeyStates | null): string | null {
  const missing = qwen21MissingKey(keys);
  if (missing) return missing.words;
  if (!place) return "Add a photo";
  if (!character) return "Pick a character";
  if (!qwen21PicsOf(character).some((p) => p.role === "face")) return `${character.name} has no face picture yet — add one on her page`;
  return null;
}

// ── the request ──
export type Qwen21Request = {
  id: string;
  place: StudioPic;
  characterId: string;
  pics: readonly Qwen21Pic[];
  tries: number;
  /** the run's settings (its photo's outfit is `outfit`, not `settings.outfits`) */
  settings: Omit<Qwen21Settings, "outfits">;
  /** Q21o: the outfit she wears in this photo (none = the photo's clothes stay) */
  outfit?: SwapOutfit | null;
  reuse?: Pick<SwapReuse, "paragraph" | "prompt">;
  from?: SwapStampPart["from"];
};

/** The POST /api/studio/qwen21 body (stamped with studio.swap, so the try reads like Krea 2's). Pure. */
export function qwen21Body(r: Qwen21Request): {
  id: string;
  inputs: Record<string, unknown>;
  characterId: string;
  note: string;
  stopAfter?: string;
  studio: StudioStamp & { swap: SwapStampPart };
} {
  const reuse = r.reuse ?? {};
  const prompt = (reuse.prompt ?? "").trim();
  const paragraph = (reuse.paragraph ?? "").trim();
  const reused = (["paragraph", "prompt"] as const).filter((k) => !!reuse[k]);
  const tries = Math.max(1, Math.min(QWEN21_MAX_TAKES, r.tries));
  const label = r.place.label ? ` · ${r.place.label}` : "";
  return {
    id: r.id,
    // Stop before generating pauses once the prompt is written; a reused prompt has nothing to look at
    ...(r.settings.stop && !prompt && !paragraph ? { stopAfter: SWAP_STOP_AFTER } : {}),
    characterId: r.characterId,
    note: `Studio · ${QWEN21_NAME}${label}`,
    inputs: {
      place: r.place.url,
      characterId: r.characterId,
      refAssets: qwen21RefAssetsOf(r.pics),
      steps: r.settings.steps,
      takes: tries,
      ...(r.outfit ? { outfit: r.outfit.url } : {}),
      ...(paragraph && !prompt ? { paragraph } : {}),
      ...(prompt ? { prompt } : {}),
    },
    studio: {
      v: 1,
      model: QWEN21_ENGINE,
      prompt,
      pictures: [{ url: r.place.url, kind: "image", label: r.place.label, from: r.place.from, ...(r.place.origin ? { origin: r.place.origin } : {}) }],
      characterId: r.characterId,
      // Q21o: the outfit kept under its photo, so Use again puts it back there
      settings: qwen21SettingsValue({ ...r.settings, outfits: r.outfit ? { [r.place.url]: r.outfit } : {} }),
      template: null,
      edited: false,
      swap: {
        tries,
        ...(r.from ? { from: r.from } : {}),
        ...(reused.length ? { reused } : {}),
      },
    },
  };
}
