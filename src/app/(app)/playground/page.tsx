// The Playground — the models catalogue /playground (the page is src/components/playground/Catalog.tsx, its sheet
// playground.css loaded here — the pure goldens import the components, which load no CSS). Shell + auth live in
// (app)/layout.tsx.
// /playground?run=<generation id> (History's Reuse on a model run — modelsView.runHref): the run's model is read under
// the user's own rows (RLS) and the address becomes /playground/<model>?run=<id>, where the form is filled from it. A
// run that is not the user's, not a model run, or of a model the catalog no longer holds → the catalogue. Not a
// generation → a Playground workflow run of the user's (workflow_runs, params.source "playground" — the one-step run
// the Run button makes) → its model's page with ?run=<run id>: /playground/<model> (Atlas Cloud), /playground/llm/<model>
// (OpenRouter).

import { redirect } from "next/navigation";
import "@/components/playground/playground.css";
import Catalog from "@/components/playground/Catalog";
import { getCatalogEntry } from "@/lib/models/catalog";
import { createClient } from "@/lib/supabase/server";
import { isRunId } from "@/components/playground/modelPageView";
import { llmHref, modelHref } from "@/components/playground/catalogView";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { claimsOptions } from "@/lib/supabase/jwks";
import { agencyOwner } from "@/lib/voice/ownerGate";

/** wave 4 A2: whether the signed-in person may add new models — a live owner seat on the agency's team account (the
 *  POST's own gate, api/models/updates). Not awaited: the catalogue streams, the "New models" button waits for it. */
async function canSyncModels(): Promise<boolean> {
  try {
    const { data } = await (await createClient()).auth.getClaims(undefined, claimsOptions());
    const sub = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
    return sub ? await agencyOwner(sub) : false;
  } catch {
    return false;
  }
}

/** a Playground workflow run of the user's (RLS) → its model's page with ?run=; null = none of those */
async function playgroundRunHref(supabase: Awaited<ReturnType<typeof createClient>>, run: string): Promise<string | null> {
  const { data } = await supabase.from("workflow_runs").select("params").eq("id", run).maybeSingle();
  const p = (data as { params?: { source?: unknown; model?: unknown; provider?: unknown } | null } | null)?.params;
  if (!p || p.source !== "playground" || typeof p.model !== "string" || !p.model) return null;
  const q = `?run=${encodeURIComponent(run)}`;
  if (p.provider === "openrouter") return getLlmModel(p.model) ? `${llmHref(p.model)}${q}` : null;
  const entry = getCatalogEntry(p.model);
  return entry ? `${modelHref(entry)}${q}` : null;
}

export default async function PlaygroundPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const run = typeof sp.run === "string" ? sp.run.trim() : "";
  if (isRunId(run)) {
    let to: string | null = null;
    try {
      const supabase = await createClient();
      const { data } = await supabase.from("generations").select("run_model:params->run->>model").eq("id", run).eq("mode", "model").maybeSingle();
      const id = (data as { run_model?: unknown } | null)?.run_model;
      const entry = typeof id === "string" ? getCatalogEntry(id) : null;
      if (entry) to = `${modelHref(entry)}?run=${encodeURIComponent(run)}`;
      else if (!data) to = await playgroundRunHref(supabase, run);
    } catch {
      to = null;
    }
    if (to) redirect(to);
  }
  return <Catalog canSync={canSyncModels()} />;
}
