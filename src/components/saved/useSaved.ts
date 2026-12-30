"use client";

// Saved — the client's reads and writes (docs/SAVED.md). One module store for the folder tree, shared by the Saved tab,
// the Save to… picker and the clip pickers: a change anywhere re-reads it once and every reader sees it. The writes are
// the routes' (/api/saved/*); nothing here spends — a save is a pointer. A save may point at one of the user's own
// outputs (`saveOutputsToFolder`, `generationIds`); the list reads a PAGE (offset / limit).
// SP-W5 16 (2026-12-13): a document load of /saved starts the page's first list page and the tree with the document
// (lib/early/savedEarly.ts); the first tree read and the page's first list read (readSavedFirst) take them once, and any
// write through these routes drops them first. F2b (2026-12-13): a document load of /feed (empty query) starts the same
// tree (lib/early/feedEarly.ts); every path of a first tree read — useSavedTree's mount through refreshSavedTree OR
// freshSavedTree — reaches readTree, which takes it.

import { useEffect, useState } from "react";
import { LIST_MAX, NOTE_IDS_MAX, appendSavedPage, type SavedEntry, type SavedFolderNode, type SavedOutput, type SavedPageAnswer, type SavedRank, type SavedRankSort } from "@/lib/saved/model";
import type { GenRow } from "@/lib/jobs";
import { COUNT_AS_MAX, type UploadClass, type UploadedFile } from "@/lib/saved/upload";
import { offerUndo } from "@/lib/trash/undo";
import { dropFeedEarly } from "@/lib/early/feedEarly";
import { SAVED_FOLDERS_URL, dropSavedEarly, isSavedListAnswer, isSavedTreeAnswer, savedEarlyOr, savedListUrl, savedRankUrl, takeSavedListEarly, takeSavedTreeEarly } from "@/lib/early/savedEarly";

/** the Trash row (last in the tree): how many outputs are in Trash; ready false = the Trash migration is missing */
export type TrashState = { count: number; ready: boolean };

export type TreeState = {
  folders: SavedFolderNode[] | null;
  reels: number;
  /** the distinct outputs saved across the tree (none in Trash) */
  outputs: number;
  /** UA1: how many of `outputs` are uploaded files still Imported, and how many count as Originals (neither is Generated) */
  imported: number;
  upOriginals: number;
  folderCount: number;
  /** "Saved is being set up" (the tables are not there yet — the routes' 503 { setup: true }) */
  setup: boolean;
  error: string | null;
  /** the Trash row — shown always (count 0, ready false without the migration) */
  trash: TrashState;
};

let state: TreeState = { folders: null, reels: 0, outputs: 0, imported: 0, upOriginals: 0, folderCount: 0, setup: false, error: null, trash: { count: 0, ready: false } };
const subs = new Set<(s: TreeState) => void>();
let inflight: Promise<void> | null = null;
/** SV1 audit (2026-12-05): the one read queued behind a running one (a write landed while it ran) */
let queued: Promise<void> | null = null;
/** when the last read ended (ms) — a mount's fresh read skips a list read this recently */
let readAt = 0;
const FRESH_MS = 2000;
const emit = () => subs.forEach((f) => f(state));

