// The Carousel templates (CB5b, 2026-12-02 — the owner: "It shows the method. So, if we wanted to, we could
// realistically edit the template and do something else."). PURE: no React, no network — the store
// (carouselTemplatesStore.ts), the route, the Carousel bar, the Templates dialog and scripts/carousel-templates-golden.mts
// read it.
//
// A Carousel template = ONE position: its name, one line, and its parts as texts with their slots (lib/carousel/
// templates.ts). The built-ins are the engine's five — Now, Big, Moment, Pro (her pose) and the Grid — their texts
// generated from the code's constants (builtinPoseTexts / builtinGridTexts: never a second copy of the words). Kept as
// the helper's templates are (src/lib/studio/helperTemplates.ts): workflow_presets rows with workflow_slug
// "studio:carousel", the account's (team mode: the data owner's); a row whose `builtin` names one REPLACES it (an edit);
// "Back to the original" drops that copy; Delete hides a built-in for the account (Bring back), or sends one of its own
// to the Trash. New = a copy of one under a new name: a new position of her pose (its own key, read like a pose style).
// The bar's Positions are these templates (positionDefsOf); a press sends the chosen ones' texts that differ from the
// code's (templatesInputOf) as the run's `templates`.
// CM1 (2026-12-12): the bar's template manager lists every template with its Shown tick (managedCarouselTemplates — a
// built-in deleted for the account and one of its own kept out of the bar are "not shown", never gone); its parts name
// the models picked in the bar (partsOf's `names`).
// CT1 (2026-12-18, the owner: "we have the prompt, the method, right? And we assign that prompt a model … So whenever we
// have a prompt template … we have a default model assigned to it. And obviously we should be able to change it. So when
// someone makes a template, it should also attach a model to it"; "change the … carousel engine"): every template has
// its model (`model`: the picture model and its quality) — the built-ins' Nano Banana 2 at 1K (the Grid's at 4K), an
// account's own the one it was saved with (values.model). The bar's row shows it and may change it for that bar
// (lib/studio/carouselEngine.ts CarouselPicks.pos); the template keeps its own.

import {
  TEMPLATE_LIMITS, OWN_KEY_RE, RESERVED_KEYS, builtinGridTexts, builtinPoseTexts, isOwnKey,
  type CarouselTemplatesInput, type PoseOverride,
} from "@/lib/carousel/templates";
import type { CarouselPlan } from "@/lib/carousel/types";
import {
  CAROUSEL_READ_MODEL, CAROUSEL_SLIDE_MODEL, DEFAULT_MODEL_NAMES, ENGINE_STYLES, GRID_COPY, GRID_QUALITY, SLIDE_QUALITY, STYLE_COPY, modelAt,
  type CarouselModelNames, type EngineStyle, type PositionDef, type PositionModel,
} from "@/lib/studio/carouselEngine";
import { CAROUSEL_MAKER } from "@/lib/carousel/makers";
import { SWAP_QUALITIES, type SwapQuality } from "@/lib/studio/characterSwap";

