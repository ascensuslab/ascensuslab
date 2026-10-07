// Workflows — presets (docs/WORKFLOWS.md §4 "PP", 2026-10-07 — Daniel: "save them and reuse them"; decided the same
// day: "presets = a workflow + saved values"). A preset is VALUES keyed by a definition's input keys; this file makes
// and checks them. Pure and client-safe (the runner bar and the editor import it in the browser; the MCP and the
// routes on the server): no Node imports, no database — every lookup a caller can make (the user's characters, the
// wardrobe) comes in as data.
//   • presetValuesFor(def, values) — a preset's values against a definition: an unknown key is an error with its path
//     ("values.clipUrl"); a missing input takes its default; a required input without a value is NOT an error (a
//     preset may be partial — the brief's "9 of 11 saved"; `missing` lists every input left without a value, for the
//     runner to ask). null = no value. Each value is checked by its input's type (a select in its options, a number in
//     min–max, text ≤ maxLength, a list ≤ maxItems) and by the PICTURE RULE below. `{ mode: "run" }` (the MCP's and the
//     routes' run inputs, Fable 2026-10-07): a required input without a value or a default IS an error ("… is required"),
//     and an asset-backed input also takes a URL on our storage (the character / wardrobe nodes resolve either — the
//     MCP's generate_video already takes own-file URLs as picked versions); a foreign, blob or data: URL is still
//     refused in the same words. Everything else is the preset mode's.
//   • the picture rule (pictureKind): a picture is saved BY ASSET ID where the input is asset-backed — the widgets
//     character · outfit · background · face · refs, else the types character · outfit · background · asset — and BY
//     URL (a file on our storage) where it is a loose file — the widgets clip · photo · misc · refs-grid · upload ·
//     uploads, else the types image · video · audio · file (a list: its item type). Both are resolved at run time, so
//     a deleted picture refuses in today's words. A URL in an asset-backed input, an id in a loose-file one, a blob
//     (an upload that never finished) or a file off our storage is an error with its path.
//   • presetFromRow(row, lookups?) — the inverse of the bars' Reuse (useStudioState.applyReuse): a Wan row → the Video
//     built-in's values (params.job + params.settings; params.analysis with people or assignments → analyze), a swap
//     row → Image (params.swap), an upscale row → Upscale (readUpscaleParams: the source video's file as `source` — a
//     finished video's too —, the row's character as `characterId`), a carousel slide → Carousel
//     (readCarouselParams); a RAW run a workflow made (params.run + params.workflow — RB1, 2026-10-07, Daniel: "in the
//     end I want the workflows to be raw … our current setups … from raw building blocks": the built-ins' paid step is
//     the generic `model` node) → the built-in its model belongs to (RUN_MODEL_BUILTIN: Wan 3.0 → Video, the upscaler
//     → Upscale, Nano Banana 2 edit → Carousel; params.workflow.slug first when the stamp names a built-in): with the
//     workflow run in `lookups.runs`, ITS inputs exactly (Run again); without it, what the row itself says —
//     params.run.inputs (the clip and pictures in `refers`, the settings, the upscaler's video_url, a slide's images)
//     + the character (character_id, params.characterIds) + params.analysisUsd (analyze) — and the rest (notes, extra,
//     props, a carousel's plan) said in `dropped` (it lives on the workflow run); anything else → null.
//   • barSnapshotToValues(mode, snapshot, lookups?) — a bar's Generate snapshot (useWanVideo's snapshot(),
//     useSwapImage's snapshot(), useUpscale's snapshot(), useCarousel's CarouselLaunch — the Carousel bar has no
//     snapshot(); generate() builds that object) → the built-in's values, one mapping per bar (each field's source is
//     named beside it).
// A row or a snapshot holds the pictures it ran with as URLs, the built-ins name them by id (a person = a saved
// character + its picked versions + an outfit; the background = a wardrobe id): `lookups` (the user's characters with
// their versions, the wardrobe) turn a URL back into its id the way the bars' Reuse does (restoreRefPicks /
// reusedVideoPicks: matched by URL, the ★ default = no pick). What cannot be carried — a person without a saved
// character, a picture that is no version any more, an outfit or background not in the wardrobe — is left out and
// said in `dropped` (words for the person, never a provider's name).

import { defaultAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { NANO_EDIT_MODEL, readCarouselParams } from "@/lib/carousel/types";
import { readRunParams, type RunParams } from "@/lib/models/types";
import { readUpscaleParams, type GenRow } from "@/lib/jobs";
import { isOwnStorageUrl } from "@/lib/media";
import type { WardrobeItem } from "@/lib/wardrobe";
import type { CarouselLaunch } from "@/components/studio/useCarousel";
import type { SwapSnapshot } from "@/components/studio/useSwapImage";
import type { UpscaleSnapshot } from "@/components/studio/useUpscale";
import type { WanSnapshot } from "@/components/studio/useWanVideo";
import {
  BUILTIN_PREFIX, builtinSlugOf,
  type BuiltinSlug, type InputSpec, type ValidationError, type WorkflowDefinition, type WorkflowRunRow,
} from "./types";

// ── the picture rule ─────────────────────────────────────────────────────────────────────────────────────────
export type PictureKind = "asset" | "file";
/** saved by asset id (a character, an outfit, a background, a face version, the picked versions) */
export const ASSET_WIDGETS: readonly string[] = ["character", "outfit", "background", "face", "refs"];
/** saved by URL (a loose file: the clip, a photo, the props, the extras, an upload) */
export const FILE_WIDGETS: readonly string[] = ["clip", "photo", "misc", "refs-grid", "upload", "uploads"];
export const ASSET_TYPES: readonly string[] = ["character", "outfit", "background", "asset"];
export const FILE_TYPES: readonly string[] = ["image", "video", "audio", "file"];

/** How an input's pictures are saved: "asset" (by id), "file" (by URL), null (not a picture). The widget decides
 *  first, then the type (a list: its item type). */
export function pictureKind(input: Pick<InputSpec, "type" | "widget" | "item">): PictureKind | null {
  if (input.widget && ASSET_WIDGETS.includes(input.widget)) return "asset";
  if (input.widget && FILE_WIDGETS.includes(input.widget)) return "file";
  const t = input.type === "list" ? input.item : input.type;
  if (t && ASSET_TYPES.includes(t)) return "asset";
  if (t && FILE_TYPES.includes(t)) return "file";
  return null;
}

// ── small readers ────────────────────────────────────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
const toId = (v: unknown): string | null => (isUuid(v) ? v.toLowerCase() : null);
const URLISH_RE = /^(https?:|blob:|data:)/i;
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const text = (v: unknown): string => (typeof v === "string" ? v : "");
/** a stored picture (a URL, or {url, name?}) → its URL, "" when none */
const picUrl = (v: unknown): string => (typeof v === "string" ? v : text(obj(v).url));
const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
const say = (v: unknown): string => {
  const s = typeof v === "string" ? `"${v}"` : JSON.stringify(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

// ── presetValuesFor ──────────────────────────────────────────────────────────────────────────────────────────
export type PresetValuesResult =
  | { ok: true; values: Record<string, unknown>; missing: string[] }
  | { ok: false; errors: ValidationError[] };
/** "preset" (the default): partial values, pictures by the picture rule · "run": a run's inputs (see the header) */
export type PresetValuesMode = "preset" | "run";
export type PresetValuesOptions = { mode?: PresetValuesMode };

/** A preset's values against `def` (see the header). The values come back cleaned: in the definition's input order,
 *  the defaults filled, a loose file as its URL (a `{ url, name?, label }` keeps its label — a prop), ids lowercased. */
export function presetValuesFor(
  def: Pick<WorkflowDefinition, "inputs"> & { name?: string },
  values: unknown,
  opts: PresetValuesOptions = {},
): PresetValuesResult {
  const mode: PresetValuesMode = opts.mode === "run" ? "run" : "preset";
  if (values !== undefined && values !== null && !isObj(values)) {
    return { ok: false, errors: [{ path: "values", message: "The values are an object keyed by the workflow's input keys." }] };
  }
  const given = obj(values);
  const errors: ValidationError[] = [];
  const keys = def.inputs.map((i) => i.key);
  for (const k of Object.keys(given)) {
    if (!keys.includes(k)) {
      errors.push({
        path: `values.${k}`,
        message: `No input "${k}" in ${def.name ? `"${def.name}"` : "this workflow"} — its inputs are ${keys.join(", ") || "none"}.`,
      });
    }
  }
  const out: Record<string, unknown> = {};
  const missing: string[] = [];
  for (const input of def.inputs) {
    const v = given[input.key];
    if (v === undefined || v === null) {
      if (input.default !== undefined && input.default !== null) out[input.key] = clone(input.default);
      else {
        missing.push(input.key);
        // a preset may be partial; a run may not
        if (mode === "run" && input.required === true) {
          errors.push({ path: `values.${input.key}`, message: `${label(input)} is required — a run needs a value for it.` });
        }
      }
      continue;
    }
    const checked = checkValue(input, v, `values.${input.key}`, errors, mode);
    if (checked !== undefined) out[input.key] = checked;
  }
  return errors.length ? { ok: false, errors } : { ok: true, values: out, missing };
}

/** One input's value → the cleaned value (errors pushed with their paths; undefined when it is refused). */
function checkValue(input: InputSpec, v: unknown, path: string, errors: ValidationError[], mode: PresetValuesMode): unknown {
  const kind = pictureKind(input);
  if (input.type === "list") {
    if (!Array.isArray(v)) {
      errors.push({ path, message: `${label(input)} is a list.` });
      return undefined;
    }
    if (input.maxItems !== undefined && v.length > input.maxItems) {
      errors.push({ path, message: `${label(input)} takes at most ${input.maxItems}; this has ${v.length}.` });
      return undefined;
    }
    const n = errors.length;
    const items = v.map((x, i) =>
      kind === "asset"
        ? checkAsset(x, `${path}[${i}]`, errors, mode)
        : kind === "file"
          ? checkFile(x, `${path}[${i}]`, errors, true)
          : checkScalar({ ...input, type: input.item ?? "json" }, x, `${path}[${i}]`, errors),
    );
    return errors.length > n ? undefined : items;
  }
  if (kind === "asset") return checkAsset(v, path, errors, mode);
  if (kind === "file") return checkFile(v, path, errors, false);
  return checkScalar(input, v, path, errors);
}

const label = (input: Pick<InputSpec, "key" | "label">): string => (input.label ? `${input.label} (${input.key})` : `"${input.key}"`);

/** a value that is no picture: the type's own check */
function checkScalar(input: InputSpec, v: unknown, path: string, errors: ValidationError[]): unknown {
  const bad = (message: string) => {
    errors.push({ path, message });
    return undefined;
  };
  switch (input.type) {
    case "text": {
      if (typeof v !== "string") return bad(`${label(input)} is text, not ${say(v)}.`);
      if (input.maxLength !== undefined && v.length > input.maxLength) {
        return bad(`${label(input)} is ${v.length.toLocaleString("en-US")} characters; it takes at most ${input.maxLength.toLocaleString("en-US")}.`);
      }
      return v;
    }
    case "number": {
      if (typeof v !== "number" || !Number.isFinite(v)) return bad(`${label(input)} is a number, not ${say(v)}.`);
      if ((input.min !== undefined && v < input.min) || (input.max !== undefined && v > input.max)) {
        return bad(`${label(input)} is ${v}; it takes ${input.min ?? "…"} to ${input.max ?? "…"}.`);
      }
      return v;
    }
    case "boolean":
      return typeof v === "boolean" ? v : bad(`${label(input)} is on or off (true / false), not ${say(v)}.`);
    case "select": {
      const opts = input.options;
      if (opts && opts.length) {
        return (opts as readonly unknown[]).includes(v) ? v : bad(`${label(input)} is one of ${opts.join(", ")} — not ${say(v)}.`);
      }
      return typeof v === "string" || typeof v === "number" ? v : bad(`${label(input)} is a choice, not ${say(v)}.`);
    }
    default:
      // json · trending (and a list's item of those): any JSON value
      return clone(v);
  }
}

/** an asset-backed value: every string in it an id (a UUID, lowercased); null = none; never a URL — in a run, also a
 *  URL on our storage (a foreign / blob / data: one refused as a loose file's would be) */
function checkAsset(v: unknown, path: string, errors: ValidationError[], mode: PresetValuesMode): unknown {
  if (v === null) return null;
  if (typeof v === "string") {
    if (isUuid(v)) return v.toLowerCase();
    if (mode === "run" && URLISH_RE.test(v)) return fileUrl(v, path, errors);
    errors.push({
      path,
      message: URLISH_RE.test(v)
        ? "This picture is saved by its id, not a URL — it is resolved when the preset runs, so a deleted one refuses."
        : `Not an id: ${say(v)}.`,
    });
    return undefined;
  }
  if (Array.isArray(v)) return v.map((x, i) => checkAsset(x, `${path}[${i}]`, errors, mode));
  if (isObj(v)) {
    const out: Obj = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = checkAsset(x, `${path}.${k}`, errors, mode);
    return out;
  }
  errors.push({ path, message: `Not an id: ${say(v)}.` });
  return undefined;
}

/** a loose file: a URL on our storage; `{ url, name?, label }` (a prop) keeps its label, any other object becomes its
 *  URL (a slot's name, size, preview … are the browser's) */
function checkFile(v: unknown, path: string, errors: ValidationError[], inList: boolean): unknown {
  if (typeof v === "string") return fileUrl(v, path, errors);
  if (isObj(v) && typeof v.url === "string") {
    const url = fileUrl(v.url, `${path}.url`, errors);
    if (url === undefined) return undefined;
    if (!inList || typeof v.label !== "string") return url;
    return { url, ...(typeof v.name === "string" && v.name ? { name: v.name } : {}), label: v.label };
  }
  errors.push({ path, message: `Not a file: ${say(v)} — a picture or clip here is saved by its URL.` });
  return undefined;
}
function fileUrl(v: string, path: string, errors: ValidationError[]): string | undefined {
  if (isOwnStorageUrl(v)) return v;
  errors.push({
    path,
    message: isUuid(v)
      ? "This is a loose file: it is saved by its URL, not an id."
      : /^(blob:|data:)/i.test(v)
        ? "This file is still only in this browser (its upload did not finish) — a preset keeps files on our storage."
        : "This file must be on our storage (an upload, a finished generation, a wardrobe or character picture).",
  });
  return undefined;
}

// ── lookups: a URL back to its id ────────────────────────────────────────────────────────────────────────────
export type PresetLookups = {
  /** the user's characters with their versions (fetchCharacters / the store's list) */
  characters?: readonly CharacterWithAssets[];
  /** the user's wardrobe (fetchWardrobe()) — an outfit / background picture's URL → its id */
  wardrobe?: readonly Pick<WardrobeItem, "id" | "url" | "kind">[];
  /** the workflow runs the rows were made by (workflow_runs — GET /api/workflows/runs/<id>, get_run): a raw run's row
   *  (params.workflow.runId) → that run's own inputs, exactly (RB1) */
  runs?: readonly Pick<WorkflowRunRow, "id" | "workflow_slug" | "inputs">[];
};

export type BuiltinRef = `${typeof BUILTIN_PREFIX}${BuiltinSlug}`;
/** what presetFromRow / barSnapshotToValues answer: the built-in, its values, what could not be carried (words) */
export type PresetDraft = { workflow: BuiltinRef; values: Record<string, unknown>; dropped: string[] };

const ROLES: readonly CharacterRole[] = ["face", "body", "expressions"];
const ROLE_WORD: Record<CharacterRole, string> = { face: "face picture", body: "body picture", expressions: "expression sheet" };

const findCharacter = (lookups: PresetLookups | undefined, id: string | null): CharacterWithAssets | null =>
  (id && lookups?.characters?.find((c) => c.id.toLowerCase() === id)) || null;
/** a wardrobe picture by URL (the kind asked for first) */
function wardrobeId(lookups: PresetLookups | undefined, url: string, kind: "outfit" | "background"): string | null {
  const all = lookups?.wardrobe ?? [];
  const w = all.find((x) => x.url === url && x.kind === kind) ?? all.find((x) => x.url === url);
  return w ? w.id.toLowerCase() : null;
}

/** One person of a Video job (a row's params.job.characters[i] or the bar's form) → the Video built-in's character
 *  entry `{ characterId, outfitId?, refAssets? }` — refAssets = the roles whose picture is a version other than the
 *  ★ default (the bars' rule); outfitId absent = the character's default outfit, null = none, an id = a wardrobe
 *  outfit. null when the person has no saved character (said in `dropped`). */
function personEntry(
  p: { characterId: string | null; name?: string; face?: unknown; body?: unknown; expressions?: unknown; outfit?: unknown },
  i: number,
  lookups: PresetLookups | undefined,
  dropped: string[],
): Obj | null {
  const who = `Person ${i + 1}${p.name?.trim() ? ` (${p.name.trim()})` : ""}`;
  if (!p.characterId) {
    dropped.push(`${who} has no saved character — a preset carries people as saved characters, so this one is left out.`);
    return null;
  }
  const c = findCharacter(lookups, p.characterId);
  if (lookups?.characters && !c) {
    // params.characterIds is a copy: a character deleted since is still named there
    dropped.push(`${who}'s character is not among the characters any more — this one is left out.`);
    return null;
  }
  const entry: Obj = { characterId: p.characterId };
  const name = c?.name || p.name?.trim() || `person ${i + 1}`;
  if (c) {
    const refAssets: Partial<Record<CharacterRole, string>> = {};
    for (const role of ROLES) {
      const url = picUrl(p[role]);
      if (!url) continue;
      const a = (c.assets?.[role] ?? []).find((x) => x.url === url);
      if (!a) {
        dropped.push(`${who}'s ${ROLE_WORD[role]} is no version of ${name} any more — the preset uses the ★ default.`);
        continue;
      }
      if (a.id !== defaultAsset(c, role)?.id) refAssets[role] = a.id.toLowerCase();
    }
    if (Object.keys(refAssets).length) entry.refAssets = refAssets;
  } else if (ROLES.some((r) => picUrl(p[r]))) {
    dropped.push(`${who}: the pictures were not matched to ${name}'s versions (the character list was not given) — the preset uses the ★ defaults.`);
  }
  const outfit = picUrl(p.outfit);
  if (!outfit) entry.outfitId = null;
  else if (!(c && c.default_outfit?.url === outfit)) {
    const id = wardrobeId(lookups, outfit, "outfit");
    if (id) entry.outfitId = id;
    else dropped.push(`${who}'s outfit picture is not in the wardrobe — the preset uses ${name}'s default outfit.`);
  }
  return entry;
}

/** the background picture → its wardrobe id (none = no value: the clip's own background stays) */
function backgroundValue(url: string, lookups: PresetLookups | undefined, dropped: string[]): string | undefined {
  if (!url) return undefined;
  const id = wardrobeId(lookups, url, "background");
  if (!id) dropped.push("The background picture is not in the wardrobe — the preset keeps the clip's own background.");
  return id ?? undefined;
}

/** props as the Video built-in takes them: [{ url, name?, label }] on our storage */
function propsValue(list: readonly { url: string; name?: string; label: string }[]): Obj[] {
  return list
    .filter((p) => isOwnStorageUrl(p.url) && typeof p.label === "string")
    .map((p) => ({ url: p.url, ...(p.name ? { name: p.name } : {}), label: p.label }));
}

/** a version picked per role (ids): with the character known, only the existing ones that are not its ★ default
 *  (the bars' restoreRefPicks — a role without an id is matched by its picture's URL); without it, as given */
function pickedVersions(
  ids: Partial<Record<CharacterRole, string>>,
  urls: Partial<Record<CharacterRole, string>>,
  c: CharacterWithAssets | null,
  dropped: string[],
): Partial<Record<CharacterRole, string>> {
  if (!c) return { ...ids };
  const out: Partial<Record<CharacterRole, string>> = {};
  for (const role of ROLES) {
    const list = c.assets?.[role] ?? [];
    const id = ids[role];
    const a = (id ? list.find((x) => x.id.toLowerCase() === id) : undefined) ?? (urls[role] ? list.find((x) => x.url === urls[role]) : undefined);
    if (!a) {
      if (id) dropped.push(`The ${ROLE_WORD[role]} it ran with is no version of ${c.name} any more — the preset uses the ★ default.`);
      continue;
    }
    if (a.id !== defaultAsset(c, role)?.id) out[role] = a.id.toLowerCase();
  }
  return out;
}

/** values without the empty ones (null / undefined / "" / [] / {}): an empty value = no value (missing) */
function compact(values: Obj): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v) && !v.length) continue;
    if (isObj(v) && !Object.keys(v).length) continue;
    out[k] = v;
  }
  return out;
}

