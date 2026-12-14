// SD2 (2026-12-14, Adam) · a drop on one of her folder rows: what it does, decided by the OPEN view. Pure (the writes come in
// as functions), so scripts/library-ui-golden.mts and scripts/library-drag-walk.mts drive it without a page or a database.
//   the open view                 dropped on            what happens
//   Pictures                      any folder of B       ADD: linked at B's folder, nothing removed (as before)
//   a folder of A                 another folder of A   MOVE: her link's path changes (as before)
//   a folder of A                 a folder of B         MOVE: linked at B's folder first, then unlinked from A
// - A picture with no link to A (a selection made elsewhere, her ★ default outfit) has nothing to leave: added to B only,
//   and the toast says so.
// - Every picture already in that folder, with nothing to leave: "here", nothing is sent.
// - Only the pictures whose link to B is confirmed by the answer leave A. The unlink fails → they are in both, said so.
// - UNDO is offered only when it is exact: A's links come back from the Trash rows the unlink wrote (the same rows: path, who,
//   when), B's go back to what they were by compare-and-set (POST /api/wardrobe/assign/undo: removed, or their former
//   folder), with the clean outfits a Done brought. Not offered when a write failed, when the unlink wrote no Trash row, when
//   the clean outfits' follow failed, or when the drop in her Raw starts the Raw sort (it may file the picture in Clean later).

import { LINK_IDS_MAX, linkPathOf, normalizeLinkPath, type AssignedChange, type LinkedFull, type WardrobeItem, type WardrobeItemLinks } from "@/lib/wardrobe";
import { isSorted } from "@/lib/rawSort/decide";
import { firstRawIdsOf, isSortTriggerPath } from "@/lib/rawSort/file";
import { LIB_COPY, linkPathWords, type LibCharacter } from "./libraryModel";

type Pic = Pick<WardrobeItem, "id" | "characters" | "paths" | "labels">;

/** what the drag may do, for the cursor: out of a character's folder it moves, out of Pictures it adds */
export const dragEffectOf = (open: Pick<LibCharacter, "id"> | null): "move" | "copy" => (open ? "move" : "copy");

export type MovePlan = {
  kind: "move";
  from: LibCharacter;
  to: LibCharacter;
  path: string;
  /** the pictures to link at `path` (the ones already there are not written again) */
  link: string[];
  /** the pictures that leave `from` (none when from = to: the link itself moves) */
  leave: string[];
  /** how many pictures move (they were in `from`'s folders), and how many are only added */
  moves: number;
  added: number;
  /** the links to `to` this writes: where each was (null = none) → `path` */
  before: AssignedChange[];
  /** the write starts the Raw sort of at least one picture */
  sorts: boolean;
};
/** `stays` (an add out of a character's folder): her name — nothing of hers could leave */
export type DropPlan = { kind: "here" } | { kind: "add"; ids: string[]; stays: string | null } | MovePlan;

/** the dropped pictures → what the drop does (see the header); `open` = the character whose folder is open (null =
 *  Pictures). Ids the Library does not hold are skipped. */
export function dropPlanOf({ ids, items, open, to, path }: { ids: readonly string[]; items: readonly Pic[]; open: LibCharacter | null; to: LibCharacter; path: string }): DropPlan {
  const asked = new Set(ids);
  const its = items.filter((x) => asked.has(x.id));
  const at = (it: Pic, c: LibCharacter) => linkPathOf(it, { id: c.id });
  const link = its.filter((it) => at(it, to) !== path);
  const same = !!open && open.id === to.id;
  const leave = open && !same ? its.filter((it) => at(it, open) !== null) : [];
  if (!link.length && !leave.length) return { kind: "here" };
  if (!open) return { kind: "add", ids: its.map((x) => x.id), stays: null };
  const moves = same ? link.filter((it) => at(it, to) !== null).length : leave.length;
  if (!moves) return { kind: "add", ids: link.map((x) => x.id), stays: same ? null : open.name };
  const leaving = new Set(leave.map((x) => x.id));
  return {
    kind: "move",
    from: open,
    to,
    path,
    link: link.map((x) => x.id),
    leave: leave.map((x) => x.id),
    moves,
    added: link.filter((it) => (same ? at(it, to) === null : !leaving.has(it.id))).length,
    before: link.map((it) => ({ id: it.id, character: to.id, from: at(it, to), to: path })),
    sorts: startsSort(link, path),
  };
}

/** The link write at `path` starts the Raw sort of one of these (the server's own rule, api/wardrobe/links): her Raw itself, a
 *  picture never Clean nor Done before, not sorted yet. */
export function startsSort(its: readonly Pic[], path: string): boolean {
  if (!isSortTriggerPath(true, path)) return false;
  const links = new Map(its.map((it) => [it.id, (it.characters ?? []).map((c) => ({ path: linkPathOf(it, { id: c }) ?? "raw" }))]));
  const first = new Set(firstRawIdsOf(its.map((it) => it.id), links));
  return its.some((it) => first.has(it.id.toLowerCase()) && !isSorted(it));
}

