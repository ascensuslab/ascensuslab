// The Carousel templates (CB5b, 2026-12-02 — the owner: "It shows the method. So, if we wanted to, we could
// realistically edit the template and do something else."; the positions: "We will just have the four ones that work …
// Big, Pro, Moment, and Now. Then we'll have the 2x2 grid."). PURE and client-safe: the run's scripts carry ports of
// these rules (src/lib/workflows/builtins/scripts/carousel/*.js), the Studio's templates (src/lib/studio/
// carouselTemplates.ts), the run read back and scripts/carousel-templates-golden.mts read it.
//
// A position's texts, as the run uses them:
//   ask           "What Gemini is asked" — a pose style's line in the ONE reading (GEMINI_STYLES[s]); Now's ask is the
//                 reading's start (ANALYSE: the photo's facts and Now's two small changes); the Grid's, its reader prompt
//   prompt        "The picture prompt" with its slots — a pose position's when her face shows (BASE_FACE + the facts),
//                 the Grid's the grid prompt
//   promptNoFace  a pose position's picture prompt when her face is hidden (BASE_HIDDEN + the facts; no face picture)
// The built-in texts are DERIVED from the code (buildSlidePrompt / gridPrompt run on slot names, the optional sentences
// found by running them without that fact): never a second copy of the words. `npm run carousel:templates-golden` holds
// the fill of the built-in texts to buildSlidePrompt / gridPrompt on many readings, byte for byte.
//
// The slots: {shot} {framing} {holding} {keep} {face} {pose} (a pose position) · {shot} {place} {framing} {keep}
// {shot 1}…{shot 4} (the Grid). A part in [ ] is left out when a slot in it has nothing (she holds nothing, no keep
// details) — the code's optional sentences. A [ ] without a slot is plain text.
//
// The run's `templates` input (builtin:carousel, optional; absent = the code's texts — a run as before): only what
// differs from the code — { v: 1, reading?, poses?: { <key>: { name?, ask?, prompt?, promptNoFace? } }, grid?: { ask?,
// prompt? } }; an account's own position (a key that is no built-in style) carries its name and all three texts and rides
// in the plan as a style, read like a pose style (its ask joins the one reading, its prompt is filled per slide).

