// OS2 (2026-12-03): what `?open=<id>` and a tap on a try read. The id is a workflow run's or a generations row's. A run
// the Studio made (its params.studio stamp) or a carousel run opens as it always did; anything else — an old Wan bar video,
// a Qwen swap, an import, a Playground or workflow run, an upscale — is read from its generations row (its final one, for a
// run) and turned into a Studio stamp by lib/studio/rowStamp.ts. Reads only (RLS select-own): nothing is spent.
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS } from "@/lib/jobs";
import { getRun } from "@/lib/workflows/client";
import type { RunView } from "@/lib/workflows/types";
import { isCarouselRun } from "@/lib/studio/carouselEngine";
import { stampOfRow, type StampRow } from "@/lib/studio/rowStamp";
import type { StudioStamp } from "@/lib/studio/play";

type Row = StampRow & { created_at?: string | null; status?: string | null };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the run a row's stamp names, else null */
export function runIdOfRow(r: { params?: unknown }): string | null {
  const p = isObj(r.params) ? r.params : {};
  const id = isObj(p.workflow) && typeof p.workflow.runId === "string" ? p.workflow.runId : "";
  return UUID_RE.test(id) ? id.toLowerCase() : null;
}

async function readRow(id: string): Promise<Row | null> {
  const { data } = await createClient().from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
  return (data as unknown as Row | null) ?? null;
}
/** a run's final row (FG1: `params.workflow.final` false = a step's picture, never the result), the newest done first */
async function finalRowOf(runId: string): Promise<Row | null> {
  const { data } = await createClient()
    .from("generations")
    .select(ROW_COLUMNS)
    .eq("params->workflow->>runId", runId)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(20);
  const rows = (data ?? []) as unknown as Row[];
  const notStep = (r: Row) => !(isObj(r.params) && isObj(r.params.workflow) && r.params.workflow.final === false);
  return rows.find(notStep) ?? rows[0] ?? null;
}

/** what was read: `run` = a Studio / carousel run (its own view, opened as before); `stamp` = a row read as a stamp */
export type Opened =
  | { kind: "run"; tryId: string; at: string; view: RunView }
  | { kind: "row"; tryId: string; at: string; stamp: StudioStamp; run: RunView | null };

/** the id (a run's or a row's) → what to open; throws the words why not */
export async function readOpen(id: string): Promise<Opened> {
  const [row, direct] = await Promise.all([readRow(id), getRun(id).catch(() => null)]);
  const runId = direct ? direct.id : row ? runIdOfRow(row) : null;
  const run = direct ?? (runId ? await getRun(runId).catch(() => null) : null);
  if (run && (isObj(run.studio) || run.workflow.slug === "carousel" || isCarouselRun(run.studio))) return { kind: "run", tryId: run.id, at: run.createdAt, view: run };
  const r = row ?? (run ? await finalRowOf(run.id) : null);
  if (!r && !run) throw new Error("That output is not in your History.");
  const stamp = r ? stampOfRow(r) : null;
  if (!stamp) throw new Error("That output does not hold what was sent.");
  // the try is the run when there is one (its result is read by run), else the row itself
  return { kind: "row", tryId: run?.id ?? r!.id, at: run?.createdAt ?? r?.created_at ?? new Date().toISOString(), stamp, run };
}

/** a try's inputs as openedDraft reads them ({ studio, inputs }): its stamp, else its row read as one */
export async function readTryInputs(id: string): Promise<{ studio?: unknown; inputs?: unknown }> {
  const o = await readOpen(id);
  return o.kind === "run" ? { studio: o.view.studio, inputs: o.view.inputs } : { studio: o.stamp };
}
