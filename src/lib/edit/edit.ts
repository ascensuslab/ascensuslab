// The Edit page (/edit): one picture, marks drawn on it to show exactly what should change, one prompt sent exactly as
// typed, and an image-edit model. The picture the model gets is the original with the marks painted in (picture 1);
// more pictures can follow it as references. A Generate is the Playground's one-step run with the page stamped on it
// (params.studio with page "edit", the note "Edit · <model>"), so a result opens here again (/edit?open=<run>).
// Pure: no fetch, no React, no DOM.

import { readTemplateRef, type StudioPic, type StudioTemplateRef, type StudioValue } from "@/lib/studio/play";

// ── the models ───────────────────────────────────────────────────────────────────────────────────────────────────
/** the edit models on offer, in the order shown. A new model is one more entry; the page shows a switch once there are
 *  two or more. */
export const EDIT_MODELS = [{ id: "bytedance/seedream-v5.5/edit", label: "Seedream 5.5", sub: "ByteDance · picture edit" }] as const;
export type EditModelId = (typeof EDIT_MODELS)[number]["id"];
export const DEFAULT_EDIT_MODEL: EditModelId = EDIT_MODELS[0].id;
export const editModelOf = (id: string) => EDIT_MODELS.find((m) => m.id === id) ?? null;

export const EDIT_NOTE_HEAD = "Edit · ";
export const editNoteOf = (modelName: string, templateName?: string | null): string => `${EDIT_NOTE_HEAD}${modelName}${templateName ? ` · ${templateName}` : ""}`.slice(0, 200);
export const isEditNote = (note: unknown): boolean => typeof note === "string" && note.startsWith(EDIT_NOTE_HEAD);

/** the line that tells the model the marks are instructions, not part of the picture. It is ordinary prompt text: it
 *  starts in a new prompt box and "Add the marks line" puts it back; nothing is added behind the user's back. */
export const MARKS_LINE = "The marks drawn on image 1 only show where to make the change. Remove every mark completely: no marks, lines, boxes, arrows or written words from them may appear in the result.";

// ── the marks ────────────────────────────────────────────────────────────────────────────────────────────────────
export type Tool = "move" | "brush" | "rect" | "ellipse" | "arrow" | "text";
export const TOOLS: { key: Tool; label: string }[] = [
  { key: "move", label: "Move" },
  { key: "rect", label: "Box" },
  { key: "ellipse", label: "Circle" },
  { key: "arrow", label: "Arrow" },
  { key: "brush", label: "Brush" },
  { key: "text", label: "Text" },
];
export const COLORS = ["#ff2d2d", "#ffd400", "#22c55e", "#2f7bff", "#ffffff", "#111111"] as const;
export const COLOR_NAMES: Record<(typeof COLORS)[number], string> = { "#ff2d2d": "Red", "#ffd400": "Yellow", "#22c55e": "Green", "#2f7bff": "Blue", "#ffffff": "White", "#111111": "Black" };
export const SIZES = ["s", "m", "l"] as const;
export type MarkSize = (typeof SIZES)[number];
export const SIZE_NAMES: Record<MarkSize, string> = { s: "Thin", m: "Medium", l: "Thick" };

/** a mark, in the picture's own pixels (0…w, 0…h) */
export type Mark =
  | { t: "brush"; c: string; s: MarkSize; p: number[] } // x0, y0, x1, y1, …
  | { t: "rect"; c: string; s: MarkSize; x1: number; y1: number; x2: number; y2: number }
  | { t: "ellipse"; c: string; s: MarkSize; x1: number; y1: number; x2: number; y2: number }
  | { t: "arrow"; c: string; s: MarkSize; x1: number; y1: number; x2: number; y2: number }
  | { t: "text"; c: string; s: MarkSize; x: number; y: number; text: string }
  /** a picture put on top: its top-left corner and size, in the picture's pixels (its own shape kept) */
  | { t: "image"; url: string; x: number; y: number; w: number; h: number };

/** a line's width for a picture of this size: a share of its long edge, so marks look the same on any picture */
export const strokeOf = (s: MarkSize, w: number, h: number): number => Math.max(2, Math.round(Math.max(w, h) * { s: 0.004, m: 0.008, l: 0.015 }[s]));
/** a text mark's font size, likewise */
export const fontOf = (s: MarkSize, w: number, h: number): number => Math.max(12, Math.round(Math.max(w, h) * { s: 0.028, m: 0.042, l: 0.064 }[s]));
export const MARK_FONT = "600 {px}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

/** a box mark's corners in order (any drag direction) */
export function boxOf(m: { x1: number; y1: number; x2: number; y2: number }): { x: number; y: number; w: number; h: number } {
  return { x: Math.min(m.x1, m.x2), y: Math.min(m.y1, m.y2), w: Math.abs(m.x2 - m.x1), h: Math.abs(m.y2 - m.y1) };
}

