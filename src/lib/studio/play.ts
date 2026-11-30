// The Studio page (2026-11-26, Bartolic: "redesign studio to basically be playground but with easily selectable stuff
// from trending and our models"): one model, the pictures in order, one prompt sent exactly as typed, the model's
// settings, Generate. A Generate is the Playground's one-step run (/api/workflows/run-definition) carrying the page as
// it was set (params.studio, this file's stamp) and the note "Studio · <model>", so its results open here again
// ("Open in Studio", studio/fromRow.ts). CS1 (2026-11-30): Image Studio's combos (lib/studio/combos.ts) — the draft's
// `combo` (the picture to reproduce, the meta prompt, Neon's answer, the depth map), what a combo try sends (comboSent:
// the depth map first, the prompt's {{neon}} filled) and its stamp. Pure: no fetch, no React.

import { offeredSizeField, offeredSizeValue } from "@/lib/models/sizeClass";
import { comboOf, fillNeon, isPrepPart, PREP_PAGE, prepResultOf, type PrepPart, type StudioCombo } from "@/lib/studio/combos";

/** a picture (or a reference video) as the model gets it, with where it came from. `off` (UR1, the page's pictures
 *  only): kept in the page's pictures but left out of the try — not sent, not numbered, not in a run's stamp. */
export type StudioPic = { url: string; kind: "image" | "video"; label: string; from: string; off?: true };
export type StudioValue = string | number | boolean;
/** a saved prompt template a try was written from (ST2: its id and its name when it was picked) */
export type StudioTemplateRef = { id: string; name: string };

/** what the page keeps between visits, and what a Generate stamps on its run */
export type StudioDraft = {
  v: 1;
  model: string;
  prompt: string;
  pictures: StudioPic[];
  /** per model id: its settings (a model switch keeps each model's own) */
  settings: Record<string, Record<string, StudioValue>>;
  characterId: string | null;
  /** tries per Generate press */
  tries: number;
  /** ST2: the prompt template picked (the prompt is its text, maybe edited) — null = none */
  template: StudioTemplateRef | null;
  /** CS1: Image Studio's combo (lib/studio/combos.ts) and what it holds — absent on a page that never picked one; kept
   *  while another engine is picked (`id` null), so going back finds it as it was */
  combo?: ComboState;
};

/** CS1b: one of a write's two runs (the depth map's, Neon's) — its id ("" when a try's stamp did not keep it), when it
 *  started (0 = not known here), where it stands, why it failed */
export type ComboJob = { run: string; at: number; state: "working" | "done" | "failed"; error: string | null };
/** CS1: the last "Write the prompt" — the picture it read, the depth map and Neon's answer (editable; a new write
 *  replaces them) and (CS1b) the two runs that make them, side by side; either may be written again alone */
export type ComboWritten = {
  source: string;
  depth: string | null;
  answer: string | null;
  jobs: Record<PrepPart, ComboJob | null>;
};
/** CS1: a combo on the page: which one is on (null = the plain engine), the picture to reproduce (never sent to the main
 *  model), the meta prompt and its template, the last write */
export type ComboState = {
  id: string | null;
  source: StudioPic | null;
  meta: string;
  metaTemplate: StudioTemplateRef | null;
  written: ComboWritten | null;
};
/** CS1: a try's combo as stamped — the picture to reproduce, the depth map, the meta prompt (and its template) and
 *  Neon's answer as sent, the two runs that made them (CS1b) */
export type StampCombo = {
  id: string;
  source: StudioPic;
  depth: string | null;
  meta: string;
  metaTemplate: StudioTemplateRef | null;
  answer: string | null;
  runs: Record<PrepPart, string | null>;
};

/** the run's stamp (params.studio): the page as it was for this try */
export type StudioStamp = {
  v: 1;
  model: string;
  prompt: string;
  pictures: StudioPic[];
  settings: Record<string, StudioValue>;
  characterId: string | null;
  /** ST2: the template the prompt came from, and whether the prompt was edited from it */
  template: StudioTemplateRef | null;
  edited: boolean;
  /** CS1: the combo the try was made with (`prompt` is then as typed, its {{neon}} slot unfilled; `pictures` are hers —
   *  stampSent gives what the model got) */
  combo?: StampCombo;
};

export const DEFAULT_MODEL = "bytedance/seedream-v5.5/edit";

// ── SP1 (2026-11-27 — Bartolic: "studio for video and studio for images seperately, same app same everything just
// organized better"): the one Studio page, twice — /studio/images (picture models) and /studio/videos (video models) ──
export type StudioKind = "image" | "video";
export const STUDIO_PATH: Readonly<Record<StudioKind, string>> = { image: "/studio/images", video: "/studio/videos" };
/** the Studio used last (browser storage) — /studio opens it */
export const LAST_STUDIO_KEY = "studio-play:kind";
/** each Studio's starting model */
export const STUDIO_DEFAULT_MODEL: Readonly<Record<StudioKind, string>> = { image: DEFAULT_MODEL, video: "alibaba/wan-3.0-prime/reference-to-video" };
const VIDEO_MODEL_RE = /(?:^|[/-])(?:[a-z]+-to-video|video|i2v|t2v|v2v|r2v)(?:$|[/-])/i;
/** which Studio a model belongs in: the catalog's video models (`videoModels`, from the server) → video; a model the
 *  catalog does not hold, by its id ("…/reference-to-video", "…/image-to-video", "…-i2v" → video); the rest → image. Pure. */
export const studioKindOf = (modelId: string, videoModels?: ReadonlySet<string>): StudioKind =>
  videoModels?.has(modelId) || VIDEO_MODEL_RE.test(modelId) ? "video" : "image";
export const TRIES = [1, 2, 4] as const;
/** a reference video longer than this goes in as its first seconds (Wan / Seedance take ≤ 15 s) */
export const REF_VIDEO_MAX_S = 15;
export const NOTE_HEAD = "Studio · ";

export const newDraft = (): StudioDraft => ({ v: 1, model: DEFAULT_MODEL, prompt: "", pictures: [], settings: {}, characterId: null, tries: 1, template: null });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isValue = (v: unknown): v is StudioValue => typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));
const VIDEO_RE = /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i;
export const kindOfUrl = (url: string): "image" | "video" => (VIDEO_RE.test(url) ? "video" : "image");

