// RD2a (2026-12-07, Adam): the Library's « Clean outfits (N) » — PURE rules and the contract (types) the route, the
// server and the UI share. Adam: select Raw outfit photos (All outfits › Raw, or a model's Raw) → one button runs the
// account's OUTFIT EXTRACTION template on each photo on the server, exactly like Generate in the Studio, and when each
// result is ready the server itself does « Save to Library » (the outfit into Clean, the raw to raw/done, the pair kept).
// Nothing may be lost: a raw moves to Done only after its Clean is saved; a failure leaves it in Raw (retryable); a photo
// already being cleaned is not launched twice; closing the browser changes nothing. docs/LIBRARY.md "Clean outfits".
//
//   POST /api/wardrobe/clean-batch        CleanBatchRequest → CleanBatchDryRun (dry_run) | CleanBatchLaunched
//   GET  /api/wardrobe/clean-batch/active → CleanActive
// The server: src/lib/wardrobeCleanBatchServer.ts (the launch = ONE batch run, one child per photo, each child stamped
// exactly like a Studio try of that template on that photo + params.autoClean; the auto-save = Save to Library's own code).
// OC1 (2026-12-07, Adam): each child is one run of the system workflow « Clean outfit » (src/lib/recipes/outfitClean.ts):
// a reader picks « Outfit · Front » or « Outfit · Front + back » per photo, Seedream 5.5 Edit extracts, the reader checks,
// one retry at most. OC2 (same day): GPT Image 2.6 makes a micro bottom from the first try, the retry keeps the engine,
// and two tries that both fail the check keep the better picture with review: true (saved; « To check » in the Library —
// /active's `review`). OC4 (2026-12-08): the retry (and « To check ») only for a MAJOR issue — the body shows or a
// garment changed; small flaws keep the first try. The engine and its settings are the recipe's: a
// request's `model`, `settings` and `template_id` are accepted and ignored. Here: the stamp's patch at the save
// (cleanStampPatchOf), the price from the run's estimate (cleanPriceOf), /active's trace (withCleanTrace).

import { RAW_DONE_PATH, isRawTodoPath, linkRootOf, normalizeLinkPath } from "@/lib/wardrobe";
import { isRawIntakeUrl, isStudioCopyUrl, type LinkAt } from "@/lib/wardrobeAllOutfits";
import { normalizeTags } from "@/lib/studio/tags";
import { kindOfUrl, isShapeField, shapeOf, stampOf, startShapeOf, type StudioDraft, type StudioStamp, type StudioTemplate, type StudioValue } from "@/lib/studio/play";
import { classicSize, isSizeField, offeredSizeField } from "@/lib/models/sizeClass";
import { makerFields, makerOf } from "@/lib/describeGenerate/generators";
import { OUTFIT_ENGINES, OUTFIT_ENGINE_KEYS, OUTFIT_TEMPLATE_KEYS, type OutfitEngine, type OutfitTemplate } from "@/lib/outfitClean/definition";
import { cleanTraceOf, type OutfitStepRow, type OutfitTrace } from "@/lib/outfitClean/decide";
import { isSortedProduct } from "@/lib/rawSort/decide";

// ── limits ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** photos in one press (= the batch's WORKFLOW_LIMITS.maxItems) */
export const CLEAN_BATCH_MAX = 100;
/** children at once (≤ WORKFLOW_LIMITS.maxConcurrency; the account's task cap is 10: 8 + the parent + one) */
export const CLEAN_BATCH_CONCURRENCY = 8;
/** /active reads the clean runs of this many days */
export const CLEAN_ACTIVE_DAYS = 7;
/** a saved item is listed as "done" this long after its save */
export const CLEAN_DONE_SHOW_MS = 10 * 60_000;
/** a save tried this many times, then "failed" (the raw stays in Raw; a new press retries) */
export const CLEAN_SAVE_TRIES = 5;
/** a save's claim: another saver waits this long before taking it over (a crashed save) */
export const CLEAN_SAVE_LEASE_MS = 3 * 60_000;
/** the minute tick saves a finished child only this long after it finished (the browser's /active poll saves first) */
export const CLEAN_CATCHUP_AGE_MS = 60_000;

export const CLEAN_WORDS = {
  badBody: `Send { item_ids: [1–${CLEAN_BATCH_MAX} picture ids], model?, template_id?, destination?: { character_id, clean_path? } | null, settings?: { <setting>: value }, dry_run? }.`,
  badSettings: (why: string) => `settings: ${why}`,
  badPath: "clean_path must be clean, or a folder under it (\"clean/gym girl\").",
  noTemplate: "No outfit extraction template",
  badModel: "That engine is not a picture model.",
  nothing: "None of these photos can be cleaned now.",
  noOutput: "The try made no picture.",
  paused: "The run is paused.",
  stopped: "The run stopped.",
  // OP5b (WS-4, LIB-7): the database's claim and Retry by reference
  taken: "These photos are already being cleaned (another tab or a teammate started them).",
  started: "This batch was already started.",
  notFailed: "That photo's last clean did not fail: there is nothing to retry.",
  retryGone: "That clean run is not this account's, or it is not a Clean outfits run.",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODEL_RE = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._/:-]{0,160}$/i;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const lc = (s: string) => s.toLowerCase();
const time = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
};

