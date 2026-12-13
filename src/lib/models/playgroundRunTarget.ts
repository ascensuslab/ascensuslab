// `/playground?run=<id>`'s move (History's Reuse on a model run — modelsView.runHref): the run's model page, read under
// the person's own rows (the cookie-bound client: RLS). A generation of mode "model" whose model the catalog holds →
// /playground/<model>?run=<id>; not a generation → a Playground workflow run of the person's (workflow_runs, params.source
// "playground") → its model's page: /playground/<model> (Atlas Cloud), /playground/llm/<model> (OpenRouter); anything
// else → null (the catalogue stays). Moved here from the Playground page on 2026-12-13 (OP9 (v),
// docs/changes/2026-12-13-op9-real-redirects.md): the page and the `/?reuse=` route both ask it. Reads only. SERVER ONLY.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getCatalogEntry } from "@/lib/models/catalog";
import { llmHref, modelHref } from "@/components/playground/catalogView";
import { getLlmModel } from "@/lib/workflows/llmCatalog";

type Supabase = SupabaseClient;

/** a Playground workflow run of the user's (RLS) → its model's page with ?run=; null = none of those */
async function playgroundRunHref(supabase: Supabase, run: string): Promise<string | null> {
  const { data } = await supabase.from("workflow_runs").select("params").eq("id", run).maybeSingle();
  const p = (data as { params?: { source?: unknown; model?: unknown; provider?: unknown } | null } | null)?.params;
  if (!p || p.source !== "playground" || typeof p.model !== "string" || !p.model) return null;
  const q = `?run=${encodeURIComponent(run)}`;
  if (p.provider === "openrouter") return getLlmModel(p.model) ? `${llmHref(p.model)}${q}` : null;
  const entry = getCatalogEntry(p.model);
  return entry ? `${modelHref(entry)}${q}` : null;
}

/** where `/playground?run=<run>` goes (`run` already checked: modelPageView.isRunId); null = the catalogue. A failed read
 *  → null, as the page had it. */
export async function playgroundRunTargetOf(supabase: Supabase, run: string): Promise<string | null> {
  try {
    const { data } = await supabase.from("generations").select("run_model:params->run->>model").eq("id", run).eq("mode", "model").maybeSingle();
    const id = (data as { run_model?: unknown } | null)?.run_model;
    const entry = typeof id === "string" ? getCatalogEntry(id) : null;
    if (entry) return `${modelHref(entry)}?run=${encodeURIComponent(run)}`;
    if (!data) return await playgroundRunHref(supabase, run);
    return null;
  } catch {
    return null;
  }
}
