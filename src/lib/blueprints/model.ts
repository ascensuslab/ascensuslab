// The blueprint page's logic, pure (the page and scripts/blueprints-golden.mts read it): one run's state, her pictures
// in a sensible order, a picture reference → its file, and a step's pictures + prompt + settings → the model's inputs.

import { isTemplateAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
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
  /** the Studio prompt template picked for this step (its text went into the prompt word for word); none = absent */
  template?: { id: string; name: string } | null;
};
export type Reel = { id: string; url: string; seconds: number; poster: string | null; handle: string; folder: string | null };
export type Frame = { url: string; at: number };
export type RunState = {
  v: 1;
  /** this reel's id in its batch (stable while reels are added and removed) */
  rid: string;
  blueprint: string;
  characterId: string | null;
  reel: Reel | null;
  /** the reel's first 15 s when it is longer (made once, at the first video Generate) */
  reelCut: string | null;
  /** every frame taken, newest first; `frame` = the one in use */
  frames: Frame[];
  frame: string | null;
  outfit: { id: string; url: string } | null;
  /** a reel handed over (a Trending id) whose clip is still being brought */
  pending?: string;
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

const newRid = () => Math.random().toString(36).slice(2, 10);

export function newRun(bp: Blueprint, characterId: string | null = null): RunState {
  return {
    v: 1,
    rid: newRid(),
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
    const ok = got && Array.isArray(got.pictures) && Array.isArray(got.tries) && typeof got.prompt === "string";
    // a prompt edited over the short-lived {{hair:…}} / {{tattoos:…}} slots (Nov 26) goes back to the blueprint's
    steps[s.key] = ok ? (/\{\{(hair|tattoos):/.test(got.prompt) ? { ...got, prompt: s.prompt } : got) : freshStep(s);
  }
  const tab = r.tab === REEL_TAB || bp.steps.some((s) => s.key === r.tab) ? (r.tab as string) : REEL_TAB;
  return {
    v: 1,
    rid: typeof r.rid === "string" && r.rid ? r.rid : newRid(),
    blueprint: bp.id,
    characterId: typeof r.characterId === "string" ? r.characterId : null,
    reel: r.reel && typeof r.reel.url === "string" ? r.reel : null,
    reelCut: typeof r.reelCut === "string" ? r.reelCut : null,
    frames: Array.isArray(r.frames) ? r.frames.filter((f) => f && typeof f.url === "string") : [],
    frame: typeof r.frame === "string" ? r.frame : null,
    outfit: r.outfit && typeof r.outfit.url === "string" ? r.outfit : null,
    ...(typeof r.pending === "string" && !(r.reel && typeof r.reel.url === "string") ? { pending: r.pending } : {}),
    tab,
    steps,
  };
}

// ── a batch: several reels through the same blueprint ─────────────────────────────────────────────────────────────
/** the reels being worked on together (one character, one blueprint); `active` = the reel on screen (its rid) */
export type Batch = { v: 1; blueprint: string; runs: RunState[]; active: string };

export const newBatch = (bp: Blueprint, characterId: string | null = null): Batch => {
  const r = newRun(bp, characterId);
  return { v: 1, blueprint: bp.id, runs: [r], active: r.rid };
};

/** a stored batch read back (a stored single run becomes a batch of one); junk → null. Pure. */
export function readBatch(v: unknown, bp: Blueprint): Batch | null {
  if (!v || typeof v !== "object") return null;
  const b = v as Partial<Batch>;
  if (!Array.isArray(b.runs)) {
    const one = readRun(v, bp);
    return one ? { v: 1, blueprint: bp.id, runs: [one], active: one.rid } : null;
  }
  if (b.blueprint !== bp.id) return null;
  const runs = b.runs.map((r) => readRun(r, bp)).filter((r): r is RunState => !!r);
  if (!runs.length) return null;
  const active = runs.some((r) => r.rid === b.active) ? (b.active as string) : runs[0].rid;
  return { v: 1, blueprint: bp.id, runs, active };
}

/** reels handed over (Trending's ids) → added to the batch as runs waiting for their clip; an untouched empty reel
 *  (no reel, nothing generated) gives its place. The first new one goes on screen. Pure. */
export function addPending(b: Batch, bp: Blueprint, ids: readonly string[], characterId: string | null): Batch {
  const have = new Set(b.runs.map((r) => r.reel?.id ?? r.pending ?? ""));
  const fresh = ids.filter((id, i) => id && !have.has(id) && ids.indexOf(id) === i);
  const keep = b.runs.filter((r) => r.reel || r.pending || Object.values(r.steps).some((s) => s.tries.length));
  const charId = characterId ?? keep[0]?.characterId ?? b.runs[0]?.characterId ?? null;
  const added = fresh.map((id) => ({ ...newRun(bp, charId), pending: id }));
  const runs = [...keep, ...added].map((r) => (charId ? withCharacter(r, charId) : r));
  if (!runs.length) return newBatch(bp, charId);
  return { ...b, runs, active: added[0]?.rid ?? (runs.some((r) => r.rid === b.active) ? b.active : runs[0].rid) };
}

/** where a reel stands on a step, for the reel strip and the all-reels view */
export type StepStand =
  | { kind: "blocked"; why: string }
  | { kind: "ready" }
  | { kind: "working"; id: string; at: number }
  | { kind: "review"; id: string; url: string }
  | { kind: "chosen"; id: string; url: string }
  | { kind: "failed"; id: string; error: string }
  | { kind: "skipped" };

export type TryLook = { status: "working" | "done" | "failed"; url: string | null; error: string | null };

/** one reel on one step: chosen → its result; else the newest try (working / to review / failed); else whether it can
 *  go (every ticked picture there, a character). `errs` = tries that failed before a row existed. Pure. */
export function standOf(o: {
  bp: Blueprint;
  run: RunState;
  stepKey: string;
  character: Pick<CharacterWithAssets, "assets" | "templates"> | null;
  tries: Readonly<Record<string, TryLook | undefined>>;
  errs?: Readonly<Record<string, string | undefined>>;
}): StepStand {
  const s = o.run.steps[o.stepKey];
  if (!s) return { kind: "blocked", why: "Unknown step." };
  const look = (id: string) => o.tries[id];
  const chosenUrl = (k: string) => {
    const id = o.run.steps[k]?.chosen;
    const t = id ? look(id) : undefined;
    return t?.status === "done" ? t.url : null;
  };
  if (s.chosen) {
    const url = chosenUrl(o.stepKey);
    if (url) return { kind: "chosen", id: s.chosen, url };
  }
  const t0 = s.tries[0];
  if (t0) {
    const err = o.errs?.[t0.id];
    const t = look(t0.id);
    if (err || t?.status === "failed") return { kind: "failed", id: t0.id, error: err ?? t?.error ?? "The run failed." };
    if (!t || t.status === "working") return { kind: "working", id: t0.id, at: t0.at };
    if (t.url) {
      // a newer try is still to review; an older done one may be there too
      return { kind: "review", id: t0.id, url: t.url };
    }
  }
  if (s.skipped) return { kind: "skipped" };
  if (!o.run.characterId) return { kind: "blocked", why: "Pick a character." };
  if (!o.run.reel) return { kind: "blocked", why: o.run.pending ? "Bringing the reel…" : "Pick a reel." };
  const ctx: ResolveCtx = { bp: o.bp, run: o.run, stepKey: o.stepKey, character: o.character, chosenUrl };
  const miss = s.pictures.map((p) => (p.on ? resolveRef(p.ref, ctx) : null)).find((r) => r && !r.url);
  if (miss && "missing" in miss) return { kind: "blocked", why: miss.missing };
  return { kind: "ready" };
}

// ── her pictures ────────────────────────────────────────────────────────────────────────────────────────────────
/** `template` = a composed sheet of her (her made templates, an extra labelled "… sheet"); `picture` = one reference */
export type PicGroup = "picture" | "template";
export type Pic = { ref: PictureRef; url: string; label: string; group: PicGroup };

/** the order her pictures are offered in: her face, the face turned; her body, the body turned and posed; the
 *  expressions; then every other picture of hers. Her templates come apart, in TEMPLATE_ORDER, then her sheets. */
const ORDER: readonly number[] = [1, 2, 3, 4, 5, 8, 9, 10, 11, 6, 7, 12, 13, 14, 15, 16, 17, 18];
const TEMPLATE_ORDER: readonly string[] = ["face-front", "faces", "bodies"];

const templateName = (key: string) => SLOT_TEMPLATES.find((t) => t.key === key)?.name ?? key;

/** every picture of hers, each once: her single pictures (slots in ORDER, then her other extras), then her templates
 *  (the made ones, then the extras labelled as sheets). Pure. */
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
  const extra = (a: CharacterAsset): Pic => ({ ref: `url:${a.url}`, url: a.url, label: a.label?.trim() || a.name?.trim() || "Her picture", group: isTemplateAsset(a) ? "template" : "picture" });
  const rest = all.filter((a) => typeof a.slot !== "number").sort((a, b) => a.sort - b.sort);
  for (const n of ORDER) {
    const a = bySlot.get(n);
    if (a) push({ ref: `slot:${n}`, url: a.url, label: slotDef(n)?.name ?? `Slot ${n}`, group: "picture" });
  }
  for (const a of rest) if (!isTemplateAsset(a)) push(extra(a));
  for (const k of TEMPLATE_ORDER) {
    const url = c.templates?.[k];
    if (url) push({ ref: `template:${k}`, url, label: `${templateName(k)} sheet`, group: "template" });
  }
  for (const a of rest) if (isTemplateAsset(a)) push(extra(a));
  return out;
}

/** her pictures in their two groups, each in characterPictures' order. Pure. */
export function characterPictureGroups(c: Pick<CharacterWithAssets, "assets" | "templates"> | null): { pictures: Pic[]; templates: Pic[] } {
  const all = characterPictures(c);
  return { pictures: all.filter((p) => p.group === "picture"), templates: all.filter((p) => p.group === "template") };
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

type Media = { url: string; kind: "image" | "video" };
/** the model's file fields the pages fill (audio ones never): its lists (uploads) — or, when it has none, its single
 *  uploads — in the schema's order */
export function mediaFieldsOf(fields: readonly FieldSpec[]): FieldSpec[] {
  const shown = fields.filter((f) => !f.hidden && f.accept !== "audio");
  const lists = shown.filter((f) => f.kind === "uploads");
  return lists.length ? lists : shown.filter((f) => f.kind === "upload");
}
const takesKind = (f: FieldSpec, k: "image" | "video") => f.accept === undefined || f.accept === "any" || f.accept === k;
const roomOf = (f: FieldSpec) => (f.kind === "upload" ? 1 : (f.maxItems ?? Infinity));

/** the files in order, each into the first of the model's file fields that takes its kind and has room (Seedance's
 *  pictures → reference_images, its reel → reference_videos; Wan's both → refers). `required` false: room only (does one
 *  more fit?). Pure. */
export function placeMedia(fields: readonly FieldSpec[], media: readonly Media[], required = true): { ok: true; into: Record<string, Media[]> } | { ok: false; error: string } {
  const targets = mediaFieldsOf(fields);
  const into: Record<string, Media[]> = {};
  const single = targets.length > 0 && targets[0].kind === "upload";
  for (const m of media) {
    const f = targets.find((t) => takesKind(t, m.kind) && (into[t.name]?.length ?? 0) < roomOf(t));
    if (f) {
      (into[f.name] ??= []).push(m);
      continue;
    }
    if (!targets.some((t) => takesKind(t, m.kind))) {
      if (!targets.length) return { ok: false, error: "This model takes no files; untick them." };
      return { ok: false, error: m.kind === "video" ? "This model takes pictures only: untick the reel." : "This model takes videos only: untick the pictures." };
    }
    if (single) return { ok: false, error: `This model takes ${targets.length} file${targets.length === 1 ? "" : "s"}; untick ${media.length - targets.length}.` };
    const cap = targets.filter((t) => takesKind(t, m.kind)).reduce((a, t) => a + roomOf(t), 0);
    const n = media.filter((x) => targets.some((t) => takesKind(t, x.kind) && takesKind(t, m.kind))).length;
    return { ok: false, error: `This model takes at most ${cap} ${m.kind === "video" ? "videos" : "files"}; ${n} are ticked.` };
  }
  for (const t of required ? targets : []) {
    if (t.required && !into[t.name]?.length) {
      if (t.kind === "uploads") return { ok: false, error: t.accept === "video" ? "Tick at least one video." : "Tick at least one picture." };
      return { ok: false, error: `This model needs ${t.accept === "video" ? "a video" : "a picture"} for “${t.label}”.` };
    }
  }
  return { ok: true, into };
}

/** the files as the model's inputs (placeMedia, then each field's own shape: a single file's URL, a list of URLs, or
 *  Wan's refers[{ url, type }]). Pure. */
export function mediaInputs(fields: readonly FieldSpec[], media: readonly Media[]): { ok: true; inputs: Record<string, unknown> } | { ok: false; error: string } {
  const placed = placeMedia(fields, media);
  if (!placed.ok) return placed;
  const inputs: Record<string, unknown> = {};
  for (const [name, items] of Object.entries(placed.into)) {
    const f = fields.find((x) => x.name === name)!;
    if (f.kind === "upload") inputs[name] = items[0].url;
    else if (f.itemObject) {
      const { urlKey, typeKey } = f.itemObject;
      inputs[name] = items.map((m) => (typeKey ? { [urlKey]: m.url, [typeKey]: m.kind } : { [urlKey]: m.url }));
    } else inputs[name] = items.map((m) => m.url);
  }
  return { ok: true, inputs };
}

/** a step → the model's inputs: the prompt, the files in order (a list field: Seedream's images[], Wan's refers[{url,
 *  type}]; else the single file fields by what they take), the settings the model has. Pure. */
export function buildInputs(fields: readonly FieldSpec[], step: { prompt: string; settings: Record<string, Value> }, media: readonly { url: string; kind: "image" | "video" }[], reelSeconds: number | null): BuiltInputs {
  const shown = fields.filter((f) => !f.hidden);
  const inputs: Record<string, unknown> = {};
  const promptField = shown.find((f) => f.name === "prompt") ?? shown.find((f) => f.kind === "textarea");
  if (!promptField) return { ok: false, error: "This model takes no prompt." };
  if (!step.prompt.trim()) return { ok: false, error: "Write a prompt first." };
  inputs[promptField.name] = step.prompt;

  const files = mediaInputs(fields, media);
  if (!files.ok) return files;
  Object.assign(inputs, files.inputs);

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

// ── a try opened again (BP9, 2026-11-26 — Bartolic: "have it show exactly all steps inserted in blueprints") ────────
/** what a Generate keeps on its run (params.blueprint): the step as it was set, and the earlier steps' tries in use */
export type StepStamp = {
  v: 1;
  bp: string;
  step: string;
  rid: string;
  characterId: string | null;
  reel: Reel | null;
  frame: string | null;
  outfit: RunState["outfit"];
  model: string;
  prompt: string;
  settings: RunStep["settings"];
  pictures: StepPicture[];
  /** step key → the try in use there when this one was sent (the steps before it) */
  before: Record<string, string>;
  /** the Studio prompt template the prompt came from, when one was picked */
  template?: { id: string; name: string };
};

/** a Generate's stamp. Pure. */
export function stampOf(bp: Blueprint, run: RunState, stepKey: string, model: string): StepStamp {
  const s = run.steps[stepKey];
  const before: Record<string, string> = {};
  for (const st of bp.steps) {
    if (st.key === stepKey) break;
    const c = run.steps[st.key]?.chosen;
    if (c && !run.steps[st.key]?.skipped) before[st.key] = c;
  }
  return {
    v: 1, bp: bp.id, step: stepKey, rid: run.rid, characterId: run.characterId, reel: run.reel, frame: run.frame, outfit: run.outfit,
    model, prompt: s.prompt, settings: s.settings, pictures: s.pictures, before,
    ...(s.template ? { template: { id: s.template.id, name: s.template.name } } : {}),
  };
}

/** a run's params.blueprint read back; anything else → null. Pure. */
export function readStamp(v: unknown): StepStamp | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Partial<StepStamp>;
  if (s.v !== 1 || typeof s.bp !== "string" || typeof s.step !== "string" || typeof s.prompt !== "string" || typeof s.model !== "string" || !Array.isArray(s.pictures)) return null;
  return {
    v: 1, bp: s.bp, step: s.step, rid: typeof s.rid === "string" ? s.rid : "",
    characterId: typeof s.characterId === "string" ? s.characterId : null,
    reel: s.reel && typeof s.reel.url === "string" ? s.reel : null,
    frame: typeof s.frame === "string" ? s.frame : null,
    outfit: s.outfit && typeof s.outfit.url === "string" ? s.outfit : null,
    model: s.model, prompt: s.prompt,
    settings: s.settings && typeof s.settings === "object" ? s.settings : {},
    pictures: s.pictures.filter((p) => p && typeof p.ref === "string").map((p) => ({ ref: p.ref, on: p.on !== false })),
    before: s.before && typeof s.before === "object" ? Object.fromEntries(Object.entries(s.before).filter(([, id]) => typeof id === "string")) : {},
  };
}

/** a Blueprints try's note, "Blueprint · <blueprint> · <step>[ · @handle]" → its parts; anything else → null. Pure. */
export function blueprintNoteOf(note: string | null | undefined): { name: string; label: string; handle: string | null } | null {
  const parts = (note ?? "").split(" · ");
  if (parts[0] !== "Blueprint" || parts.length < 3) return null;
  return { name: parts[1], label: parts[2], handle: parts[3]?.startsWith("@") ? parts[3].slice(1) : null };
}

/** one try as read back for opening: its run id, when, its stamp (null: a try sent before stamps), its note, the
 *  inputs the model got and its model (the row's) */
export type OpenedTry = { id: string; at: number; stamp: StepStamp | null; note: string | null; inputs: Record<string, unknown>; model: string | null };

/** an older try without a stamp: its step from what the model got — the files in order (as added pictures), the
 *  prompt, the other values as settings */
function stepFromInputs(base: RunStep, o: OpenedTry): RunStep {
  const pictures: StepPicture[] = [];
  const settings: RunStep["settings"] = {};
  for (const [k, v] of Object.entries(o.inputs)) {
    if (k === "prompt") continue;
    if (Array.isArray(v)) {
      for (const x of v) {
        const url = typeof x === "string" ? x : x && typeof x === "object" && typeof (x as { url?: unknown }).url === "string" ? (x as { url: string }).url : null;
        if (url) pictures.push({ ref: `url:${url}`, on: true });
      }
    } else if (typeof v === "string" && /^https?:\/\//.test(v)) pictures.push({ ref: `url:${v}`, on: true });
    else if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") settings[k] = v;
  }
  const model = o.model ?? base.model;
  return {
    ...base,
    model,
    prompt: typeof o.inputs.prompt === "string" ? o.inputs.prompt : base.prompt,
    settings: { ...base.settings, ...settings },
    pictures: pictures.length ? pictures : base.pictures,
    tries: [{ id: o.id, at: o.at, model }],
    chosen: o.id,
    skipped: false,
  };
}

/** a try opened again → a run on that step: the reel, the frame, the character and the outfit it had; its step and
 *  every earlier step (`earlier`: the tries that were in use) as they were set, each with that try in use. An older try
 *  without a stamp gives its own step only, from what the model got. Pure. */
export function openedRun(bp: Blueprint, target: OpenedTry, earlier: readonly OpenedTry[] = []): RunState {
  const st = target.stamp;
  const run = newRun(bp, st?.characterId ?? null);
  if (st) {
    run.reel = st.reel;
    run.frame = st.frame;
    run.frames = st.frame ? [{ url: st.frame, at: 0 }] : [];
    run.outfit = st.outfit;
  }
  const label = blueprintNoteOf(target.note)?.label;
  const stepKey = (st && bp.steps.some((s) => s.key === st.step) ? st.step : null) ?? bp.steps.find((s) => s.label === label)?.key ?? bp.steps[0].key;
  const put = (o: OpenedTry, key: string) => {
    const base = run.steps[key];
    if (!base) return;
    const x = o.stamp;
    run.steps[key] = x
      ? { ...base, model: x.model, prompt: x.prompt, settings: { ...x.settings }, pictures: x.pictures, tries: [{ id: o.id, at: o.at, model: x.model }], chosen: o.id, skipped: false }
      : stepFromInputs(base, o);
  };
  for (const o of earlier) if (o.stamp && o.stamp.step !== stepKey) put(o, o.stamp.step);
  put(target, stepKey);
  // an optional step before it with nothing in use was skipped then
  for (const s of bp.steps) {
    if (s.key === stepKey) break;
    if (st && s.optional && !st.before[s.key]) run.steps[s.key] = { ...run.steps[s.key], skipped: true };
  }
  run.tab = stepKey;
  return run;
}
