"use client";

// A page's tries: the user's runs the Studio page or the Edit page started (workflow_runs with params.source "studio"
// and params.studio set — the old Studio's runs have no params.studio; the Edit page's stamp says page "edit"), the
// newest first, plus the ones sent on this visit before their row is read. Each try's picture or video comes from useTries (Blueprints' reader: the run's row).
// BK1 (2026-12-01, the owner asked whether he can always come back to an unfinished try; a bulk press fills the first
// page fast): the strip pages further back — `older()` reads the next LIMIT runs before the oldest read (a keyset on
// created_at, the same query), `more` = there may be older ones; a run opened by its id (?open=) is put in the strip
// (`open`) even when it is older than what was read, so its step view and buttons show.
// CB2 (2026-12-01): a Carousel try is one builtin:carousel run (params.studio.model "custom:carousel", no swap part); a
// CB1 run (the same model WITH a swap stamp: one Character swap per slide) reads as the Character swap try it is.
// SS1 (2026-12-02): one session's tries — the runs stamped with it (the first session: + the ones from before sessions);
// a try sent on this visit belongs to the session open when it was sent; nothing is read until the sessions are.
// CL1 (2026-12-04): a cleared session reads only the runs made after its clear, whatever their state.
// SR2 (2026-12-06): a try taken out of the session by hand (its `out`) is left out here, at once (no new read); one take
// of a Character swap run taken out is left out where the strip makes its tiles (StudioPlay).
// TPR1 (2026-12-06): a try also carries its stamp's `edited` and `basedOn` (and its prompt) — the template reading rules
// (lib/studio/templatePrompts.ts) count it for its template only when it was not edited from it.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { outOfStrip, shownInSession, unvisited, type SessionFilter } from "@/lib/studio/session";
import { selectTries, stripKeyOf, type NewTry, type StudioTry, type TriesPage } from "@/lib/studio/stripRead";
import { takeStrip } from "./openPrimed";
import { useOpenEpoch } from "./useOpenEpoch";

// OP9 A2: the strip's read lives in lib/studio/stripRead.ts (the server's open read runs the same one)
export { stampRefsOf, triesOfRows, tryOfRun, type NewTry, type StudioTry, type TriesPage } from "@/lib/studio/stripRead";

/** `session`: the session's tries; null = every try (the sessions were not read); "waiting" = nothing read yet */
/** `actor` = the signed-in person: a try sent on this visit is theirs (SS1e) */
export function useStudioRuns(page: TriesPage, session: SessionFilter | null | "waiting", actor?: string): {
  tries: StudioTry[];
  loaded: boolean;
  add: (t: NewTry) => void;
  drop: (id: string) => void;
  /** OP9 A1: a Remove pressed after an open — the opened try's keys it names are no longer overlooked */
  unvisit: (keys: readonly string[]) => void;
  /** BK1: older ones may be there (the last page read was full) */
  more: boolean;
  /** BK1: reading the next page now */
  reading: boolean;
  older: () => void;
} {
  const [local, setLocal] = useState<StudioTry[]>([]);
  /** what was read, for the session it was read for (a switch shows nothing until its own are read) */
  const [got, setGot] = useState<{ key: string; tries: StudioTry[]; oldest: string | null; full: boolean } | null>(null);
  const [reading, setReading] = useState(false);
  const waiting = session === "waiting";
  const filter = waiting ? null : session;
  const sid = filter?.id ?? null;
  const earlier = filter?.earlier ?? false;
  const cleared = filter?.cleared;
  const mergedKey = filter?.mergedIds?.join(",") ?? "";
  const mergedIds = useMemo(() => (mergedKey ? mergedKey.split(",") : undefined), [mergedKey]);
  const key = waiting ? null : stripKeyOf(page, sid ? { id: sid, earlier, cleared, mergedIds } : null);
  const mineGot = got && got.key === key ? got : null;
  const read = useMemo(() => mineGot?.tries ?? [], [mineGot]);
  const loaded = !!mineGot;
  // OP9 (vi): a fresh open answer replacing a kept one moves the epoch: the first page is taken (or read) again and
  // replaces what was shown — the kept page stays on screen until then
  const epoch = useOpenEpoch();
  useEffect(() => {
    if (!key) return;
    let live = true;
    // OP9 A2: the first page as the open read brought it (same query, same key), else read here
    const primed = takeStrip(key);
    (primed ? Promise.resolve(primed) : selectTries(createClient(), page, null, sid ? { id: sid, earlier, cleared, mergedIds } : null))
      .then((p) => live && setGot({ key, ...p }))
      .catch(() => live && setGot({ key, tries: [], oldest: null, full: false }));
    return () => {
      live = false;
    };
  }, [key, page, sid, earlier, cleared, mergedIds, epoch]);
  const older = useCallback(() => {
    if (reading || !key || !mineGot?.full || !mineGot.oldest) return;
    const from = mineGot.oldest;
    setReading(true);
    selectTries(createClient(), page, from, sid ? { id: sid, earlier, cleared, mergedIds } : null)
      .then((p) => setGot((g) => (g && g.key === key ? { key, tries: [...g.tries, ...p.tries], oldest: p.oldest ?? from, full: p.full } : g)))
      .catch(() => {})
      .finally(() => setReading(false));
  }, [page, reading, key, mineGot, sid, earlier, cleared, mergedIds]);
  /** a try sent now belongs to the session open (a run opened by its id is shown in it for this visit); `at` = now
   *  unless given (stamped here, at the press, never during render) */
  const add = useCallback((t: NewTry) => {
    const at = t.at ?? Date.now();
    setLocal((l) => [{ ...t, at, session: t.session ?? sid, ...(actor && !t.by ? { by: actor } : {}) }, ...l]);
  }, [sid, actor]);
  /** a press the server refused made no run: its try goes (it would wait as "generating" forever) */
  const drop = useCallback((id: string) => setLocal((l) => l.filter((t) => t.id !== id)), []);
  const unvisit = useCallback((keys: readonly string[]) => setLocal((l) => l.map((t) => (t.visit ? { ...t, visit: unvisited(t.visit, keys) } : t))), []);
  const tries = useMemo(() => {
    const seen = new Set<string>();
    const mine = filter ? local.filter((t) => shownInSession(t, filter)) : local;
    return [...mine, ...read].filter((t) => (seen.has(t.id) || outOfStrip(filter, t) ? false : (seen.add(t.id), true))).sort((a, b) => b.at - a.at);
  }, [local, read, filter]);
  return { tries, loaded, add, drop, unvisit, more: !!mineGot?.full, reading, older };
}