const own = (v: unknown): string => (isOwnStorageUrl(v) ? v : "");
const draft = (slug: BuiltinSlug, values: Obj, dropped: string[]): PresetDraft => ({
  workflow: `${BUILTIN_PREFIX}${slug}`,
  values: compact(values),
  dropped,
});

// ── presetFromRow ────────────────────────────────────────────────────────────────────────────────────────────
/** A generations row → the built-in it was made with and its values (see the header); null = no built-in makes
 *  this kind of row (a model run no workflow made, an old image row, a row heard without its params). */
export function presetFromRow(row: GenRow, lookups?: PresetLookups): PresetDraft | null {
  if (!isObj(row.params)) return null;
  const p = row.params;
  if (row.mode === "swap" || isObj(p.swap)) return swapRow(row, obj(p.swap), lookups);
  if (readCarouselParams(row.params)) return slideRow(row, lookups);
  if (row.mode === "upscale" || readUpscaleParams(row.params)) return upscaleRow(row);
  if (row.mode === "video" && p.wan) return wanRow(row, p, lookups);
  if (row.mode === "video" && (p.videoUrl || p.imageUrl)) {
    // a SKY row (removed 2026-09-24): the bar loads its driving clip as the clip and its picture as Subject 1's face
    const dropped = p.imageUrl ? ["Its reference picture was a loose face picture, not a saved character — pick a character."] : [];
    return draft("video", { clip: own(p.videoUrl) }, dropped);
  }
  // a raw run a workflow made (RB1): the generic `model` node's row
  const run = readRunParams(p);
  if (run && isObj(p.workflow)) return rawRunRow(row, run, p, lookups);
  return null;
}