// ── the contract ────────────────────────────────────────────────────────────────────────────────────────────────
/** where the outfits go: that model's Clean (clean_path, "clean" by default); null = at save time, the Clean of EVERY
 *  model that holds the raw in Raw (Save to Library's rule); a raw no model holds → the copy with no link (All outfits'
 *  Unassigned) */
export type CleanDestination = { character_id: string; clean_path?: string };
export type CleanBatchRequest = { item_ids: string[]; model?: string; template_id?: string; destination?: CleanDestination | null; settings?: CleanSettings; dry_run?: boolean };
/** RD2c: the engine's settings for every photo of the batch (its own setting names and option values) — the Studio's
 *  hand-set settings of each try; absent = the resolution at 2K (cleanResolutionOf / defaultCleanResolution), the rest the
 *  Studio's own starting values */
export type CleanSettings = Record<string, StudioValue>;
/** RD2c: one resolution choice — the engine's option value, its class ("2K") and pixels ("1776×2368 px"), one photo's price
 *  (null = it could not be priced) */
export type CleanResOption = { value: StudioValue; label: string; title: string; unit_usd: number | null };
/** RD2c: the engine's resolution setting as the batch offers it: its name, the value used, the choices low → high */
export type CleanResolution = { field: string; value: StudioValue; options: CleanResOption[] };
/** why a picked photo was left out (the rest go on). RS1: `already_clean` = the Raw sort found it a product picture
 *  (clothes alone): filed in Clean, nothing generated */
export type CleanSkipReason = "running" | "not_raw" | "not_found" | "already_clean";
export type CleanSkip = { id: string; reason: CleanSkipReason };
/** OC1: a template of the pair as the answers name it */
export type CleanTemplateRef = { id: string; name: string };
export type CleanBatchDryRun = {
  /** OC1: the template every child is stamped with at the start (« Outfit · Front + back »; the save stamps the one used) */
  template: CleanTemplateRef;
  /** OC1: the pair the reader picks from, per photo (the same template twice when the account has one only) */
  templates: Record<OutfitTemplate, CleanTemplateRef>;
  /** OC1: the first engine (Seedream 5.5 Edit) */
  model: string;
  /** ≈ one photo: the reader, one try (OC2: at the dearer of Seedream / GPT Image), the check */
  unit_usd: number;
  /** OC1: one photo at most (OC2: the reader + two tries at the dearer engine's price + two checks) */
  unit_max_usd: number;
  total_usd: number;
  count: number;
  skipped: CleanSkip[];
  /** the providers whose key the account has not saved (a launch would answer 428) */
  missing?: string[];
  /** RD2c: the settings every photo is run with (the request's, the resolution defaulted to 2K) — send them back to launch */
  settings: CleanSettings;
  /** RD2c: the resolution choices with each one's price; null = the engine offers none for this batch */
  resolution: CleanResolution | null;
};
export type CleanBatchLaunched = { batch_id: string; count: number; skipped: CleanSkip[] };
export type CleanItemState = "queued" | "running" | "saving" | "done" | "failed";
export type CleanActiveItem = {
  item_id: string; state: CleanItemState; run_id: string; batch_id: string; error?: string; clean_item_ids?: string[];
  /** OC1: the run's trace (its step rows — withCleanTrace): the view read (front → « Outfit · Front », back → « Outfit ·
   *  Front + back »), the engine of the try under way or kept, which try (1 | 2), whether every check answered */
  view?: OutfitTrace["view"]; engine?: OutfitEngine; attempt?: 1 | 2; checked?: boolean;
  /** OC2: saved although no try passed the check (the better one kept) — « To check » in the Library, with why */
  review?: boolean; review_reason?: string;
};
export type CleanActiveBatch = { batch_id: string; total: number; done: number; failed: number; created_at: string };
export type CleanActive = { items: CleanActiveItem[]; batches: CleanActiveBatch[] };

/** each child's params.autoClean (as stored) */
export type AutoClean = {
  item_id: string;
  destination: CleanDestination | null;
  /** the save's targets, fixed at its first claim (a retry files to the same models even after the raw moved) */
  targets?: SaveTarget[];
  saved_at?: string;
  clean_item_ids?: string[];
  save_error?: string;
  /** saves claimed so far */
  tries?: number;
  /** a save in progress holds it until then */
  lease_until?: string | null;
};
/** one Save to Library of a child's output: her (null = no link) at that Clean path */
export type SaveTarget = { character: string | null; path: string };

// ── the request ─────────────────────────────────────────────────────────────────────────────────────────────────
/** POST's body → the request (ids deduped, lowercased, in order; the model / template / destination checked), or the
 *  refusal (400). Pure. */
