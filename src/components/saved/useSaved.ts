"use client";

// Saved — the client's reads and writes (docs/SAVED.md). One module store for the folder tree, shared by the Saved tab,
// the Save to… picker and the clip pickers: a change anywhere re-reads it once and every reader sees it. The writes are
// the routes' (/api/saved/*); nothing here spends — a save is a pointer. A save may point at one of the user's own
// outputs (`saveOutputsToFolder`, `generationIds`); the list reads a PAGE (offset / limit).

import { useEffect, useState } from "react";
import type { SavedFolderNode, SavedPageAnswer } from "@/lib/saved/model";
import type { GenRow } from "@/lib/jobs";
import { offerUndo } from "@/lib/trash/undo";

/** the Trash row (last in the tree): how many outputs are in Trash; ready false = the Trash migration is missing */
export type TrashState = { count: number; ready: boolean };

export type TreeState = {
  folders: SavedFolderNode[] | null;
  reels: number;
  /** the distinct outputs saved across the tree (none in Trash) */
  outputs: number;
  folderCount: number;
  /** "Saved is being set up" (the tables are not there yet — the routes' 503 { setup: true }) */
  setup: boolean;
  error: string | null;
  /** the Trash row — shown always (count 0, ready false without the migration) */
  trash: TrashState;
};

let state: TreeState = { folders: null, reels: 0, outputs: 0, folderCount: 0, setup: false, error: null, trash: { count: 0, ready: false } };
const subs = new Set<(s: TreeState) => void>();
let inflight: Promise<void> | null = null;
const emit = () => subs.forEach((f) => f(state));

/** a route's answer → its body, or an Error carrying the words (and `setup` for the 503) */
export class SavedApiError extends Error {
  constructor(message: string, readonly setup = false, readonly status = 0) {
    super(message);
  }
}
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const b = (await res.json().catch(() => null)) as (T & { error?: string; setup?: boolean }) | null;
  if (!res.ok || !b) throw new SavedApiError(b?.error ?? `HTTP ${res.status}`, !!b?.setup, res.status);
  return b;
}

/** re-read the tree (one read at a time; every subscriber gets it) */
export function refreshSavedTree(): Promise<void> {
  if (inflight) return inflight;
  inflight = call<{ folders: SavedFolderNode[]; reels: number; outputs?: number; folder_count: number; trash?: TrashState }>("/api/saved/folders")
    .then((b) => {
      state = { folders: b.folders, reels: b.reels, outputs: b.outputs ?? 0, folderCount: b.folder_count, setup: false, error: null, trash: b.trash ?? { count: 0, ready: false } };
    })
    .catch((e: unknown) => {
      const setup = e instanceof SavedApiError && e.setup;
      state = { ...state, folders: state.folders ?? (setup ? [] : null), setup, error: setup ? null : e instanceof Error ? e.message : String(e) };
    })
    .finally(() => {
      inflight = null;
      emit();
    });
  return inflight;
}

/** the tree, read on first use */
export function useSavedTree(): TreeState & { reload: () => void } {
  const [s, setS] = useState<TreeState>(state);
  useEffect(() => {
    subs.add(setS);
    if (state.folders === null && !state.error) void refreshSavedTree();
    else queueMicrotask(() => setS(state));
    return () => {
      subs.delete(setS);
    };
  }, []);
  return { ...s, reload: () => void refreshSavedTree() };
}

// ── the reads ──
/** one page — `offset` / `limit` as the route cut them, `has_more`, each list's whole size (model's
*  SavedPageAnswer; the Saved tab joins the pages with appendSavedPage) */
export type ListAnswer = SavedPageAnswer & { folder: { id: string; path: string } | null; recursive: boolean };
/** a page of a folder's list (absent `offset` = 0, absent `limit` = the route's LIST_PAGE); the filters and the sort
*  stay the page's own (it reads in the default order and loads the rest when a filter needs it) */
export const readSavedList = (folder: string | null, recursive: boolean, page: { offset?: number; limit?: number } = {}) =>
  call<ListAnswer>(
    `/api/saved/items?${new URLSearchParams({
      ...(folder ? { folder } : {}),
      ...(recursive ? { recursive: "1" } : {}),
      ...(page.offset ? { offset: String(page.offset) } : {}),
      ...(page.limit ? { limit: String(page.limit) } : {}),
    }).toString()}`,
  );
/** folder id → how many of `ids` (reels) and `generationIds` (outputs) it already holds (the picker's "Already
*  here") */
export const readHolding = (ids: readonly string[], generationIds: readonly string[] = []) => {
  const q = new URLSearchParams({ ...(ids.length ? { items: ids.slice(0, 200).join(",") } : {}), ...(generationIds.length ? { generations: generationIds.slice(0, 200).join(",") } : {}) });
  return call<{ holding?: Record<string, number> }>(`/api/saved/folders?${q.toString()}`).then((b) => b.holding ?? {});
};