function readPics(v: unknown): StudioPic[] {
  if (!Array.isArray(v)) return [];
  const out: StudioPic[] = [];
  for (const p of v) {
    if (!isObj(p) || !/^https?:\/\//.test(str(p.url))) continue;
    const url = str(p.url);
    if (out.some((x) => x.url === url)) continue;
    out.push({ url, kind: p.kind === "video" || p.kind === "image" ? p.kind : kindOfUrl(url), label: str(p.label), from: str(p.from), ...(p.off === true ? { off: true as const } : {}) });
  }
  return out;
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a template reference read back; anything else → null. Pure. */
export function readTemplateRef(v: unknown): StudioTemplateRef | null {
  if (!isObj(v) || !UUID_RE.test(str(v.id)) || !str(v.name).trim()) return null;
  return { id: str(v.id).toLowerCase(), name: str(v.name).trim().slice(0, 80) };
}

function readSettings(v: unknown): Record<string, StudioValue> {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, x]) => isValue(x))) as Record<string, StudioValue>;
}

/** the stored draft read back; anything else → a fresh one. A draft from before CS1 has no combo: none. Pure. */
export function readDraft(v: unknown): StudioDraft {
  if (!isObj(v) || v.v !== 1) return newDraft();
  const settings: StudioDraft["settings"] = {};
  if (isObj(v.settings)) for (const [k, s] of Object.entries(v.settings)) settings[k] = readSettings(s);
  const tries = TRIES.includes(v.tries as (typeof TRIES)[number]) ? (v.tries as number) : 1;
  const combo = readComboState(v.combo);
  return {
    v: 1,
    model: str(v.model) || DEFAULT_MODEL,
    prompt: str(v.prompt),
    pictures: readPics(v.pictures),
    settings,
    characterId: str(v.characterId) || null,
    tries,
    template: readTemplateRef(v.template),
    ...(combo ? { combo } : {}),
  };
}

// ── CS1 · combos (lib/studio/combos.ts): the picture to reproduce, the meta prompt, Neon's answer and the depth map ────
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const readPic = (v: unknown): StudioPic | null => {
  const p = readPics([v])[0];
  return p ? picUsed(p, true) : null;
};

/** a combo state read back (the remembered page); anything else → null. An unknown combo id reads as none on. Pure. */
export function readComboState(v: unknown): ComboState | null {
  if (!isObj(v)) return null;
  const w = isObj(v.written) ? v.written : null;
  const jobs = w && isObj(w.jobs) ? w.jobs : null;
  const written: ComboWritten | null =
    w && isUrl(w.source) && jobs
      ? { source: str(w.source), depth: isUrl(w.depth) ? w.depth : null, answer: typeof w.answer === "string" ? w.answer : null, jobs: { depth: readJob(jobs.depth), neon: readJob(jobs.neon) } }
      : null;
  return { id: comboOf(v.id) ? str(v.id) : null, source: readPic(v.source), meta: str(v.meta), metaTemplate: readTemplateRef(v.metaTemplate), written };
}
function readJob(v: unknown): ComboJob | null {
  if (!isObj(v) || !(str(v.run) === "" || UUID_RE.test(str(v.run)))) return null;
  return {
    run: str(v.run).toLowerCase(),
    at: typeof v.at === "number" && Number.isFinite(v.at) ? v.at : 0,
    state: v.state === "working" || v.state === "failed" ? v.state : "done",
    error: str(v.error) || null,
  };
}

/** a finished run of a write, as a try's stamp keeps it */
const doneJob = (run: string | null): ComboJob => ({ run: run ?? "", at: 0, state: "done", error: null });
/** a combo state with nothing in it */
export const emptyCombo = (): ComboState => ({ id: null, source: null, meta: "", metaTemplate: null, written: null });

/** the combo on the page (null = none), its state, and the last write's depth map and answer when it read the picture to
 *  reproduce now (a write for another picture does not count); per run (CS1b): `busy` = still running, `fails` = why
 *  it failed; `working` = either is running. Pure. */
export function comboOn(d: Pick<StudioDraft, "combo">): {
  c: StudioCombo;
  s: ComboState;
  depth: string | null;
  answer: string | null;
  working: boolean;
  busy: Record<PrepPart, boolean>;
  fails: Record<PrepPart, string | null>;
} | null {
  const s = d.combo;
  const c = s?.id ? comboOf(s.id) : null;
  if (!s || !c) return null;
  const w = s.written && s.source && s.written.source === s.source.url ? s.written : null;
  const busy = { depth: w?.jobs.depth?.state === "working", neon: w?.jobs.neon?.state === "working" };
  const failOf = (j: ComboJob | null | undefined) => (j?.state === "failed" ? (j.error ?? "The run failed.") : null);
  return { c, s, depth: w?.depth ?? null, answer: w?.answer ?? null, working: busy.depth || busy.neon, busy, fails: { depth: failOf(w?.jobs.depth), neon: failOf(w?.jobs.neon) } };
}

/** a depth map as a picture of the try (Image 1) */
export const depthPic = (url: string): StudioPic => ({ url, kind: "image", label: "Depth map", from: "Depth Anything V2" });

/** the combo picked: the main model, the combo on; an empty prompt / meta prompt gets the combo's own (text already
 *  there is never replaced). Pure. */
export function withCombo(d: StudioDraft, c: StudioCombo): StudioDraft {
  const cur = d.combo ?? emptyCombo();
  return { ...d, model: c.model, prompt: d.prompt.trim() ? d.prompt : c.prompt, combo: { ...cur, id: c.id, meta: cur.meta.trim() ? cur.meta : c.meta } };
}
/** a plain engine picked: the combo off, kept as it was for later. Pure. */
export const withEngine = (d: StudioDraft, model: string): StudioDraft => ({ ...d, model, ...(d.combo ? { combo: { ...d.combo, id: null } } : {}) });

/** what a combo try sends (null = no combo on): the depth map first, then her pictures in use; the prompt with Neon's
 *  answer in its slot (`slot`); `why` = what stops a Generate. Pure. */