export const CAROUSEL_TEMPLATE_SLUG = "studio:carousel";
export type CarouselTemplateKind = "pose" | "grid";
/** CT1: a template's model — the picture model its slides go on (its id, its own name) and the quality asked */
export type TemplateModel = PositionModel;
/** CT1: the built-ins' model — Nano Banana 2, the slides at 1K, the Grid at 4K (today's) */
export const defaultTemplateModel = (kind: CarouselTemplateKind): TemplateModel => ({ id: CAROUSEL_MAKER, name: CAROUSEL_SLIDE_MODEL, quality: kind === "grid" ? GRID_QUALITY : SLIDE_QUALITY });
const TEMPLATE_MODEL_ID = /^[\w.-]+\/[\w.:/-]+$/;
/** CT1: a stored model read (an id of a model, its name ≤ 120, a quality the bar offers); null = none / not one. Pure. */
export function templateModelOf(v: unknown): TemplateModel | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  if (!id || id.length > 160 || !TEMPLATE_MODEL_ID.test(id)) return null;
  const name = typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 120) : (id.split("/").slice(1).join(" ") || id);
  const quality = (SWAP_QUALITIES as readonly unknown[]).includes(o.quality) ? (o.quality as SwapQuality) : SLIDE_QUALITY;
  return { id, name, quality };
}
export const sameModel = (a: TemplateModel, b: TemplateModel): boolean => a.id === b.id && a.quality === b.quality;
export type CarouselTemplate = {
  /** a saved one's uuid, or "builtin:<key>" */
  id: string;
  /** the built-in it is (a saved copy of one names it too); null = the account's own */
  builtin: string | null;
  /** the position's key: the plan's style ("big", "pool") or "grid" */
  key: string;
  kind: CarouselTemplateKind;
  name: string;
  line: string;
  /** What Gemini is asked */
  ask: string;
  /** The picture prompt (a pose position's when her face shows; the Grid's grid prompt) */
  prompt: string;
  /** a pose position's picture prompt when her face is hidden ("" for the Grid) */
  promptNoFace: string;
  /** CT1: its model (a built-in's: Nano Banana 2) */
  model: TemplateModel;
  updatedAt: string | null;
  /** when the account made it (its own positions keep that order in the list and the bar) */
  createdAt?: string | null;
  /** a built-in the account deleted (the dialog's "Bring back" undoes it); CM1: or one of its own kept out of the bar */
  hidden?: true;
};

/** the built-ins' keys, in the bar's order */
export const CAROUSEL_BUILTIN_KEYS: readonly string[] = [...ENGINE_STYLES, "grid"];
const builtin = (key: string, kind: CarouselTemplateKind, name: string, line: string, t: { ask: string; prompt: string; promptNoFace: string }): CarouselTemplate => ({
  id: `builtin:${key}`, builtin: key, key, kind, name, line, ...t, model: defaultTemplateModel(kind), updatedAt: null,
});
export const CAROUSEL_BUILTINS: readonly CarouselTemplate[] = [
  ...ENGINE_STYLES.map((s) => builtin(s, "pose", STYLE_COPY[s].name, STYLE_COPY[s].meaning, builtinPoseTexts(s))),
  builtin("grid", "grid", GRID_COPY.name, GRID_COPY.meaning, { ...builtinGridTexts(), promptNoFace: "" }),
];
export const isCarouselBuiltin = (k: unknown): k is string => typeof k === "string" && CAROUSEL_BUILTIN_KEYS.includes(k);
const builtinOf = (k: string) => CAROUSEL_BUILTINS.find((t) => t.key === k) ?? null;
/** the account's copy replaces this built-in (the bar's "edited" dot) */
export const isEditedCopy = (t: Pick<CarouselTemplate, "id" | "builtin">): boolean => !!t.builtin && !t.id.startsWith("builtin:");

// ── the parts, as the dialog shows them ──────────────────────────────────────────────────────────────────────────────
export type PartKey = "ask" | "prompt" | "promptNoFace";
export type TemplatePart = { key: PartKey; title: string; model: string; note: string; slots: boolean };
/** the template's parts in order, each with the model it goes to and what goes with it. CM1: `names` = the models picked
 *  in the bar (absent or the defaults = the words as before). */