// ── the writes (each re-reads the tree) ──
/** a delete's answer, after offering its Undo */
const undoable = <T,>(v: T): T => (offerUndo(v), v);
const after = <T,>(p: Promise<T>): Promise<T> => p.then((v) => (void refreshSavedTree(), v));

// SV2 (2026-12-03): the outputs (generation rows) a save, move or remove just changed — every saved-marks reader
// (useSavedMarks: the Feed's tiles, the Studio's tries) reads their marks again, whichever part of the page saved them
const outputListeners = new Set<(rows: readonly string[]) => void>();
/** listen for outputs whose folders changed; returns the unsubscribe */
export function onOutputsChanged(fn: (rows: readonly string[]) => void): () => void {
  outputListeners.add(fn);
  return () => void outputListeners.delete(fn);
}
const touched =
  (rows: readonly string[]) =>
  <T,>(v: T): T => {
    if (rows.length) outputListeners.forEach((fn) => fn(rows));
    return v;
  };

export const createSavedFolder = (name: string, parentId: string | null) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "POST", body: JSON.stringify({ name, parent_id: parentId }) }));
export const renameSavedFolder = (id: string, name: string) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "PATCH", body: JSON.stringify({ id, name }) }));
export const moveSavedFolder = (id: string, parentId: string | null) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "PATCH", body: JSON.stringify({ id, parent_id: parentId }) }));
export const deleteSavedFolder = (id: string, force: boolean) =>
  after(call<{ folders: number; unsaved: number; trash?: string[] }>(`/api/saved/folders?id=${encodeURIComponent(id)}${force ? "&force=1" : ""}`, { method: "DELETE" }).then(undoable));

export type SaveResult = { folder: { id: string; path: string }; saved: number; already: number; missing: string[] };
export const saveToFolder = (folderId: string, ids: readonly string[], characterId: string | null) =>
  after(call<SaveResult>("/api/saved/items", { method: "POST", body: JSON.stringify({ folder_id: folderId, ids, character_id: characterId }) }));
/** the user's own outputs (generation row ids) into a folder — the pointer carries the row's own character */
export const saveOutputsToFolder = (folderId: string, rowIds: readonly string[]) =>
  after(call<SaveResult>("/api/saved/items", { method: "POST", body: JSON.stringify({ folder_id: folderId, generation_ids: rowIds }) })).then(touched(rowIds));
/** SS3: the Studio's outputs named by their files → their rows (the Save picker's outputs), how many files are no output
 *  of the account's, and the folder the picker starts on ("<her folder>/Generations", a path — maybe not there yet) */
export type OutputsFound = { rows: string[]; missing: number; home: string };
export const findSavedOutputs = (urls: readonly string[]) => call<OutputsFound>("/api/saved/outputs", { method: "POST", body: JSON.stringify({ urls }) });
/** the two lists of a move / a remove (`generationIds` = outputs; a list left out when empty) */
const targets = (ids: readonly string[], generationIds: readonly string[]) => ({ ...(ids.length || !generationIds.length ? { ids } : {}), ...(generationIds.length ? { generation_ids: generationIds } : {}) });
export const moveSavedItems = (from: string, to: string, ids: readonly string[], generationIds: readonly string[] = []) =>
  after(call<{ moved: number; already: number; folder: { id: string; path: string } }>("/api/saved/items", { method: "PATCH", body: JSON.stringify({ from, to, ...targets(ids, generationIds) }) })).then(touched(generationIds));
export const unsaveItems = (folderId: string | null, ids: readonly string[], generationIds: readonly string[] = []) =>
  after(call<{ removed: number; trash?: string[] }>("/api/saved/items", { method: "DELETE", body: JSON.stringify({ folder_id: folderId, ...targets(ids, generationIds) }) }).then(undoable)).then(touched(generationIds));

// ── Trash: nothing is deleted; each re-reads the tree's count once a reader has the tree (the Feed alone does not
// read it) ──
const afterTrash = <T,>(p: Promise<T>): Promise<T> => p.then((v) => (state.folders !== null && void refreshSavedTree(), v));
export type TrashRowView = GenRow & { trashed_at: string | null };
/** the owner's Trash, newest trashed first; ready false = the Trash migration is missing (nothing in it) */
export const readTrash = () => call<{ rows: TrashRowView[]; total: number; ready: boolean }>("/api/saved/trash");
/** History's chip: the owner's trashed row ids; ready false = the Trash migration is missing */
export const readTrashedIds = () => call<{ ids: string[]; ready: boolean }>("/api/saved/trash?ids=1");
/** the Feed's Move {n} to Trash → { trashed, already, missing } */
export const moveToTrash = (ids: readonly string[]) =>
  afterTrash(call<{ trashed: number; already: number; missing: string[] }>("/api/saved/trash", { method: "POST", body: JSON.stringify({ ids }) }));
/** Trash's one verb */
export const restoreFromTrash = (ids: readonly string[]) =>
  afterTrash(call<{ restored: number; already: number; missing: string[] }>("/api/saved/trash/restore", { method: "POST", body: JSON.stringify({ ids }) }));
