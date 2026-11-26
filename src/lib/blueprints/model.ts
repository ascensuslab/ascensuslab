// The blueprint page's logic, pure (the page and scripts/blueprints-golden.mts read it): one run's state, her pictures
// in a sensible order, a picture reference → its file, and a step's pictures + prompt + settings → the model's inputs.

import type { CharacterAsset, CharacterWithAssets } from "@/lib/characters";
import { SLOT_TEMPLATES, slotDef } from "@/lib/characterSlots";
import type { FieldSpec } from "@/lib/models/types";
import type { Blueprint, BlueprintStep, PictureRef } from "./types";

// ── one run ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** a Generate press: the one-step run's id (its row carries it as params.workflow.runId) */
export type Try = { id: string; at: number; model: string };
export type StepPicture = { ref: PictureRef; on: boolean };
export type RunStep = {
  model: string;
  prompt: string;
  settings: Record<string, string | number | boolean>;
  pictures: StepPicture[];
  /** newest first */
  tries: Try[];
  /** the try whose result goes on (its id); null = none yet */
  chosen: string | null;
  skipped: boolean;
};
export type Reel = { id: string; url: string; seconds: number; poster: string | null; handle: string; folder: string | null };
export type Frame = { url: string; at: number };
export type RunState = {
  v: 1;
  blueprint: string;
  characterId: string | null;
  reel: Reel | null;
  /** the reel's first 15 s when it is longer (made once, at the first video Generate) */
  reelCut: string | null;
  /** every frame taken, newest first; `frame` = the one in use */
  frames: Frame[];
  frame: string | null;
  outfit: { id: string; url: string } | null;
  /** "reel" or a step's key */
  tab: string;
  steps: Record<string, RunStep>;
};

export const REEL_TAB = "reel";
/** Wan's and Seedance's reference video: at most 15 s */
export const REF_VIDEO_MAX_S = 15;

export const freshStep = (s: BlueprintStep): RunStep => ({
  model: s.model,
  prompt: s.prompt,
  settings: { ...s.settings },
  pictures: s.pictures.map((ref) => ({ ref, on: true })),
  tries: [],
  chosen: null,
  skipped: false,
});

export function newRun(bp: Blueprint, characterId: string | null = null): RunState {
  return {
    v: 1,
    blueprint: bp.id,
    characterId,
    reel: null,
    reelCut: null,
    frames: [],
    frame: null,
    outfit: null,
    tab: REEL_TAB,
    steps: Object.fromEntries(bp.steps.map((s) => [s.key, freshStep(s)])),
  };
}

/** another character for a run: the reel and its frames stay; every step's tries and the results in use go (they were
 *  made with the other character — a later step would take her picture; they stay in History). Same one → unchanged. Pure. */
export function withCharacter(r: RunState, characterId: string): RunState {
  if (r.characterId === characterId) return r;
  const steps = Object.fromEntries(Object.entries(r.steps).map(([k, s]) => [k, { ...s, tries: [], chosen: null, skipped: false }]));
  return { ...r, characterId, steps };
}

/** a stored run read back: the same blueprint, every step present (a step added to the blueprint since: fresh);
 *  anything unreadable → null (the page starts a new run). Pure. */
export function readRun(v: unknown, bp: Blueprint): RunState | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Partial<RunState>;
  if (r.v !== 1 || r.blueprint !== bp.id || !r.steps || typeof r.steps !== "object") return null;
  const steps: Record<string, RunStep> = {};
  for (const s of bp.steps) {
    const got = (r.steps as Record<string, RunStep | undefined>)[s.key];
    steps[s.key] = got && Array.isArray(got.pictures) && Array.isArray(got.tries) && typeof got.prompt === "string" ? got : freshStep(s);
  }
  const tab = r.tab === REEL_TAB || bp.steps.some((s) => s.key === r.tab) ? (r.tab as string) : REEL_TAB;
  return {
    v: 1,
    blueprint: bp.id,
    characterId: typeof r.characterId === "string" ? r.characterId : null,
    reel: r.reel && typeof r.reel.url === "string" ? r.reel : null,
    reelCut: typeof r.reelCut === "string" ? r.reelCut : null,
    frames: Array.isArray(r.frames) ? r.frames.filter((f) => f && typeof f.url === "string") : [],
    frame: typeof r.frame === "string" ? r.frame : null,
    outfit: r.outfit && typeof r.outfit.url === "string" ? r.outfit : null,
    tab,
    steps,
  };
}