export type CleanBatchBody = {
  itemIds: string[];
  model: string | null;
  templateId: string | null;
  destination: CleanDestination | null;
  settings: CleanSettings | null;
  dryRun: boolean;
  /** OP5b: the batch's run id, made in the browser (a network retry of the same press → 409, not a second batch) */
  batchId?: string;
  /** OP5b (LIB-7): Retry by reference — the failed child run; the server takes its photo and destination (item_ids and
   *  destination are then ignored) */
  retryOf?: string;
};
export function readCleanBatchBody(raw: unknown): { ok: CleanBatchBody } | { error: string; status: 400 } {
  const bad = { error: CLEAN_WORDS.badBody, status: 400 as const };
  if (!isObj(raw)) return bad;
  const optId = (v: unknown): string | null | false => (v === undefined || v === null || v === "" ? null : typeof v === "string" && UUID_RE.test(v) ? lc(v) : false);
  const batchId = optId(raw.batch_id);
  const retryOf = optId(raw.retry_of);
  if (batchId === false || retryOf === false) return bad;
  const extra = { ...(batchId ? { batchId } : {}), ...(retryOf ? { retryOf } : {}) };
  if (retryOf) {
    if (raw.dry_run === true) return bad;
    return { ok: { itemIds: [], model: null, templateId: null, destination: null, settings: null, dryRun: false, ...extra } };
  }
  const ids = raw.item_ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > CLEAN_BATCH_MAX || !ids.every((x) => typeof x === "string" && UUID_RE.test(x))) return bad;
  const model = raw.model === undefined || raw.model === null || raw.model === "" ? null : raw.model;
  if (model !== null && (typeof model !== "string" || !MODEL_RE.test(model))) return bad;
  const tpl = raw.template_id === undefined || raw.template_id === null || raw.template_id === "" ? null : raw.template_id;
  if (tpl !== null && (typeof tpl !== "string" || !UUID_RE.test(tpl))) return bad;
  if (raw.dry_run !== undefined && typeof raw.dry_run !== "boolean") return bad;
  let destination: CleanDestination | null = null;
  const d = raw.destination;
  if (d !== undefined && d !== null) {
    if (!isObj(d) || typeof d.character_id !== "string" || !UUID_RE.test(d.character_id)) return bad;
    const path = d.clean_path === undefined || d.clean_path === null || d.clean_path === "" ? "clean" : normalizeLinkPath(d.clean_path);
    if (!path || linkRootOf(path) !== "clean") return { error: CLEAN_WORDS.badPath, status: 400 };
    destination = { character_id: lc(d.character_id), clean_path: path };
  }
  // RD2c: the settings' shape here (an object of plain values, setting-like names); the engine's own check on the server
  let settings: CleanSettings | null = null;
  const st = raw.settings;
  if (st !== undefined && st !== null) {
    if (!isObj(st)) return bad;
    const entries = Object.entries(st);
    if (entries.length > CLEAN_SETTINGS_MAX) return bad;
    for (const [k, v] of entries) {
      if (!SETTING_RE.test(k)) return { error: CLEAN_WORDS.badSettings(`"${k.slice(0, 40)}" is not a setting name.`), status: 400 };
      if (!(typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)))) return { error: CLEAN_WORDS.badSettings(`${k} takes a word, a number or true / false.`), status: 400 };
    }
    settings = entries.length ? (Object.fromEntries(entries) as CleanSettings) : null;
  }
  return { ok: { itemIds: [...new Set((ids as string[]).map(lc))], model: model as string | null, templateId: tpl ? lc(tpl as string) : null, destination, settings, dryRun: raw.dry_run === true, ...extra } };
}

// ── RD2c: the engine's settings (Adam 2026-12-07: "2K is plenty for an outfit extraction") ─────────────────────────────
// Before RD2c a batch child got the Studio's starting values with no setting set by hand — for a shape setting that is the
// LARGEST option of the 3:4 shape (play.ts startShapeOf): Seedream 5.5 Edit ran at 2448×3264 (4K). Now the resolution is
// a setting of the batch, 2K unless the request says otherwise, and it is stamped on each try like a Studio setting.

