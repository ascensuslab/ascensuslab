// The character's saved LOOK — the body inputs of "Video · Wan 3.0" (slice V1, 2026-10-14 — Daniel: "replace the
// Video · Wan 3.0 with Wan one call"; brief opus5-changes/2026-10-14-trending-hub/v1/BRIEF.md §1). The one-call Video
// reads no body sizes from Gemini: they are inputs — `sizes` ("use sizes" with bust / waist / hips / butt, or "picture
// only" = no size words) and five switches whose lines go into the extra instruction verbatim (fitLine · naturalButt ·
// clingyFabric · skinLine · handsLine). A character keeps her look in `characters.settings.body` (jsonb, no migration),
// edited in her settings sheet; every run that starts with her gets it:
//   - the Run popover (useRunValues): the look prefills the body inputs of the run's character;
//   - the run route + MCP run_workflow (handlers.ts runWorkflowRoute / mcp/tools/workflows.ts runCore — both call
//     withSavedLooks below, the ONE place the rule lives): an item (or a single run) whose OWN values give no body
//     input gets the look of its characters[0] (else the run's character); the Copy sheet's runs go through the route;
//   - no saved look → "picture only" (BODY_DEFAULTS: safe for every character — NOT Elena's look, which the saved
//     "Wan 3.0 · one call" defaulted to).
// The look wins over a preset's saved values (a look is the character's, a preset is the workflow's); only the run's own
// values (an edit in the editor, a request's inputs / items) win over the look.
// Pure and client-safe. The size words are the port contract's (src/lib/wan/bodyWords.ts — the scales' keys, smallest
// first); builtins.ts pins the definition's options to them.

import { BODY_WORDS } from "@/lib/wan/bodyWords";
import { WAN_SCALES, type WanScale } from "@/lib/wan/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const BODY_SIZE_MODES = ["use sizes", "picture only"] as const;
export type BodySizesMode = (typeof BODY_SIZE_MODES)[number];
export const BODY_SWITCHES = ["fitLine", "naturalButt", "clingyFabric", "skinLine", "handsLine"] as const;
export type BodySwitch = (typeof BODY_SWITCHES)[number];
/** every body input of the Video, in the definition's order */
export const BODY_KEYS = ["sizes", ...WAN_SCALES, ...BODY_SWITCHES] as const;
export type BodyKey = (typeof BODY_KEYS)[number];
export type BodyLook = { sizes: BodySizesMode } & Record<WanScale, string> & Record<BodySwitch, boolean>;

/** a scale's sizes, smallest first (the port contract's words: bodyWords.ts) */
export const bodySizesOf = (scale: WanScale): string[] => Object.keys(BODY_WORDS[scale]);

/** The Video's defaults = a character with no saved look: picture only (the size selects sit in the middle of their
 *  scales, unused until "use sizes"); the switches as Daniel's saved workflow had them. */
export const BODY_DEFAULTS: Readonly<BodyLook> = Object.freeze({
  sizes: "picture only",
  bust: "medium",
  waist: "average",
  hips: "average",
  butt: "medium",
  fitLine: true,
  naturalButt: true,
  clingyFabric: false,
  skinLine: true,
  handsLine: true,
});

/** The words of the look (the settings sheet's "Body" group). */
export const BODY_WORDS_UI = {
  group: "Body",
  sizes: "Body sizes",
  sizesHint: "Picture only = no size words; the body comes from the body picture alone.",
  bust: "Bust",
  waist: "Waist",
  hips: "Hips",
  butt: "Butt",
  fitLine: "Outfit picture = design only",
  naturalButt: "Butt natural, never exaggerated",
  clingyFabric: "Clingy / stretch outfit (no hip shelf)",
  skinLine: "Smooth, clear skin",
  handsLine: "Hands keep what they hold",
} as const;

const isSize = (scale: WanScale, v: unknown): v is string => typeof v === "string" && bodySizesOf(scale).includes(v);

/** A stored look (characters.settings.body) → the look, each bad or missing key from BODY_DEFAULTS; null when none is
 *  stored. Lenient: what the app reads. */
export function readBodyLook(v: unknown): BodyLook | null {
  if (!isObj(v)) return null;
  const out = { ...BODY_DEFAULTS } as BodyLook;
  if ((BODY_SIZE_MODES as readonly unknown[]).includes(v.sizes)) out.sizes = v.sizes as BodySizesMode;
  for (const s of WAN_SCALES) if (isSize(s, v[s])) out[s] = v[s] as string;
  for (const k of BODY_SWITCHES) if (typeof v[k] === "boolean") out[k] = v[k] as boolean;
  return out;
}

/** A look as a writer sends it → the complete look, or the reason in words. Strict: what the routes write. Missing keys
 *  take BODY_DEFAULTS; an unknown key or a wrong value is refused. */