// ── a raw run (RB1, 2026-10-07) ──────────────────────────────────────────────────────────────────────────────────
/** The built-in a raw run's model belongs to — the models the bespoke cores send (atlas.ts WAN_MODEL / UPSCALE_MODEL,
 *  carousel/types NANO_EDIT_MODEL; the golden pins them to those files). The Image built-in's step is the GPU worker:
 *  its rows are swap rows (params.swap) and read as above. */
export const RUN_MODEL_BUILTIN: Readonly<Record<string, BuiltinSlug>> = {
  "alibaba/wan-3.0-prime/reference-to-video": "video",
  "byteplus/video/upscaler": "upscale",
  [NANO_EDIT_MODEL]: "carousel",
};
/** what a raw run's row cannot say (it lives on the workflow run) — the words `dropped` carries */
export const RAW_RUN_WORDS = {
  videoTexts: "Its notes and extra instruction were the workflow run's, not the video's — add them again (or Run again from the run).",
  props: (n: number) =>
    `${n} reference picture${n === 1 ? " was" : "s were"} left out (a prop, or an outfit not in the wardrobe) — ${n === 1 ? "its label is" : "their labels are"} the workflow run's, not the video's.`,
  outfit: (who: string) => `${who}'s outfit was not matched to the wardrobe — the preset uses the default outfit.`,
  pictures: (who: string) => `${who}: the pictures were not matched to the versions (the character list was not given) — the preset uses the ★ defaults.`,
  plan: "Its plan (styles and counts) was the workflow run's, not the slide's — the preset uses the default plan.",
  face: (name: string) => `The face picture it ran with is no version of ${name} any more — the preset uses the ★ default.`,
  faceUnmatched: "The face picture was not matched to the character's versions (the character list was not given) — the preset uses the ★ default.",
} as const;