/** at most this many settings in one request */
export const CLEAN_SETTINGS_MAX = 30;
const SETTING_RE = /^[a-z0-9_][a-z0-9_.#-]{0,63}$/i;
/** the class a batch starts on */
export const CLEAN_DEFAULT_CLASS = "2K";
/** a model setting as these rules read it (lib/models/types.ts FieldSpec) */
export type CleanField = { name: string; kind?: string; hidden?: boolean; default?: unknown; options?: { value: string | number; label: string }[]; min?: number; max?: number; maxLength?: number; ownTiers?: boolean };

/** The engine's resolution setting as a batch offers it: the first shown size / resolution setting (lib/models/sizeClass
 *  isSizeField) whose Studio options (SZ1b: one true option per class) read as picture classes — for a shape setting
 *  (Seedream's "size": pixel sizes in every shape) only the options of the shape the batch starts on (3:4, play.ts
 *  startShapeOf). Low → high; null when fewer than two remain (nothing to choose: the engine's own start stands). Pure. */
export function cleanResolutionOf(fields: readonly CleanField[]): { field: string; options: Omit<CleanResOption, "unit_usd">[] } | null {
  for (const f0 of fields) {
    if (f0.hidden || !isSizeField(f0.name) || !(f0.options ?? []).length) continue;
    const f = offeredSizeField(f0, "image");
    let opts = f.options ?? [];
    if (isShapeField(f)) {
      const start = startShapeOf(f, "image");
      const s = start === undefined ? null : shapeOf(start);
      if (!s) continue;
      opts = opts.filter((o) => {
        const x = shapeOf(o.value);
        return !!x && Math.abs(Math.log(x.r / s.r)) < 0.02;
      });
    }
    const sized = opts
      .map((o) => ({ o, c: classicSize(o.value, "image", f.name, !!f.ownTiers) }))
      .filter((x): x is { o: (typeof opts)[number]; c: NonNullable<ReturnType<typeof classicSize>> } => !!x.c && !x.c.suffix)
      .sort((a, b) => a.c.rank - b.c.rank || a.c.px - b.c.px);
    const seen = new Set<string>();
    const out: Omit<CleanResOption, "unit_usd">[] = [];
    for (const { o, c } of sized) {
      if (seen.has(c.label)) continue;
      seen.add(c.label);
      out.push({ value: o.value, label: c.label, title: c.title });
    }
    if (out.length >= 2) return { field: f.name, options: out };
  }
  return null;
}

/** The resolution a batch starts on: the 2K choice; else the highest under 2K; else the lowest. Pure. */
export function defaultCleanResolution(res: { options: readonly Pick<CleanResOption, "value" | "label">[] }): StudioValue {
  const rank = (l: string) => ["1K", "2K", "4K", "8K"].indexOf(l);
  const want = rank(CLEAN_DEFAULT_CLASS);
  const two = res.options.find((o) => o.label === CLEAN_DEFAULT_CLASS);
  if (two) return two.value;
  const under = res.options.filter((o) => rank(o.label) >= 0 && rank(o.label) < want);
  return (under.length ? under[under.length - 1] : res.options[0]).value;
}

/** The request's settings checked against the engine's own: each a shown setting of it (not the prompt, a media slot or
 *  a raw JSON), a select's value one of its options, a switch true / false, a number a number in its range (whole for an
 *  integer), a text a text within its length. → null (fine) or the refusal's words. Pure. */
export function checkCleanSettings(fields: readonly CleanField[], settings: CleanSettings): string | null {
  for (const [k, v] of Object.entries(settings)) {
    const f = fields.find((x) => x.name === k);
    if (!f || f.hidden || k === "prompt" || f.kind === "upload" || f.kind === "uploads" || f.kind === "json") return CLEAN_WORDS.badSettings(`"${k}" is not a setting of this engine.`);
    const opts = f.options ?? [];
    if (opts.length) {
      if (!opts.some((o) => String(o.value) === String(v))) return CLEAN_WORDS.badSettings(`${k} is one of ${opts.slice(0, 12).map((o) => String(o.value)).join(", ")}${opts.length > 12 ? ", …" : ""}.`);
      continue;
    }
    if (f.kind === "boolean") {
      if (typeof v !== "boolean") return CLEAN_WORDS.badSettings(`${k} is true or false.`);
    } else if (f.kind === "integer" || f.kind === "number" || f.kind === "slider") {
      if (typeof v !== "number" || (f.kind === "integer" && !Number.isInteger(v))) return CLEAN_WORDS.badSettings(`${k} is a ${f.kind === "integer" ? "whole " : ""}number.`);
      if ((typeof f.min === "number" && v < f.min) || (typeof f.max === "number" && v > f.max)) return CLEAN_WORDS.badSettings(`${k} is from ${f.min ?? "…"} to ${f.max ?? "…"}.`);
    } else if (typeof v !== "string" || (typeof f.maxLength === "number" && v.length > f.maxLength)) return CLEAN_WORDS.badSettings(`${k} is a text${typeof f.maxLength === "number" ? ` of at most ${f.maxLength} characters` : ""}.`);
  }
  return null;
}

/** The settings every photo of the batch is run with: the request's, the resolution (when the engine has a choice and
 *  the request does not set it) at defaultCleanResolution. Pure. */
export function cleanSettingsOf(fields: readonly CleanField[], given: CleanSettings | null): { settings: CleanSettings; resolution: ReturnType<typeof cleanResolutionOf> } {
  const res = cleanResolutionOf(fields);
  const settings: CleanSettings = { ...(given ?? {}) };
  if (res && settings[res.field] === undefined) settings[res.field] = defaultCleanResolution(res);
  return { settings, resolution: res };
}

// ── which photos go ─────────────────────────────────────────────────────────────────────────────────────────────
/** a Library picture as the plan reads it: its links ({ character, path }) and its url */
export type CleanCandidate = { id: string; url: string; links: readonly LinkAt[]; name?: string | null; description?: string | null; width?: number | null; height?: number | null;
  /** RS1: the item's labels as read for the plan — only `sort` (the Raw sort's stored answer) matters here */
  labels?: Record<string, unknown> };

/** A picture in a Raw state: a link at Raw or a folder under it (not raw/done) for some model; or no link at all, not a
 *  Studio copy, and one an unlink took its last model from or (RD5b) an agency intake raw — All outfits' Unassigned raw
 *  (wardrobeAllOutfits.ts isOutfitItem / outfitStatusOf). RD5b: such an unassigned raw with an outfit already extracted
 *  from it (`extracted` = the raws of the server's outfit index, made_from first) is Done → not raw (never cleaned and paid
 *  for twice). A Clean / Done-only picture, a general Library picture → not raw. Pure. */
export function isCleanableRaw(it: Pick<CleanCandidate, "id" | "url" | "links">, unlinked: ReadonlySet<string>, extracted: ReadonlySet<string> = NO_IDS): boolean {
  if (it.links.some((l) => isRawTodoPath(l.path))) return true;
  if (it.links.length || isStudioCopyUrl(it.url) || extracted.has(lc(it.id))) return false;
  return unlinked.has(lc(it.id)) || isRawIntakeUrl(it.url);
}
const NO_IDS: ReadonlySet<string> = new Set();
/** RD5b: the raws an outfit was extracted from (lowercased) — the server's outfit index pairs. Pure. */
export const extractedRawsOf = (pairs: readonly { raw: string }[]): Set<string> => new Set(pairs.map((p) => lc(p.raw)));

/** The press's plan: in the asked order, each id → a pick, or a skip — not_found (not one of the account's pictures),
 *  running (its newest clean run is still queued / running / saving), not_raw (RD5b: an unassigned raw already cleaned
 *  too — `extracted`), already_clean (RS1: a raw whose stored Raw sort says product — no paid run; the server files it
 *  in Clean, rawSortServer.ts fileProductLinks). An unsorted raw goes through as before. Pure. */
export function planCleanBatch<T extends CleanCandidate>(
  ids: readonly string[],
  found: ReadonlyMap<string, T>,
  busy: ReadonlySet<string>,
  unlinked: ReadonlySet<string>,
  extracted: ReadonlySet<string> = NO_IDS,
): { picks: T[]; skipped: CleanSkip[] } {
  const picks: T[] = [];
  const skipped: CleanSkip[] = [];
  for (const raw of ids) {
    const id = lc(raw);
    const it = found.get(id);
    if (!it) skipped.push({ id, reason: "not_found" });
    else if (busy.has(id)) skipped.push({ id, reason: "running" });
    else if (!isCleanableRaw(it, unlinked, extracted)) skipped.push({ id, reason: "not_raw" });
    else if (isSortedProduct(it)) skipped.push({ id, reason: "already_clean" });
    else picks.push(it);
  }
  return { picks, skipped };
}

/** the try's character (its stamp, the run's characterId): the destination; else the first model holding it in Raw; else
 *  the first model holding it; else none. Pure. */
export function characterOfPick(dest: CleanDestination | null, links: readonly LinkAt[]): string | null {
  if (dest) return dest.character_id;
  const raw = links.find((l) => isRawTodoPath(l.path)) ?? links[0];
  return raw ? lc(raw.character) : null;
}

/** the Library's label of a picture (useLibraryPicks.ts libraryLabel — the Studio's Library pick, cut to 120) */
export const cleanLabelOf = (it: Pick<CleanCandidate, "description" | "name">): string => (it.description || it.name || "Library picture").slice(0, 120);

/** The Studio page a Generate of the template on this one photo would have (RD1j's hand-off + the template picked:
 *  StudioPlay's onPick — prompt = normalizeTags(its text)): the bar = the photo as a Library pick, her, the engine, one
 *  try; RD2c: the batch's settings as the engine's hand-set ones (none → no hand-set settings). Pure. */
export function cleanDraftOf(tpl: Pick<StudioTemplate, "id" | "name" | "prompt">, model: string, pic: Pick<CleanCandidate, "url" | "name" | "description">, characterId: string | null, settings: CleanSettings = {}): StudioDraft {
  return {
    v: 1,
    model,
    prompt: normalizeTags(tpl.prompt),
    pictures: [{ url: pic.url, kind: kindOfUrl(pic.url), label: cleanLabelOf(pic), from: "Library" }],
    settings: Object.keys(settings).length ? { [model]: { ...settings } } : {},
    characterId,
    tries: 1,
    template: { id: tpl.id, name: tpl.name },
  };
}

/** the child's params.studio = the Studio's own stamp of that draft (play.ts stampOf — template stamped as its text). Pure. */
export const cleanStampOf = (draft: StudioDraft, tpl: Pick<StudioTemplate, "prompt" | "prompts">): StudioStamp => stampOf(draft, tpl);

// ── the save ────────────────────────────────────────────────────────────────────────────────────────────────────
/** params.autoClean read back (null = not a clean run). Pure. */
export function readAutoClean(v: unknown): AutoClean | null {
  if (!isObj(v) || typeof v.item_id !== "string" || !UUID_RE.test(v.item_id)) return null;
  const d = v.destination;
  const destination = isObj(d) && typeof d.character_id === "string" ? { character_id: d.character_id, ...(typeof d.clean_path === "string" ? { clean_path: d.clean_path } : {}) } : null;
  const targets = Array.isArray(v.targets)
    ? v.targets.filter(isObj).map((t) => ({ character: typeof t.character === "string" ? t.character : null, path: typeof t.path === "string" ? t.path : "clean" }))
    : undefined;
  return {
    item_id: lc(v.item_id),
    destination,
    ...(targets ? { targets } : {}),
    ...(typeof v.saved_at === "string" ? { saved_at: v.saved_at } : {}),
    ...(Array.isArray(v.clean_item_ids) ? { clean_item_ids: v.clean_item_ids.filter((x): x is string => typeof x === "string") } : {}),
    ...(typeof v.save_error === "string" ? { save_error: v.save_error } : {}),
    ...(typeof v.tries === "number" ? { tries: v.tries } : {}),
    ...(typeof v.lease_until === "string" ? { lease_until: v.lease_until } : {}),
  };
}

export type SaveDecision = "save" | "saved" | "not_done" | "leased" | "exhausted";
/** Whether a child's output is saved now: only a finished ("done") run, not saved yet, no live claim, fewer than
 *  CLEAN_SAVE_TRIES claims. Idempotent by design: a saved one → "saved" (nothing written again). Pure. */
export function saveDecisionOf(status: string, ac: AutoClean, now: number): SaveDecision {
  if (ac.saved_at) return "saved";
  if (status !== "done") return "not_done";
  if (ac.lease_until && time(ac.lease_until) > now) return "leased";
  if ((ac.tries ?? 0) >= CLEAN_SAVE_TRIES) return "exhausted";
  return "save";
}

/** The save's targets, read at its first claim: the destination's Clean; else every model holding the raw in Raw (Save to
 *  Library's every-model rule) at "clean"; else every model holding it at all; else ONE save with no link (the copy shows
 *  in All outfits as Unassigned). Pure. */
export function saveTargetsOf(dest: CleanDestination | null, rawLinks: readonly LinkAt[]): SaveTarget[] {
  if (dest) return [{ character: lc(dest.character_id), path: dest.clean_path ?? "clean" }];
  const uniq = (xs: readonly LinkAt[]) => [...new Set(xs.map((l) => lc(l.character)))];
  const inRaw = uniq(rawLinks.filter((l) => isRawTodoPath(l.path)));
  const any = inRaw.length ? inRaw : uniq(rawLinks);
  return any.length ? any.map((character) => ({ character, path: "clean" })) : [{ character: null, path: "clean" }];
}

/** After the save to a destination: the raw follows to HER raw/done when she does not hold it at all (the assign's
 *  follower rule, wardrobeAllOutfits.ts assignPlanOf) — one she holds in Raw was moved by Save to Library itself; one in
 *  Clean or Done stays. No destination → nothing (Save to Library moved it for every model holding it in Raw). Pure. */
export function followerLinkOf(dest: CleanDestination | null, rawLinksAfter: readonly LinkAt[]): { character: string; path: typeof RAW_DONE_PATH } | null {
  if (!dest) return null;
  const her = lc(dest.character_id);
  return rawLinksAfter.some((l) => lc(l.character) === her) ? null : { character: her, path: RAW_DONE_PATH };
}

/** The output pictures of a finished run (its `outputs`, e.g. { image: url } or lists): every https url, in order, each
 *  once — Save to Library checks each is one of the account's generation pictures. Pure. */
export function outputUrlsOf(outputs: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 4) return;
    if (typeof v === "string") {
      if (/^https:\/\/\S+$/.test(v) && kindOfUrl(v) === "image" && !out.includes(v)) out.push(v);
    } else if (Array.isArray(v)) for (const x of v) walk(x, depth + 1);
    else if (isObj(v)) for (const x of Object.values(v)) walk(x, depth + 1);
  };
  walk(outputs, 0);
  return out;
}