/** a route's answer → its body, or an Error carrying the words (and `setup` for the 503) */
export class SavedApiError extends Error {
  constructor(message: string, readonly setup = false, readonly status = 0) {
    super(message);
  }
}
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  // SP-W5 16: a write drops the early reads; W1: also when it answers (a press warmed during the write read before it);
  // F2: and All generations' early first screen (Move to Trash, a Save, a Restore change what it shows)
  const write = !!init?.method && init.method !== "GET";
  if (write) dropEarly();
  try {
    return await answerOf<T>(await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } }));
  } finally {
    if (write) dropEarly();
  }
}
async function answerOf<T>(res: Response): Promise<T> {
  const b = (await res.json().catch(() => null)) as (T & { error?: string; setup?: boolean }) | null;
  if (!res.ok || !b) throw new SavedApiError(b?.error ?? `HTTP ${res.status}`, !!b?.setup, res.status);
  return b;
}
/** SV3: a READ whose ids don't fit an address (it changes nothing: the early reads stay) */
const ask = async <T,>(url: string, body: unknown): Promise<T> => answerOf<T>(await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
const dropEarly = () => {
  dropSavedEarly();
  dropFeedEarly();
};

function readTree(): Promise<void> {
  type TreeAnswer = { folders: SavedFolderNode[]; reels: number; outputs?: number; imported?: number; up_originals?: number; folder_count: number; trash?: TrashState };
  // SP-W5 16: the document's early tree once, when it answered a clean one (lib/early/savedEarly.ts); else the read
  inflight = savedEarlyOr(takeSavedTreeEarly(), isSavedTreeAnswer, () => call<TreeAnswer>(SAVED_FOLDERS_URL))
    .then((b) => {
      state = { folders: b.folders, reels: b.reels, outputs: b.outputs ?? 0, imported: b.imported ?? 0, upOriginals: b.up_originals ?? 0, folderCount: b.folder_count, setup: false, error: null, trash: b.trash ?? { count: 0, ready: false } };
    })
    .catch((e: unknown) => {
      const setup = e instanceof SavedApiError && e.setup;
      state = { ...state, folders: state.folders ?? (setup ? [] : null), setup, error: setup ? null : e instanceof Error ? e.message : String(e) };
    })
    .finally(() => {
      inflight = null;
      readAt = Date.now();
      emit();
    });
  return inflight;
}

/** re-read the tree (one read at a time; every subscriber gets it). `afterWrite` = a write just landed: a read already
 *  running started before it, so exactly one more read follows it (however many writes land meanwhile) */
export function refreshSavedTree(afterWrite = false): Promise<void> {
  if (!inflight) return readTree();
  if (!afterWrite) return queued ?? inflight;
  if (!queued)
    queued = inflight.then(() => {
      queued = null;
      return inflight ?? readTree();
    });
  return queued;
}
/** SV1 audit: a fresh look (the Saved page, a save picker opening) — a read unless one runs or just ended (a folder a
 *  team member, the agent or a new character made shows without a reload) */
export function freshSavedTree(): Promise<void> {
  if (inflight || queued) return queued ?? inflight!;
  if (Date.now() - readAt < FRESH_MS) return Promise.resolve();
  return readTree();
}

/** scripts/feed-early-golden.mts (F2b) only: the tree store emptied, as a new document finds it; never used by the app */
export const savedTreeTest = {
  reset(): void {
    state = { folders: null, reels: 0, outputs: 0, imported: 0, upOriginals: 0, folderCount: 0, setup: false, error: null, trash: { count: 0, ready: false } };
    inflight = null;
    queued = null;
    readAt = 0;
  },
};

/** the tree, read on first use; `fresh` = read again on mount (de-duplicated: freshSavedTree) */
export function useSavedTree(opts: { fresh?: boolean } = {}): TreeState & { reload: () => void } {
  const [s, setS] = useState<TreeState>(state);
  const fresh = !!opts.fresh;
  useEffect(() => {
    subs.add(setS);
    if (state.folders === null && !state.error) void refreshSavedTree();
    else if (fresh) void freshSavedTree();
    else queueMicrotask(() => setS(state));
    return () => {
      subs.delete(setS);
    };
  }, [fresh]);
  return { ...s, reload: () => void refreshSavedTree() };
}

// ── the reads ──
/** one page — `offset` / `limit` as the route cut them, `has_more`, each list's whole size (model's
*  SavedPageAnswer; the Saved tab joins the pages with appendSavedPage) */
export type ListAnswer = SavedPageAnswer & { folder: { id: string; path: string } | null; recursive: boolean; order?: SavedRank };
/** a page of a folder's list (absent `offset` = 0, absent `limit` = the route's LIST_PAGE); the filters and the sort
*  stay the page's own (it reads in the default order and loads the rest when a filter needs it) */
export const readSavedList = (folder: string | null, recursive: boolean, page: { offset?: number; limit?: number } = {}) =>
  call<ListAnswer>(savedListUrl(folder, recursive, page));
/** the Saved page's own read of its window (SP-W5 16): the document's early first page once, when its key is this URL
 *  and it answered a clean page (lib/early/savedEarly.ts); else readSavedList's read */
export function readSavedFirst(folder: string | null, recursive: boolean, page: { offset?: number; limit?: number } = {}): Promise<ListAnswer> {
  const url = savedListUrl(folder, recursive, page);
  return savedEarlyOr(takeSavedListEarly(url), isSavedListAnswer, () => call<ListAnswer>(url));
}
/** SV1: a window longer than one read (LIST_MAX) — `first` = its first page; the others are read at once and joined
 *  where they end. One that fails, or no longer follows, ends the window there (the page reads on from it) */
export async function readSavedWindow(first: ListAnswer, folder: string | null, recursive: boolean, upTo: number): Promise<ListAnswer> {
  if (!first.has_more || first.limit >= upTo) return first;
  const offsets = Array.from({ length: Math.ceil((upTo - first.limit) / LIST_MAX) }, (_, i) => first.limit + i * LIST_MAX);
  const pages = await Promise.all(offsets.map((offset) => readSavedList(folder, recursive, { offset, limit: LIST_MAX }).catch(() => null)));
  let out = first;
  for (const p of pages) {
    const joined = p && appendSavedPage(out, p);
    if (!joined) break;
    out = joined;
  }
  return out;
}
/** SV3: a ranked view: its first page in the final order, and the whole order as ids (`order`; savedRank.ts). The document's
 *  early read of this URL once, as readSavedFirst */
export async function readSavedRank(o: { folder: string | null; recursive: boolean; sort: SavedRankSort; type: string | null; character: string | null; q: string; limit: number; now?: number }): Promise<ListAnswer> {
  const url = savedRankUrl(o);
  const data = await savedEarlyOr(takeSavedListEarly(url), (v) => isSavedListAnswer(v) && !!(v as ListAnswer).order, () => call<ListAnswer>(url));
  if (!data.order) throw new SavedApiError("The order did not come. Try again.");
  return data;
}
/** SV3: the entries and outputs of a ranked view's next page, by their ids, in the order asked */
export const readSavedPage = (folder: string | null, recursive: boolean, p: { ids: readonly string[]; generationIds: readonly string[] }) =>
  ask<{ entries: SavedEntry[]; outputs: SavedOutput[] }>("/api/saved/page", { folder, recursive, ids: p.ids, generation_ids: p.generationIds });
/** SV3: the ↗ multipliers of reels on screen: id → number */
export const readSavedViral = (ids: readonly string[]) => ask<{ viral: Record<string, number> }>("/api/saved/viral", { ids }).then((b) => b.viral);
/** folder id → how many of `ids` (reels) and `generationIds` (outputs) it already holds (the picker's "Already
*  here") — the holding alone (OP7: `only=holding`, no second tree: the picker reads the tree itself) */
export const readHolding = (ids: readonly string[], generationIds: readonly string[] = []) => {
  const q = new URLSearchParams({ ...(ids.length ? { items: ids.slice(0, 200).join(",") } : {}), ...(generationIds.length ? { generations: generationIds.slice(0, 200).join(",") } : {}), only: "holding" });
  return call<{ holding?: Record<string, number> }>(`/api/saved/folders?${q.toString()}`).then((b) => b.holding ?? {});
};

// ── the writes (each re-reads the tree) ──
/** a delete's answer, after offering its Undo */
const undoable = <T,>(v: T): T => (offerUndo(v), v);
const after = <T,>(p: Promise<T>): Promise<T> => p.then((v) => (void refreshSavedTree(true), v));

// SV2 (2026-12-03): the outputs (generation rows) a save, move or remove just changed — every saved-marks reader
// (useSavedMarks: the Feed's tiles, the Studio's tries) reads their marks again, whichever part of the page saved them
const outputListeners = new Set<(rows: readonly string[]) => void>();
/** listen for outputs whose folders changed; returns the unsubscribe */
export function onOutputsChanged(fn: (rows: readonly string[]) => void): () => void {
  outputListeners.add(fn);
  return () => void outputListeners.delete(fn);
}
const tell = (rows: readonly string[]) => {
  if (rows.length) outputListeners.forEach((fn) => fn(rows));
};

// ── SV1 audit (2026-12-05): a bulk write in batches ──
/** the most ids of one kind a route takes in one request (model MAX_IDS, trashModel TRASH_MAX_IDS) */
export const BATCH_MAX = 200;
/** a bulk write that stopped on a batch: `done` of `total` were sent and answered, the rest were not sent */
export class SavedBatchError extends SavedApiError {
  constructor(message: string, readonly done: number, readonly total: number, setup = false, status = 0) {
    super(message, setup, status);
  }
}
/** the words of a bulk write (more than one batch) that stopped: what was done, what was not, then the route's words */
export const batchStopWords = (done: number, total: number, why: string) =>
  done > 0
    ? `Stopped after ${done.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}: the other ${(total - done).toLocaleString("en-US")} were left as they were. ${why}`
    : `None of the ${total.toLocaleString("en-US")} were changed. ${why}`;
const uniq = (xs: readonly string[]) => [...new Set(xs)];
/** the two lists cut into batches of ≤ `max` of each kind, in order */
export function batchesOf(ids: readonly string[], generationIds: readonly string[] = [], max = BATCH_MAX): { ids: string[]; generationIds: string[] }[] {
  const a = uniq(ids);
  const b = uniq(generationIds);
  const n = Math.max(1, Math.ceil(a.length / max), Math.ceil(b.length / max));
  return Array.from({ length: n }, (_, i) => ({ ids: a.slice(i * max, i * max + max), generationIds: b.slice(i * max, i * max + max) }));
}
/** two answers added up: numbers summed, lists joined, anything else the later one's */
export function addAnswers<T extends object>(a: T | null, b: T): T {
  if (!a) return b;
  const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
  for (const [k, v] of Object.entries(b)) {
    const w = out[k];
    out[k] = typeof v === "number" && typeof w === "number" ? w + v : Array.isArray(v) && Array.isArray(w) ? [...w, ...v] : (v ?? w);
  }
  return out as T;
}
/** send the batches one after the other, the answers added up; a batch that fails stops the rest (SavedBatchError with
 *  what was done). `done(answer, sent)` runs for what was answered — success or not (Undo, the outputs' marks); the
 *  tree is re-read either way (`reread`) */
async function inBatches<T extends object>(
  ids: readonly string[],
  generationIds: readonly string[],
  send: (ids: string[], generationIds: string[]) => Promise<T>,
  opts: { done?: (answer: T | null, sentGens: string[]) => void; reread?: () => void } = {},
): Promise<T> {
  const parts = batchesOf(ids, generationIds);
  const total = parts.reduce((n, p) => n + p.ids.length + p.generationIds.length, 0);
  let answer: T | null = null;
  let sent = 0;
  const gens: string[] = [];
  try {
    for (const p of parts) {
      try {
        answer = addAnswers(answer, await send(p.ids, p.generationIds));
      } catch (e) {
        if (parts.length < 2) throw e;
        const why = e instanceof Error ? e.message : String(e);
        throw new SavedBatchError(batchStopWords(sent, total, why), sent, total, e instanceof SavedApiError && e.setup, e instanceof SavedApiError ? e.status : 0);
      }
      sent += p.ids.length + p.generationIds.length;
      gens.push(...p.generationIds);
    }
    return answer!;
  } finally {
    opts.done?.(answer, gens);
    opts.reread?.();
  }
}
const rereadTree = () => void refreshSavedTree(true);

export const createSavedFolder = (name: string, parentId: string | null) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "POST", body: JSON.stringify({ name, parent_id: parentId }) }));
export const renameSavedFolder = (id: string, name: string) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "PATCH", body: JSON.stringify({ id, name }) }));
export const moveSavedFolder = (id: string, parentId: string | null) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "PATCH", body: JSON.stringify({ id, parent_id: parentId }) }));
/** a folder's delete — the tree re-read whatever the answer (a refused delete may follow another's change) */
export const deleteSavedFolder = (id: string, force: boolean) =>
  call<{ folders: number; unsaved: number; trash?: string[] }>(`/api/saved/folders?id=${encodeURIComponent(id)}${force ? "&force=1" : ""}`, { method: "DELETE" })
    .then(undoable)
    .finally(rereadTree);
