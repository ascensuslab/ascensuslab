"use client";

// The user's favourite models, client side (docs/MODELS.md "Favourites + Others"). One store for the page's life,
// shared by the Playground (the ★ on a tile and on the model page, the Favourites section), the Workflows model picker
// and the Studio's model switch: GET /api/models/favourites once (re-read after a minute), a ★ is optimistic (PUT /
// DELETE, put back when the route refuses). Without the table (supabase/phase-bj-model-favourites.sql) the route
// answers { available: false }: the lists keep their order without favourites and a ★ says "Favourites aren't
// available yet" — nothing changes, nothing throws.
// Per-viewer UI state lives on the server (the user's own rows), never in localStorage.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { toast } from "@/components/ui/feedback";
import { FAV_WORDS } from "@/lib/models/favourites";
import { MODEL_FAVOURITES_URL, dropPlaygroundEarly, isFavouritesAnswer, takePlaygroundEarly } from "@/lib/early/playgroundEarly";

export type FavState = { ids: readonly string[] | null; available: boolean | null };
const NONE: FavState = { ids: null, available: null };
const TTL_MS = 60_000;
const FAV_URL = MODEL_FAVOURITES_URL;

let state: FavState = NONE;
let readAt = 0;
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const put = (next: FavState) => {
  state = next;
  for (const l of [...listeners]) l();
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

type Answer = { ok?: boolean; available?: boolean; ids?: unknown; error?: string; detail?: string };
const idsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

/** read the list (once a minute at most; `force` = now). A failed read keeps what was there. PG-G1: the first read
 *  takes the Playground document's early read when there is a clean one (lib/early/playgroundEarly.ts) */
export function loadFavourites(force = false): Promise<void> {
  if (!force && state.available !== null && Date.now() - readAt < TTL_MS) return Promise.resolve();
  if (reading) return reading;
  reading = (async () => {
    try {
      const early = takePlaygroundEarly("favourites");
      const pre = early ? await early.catch(() => null) : null;
      let body: Answer | null = isFavouritesAnswer(pre) ? (pre as Answer) : null;
      if (!body) {
        const res = await fetch(FAV_URL, { cache: "no-store" });
        body = (await res.json().catch(() => null)) as Answer | null;
        if (!res.ok || !body) return;
      }
      readAt = Date.now();
      put(body.available === true ? { ids: idsOf(body.ids), available: true } : { ids: [], available: false });
    } catch {
      // offline / the route down: the lists stay as they are
    } finally {
      reading = null;
    }
  })();
  return reading;
}

const unavailable = () => toast({ kind: "ok", title: FAV_WORDS.unavailable, detail: FAV_WORDS.unavailableDetail });

/** ★ / un-★ one model (a catalog id, or an app model's "worker:…" / "llm:…"). Optimistic; put back on a refusal. */
export async function toggleFavourite(id: string): Promise<void> {
  dropPlaygroundEarly(["favourites"]); // PG-G1: a star never meets the document's early list after it
  if (state.available === null) await loadFavourites(true);
  if (state.available !== true) return unavailable();
  const before = state.ids ?? [];
  const on = before.includes(id);
  put({ ids: on ? before.filter((x) => x !== id) : [...before, id], available: true });
  let res: Response | null = null;
  let body: Answer | null = null;
  try {
    res = on
      ? await fetch(`${FAV_URL}?model=${encodeURIComponent(id)}`, { method: "DELETE" })
      : await fetch(FAV_URL, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: id }) });
    body = (await res.json().catch(() => null)) as Answer | null;
  } catch {
    res = null;
  }
  if (res?.ok && body?.available === false) {
    put({ ids: [], available: false });
    return unavailable();
  }
  if (!res?.ok || !body?.ok) {
    // keep any star that landed since; put this one back
    const now = state.ids ?? [];
    put({ ids: on ? (now.includes(id) ? now : [...now, id]) : now.filter((x) => x !== id), available: true });
    toast({ title: "Not saved", detail: body?.error ?? "The favourite could not be saved — try again." });
    return;
  }
  readAt = Date.now();
  put({ ids: idsOf(body.ids), available: true });
}

/** the favourites (null until read; [] when not available yet) + the ★ */
export function useModelFavourites(): { ids: readonly string[] | null; available: boolean | null; isFav: (id: string) => boolean; toggle: (id: string) => void } {
  const s = useSyncExternalStore(subscribe, () => state, () => NONE);
  useEffect(() => {
    void loadFavourites();
  }, []);
  const ids = s.ids;
  const isFav = useCallback((id: string) => !!ids?.includes(id), [ids]);
  const toggle = useCallback((id: string) => void toggleFavourite(id), []);
  return { ids, available: s.available, isFav, toggle };
}
