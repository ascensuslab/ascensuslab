"use client";

// Saved — the client's reads and writes (slice SV1, 2026-10-19; docs/SAVED.md). One module store for the folder tree,
// shared by the Saved tab, the Save to… picker (Trending's lightbox and set bar, the Saved tab's) and the clip pickers:
// a change anywhere re-reads it once and every reader sees it. The writes are the routes' (/api/saved/*); nothing here
// spends — a save is a pointer.

import { useEffect, useState } from "react";
import type { SavedEntry, SavedFolderNode } from "@/lib/saved/model";

export type TreeState = {
  folders: SavedFolderNode[] | null;
  reels: number;
  folderCount: number;
  /** "Saved is being set up" (the tables are not there yet — the routes' 503 { setup: true }) */
  setup: boolean;
  error: string | null;
};

let state: TreeState = { folders: null, reels: 0, folderCount: 0, setup: false, error: null };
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
  inflight = call<{ folders: SavedFolderNode[]; reels: number; folder_count: number }>("/api/saved/folders")
    .then((b) => {
      state = { folders: b.folders, reels: b.reels, folderCount: b.folder_count, setup: false, error: null };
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
export type ListAnswer = { folder: { id: string; path: string } | null; recursive: boolean; entries: SavedEntry[]; total: number };
export const readSavedList = (folder: string | null, recursive: boolean) =>
  call<ListAnswer>(`/api/saved/items?${new URLSearchParams({ ...(folder ? { folder } : {}), ...(recursive ? { recursive: "1" } : {}) }).toString()}`);
/** folder id → how many of `ids` it already holds (the picker's "Already here") */
export const readHolding = (ids: readonly string[]) =>
  call<{ holding?: Record<string, number> }>(`/api/saved/folders?items=${encodeURIComponent(ids.slice(0, 200).join(","))}`).then((b) => b.holding ?? {});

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
export const moveSavedItems = (from: string, to: string, ids: readonly string[]) =>
  after(call<{ moved: number; already: number; folder: { id: string; path: string } }>("/api/saved/items", { method: "PATCH", body: JSON.stringify({ from, to, ids }) }));
export const unsaveItems = (folderId: string | null, ids: readonly string[]) =>
  after(call<{ removed: number }>("/api/saved/items", { method: "DELETE", body: JSON.stringify({ folder_id: folderId, ids }) }));