export function partsOf(t: Pick<CarouselTemplate, "kind" | "key"> & { model?: TemplateModel }, names: CarouselModelNames = DEFAULT_MODEL_NAMES): TemplatePart[] {
  const own = names.reader !== CAROUSEL_READ_MODEL;
  const reader = own ? names.reader : "Gemini";
  const asked = `What ${reader} is asked`;
  const readerAt = `${own ? names.reader : CAROUSEL_READ_MODEL} · with her picture`;
  if (t.kind === "grid") {
    return [
      { key: "ask", title: asked, model: readerAt, note: "It reads her picture once more for the grid and writes the four shots (its answer fills the grid prompt's slots).", slots: false },
      { key: "prompt", title: "The grid prompt", model: `${t.model ? modelAt(t.model.name, t.model.quality) : modelAt(names.grid, names.gridQuality)} · her picture, her face, her bust`, note: "One 2×2 picture of four new views, cut into four slides.", slots: true },
    ];
  }
  // CT1: the template's own model
  const slides = t.model ? modelAt(t.model.name, t.model.quality) : modelAt(names.slides, names.slideQuality);
  return [
    {
      key: "ask", title: asked, model: readerAt,
      note: t.key === "now"
        ? "Now's part is the reading itself: the photo's facts and its two small changes. Every pose position's reading starts with it, Now on or off."
        : `Its line in the one reading of her picture: ${reader} writes one sentence per slide from it.`,
      slots: false,
    },
    { key: "prompt", title: "The picture prompt · her face shows", model: `${slides} · her picture and her face`, note: "One per slide, its slots filled from the reading.", slots: true },
    { key: "promptNoFace", title: "The picture prompt · her face hidden", model: `${slides} · her picture only`, note: `When ${reader} reads her face as hidden, no face picture goes.`, slots: true },
  ];
}

// ── the list ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the dialog's and the bar's list: the pose built-ins (each replaced by the account's copy, when it has one; one it
 *  deleted left out), then its own (a pose position each, in the order made; a duplicate key or an incomplete one left
 *  out), the Grid last */
export function mergeCarouselTemplates(saved: readonly CarouselTemplate[]): CarouselTemplate[] {
  const copies = new Map(saved.filter((t) => t.builtin).map((t) => [t.builtin!, t] as const));
  const builtins = CAROUSEL_BUILTINS.map((b) => {
    const c = copies.get(b.key);
    return c ? { ...c, key: b.key, kind: b.kind, promptNoFace: b.kind === "grid" ? "" : c.promptNoFace } : b;
  }).filter((t) => !t.hidden);
  const seen = new Set<string>(RESERVED_KEYS);
  const own = [...saved]
    .filter((t) => !t.builtin && !t.hidden && t.kind === "pose" && isOwnKey(t.key) && complete(t))
    .sort((a, b) => String(a.createdAt ?? a.updatedAt ?? "").localeCompare(String(b.createdAt ?? b.updatedAt ?? "")) || a.key.localeCompare(b.key))
    .filter((t) => (seen.has(t.key) ? false : (seen.add(t.key), true)));
  // the bar's order: her pose (the built-ins, then the account's own), the Grid last
  return [...builtins.filter((t) => t.kind !== "grid"), ...own, ...builtins.filter((t) => t.kind === "grid")];
}
const complete = (t: Pick<CarouselTemplate, "kind" | "ask" | "prompt" | "promptNoFace">) =>
  !!t.ask.trim() && !!t.prompt.trim() && (t.kind === "grid" || !!t.promptNoFace.trim());
/** the built-ins the account deleted, as the built-in */
export function hiddenCarouselBuiltins(saved: readonly CarouselTemplate[]): CarouselTemplate[] {
  const gone = new Set(saved.filter((t) => t.builtin && t.hidden).map((t) => t.builtin!));
  return CAROUSEL_BUILTINS.filter((t) => gone.has(t.key));
}
/** CM1: a template as the bar's manager lists it — `shown` = it is in the bar (a built-in not deleted for the account,
 *  one of its own not kept out) */
export type ManagedTemplate = CarouselTemplate & { shown: boolean };
/** CM1: every template for the manager, in the bar's order — the pose built-ins (each as the account's copy when it has
 *  one with its texts; a deleted one too, not shown), its own (a kept-out one too, not shown; incomplete ones and a
 *  second of a key left out), the Grid last. Pure. */