export function comboSent(d: Pick<StudioDraft, "combo" | "pictures" | "prompt">): { pictures: StudioPic[]; prompt: string; why: string | null; slot: ReturnType<typeof fillNeon>; depth: string | null; answer: string | null } | null {
  const on = comboOn(d);
  if (!on) return null;
  const slot = fillNeon(d.prompt, on.answer);
  const why = !on.s.source
    ? "Pick the picture to reproduce first (step 2)."
    : on.busy.depth && !on.depth
      ? "The depth map is still being made."
      : on.busy.neon && slot.has
        ? "Neon is still writing the prompt."
        : !on.depth
          ? on.fails.depth
            ? "The depth map failed: make it again (step 3)."
            : "Write the prompt first (step 3): it makes the depth map and Neon's answer."
          : slot.missing
            ? on.fails.neon
              ? "Neon's answer failed: ask Neon again (step 3), or type the answer."
              : "The prompt's {{neon}} has no answer to fill it: write the prompt again (step 3) or type Neon's answer."
            : on.busy.depth
              ? "The depth map is still being made."
              : null;
  return { pictures: [...(on.depth ? [depthPic(on.depth)] : []), ...usedPictures(d.pictures)], prompt: slot.text, why, slot, depth: on.depth, answer: on.answer };
}

function readStampCombo(v: unknown): StampCombo | null {
  if (!isObj(v) || !comboOf(v.id)) return null;
  const source = readPic(v.source);
  if (!source) return null;
  return {
    id: str(v.id),
    source,
    depth: isUrl(v.depth) ? v.depth : null,
    meta: str(v.meta),
    metaTemplate: readTemplateRef(v.metaTemplate),
    answer: typeof v.answer === "string" ? v.answer : null,
    runs: { depth: runIdOf(isObj(v.runs) ? v.runs.depth : null), neon: runIdOf(isObj(v.runs) ? v.runs.neon : null) },
  };
}
const runIdOf = (v: unknown): string | null => (UUID_RE.test(str(v)) ? str(v).toLowerCase() : null);

/** what a stamped try's model got: its prompt and pictures — for a combo try the prompt with Neon's answer in its slot
 *  and the depth map first. Pure. */
export function stampSent(s: Pick<StudioStamp, "prompt" | "pictures" | "combo">): { prompt: string; pictures: StudioPic[] } {
  const pics = usedPictures(s.pictures);
  if (!s.combo) return { prompt: s.prompt, pictures: pics };
  return { prompt: fillNeon(s.prompt, s.combo.answer).text, pictures: [...(s.combo.depth ? [depthPic(s.combo.depth)] : []), ...pics] };
}

/** a "Write the prompt" run's stamp (params.studio, page "prep"): which of the two it is (CS1b), the other one's id, the
 *  combo, the picture it read, the meta prompt (both carry the whole page, so either opens it again). Pure. */
export type PrepStamp = { v: 1; page: typeof PREP_PAGE; part: PrepPart; pair: string | null; combo: string; source: StudioPic; meta: string; metaTemplate: StudioTemplateRef | null };
export const prepStampOf = (c: StudioCombo, part: PrepPart, pair: string | null, source: StudioPic, meta: string, metaTemplate: StudioTemplateRef | null): PrepStamp => ({
  v: 1, page: PREP_PAGE, part, pair, combo: c.id, source, meta, metaTemplate,
});
export function readPrepStamp(v: unknown): PrepStamp | null {
  if (!isObj(v) || v.v !== 1 || v.page !== PREP_PAGE || !comboOf(v.combo) || !isPrepPart(v.part)) return null;
  const source = readPic(v.source);
  return source ? { v: 1, page: PREP_PAGE, part: v.part, pair: runIdOf(v.pair), combo: str(v.combo), source, meta: str(v.meta), metaTemplate: readTemplateRef(v.metaTemplate) } : null;
}

/** a picture added at the end (or `first`); one already in is not added twice; null = the model is full. Pure. */
export function withPicture(pics: readonly StudioPic[], pic: StudioPic, max: number | null, first = false): StudioPic[] | null {
  if (pics.some((p) => p.url === pic.url)) return [...pics];
  if (max !== null && pics.length >= max) return null;
  return first ? [pic, ...pics] : [...pics, pic];
}

/** the picture used in the try (true) or left out (false). Pure. */
export function picUsed(p: StudioPic, on: boolean): StudioPic {
  const { off, ...rest } = p;
  void off;
  return on ? rest : { ...rest, off: true };
}

/** the pictures a try sends: the ones not left out, in order. Pure. */
export const usedPictures = (pics: readonly StudioPic[]): StudioPic[] => pics.filter((p) => !p.off);

/** each picture's number as the Studio shows it on its tile — pictures 1, 2, 3…, videos "Video 1", "Video 2"… (the prompt's
 *  @Image / @Video order). Pure. */
export function picNumbers(pics: readonly { kind: "image" | "video" }[]): string[] {
  let img = 0;
  let vid = 0;
  return pics.map((p) => (p.kind === "video" ? `Video ${++vid}` : String(++img)));
}

/** the press's stamp; `templatePrompt` = the picked template's saved text (edited = the prompt differs). CS1: with a
 *  combo on, its picture to reproduce, depth map, meta prompt and Neon's answer too. Pure. */
export const stampOf = (d: StudioDraft, templatePrompt?: string | null): StudioStamp => {
  const on = comboOn(d);
  return {
    v: 1,
    model: d.model,
    prompt: d.prompt,
    pictures: usedPictures(d.pictures),
    settings: d.settings[d.model] ?? {},
    characterId: d.characterId,
    template: d.template,
    edited: !!d.template && typeof templatePrompt === "string" && templatePrompt !== d.prompt,
    ...(on && on.s.source
      ? { combo: { id: on.c.id, source: on.s.source, depth: on.depth, meta: on.s.meta, metaTemplate: on.s.metaTemplate, answer: on.answer, runs: { depth: on.s.written?.jobs.depth?.run || null, neon: on.s.written?.jobs.neon?.run || null } } }
      : {}),
  };
};

