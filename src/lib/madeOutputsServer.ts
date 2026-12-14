// AM2 (2026-12-14): the finished outputs of some runs, read on the server — the ✦ badges' count (POST /api/originals) and
// AM1's line (studio/alreadyMadeServer.ts). What counts: lib/madeOutputs.ts. SERVER ONLY (the service-role client, every
// read scoped by the account). For each 100 runs: their rows (generations_user_run_id_idx) beside their batches' children
// (workflow_runs_parent_idx), then the children's rows. A read that fills a page is read on (a count cut short is wrong).

import type { SupabaseClient } from "@supabase/supabase-js";
import { IDS_PER_READ, OUT_COLS, allRowsOf, outputsOfRow, shownRows, tallyOf, type OutRow } from "./madeOutputs";

/** reads under way at once for one count */
const AT_ONCE = 4;

export const chunks = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));
/** `fn` over each part, AT_ONCE at a time */
async function inTurns<T, R>(parts: readonly T[], fn: (part: T) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (const group of chunks(parts, AT_ONCE)) out.push(...(await Promise.all(group.map(fn))).flat());
  return out;
}

/** the outputs' rows of `runs` and of their batches' children; `parentOf` = a child → its batch */
export async function readOutputs(admin: SupabaseClient, accountId: string, runs: readonly string[]): Promise<{ rows: { id: string; run: string; n: number }[]; parentOf: Map<string, string> }> {
  const outs = (ids: readonly string[]) =>
    inTurns(chunks(ids, IDS_PER_READ), (part) =>
      allRowsOf<OutRow>((from, to) => shownRows(admin.from("generations").select(OUT_COLS), true).eq("user_id", accountId).in("run_id", part).order("id").range(from, to)),
    );
  const [own, kids] = await Promise.all([
    outs(runs),
    inTurns(chunks(runs, IDS_PER_READ), (part) =>
      allRowsOf<{ id: string; parent_run_id: string }>((from, to) => admin.from("workflow_runs").select("id, parent_run_id").eq("user_id", accountId).in("parent_run_id", part).order("id").range(from, to)),
    ),
  ]);
  const all = kids.length ? [...own, ...(await outs(kids.map((k) => k.id)))] : own;
  return { rows: all.map((r) => ({ id: r.id, run: r.run_id, n: outputsOfRow(r) })).filter((r) => r.n > 0), parentOf: new Map(kids.map((k) => [k.id, k.parent_run_id])) };
}

/** how many outputs each run has (`outputs`), and the batches' children met (`kids`: child → batch, so the browser knows
 *  whose count a child's output changes) */
export async function countOutputs(admin: SupabaseClient, accountId: string, runs: readonly string[]): Promise<{ outputs: Record<string, number>; kids: Record<string, string> }> {
  const { rows, parentOf } = await readOutputs(admin, accountId, runs);
  return { outputs: Object.fromEntries(tallyOf(runs, rows, parentOf)), kids: Object.fromEntries(parentOf) };
}
