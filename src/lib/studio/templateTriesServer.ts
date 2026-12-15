// TT1 (2026-12-15): the Templates page's tries, every one whatever its age (lib/studio/templateTriesRead.ts says why).
// The account's top-level Studio runs — the filters of workflow_runs_studio_top_idx (user_id, created_at desc where
// parent_run_id is null and params->>source = 'studio' and params->studio is not null) — narrowed to the stamped ones,
// and in parallel to the candidates of the `same` rule; every page of each (PostgREST answers 1,000 rows a page).

import type { SupabaseClient } from "@supabase/supabase-js";
import { allRowsOf } from "@/lib/madeOutputs";
import type { StudioTemplate } from "./play";
import { listTemplates } from "./templates";
import { STAMPED_FILTER, TEMPLATE_RUN_COLS, mergeRuns, runOfRow, sameFilters, sameKept, type TemplateRun, type TemplateRunRow } from "./templateTriesRead";

/** every run one `or` filter finds among the account's Studio runs, newest first */
function runsWhere(admin: SupabaseClient, account: string, or: string): Promise<TemplateRun[]> {
  return allRowsOf<TemplateRunRow>((from, to) =>
    admin
      .from("workflow_runs")
      .select(TEMPLATE_RUN_COLS)
      .eq("user_id", account)
      .eq("params->>source", "studio")
      .not("params->studio", "is", null)
      .is("parent_run_id", null)
      .or(or)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
  ).then((rows) => rows.map(runOfRow));
}

/** the runs the account's templates need: the stamped ones, and those with no template whose prompt is a saved
 *  template's text. `templates` = the account's (read here when not given — the stamped read starts meanwhile). */
export async function readTemplateRuns(admin: SupabaseClient, account: string, templates?: readonly StudioTemplate[]): Promise<TemplateRun[]> {
  const [stamped, same] = await Promise.all([
    runsWhere(admin, account, STAMPED_FILTER),
    (async () => {
      const list = templates ?? (await listTemplates(admin, account));
      const candidates = (await Promise.all(sameFilters(list).map((or) => runsWhere(admin, account, or)))).flat();
      return sameKept(candidates, list);
    })(),
  ]);
  return mergeRuns(stamped, same);
}
