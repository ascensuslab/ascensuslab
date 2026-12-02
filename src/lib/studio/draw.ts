// The Draw tool (DT1, 2026-12-01 — Bartolic: "put the image in and draw on it with different shapes and anything, and
// then just save it as output"): a picture in the bar, marks drawn on it (lib/studio/marks.ts — Box, Circle, Arrow, Pen,
// Text, a picture on top), Save = the marked copy at the picture's full size uploaded to our storage
// (components/studio/play/draw/render.ts markedFile). Free and no run, so, like Keyframe's frames, its tries are kept in the
// browser per Studio and account, numbered with the rest. What is being drawn (the picture and its marks) is kept too
// (CSW7). Pure.

import { readMarks, type Mark } from "@/lib/studio/marks";
import type { StudioPic } from "@/lib/studio/play";
import { isSessionId } from "@/lib/studio/session";

// ── what is being drawn ──
export type DrawDraft = { v: 1; input: StudioPic | null; marks: Mark[] };
export const NEW_DRAW: DrawDraft = { v: 1, input: null, marks: [] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** a kept draft read back: the picture (a picture only) and its marks; anything else is "nothing drawn" */
export function readDrawDraft(v: unknown): DrawDraft {
  if (!isObj(v)) return NEW_DRAW;
  const p = isObj(v.input) ? v.input : null;
  const input: StudioPic | null = p && isUrl(p.url) ? { url: p.url, kind: "image", label: str(p.label, 120), from: str(p.from, 120) } : null;
  return { v: 1, input, marks: input ? readMarks(v.marks) : [] };
}
/** a new picture to draw on: its marks start empty (the same picture again keeps them) */
export const drawOn = (d: DrawDraft, p: StudioPic | null): DrawDraft => ({
  v: 1,
  input: p ? { url: p.url, kind: "image", label: p.label, from: p.from } : null,
  marks: p && d.input?.url === p.url ? d.marks : [],
});

// ── Draw's tries: kept in the browser (as Keyframe's frames), numbered with the rest ──
export type DrawTry = {
  /** "draw:<uuid>" */
  id: string;
  /** when it was saved (ms) */
  at: number;
  /** the drawn picture, full size, on our storage */
  url: string;
  /** the picture it was drawn on */
  from: { url: string; label: string; from: string };
  /** how many marks were on it */
  marks: number;
  /** SS1: the Studio session it was saved in (none = from before sessions) */
  session?: string | null;
};
export const DRAW_TRIES_MAX = 40;
export const isDrawTry = (id: string) => id.startsWith("draw:");

export function readDrawTries(v: unknown): DrawTry[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .flatMap((t): DrawTry[] => {
      const f = isObj(t.from) ? t.from : null;
      const at = num(t.at);
      if (typeof t.id !== "string" || !isDrawTry(t.id) || !isUrl(t.url) || !f || !isUrl(f.url) || at === null) return [];
      return [{ id: t.id, at, url: t.url, from: { url: f.url, label: str(f.label, 120), from: str(f.from, 120) }, marks: Math.round(num(t.marks) ?? 0), session: isSessionId(t.session) ? t.session : null }];
    })
    .slice(0, DRAW_TRIES_MAX);
}

/** a drawn picture as a picture for the bar */
export const drawPic = (t: DrawTry, no: number | null): StudioPic => ({ url: t.url, kind: "image", label: "Drawn", from: no ? `Try ${no}` : "Draw" });
/** "1 mark", "5 marks" */
export const marksWord = (n: number) => `${n} mark${n === 1 ? "" : "s"}`;