/** EF1: empty a folder — its saves and its subfolders' leave Saved (one Trash row, Undo in the toast), the folders stay;
 *  the outputs that left tell every saved-marks reader, the tree re-read whatever the answer */
export const emptySavedFolder = (id: string) =>
  call<{ unsaved: number; outputs: string[]; trash?: string[] }>(`/api/saved/folders?id=${encodeURIComponent(id)}&empty=1`, { method: "DELETE" })
    .then(undoable)
    .then((a) => (tell(a.outputs ?? []), a))
    .finally(rereadTree);

export type SaveResult = { folder: { id: string; path: string }; saved: number; already: number; missing: string[] };
/** SN1: `note` = lib/saved/note.ts writeNote's (an item already in the folder without a note takes it) */
export const saveToFolder = (folderId: string, ids: readonly string[], characterId: string | null, note: string | null = null) =>
  inBatches(ids, [], (part) => call<SaveResult>("/api/saved/items", { method: "POST", body: JSON.stringify({ folder_id: folderId, ids: part, character_id: characterId, ...(note ? { note } : {}) }) }), { reread: rereadTree });
/** SN1: one save's note, written over (null = none) */
export const setSavedNote = (id: string, note: string | null) => call<{ id: string; note: string | null }>("/api/saved/note", { method: "PATCH", body: JSON.stringify({ id, note }) });
/** SN1: a note added to each of these saves (what they hold stays) */
export async function addSavedNote(ids: readonly string[], note: string): Promise<{ added: number; full: number }> {
  const sum = { added: 0, full: 0 };
  for (let i = 0; i < ids.length; i += NOTE_IDS_MAX) {
    const a = await call<{ added: number; full: number }>("/api/saved/note", { method: "PATCH", body: JSON.stringify({ ids: ids.slice(i, i + NOTE_IDS_MAX), note }) });
    sum.added += a.added;
    sum.full += a.full;
  }
  return sum;
}
/** the user's own outputs (generation row ids) into a folder — the pointer carries the row's own character */
export const saveOutputsToFolder = (folderId: string, rowIds: readonly string[]) =>
  inBatches([], rowIds, (_ids, part) => call<SaveResult>("/api/saved/items", { method: "POST", body: JSON.stringify({ folder_id: folderId, generation_ids: part }) }), {
    done: (_a, gens) => tell(gens),
    reread: rereadTree,
  });