// ── her pictures ────────────────────────────────────────────────────────────────────────────────────────────────
export type Pic = { ref: PictureRef; url: string; label: string };

/** the order her pictures are offered in: her face, the face sheets, the face turned; her body, the body sheet, the
 *  body turned and posed; the expressions; then every other picture of hers */
const ORDER: readonly (number | string)[] = [1, "face-front", "faces", 2, 3, 4, 5, 8, "bodies", 9, 10, 11, 6, 7, 12, 13, 14, 15, 16, 17, 18];

const templateName = (key: string) => SLOT_TEMPLATES.find((t) => t.key === key)?.name ?? key;

/** every picture of hers, in ORDER, each once. Pure. */
export function characterPictures(c: Pick<CharacterWithAssets, "assets" | "templates"> | null): Pic[] {
  if (!c) return [];
  const all: CharacterAsset[] = Object.values(c.assets ?? {}).flat();
  const bySlot = new Map<number, CharacterAsset>();
  for (const a of all) if (typeof a.slot === "number" && !bySlot.has(a.slot)) bySlot.set(a.slot, a);
  const out: Pic[] = [];
  const seen = new Set<string>();
  const push = (p: Pic) => {
    if (!p.url || seen.has(p.url)) return;
    seen.add(p.url);
    out.push(p);
  };
  for (const o of ORDER) {
    if (typeof o === "number") {
      const a = bySlot.get(o);
      if (a) push({ ref: `slot:${o}`, url: a.url, label: slotDef(o)?.name ?? `Slot ${o}` });
    } else {
      const url = c.templates?.[o];
      if (url) push({ ref: `template:${o}`, url, label: `${templateName(o)} sheet` });
    }
  }
  const rest = all.filter((a) => typeof a.slot !== "number").sort((a, b) => a.sort - b.sort);
  for (const a of rest) push({ ref: `url:${a.url}`, url: a.url, label: a.label?.trim() || a.name?.trim() || "Her picture" });
  return out;
}

// ── a reference → its file ──────────────────────────────────────────────────────────────────────────────────────
export type Resolved = { ref: PictureRef; label: string; url: string; kind: "image" | "video" } | { ref: PictureRef; label: string; url: null; missing: string };

const VIDEO_RE = /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i;
export const kindOfUrl = (url: string): "image" | "video" => (VIDEO_RE.test(url) ? "video" : "image");

export type ResolveCtx = {
  bp: Blueprint;
  run: RunState;
  /** the step being filled */
  stepKey: string;
  character: Pick<CharacterWithAssets, "assets" | "templates"> | null;
  /** a step's chosen result (its output's address), null = none / not done yet */
  chosenUrl: (stepKey: string) => string | null;
};

/** the result chosen in the nearest earlier step that has one (skipped steps are passed over) */
export function latestBefore(ctx: Pick<ResolveCtx, "bp" | "run" | "stepKey" | "chosenUrl">): { step: BlueprintStep; url: string } | null {
  const i = ctx.bp.steps.findIndex((s) => s.key === ctx.stepKey);
  for (let k = (i < 0 ? ctx.bp.steps.length : i) - 1; k >= 0; k--) {
    const s = ctx.bp.steps[k];
    if (ctx.run.steps[s.key]?.skipped) continue;
    const url = ctx.chosenUrl(s.key);
    if (url) return { step: s, url };
  }
  return null;
}

