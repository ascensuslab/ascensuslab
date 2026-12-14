// CA2 (2026-12-14) — "From Content Tracker": photos of the agency's Content Tracker added to her candid photos. The PURE
// rules (client-safe): the CRM's answers read, her names there, the words. The picking, in the Content Tracker's own
// window: photoPick.ts; the calls and the copy: photosServer.ts; the route: /api/characters/ct-photos.

import { isUuid, modelChoiceOf } from "@/lib/ctExport/model";

/** at most this many photos per add call (the CRM's own limit) */
export const CT_PHOTOS_ADD_MAX = 30;
const ID_MAX = 200;

/** POST /api/characters/ct-photos — one per id asked, in their order */
export type CtPhotoAdded = { id: string; ok: true } | { id: string; ok: false; error: string };
/** the CRM's `files` answer, one photo: `url` = its original for 15 minutes (server only) */
export type CtPhotoFile = { id: string; name: string; url: string };

/** every refusal in words, by the CRM's (or our) code */
export const CT_PHOTOS_WORDS = {
  no_hub_connection: "Your Trend Hub connection ended: connect again in Settings › Trend Hub.",
  forbidden: "Your CRM account has no access to Trend Hub.",
  no_ct_access: "Your account has no access to her photos in the Content Tracker.",
  no_download: "Your Content Tracker access does not allow downloads, so photos can't be added.",
  ct_unreachable: "The Content Tracker didn't answer: try again.",
  ct_error: "The Content Tracker failed: try again.",
} as const;
export type CtPhotosCode = keyof typeof CT_PHOTOS_WORDS;
/** one photo's refusal */
export const CT_PHOTO_GONE = "It is no longer in the Content Tracker.";
export const CT_PHOTO_BAD_LINK = "The Content Tracker gave a link this app does not open.";
export const CT_PHOTO_UNREAD = "The file could not be read from the Content Tracker: try again.";
export const ctPhotoTooBig = (max: number): string => `The photo is over ${Math.round(max / 1024 / 1024)} MB.`;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** a CRM answer that is not a success → our code: its own when we have words for it, else by the status */
export function ctPhotosCodeOf(status: number, data: unknown): CtPhotosCode {
  const code = text(obj(data).code);
  if (Object.prototype.hasOwnProperty.call(CT_PHOTOS_WORDS, code)) return code as CtPhotosCode;
  if (status === 428) return "no_hub_connection";
  if (status === 403) return "forbidden";
  return status === 0 || status >= 500 ? "ct_unreachable" : "ct_error";
}

/** the CRM's `files` answer → the files by id; null = not one */
export function ctPhotoFilesOf(data: unknown): Map<string, CtPhotoFile> | null {
  const files = obj(data).files;
  if (!Array.isArray(files)) return null;
  return new Map(
    files.flatMap((f): [string, CtPhotoFile][] => {
      const o = obj(f);
      const id = text(o.id);
      return id && text(o.url) ? [[id, { id, name: text(o.name) || "Photo", url: text(o.url) }]] : [];
    }),
  );
}

/** the Content Tracker model(s) she goes by, as the export reads them (modelChoiceOf): her picked one, else her agency
 *  names. [] = neither */
export function ctNamesOf(c: { settings?: unknown; agency_names?: readonly string[] | null }): string[] {
  const choice = modelChoiceOf(c);
  return !choice ? [] : "model" in choice ? [choice.model] : choice.names;
}

/** POST's body: { character_id, ids: 1–30 photo ids } (an id given twice counts once) */
export function readCtPhotosAdd(v: unknown): { ok: { characterId: string; ids: string[] } } | { error: string } {
  const o = obj(v);
  if (!isUuid(o.character_id)) return { error: "character_id is one of your characters' ids." };
  const ids = arr(o.ids);
  if (!ids.length || ids.length > CT_PHOTOS_ADD_MAX || !ids.every((x): x is string => typeof x === "string" && !!x.trim() && x.length <= ID_MAX)) {
    return { error: `ids is a list of 1–${CT_PHOTOS_ADD_MAX} Content Tracker photo ids.` };
  }
  return { ok: { characterId: o.character_id.toLowerCase(), ids: [...new Set(ids)] } };
}
