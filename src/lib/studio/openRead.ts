// The Studio's open in one read (OP9 A2, 2026-12-08). The page used to wait for three reads one after the other: the
// sessions (/api/studio/sessions), then the open session's strip page (workflow_runs, from the browser), then its tries'
// states (generations + workflow_runs, from the browser) — each browser read with its own CORS preflight, and the run-id
// read walking the whole account under row security (rls-runid-scan). Here the server does the same three with the
// service role, scoped to the account in code (team mode: the data owner — the route's requireActiveUser), and answers
// once. The same query and mapping as the browser's (lib/studio/stripRead.ts selectTries, blueprints/triesView.ts
// readTryViews), so the page shows what it would have read itself. SERVER ONLY (the route hands in the admin client).

import type { SupabaseClient } from "@supabase/supabase-js";
import { listSessions } from "@/lib/studio/sessions";
import { filterOfSession, openOf, type StudioScope, type StudioSession } from "@/lib/studio/session";
import { plainTryIds, selectTries, stripKeyOf, type StripPage } from "@/lib/studio/stripRead";
import { readTryViews, type TryView } from "@/components/blueprints/triesView";

/** the answer: the sessions (as /api/studio/sessions); the open one's first strip page under its key; the states of its
 *  model tries (`viewIds` = the ids read, a missing state = no row yet). A strip or states read that failed leaves them
 *  out: the page reads them itself, as before. */
export type StudioOpen = { sessions: StudioSession[]; stripKey?: string; strip?: StripPage; viewIds?: string[]; views?: Record<string, TryView> };

/** OP9 (2026-12-08): where the open's time goes on the server, ms per part (sent as Server-Timing so a walk sees it) */
export type OpenTimings = Partial<Record<"gate" | "sessions" | "strip" | "states", number>>;
/** the Server-Timing header's value: `name;dur=ms` per part measured, in order. Pure. */
export const serverTimingOf = (t: OpenTimings): string =>
  (["gate", "sessions", "strip", "states"] as const)
    .filter((k) => typeof t[k] === "number" && Number.isFinite(t[k]))
    .map((k) => `${k};dur=${Math.round(t[k]! * 10) / 10}`)
    .join(", ");

export async function readStudioOpen(admin: SupabaseClient, account: string, studio: StudioScope, kept: string | null, timings: OpenTimings = {}, now: () => number = () => performance.now()): Promise<StudioOpen> {
  if (!account) throw new Error("readStudioOpen: no account");
  let t0 = now();
  const lap = (k: keyof OpenTimings) => {
    const t = now();
    timings[k] = t - t0;
    t0 = t;
  };
  const sessions = await listSessions(admin, account, studio);
  lap("sessions");
  const open = openOf(sessions, kept);
  if (!open) return { sessions };
  const filter = filterOfSession(open);
  try {
    const strip = await selectTries(admin, "studio", null, filter, account);
    lap("strip");
    const viewIds = plainTryIds(strip.tries.filter((t) => !filter.out?.includes(t.id)));
    const views = await readTryViews(admin, viewIds, account);
    lap("states");
    return { sessions, stripKey: stripKeyOf("studio", filter), strip, viewIds, views };
  } catch (e) {
    // the page reads the strip and the states itself (the slow path): said in the logs, so a read that fails on every
    // open is seen
    console.error(`studio open read: ${e instanceof Error ? e.message : String(e)}`);
    return { sessions };
  }
}
