// The Feed's runs read (workflow_runs for the run ids its rows name), ONE reader for the browser and the server (F1,
// 2026-12-13): useFeedRuns reads with the browser's client and keeps the answer in its store; GET /api/feed/first reads
// with the server's SESSION client (row security decides, as in the browser) and hands the rows over. Moved out of
// useFeedRuns.ts unchanged:
//   - readRunsPart   one part (≤ RUNS_READ_MAX ids): the runs with their batch embedded (runColsWithBatch) and a Clean
//                    outfit's facts; a database without started_by → asked again without it (flags.byCol false); the
//                    embed refused → this part again without it (flags.embed false), its batches in a second round.
//                    `failed` = the part's last ask still answered an error (its rows are then none)
//   - readRunRounds  two rounds at most: the rows' runs, then the batches a part without the embed named. `asked` is
//                    the caller's set (ids asked once, answered or not); `onPart` sees each part's rows as read (the
//                    browser hands them to useCleanKept). A read that throws ends its round (its runs stay unnamed).
// `flags` is the caller's (the page's life in the browser; one request on the server). No client import here.

import { RUN_COLS_BASE, RUN_COLS_BY, RUNS_READ_MAX, runColsWithBatch, runInfoOf, type FeedRunInfo, type FeedRunReadRow } from "@/lib/feedRunRows";
import { missingColumn } from "@/lib/team";

type RunsErr = { code?: string | null; message?: string | null; details?: string | null; hint?: string | null };
/** a client as the runs read calls it (the browser's, the server's session client, a golden's fake) */
export type RunsReadClient = {
  from: (table: "workflow_runs") => { select: (cols: string) => { in: (col: "id", ids: string[]) => PromiseLike<{ data: unknown; error: RunsErr | null }> } };
};
/** what the database told this reader so far: started_by is there (`byCol`), the batch embed works (`embed`) */
export type RunsReadFlags = { byCol: boolean; embed: boolean };

/** one part of a round: its rows, whether they carry their batch (`embedded`), whether its last ask failed */
export async function readRunsPart(client: RunsReadClient, part: readonly string[], withBatch: boolean, flags: RunsReadFlags): Promise<{ rows: FeedRunReadRow[]; embedded: boolean; failed: boolean }> {
  const read = (cols: string) => client.from("workflow_runs").select(cols).in("id", [...part]);
  const colsOf = (embed: boolean) => {
    const cols = flags.byCol ? RUN_COLS_BY : RUN_COLS_BASE;
    return embed ? runColsWithBatch(cols) : cols;
  };
  let embed = withBatch && flags.embed;
  let { data, error } = await read(colsOf(embed));
  if (error && flags.byCol && missingColumn(error, "started_by")) {
    flags.byCol = false; // no started_by on this database — the runs without it
    ({ data, error } = await read(colsOf(embed)));
  }
  if (error && embed) {
    flags.embed = false; // the embed refused — this part again without it, the batches in a second round
    embed = false;
    ({ data, error } = await read(colsOf(false)));
  }
  return { rows: (data ?? []) as unknown as FeedRunReadRow[], embedded: embed && !error, failed: !!error };
}

/** what a read learned: each run's info in the order read (a later entry for the same id wins), and whether any part
 *  failed or threw */
export type RunsReadOut = { known: Array<[string, FeedRunInfo]>; failed: boolean };

/** `ids`' runs, two rounds at most (see the header); every id read is added to `asked` */
export async function readRunRounds(client: RunsReadClient, ids: readonly string[], asked: Set<string>, flags: RunsReadFlags, onPart: (rows: FeedRunReadRow[]) => void = () => {}): Promise<RunsReadOut> {
  const out: RunsReadOut = { known: [], failed: false };
  let todo = ids.filter((id) => !asked.has(id));
  // two rounds at most: the rows' runs (with their batches embedded), then the batches a part without the embed named
  for (let round = 0; round < 2 && todo.length; round++) {
    todo.forEach((id) => asked.add(id));
    const next: string[] = [];
    try {
      for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
        const { rows, embedded, failed } = await readRunsPart(client, todo.slice(i, i + RUNS_READ_MAX), round === 0, flags);
        if (failed) out.failed = true;
        for (const r of rows) {
          const [id, info] = runInfoOf(r);
          out.known.push([id, info]);
          if (!info.parent || asked.has(info.parent)) continue;
          if (!embedded) {
            next.push(info.parent);
            continue;
          }
          // the batch came with it: asked now, kept when visible (null = not visible: unnamed, as an empty round 2)
          asked.add(info.parent);
          if (r.parent && typeof r.parent.id === "string") {
            const [pid, pinfo] = runInfoOf(r.parent);
            if (pid === info.parent) out.known.push([pid, pinfo]);
          }
        }
        onPart(rows);
      }
    } catch {
      // a failed read: the rows stay their own runs, unnamed, until the next page
      out.failed = true;
    }
    todo = [...new Set(next)];
  }
  return out;
}
