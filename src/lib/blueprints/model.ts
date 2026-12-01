// The model-input helpers the Studio shares, pure (born on the old Blueprints test page, 2026-11-24; the page itself
// gave way to Blueprint mode on 2026-12-01 — src/lib/blueprintMode): her pictures in a sensible order (the library
// sheet's Characters tab), a model's file fields, the files placed into them, and a try → the model's inputs
// (scripts/blueprints-golden.mts, scripts/studio-play-golden.mts).

import { isTemplateAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { SLOT_TEMPLATES, slotDef } from "@/lib/characterSlots";
import type { FieldSpec } from "@/lib/models/types";
import { REF_VIDEO_MAX_S } from "@/lib/studio/play";

// ── her pictures ────────────────────────────────────────────────────────────────────────────────────────────────
/** `template` = a composed sheet of her (her made templates, an extra labelled "… sheet"); `picture` = one reference */
export type PicGroup = "picture" | "template";
/** `ref`: "slot:<n>", "template:<key>" or "url:<address>" */
export type Pic = { ref: string; url: string; label: string; group: PicGroup };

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