/** a run's params.studio read back; anything else → null. Pure. */
export function readStudioStamp(v: unknown): StudioStamp | null {
  if (!isObj(v) || v.v !== 1 || !str(v.model) || typeof v.prompt !== "string") return null;
  const template = readTemplateRef(v.template);
  const combo = readStampCombo(v.combo);
  return { v: 1, model: str(v.model), prompt: v.prompt, pictures: readPics(v.pictures), settings: readSettings(v.settings), characterId: str(v.characterId) || null, template, edited: !!template && v.edited === true, ...(combo ? { combo } : {}) };
}

const CHARACTER_PATH = /\/characters\/[0-9a-f-]{36}\/([0-9a-f-]{36})\//i;
/** The character whose pictures a try sends (storage path characters/<account>/<character>/…), when every such picture
 *  is one character's; none or several → null. A try without a character chip still lands on her in the Feed (ST1g,
 *  2026-11-26). Pure. */
export function characterOfMedia(urls: readonly string[]): string | null {
  const ids = new Set<string>();
  for (const u of urls) {
    const m = CHARACTER_PATH.exec(u);
    if (m) ids.add(m[1].toLowerCase());
  }
  return ids.size === 1 ? [...ids][0] : null;
}

/** "Studio · <model name>" (+ " · <template name>", ST2) — every Studio try's note (History's line; the Lightbox's and
 *  History's Open in Studio) */
export const studioNoteOf = (modelName: string, templateName?: string | null): string => `${NOTE_HEAD}${modelName}${templateName ? ` · ${templateName}` : ""}`.slice(0, 200);
export const isStudioNote = (note: unknown): boolean => str(note).startsWith(NOTE_HEAD);

/** a try opened again: its stamp, else what the model got (the prompt, the files in the first list, the settings it
 *  took) — for a run sent before stamps. CS1: a combo try puts its combo back (on, with its picture to reproduce, meta
 *  prompt, depth map and Neon's answer); a try without one turns the page's combo off; a "Write the prompt" run (`run` =
 *  its view) opens the combo on its picture with what it wrote, the page's prompt and pictures kept. Pure. */
export function openedDraft(
  view: { studio?: unknown; inputs?: unknown; model?: string | null; characterId?: string | null; run?: { id: string; status?: unknown; error?: unknown; outputs?: unknown; steps?: unknown } | null },
  base: StudioDraft,
): StudioDraft | null {
  const prep = readPrepStamp(view.studio);
  const pc = prep ? comboOf(prep.combo) : null;
  if (prep && pc) {
    // CS1b: this run's part as it stands; the other run (its id from the stamp) is read on by the page (working until then)
    const r = view.run ? prepResultOf(prep.part, view.run) : null;
    const job: ComboJob | null = r && view.run ? { run: view.run.id.toLowerCase(), at: 0, state: r.state, error: r.error } : null;
    const other: PrepPart = prep.part === "depth" ? "neon" : "depth";
    const pair: ComboJob | null = prep.pair ? { run: prep.pair, at: 0, state: "working", error: null } : null;
    const written: ComboWritten | null = job
      ? { source: prep.source.url, depth: prep.part === "depth" ? r!.value : null, answer: prep.part === "neon" ? r!.value : null, jobs: { [prep.part]: job, [other]: pair } as Record<PrepPart, ComboJob | null> }
      : null;
    return withCombo({ ...base, combo: { ...(base.combo ?? emptyCombo()), source: prep.source, meta: prep.meta, metaTemplate: prep.metaTemplate, written } }, pc);
  }
  const s = readStudioStamp(view.studio);
  if (s) {
    const combo: Pick<StudioDraft, "combo"> = s.combo
      ? {
          combo: {
            id: s.combo.id, source: s.combo.source, meta: s.combo.meta, metaTemplate: s.combo.metaTemplate,
            written: { source: s.combo.source.url, depth: s.combo.depth, answer: s.combo.answer, jobs: { depth: doneJob(s.combo.runs.depth), neon: doneJob(s.combo.runs.neon) } },
          },
        }
      : base.combo
        ? { combo: { ...base.combo, id: null } }
        : {};
    return { ...base, model: s.model, prompt: s.prompt, pictures: s.pictures, settings: { ...base.settings, [s.model]: s.settings }, characterId: s.characterId ?? base.characterId, template: s.template, ...combo };
  }
  const inputs = isObj(view.inputs) ? view.inputs : null;
  if (!inputs || !view.model) return null;
  const prompt = str(inputs.prompt);
  const urls: string[] = [];
  const settings: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (k === "prompt") continue;
    if (Array.isArray(v)) for (const x of v) urls.push(str(isObj(x) ? x.url : x));
    else if (typeof v === "string" && /^https?:\/\//.test(v)) urls.push(v);
    else if (isValue(v)) settings[k] = v;
  }
  const pictures = readPics(urls.filter(Boolean).map((url) => ({ url, label: "From the run", from: "Run" })));
  return { ...base, model: view.model, prompt, pictures, settings: { ...base.settings, [view.model]: settings }, characterId: view.characterId ?? base.characterId };
}

// ── the shape settings (2026-11-26, Bartolic: "the sizes should show rectangles and aspect ratio") ────────────────
// A shape setting (size / aspect_ratio / ratio) is drawn as rectangles in their shape with the ratio under each. One whose
// own default is a fixed shape — Seedream 5.5's is 2048*2048, a square — or none (Nano Banana's) reads "Like picture 1"
// until it is set by hand: the option nearest picture 1's shape, the largest of the equally near (a 9:16 reel frame gets
// 1584*2816). One whose default already adapts (Wan's and Seedance's "adaptive") keeps it.

/** "Like picture 1" — a shape setting's value until it is set by hand */
export const LIKE_PICTURE = "match";
export const SHAPE_FIELDS = ["size", "aspect_ratio", "ratio"];
const ADAPTS_RE = /^(adaptive|auto|match[\w-]*|default|keep[\w-]*)$/i;

type Opt = { value: string | number; label: string };
type Field = { name: string; default?: unknown; options?: Opt[] };