/** an arrow's two head lines: from the tip back at ±28°, a length that follows the line width */
export function arrowHead(m: { x1: number; y1: number; x2: number; y2: number }, width: number): [number, number, number, number, number, number] {
  const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1);
  const len = Math.min(Math.hypot(m.x2 - m.x1, m.y2 - m.y1) * 0.45, width * 5 + 10);
  const at = (d: number) => [m.x2 - len * Math.cos(a + d), m.y2 - len * Math.sin(a + d)] as const;
  const [lx, ly] = at(0.49);
  const [rx, ry] = at(-0.49);
  return [lx, ly, m.x2, m.y2, rx, ry];
}

/** a brush stroke's points as an SVG path (straight segments; points are close together) */
export function brushPath(p: readonly number[]): string {
  if (p.length < 2) return "";
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i + 1 < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
  if (p.length === 2) d += `L${p[0] + 0.1} ${p[1]}`;
  return d;
}

/** whether a mark is too small to keep (a click without a drag) */
export function isEmptyMark(m: Mark): boolean {
  if (m.t === "image") return !(m.w >= 4 && m.h >= 4);
  if (m.t === "text") return !m.text.trim();
  if (m.t === "brush") return m.p.length < 2;
  return Math.hypot(m.x2 - m.x1, m.y2 - m.y1) < 4;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const COLOR_RE = /^#[0-9a-f]{6}$/i;

/** marks read back (storage, a run's stamp); anything else is dropped. Pure. */
export function readMarks(v: unknown): Mark[] {
  if (!Array.isArray(v)) return [];
  const out: Mark[] = [];
  for (const m of v) {
    if (isObj(m) && m.t === "image" && /^https?:\/\//.test(str(m.url)) && [m.x, m.y, m.w, m.h].every(num) && (m.w as number) > 0 && (m.h as number) > 0) {
      out.push({ t: "image", url: str(m.url), x: m.x as number, y: m.y as number, w: m.w as number, h: m.h as number });
      continue;
    }
    if (!isObj(m) || !COLOR_RE.test(str(m.c))) continue;
    const s: MarkSize = SIZES.includes(m.s as MarkSize) ? (m.s as MarkSize) : "m";
    const c = str(m.c);
    if (m.t === "brush" && Array.isArray(m.p) && m.p.every(num) && m.p.length % 2 === 0) out.push({ t: "brush", c, s, p: m.p as number[] });
    else if ((m.t === "rect" || m.t === "ellipse" || m.t === "arrow") && [m.x1, m.y1, m.x2, m.y2].every(num))
      out.push({ t: m.t, c, s, x1: m.x1 as number, y1: m.y1 as number, x2: m.x2 as number, y2: m.y2 as number } as Mark);
    else if (m.t === "text" && num(m.x) && num(m.y) && str(m.text).trim()) out.push({ t: "text", c, s, x: m.x, y: m.y, text: str(m.text).slice(0, 200) });
  }
  return out;
}

/** a picture put on top of a w × h picture: a third of its width (its own shape kept), centred on `at` (a drop point)
 *  or in the middle */
export function placedImage(url: string, size: { w: number; h: number }, base: { w: number; h: number }, at?: readonly [number, number] | null): Mark {
  const w = Math.round(Math.min(base.w / 3, (base.h / 3) * (size.w / size.h)));
  const h = Math.round(w * (size.h / size.w));
  const [cx, cy] = at ?? [base.w / 2, base.h / 2];
  return { t: "image", url, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h };
}

/** the drag format a picture of the page carries (its StudioPic as JSON), so it can be dropped on the canvas */
export const PIC_DRAG_TYPE = "application/x-ascensus-pic";

/** the topmost picture under a point (its index), else -1 */
export function imageAt(marks: readonly Mark[], x: number, y: number): number {
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i];
    if (m.t === "image" && x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) return i;
  }
  return -1;
}

/** a key for "these marks on this picture" — a marked copy already uploaded for the same key is used again */
export const markedKeyOf = (url: string, marks: readonly Mark[]): string => `${url}\n${JSON.stringify(marks)}`;

// ── the page ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type EditDraft = {
  v: 1;
  model: string;
  /** the picture to edit, as it is (the marks are kept apart and painted in only for the model) */
  picture: StudioPic | null;
  marks: Mark[];
  /** the marked copy last uploaded, and the key it was made for */
  marked: { key: string; url: string } | null;
  /** more pictures after picture 1, in order (references) */
  refs: StudioPic[];
  prompt: string;
  settings: Record<string, Record<string, StudioValue>>;
  tries: number;
  template: StudioTemplateRef | null;
};

export const EDIT_TRIES = [1, 2, 4] as const;
export const newEditDraft = (): EditDraft => ({ v: 1, model: DEFAULT_EDIT_MODEL, picture: null, marks: [], marked: null, refs: [], prompt: `\n\n${MARKS_LINE}`, settings: {}, tries: 1, template: null });