/** everything an Undo of the move needs */
export type MoveUndo = { from: LibCharacter; to: LibCharacter; changes: AssignedChange[]; trash: string[]; left: number };
export type MoveDone = {
  /** linked at the target (the ones already there among them) */
  there: string[];
  /** gone from the folder they came from */
  left: string[];
  cleanN: number;
  cleanFailed: boolean;
  /** the write that failed, with its words */
  failed: { step: "link" | "unlink"; why: string } | null;
  undo: MoveUndo | null;
};
export type MoveWrites = {
  link: (ids: string[], characterId: string, path: string) => Promise<LinkedFull>;
  unlink: (ids: string[], characterId: string) => Promise<{ items: WardrobeItemLinks[]; trash: string[] }>;
  /** the answers' links, into the page */
  patch: (items: readonly WardrobeItemLinks[]) => void;
};

const parts = (ids: readonly string[]): string[][] => Array.from({ length: Math.ceil(ids.length / LINK_IDS_MAX) }, (_, i) => ids.slice(i * LINK_IDS_MAX, (i + 1) * LINK_IDS_MAX));
const wordsOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The move's writes: link, then unlink what the answers say is linked. A write that fails stops its step; what is linked
 *  already still leaves. Never throws. */
export async function runMove(p: MovePlan, w: MoveWrites): Promise<MoveDone> {
  const asked = new Set(p.link);
  const there = p.leave.filter((id) => !asked.has(id));
  const left: string[] = [];
  const changes: AssignedChange[] = [];
  const trash: string[] = [];
  let failed: MoveDone["failed"] = null;
  let cleanN = 0;
  let cleanFailed = false;
  let noRow = false;
  try {
    for (const ids of parts(p.link)) {
      const r = await w.link(ids, p.to.id, p.path);
      w.patch(r.items);
      const now = new Map(r.items.map((x) => [x.id, x]));
      const ok = ids.filter((id) => now.get(id)?.characters.includes(p.to.id) && normalizeLinkPath(now.get(id)?.paths?.[p.to.id]) === p.path);
      there.push(...ok);
      changes.push(...r.cleanAdded);
      cleanN += r.cleanN;
      cleanFailed ||= r.cleanFailed;
      if (ok.length < ids.length) throw new Error(LIB_COPY.linkUnconfirmed(ids.length - ok.length));
    }
  } catch (e) {
    failed = { step: "link", why: wordsOf(e) };
  }
  const landed = new Set(there);
  try {
    for (const ids of parts(p.leave.filter((id) => landed.has(id)))) {
      const r = await w.unlink(ids, p.from.id);
      w.patch(r.items);
      left.push(...ids);
      trash.push(...r.trash);
      noRow ||= !r.trash.length;
    }
  } catch (e) {
    failed ??= { step: "unlink", why: wordsOf(e) };
  }
  const exact = !failed && !cleanFailed && !noRow && !p.sorts;
  return { there, left, cleanN, cleanFailed, failed, undo: exact ? { from: p.from, to: p.to, changes: [...p.before, ...changes], trash, left: left.length } : null };
}

/** The toast of a move (a failed link with nothing moved says the folder could not be changed). */
export function moveToastOf(p: MovePlan, d: MoveDone): { kind: "ok" | "err"; title: string; detail?: string } {
  const where = [p.to.name, ...linkPathWords(p.path)].join(" · ");
  const same = p.from.id === p.to.id;
  const lines = (...xs: (string | false | 0)[]) => xs.filter(Boolean).join(" · ") || undefined;
  if (d.failed) {
    const moved = same ? d.there.length : d.left.length;
    const both = same ? 0 : p.leave.filter((id) => d.there.includes(id)).length - d.left.length;
    if (both > 0) return { kind: "err", title: LIB_COPY.inBoth(both, p.from.name, p.to.name), detail: lines(moved > 0 && LIB_COPY.movedTo(moved, where), LIB_COPY.notLeft(p.from.name, d.failed.why)) };
    if (!moved) return { kind: "err", title: LIB_COPY.linkFailed, detail: d.failed.why };
    return { kind: "err", title: LIB_COPY.movedTo(moved, where), detail: LIB_COPY.notMoved(p.link.length - d.there.filter((id) => p.link.includes(id)).length, d.failed.why) };
  }
  return {
    kind: "ok",
    title: LIB_COPY.movedTo(p.moves, where),
    detail: lines(p.added > 0 && LIB_COPY.onlyAdded(p.added, p.from.name), d.cleanFailed ? LIB_COPY.cleanAddFailed : d.cleanN > 0 && LIB_COPY.cleanAdded(d.cleanN, p.to.name)),
  };
}

export type UndoWrites = {
  /** POST /api/trash/restore with the rows the unlink wrote */
  restore: (trash: string[]) => Promise<{ restored: number }>;
  /** POST /api/wardrobe/assign/undo (compare-and-set) */
  revert: (changes: AssignedChange[]) => Promise<{ skipped: number; items: WardrobeItemLinks[] }>;
  patch: (items: readonly WardrobeItemLinks[]) => void;
};
/** The exact reverse: the links to the folder they came from first, then the target's as they were. Throws when nothing came
 *  back (then nothing is taken out of the target either) → how many did not come back, how many links changed since. */
export async function runMoveUndo(u: MoveUndo, w: UndoWrites): Promise<{ missing: number; skipped: number }> {
  let missing = 0;
  if (u.trash.length) {
    const r = await w.restore(u.trash);
    if (!r.restored) throw new Error(LIB_COPY.undoGone);
    missing = Math.max(0, u.left - r.restored);
  }
  if (!u.changes.length) return { missing, skipped: 0 };
  const r = await w.revert(u.changes);
  w.patch(r.items);
  return { missing, skipped: r.skipped };
}