// ── /active ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** one child as /active reads it */
export type CleanRunRow = { id: string; parent_run_id: string | null; status: string; created_at: string; error?: string | null; autoClean: unknown };

/** A child's state: queued / running as the run; a finished run → saving until its save is recorded ("done"), "failed"
 *  once its saves are used up; a failed / cancelled / paused run → failed (its error). Pure. */
export function cleanStateOf(r: Pick<CleanRunRow, "status" | "error">, ac: AutoClean, now: number): { state: CleanItemState; error?: string } {
  if (r.status === "queued") return { state: "queued" };
  if (r.status === "running") return { state: "running" };
  if (r.status === "done") {
    if (ac.saved_at) return { state: "done" };
    const d = saveDecisionOf(r.status, ac, now);
    return d === "exhausted" ? { state: "failed", error: ac.save_error ?? "The save failed." } : { state: "saving" };
  }
  if (r.status === "paused") return { state: "failed", error: CLEAN_WORDS.paused };
  return { state: "failed", error: r.error || CLEAN_WORDS.stopped };
}

/** The account's clean runs (any order) → /active's answer: per photo its NEWEST run (a retry hides the old failure), a
 *  "done" one only within CLEAN_DONE_SHOW_MS of its save; per batch its counts over every child. Newest first. Pure. */