/** an option's shape: "1584*2816", "1584x2816", "9:16" → width, height, width ÷ height; null = not a shape */
export function shapeOf(v: unknown): { w: number; h: number; r: number } | null {
  const m = /^(\d+(?:\.\d+)?)\s*[*x×:]\s*(\d+(?:\.\d+)?)$/i.exec(String(v).trim());
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return w > 0 && h > 0 ? { w, h, r: w / h } : null;
}

const RATIOS: [number, number][] = [[1, 1], [4, 5], [5, 4], [3, 4], [4, 3], [2, 3], [3, 2], [9, 16], [16, 9], [21, 9], [9, 21], [1, 2], [2, 1]];
/** the ratio a shape reads as: "9:16" for 1584*2816, "21:9" for 3136*1344; else its numbers reduced. Pure. */
export function ratioOf(w: number, h: number): string {
  const r = w / h;
  const near = RATIOS.find(([a, b]) => Math.abs(Math.log(a / b / r)) < 0.02);
  if (near) return `${near[0]}:${near[1]}`;
  const g = (x: number, y: number): number => (y ? g(y, x % y) : x);
  const d = g(Math.round(w), Math.round(h)) || 1;
  return `${Math.round(w) / d}:${Math.round(h) / d}`;
}

/** the option nearest w × h in shape, the largest of the equally near; null = no shape options. Pure. */
export function nearestShape(options: readonly Opt[], w: number, h: number): Opt | null {
  if (!(w > 0 && h > 0)) return null;
  const want = Math.log(w / h);
  let best: Opt | null = null;
  let bestD = Infinity;
  let bestA = 0;
  for (const o of options) {
    const s = shapeOf(o.value);
    if (!s) continue;
    const d = Math.abs(Math.log(s.r) - want);
    const a = s.w * s.h;
    if (d < bestD - 0.01 || (d <= bestD + 0.01 && a > bestA)) {
      best = o;
      bestD = Math.min(d, bestD);
      bestA = a;
    }
  }
  return best;
}

/** a shape setting: one with shape options */
export const isShapeField = (f: Field): boolean => SHAPE_FIELDS.includes(f.name) && (f.options ?? []).some((o) => shapeOf(o.value));
/** whether it reads "Like picture 1" when unset: a shape setting whose default does not adapt */
export const followsPicture = (f: Field): boolean => isShapeField(f) && !ADAPTS_RE.test(String(f.default ?? ""));

// AR1 (2026-11-29, Adam: "most-used first", a hover tip on each tile, 3:4 / 9:16 to start): the shapes the agency uses
// most come first — pictures 3:4, 9:16, 4:5, 1:1, 2:3; videos 9:16, 3:4, 1:1, 16:9 (auto first since AR2) — then the rest in the
// model's own order. The first of each list is where the Studio starts when the shape is not set by hand.
export type ShapeKind = "image" | "video";
/** the most-used shapes, first to last ("auto" = an option the engine picks by itself, e.g. auto / adaptive) */
// AR2 (2026-11-30, Adam: "la version adaptive doit toujours être en première, et ensuite on suit l'ordre qu'on a
// défini"): the tile the engine picks (auto / adaptive) always comes first, then "Picture 1", then the list below and
// the rest — so "auto" left the list; the list's first is still where the Studio starts (3:4 pictures, 9:16 videos).
export const SHAPE_ORDER: Readonly<Record<ShapeKind, readonly string[]>> = {
  image: ["3:4", "9:16", "4:5", "1:1", "2:3"],
  video: ["9:16", "3:4", "1:1", "16:9"],
};
/** a tile's short use, by ratio */
export const SHAPE_USES: Readonly<Record<string, string>> = {
  "3:4": "Carousels and feed posts",
  "9:16": "Stories, Reels and TikTok",
  "4:5": "Instagram feed, tall",
  "1:1": "Square posts and profile pictures",
  "2:3": "Tall photo, Pinterest",
  "3:2": "Classic landscape photo",
  "4:3": "Landscape, classic camera",
  "5:4": "Feed, slightly wide",
  "16:9": "YouTube and widescreen",
  "21:9": "Cinematic banner",
  "4:1": "Wide banner",
  "8:1": "Wide banner",
  "1:4": "Tall strip",
  "1:8": "Tall strip",
  auto: "The engine picks",
};
const ENGINE_PICKS_RE = /^(auto|adaptive)$/i;
/** an option's key in SHAPE_ORDER / SHAPE_USES: its ratio ("9:16" for 1584*2816), "auto" for auto / adaptive, else null. Pure. */
export function shapeKeyOf(v: unknown): string | null {
  const s = shapeOf(v);
  if (s) return ratioOf(s.w, s.h);
  return ENGINE_PICKS_RE.test(String(v).trim()) ? "auto" : null;
}
/** where a shape sits in the picker: the engine-picks tile ("auto") before all (AR2), then its place in the kind's
 *  most-used list, else after them all; no kind = the model's own order. Pure. */
export const shapeRank = (key: string | null, kind: ShapeKind | undefined): number => {
  if (kind && key === "auto") return -1;
  const i = kind && key ? SHAPE_ORDER[kind].indexOf(key) : -1;
  return i < 0 ? Infinity : i;
};
/** the picker's tiles in order (AR2): `tiles` sorted by rank (stable: the rest keep the model's order), "Picture 1"
 *  (when the setting follows picture 1) right after the engine-picks tile — first when there is none or no kind. Pure. */
export function orderShapeTiles<T extends { at: number }>(tiles: readonly T[], kind: ShapeKind | undefined, picture: boolean): (T | "picture-1")[] {
  const out: (T | "picture-1")[] = [...tiles].sort((a, b) => a.at - b.at);
  if (!picture) return out;
  const at = kind ? out.findIndex((t) => t !== "picture-1" && t.at >= 0) : 0;
  out.splice(at < 0 ? out.length : at, 0, "picture-1");
  return out;
}
/** the shape a Studio starts on when it is not set by hand: the largest option of the kind's first shape (3:4 for
 *  pictures, 9:16 for videos); undefined = the model has none (its own default stands). Pure. */
export function startShapeOf(f: Field, kind: ShapeKind | undefined): StudioValue | undefined {
  if (!kind || !isShapeField(f)) return undefined;
  const want = SHAPE_ORDER[kind][0];
  let best: Opt | null = null;
  for (const o of f.options ?? []) {
    const s = shapeOf(o.value);
    if (!s || ratioOf(s.w, s.h) !== want) continue;
    if (!best || s.w * s.h > shapeOf(best.value)!.w * shapeOf(best.value)!.h) best = o;
  }
  return best ? best.value : undefined;
}