/** A raw run's row → the built-in's values (see the header). null = its model belongs to no built-in. */
function rawRunRow(row: GenRow, run: RunParams, p: Obj, lookups: PresetLookups | undefined): PresetDraft | null {
  const stamp = obj(p.workflow);
  const runId = toId(stamp.runId);
  const wr = runId ? lookups?.runs?.find((x) => x.id.toLowerCase() === runId) : undefined;
  const fromRun = wr?.workflow_slug ? builtinSlugOf(wr.workflow_slug) : null;
  // the run itself (a built-in's): its inputs exactly — a batch child's are already its item merged over the shared ones
  if (wr && fromRun) return draft(fromRun, clone(obj(wr.inputs)), []);
  const slug = builtinSlugOf(text(stamp.slug)) ?? RUN_MODEL_BUILTIN[run.model] ?? null;
  if (slug === "video") return rawVideo(row, run, p, lookups);
  if (slug === "upscale") return rawUpscale(row, run);
  if (slug === "carousel") return rawSlide(row, run, lookups);
  return null;
}

/** A raw Wan run (model{alibaba/wan-3.0-prime/reference-to-video}: prompt, refers [pictures in @Image order, the clip],
 *  resolution, duration, ratio, audio, seed) → the Video built-in's values. A person = the character_id column (Subject
 *  1) / params.characterIds; with the lookups, the pictures are matched back: a version of the person's character →
 *  refAssets (★ default = no pick), its default outfit → no outfitId, a wardrobe outfit → outfitId (one person only — with
 *  several it is not known whose), a wardrobe background → backgroundId; any other picture was a prop (its label is the
 *  run's — said). */
function rawVideo(row: GenRow, run: RunParams, p: Obj, lookups: PresetLookups | undefined): PresetDraft {
  const dropped: string[] = [];
  const inputs = run.inputs;
  const refers = (Array.isArray(inputs.refers) ? inputs.refers : []).map(obj);
  const clip = refers.find((x) => x.type === "video");
  const pics = refers.filter((x) => x.type === "image").map((x) => text(x.url)).filter(Boolean);
  const used = new Set<string>();
  const ids = Array.isArray(p.characterIds) ? p.characterIds.slice(0, 3).map(toId) : [];
  const first = toId(row.character_id) ?? toId(run.characterId);
  const people = ids.length ? ids.map((id, i) => id ?? (i === 0 ? first : null)) : [first];
  const known = !!lookups?.characters;
  const entries: Obj[] = [];
  people.forEach((cid, i) => {
    const who = `Person ${i + 1}${i === 0 && run.characterName ? ` (${run.characterName})` : ""}`;
    if (!cid) {
      dropped.push(`${who} has no saved character — a preset carries people as saved characters, so this one is left out.`);
      return;
    }
    const c = findCharacter(lookups, cid);
    if (known && !c) {
      dropped.push(`${who}'s character is not among the characters any more — this one is left out.`);
      return;
    }
    const entry: Obj = { characterId: cid };
    if (!c) {
      if (pics.length) dropped.push(RAW_RUN_WORDS.pictures(who));
      entries.push(entry);
      return;
    }
    const refAssets: Partial<Record<CharacterRole, string>> = {};
    for (const role of ROLES) {
      const a = (c.assets?.[role] ?? []).find((x) => pics.includes(x.url) && !used.has(x.url));
      if (!a) continue;
      used.add(a.url);
      if (a.id !== defaultAsset(c, role)?.id) refAssets[role] = a.id.toLowerCase();
    }
    if (Object.keys(refAssets).length) entry.refAssets = refAssets;
    const def = c.default_outfit?.url;
    if (def && pics.includes(def) && !used.has(def)) used.add(def); // its default outfit: no outfitId
    else if (people.length === 1) {
      const worn = pics.filter((u) => !used.has(u) && wardrobeKindOf(lookups, u) === "outfit");
      if (worn.length === 1) {
        used.add(worn[0]);
        entry.outfitId = wardrobeId(lookups, worn[0], "outfit");
      } else if (!worn.length && lookups?.wardrobe) entry.outfitId = null; // no outfit picture went: none
      else if (!lookups?.wardrobe) dropped.push(RAW_RUN_WORDS.outfit(c.name || who));
    } else dropped.push(RAW_RUN_WORDS.outfit(c.name || who));
    entries.push(entry);
  });
  const bg = pics.find((u) => !used.has(u) && wardrobeKindOf(lookups, u) === "background");
  if (bg) used.add(bg);
  // what is left were props (or an outfit not in the wardrobe): their labels are the run's
  const rest = known ? pics.filter((u) => !used.has(u)) : [];
  if (rest.length) dropped.push(RAW_RUN_WORDS.props(rest.length));
  dropped.push(RAW_RUN_WORDS.videoTexts);
  const seed = num(inputs.seed);
  const values: Obj = {
    clip: own(text(clip?.url)), // params.run.inputs.refers[type video]
    characters: entries, // row.character_id (Subject 1) + params.characterIds, the pictures matched back
    backgroundId: bg ? (wardrobeId(lookups, bg, "background") ?? undefined) : undefined, // a wardrobe background among the refers
    analyze: (num(p.analysisUsd) ?? 0) > 0, // the llm step put its cost on the row (usdOnRow)
    resolution: text(inputs.resolution) || undefined, // params.run.inputs.resolution
    duration: num(inputs.duration), // params.run.inputs.duration — the length that ran
    ratio: text(inputs.ratio) || undefined, // params.run.inputs.ratio
    audio: typeof inputs.audio === "boolean" ? inputs.audio : undefined, // params.run.inputs.audio
    seed: seed !== undefined && seed >= 0 ? seed : undefined, // params.run.inputs.seed — only when one was picked
  };
  return draft("video", values, dropped);
}