export function cleanActiveOf(rows: readonly CleanRunRow[], now: number): CleanActive {
  const sorted = [...rows].sort((a, b) => time(b.created_at) - time(a.created_at) || (a.id < b.id ? -1 : 1));
  const items: CleanActiveItem[] = [];
  const seen = new Set<string>();
  const batches = new Map<string, CleanActiveBatch>();
  for (const r of sorted) {
    const ac = readAutoClean(r.autoClean);
    // a Clean is always a batch's child (startRun with items); a stamp on a top-level run is not one of ours
    if (!ac || !r.parent_run_id) continue;
    const s = cleanStateOf(r, ac, now);
    {
      const b = batches.get(r.parent_run_id) ?? { batch_id: r.parent_run_id, total: 0, done: 0, failed: 0, created_at: r.created_at };
      b.total++;
      if (s.state === "done") b.done++;
      if (s.state === "failed") b.failed++;
      if (time(r.created_at) < time(b.created_at)) b.created_at = r.created_at;
      batches.set(r.parent_run_id, b);
    }
    if (seen.has(ac.item_id)) continue;
    seen.add(ac.item_id);
    if (s.state === "done" && now - time(ac.saved_at) > CLEAN_DONE_SHOW_MS) continue;
    items.push({
      item_id: ac.item_id,
      state: s.state,
      run_id: r.id,
      batch_id: r.parent_run_id,
      ...(s.error ? { error: s.error } : {}),
      ...(s.state === "done" && ac.clean_item_ids ? { clean_item_ids: ac.clean_item_ids } : {}),
    });
  }
  return { items, batches: [...batches.values()].sort((a, b) => time(b.created_at) - time(a.created_at)) };
}

/** the photos whose newest clean run is still going (queued, running, saving) — a press skips them ("running"). Pure. */
export function busyItemsOf(active: CleanActive): Set<string> {
  return new Set(active.items.filter((i) => i.state === "queued" || i.state === "running" || i.state === "saving").map((i) => i.item_id));
}