export function checkBodyLook(v: unknown): { ok: true; look: BodyLook } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "The body must be an object { sizes, bust, waist, hips, butt, fitLine, naturalButt, clingyFabric, skinLine, handsLine }." };
  for (const k of Object.keys(v)) if (!(BODY_KEYS as readonly string[]).includes(k)) return { ok: false, error: `The body has no "${k}" — it takes ${BODY_KEYS.join(", ")}.` };
  if (v.sizes !== undefined && !(BODY_SIZE_MODES as readonly unknown[]).includes(v.sizes)) return { ok: false, error: `The body's sizes is "use sizes" or "picture only".` };
  for (const s of WAN_SCALES) {
    if (v[s] !== undefined && !isSize(s, v[s])) return { ok: false, error: `The body's ${s} is one of ${bodySizesOf(s).join(", ")}.` };
  }
  for (const k of BODY_SWITCHES) if (v[k] !== undefined && typeof v[k] !== "boolean") return { ok: false, error: `The body's ${k} is true or false.` };
  return { ok: true, look: readBodyLook(v)! };
}

type InputLike = { key: string; type: string; options?: readonly unknown[]; default?: unknown; item?: string };

/** the definition takes the body (its `sizes` select offers both modes) — the Video, or a copy of it */
export function hasBodyInputs(inputs: readonly InputLike[]): boolean {
  const s = inputs.find((i) => i.key === "sizes");
  return !!s && s.type === "select" && BODY_SIZE_MODES.every((m) => (s.options ?? []).includes(m));
}

/** the values give at least one body input themselves */
export function givesBody(values: Obj | null | undefined): boolean {
  return !!values && BODY_KEYS.some((k) => values[k] !== undefined && values[k] !== null);
}

/** The body inputs a run takes from a look (null = no saved look → picture only, the rest the inputs' own defaults),
 *  for the body keys the definition has; a value its input does not offer is left out (the input's default stays). */
export function lookValuesFor(inputs: readonly InputLike[], look: BodyLook | null): Obj {
  if (!hasBodyInputs(inputs)) return {};
  const out: Obj = {};
  for (const k of BODY_KEYS) {
    const input = inputs.find((i) => i.key === k);
    if (!input) continue;
    const v = look ? look[k] : k === "sizes" ? "picture only" : input.default;
    if (v === undefined || v === null) continue;
    if (input.type === "select" && input.options?.length && !input.options.includes(v)) continue;
    if (input.type === "boolean" && typeof v !== "boolean") continue;
    out[k] = v;
  }
  return out;
}

/** a values object's first character: the first character list's first entry, else a character input */
export function characterIdOfValues(inputs: readonly InputLike[], values: Obj | null | undefined): string | null {
  if (!values) return null;
  for (const i of inputs) {
    const v = values[i.key];
    if (i.type === "list" && i.item === "character" && Array.isArray(v)) {
      const first = v[0];
      const id = isObj(first) ? first.characterId : typeof first === "string" ? first : null;
      if (typeof id === "string" && id) return id.toLowerCase();
    }
    if (i.type === "character" && typeof v === "string" && v) return v.toLowerCase();
  }
  return null;
}

export type LookReader = (ids: string[]) => Promise<ReadonlyMap<string, BodyLook | null>>;

/** THE RULE (the header), for the run route and MCP run_workflow: `values` = the run's own inputs (NOT the preset's —
 *  `base` is read for the character only), `items` = the batch's own items. An item (or a single run) that gives no body
 *  input itself, while `values` give none either, gets the look of its character (characters[0] of the item, else of
 *  the values, else of the preset, else the run's character). Reads only the characters it needs, once. */
export async function withSavedLooks(p: {
  inputs: readonly InputLike[];
  values: Obj;
  items: readonly Obj[];
  base?: Obj | null;
  characterId?: string | null;
  read: LookReader;
}): Promise<{ values: Obj; items: Obj[]; filled: number }> {
  const items = [...p.items];
  if (!hasBodyInputs(p.inputs) || givesBody(p.values)) return { values: p.values, items, filled: 0 };
  const fallback = characterIdOfValues(p.inputs, p.values) ?? characterIdOfValues(p.inputs, p.base) ?? (p.characterId ? p.characterId.toLowerCase() : null);
  const want = items.length
    ? items.map((it) => (givesBody(it) ? null : (characterIdOfValues(p.inputs, it) ?? fallback)))
    : [fallback];
  const ids = [...new Set(want.filter((x): x is string => !!x))];
  if (!ids.length) return { values: p.values, items, filled: 0 };
  const looks = await p.read(ids);
  let filled = 0;
  const lookOf = (id: string) => {
    filled++;
    return lookValuesFor(p.inputs, looks.get(id) ?? null);
  };
  if (!items.length) return { values: { ...p.values, ...lookOf(want[0]!) }, items, filled };
  return { values: p.values, items: items.map((it, i) => (want[i] ? { ...it, ...lookOf(want[i]!) } : it)), filled };
}

/** "massive, thin, wide, big" / "picture only" — the look in a few words (the Copy sheet's settings line); "" = none */
export function bodyWordsOf(values: Obj): string {
  if (values.sizes === "picture only") return "picture only";
  if (values.sizes !== "use sizes") return "";
  const sizes = WAN_SCALES.map((s) => values[s]).filter((x): x is string => typeof x === "string" && !!x);
  return sizes.length === WAN_SCALES.length ? sizes.join(", ") : "";
}
