// The ids people see and hand to the agent (slice U1, 2026-10-12 — Hairline README "Interactions & behaviour":
// "ids are the hand-off to the agent. Copy id exists everywhere an output or run is shown"):
//   - Run id    = the first 4 hex of the run's UUID ("fde5" for "fde5da06-…").
//   - Output id = "{run}/c-NNN" for a clip, "{run}/p-NNN" for a picture, in a run with more than one output;
//                 the run id alone for a single-output run; a row that belongs to no run → the row's own first 4 hex.
// Pure and client-safe; the Feed and its lightbox use it today, History and the Agent later
// (scripts/display-ids-golden.mts pins every rule).

/** The first 4 hex digits of a UUID, lower case ("FDE5DA06-…" → "fde5"); dashes and anything else skipped. */
export function runShortId(runUuid: string): string {
  return runUuid.replace(/[^0-9a-f]/gi, "").slice(0, 4).toLowerCase();
}

/** One output as the id rule sees it: the generations row it is on, whether it is a picture, and its 1-based place in
 *  its run (the run's outputs in item order). */
export type DisplayOutput = { rowId: string; picture: boolean; n: number };
/** The run an output belongs to (a workflow's run, or a row that holds several outputs), with its output count. */
export type DisplayRun = { id: string; outputs: number };

const pad3 = (n: number) => String(Math.max(1, Math.floor(n))).padStart(3, "0");

/** The output's id (see the header): "fde5/c-008" · "41d2/p-003" · "b07e" · the row's "9a31" when there is no run. */
export function outputDisplayId(row: DisplayOutput, run: DisplayRun | null | undefined): string {
  if (!run) return runShortId(row.rowId);
  const short = runShortId(run.id);
  if (run.outputs <= 1) return short;
  return `${short}/${row.picture ? "p" : "c"}-${pad3(row.n)}`;
}