/** the settings as sent: the hand-set ones; "Like picture 1" (set, or the default of a shape setting that follows the
 *  picture) turned into the nearest option — dropped when there is no picture, `waiting` while picture 1's size is still
 *  being read. `first`: picture 1's size — undefined = still reading, null = no picture. `start` (AR1, the Studios
 *  only): an unset shape starts on the kind's first shape when the model has it (startShapeOf). SZ1b: only the sizes
 *  offered are ever sent (lib/models/sizeClass — one per class in a shape): a hand-set hidden size (an old try, a
 *  template) goes as the kept one of its class, an unset size whose default is hidden goes as the kept one, and "Like
 *  picture 1" / the start shape pick among the offered sizes. `kind` = the model's (default: `start`). Pure. */
export function sentSettings(
  fields: readonly Field[],
  set: Readonly<Record<string, StudioValue>>,
  first: { w: number; h: number } | null | undefined,
  start?: ShapeKind,
  kind: ShapeKind | undefined = start,
): { settings: Record<string, StudioValue>; waiting: boolean } {
  const out: Record<string, StudioValue> = { ...set };
  let waiting = false;
  for (const f0 of fields) {
    const f = offeredSizeField(f0, kind);
    const own = set[f.name] === undefined ? undefined : offeredSizeValue(f0, set[f.name], kind);
    if (own !== undefined) out[f.name] = own;
    if (!isShapeField(f)) {
      if (own === undefined && f !== f0 && f.default !== f0.default && (typeof f.default === "string" || typeof f.default === "number")) out[f.name] = f.default;
      continue;
    }
    const begin = own === undefined ? startShapeOf(f, start) : undefined;
    if (begin !== undefined) {
      out[f.name] = begin;
      continue;
    }
    const v = own ?? (followsPicture(f) ? LIKE_PICTURE : undefined);
    if (v !== LIKE_PICTURE) continue;
    delete out[f.name];
    if (first === undefined) waiting = true;
    const o = first ? nearestShape(f.options ?? [], first.w, first.h) : null;
    if (o) out[f.name] = o.value;
  }
  return { settings: out, waiting };
}

// ── the Studio's own starting values (2026-11-26, Bartolic: "by default the duration should be set as auto/smart") ──
/** a duration's Smart option: the model picks the length (billed for what it makes; the estimate is the most it can be) */
export const SMART_DURATION = -1;
/** the Studio's starting values over the model's own defaults: a duration that offers Smart starts on it. Pure. */
export function studioDefaults(fields: readonly { name: string; hidden?: boolean; options?: Opt[] }[]): Record<string, StudioValue> {
  const d = fields.find((f) => f.name === "duration" && !f.hidden && (f.options ?? []).some((o) => o.value === SMART_DURATION));
  return d ? { duration: SMART_DURATION } : {};
}

// ── DU1 (2026-11-30, Adam): "Auto" duration = the reference video's length ─────────────────────────────────────────
// With a reference video (@Video1) and a duration setting, the Duration menu offers "Auto": the allowed length nearest the
// video's real one (clamped to the model's range; a tie takes the longer). It is the starting value while the user has not
// picked a length for the try; a length picked by hand stays. What is sent is always the resolved number. Smart (−1, the
// model picks the length) is another option and is never an Auto candidate.
/** "Auto" — a duration's value meaning "the reference video's length" (never sent) */
export const LIKE_VIDEO = "like-video";
type DurationField = { name: string; hidden?: boolean; options?: Opt[] };
/** the lengths a duration offers as options, in order: its numeric options above 0 (Smart left out); [] = none (no
 *  duration, or one typed as a number — no menu to put "Auto" in). Pure. */
export function durationLengths(f: DurationField): number[] {
  const opts = (f.options ?? []).map((o) => Number(o.value)).filter((n) => Number.isFinite(n) && n > 0);
  return [...new Set(opts)].sort((a, b) => a - b);
}
/** the allowed length nearest `seconds` (a tie → the longer); null when the field has none. Pure. */
export function nearestLength(lengths: readonly number[], seconds: number): number | null {
  let best: number | null = null;
  for (const n of lengths) if (best === null || Math.abs(n - seconds) < Math.abs(best - seconds) || (Math.abs(n - seconds) === Math.abs(best - seconds) && n > best)) best = n;
  return best;
}
export type AutoDuration = {
  /** the menu offers "Auto" (a duration with length options + a reference video whose length is known or being read) */
  offered: boolean;
  /** "Auto" is the value in force (picked, or the starting value) */
  on: boolean;
  /** the length Auto sends; null while the video's length is still being read (or Auto is not offered) */
  seconds: number | null;
  /** Auto is on and the length is still being read: Generate waits */
  waiting: boolean;
  /** the settings the menu shows: a stale Auto dropped (→ the model's default), Auto put in as the starting value */
  shown: Record<string, StudioValue>;
  /** the settings as sent: Auto → its resolved number (left out while waiting) */
  sent: Record<string, StudioValue>;
};
/** the Duration's "Auto". `video`: false = no reference video, undefined = its length is still being read, null = it could
 *  not be read, a number = its seconds. Pure. */
export function autoDurationOf(fields: readonly DurationField[], set: Readonly<Record<string, StudioValue>>, video: number | null | undefined | false): AutoDuration {
  const f = fields.find((x) => x.name === "duration" && !x.hidden);
  const lengths = f ? durationLengths(f) : [];
  const offered = !!f && lengths.length > 0 && video !== false && video !== null;
  const own = set.duration;
  const on = offered && (own === undefined || own === LIKE_VIDEO);
  const seconds = offered && typeof video === "number" ? nearestLength(lengths, video) : null;
  const shown: Record<string, StudioValue> = { ...set };
  const sent: Record<string, StudioValue> = { ...set };
  if (own === LIKE_VIDEO && !offered) {
    delete shown.duration;
    delete sent.duration;
  }
  if (on) {
    shown.duration = LIKE_VIDEO;
    if (seconds === null) delete sent.duration;
    else sent.duration = seconds;
  }
  return { offered, on, seconds, waiting: on && seconds === null, shown, sent };
}
/** the "Auto" option's label: "Auto · 9 s", "Auto" alone while the length is read. Pure. */
export function autoDurationLabel(a: Pick<AutoDuration, "seconds">): string {
  return a.seconds === null ? "Auto" : `Auto · ${a.seconds} s`;
}
/** the Studio's Duration options: "Auto" first when offered (and the only one on while it is), and Smart (−1) named
 *  "Smart" — the schema labels it "-1" — so the two never read alike. Pure. */