export function managedCarouselTemplates(saved: readonly CarouselTemplate[]): ManagedTemplate[] {
  const copies = new Map(saved.filter((t) => t.builtin).map((t) => [t.builtin!, t] as const));
  const builtins: ManagedTemplate[] = CAROUSEL_BUILTINS.map((b) => {
    const c = copies.get(b.key);
    const texts = c && c.ask.trim() ? { ...c, key: b.key, kind: b.kind, promptNoFace: b.kind === "grid" ? "" : c.promptNoFace } : b;
    const { hidden: _h, ...t } = texts;
    void _h;
    return { ...t, shown: !c?.hidden };
  });
  const seen = new Set<string>(RESERVED_KEYS);
  const own = [...saved]
    .filter((t) => !t.builtin && t.kind === "pose" && isOwnKey(t.key) && complete(t))
    .sort((a, b) => String(a.createdAt ?? a.updatedAt ?? "").localeCompare(String(b.createdAt ?? b.updatedAt ?? "")) || a.key.localeCompare(b.key))
    .filter((t) => (seen.has(t.key) ? false : (seen.add(t.key), true)))
    .map(({ hidden, ...t }) => ({ ...t, shown: !hidden }));
  return [...builtins.filter((t) => t.kind !== "grid"), ...own, ...builtins.filter((t) => t.kind === "grid")];
}
/** the bar's rows from the list (positionsOf's `defs`) */
export function positionDefsOf(list: readonly CarouselTemplate[]): PositionDef[] {
  return list.map((t) => {
    const b = t.builtin ? builtinOf(t.builtin) : null;
    const copy = b && isEngineKey(b.key) ? STYLE_COPY[b.key] : b?.kind === "grid" ? GRID_COPY : null;
    // a built-in keeps its short line in the bar unless its copy wrote a new one
    const line = t.line.trim() && (!b || t.line.trim() !== b.line) ? t.line.trim() : (copy?.phone ?? t.line.trim());
    return { key: t.key, name: t.name, meaning: t.line.trim() || copy?.meaning || "", phone: line, grid: t.kind === "grid", own: !t.builtin, edited: isEditedCopy(t), model: t.model ?? defaultTemplateModel(t.kind) };
  });
}
const isEngineKey = (k: string): k is EngineStyle => (ENGINE_STYLES as readonly string[]).includes(k);