function readPic(v: unknown): StudioPic | null {
  if (!isObj(v) || !/^https?:\/\//.test(str(v.url))) return null;
  return { url: str(v.url), kind: "image", label: str(v.label), from: str(v.from) };
}
const readPics = (v: unknown): StudioPic[] => (Array.isArray(v) ? v.map(readPic).filter((p): p is StudioPic => !!p).filter((p, i, a) => a.findIndex((x) => x.url === p.url) === i) : []);
const isValue = (v: unknown): v is StudioValue => typeof v === "string" || typeof v === "boolean" || num(v);
const readSettings = (v: unknown): Record<string, StudioValue> => (isObj(v) ? (Object.fromEntries(Object.entries(v).filter(([, x]) => isValue(x))) as Record<string, StudioValue>) : {});

/** the stored page read back; anything else → a fresh one. A model no longer offered falls back to the default. Pure. */
export function readEditDraft(v: unknown): EditDraft {
  if (!isObj(v) || v.v !== 1) return newEditDraft();
  const settings: EditDraft["settings"] = {};
  if (isObj(v.settings)) for (const [k, s] of Object.entries(v.settings)) settings[k] = readSettings(s);
  const marked = isObj(v.marked) && str(v.marked.key) && /^https?:\/\//.test(str(v.marked.url)) ? { key: str(v.marked.key), url: str(v.marked.url) } : null;
  return {
    v: 1,
    model: editModelOf(str(v.model))?.id ?? DEFAULT_EDIT_MODEL,
    picture: readPic(v.picture),
    marks: readMarks(v.marks),
    marked,
    refs: readPics(v.refs),
    prompt: typeof v.prompt === "string" ? v.prompt : "",
    settings,
    tries: EDIT_TRIES.includes(v.tries as (typeof EDIT_TRIES)[number]) ? (v.tries as number) : 1,
    template: readTemplateRef(v.template),
  };
}

/** the run's stamp (params.studio): the Studio's stamp shape (so the Studio's readers still read it) with the page and
 *  the edit's own facts: the original, the marked copy sent as picture 1, and the marks (left out when too long to keep) */
export type EditStamp = {
  v: 1;
  page: "edit";
  model: string;
  prompt: string;
  pictures: StudioPic[];
  settings: Record<string, StudioValue>;
  characterId: string | null;
  template: StudioTemplateRef | null;
  edited: boolean;
  edit: { original: StudioPic; marked: string | null; marks: Mark[] | null };
};
const MARKS_KEEP = 14_000;

/** the press's stamp; `sent` = the pictures as the model gets them (the marked copy first). Pure. */
export function editStampOf(d: EditDraft, o: { original: StudioPic; marked: string | null; sent: StudioPic[]; settings: Record<string, StudioValue>; characterId: string | null; templatePrompt: string | null }): EditStamp {
  const marks = d.marks.length && JSON.stringify(d.marks).length <= MARKS_KEEP ? d.marks : null;
  return {
    v: 1,
    page: "edit",
    model: d.model,
    prompt: d.prompt,
    pictures: o.sent,
    settings: o.settings,
    characterId: o.characterId,
    template: d.template,
    edited: !!d.template && o.templatePrompt !== null && o.templatePrompt !== d.prompt,
    edit: { original: o.original, marked: o.marked, marks },
  };
}

/** a try opened again (its params.studio): the original with its marks, the prompt, the references, the settings.
 *  null = not an Edit try. Pure. */
export function openedEditDraft(stamp: unknown, base: EditDraft): EditDraft | null {
  if (!isObj(stamp) || stamp.page !== "edit" || !isObj(stamp.edit)) return null;
  const original = readPic(stamp.edit.original);
  if (!original) return null;
  const model = editModelOf(str(stamp.model))?.id ?? DEFAULT_EDIT_MODEL;
  const sent = readPics(stamp.pictures);
  const marked = str(stamp.edit.marked);
  const refs = sent.filter((p) => p.url !== original.url && p.url !== marked);
  return {
    ...base,
    model,
    picture: original,
    marks: readMarks(stamp.edit.marks),
    marked: null,
    refs,
    prompt: typeof stamp.prompt === "string" ? stamp.prompt : base.prompt,
    settings: { ...base.settings, [model]: readSettings(stamp.settings) },
    template: readTemplateRef(stamp.template),
  };
}

/** the original an Edit try started from (its params.studio), for the before / after compare; null = none */
export function originalOfStamp(stamp: unknown): string | null {
  if (!isObj(stamp) || stamp.page !== "edit" || !isObj(stamp.edit) || !isObj(stamp.edit.original)) return null;
  const u = str(stamp.edit.original.url);
  return /^https?:\/\//.test(u) ? u : null;
}