export function withAutoDuration<O extends { value: string | number | boolean; label: string; on: boolean; title?: string }, R extends { field: { name: string }; options: O[] }>(rows: readonly R[], a: AutoDuration): R[] {
  return rows.map((r) => {
    if (r.field.name !== "duration") return r;
    const own = r.options.map((o) => (o.value === SMART_DURATION ? { ...o, label: "Smart", title: "The model picks the length" } : o)).map((o) => (a.on ? { ...o, on: false } : o));
    return { ...r, options: a.offered ? [{ value: LIKE_VIDEO, label: autoDurationLabel(a), title: "The reference video's length", on: a.on } as O, ...own] : own };
  });
}

// ── prompt templates (ST2, 2026-11-26 — Bartolic: "a way to add prompt templates … they can even be edited a little
// bit as long as that prompt template is selected and we can add and delete any amount of prompt templates, and then
// it should be able to see what kind of prompt templates were outputed") ────────────────────────────────────────────

/** a saved template: a name and its prompt, word for word what fills the box; `characters` = the characters it is
 *  tagged with (ST2c — none = a general one) */
export type StudioTemplate = {
  id: string;
  name: string;
  prompt: string;
  characters: string[];
  /** TE1: the engine families it was written for (videoPicker.ts `familyOf(...).key`: "wan", "seedance"…; TE2: in an
   *  image template, imagePicker.ts `imageFamilyOf(...).key`: "seedream", "nano-banana"…) — none = any engine. */
  engines: string[];
  /** TE2: the Studio it was saved in — "image" (Image Studio, Edit) or "video"; null = saved before TE2 (templateKind.ts
   *  `templateKindOf` decides). The engine tags are that kind's families. */
  kind: TemplateKind | null;
  updatedAt: string;
};
/** a template's media (TE2); CS1: "meta" = a meta prompt (the text Neon reads a picture with, Image Studio's combos) */
export type TemplateKind = "image" | "video" | "meta";
/** a template's kind read back (TE2, CS1): "image" | "video" | "meta", anything else → null. Pure. */
export const readTemplateKind = (v: unknown): TemplateKind | null => (v === "image" || v === "video" || v === "meta" ? v : null);
export const TEMPLATE_LIMITS = { nameMax: 80, promptMax: 20_000, count: 200, characters: 30, engines: 10 } as const;

const ENGINE_KEY_RE = /^[a-z0-9](?:[a-z0-9:._ -]{0,46}[a-z0-9])?$/;
/** a template's engine tags read back (TE1): family keys, lowercased, once each, at most TEMPLATE_LIMITS.engines;
 *  anything else → []. Pure. */
export function readTemplateEngines(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const k = typeof x === "string" ? x.trim().toLowerCase() : "";
    if (!ENGINE_KEY_RE.test(k) || out.includes(k)) continue;
    out.push(k);
    if (out.length >= TEMPLATE_LIMITS.engines) break;
  }
  return out;
}

/** Video Studio's menu (TE1 — Adam: a Wan template up front with Wan, not among Seedance's, still findable): `here` =
 *  the templates for this engine family or for any engine (untagged), the character's first (`templatesFor`'s order);
 *  `other` = those tagged only with other engines. No engine → all in `here`. Pure. */
export function templatesByEngine<T extends { characters: readonly string[]; engines: readonly string[] }>(list: readonly T[], engine: string | null, characterId: string | null): { here: T[]; other: T[] } {
  const e = engine?.trim().toLowerCase() || null;
  const fits = (t: T) => !e || !t.engines.length || t.engines.includes(e);
  const { hers, rest } = templatesFor(list.filter(fits), characterId);
  return { here: [...hers, ...rest], other: list.filter((t) => !fits(t)) };
}

/** a template's character tags read back: ids, lowercased, once each, at most TEMPLATE_LIMITS.characters; anything
 *  else → []. Pure. */
export function readTemplateCharacters(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const id = typeof x === "string" ? x.trim().toLowerCase() : "";
    if (!UUID_RE.test(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= TEMPLATE_LIMITS.characters) break;
  }
  return out;
}

/** the tries a template made (ST2c — Bartolic, of his newest reel: "latest reel was generated with elena…"): a try
 *  stamped with a template belongs to it; a try with none whose prompt is a saved template's prompt word for word
 *  (made before templates existed, or typed by hand) belongs to each such template, marked `same`. Pure. */
export function templateTries<R extends { template: StudioTemplateRef | null; prompt: string }>(
  runs: readonly R[],
  templates: readonly { id: string; name: string; prompt: string }[],
): (R & { template: StudioTemplateRef; same: boolean })[] {
  const out: (R & { template: StudioTemplateRef; same: boolean })[] = [];
  for (const r of runs) {
    if (r.template) out.push({ ...r, template: r.template, same: false });
    else if (r.prompt.trim()) for (const t of templates) if (t.prompt === r.prompt) out.push({ ...r, template: { id: t.id, name: t.name }, same: true });
  }
  return out;
}

/** the menu's order with a character picked (ST2c — Bartolic: "when a character is selected it should show the ones its
 *  tagged in first"): hers first, then the rest, each in the list's own order; no character → all in `rest`. Pure. */
export function templatesFor<T extends { characters: readonly string[] }>(list: readonly T[], characterId: string | null): { hers: T[]; rest: T[] } {
  if (!characterId) return { hers: [], rest: [...list] };
  const id = characterId.toLowerCase();
  return { hers: list.filter((t) => t.characters.includes(id)), rest: list.filter((t) => !t.characters.includes(id)) };
}

