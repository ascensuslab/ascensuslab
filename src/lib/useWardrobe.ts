"use client";

// useWardrobe(kind?, enabled = true) — the user's wardrobe library for a component (the finder,
// Bulk's Wan tab), the way the Studio reads the characters: once when `enabled` turns on, and
// again whenever the window gets focus back (a picture added in another tab shows up), plus
// refresh() after a change. `kind` = one kind, absent = both. A failed read keeps the items shown
// and says why in `error` ("run supabase/phase-ad-wardrobe.sql" before that migration is applied).

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchWardrobe, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";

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

  const refresh = useCallback(async () => {
    const my = ++seq.current;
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

  const setLocal = useCallback(
    (update: (items: WardrobeItem[]) => WardrobeItem[]) => {
      seq.current++;
      setGot((g) => (g && g.kind === kind ? { ...g, items: update(g.items) } : g));
    },
    [kind],
  );

  const mine = got && got.kind === kind ? got : null;
  return { items: mine?.items ?? NONE, loaded: !!mine, error: mine?.error ?? null, refresh, setLocal };
}
