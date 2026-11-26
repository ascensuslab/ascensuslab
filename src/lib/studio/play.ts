// The Studio page (2026-11-26, Bartolic: "redesign studio to basically be playground but with easily selectable stuff
// from trending and our models"): one model, the pictures in order, one prompt sent exactly as typed, the model's
// settings, Generate. A Generate is the Playground's one-step run (/api/workflows/run-definition) carrying the page as
// it was set (params.studio, this file's stamp) and the note "Studio · <model>", so its results open here again
// ("Open in Studio", studio/fromRow.ts). Pure: no fetch, no React.

/** a picture (or a reference video) as the model gets it, with where it came from */
export type StudioPic = { url: string; kind: "image" | "video"; label: string; from: string };
export type StudioValue = string | number | boolean;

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
};

/** the run's stamp (params.studio): the page as it was for this try */
export type StudioStamp = {
  v: 1;
  model: string;
  prompt: string;
  pictures: StudioPic[];
  settings: Record<string, StudioValue>;
  characterId: string | null;
};

export const DEFAULT_MODEL = "bytedance/seedream-v5.5/edit";
export const TRIES = [1, 2, 4] as const;
/** a reference video longer than this goes in as its first seconds (Wan / Seedance take ≤ 15 s) */
export const REF_VIDEO_MAX_S = 15;
export const NOTE_HEAD = "Studio · ";

export const newDraft = (): StudioDraft => ({ v: 1, model: DEFAULT_MODEL, prompt: "", pictures: [], settings: {}, characterId: null, tries: 1 });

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
    out.push({ url, kind: p.kind === "video" || p.kind === "image" ? p.kind : kindOfUrl(url), label: str(p.label), from: str(p.from) });
  }
  return out;
}
function readSettings(v: unknown): Record<string, StudioValue> {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, x]) => isValue(x))) as Record<string, StudioValue>;
}

/** the stored draft read back; anything else → a fresh one. Pure. */
export function readDraft(v: unknown): StudioDraft {
  if (!isObj(v) || v.v !== 1) return newDraft();
  const settings: StudioDraft["settings"] = {};
  if (isObj(v.settings)) for (const [k, s] of Object.entries(v.settings)) settings[k] = readSettings(s);
  const tries = TRIES.includes(v.tries as (typeof TRIES)[number]) ? (v.tries as number) : 1;
  return {
    v: 1,
    model: str(v.model) || DEFAULT_MODEL,
    prompt: str(v.prompt),
    pictures: readPics(v.pictures),
    settings,
    characterId: str(v.characterId) || null,
    tries,
  };
}

/** a picture added at the end (or `first`); one already in is not added twice; null = the model is full. Pure. */
export function withPicture(pics: readonly StudioPic[], pic: StudioPic, max: number | null, first = false): StudioPic[] | null {
  if (pics.some((p) => p.url === pic.url)) return [...pics];
  if (max !== null && pics.length >= max) return null;
  return first ? [pic, ...pics] : [...pics, pic];
}

/** the press's stamp. Pure. */
export const stampOf = (d: StudioDraft): StudioStamp => ({
  v: 1,
  model: d.model,
  prompt: d.prompt,
  pictures: d.pictures,
  settings: d.settings[d.model] ?? {},
  characterId: d.characterId,
});

/** a run's params.studio read back; anything else → null. Pure. */
export function readStudioStamp(v: unknown): StudioStamp | null {
  if (!isObj(v) || v.v !== 1 || !str(v.model) || typeof v.prompt !== "string") return null;
  return { v: 1, model: str(v.model), prompt: v.prompt, pictures: readPics(v.pictures), settings: readSettings(v.settings), characterId: str(v.characterId) || null };
}

/** "Studio · <model name>" — every Studio try's note (History's line; the Lightbox's and History's Open in Studio) */
export const studioNoteOf = (modelName: string): string => `${NOTE_HEAD}${modelName}`.slice(0, 200);
export const isStudioNote = (note: unknown): boolean => str(note).startsWith(NOTE_HEAD);

/** a try opened again: its stamp, else what the model got (the prompt, the files in the first list, the settings it
 *  took) — for a run sent before stamps. Pure. */
export function openedDraft(view: { studio?: unknown; inputs?: unknown; model?: string | null; characterId?: string | null }, base: StudioDraft): StudioDraft | null {
  const s = readStudioStamp(view.studio);
  if (s) return { ...base, model: s.model, prompt: s.prompt, pictures: s.pictures, settings: { ...base.settings, [s.model]: s.settings }, characterId: s.characterId ?? base.characterId };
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