/** SU1: files already on our storage (uploads/<account>/…) → one output row each, saved in the folder (POST
 *  /api/saved/uploads, ≤ UPLOAD_BODY_MAX a request). The readers are NOT told here: an upload of many files tells them
 *  through savedOutputsChanged, a few times, not once a request (src/components/saved/savedUpload.ts) */
export const fileUploadsToFolder = (folderId: string, files: readonly UploadedFile[]) =>
  call<SaveResult & { rows: string[] }>("/api/saved/uploads", { method: "POST", body: JSON.stringify({ folder_id: folderId, files }) });
/** UA1: what uploaded files count as in Saved (PATCH /api/saved/uploads, ≤ COUNT_AS_MAX a request) — every Saved reader
 *  re-reads and the tree is read again, whatever the answer. Only the account's uploads change: `changed` = how many */
export async function countUploadsAs(rowIds: readonly string[], as: UploadClass): Promise<{ changed: number }> {
  let changed = 0;
  try {
    for (let i = 0; i < rowIds.length; i += COUNT_AS_MAX) {
      const a = await call<{ changed: number }>("/api/saved/uploads", { method: "PATCH", body: JSON.stringify({ ids: rowIds.slice(i, i + COUNT_AS_MAX), as }) });
      changed += a.changed;
    }
    return { changed };
  } finally {
    savedOutputsChanged(rowIds);
  }
}
/** every Saved reader hears that these outputs' folders changed (the lists re-read), and the tree is read again */
export function savedOutputsChanged(rows: readonly string[]) {
  tell(rows);
  rereadTree();
}
/** SS3: the Studio's outputs named by their files → their rows (the Save picker's outputs), how many files are no output
 *  of the account's, and the folder the picker starts on ("<her folder>[/<content folder>]", a path; "" = no character).
 *  SV1 audit: the server makes her folder when she has none — a home under a top folder the tree doesn't know re-reads
 *  the tree before answering (the picker then lists it) */
