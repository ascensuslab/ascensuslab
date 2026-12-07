// The Trash page's words and rules (docs/TRASH.md) — pure, client-safe. Everything deleted in the app lands here and stays
// until an OWNER deletes it for good (supabase/2026-11-25-trash.sql; the 30-day job is off since 2026-11-27); the Feed's own
// Trash (generations.trashed_at, docs/SAVED.md "Trash") shows here too and is kept until restored.

/** what a trash row holds — trash_items.kind (the server's trashDelete names it) */
export type TrashKind = "library_picture" | "library_links" | "character" | "character_picture" | "saved_folder" | "saved_items" | "template";
/** the page's rows: a trash_items row, or one of the Feed's outputs in Trash (`feed`) */
export type TrashEntryKind = TrashKind | "feed_output";

/** one row of the page (GET /api/trash) */
export type TrashEntry = {
  /** a trash_items id, or `g:<generation id>` for a Feed output */
  id: string;
  kind: TrashEntryKind;
  label: string;
  /** a picture to show (a storage URL; a video's poster); null = the kind's icon */
  thumb: string | null;
  /** how many things the row holds (a folder: 1; saves removed together: n) */
  count: number;
  deleted_at: string;
};

export const feedEntryId = (generationId: string): string => `g:${generationId}`;
/** a page id → the Feed output's generation id (null = a trash_items row) */
export const generationOfEntry = (id: string): string | null => (id.startsWith("g:") ? id.slice(2) : null);

/** "Deleted 27 Nov" — the day it was deleted (the viewer's calendar); "" when the time is not one */
export function deletedOn(iso: string): string {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? TRASH_PAGE_COPY.deletedOn(new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })) : "";
}

/** the page's sections, in order — each kind under one heading */
export const TRASH_SECTIONS: { kind: TrashEntryKind; title: string }[] = [
  { kind: "library_picture", title: "Library pictures" },
  { kind: "library_links", title: "Removed from a character's folder" },
  { kind: "feed_output", title: "Feed outputs" },
  { kind: "character", title: "Characters" },
  { kind: "character_picture", title: "Character references" },
  { kind: "saved_folder", title: "Saved folders" },
  { kind: "saved_items", title: "Removed from Saved" },
  { kind: "template", title: "Templates" },
];

export const TRASH_PAGE_COPY = {
  title: "Trash",
  sub: "Deleted things stay here until an owner deletes them for good. Anyone on the team can restore them.",
  empty: "Nothing deleted.",
  loading: "Reading the Trash…",
  failed: "The Trash could not be read.",
  setup: "Only Feed outputs show here until the Trash update is applied to the database.",
  restore: (n: number) => (n > 1 ? `Restore ${n}` : "Restore"),
  restoreOne: "Restore",
  selected: (n: number) => `${n} selected`,
  clear: "Clear",
  selectAll: (n: number) => `Select all ${n}`,
  restored: (n: number) => (n === 1 ? "Restored" : `${n} restored`),
  restoreFailed: "Restore failed",
  // TR1b (2026-12-05): what could not come back stays in the Trash (`left` rows) and a later restore brings it
  kept: (n: number) =>
    n === 1
      ? "1 could not come back yet — it stays in the Trash. Restore what it belongs to, then try again."
      : `${n} could not come back yet — they stay in the Trash. Restore what they belong to, then try again.`,
  // an older database (no `left` in its answer): the rows it could not put back are not kept
  skipped: (n: number) => (n === 1 ? "1 could not come back." : `${n} could not come back.`),
  deletedOn: (date: string) => `Deleted ${date}`,
  // the owner's final delete (POST /api/trash/purge — the Feed's outputs are not Trash rows: they stay until restored)
  deleteForever: (n: number) => (n > 1 ? `Delete ${n} forever` : "Delete forever"),
  confirmTitle: (n: number) => (n === 1 ? "Delete this forever?" : `Delete these ${n} forever?`),
  confirmBody: "They cannot be restored afterwards. Their files stay in storage.",
  confirmYes: "Delete forever",
  cancel: "Cancel",
  purged: (n: number) => (n === 1 ? "Deleted forever" : `${n} deleted forever`),
  purgeFailed: "Could not delete",
  feedStays: "Feed outputs are kept until restored.",
  ownerOnly: "Only an owner can delete things forever.",
  // the Undo toast after a delete anywhere in the app (components/trash/undo.ts)
  moved: (n: number) => (n === 1 ? "Moved to Trash" : `${n} moved to Trash`),
  undo: "Undo",
  undone: "Restored",
  saves: (n: number) => (n === 1 ? "1 save" : `${n} saves`),
  pictures: (n: number) => (n === 1 ? "1 picture" : `${n} pictures`),
  untitled: "Untitled",
  // NV2 (2026-12-01 — Bartolic: "stuff in trash we don't even want to see … show the picture ID … if you want to display,
  // it's gonna be displayed"): the page lists references; the pictures only on this toggle
  showMedia: "Show media",
  showMediaTip: "Show the deleted pictures (remembered on this device)",
} as const;

