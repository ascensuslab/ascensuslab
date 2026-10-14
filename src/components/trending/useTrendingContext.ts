"use client";

// Trending's context reads (slice U6, 2026-10-12 — round 7 CHANGES §9 "Data it needs"): our characters (id, name,
// avatar, agency names), and our done marks (source_marks, select-own RLS — supabase/phase-as-source-marks.sql). (The
// Profiles table's "Latest" reads went with the table — round 9 §6, the cards carry none.) All read-only; a failed read leaves its part
// empty (nothing resolves / nothing is recreated / no thumbs) — the page never breaks on it.

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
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