import { ANALYSE, BASE_FACE, BASE_HIDDEN, GEMINI_STYLES, buildSlidePrompt, mergedPromptWith, type Analysis, type PoseStyle } from "./prompts";
import { GRID_READER, gridPrompt, type GridReading } from "./grid";
import { CAROUSEL_STYLES } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the sizes (the run's input is refused above them, with words) */
export const TEMPLATE_LIMITS = { text: 8000, name: 40, line: 200, own: 12, input: 120000 } as const;
/** an account's own position's key: a plain lower-case word (it is what the reader sees in the reading: "pool") */
export const OWN_KEY = "^[a-z][a-z0-9]{0,23}$";
export const OWN_KEY_RE = new RegExp(OWN_KEY);
/** keys an own position may not take: the styles the run knows, the Grid */
export const RESERVED_KEYS: readonly string[] = [...CAROUSEL_STYLES, "grid"];

// ── the slots ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const POSE_SLOTS = ["shot", "framing", "holding", "keep", "face", "pose"] as const;
export const GRID_SLOTS = ["shot", "place", "framing", "keep", "shot 1", "shot 2", "shot 3", "shot 4"] as const;
/** what each slot is, in words (the dialog's legend) */
export const SLOT_WORDS: Readonly<Record<string, string>> = {
  shot: "the kind of photo, as Gemini read it",
  framing: "the camera distance and crop",
  holding: "what she holds (none: the part in [ ] goes)",
  keep: "the details to keep (none: the part in [ ] goes)",
  face: "how her face shows",
  pose: "this slide's position, written by Gemini",
  place: "the kind of place",
  "shot 1": "the top-left panel's shot",
  "shot 2": "the top-right panel's shot",
  "shot 3": "the bottom-left panel's shot",
  "shot 4": "the bottom-right panel's shot",
};
const SLOT_NAMES = "shot [1-4]|shot|framing|holding|keep|face|pose|place";
/** a slot in a text */
export const SLOT_RE = new RegExp(`\\{(${SLOT_NAMES})\\}`, "g");
/** a [ ] part or a slot */
const PART_RE = new RegExp(`\\[([^[\\]]*)\\]|\\{(${SLOT_NAMES})\\}`, "g");

/** a slot's value: a string (maybe empty), or null = nothing (a [ ] part holding it is left out) */
export type Slots = Readonly<Record<string, string | null>>;
/** the text with its slots filled: a [ ] part with a slot that has nothing is left out (else its brackets go), each slot
 *  its value; a slot this kind has not (not in `slots`) stays as written; a [ ] without a slot is plain text. The values
 *  are never read again (a value with "{pose}" in it stays as it is). Pure. */
export function fillSlots(text: string, slots: Slots): string {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(slots, k);
  const one = (k: string) => (has(k) ? (slots[k] ?? "") : `{${k}}`);
  return text.replace(PART_RE, (m: string, inner: string | undefined, slot: string | undefined) => {
    if (slot !== undefined) return one(slot);
    const names = [...(inner ?? "").matchAll(SLOT_RE)].map((x) => x[1]);
    if (!names.length) return m;
    if (names.some((k) => has(k) && slots[k] === null)) return "";
    return (inner ?? "").replace(SLOT_RE, (_x: string, k: string) => one(k));
  });
}

/** Python's str.rstrip(".") — every trailing dot (prompts.ts's) */
const rstripDots = (s: string) => s.replace(/\.+$/, "");
/** a pose slide's slots (buildSlidePrompt's values): the reader's facts and this slide's sentence */
export function poseSlots(a: Analysis, sentence: string): Slots {
  const holding = (a.holding ?? "").trim();
  const keep = (a.keep ?? []).filter((k) => typeof k === "string" && !!k);
  return {
    shot: a.shot ?? "photo",
    framing: rstripDots(a.framing ?? ""),
    holding: holding && !["nothing", "none"].includes(holding.toLowerCase()) ? rstripDots(holding) : null,
    keep: keep.length ? keep.join("; ") : null,
    face: rstripDots(a.face_notes ?? ""),
    pose: rstripDots(sentence),
  };
}
/** the grid's slots (gridPrompt's values) */
export function gridSlots(r: GridReading): Slots {
  const trimDots = (s: string) => s.trim().replace(/\.+$/, "");
  const keep = r.keep.map((k) => k.trim()).filter(Boolean);
  return {
    shot: r.shot.trim(),
    place: r.place.trim(),
    framing: trimDots(r.framing),
    keep: keep.length ? trimDots(keep.join("; ")) : null,
    "shot 1": r.shots[0].trim(),
    "shot 2": r.shots[1].trim(),
    "shot 3": r.shots[2].trim(),
    "shot 4": r.shots[3].trim(),
  };
}

// ── the built-in texts, derived from the code ────────────────────────────────────────────────────────────────────────
/** `full` with the run of text each of `withouts` lacks put in [ ] (each `without` = `full` minus one optional part) */
function bracketed(full: string, withouts: readonly string[]): string {
  const cuts = withouts.map((w): [number, number] => {
    let i = 0;
    while (i < w.length && full[i] === w[i]) i++;
    const len = full.length - w.length;
    if (len <= 0 || full.slice(i + len) !== w.slice(i)) throw new Error("carousel templates: an optional part of the code's prompt was not found");
    return [i, i + len];
  });
  let out = full;
  for (const [a, b] of [...cuts].sort((x, y) => y[0] - x[0])) out = `${out.slice(0, a)}[${out.slice(a, b)}]${out.slice(b)}`;
  return out;
}
const SLOT_READING: Analysis = { shot: "{shot}", face_visible: "full", face_notes: "{face}", holding: "{holding}", framing: "{framing}", keep: ["{keep}"], left_panel: "", right_panel: "" };
const slidePromptOf = (fv: Analysis["face_visible"]): string => {
  const a: Analysis = { ...SLOT_READING, face_visible: fv };
  const run = (x: Analysis) => buildSlidePrompt(x, "{pose}").prompt;
  return bracketed(run(a), [run({ ...a, holding: "nothing" }), run({ ...a, keep: [] })]);
};
/** a pose position's picture prompt when her face shows: buildSlidePrompt's (BASE_FACE, then the facts), slotted */
export const POSE_PROMPT = slidePromptOf("full");
/** … when her face is hidden: BASE_HIDDEN, then the facts (no face picture goes) */
export const POSE_PROMPT_NO_FACE = slidePromptOf("hidden");
const SLOT_GRID: GridReading = { shot: "{shot}", place: "{place}", framing: "{framing}", keep: ["{keep}"], shots: ["{shot 1}", "{shot 2}", "{shot 3}", "{shot 4}"] };
/** the Grid's prompt: gridPrompt's (his paragraph, Image 1's facts, the four panels), slotted */
export const GRID_PROMPT = bracketed(gridPrompt(SLOT_GRID), [gridPrompt({ ...SLOT_GRID, keep: [] })]);
/** the fixed parts the derivation starts from (the golden checks each one is in its text) */
export const DERIVED_FROM = { BASE_FACE, BASE_HIDDEN } as const;

export type PositionTexts = { ask: string; prompt: string; promptNoFace: string };
/** a built-in pose position's texts: Now = the reading's start; big · moment · pro = its GEMINI_STYLES line */
export function builtinPoseTexts(style: "now" | PoseStyle): PositionTexts {
  return { ask: style === "now" ? ANALYSE : GEMINI_STYLES[style], prompt: POSE_PROMPT, promptNoFace: POSE_PROMPT_NO_FACE };
}
/** the Grid's texts (its picture prompt only; no face-hidden variant: her face picture always goes) */
export const builtinGridTexts = (): { ask: string; prompt: string } => ({ ask: GRID_READER, prompt: GRID_PROMPT });

// ── the run's input ──────────────────────────────────────────────────────────────────────────────────────────────────
export type PoseOverride = { name?: string; ask?: string; prompt?: string; promptNoFace?: string };
export type CarouselTemplatesInput = {
  v: 1;
  /** the reading's start: Now's "What Gemini is asked" (absent = ANALYSE) */
  reading?: string;
  /** per position key: what differs from the code (an own position: its name and all three texts) */
  poses?: Record<string, PoseOverride>;
  grid?: { ask?: string; prompt?: string };
};
/** a style the run knows (the built-in pose and scene styles) */
const isBuiltinStyle = (k: string) => (CAROUSEL_STYLES as readonly string[]).includes(k);
/** is `k` an own position's key (a plain word that is no built-in style) */
export const isOwnKey = (k: unknown): k is string => typeof k === "string" && OWN_KEY_RE.test(k) && !RESERVED_KEYS.includes(k);

/** the run's `templates` input checked: null = none (the code's texts); { error } = refused, in words. Pure — the
 *  reading script carries a port of it. */
export function checkTemplatesInput(v: unknown): { input: CarouselTemplatesInput | null } | { error: string } {
  if (v === undefined || v === null) return { input: null };
  if (!isObj(v)) return { error: "The carousel templates are not an object." };
  const size = JSON.stringify(v).length;
  if (size > TEMPLATE_LIMITS.input) return { error: `The carousel templates are ${size} characters together; at most ${TEMPLATE_LIMITS.input}.` };
  const text = (x: unknown, what: string): string | { error: string } | undefined => {
    if (x === undefined || x === null) return undefined;
    if (typeof x !== "string" || !x.trim()) return { error: `${what} is empty.` };
    if (x.length > TEMPLATE_LIMITS.text) return { error: `${what} is ${x.length} characters; at most ${TEMPLATE_LIMITS.text}.` };
    return x;
  };
  const out: CarouselTemplatesInput = { v: 1 };
  const reading = text(v.reading, "Now's “What Gemini is asked”");
  if (isObj(reading)) return reading;
  if (reading !== undefined) out.reading = reading;
  if (v.poses !== undefined && v.poses !== null) {
    if (!isObj(v.poses)) return { error: "The carousel templates' positions are not an object." };
    const poses: Record<string, PoseOverride> = {};
    let own = 0;
    for (const [k, p] of Object.entries(v.poses)) {
      const mine = isOwnKey(k);
      if (!mine && !isBuiltinStyle(k)) return { error: `“${k}” is not a position the carousel can take (a plain lower-case word).` };
      if (mine && ++own > TEMPLATE_LIMITS.own) return { error: `At most ${TEMPLATE_LIMITS.own} positions of your own.` };
      if (!isObj(p)) return { error: `The position “${k}” is not an object.` };
      const o: PoseOverride = {};
      if (p.name !== undefined && p.name !== null) {
        if (typeof p.name !== "string" || p.name.length > TEMPLATE_LIMITS.name) return { error: `The position “${k}”'s name is not a name of at most ${TEMPLATE_LIMITS.name} characters.` };
        o.name = p.name;
      }
      for (const f of ["ask", "prompt", "promptNoFace"] as const) {
        const t = text(p[f], `The position “${k}”'s ${f === "ask" ? "“What Gemini is asked”" : f === "prompt" ? "picture prompt" : "picture prompt with her face hidden"}`);
        if (isObj(t)) return t;
        if (t !== undefined) o[f] = t;
      }
      if (mine && (!o.ask || !o.prompt || !o.promptNoFace)) return { error: `The position “${k}” needs its three texts.` };
      poses[k] = o;
    }
    if (Object.keys(poses).length) out.poses = poses;
  }
  if (v.grid !== undefined && v.grid !== null) {
    if (!isObj(v.grid)) return { error: "The Grid's template is not an object." };
    const g: { ask?: string; prompt?: string } = {};
    const ask = text(v.grid.ask, "The Grid's “What Gemini is asked”");
    if (isObj(ask)) return ask;
    if (ask !== undefined) g.ask = ask;
    const prompt = text(v.grid.prompt, "The Grid's prompt");
    if (isObj(prompt)) return prompt;
    if (prompt !== undefined) g.prompt = prompt;
    if (Object.keys(g).length) out.grid = g;
  }
  return { input: out.reading || out.poses || out.grid ? out : null };
}
/** the own positions' keys a run's `templates` carries (lenient: what is not an own position is left out). Pure. */
export function ownKeysOf(v: unknown): string[] {
  if (!isObj(v) || !isObj(v.poses)) return [];
  return Object.entries(v.poses)
    .filter(([k, p]) => isOwnKey(k) && isObj(p) && typeof p.ask === "string" && typeof p.prompt === "string" && typeof p.promptNoFace === "string")
    .map(([k]) => k)
    .slice(0, TEMPLATE_LIMITS.own);
}
/** an own position's name in a run's `templates` ("Pool"); null = none */
export function ownNameOf(v: unknown, key: string): string | null {
  if (!isObj(v) || !isObj(v.poses) || !isObj(v.poses[key])) return null;
  const n = (v.poses[key] as Obj).name;
  return typeof n === "string" && n.trim() ? n.trim() : null;
}

// ── what the run builds from them (the scripts' ports; the golden holds the two to each other) ──────────────────────
/** the ONE reading's text with the templates (mergedPromptWith: Now's ask as the start, each style's ask) */
export function readingWith(styles: readonly string[], n: number, t: CarouselTemplatesInput | null): string {
  const asks: Record<string, string> = {};
  for (const [k, p] of Object.entries(t?.poses ?? {})) if (p.ask && k !== "now") asks[k] = p.ask;
  return mergedPromptWith(styles, n, { ...(t?.reading ? { base: t.reading } : {}), asks });
}
/** a pose slide's prompt with the templates: its own text (her face shows → prompt, else promptNoFace) filled, else
 *  buildSlidePrompt's; `useRef` as buildSlidePrompt's (the face picture goes when her face shows) */
export function slidePromptWith(a: Analysis, sentence: string, style: string, t: CarouselTemplatesInput | null): { prompt: string; useRef: boolean } {
  const useRef = a.face_visible === "full" || a.face_visible === "partial";
  const own = t?.poses?.[style];
  const text = useRef ? own?.prompt : own?.promptNoFace;
  if (!text) return buildSlidePrompt(a, sentence);
  return { prompt: fillSlots(text, poseSlots(a, sentence)), useRef };
}
/** the grid's prompt with the templates */
export function gridPromptWith(r: GridReading, t: CarouselTemplatesInput | null): string {
  return t?.grid?.prompt ? fillSlots(t.grid.prompt, gridSlots(r)) : gridPrompt(r);
}