/** A raw upscale (model{byteplus/video/upscaler}: video_url, resolution) → the Upscale built-in's values: the source by
 *  URL, the row's character (character_id — cleared = deleted: none), the resolution. */
function rawUpscale(row: GenRow, run: RunParams): PresetDraft {
  const dropped: string[] = [];
  const url = text(run.inputs.video_url);
  if (url && !isOwnStorageUrl(url)) dropped.push("Its source video is not on our storage — add the clip again.");
  const r = text(run.inputs.resolution);
  const resolution = r === "720p" || r === "1080p" ? r : undefined;
  if (r && !resolution) dropped.push(`Its resolution (${r}) is not one the upscale takes now — pick 720p or 1080p.`);
  // params.run.inputs.video_url · row.character_id · params.run.inputs.resolution
  return draft("upscale", { source: own(url), characterId: toId(row.character_id), resolution }, dropped);
}

/** A raw carousel slide (model{google/nano-banana-2/edit-developer}: images [the photo, the face — absent when hidden])
 *  → the Carousel built-in's values: the photo, the character (character_id), the face version (★ default = none). */
function rawSlide(row: GenRow, run: RunParams, lookups: PresetLookups | undefined): PresetDraft {
  const dropped: string[] = [];
  const images = (Array.isArray(run.inputs.images) ? run.inputs.images : []).map(picUrl);
  const characterId = toId(row.character_id);
  if (!characterId) dropped.push(`Its character${run.characterName ? ` (${run.characterName})` : ""} was deleted — pick one.`);
  const c = findCharacter(lookups, characterId);
  let faceAssetId: string | null = null;
  if (c && images[1]) {
    const a = (c.assets?.face ?? []).find((x) => x.url === images[1]);
    if (!a) dropped.push(RAW_RUN_WORDS.face(c.name));
    else if (a.id !== defaultAsset(c, "face")?.id) faceAssetId = a.id.toLowerCase();
  } else if (characterId && images[1]) dropped.push(RAW_RUN_WORDS.faceUnmatched);
  dropped.push(RAW_RUN_WORDS.plan);
  // params.run.inputs.images[0] · row.character_id · images[1] → its face version
  return draft("carousel", { photo: own(images[0]), characterId, faceAssetId }, dropped);
}

/** a wardrobe picture's kind by URL (the lookups' wardrobe), null when it is none of them */
function wardrobeKindOf(lookups: PresetLookups | undefined, url: string): string | null {
  return lookups?.wardrobe?.find((x) => x.url === url)?.kind ?? null;
}

/** A Wan row (startWanJob's params): the Video bar's loadJob, inverted. */
function wanRow(row: GenRow, p: Obj, lookups: PresetLookups | undefined): PresetDraft {
  const dropped: string[] = [];
  const job = obj(p.job);
  const settings = obj(p.settings);
  const analysis = obj(p.analysis);
  const people = Array.isArray(job.characters) ? job.characters.map(obj) : [];
  const ids = Array.isArray(p.characterIds) ? p.characterIds : [];
  const first = toId(row.character_id) ?? toId(p.characterId);
  const characters = people
    .map((c, i) =>
      personEntry(
        { characterId: toId(ids[i]) ?? (i === 0 ? first : null), name: text(c.name), face: c.face, body: c.body, expressions: c.expressions, outfit: c.outfit },
        i,
        lookups,
        dropped,
      ),
    )
    .filter((x): x is Obj => x !== null);
  const values: Obj = {
    clip: own(picUrl(job.clip)), // params.job.clip.url (the clip as sent — trimmed already)
    characters, // params.job.characters[i] + params.characterIds[i] (Subject 1: row.character_id)
    backgroundId: backgroundValue(picUrl(job.background), lookups, dropped), // params.job.background → its wardrobe id
    props: propsValue(Array.isArray(job.props) ? job.props.map((x) => ({ url: text(obj(x).url), name: text(obj(x).name), label: text(obj(x).label) })) : []),
    notes: text(job.goal), // params.job.goal — the Notes the analysis reads
    extra: text(job.user), // params.job.user — the extra instruction
    describe: job.describe === true, // params.job.describe
    // params.analysis is written on every row; a row made with the analysis has its people / assignments
    analyze:
      (Array.isArray(analysis.people) && analysis.people.length > 0) ||
      (Array.isArray(analysis.assignments) && analysis.assignments.length > 0) ||
      (num(p.analysisUsd) ?? 0) > 0,
    resolution: settings.resolution, // params.settings.resolution
    duration: num(settings.duration), // params.settings.duration — the length that ran ("auto" resolved, as the bar's Reuse)
    ratio: settings.ratio, // params.settings.ratio
    audio: settings.audio !== false, // params.settings.audio (absent on old rows = on)
    seed: num(settings.seed) ?? num(p.seed), // params.settings.seed — only when one was picked (else random)
    // params.prompt when params.promptEdited (the bar's hand edit; the composed one is params.composedPrompt)
    promptOverride: p.promptEdited === true && typeof p.prompt === "string" && p.prompt.trim() ? p.prompt : undefined,
  };
  return draft("video", values, dropped);
}

