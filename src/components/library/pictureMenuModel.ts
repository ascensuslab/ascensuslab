// RD5a (2026-12-07, Adam: « In All outfits, right-clicking an outfit does nothing … I cannot remove outfits from some
// models' wardrobe … delete an outfit for one model, or delete it altogether … keep a trash ») — the PURE part of the
// Library's right-click menu (no React, no DOM): which pictures a right-click acts on (Finder's rule), which rows show for
// a status / a selection / a place, which models « Remove from… » offers, the plan of the removal (one link write per
// model), its tally, the toasts' words, and the « more than 10 → click again » rule of Delete.
// UI: PictureMenu.tsx (the menu, the Remove from picker, the operations), ui/ContextMenu.tsx (the menu itself).
// Checked by scripts/context-menu-golden.mts.

import { namesShort, sortModels, type NamedModel } from "./modelListModel";

export type PictureStatus = "clean" | "raw" | "done";

/** one picture as the menu reads it */
export type MenuPic = {
  id: string;
  /** its All outfits status; in a model's folder: what it is in HER folders (null = none of the three — Pictures) */
  status: PictureStatus | null;
  /** the models it is linked to (ids, as `characters`) */
  holders: readonly string[];
};

/** where the menu opened: Library › All outfits, or one of a model's folders (`rawTodo`: her Raw, not Raw › Done) */
export type MenuPlace = { kind: "all" } | { kind: "folder"; her: NamedModel; rawTodo: boolean };

/** a selection's delete past this many pictures asks for a second click */
export const DELETE_CONFIRM_OVER = 10;
/** at most this many link / delete calls at once */
export const OPS_CONCURRENCY = 6;

export const PICTURE_MENU_WORDS = {
  header: (n: number, name: string) => (n === 1 ? name : `${n.toLocaleString("en-US")} pictures`),
  menuLabel: "Picture actions",
  // RD5b: the first row (one picture) — the site Lightbox, large
  view: "View larger",
  viewTip: "Open this picture large (← → for the others in this view, Esc closes)",
  open: "Open details",
  openTip: "Open this picture's details on the right",
  useInStudio: "Use in Studio",
  useInStudioTip: "Open the Studio with this clean outfit, ready to generate",
  extract: "Extract in Studio",
  extractTip: "Open the Studio with this raw photo and the outfit extraction template — you press Generate",
  studioWho: "Pick the model",
  studioWhoTip: (name: string) => `Open the Studio for ${name}`,
  cleanOne: "Clean outfit",
  cleanN: (n: number) => `Clean outfits (${n})`,
  seeExtracted: "See extracted outfit",
  seeExtractedTip: "Open this raw photo side by side with the outfit extracted from it",
  assign: "Assign to…",
  assignTip: "Put these pictures in one or more models' folders (the Assign to menu of the selection bar)",
  removeFrom: "Remove from…",
  removeFromTip:
    "Take these pictures out of the models you pick. The pictures stay in the Library (unassigned if no model is left); Undo or Media › Trash brings the links back",
  removeFromNone: "No model has these pictures",
  removeHer: (name: string) => `Remove from ${name}`,
  removeHerTip: (name: string) =>
    `Take these pictures out of ${name}'s folders. They stay in the Library (unassigned if no model is left); Undo or Media › Trash brings them back`,
  moveTo: "Move to…",
  moveToTip: (name: string) => `Move these pictures to another of ${name}'s folders`,
  rename: "Rename",
  renameTip: "Give this picture a name you can find again",
  original: "Open original",
  originalTip: "Open the full-size original in a new tab",
  del: "Delete",
  delN: (n: number) => `Delete ${n.toLocaleString("en-US")} pictures`,
  delAgain: (n: number) => `Delete ${n.toLocaleString("en-US")} pictures — click again`,
  delTip: "Move to the Trash for every model that has it. Undo, or restore it from Media › Trash",
  delAgainTip: (n: number) => `${n.toLocaleString("en-US")} pictures at once: click again to move them all to the Trash (Undo or Media › Trash restores them)`,
  onePicture: "Pick one picture for this",
  // the Remove from picker
  allModels: "All models",
  allModelsTip: "Tick every model that has these pictures",
  has: (k: number, n: number) => (n <= 1 ? "" : `has ${k} of ${n}`),
  pickTip: (name: string) => `Tick to take these pictures out of ${name}'s folders`,
  go: (n: number) => (n === 0 ? "Pick models" : n === 1 ? "Remove from 1 model" : `Remove from ${n} models`),
  goTip: "The pictures stay in the Library (unassigned if no model is left). Undo, or restore the links from Media › Trash",
  barRemove: "Remove from",
  barRemoveTip: "Take the selected pictures out of some models' folders; they stay in the Library",
  // the toasts
  removing: (n: number, noun: Noun, names: readonly string[]) => `Removing ${count(n, noun)} from ${namesShort(names)}…`,
  removed: (n: number, noun: Noun, names: readonly string[]) => `Removed ${count(n, noun)} from ${namesShort(names)}`,
  removedNone: "Nothing to remove",
  removeFailed: "Could not remove",
  removeLeft: (n: number) => `${n.toLocaleString("en-US")} could not be removed`,
  trashing: (n: number) => `Moving ${count(n, "picture")} to Trash…`,
  trashed: (n: number) => `Moved ${count(n, "picture")} to Trash`,
  trashFailed: "Could not move to Trash",
  trashLeft: (n: number) => `${n.toLocaleString("en-US")} could not be moved to Trash`,
  undo: "Undo",
  undoing: "Restoring…",
  undone: "Restored",
  undoFailed: "Restore failed",
  openTrash: "Open Trash",
  // the detail's × on a Location row
  locRemove: (name: string) => `Remove from ${name}`,
  locRemoveTip: (name: string) => `Take this picture out of ${name}'s folders. It stays in the Library; Undo or Media › Trash brings it back`,
} as const;