export type OutputsFound = { rows: string[]; missing: number; home: string };
export const findSavedOutputs = async (urls: readonly string[]): Promise<OutputsFound> => {
  const found = await call<OutputsFound>("/api/saved/outputs", { method: "POST", body: JSON.stringify({ urls }) });
  if (homeUnknown(found.home, state.folders)) await refreshSavedTree(true);
  return found;
};
/** is the home path's top folder missing from the tree (null tree = not read yet: its first read will have it) */
export function homeUnknown(home: string, folders: readonly SavedFolderNode[] | null): boolean {
  const top = (home ?? "").split("/")[0].replace(/\s+/g, " ").trim().toLowerCase();
  if (!top || !folders) return false;
  return !folders.some((f) => (f.name ?? "").replace(/\s+/g, " ").trim().toLowerCase() === top);
}
/** the two lists of a move / a remove (`generationIds` = outputs; a list left out when empty) */
const targets = (ids: readonly string[], generationIds: readonly string[]) => ({ ...(ids.length || !generationIds.length ? { ids } : {}), ...(generationIds.length ? { generation_ids: generationIds } : {}) });
export const moveSavedItems = (from: string, to: string, ids: readonly string[], generationIds: readonly string[] = []) =>
  inBatches(ids, generationIds, (a, b) => call<{ moved: number; already: number; folder: { id: string; path: string } }>("/api/saved/items", { method: "PATCH", body: JSON.stringify({ from, to, ...targets(a, b) }) }), {
    done: (_a, gens) => tell(gens),
    reread: rereadTree,
  });