// ── the press ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the run's `templates`: for the positions this press makes, only what differs from the code's texts (an own position:
 *  its name and all three) — Now's ask as the reading's start whenever a pose position goes (Now on or off); the Grid's
 *  when grids go. null = nothing differs (the run's inputs as before). Pure. */
export function templatesInputOf(list: readonly CarouselTemplate[], plan: CarouselPlan | null, grids: number): CarouselTemplatesInput | null {
  const out: CarouselTemplatesInput = { v: 1 };
  const styles: string[] = plan?.styles ?? [];
  if (styles.length) {
    const now = list.find((t) => t.key === "now" && t.builtin);
    if (now && now.ask !== builtinOf("now")!.ask) out.reading = now.ask;
    const poses: Record<string, PoseOverride> = {};
    for (const s of styles) {
      const t = list.find((x) => x.key === s);
      if (!t || t.kind !== "pose") continue;
      const b = t.builtin ? builtinOf(t.builtin) : null;
      if (!b) {
        poses[s] = { name: t.name.slice(0, TEMPLATE_LIMITS.name), ask: t.ask, prompt: t.prompt, promptNoFace: t.promptNoFace };
        continue;
      }
      const o: PoseOverride = {};
      if (s !== "now" && t.ask !== b.ask) o.ask = t.ask;
      if (t.prompt !== b.prompt) o.prompt = t.prompt;
      if (t.promptNoFace !== b.promptNoFace) o.promptNoFace = t.promptNoFace;
      if (Object.keys(o).length) poses[s] = o;
    }
    if (Object.keys(poses).length) out.poses = poses;
  }
  if (grids > 0) {
    const g = list.find((t) => t.kind === "grid");
    const b = builtinOf("grid")!;
    const o: { ask?: string; prompt?: string } = {};
    if (g && g.ask !== b.ask) o.ask = g.ask;
    if (g && g.prompt !== b.prompt) o.prompt = g.prompt;
    if (Object.keys(o).length) out.grid = o;
  }
  return out.reading || out.poses || out.grid ? out : null;
}

// ── a new one's key, saving, reading stored values ───────────────────────────────────────────────────────────────────
/** an own position's key from its name: "Pool" → "pool", "By the pool 2" → "bythepool2"; a key taken (or a style's) gets
 *  2, 3… ; nothing usable → "position". Pure. */
export function ownKeyFor(name: string, taken: readonly string[]): string {
  let base = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^[0-9]+/, "").slice(0, 20);
  if (!base) base = "position";
  const used = new Set([...RESERVED_KEYS, ...taken]);
  if (!used.has(base) && OWN_KEY_RE.test(base)) return base;
  for (let i = 2; i < 1000; i++) if (!used.has(`${base}${i}`)) return `${base}${i}`;
  return `${base}${Date.now() % 1000}`;
}
/** why a template cannot be saved (null = it can) */
export function carouselTemplateRefusal(t: { name: unknown; kind?: unknown; ask: unknown; prompt: unknown; promptNoFace?: unknown; line?: unknown; model?: unknown }): string | null {
  if (typeof t.name !== "string" || !t.name.trim()) return "Give it a name.";
  if (t.model !== undefined && t.model !== null && !templateModelOf(t.model)) return "Pick its model again: that one is not a model.";
  if (t.name.trim().length > TEMPLATE_LIMITS.name) return `A name is at most ${TEMPLATE_LIMITS.name} characters.`;
  if (t.line !== undefined && t.line !== null && (typeof t.line !== "string" || t.line.length > TEMPLATE_LIMITS.line)) return `One line is at most ${TEMPLATE_LIMITS.line} characters.`;
  const parts: [unknown, string][] = [[t.ask, "What Gemini is asked"], [t.prompt, "The picture prompt"]];
  if (t.kind !== "grid") parts.push([t.promptNoFace, "The picture prompt with her face hidden"]);
  for (const [v, what] of parts) {
    if (typeof v !== "string" || !v.trim()) return `Write “${what}”.`;
    if (v.length > TEMPLATE_LIMITS.text) return `“${what}” is at most ${TEMPLATE_LIMITS.text} characters.`;
  }
  return null;
}
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
/** a stored template (a workflow_presets row's name + values) */
export function readCarouselTemplate(id: string, name: string, values: unknown, updatedAt: string | null, createdAt: string | null = null): CarouselTemplate {
  const o = isObj(values) ? values : {};
  const b = isCarouselBuiltin(o.builtin) ? builtinOf(o.builtin) : null;
  const kind: CarouselTemplateKind = b ? b.kind : "pose";
  return {
    id,
    builtin: b?.key ?? null,
    key: b?.key ?? (typeof o.key === "string" ? o.key : ""),
    kind,
    name: str(name, TEMPLATE_LIMITS.name) || b?.name || "Position",
    line: str(o.line, TEMPLATE_LIMITS.line),
    ask: str(o.ask, TEMPLATE_LIMITS.text),
    prompt: str(o.prompt, TEMPLATE_LIMITS.text),
    promptNoFace: kind === "grid" ? "" : str(o.promptNoFace, TEMPLATE_LIMITS.text),
    // CT1: its model (none stored = the built-ins' Nano Banana 2)
    model: templateModelOf(o.model) ?? defaultTemplateModel(kind),
    updatedAt,
    createdAt,
    // CM1: a hidden flag on a built-in's row (deleted for the account) or on one of its own (kept out of the bar)
    ...(o.hidden === true ? { hidden: true as const } : {}),
  };
}