/** null when { name, prompt } can be saved, else the words. Pure. */
export function templateRefusal(name: unknown, prompt: unknown): string | null {
  const n = typeof name === "string" ? name.trim() : "";
  if (!n) return "Give the template a name.";
  if (n.length > TEMPLATE_LIMITS.nameMax) return `A template's name is at most ${TEMPLATE_LIMITS.nameMax} characters.`;
  if (typeof prompt !== "string" || !prompt.trim()) return "The template's prompt is empty.";
  if (prompt.length > TEMPLATE_LIMITS.promptMax) return `A template's prompt is at most ${TEMPLATE_LIMITS.promptMax.toLocaleString("en")} characters.`;
  return null;
}

/** the tries made from each template (by id), and those made with none — for "Your tries" filter. Pure. */
export function triesByTemplate<T extends { template: StudioTemplateRef | null }>(tries: readonly T[]): { none: number; by: { id: string; name: string; n: number }[] } {
  const by = new Map<string, { id: string; name: string; n: number }>();
  let none = 0;
  for (const t of tries) {
    if (!t.template) {
      none++;
      continue;
    }
    const g = by.get(t.template.id);
    if (g) g.n++;
    else by.set(t.template.id, { id: t.template.id, name: t.template.name, n: 1 });
  }
  return { none, by: [...by.values()] };
}

// ── ST1 (2026-11-30, Adam: "only what Higgsfield shows, everything else set automatically for the best quality") ────
// The Studios show only the shape and the resolution (Image) / resolution, length, shape and sound (Video); every other
// setting of the model is chosen here, at send time, by one rule table (docs/changes/2026-11-30-st1-studio-simple-settings.md).
// A value saved for a hidden setting (an old try's "Use again", a template, the remembered page) is ignored: the table wins.

type AutoField = { name: string; kind?: string; description?: string; default?: unknown; options?: Opt[]; min?: number; hidden?: boolean };

/** the settings each Studio shows (by the input's name): Image = the shape + the resolution class; Video = resolution,
 *  length, shape and the sound on/off */
export const STUDIO_SHOWN: Readonly<Record<StudioKind, readonly string[]>> = {
  image: ["size", "aspect_ratio", "ratio", "resolution"],
  video: ["resolution", "duration", "aspect_ratio", "ratio", "size", "generate_audio", "audio", "sound"],
};
/** whether a setting is shown in the Studio of that kind. Pure. */
export const studioShown = (f: { name: string }, kind: StudioKind): boolean => STUDIO_SHOWN[kind].includes(f.name);

/** quality ladders, lowest → highest ("auto" / "default" are not on it) */
const LADDER = ["minimal", "low", "standard", "medium", "high", "xhigh", "max"];
const LADDER_NAMES = /^(quality|thinking|thinking_mode|enable_thinking|thinking_level|bitrate|bitrate_mode|input_fidelity|media_resolution)$/;
/** a ladder is climbed only when the model's own schema says the higher step makes a better result; a "thinking" that
 *  parses files (Wan 3.0's enable_thinking: "Not recommended when no file/link is provided") or optimizes the prompt
 *  (Seedream 5.0 Pro's) keeps its default */
const BETTER_RE = /higher[- ]quality|improves? quality|preserves more detail|crisper|quality tier|quality of the generated/i;
const NOT_RE = /not recommended/i;
const COUNT_NAMES = /^(n|num_images|number_of_images|batch_size|max_images)$/;

/** a hidden setting's value by the rule table; undefined = the model's default as the Studio sends it today (not set
 *  here); "" = not sent at all. Pure. */
export function autoValueOf(f: AutoField, kind: StudioKind): StudioValue | undefined {
  const opts = f.options ?? [];
  const has = (v: string | number) => opts.find((o) => String(o.value).toLowerCase() === String(v).toLowerCase())?.value;
  // 1. quality ladders → the top step
  if (LADDER_NAMES.test(f.name) && BETTER_RE.test(f.description ?? "") && !NOT_RE.test(f.description ?? "")) {
    if (f.kind === "boolean") return true;
    const on = has("enabled");
    if (on !== undefined) return on;
    let best: Opt | null = null;
    for (const o of opts) {
      const i = LADDER.indexOf(String(o.value).toLowerCase());
      if (i >= 0 && (!best || i > LADDER.indexOf(String(best.value).toLowerCase()))) best = o;
    }
    return best ? best.value : undefined;
  }
  // 2. pictures per request → 1 (Tries already makes more runs)
  if (COUNT_NAMES.test(f.name)) return opts.length ? (has(1) ?? undefined) : 1;
  // 3. the seed → random: the model's own "random" value (-1), else not sent
  if (f.name === "seed") return f.default === -1 || (typeof f.min === "number" && f.min <= -1) ? -1 : "";
  // 4. no watermark
  if (f.name === "watermark") return f.kind === "boolean" ? false : undefined;
  // 5. pictures as PNG (lossless) when offered
  if (f.name === "output_format") return kind === "image" ? has("png") : undefined;
  // 6. the rest: the model default as sent today
  return undefined;
}

/** the settings a Studio try sends: the shown ones as set (`sent` — sentSettings' answer over the shown settings), every
 *  hidden one by the rule table (a stale saved value dropped). Pure. */
export function studioAuto(fields: readonly AutoField[], sent: Readonly<Record<string, StudioValue>>, kind: StudioKind): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(sent)) {
    const f = fields.find((x) => x.name === k);
    if (!f || studioShown(f, kind)) out[k] = v;
  }
  for (const f of fields) {
    if (f.hidden || studioShown(f, kind)) continue;
    const v = autoValueOf(f, kind);
    if (v !== undefined) out[f.name] = v;
  }
  return out;
}

/** a page's saved settings with the hidden ones left out (what the Studio restores: "Use again", a template, the page).
 *  Pure. */
export function studioShownSettings(fields: readonly { name: string }[], set: Readonly<Record<string, StudioValue>>, kind: StudioKind): Record<string, StudioValue> {
  return Object.fromEntries(Object.entries(set).filter(([k]) => { const f = fields.find((x) => x.name === k); return !f || studioShown(f, kind); }));
}