// ── OP5b (WS-4): the claim is the database's ────────────────────────────────────────────────────────────────────
// A partial unique index (supabase/2026-12-07-op5b-clean-claim.sql: one LIVE clean run per (account, photo)) makes the
// insert of a batch fail with 23505 → the run store's 409 when another launch took one of its photos between this
// press's read and its insert (two tabs, two people of the account, a retried request). The parent and its children are
// ONE insert statement (store.ts createRun), so a refused insert leaves nothing behind: never a parent without children.
// On a 409: a batch id that now exists = this very press arrived twice (409 « already started »); else the photos are
// read again, the taken ones left out (skipped « running »), and the rest launched ONCE more; nothing left, or a second
// 409 → 409 « already being cleaned ». Never a 500, never a loop.

export type ClaimLaunchAnswer = { status: number; body: Obj };
export async function launchWithClaim<T extends { id: string }>(o: {
  picks: readonly T[];
  skipped: readonly CleanSkip[];
  batchId: string | null;
  launch: (picks: readonly T[]) => Promise<ClaimLaunchAnswer>;
  /** the photos a live clean run holds now (read after the refusal) */
  busyNow: () => Promise<ReadonlySet<string>>;
  /** does a run with this id exist on the account */
  batchExists: (id: string) => Promise<boolean>;
}): Promise<{ answer: ClaimLaunchAnswer; picks: readonly T[]; skipped: CleanSkip[] }> {
  const first = await o.launch(o.picks);
  if (first.status !== 409) return { answer: first, picks: o.picks, skipped: [...o.skipped] };
  if (o.batchId && (await o.batchExists(o.batchId))) {
    return { answer: { status: 409, body: { error: CLEAN_WORDS.started, code: "clean_started", batch_id: o.batchId } }, picks: [], skipped: [...o.skipped] };
  }
  const busy = await o.busyNow();
  const taken: CleanSkip[] = o.picks.filter((p) => busy.has(lc(p.id))).map((p) => ({ id: lc(p.id), reason: "running" as const }));
  const left = o.picks.filter((p) => !busy.has(lc(p.id)));
  const skipped = [...o.skipped, ...taken];
  const refused = (): ClaimLaunchAnswer => ({ status: 409, body: { error: CLEAN_WORDS.taken, code: "clean_taken", skipped } });
  if (!left.length || !taken.length) return { answer: refused(), picks: [], skipped };
  const again = await o.launch(left);
  if (again.status === 409) return { answer: refused(), picks: [], skipped };
  return { answer: again, picks: left, skipped };
}

/** OP5b (LIB-7): Retry by reference — the failed child as the server reads it → what to launch again, or why not. Pure. */
export function retryPlanOf(
  run: { status: string; parent_run_id: string | null; autoClean: unknown } | null,
  now: number,
): { ok: { itemId: string; destination: CleanDestination | null } } | { status: 404 | 409; error: string } {
  const ac = run ? readAutoClean(run.autoClean) : null;
  if (!run || !ac || !run.parent_run_id) return { status: 404, error: CLEAN_WORDS.retryGone };
  if (cleanStateOf(run, ac, now).state !== "failed") return { status: 409, error: CLEAN_WORDS.notFailed };
  return { ok: { itemId: ac.item_id, destination: ac.destination } };
}

// ── OC1: Clean outfit runs ──────────────────────────────────────────────────────────────────────────────────────
/** the pair as a child's params keep it (params.cleanBatch.templates, from the parent): each template's id, name and
 *  text as the Studio's box holds it (normalizeTags — the stamp's prompt) */
export type CleanPairStamp = Record<OutfitTemplate, CleanTemplateRef & { prompt: string }>;
/** the pair → what the children keep (their stamps' templates and texts). Pure. */
export const cleanPairStampOf = (pair: Record<OutfitTemplate, Pick<StudioTemplate, "id" | "name" | "prompt">>): CleanPairStamp =>
  Object.fromEntries(OUTFIT_TEMPLATE_KEYS.map((t) => [t, { id: pair[t].id, name: pair[t].name, prompt: normalizeTags(pair[t].prompt) }])) as CleanPairStamp;
/** the pair as the answers name it. Pure. */
export const cleanPairRefsOf = (pair: Record<OutfitTemplate, Pick<StudioTemplate, "id" | "name">>): Record<OutfitTemplate, CleanTemplateRef> =>
  Object.fromEntries(OUTFIT_TEMPLATE_KEYS.map((t) => [t, { id: pair[t].id, name: pair[t].name }])) as Record<OutfitTemplate, CleanTemplateRef>;

/** An engine's settings as the recipe sends them (Describe & generate's makerFields: the size, the fixed ones) — the
 *  stamp's settings for a try on it (History, Open in Studio). Pure. */
export function outfitEngineSettingsOf(engine: OutfitEngine): CleanSettings {
  const m = makerOf(OUTFIT_ENGINES[engine].id);
  const f = makerFields(m, { refs: [], prompt: "", size: OUTFIT_ENGINES[engine].size, characterId: null });
  const out: CleanSettings = {};
  for (const [k, v] of Object.entries(f)) {
    if (k === "model" || k === "prompt" || k === "characterId" || k === m.images) continue;
    if (typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) out[k] = v;
  }
  return out;
}

