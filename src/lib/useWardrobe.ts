"use client";

// useWardrobe(kind?, enabled = true) — the user's wardrobe library for a component (the finder,
// Bulk's Wan tab), the way the Studio reads the characters: once when `enabled` turns on, and
// again whenever the window gets focus back (a picture added in another tab shows up), plus
// refresh() after a change. `kind` = one kind, absent = both. A failed read keeps the items shown
// and says why in `error` ("run supabase/phase-ad-wardrobe.sql" before that migration is applied).
// Instant (2026-10-06, docs/INSTANT.md §1 rule 5): fetchWardrobe() answers from the client cache, so a
// read may answer the last list at once and read it again behind — the hook listens to the cache and
// shows that re-read when it lands (unless a setLocal is showing: it stays until the next refresh()).

import { useCallback, useEffect, useRef, useState } from "react";
import { peek, subscribe } from "@/lib/clientCache";
import { fetchWardrobe, wardrobeCacheKey, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";

export type WardrobeState = {
  /** as stored — order them with itemsIn / folderTree (src/lib/wardrobe.ts) */
  items: WardrobeItem[];
  /** a read of this kind has finished (it may have failed: see error) */
  loaded: boolean;
  error: string | null;
  /** read again now; resolves when done (a failure lands in `error`, it never throws) */
  refresh: () => Promise<void>;
  /** an optimistic local change (a reorder): the shown items become update(items) until the next
   *  read; a read under way is dropped, so it can't bring the old order back */
  setLocal: (update: (items: WardrobeItem[]) => WardrobeItem[]) => void;
};

const NONE: WardrobeItem[] = [];

export function useWardrobe(kind?: WardrobeKind, enabled = true): WardrobeState {
  // what was read, and for which kind (a kind change never shows the other kind's items)
  const [got, setGot] = useState<{ kind: WardrobeKind | undefined; items: WardrobeItem[]; error: string | null } | null>(null);
  const seq = useRef(0); // the newest read wins
  const local = useRef(false); // a setLocal since the last refresh(): a re-read landing behind doesn't undo it

  const refresh = useCallback(async () => {
    const my = ++seq.current;
    local.current = false;
    try {
      const items = await fetchWardrobe(kind);
      if (my === seq.current) setGot({ kind, items, error: null });
    } catch (e) {
      if (my !== seq.current) return;
      const error = e instanceof Error ? e.message : String(e);
      setGot((g) => ({ kind, items: g && g.kind === kind ? g.items : NONE, error }));
    }
  }, [kind]);

  useEffect(() => {
    if (!enabled) return;
    let on = true;
    const load = () => {
      if (on) void refresh();
    };
    queueMicrotask(load);
    window.addEventListener("focus", load);
    return () => {
      on = false;
      window.removeEventListener("focus", load);
    };
  }, [enabled, refresh]);

  // A read of this kind landed in the cache — a background re-read, or another component's read: show it
  // (a read of ours still under way is then dropped: it can only bring the same list or an older one).
  useEffect(() => {
    if (!enabled) return;
    const key = wardrobeCacheKey(kind);
    return subscribe(key, () => {
      const items = peek<WardrobeItem[]>(key);
      if (!items || local.current) return;
      seq.current++;
      setGot({ kind, items: items.slice(), error: null });
    });
  }, [enabled, kind]);

  const setLocal = useCallback(
    (update: (items: WardrobeItem[]) => WardrobeItem[]) => {
      seq.current++;
      local.current = true;
      setGot((g) => (g && g.kind === kind ? { ...g, items: update(g.items) } : g));
    },
    [kind],
  );

  const mine = got && got.kind === kind ? got : null;
  return { items: mine?.items ?? NONE, loaded: !!mine, error: mine?.error ?? null, refresh, setLocal };
}
