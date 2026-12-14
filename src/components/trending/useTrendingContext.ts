"use client";

// Trending's context reads: our characters (id, name, avatar, agency names) and our done marks (source_marks, select-own
// RLS). Read-only; a failed read leaves its part empty — the page never breaks on it.

import { useEffect, useState } from "react";
import { useFocusRefresh } from "@/components/trending/useFocusRefresh";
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

/** Our done marks (every one of the user's; RLS keeps it to them). Re-read on a return to the tab (useFocusRefresh). */
export const useDoneMarks = (): MarkLite[] => useDoneMarksRead().marks;
/** FL1: the marks, and whether they were read (until then no mark says nothing: Saved's Remade filter waits) */
export function useDoneMarksRead(): { marks: MarkLite[]; read: boolean } {
  const [rows, setRows] = useState<MarkLite[]>([]);
  const [read, setRead] = useState(false);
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
        // (unchanged marks keep the array — the grid's rows key on it)
        if (!on || error || !Array.isArray(data)) return;
        setRows((was) => (JSON.stringify(was) === JSON.stringify(data) ? was : (data as MarkLite[])));
        setRead(true);
      } catch {
        // no marks to show
      }
    })();
    return () => {
      on = false;
    };
  }, [tick]);
  useFocusRefresh(() => setTick((t) => t + 1));
  return { marks: rows, read };
}
