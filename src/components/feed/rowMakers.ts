"use client";

// Who made an output, read off its own row: generations.started_by. Since UF1 (2026-12-14) every row a run makes carries
// its run's maker (the trigger generations_set_started_by + the backfill — supabase/2026-12-14-uf1-generations-maker.sql);
// rows made before 2026-11-05 (the team's own logins) carry none. Read once per row for the page's life, TEAM MODE only,
// ≤ RUNS_READ_MAX ids a read, every hook on the page seeing every answer (one store).
// - The Feed (FeedNext useFeedRowStarters) asks for the rows no run stands for: its "By" reads the run first.
// - BY1 (2026-12-18 — the owner: "we dont see who made the reel in lightbox", a screenshot of Made from this's Side by
//   side): every other Lightbox of our outputs that was built without the Feed's `byOf` — Made from this (the ✦ use
//   badge, the Studio's Already made), All generations › By original, her page's Made with, ⌘K's opened id — asks for
//   all of theirs (useByOf) and draws the Feed's last Info row "By | daniel · 5 Nov" (docs/TEAM.md "Who did it").

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { RUNS_READ_MAX } from "@/lib/feedRunRows";
import { missingColumn, peopleNames, whoRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import type { FeedItem } from "./feedItems";

const makers = new Map<string, string>();
const asked = new Set<string>();
/** false once the database answered that generations.started_by is not there (the page's life) */
let column = true;
const NONE: ReadonlyMap<string, string> = new Map();
let shown: ReadonlyMap<string, string> = NONE;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
const current = () => shown;
const serverSnap = () => NONE;

async function readMakers(ids: readonly string[]): Promise<void> {
  const todo = ids.filter((id) => !asked.has(id));
  if (!todo.length || !column) return;
  todo.forEach((id) => asked.add(id));
  let found = false;
  let i = 0;
  try {
    for (; i < todo.length; i += RUNS_READ_MAX) {
      const { data, error } = await createClient().from("generations").select("id, started_by").in("id", todo.slice(i, i + RUNS_READ_MAX)).not("started_by", "is", null);
      if (error) {
        if (missingColumn(error, "started_by")) column = false;
        break;
      }
      for (const r of (data ?? []) as { id: string; started_by: string | null }[]) {
        if (typeof r.started_by === "string" && r.started_by) {
          makers.set(r.id, r.started_by);
          found = true;
        }
      }
    }
  } catch {
    // a failed read: un-marked below
  }
  // the ids whose read failed (that batch and every one after it) are asked again on the next pass
  todo.slice(i).forEach((id) => asked.delete(id));
  if (!found) return;
  shown = new Map(makers);
  subs.forEach((f) => f());
}

/** these generations rows (ids) → who made each, as far as read (only the rows that carry one); `on` = team mode (an
 *  individual account reads nothing) */
export function useRowMakers(ids: readonly string[], on: boolean): ReadonlyMap<string, string> {
  const snap = useSyncExternalStore(subscribe, current, serverSnap);
  const want = on ? [...new Set(ids.filter((id) => !asked.has(id)))].sort().join(",") : "";
  useEffect(() => {
    if (want) void readMakers(want.split(","));
  }, [want]);
  return snap;
}

/** BY1: the Lightbox's "By" value of these outputs ("daniel · 5 Nov": the row's maker, the row's day) for
 *  lightboxItemsOf's `byOf` — undefined on an individual account (no row, nothing read) */
export function useByOf(items: readonly FeedItem[]): ((it: FeedItem) => string | null) | undefined {
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const ids = useMemo(() => items.flatMap((it) => (it.status === "done" && it.job.dbId ? [it.job.dbId] : [])), [items]);
  const found = useRowMakers(ids, team.mode);
  return useMemo(() => {
    if (!team.mode) return undefined;
    return (it: FeedItem) => {
      const by = it.job.dbId ? found.get(it.job.dbId) : undefined;
      const at = Number.isFinite(it.job.startedAt) && it.job.startedAt > 0 ? new Date(it.job.startedAt).toISOString() : null;
      return whoRowOf(true, by, people, at);
    };
  }, [team.mode, found, people]);
}
