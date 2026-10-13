"use client";

// Trending's context reads (slice U6, 2026-10-12 — round 7 CHANGES §9 "Data it needs"): our characters (id, name,
// avatar, agency names), our done marks (source_marks, select-own RLS — supabase/phase-as-source-marks.sql) and each
// followed profile's latest four reels (the Profiles table's "Latest"). All read-only; a failed read leaves its part
// empty (nothing resolves / nothing is recreated / no thumbs) — the page never breaks on it.

import { useEffect, useState, type RefObject } from "react";
import { createClient } from "@/lib/supabase/client";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import type { TrendingItem, TrendingListAnswer, TrendingProfile } from "@/lib/trending/types";
import { ourCharactersOf, type MarkLite, type OurCharacter } from "@/components/trending/trendingModel";

/** Our characters, as Trending shows them (the characters list through the client cache). */
export function useOurCharacters(): OurCharacter[] {
  const [chars, setChars] = useState<OurCharacter[]>([]);
  useEffect(() => {
    let on = true;
    fetchCharacters()
      .then((list) => {
        if (on) setChars(ourCharactersOf(list.map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c), agency_names: (c as { agency_names?: unknown }).agency_names }))));
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return chars;
}

/** Our done marks (every one of the user's; RLS keeps it to them). Re-read on window focus. */
export function useDoneMarks(): MarkLite[] {
  const [rows, setRows] = useState<MarkLite[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let on = true;
    void (async () => {
      try {
        const { data, error } = await createClient()
          .from("source_marks")
          .select("source_key, character_id, run_id, marked_at, handle, network")
          .order("marked_at", { ascending: false })
          .limit(5000);
        if (on && !error && Array.isArray(data)) setRows(data as MarkLite[]);
      } catch {
        // no marks to show
      }
    })();
    return () => {
      on = false;
    };
  }, [tick]);
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  }, []);
  return rows;
}

/** the latest four reels per profile, for this visit (module-level: the table re-opens instantly) */
const LATEST = new Map<string, Promise<TrendingItem[]>>();
/** two profiles at a time — the agency's per-profile reads are slow (one took past our 15 s once in the walk) */
const MAX_AT_ONCE = 2;
let running = 0;
const waiting: (() => void)[] = [];
const slot = () => new Promise<void>((go) => (running < MAX_AT_ONCE ? (running++, go()) : waiting.push(() => (running++, go()))));
const release = () => {
  running--;
  waiting.shift()?.();
};

/** A profile's newest four reels (GET /api/trending/profiles/[handle]/reels?limit=4), once per visit; [] on any failure. */
export function loadLatest(p: Pick<TrendingProfile, "handle" | "network">, withNetwork: boolean): Promise<TrendingItem[]> {
  const key = `${p.network}:${p.handle}`;
  let got = LATEST.get(key);
  if (!got) {
    got = (async () => {
      await slot();
      try {
        const res = await fetch(`/api/trending/profiles/${encodeURIComponent(p.handle)}/reels?limit=4${withNetwork ? `&network=${p.network}` : ""}`, { cache: "no-store" });
        const d = (await res.json().catch(() => null)) as TrendingListAnswer | null;
        return res.ok && d && Array.isArray(d.items) ? d.items.slice(0, 4) : [];
      } catch {
        return [];
      } finally {
        release();
      }
    })();
    LATEST.set(key, got);
  }
  return got;
}

/** The Latest cell's reels: asked once the cell is on screen (IntersectionObserver), never before. */
export function useLatestOf(p: TrendingProfile, withNetwork: boolean, ref: RefObject<HTMLElement | null>): TrendingItem[] {
  const [items, setItems] = useState<TrendingItem[]>([]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let live = true;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      void loadLatest(p, withNetwork).then((l) => live && setItems(l));
    });
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [p, withNetwork, ref]);
  return items;
}