/** a trash_restore answer's `left` (rows still kept in that Trash row) → a count; absent / not a number (a database
 *  before 2026-12-05) → 0 */
export function rowsLeft(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** the restore toast's detail line: rows kept in the Trash first (TR1b), else the skipped count, else nothing */
export function restoreDetail(a: { skipped?: number; left?: number }): string | undefined {
  const left = rowsLeft(a.left);
  if (left > 0) return TRASH_PAGE_COPY.kept(left);
  const skipped = rowsLeft(a.skipped);
  return skipped > 0 ? TRASH_PAGE_COPY.skipped(skipped) : undefined;
}

/** the short reference a row is listed by — the first 8 characters of its id (a Feed output: its generation's); the
 *  full id is the row's tooltip */
export function entryRef(e: Pick<TrashEntry, "id">): string {
  return (generationOfEntry(e.id) ?? e.id).slice(0, 8);
}
/** the full id behind the reference */
export const entryFullId = (e: Pick<TrashEntry, "id">): string => generationOfEntry(e.id) ?? e.id;

/** RD5a: an unlink's Trash label — one picture: « <its name> · removed from <model> » (the name without its extension;
 *  none → « 1 picture »); several: « 3 pictures removed from <model> » */
export function linksTrashLabel(n: number, pictureName: string | null | undefined, model: string | null | undefined): string {
  const who = model?.trim() || "a character";
  if (n !== 1) return `${n} pictures removed from ${who}`;
  const pic = (pictureName ?? "").trim().replace(/\.(jpe?g|png|webp|avif|heic|gif)$/i, "");
  return pic ? `${pic} · removed from ${who}` : `1 picture removed from ${who}`;
}

/** a row's words under its picture */
export function entryCaption(e: TrashEntry): string {
  if (e.kind === "saved_items") return e.label || TRASH_PAGE_COPY.saves(e.count);
  if (e.kind === "library_links") return e.label || TRASH_PAGE_COPY.pictures(e.count);
  return e.label || TRASH_PAGE_COPY.untitled;
}

/** the rows grouped by section, newest deleted first inside each; empty sections left out */
export function trashSections(entries: readonly TrashEntry[]): { kind: TrashEntryKind; title: string; entries: TrashEntry[] }[] {
  return TRASH_SECTIONS.map((s) => ({
    ...s,
    entries: entries.filter((e) => e.kind === s.kind).sort((a, b) => Date.parse(b.deleted_at) - Date.parse(a.deleted_at)),
  })).filter((s) => s.entries.length > 0);
}

/** POST /api/trash/restore's body → the ids (≤ 200, distinct), or the words of a refusal */
export const TRASH_RESTORE_MAX = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function readRestoreIds(b: unknown, verb = "restore"): { ok: string[] } | { error: string } {
  const ids = b && typeof b === "object" && !Array.isArray(b) ? (b as { ids?: unknown }).ids : undefined;
  if (!Array.isArray(ids) || ids.length === 0) return { error: `Name what to ${verb}.` };
  if (ids.length > TRASH_RESTORE_MAX) return { error: `At most ${TRASH_RESTORE_MAX} at a time.` };
  const raw = ids.map((x) => (typeof x === "string" ? x.trim().toLowerCase() : ""));
  if (!raw.every((x) => UUID.test(generationOfEntry(x) ?? x))) return { error: "One of those is not a Trash id." };
  return { ok: [...new Set(raw)] };
}
