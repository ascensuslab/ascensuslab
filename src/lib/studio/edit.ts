// The Edit tool (ED1, 2026-12-21 — Bartolic: "the editor … should be its own thing inside Studio, in tools … it's very
// useful"): the Lightbox's retouch (body, mesh, skin — a picture, or a video) as a Studio tool. ONE editor: the tool
// runs the same engines the Lightbox does (components/lightbox/retouch/useRetouchHost.tsx → usePhotoRetouch /
// useVideoRetouch) on the picture or video in the bar. Save as new = the Lightbox's own save (lib/editedMedia.ts
// saveEditedMedia: the file uploaded, a NEW output of the account in All generations, filed in the original's Saved
// folder when it sits in one). Free, no run — so, like Keyframe's frames and Draw's pictures, its tries (the saved edits)
// are kept in the browser per Studio and account, numbered with the rest. What is being edited (the file in the bar) is
// kept too (CSW7); the edit itself (its sliders) is not — a reload starts the file again. Pure.

import type { StudioPic } from "@/lib/studio/play";
import { isSessionId } from "@/lib/studio/session";
import { originOf, toolKeyOf } from "@/lib/studio/tools";

// ── the engine in the Engine menu (ED2) ──
/** ED2 (Bartolic, 2026-12-21 12:31Z: "i want custom engine editor instead"): Edit is listed under Custom with the engines,
 *  not under Tools. Its id stays the tool's "tool:edit" (the browser-kept tool machinery is what runs it) */
export const isEditEngine = (id: string | null | undefined): boolean => toolKeyOf(id) === "edit";
export const EDIT_WORDS = {
  tag: "Retouch a picture or a video",
  pane: "The Lightbox's editor, here. Drop a picture or a video in the bar and shape it on the Output side; Save as new adds the edit as a new output and your original stays as it is.",
} as const;

// ── what is being edited ──
export type EditDraft = { v: 1; input: StudioPic | null };
export const NEW_EDIT: EditDraft = { v: 1, input: null };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** a kept draft read back: the picture or video in the bar; anything else is "nothing to edit" */
export function readEditDraft(v: unknown): EditDraft {
  if (!isObj(v)) return NEW_EDIT;
  const p = isObj(v.input) ? v.input : null;
  if (!p || !isUrl(p.url)) return NEW_EDIT;
  const kind = p.kind === "video" ? "video" : "image";
  return {
    v: 1,
    input: { url: p.url, kind, label: str(p.label, 120), from: str(p.from, 120), ...(kind === "video" && isUrl(p.poster) ? { poster: p.poster } : {}), ...originOf(p.origin) },
  };
}
/** a file into the bar: a picture or a video (its poster rides along) */
export const editOn = (p: StudioPic | null): EditDraft => ({
  v: 1,
  input: p ? { url: p.url, kind: p.kind, label: p.label, from: p.from, ...(p.kind === "video" && p.poster ? { poster: p.poster } : {}), ...originOf(p.origin) } : null,
});

// ── Edit's tries: kept in the browser (as Draw's pictures), numbered with the rest ──
export type EditTry = {
  /** "edit:<uuid>" */
  id: string;
  /** when it was saved (ms) */
  at: number;
  /** the edited file on our storage */
  url: string;
  kind: "image" | "video";
  /** its generations row (a new output of the account) */
  row: string;
  /** the Saved folder it was filed in (the original's), null = not filed (All generations) */
  folder: { id: string; path: string } | null;
  /** the file it was edited from */
  from: { url: string; kind: "image" | "video"; label: string; from: string };
  /** SS1: the Studio session it was saved in (none = from before sessions) */
  session?: string | null;
};
export const EDIT_TRIES_MAX = 40;
export const isEditTry = (id: string) => id.startsWith("edit:");

export function readEditTries(v: unknown): EditTry[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .flatMap((t): EditTry[] => {
      const f = isObj(t.from) ? t.from : null;
      const at = num(t.at);
      if (typeof t.id !== "string" || !isEditTry(t.id) || !isUrl(t.url) || typeof t.row !== "string" || !f || !isUrl(f.url) || at === null) return [];
      const fo = isObj(t.folder) && typeof t.folder.id === "string" && typeof t.folder.path === "string" ? { id: t.folder.id, path: t.folder.path } : null;
      return [
        {
          id: t.id,
          at,
          url: t.url,
          kind: t.kind === "video" ? "video" : "image",
          row: t.row,
          folder: fo,
          from: { url: f.url, kind: f.kind === "video" ? "video" : "image", label: str(f.label, 120), from: str(f.from, 120) },
          session: isSessionId(t.session) ? t.session : null,
        },
      ];
    })
    .slice(0, EDIT_TRIES_MAX);
}

/** an edited file as a picture (or video) for the bar */
export const editPic = (t: EditTry, no: number | null): StudioPic => ({ url: t.url, kind: t.kind, label: "Edited", from: no ? `Try ${no}` : "Edit" });
/** the file an edit was made from, as a picture for the bar (Edit again · Use again: the original, not the edit) */
export const editSourcePic = (t: EditTry): StudioPic => ({ url: t.from.url, kind: t.from.kind, label: t.from.label, from: t.from.from });
