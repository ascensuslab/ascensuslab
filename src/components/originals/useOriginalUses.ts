"use client";

// OG1 (2026-12-03): the account's uses of Trending originals, for the tiles' badges (Trending Hub, the Studio's Trending and
// Saved, the Saved page) and All generations' "By original" view. One store per page load: every top-level run that names
// an original (params.originals — lib/originals.ts), read once, again on a return to the tab (at most every 30 s), and
// kept live by the runs' Realtime (a run sent from the Studio counts on its tile at once). Call the hook once per grid,
// not per tile. It says WHICH runs; how many outputs they made, what the badges show, is outputCounts.ts (AM2).

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { noteRun, refreshCounts } from "./outputCounts";
import { readItems } from "./readItems";
import { NO_USES, USES_MAX_ROWS, USES_PAGE, idsWithoutPost, segId, usesOf, type OriginalUses, type UseRow } from "@/lib/originals";
import { postKeyOfItem } from "@/lib/trending/postKey";

// at most USES_MAX_ROWS runs are read (newest first); new runs stream in live via Realtime below
const PAGE = USES_PAGE;
const MAX_ROWS = USES_MAX_ROWS;
const FRESH_MS = 5 * 60_000;

const rows = new Map<string, UseRow>();
/** UB1: the post keys of the used ids that carry none (Telegram pushes), by stored id — read once a page load */
const posts = new Map<string, string | null>();
let uses: OriginalUses = NO_USES;
let readAt = 0;
let reading: Promise<void> | null = null;
let finding = false;
const listeners = new Set<() => void>();
const changed = () => {
  uses = usesOf([...rows.values()], posts);
  for (const l of listeners) l();
  findPosts();
};

/** UB1: the posts of the ids that carry none, from their items (GET /api/originals, the "By original" view's read), so
 *  the same reel's tile in a profile's library or All content counts the runs made from its Trending-tab copy. An id the
 *  answer leaves out has no post (gone); a failed read leaves its ids to the next read of the uses. */
function findPosts(): void {
  if (finding) return;
  const ids = idsWithoutPost(rows.values(), posts);
  if (!ids.length) return;
  finding = true;
  void readItems(ids)
    .then(({ items, error }) => {
      for (const id of ids) {
        const it = items.get(segId(id));
        if (it) posts.set(segId(id), postKeyOfItem(it));
        else if (!error) posts.set(segId(id), null);
      }
      if (error) console.warn("originals: the posts could not be read", error);
    })
    .catch((e: unknown) => console.warn("originals: the posts could not be read", e instanceof Error ? e.message : e))
    .finally(() => {
      finding = false;
      // what was found counts at once; ids heard while it read are asked next (changed calls back here)
      if (ids.some((id) => posts.has(segId(id)))) changed();
    });
}

async function readAll(): Promise<void> {
  const sb = createClient();
  const got: UseRow[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await sb
      .from("workflow_runs")
      .select("id, created_at, originals:params->originals, character:params->>characterId")
      .not("params->originals", "is", null)
      .is("parent_run_id", null)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as { id: string; created_at: string; originals: unknown; character: string | null }[];
    for (const r of page) got.push({ id: r.id, at: r.created_at, originals: r.originals, character: r.character });
    if (page.length < PAGE) break;
  }
  rows.clear();
  for (const r of got) rows.set(r.id, r);
  readAt = Date.now();
  changed();
}

/** read again unless a read is under way or the last one is fresh */
function refresh(force = false): void {
  if (reading || (!force && Date.now() - readAt < FRESH_MS)) return;
  reading = readAll()
    .catch((e: unknown) => console.warn("originals: the uses could not be read", e instanceof Error ? e.message : e))
    .finally(() => {
      reading = null;
    });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => uses;
/** FL1: the account's uses were read (until then "never used" says nothing). Read beside useOriginalUses' answer, which
 *  changes when the read ends. */
export const originalUsesRead = (): boolean => readAt > 0;
const serverSnapshot = () => NO_USES;

type RunEvent = { id: string; status?: string; created_at?: string; parent_run_id?: string | null; params?: { originals?: unknown; characterId?: unknown } | null };

/** the uses (empty until read) */
export function useOriginalUses(): OriginalUses {
  const u = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  useEffect(() => {
    refresh();
    const onFocus = () => {
      if (document.visibilityState !== "visible") return;
      refresh();
      refreshCounts();
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  // a new run that names an original counts at once; a run that ends has its outputs counted again (AM2)
  useUserRowsChannel<RunEvent>(
    "workflow_runs",
    "originals",
    (r) => {
      const o = r.params?.originals;
      const fresh = !r.parent_run_id && Array.isArray(o) && !rows.has(r.id);
      noteRun(r, fresh);
      if (!fresh) return;
      const character = typeof r.params?.characterId === "string" ? r.params.characterId : null;
      rows.set(r.id, { id: r.id, at: r.created_at ?? new Date().toISOString(), originals: o, character });
      changed();
    },
    () => {},
  );
  return u;
}