/** what leaves one folder in a move */
export type MoveGroup = { from: string; ids: string[]; outputs?: string[] };
/** SD1: a move's answer over its groups. `back` = the groups an Undo may send back, only when the answers prove that exact:
 *  every item asked for moved, none was already in the target (the route counts those, it does not name them — sending
 *  everything back would also take what was there before); else null: no Undo */
export type GroupsMoved = { moved: number; already: number; folder: { id: string; path: string } | null; back: MoveGroup[] | null };
/** the one move of several folders' items into `to` — the Saved picker's Move here and a drop on the pane: one folder
 *  after the other; one that fails stops there (what was moved before it stays moved) */
export async function moveSavedGroups(groups: readonly MoveGroup[], to: string): Promise<GroupsMoved> {
  const out: GroupsMoved = { moved: 0, already: 0, folder: null, back: null };
  const sent: MoveGroup[] = [];
  let exact = true;
  for (const g of groups) {
    const outputs = g.outputs ?? [];
    if (g.from === to || (!g.ids.length && !outputs.length)) continue;
    const r = await moveSavedItems(g.from, to, g.ids, outputs);
    out.moved += r.moved;
    out.already += r.already;
    out.folder = r.folder;
    exact &&= r.already === 0 && r.moved === uniq(g.ids).length + uniq(outputs).length;
    sent.push(g);
  }
  return { ...out, back: exact && sent.length ? sent : null };
}
/** SD1: the Undo of such a move — each group back to its folder → how many came back, of how many */
export async function undoSavedMove(back: readonly MoveGroup[], movedTo: string): Promise<{ n: number; of: number }> {
  let n = 0;
  let of = 0;
  for (const g of back) {
    const outputs = g.outputs ?? [];
    of += uniq(g.ids).length + uniq(outputs).length;
    const r = await moveSavedItems(movedTo, g.from, g.ids, outputs);
    n += r.moved + r.already;
  }
  return { n, of };
}
/** the pointers only; one Undo for every batch answered */
export const unsaveItems = (folderId: string | null, ids: readonly string[], generationIds: readonly string[] = []) =>
  inBatches(ids, generationIds, (a, b) => call<{ removed: number; trash?: string[] }>("/api/saved/items", { method: "DELETE", body: JSON.stringify({ folder_id: folderId, ...targets(a, b) }) }), {
    done: (answer, gens) => {
      if (answer) offerUndo(answer);
      tell(gens);
    },
    reread: rereadTree,
  });