/** A swap row (startSwapJob's params.swap): the Image bar's applyReuseSwap, inverted. */
function swapRow(row: GenRow, s: Obj, lookups: PresetLookups | undefined): PresetDraft {
  const dropped: string[] = [];
  const refs = obj(s.refs);
  const characterId = toId(row.character_id);
  if (!characterId) dropped.push(`Its character${text(s.characterName) ? ` (${text(s.characterName)})` : ""} was deleted — pick one.`);
  const ids: Partial<Record<CharacterRole, string>> = {};
  for (const role of ROLES) {
    const id = toId(obj(s.refAssets)[role]);
    if (id) ids[role] = id;
  }
  const c = findCharacter(lookups, characterId);
  const urls = { face: text(refs.head), body: text(refs.body), expressions: text(refs.expressions) };
  if (!c && !Object.keys(ids).length && (urls.face || urls.body || urls.expressions)) {
    // a row from before params.swap.refAssets: its pictures match a version only through the character list
    dropped.push("The pictures it ran with were not matched to the character's versions (the character list was not given) — the preset uses the ★ defaults.");
  }
  const extras = (Array.isArray(refs.extras) ? refs.extras : []).filter((u): u is string => isOwnStorageUrl(u)).slice(0, 5);
  const task = typeof s.task === "string" ? s.task : null;
  const batch = num(s.batch);
  const values: Obj = {
    photo: own(s.canvasUrl), // params.swap.canvasUrl
    characterId, // row.character_id
    refAssets: pickedVersions(ids, urls, c, dropped), // params.swap.refAssets (every role, as it ran; ★ defaults dropped when the character is known)
    outfitId: toId(s.outfitId), // params.swap.outfitId — absent = the clothing was off
    extras, // params.swap.refs.extras
    task: task ?? undefined, // params.swap.task — the Notes (the one-click path)
    // a prompt-path row (no task): its finished prompt is the row's prompt — a hand-written prompt skips the prompt writer
    prompt: task === null && row.prompt?.trim() ? row.prompt : undefined,
    steps: num(s.steps), // params.swap.steps
    batch: batch !== undefined ? Math.min(3, Math.max(1, Math.round(batch))) : undefined, // params.swap.batch (×4 from before the cap → ×3)
    seed: s.seedRandom === true ? undefined : num(s.seed), // params.swap.seed — a rolled one (seedRandom) rolls again
    lutStrength: num(s.lutStrength), // params.swap.lutStrength
    megapixels: num(s.megapixels), // params.swap.megapixels (Bulk's; absent = the template's)
  };
  return draft("image", values, dropped);
}

/** An upscale row (params.upscale): the Upscale bar's applyReuse, inverted. */
function upscaleRow(row: GenRow): PresetDraft | null {
  const u = readUpscaleParams(row.params);
  if (!u) return null;
  const dropped: string[] = [];
  // the Upscale built-in is raw (measure → model): the source is the FILE (a finished video's too — params.upscale.sourceId
  // names its row, which no raw node reads) and the character is an input of its own (the row's character_id — the bar's
  // finished video carries it; the upscale lands on its page)
  if (u.sourceUrl && !isOwnStorageUrl(u.sourceUrl)) dropped.push("Its source video is not on our storage — add the clip again.");
  const resolution = u.resolution === "720p" || u.resolution === "1080p" ? u.resolution : undefined;
  if (u.resolution && !resolution) dropped.push(`Its resolution (${u.resolution}) is not one the upscale takes now — pick 720p or 1080p.`);
  // params.upscale.sourceUrl · row.character_id · params.upscale.resolution
  return draft("upscale", { source: own(u.sourceUrl), characterId: toId(row.character_id), resolution }, dropped);
}

/** A carousel slide (params.carousel): the Carousel bar's makeAgain, inverted. */
function slideRow(row: GenRow, lookups: PresetLookups | undefined): PresetDraft | null {
  const c = readCarouselParams(row.params);
  if (!c) return null;
  const dropped: string[] = [];
  const characterId = toId(row.character_id);
  if (!characterId) dropped.push(`Its character${c.characterName ? ` (${c.characterName})` : ""} was deleted — pick one.`);
  const values: Obj = {
    photo: own(c.photoUrl), // params.carousel.photoUrl
    characterId, // row.character_id
    faceAssetId: faceValue(toId(c.faceAssetId), findCharacter(lookups, characterId), dropped), // params.carousel.faceAssetId
    plan: planValue(c.plan), // params.carousel.plan
  };
  return draft("carousel", values, dropped);
}

/** a face version: with the character known, none when it is the ★ default, said when it is gone */
function faceValue(id: string | null, c: CharacterWithAssets | null, dropped: string[]): string | null {
  if (!id || !c) return id;
  const a = (c.assets?.face ?? []).find((x) => x.id.toLowerCase() === id);
  if (!a) {
    dropped.push(`The face version it ran with is no version of ${c.name} any more — the preset uses the ★ default.`);
    return null;
  }
  return a.id === defaultAsset(c, "face")?.id ? null : id;
}
const planValue = (plan: { styles: readonly string[]; perStyle: number; counts?: Record<string, number | undefined> }): Obj => ({
  styles: [...plan.styles],
  perStyle: plan.perStyle,
  ...(plan.counts && Object.keys(plan.counts).length ? { counts: { ...plan.counts } } : {}),
});