/** The save's patch of a child's Studio stamp (params.studio), from its finished run's outputs.clean: the template the
 *  reader picked (its id, name and text from params.cleanBatch.templates — so the try counts for it) and the engine that
 *  made the kept picture (its model id and settings); `basedOn` dropped, not edited. The photo (pictures), the character
 *  and the rest kept. null = nothing to patch (not a Clean outfit run, or the pair / the trace unreadable). Pure. */
export function cleanStampPatchOf(params: unknown, outputs: unknown): Obj | null {
  if (!isObj(params) || !isObj(params.studio) || !isObj(outputs) || !isObj(outputs.clean)) return null;
  const clean = outputs.clean;
  const t = OUTFIT_TEMPLATE_KEYS.find((k) => k === clean.template);
  const e = OUTFIT_ENGINE_KEYS.find((k) => k === clean.engine);
  const pair = isObj(params.cleanBatch) && isObj(params.cleanBatch.templates) ? params.cleanBatch.templates : null;
  const tpl = t && pair && isObj(pair[t]) ? pair[t] : null;
  if (!t || !e || !tpl || typeof tpl.id !== "string" || typeof tpl.name !== "string" || typeof tpl.prompt !== "string") return null;
  const { basedOn: _basedOn, ...studio } = params.studio;
  void _basedOn;
  return {
    ...studio,
    model: typeof clean.model === "string" && clean.model ? clean.model : OUTFIT_ENGINES[e].id,
    prompt: tpl.prompt,
    settings: outfitEngineSettingsOf(e),
    template: { id: tpl.id, name: tpl.name },
    edited: false,
  };
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** One photo's price from the batch run's estimate (its steps' usd summed over every item). OC2: either try can be either
 *  engine — the outline prices `first` on Seedream and `retry` on GPT Image (definition.ts), so a try counts at the
 *  DEARER of the two: ≈ = the reader + one try + the check; at most = the reader + two tries + two checks. total = ≈ ×
 *  count. No steps → the run's usd both ways. Pure. */
export function cleanPriceOf(estimate: unknown, count: number): { unit_usd: number; unit_max_usd: number; total_usd: number } {
  const n = Math.max(1, count);
  const e = isObj(estimate) ? estimate : {};
  const steps = Array.isArray(e.steps) ? e.steps.filter(isObj) : [];
  const usd = (s: Obj) => (typeof s.usd === "number" && Number.isFinite(s.usd) && s.usd > 0 ? s.usd : 0);
  if (!steps.length) {
    const all = round6(usd(e) / n);
    return { unit_usd: all, unit_max_usd: all, total_usd: round6(all * count) };
  }
  const at = (key: string) => steps.filter((s) => String(s.key) === key).reduce((a, s) => a + usd(s), 0);
  const tryUsd = Math.max(at("first"), at("retry"));
  const check1 = at("check1");
  const check2 = at("check2") || check1;
  const unit = round6((at("read") + tryUsd + check1) / n);
  return { unit_usd: unit, unit_max_usd: round6((at("read") + 2 * tryUsd + check1 + check2) / n), total_usd: round6(unit * count) };
}
/** OC2b: what the member's daily cap (402) counts for a batch of `count` photos: each photo's worst case — the panel's
 *  « up to » (cleanPriceOf's unit_max_usd: the reader + two tries at the dearer engine + two checks) × count. Pure. */
export function cleanCapOf(estimate: unknown, count: number): number {
  return round6(cleanPriceOf(estimate, count).unit_max_usd * Math.max(1, count));
}

/** a child's step row as /active reads it (one read of workflow_steps: keys read, first, plan, verdict; `model` = the
 *  model a maker step sent, OC2: the first try's engine) */
export type CleanStepRow = OutfitStepRow & { run_id: string; error?: string | null };
/** the step keys /active reads */
export const CLEAN_TRACE_KEYS = ["read", "first", "plan", "verdict"] as const;
/** /active's items with each run's trace (cleanTraceOf on its step rows: view, engine, attempt, checked, OC2 review) and, for a run
 *  that failed at its verdict, the verdict's own words as the reason (« Not clean after a retry with … »). An item with
 *  no rows (an older one-step run) is as it was. Pure. */
export function withCleanTrace(active: CleanActive, rows: readonly CleanStepRow[]): CleanActive {
  const byRun = new Map<string, CleanStepRow[]>();
  for (const r of rows) byRun.set(r.run_id, [...(byRun.get(r.run_id) ?? []), r]);
  return {
    ...active,
    items: active.items.map((it) => {
      const own = byRun.get(it.run_id);
      if (!own?.length) return it;
      const tr = cleanTraceOf(own);
      const verdict = own.find((r) => r.key === "verdict" && (r.map_index ?? null) === null);
      const reason = it.state === "failed" && verdict?.status === "failed" && typeof verdict.error === "string" && verdict.error.trim() ? verdict.error.trim() : null;
      return {
        ...it,
        ...(reason ? { error: reason } : {}),
        ...(tr.view ? { view: tr.view } : {}),
        ...(tr.engine ? { engine: tr.engine } : {}),
        ...(tr.attempt ? { attempt: tr.attempt } : {}),
        ...(typeof tr.checked === "boolean" ? { checked: tr.checked } : {}),
        ...(tr.review ? { review: true, ...(tr.review_reason ? { review_reason: tr.review_reason } : {}) } : {}),
      };
    }),
  };
}
