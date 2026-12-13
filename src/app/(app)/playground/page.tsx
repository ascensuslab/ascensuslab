// The Playground — the models catalogue /playground (the page is src/components/playground/Catalog.tsx, its sheet
// playground.css loaded here — the pure goldens import the components, which load no CSS). Shell + auth live in
// (app)/layout.tsx.
// /playground?run=<generation id> (History's Reuse on a model run — modelsView.runHref): the run's model is read under
// the user's own rows (RLS) and the address becomes /playground/<model>?run=<id>, where the form is filled from it. A
// run that is not the user's, not a model run, or of a model the catalog no longer holds → the catalogue. Not a
// generation → a Playground workflow run of the user's (workflow_runs, params.source "playground" — the one-step run
// the Run button makes) → its model's page with ?run=<run id>: /playground/<model> (Atlas Cloud), /playground/llm/<model>
// (OpenRouter). The reads: src/lib/models/playgroundRunTarget.ts (OP9 (v): `/?reuse=` asks it too).

import { redirect } from "next/navigation";
import "@/components/playground/playground.css";
import Catalog from "@/components/playground/Catalog";
import { createClient } from "@/lib/supabase/server";
import { isRunId } from "@/components/playground/modelPageView";
import { playgroundRunTargetOf } from "@/lib/models/playgroundRunTarget";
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

export default async function PlaygroundPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const run = typeof sp.run === "string" ? sp.run.trim() : "";
  if (isRunId(run)) {
    const to = await playgroundRunTargetOf(await createClient(), run);
    if (to) redirect(to);
  }
  return <Catalog canSync={canSyncModels()} />;
}