// ── barSnapshotToValues ──────────────────────────────────────────────────────────────────────────────────────
/** What each bar's Generate freezes (the Carousel bar: generate()'s CarouselLaunch). */
export type BarSnapshots = { video: WanSnapshot; image: SwapSnapshot; upscale: UpscaleSnapshot; carousel: CarouselLaunch };

/** The snapshot fields no built-in input takes (derived, display-only or per-browser) — the golden pins the list. */
export const SNAPSHOT_FIELDS_WITHOUT_INPUT: Readonly<Record<BuiltinSlug, readonly string[]>> = {
  video: [
    "sig", "clipSeconds", "analysis", "analysisSig", "analysisBilled", "needsGemini", "blockers", "label", "duration",
    "resolution", "dims", "ui.characters[].name", "ui.characters[].gender", "ui.characters[].key", "ui.clip.seconds",
    "ui.clip.width", "ui.clip.height", "ui.clip.originalUrl", "ui.clip.trimStart", "ui.props[].key",
  ],
  image: ["characterName", "canvasPreview", "clothingUrl", "refs", "refAssetIds", "megapixels", "usd", "usdTotal", "etaSeconds", "blockers"],
  upscale: ["sourceId", "name", "seconds", "width", "height", "preview", "usd", "blockers"],
  carousel: ["photoPreview", "characterName"],
};

/** A bar's Generate snapshot → the built-in's values (one mapping per bar; each field's source beside it). */
export function barSnapshotToValues<M extends BuiltinSlug>(mode: M, snapshot: BarSnapshots[M], lookups?: PresetLookups): PresetDraft {
  switch (mode) {
    case "video":
      return videoSnapshot(snapshot as WanSnapshot, lookups);
    case "image":
      return imageSnapshot(snapshot as SwapSnapshot);
    case "upscale":
      return upscaleSnapshot(snapshot as UpscaleSnapshot);
    default:
      return carouselLaunch(snapshot as CarouselLaunch, lookups);
  }
}

/** useWanVideo's snapshot() (WanSnapshot): `ui` = the form's job (slots with URLs), `settings` as the bar showed them. */
function videoSnapshot(snap: WanSnapshot, lookups: PresetLookups | undefined): PresetDraft {
  const dropped: string[] = [];
  const ui = snap.ui;
  const characters = ui.characters
    .map((c, i) =>
      personEntry(
        { characterId: toId(snap.characterIds[i]), name: c.name, face: c.face, body: c.body, expressions: c.expressions, outfit: c.outfit },
        i,
        lookups,
        dropped,
      ),
    )
    .filter((x): x is Obj => x !== null);
  const promptOverride = snap.promptOverride;
  const values: Obj = {
    clip: own(ui.clip?.url), // ui.clip.url (the trimmed file when a cut ran)
    characters, // ui.characters[i] (face / body / expressions / outfit slots) + characterIds[i]
    backgroundId: backgroundValue(ui.background?.url ?? "", lookups, dropped), // ui.background.url → its wardrobe id
    props: propsValue(ui.props.map((x) => ({ url: x.slot.url, name: x.slot.name, label: x.label }))), // ui.props[].slot + .label
    notes: ui.goal, // ui.goal — the Notes
    extra: ui.user, // ui.user — the extra instruction
    describe: ui.describe === true, // ui.describe
    analyze: snap.geminiEnabled, // geminiEnabled — the analysis switch
    resolution: snap.settings.resolution, // settings.resolution
    duration: snap.settings.duration, // settings.duration ("auto" or the seconds)
    ratio: snap.settings.ratio, // settings.ratio
    audio: snap.settings.audio !== false, // settings.audio
    seed: num(snap.settings.seed), // settings.seed (null = random)
    promptOverride: typeof promptOverride === "string" && promptOverride.trim() ? promptOverride : undefined, // promptOverride
  };
  return draft("video", values, dropped);
}

/** useSwapImage's snapshot() (SwapSnapshot). */
function imageSnapshot(snap: SwapSnapshot): PresetDraft {
  const values: Obj = {
    photo: own(snap.canvasUrl), // canvasUrl
    characterId: toId(snap.characterId), // characterId
    refAssets: { ...snap.refAssets }, // refAssets — only the roles picked away from the ★ default (what the POST sends)
    outfitId: toId(snap.outfitId), // outfitId — the clothing when it is on
    extras: snap.extraUrls.filter((u) => isOwnStorageUrl(u)), // extraUrls
    task: snap.task, // task — the Notes
    steps: snap.steps, // steps
    batch: snap.batch, // batch
    seed: snap.seed ?? undefined, // seed (null = random)
  };
  return draft("image", values, []);
}

/** useUpscale's snapshot() (UpscaleSnapshot). */
function upscaleSnapshot(snap: UpscaleSnapshot): PresetDraft {
  // url — the clip's file (a finished video's output, or an upload) · characterId — the finished video's character (the
  // upscale lands on its page; null for an upload) · resolution. sourceId (the row) has no input: no raw node reads a row.
  return draft("upscale", { source: own(snap.url), characterId: toId(snap.characterId), resolution: snap.resolution }, []);
}

/** useCarousel's generate() input (CarouselLaunch). */
function carouselLaunch(launch: CarouselLaunch, lookups: PresetLookups | undefined): PresetDraft {
  const dropped: string[] = [];
  const characterId = toId(launch.characterId);
  const values: Obj = {
    photo: own(launch.photoUrl), // photoUrl
    characterId, // characterId
    faceAssetId: faceValue(toId(launch.faceAssetId), findCharacter(lookups, characterId), dropped), // faceAssetId (the ★ default = no value)
    plan: planValue(launch.plan), // plan
  };
  return draft("carousel", values, dropped);
}
