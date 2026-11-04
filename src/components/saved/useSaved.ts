"use client";

// Saved — the client's reads and writes (slice SV1, 2026-10-19; docs/SAVED.md). One module store for the folder tree,
// shared by the Saved tab, the Save to… picker (Trending's lightbox and set bar, the Saved tab's) and the clip pickers:
// a change anywhere re-reads it once and every reader sees it. The writes are the routes' (/api/saved/*); nothing here
// spends — a save is a pointer.
// SO1 (2026-10-28): a save may point at one of the user's own outputs (a generations row): `saveOutputsToFolder`, the
// moves / removes take `generationIds`, the holding read asks `generations=`, the list answers `outputs`, the tree
// counts `outputs` too.
// LT1 (2026-11-04): the list reads a PAGE (`readSavedList`'s offset / limit — the Saved tab loads more on scroll).

import { useEffect, useState } from "react";
import type { SavedFolderNode, SavedPageAnswer } from "@/lib/saved/model";
import type { GenRow } from "@/lib/jobs";

/** AR5: the Trash row (last in the tree): how many outputs are in Trash; ready false = phase-bk not applied yet */
export type TrashState = { count: number; ready: boolean };

export type TreeState = {
  folders: SavedFolderNode[] | null;
  reels: number;
  /** SO1: the distinct outputs saved across the tree (none in Trash) */
  outputs: number;
  folderCount: number;
  /** "Saved is being set up" (the tables are not there yet — the routes' 503 { setup: true }) */
  setup: boolean;
  error: string | null;
  /** AR5: the Trash row — shown always (before phase-bk: count 0, ready false) */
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

// ── the reads ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** LT1 (2026-11-04): one page — `offset` / `limit` as the route cut them, `has_more`, each list's whole size (model's
 *  SavedPageAnswer; the Saved tab joins the pages with appendSavedPage) */
export type ListAnswer = SavedPageAnswer & { folder: { id: string; path: string } | null; recursive: boolean };
/** a page of a folder's list (LT1: absent `offset` = 0, absent `limit` = the route's LIST_PAGE); the filters and the sort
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
/** folder id → how many of `ids` (reels) and `generationIds` (SO1: outputs) it already holds (the picker's "Already
 *  here") */
export const readHolding = (ids: readonly string[], generationIds: readonly string[] = []) => {
  const q = new URLSearchParams({ ...(ids.length ? { items: ids.slice(0, 200).join(",") } : {}), ...(generationIds.length ? { generations: generationIds.slice(0, 200).join(",") } : {}) });
  return call<{ holding?: Record<string, number> }>(`/api/saved/folders?${q.toString()}`).then((b) => b.holding ?? {});
};

// ── the writes (each re-reads the tree) ──────────────────────────────────────────────────────────────────────────────
const after = <T,>(p: Promise<T>): Promise<T> => p.then((v) => (void refreshSavedTree(), v));

export const createSavedFolder = (name: string, parentId: string | null) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "POST", body: JSON.stringify({ name, parent_id: parentId }) }));
export const renameSavedFolder = (id: string, name: string) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "PATCH", body: JSON.stringify({ id, name }) }));
export const moveSavedFolder = (id: string, parentId: string | null) =>
  after(call<{ id: string; path: string }>("/api/saved/folders", { method: "PATCH", body: JSON.stringify({ id, parent_id: parentId }) }));
export const deleteSavedFolder = (id: string, force: boolean) =>
  after(call<{ folders: number; unsaved: number }>(`/api/saved/folders?id=${encodeURIComponent(id)}${force ? "&force=1" : ""}`, { method: "DELETE" }));

export type SaveResult = { folder: { id: string; path: string }; saved: number; already: number; missing: string[] };
export const saveToFolder = (folderId: string, ids: readonly string[], characterId: string | null) =>
  after(call<SaveResult>("/api/saved/items", { method: "POST", body: JSON.stringify({ folder_id: folderId, ids, character_id: characterId }) }));
/** SO1: the user's own outputs (generation row ids) into a folder — the pointer carries the row's own character */
export const saveOutputsToFolder = (folderId: string, rowIds: readonly string[]) =>
  after(call<SaveResult>("/api/saved/items", { method: "POST", body: JSON.stringify({ folder_id: folderId, generation_ids: rowIds }) }));
/** the two lists of a move / a remove (SO1: `generationIds` = outputs; a list left out when empty) */
const targets = (ids: readonly string[], generationIds: readonly string[]) => ({ ...(ids.length || !generationIds.length ? { ids } : {}), ...(generationIds.length ? { generation_ids: generationIds } : {}) });
export const moveSavedItems = (from: string, to: string, ids: readonly string[], generationIds: readonly string[] = []) =>
  after(call<{ moved: number; already: number; folder: { id: string; path: string } }>("/api/saved/items", { method: "PATCH", body: JSON.stringify({ from, to, ...targets(ids, generationIds) }) }));
export const unsaveItems = (folderId: string | null, ids: readonly string[], generationIds: readonly string[] = []) =>
  after(call<{ removed: number }>("/api/saved/items", { method: "DELETE", body: JSON.stringify({ folder_id: folderId, ...targets(ids, generationIds) }) }));

// ── Trash (AR5, 2026-10-24 — docs/SAVED.md "Trash (AR5)"): nothing is deleted; each re-reads the tree's count once a
// reader has the tree (the Feed alone does not read it) ──────────────────────────────────────────────────────────────
const afterTrash = <T,>(p: Promise<T>): Promise<T> => p.then((v) => (state.folders !== null && void refreshSavedTree(), v));
export type TrashRowView = GenRow & { trashed_at: string | null };
/** the owner's Trash, newest trashed first; ready false = phase-bk not applied (nothing in it) */
export const readTrash = () => call<{ rows: TrashRowView[]; total: number; ready: boolean }>("/api/saved/trash");
/** History's chip: the owner's trashed row ids; ready false = phase-bk not applied */
export const readTrashedIds = () => call<{ ids: string[]; ready: boolean }>("/api/saved/trash?ids=1");
/** the Feed's Move {n} to Trash → { trashed, already, missing } */
export const moveToTrash = (ids: readonly string[]) =>
  afterTrash(call<{ trashed: number; already: number; missing: string[] }>("/api/saved/trash", { method: "POST", body: JSON.stringify({ ids }) }));
/** Trash's one verb */
export const restoreFromTrash = (ids: readonly string[]) =>
  afterTrash(call<{ restored: number; already: number; missing: string[] }>("/api/saved/trash/restore", { method: "POST", body: JSON.stringify({ ids }) }));