// ── UN1 (2026-12-17, Bartolic: "unsave content in sessions and anywhere really … one click to unsave"): the one-click
// Unsave — out of EVERY folder, the caller's toast holds the Undo (components/saved/unsave.tsx) ──
const unsavingListeners = new Set<(rows: readonly string[]) => void>();
/** listen for outputs being unsaved from every folder (the marks readers drop their tags at once); returns the unsubscribe */
export function onOutputsUnsaving(fn: (rows: readonly string[]) => void): () => void {
  unsavingListeners.add(fn);
  return () => void unsavingListeners.delete(fn);
}
/** these outputs are leaving every folder — the tags go at once; the re-read after the write confirms it (or brings a
 *  tag back when the write failed) */
export const announceUnsaving = (rows: readonly string[]) => {
  if (rows.length) unsavingListeners.forEach((fn) => fn(rows));
};
/** reels / pictures (`<id>#<n>`) / outputs out of every one of the account's folders — the pointers only, no Undo offered
 *  here (the caller's toast holds it); the outputs' readers re-read, the tree too */
export const unsaveEverywhere = (ids: readonly string[], generationIds: readonly string[] = []) =>
  inBatches(ids, generationIds, (a, b) => call<{ removed: number; trash?: string[] }>("/api/saved/items", { method: "DELETE", body: JSON.stringify({ folder_id: null, ...targets(a, b) }) }), {
    done: (_a, gens) => tell(gens),
    reread: rereadTree,
  });
/** the account's own folders (the tree), read first when no read was made yet; null = it could not be read */
export async function savedFoldersNow(): Promise<readonly SavedFolderNode[] | null> {
  if (state.folders === null) await refreshSavedTree();
  return state.folders;
}

// ── Trash: nothing is deleted; each re-reads the tree's count once a reader has the tree (the Feed alone does not
// read it) ──
const rereadTrash = () => void (state.folders !== null && refreshSavedTree(true));
export type TrashRowView = GenRow & { trashed_at: string | null };
/** the owner's Trash, newest trashed first; ready false = the Trash migration is missing (nothing in it) */
export const readTrash = () => call<{ rows: TrashRowView[]; total: number; ready: boolean }>("/api/saved/trash");
/** History's chip: the owner's trashed row ids; ready false = the Trash migration is missing */
export const readTrashedIds = () => call<{ ids: string[]; ready: boolean }>("/api/saved/trash?ids=1");
/** the Feed's Move {n} to Trash → { trashed, already, missing } */
export const moveToTrash = (ids: readonly string[]) =>
  inBatches(ids, [], (part) => call<{ trashed: number; already: number; missing: string[] }>("/api/saved/trash", { method: "POST", body: JSON.stringify({ ids: part }) }), { reread: rereadTrash });
/** Trash's one verb */
export const restoreFromTrash = (ids: readonly string[]) =>
  inBatches(ids, [], (part) => call<{ restored: number; already: number; missing: string[] }>("/api/saved/trash/restore", { method: "POST", body: JSON.stringify({ ids: part }) }), { reread: rereadTrash });