const norm = (t: string | null | undefined) => (t ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** one reference → its file and its name, or why it has none yet. "a|b" = the first of them she has (else a's
 *  reason). Pure. */
export function resolveRef(ref: PictureRef, ctx: ResolveCtx): Resolved {
  if (ref.includes("|")) {
    const tries = ref.split("|").map((r) => resolveOne(r, ctx));
    const hit = tries.find((t) => t.url) ?? tries[0];
    return { ...hit, ref };
  }
  return resolveOne(ref, ctx);
}

function resolveOne(ref: PictureRef, ctx: ResolveCtx): Resolved {
  const miss = (label: string, missing: string): Resolved => ({ ref, label, url: null, missing });
  const ok = (label: string, url: string): Resolved => ({ ref, label, url, kind: kindOfUrl(url) });
  if (ref === "frame") return ctx.run.frame ? ok("Frame", ctx.run.frame) : miss("Frame", "Pick a frame on the Reel tab.");
  if (ref === "reel") return ctx.run.reel ? ok("Reel", ctx.run.reel.url) : miss("Reel", "Pick a reel on the Reel tab.");
  if (ref === "outfit") return ctx.run.outfit ? ok("Outfit", ctx.run.outfit.url) : miss("Outfit", "Pick an outfit below.");
  if (ref === "latest") {
    const l = latestBefore(ctx);
    return l ? ok(`${l.step.label} result`, l.url) : miss("Her picture", "Choose a result in an earlier step first.");
  }
  if (ref.startsWith("step:")) {
    const key = ref.slice(5);
    const s = ctx.bp.steps.find((x) => x.key === key);
    const label = `${s?.label ?? key} result`;
    const url = ctx.chosenUrl(key);
    return url ? ok(label, url) : miss(label, `Choose a ${s?.label ?? key} result first.`);
  }
  if (ref.startsWith("slot:") || ref.startsWith("template:")) {
    const pic = characterPictures(ctx.character).find((p) => p.ref === ref);
    const n = ref.startsWith("slot:") ? Number(ref.slice(5)) : NaN;
    const label = Number.isFinite(n) ? (slotDef(n)?.name ?? ref) : `${templateName(ref.slice(9))} sheet`;
    if (!ctx.character) return miss(label, "Pick a character on the Reel tab.");
    return pic ? ok(label, pic.url) : miss(label, "She has no picture there yet (her page in Characters).");
  }
  if (ref.startsWith("label:")) {
    const name = ref.slice(6);
    if (!ctx.character) return miss(name, "Pick a character on the Reel tab.");
    const a = Object.values(ctx.character.assets ?? {}).flat().find((x) => norm(x.label) === norm(name));
    return a ? ok(a.label?.trim() || name, a.url) : miss(name, `She has no picture labelled “${name}” (her page in Characters).`);
  }
  if (ref.startsWith("url:")) return ok("Added", ref.slice(4));
  return miss(ref, "Unknown picture.");
}

// ── the model's inputs ──────────────────────────────────────────────────────────────────────────────────────────
type Value = string | number | boolean;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** a setting's value as the model takes it: "reel" duration → the reel's whole seconds (2–15); a select's value as
 *  its option's type (the option nearest a number when the exact one is missing). Pure. */
export function settingValue(f: FieldSpec, v: Value, reelSeconds: number | null): Value {
  let out: Value = v;
  if (f.name === "duration" && v === "reel") out = clamp(Math.round(reelSeconds ?? 5), 2, REF_VIDEO_MAX_S);
  const opts = f.options;
  if (opts?.length) {
    const exact = opts.find((o) => String(o.value) === String(out));
    if (exact) return exact.value;
    const n = Number(out);
    const nums = opts.filter((o) => typeof o.value === "number" && (o.value as number) > 0);
    if (Number.isFinite(n) && nums.length) return nums.reduce((a, b) => (Math.abs((b.value as number) - n) < Math.abs((a.value as number) - n) ? b : a)).value;
    return out;
  }
  if ((f.kind === "integer" || f.kind === "number" || f.kind === "slider") && typeof out === "string" && out.trim() && Number.isFinite(Number(out))) return Number(out);
  return out;
}

/** the settings the page shows for a model: its select fields among these, in this order */
export const SETTING_FIELDS = ["size", "aspect_ratio", "ratio", "resolution", "duration", "output_format"] as const;
export const shownSettings = (fields: readonly FieldSpec[]): FieldSpec[] =>
  SETTING_FIELDS.map((n) => fields.find((f) => f.name === n && !f.hidden && f.kind !== "upload" && f.kind !== "uploads")).filter((f): f is FieldSpec => !!f);

export type BuiltInputs = { ok: true; inputs: Record<string, unknown> } | { ok: false; error: string };

/** a step → the model's inputs: the prompt, the files in order (a list field: Seedream's images[], Wan's refers[{url,
 *  type}]; else the single file fields by what they take), the settings the model has. Pure. */
export function buildInputs(fields: readonly FieldSpec[], step: { prompt: string; settings: Record<string, Value> }, media: readonly { url: string; kind: "image" | "video" }[], reelSeconds: number | null): BuiltInputs {
  const shown = fields.filter((f) => !f.hidden);
  const inputs: Record<string, unknown> = {};
  const promptField = shown.find((f) => f.name === "prompt") ?? shown.find((f) => f.kind === "textarea");
  if (!promptField) return { ok: false, error: "This model takes no prompt." };
  if (!step.prompt.trim()) return { ok: false, error: "Write a prompt first." };
  inputs[promptField.name] = step.prompt;

  const list = shown.find((f) => f.kind === "uploads" && f.accept !== "audio");
  if (list) {
    if (list.itemObject) {
      const { urlKey, typeKey } = list.itemObject;
      inputs[list.name] = media.map((m) => (typeKey ? { [urlKey]: m.url, [typeKey]: m.kind } : { [urlKey]: m.url }));
    } else {
      const takesVideo = list.accept === "video" || list.accept === "any";
      if (media.some((m) => m.kind === "video") && !takesVideo) return { ok: false, error: "This model takes pictures only: untick the reel." };
      inputs[list.name] = media.map((m) => m.url);
    }
    if (list.maxItems && media.length > list.maxItems) return { ok: false, error: `This model takes at most ${list.maxItems} files; ${media.length} are ticked.` };
    if (list.required && !media.length) return { ok: false, error: "Tick at least one picture." };
  } else {
    const singles = shown.filter((f) => f.kind === "upload" && f.accept !== "audio");
    const left = [...media];
    for (const f of singles) {
      const k = left.findIndex((m) => f.accept === "any" || f.accept === undefined || f.accept === m.kind);
      if (k >= 0) inputs[f.name] = left.splice(k, 1)[0].url;
      else if (f.required) return { ok: false, error: `This model needs ${f.accept === "video" ? "a video" : "a picture"} for “${f.label}”.` };
    }
    if (left.length) return { ok: false, error: `This model takes ${singles.length || "no"} file${singles.length === 1 ? "" : "s"}; untick ${left.length}.` };
  }

  for (const [name, v] of Object.entries(step.settings)) {
    const f = shown.find((x) => x.name === name);
    if (!f || f.kind === "upload" || f.kind === "uploads" || name === promptField.name) continue;
    inputs[name] = settingValue(f, v, reelSeconds);
  }
  return { ok: true, inputs };
}

// ── what comes next ─────────────────────────────────────────────────────────────────────────────────────────────
export type Next = { label: string; to: string | null; enabled: boolean; why?: string; skip?: boolean };

/** the button at the top right: the next tab, and whether it can go yet. Pure. */
export function nextOf(bp: Blueprint, run: RunState, chosenUrl: (k: string) => string | null): Next {
  const order = [REEL_TAB, ...bp.steps.map((s) => s.key)];
  const i = order.indexOf(run.tab);
  const to = order[i + 1] ?? null;
  const toLabel = to ? (bp.steps.find((s) => s.key === to)?.label ?? to) : null;
  if (run.tab === REEL_TAB) {
    const why = !run.characterId ? "Pick a character." : !run.reel ? "Pick a reel." : !run.frame ? "Take a frame." : undefined;
    return { label: `Next: ${toLabel}`, to, enabled: !why, ...(why ? { why } : {}) };
  }
  const step = bp.steps.find((s) => s.key === run.tab);
  if (!step) return { label: "Next", to: null, enabled: false };
  const has = !!chosenUrl(step.key);
  if (!to) return { label: "New reel", to: REEL_TAB, enabled: has, ...(has ? {} : { why: "Choose a video first." }) };
  if (!has && step.optional) return { label: `Skip to ${toLabel}`, to, enabled: true, skip: true };
  return { label: `Next: ${toLabel}`, to, enabled: has, ...(has ? {} : { why: "Choose a result first." }) };
}
