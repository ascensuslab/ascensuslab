// The Studio · "Open in the Studio" — the reads behind `?from=<id>` (slice OS1, 2026-10-19). The address names an
// output's generations row, or a workflow run; this finds the row (under RLS — the user's own) and, for a workflow's row,
// its run view (GET /api/workflows/runs/<id> — a Wan workflow row's pictures get their roles from its prompt step; a
// carousel run's inputs ARE the facts). Then the pure fromRow.ts builds the draft. Reads only: nothing is prepared,
// nothing is spent.
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS } from "@/lib/jobs";
import { OPEN_COPY, builtinOf, paidRowOfView, type FromRow, type FromView } from "@/components/studio/fromRow";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

async function readRow(id: string): Promise<FromRow | null> {
  const { data, error } = await createClient().from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as FromRow | null) ?? null;
}
async function readView(id: string): Promise<FromView | null> {
  const res = await fetch(`/api/workflows/runs/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (!res.ok) return null;
  const b = (await res.json().catch(() => null)) as FromView | null;
  return b && typeof b.id === "string" ? b : null;
}

export type Loaded = { row: FromRow | null; view: FromView | null };
/** the row (and its run's view), or the words why not */
export async function loadFrom(id: string): Promise<Loaded | { error: string }> {
  try {
    let row = await readRow(id);
    let view: FromView | null = null;
    if (!row) {
      // a workflow run's id (History's run row): a carousel run's inputs; else the row of its paid step
      view = await readView(id);
      if (!view) return { error: OPEN_COPY.notFound };
      if (builtinOf(view.workflow?.slug) === "carousel") return { row: null, view };
      const gid = paidRowOfView(view);
      row = gid ? await readRow(gid) : null;
      if (!row) return { error: OPEN_COPY.cannot };
      return { row, view };
    }
    const p = isObj(row.params) ? row.params : {};
    const runId = isObj(p.workflow) && typeof p.workflow.runId === "string" ? p.workflow.runId : null;
    if (runId) view = await readView(runId);
    return { row, view };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