export type Noun = "picture" | "outfit";
const count = (n: number, noun: Noun) => `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;

/** Finder's rule: a right-click on a picture of the selection acts on the whole selection; on another one, that picture
 *  alone — and when a selection exists it becomes that picture (never kept silently while the menu acts elsewhere). →
 *  the ids the menu acts on, and the next selection (null = unchanged). */
export function menuTargets(clicked: string, sel: ReadonlySet<string>): { ids: string[]; nextSel: string[] | null } {
  if (sel.has(clicked)) return { ids: [...sel], nextSel: null };
  return { ids: [clicked], nextSel: sel.size ? [clicked] : null };
}

/** a menu row's key (the UI maps each to its handler) */
export type RowKey =
  | "view"
  | "open"
  | "studio-use"
  | "studio-extract"
  | "clean"
  | "see-extracted"
  | "assign"
  | "remove-from"
  | "remove-her"
  | "move-to"
  | "rename"
  | "original"
  | "sep"
  | "delete";

export type MenuRow = { key: RowKey; label: string; tip: string; danger?: boolean; off?: string };

/** what the Clean row needs (cleanBatchModel.cleanButtonOf's answer for these pictures; absent = no Clean outfits here) */
export type CleanFacts = { show: boolean; n: number; off: boolean; tip: string };

/** The rows for these pictures at this place — only the ones that apply, in order:
 *  RD5b: View larger (one) · Open details (one) · the status's own (one: Use in Studio / Extract in Studio / See extracted outfit; Raw: Clean
 *  outfit(s)) · Assign to… (All outfits) · Remove from… (All outfits, when a model holds one) / Remove from <her> + Move
 *  to… (her folder) · Rename · Open original (one) · — · Delete. */
export function menuRows(pics: readonly MenuPic[], place: MenuPlace, clean?: CleanFacts | null, deleteArmed = false): MenuRow[] {
  const W = PICTURE_MENU_WORDS;
  const one = pics.length === 1;
  const st = statusOf(pics);
  const rows: MenuRow[] = [];
  if (!pics.length) return rows;
  if (one) rows.push({ key: "view", label: W.view, tip: W.viewTip }); // RD5b
  if (one) rows.push({ key: "open", label: W.open, tip: W.openTip });
  if (one && st === "clean") rows.push({ key: "studio-use", label: W.useInStudio, tip: W.useInStudioTip });
  if (st === "raw" && clean?.show) rows.push({ key: "clean", label: clean.n === 1 && one ? W.cleanOne : W.cleanN(clean.n), tip: clean.tip, off: clean.off ? clean.tip : undefined });
  if (one && st === "raw") rows.push({ key: "studio-extract", label: W.extract, tip: W.extractTip });
  if (one && st === "done") rows.push({ key: "see-extracted", label: W.seeExtracted, tip: W.seeExtractedTip });
  if (place.kind === "all") {
    rows.push({ key: "assign", label: W.assign, tip: W.assignTip });
    if (pics.some((p) => p.holders.length)) rows.push({ key: "remove-from", label: W.removeFrom, tip: W.removeFromTip });
  } else {
    const her = place.her;
    if (pics.some((p) => holds(p, her.id))) {
      rows.push({ key: "remove-her", label: W.removeHer(her.name), tip: W.removeHerTip(her.name) });
      rows.push({ key: "move-to", label: W.moveTo, tip: W.moveToTip(her.name) });
    }
  }
  if (one) {
    rows.push({ key: "rename", label: W.rename, tip: W.renameTip });
    rows.push({ key: "original", label: W.original, tip: W.originalTip });
  }
  rows.push({ key: "sep", label: "", tip: "" });
  const d = deleteStep(pics.length, deleteArmed);
  rows.push({ key: "delete", label: d.label, tip: d.tip, danger: true });
  return rows;
}

/** the status the pictures share (null when they differ or have none) */
export function statusOf(pics: readonly MenuPic[]): PictureStatus | null {
  const s = pics[0]?.status ?? null;
  return pics.every((p) => p.status === s) ? s : null;
}

const holds = (p: MenuPic, id: string) => p.holders.some((h) => h.toLowerCase() === id.toLowerCase());

/** « Remove from… »'s models: every model holding at least one of these pictures (those not in the roster left out), by
 *  name, each with how many of the pictures she holds */
export function removeCandidates<T extends NamedModel>(pics: readonly MenuPic[], roster: readonly T[]): { c: T; held: number }[] {
  const out: { c: T; held: number }[] = [];
  for (const c of sortModels(roster)) {
    if (!c.id) continue;
    const held = pics.filter((p) => holds(p, c.id)).length;
    if (held) out.push({ c, held });
  }
  return out;
}

/** The removal's writes: one link write (POST /api/wardrobe/links on:false) per picked model, with only the pictures she
 *  holds (the route trashes the links it removes; a picture she does not hold is never sent). Models with none left out. */
export function removePlan(pics: readonly MenuPic[], modelIds: readonly string[]): { model: string; ids: string[] }[] {
  const out: { model: string; ids: string[] }[] = [];
  const seen = new Set<string>();
  for (const m of modelIds) {
    const k = m.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    const ids = pics.filter((p) => holds(p, m)).map((p) => p.id);
    if (ids.length) out.push({ model: m, ids });
  }
  return out;
}

/** A removal's tally from each write's outcome: the pictures removed (from at least one model, none of their writes
 *  failed) and the pictures left (one of their writes failed). */
export function removeTally(results: readonly { ids: readonly string[]; ok: boolean }[]): { removed: number; failed: number } {
  const bad = new Set<string>();
  const good = new Set<string>();
  for (const r of results) for (const id of r.ids) (r.ok ? good : bad).add(id);
  for (const id of bad) good.delete(id);
  return { removed: good.size, failed: bad.size };
}

/** Delete's label and whether a click runs it: past DELETE_CONFIRM_OVER pictures the first click only arms it (« Delete
 *  14 pictures — click again »), the second runs; one picture → « Delete ». */
export function deleteStep(n: number, armed: boolean): { label: string; tip: string; run: boolean } {
  const W = PICTURE_MENU_WORDS;
  if (n > DELETE_CONFIRM_OVER) return armed ? { label: W.delAgain(n), tip: W.delAgainTip(n), run: true } : { label: W.delN(n), tip: W.delTip, run: false };
  return { label: n === 1 ? W.del : W.delN(n), tip: W.delTip, run: true };
}

/** the removal toast's title and detail (the model names via namesShort; a partial failure in the detail) */
export function removedToast(o: { removed: number; failed: number; noun: Noun; names: readonly string[] }): { title: string; detail?: string; ok: boolean } {
  const W = PICTURE_MENU_WORDS;
  if (!o.removed) return { title: o.failed ? W.removeFailed : W.removedNone, detail: o.failed ? W.removeLeft(o.failed) : undefined, ok: !o.failed };
  return { title: W.removed(o.removed, o.noun, o.names), detail: o.failed ? W.removeLeft(o.failed) : undefined, ok: true };
}

/** the delete toast's title and detail */
export function trashedToast(o: { trashed: number; failed: number }): { title: string; detail?: string; ok: boolean } {
  const W = PICTURE_MENU_WORDS;
  if (!o.trashed) return { title: W.trashFailed, detail: o.failed ? W.trashLeft(o.failed) : undefined, ok: false };
  return { title: W.trashed(o.trashed), detail: o.failed ? W.trashLeft(o.failed) : undefined, ok: true };
}
