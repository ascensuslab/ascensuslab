// The Playground — the models catalogue /playground (slice U4, 2026-10-12 — Hairline README §4; the page is
// src/components/playground/Catalog.tsx, its sheet playground.css loaded here — the pure goldens import the components,
// which load no CSS). Shell + auth live in (app)/layout.tsx.
// /playground?run=<generation id> (History's Reuse on a model run — modelsView.runHref): the run's model is read under
// the user's own rows (RLS) and the address becomes /playground/<model>?run=<id>, where the form is filled from it. A
// run that is not the user's, not a model run, or of a model the catalog no longer holds → the catalogue.

import { redirect } from "next/navigation";
import "@/components/playground/playground.css";
import Catalog from "@/components/playground/Catalog";
import { getCatalogEntry } from "@/lib/models/catalog";
import { createClient } from "@/lib/supabase/server";
import { isRunId } from "@/components/playground/modelPageView";
import { modelHref } from "@/components/playground/catalogView";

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
    } catch {
      to = null;
    }
    if (to) redirect(to);
  }
  return <Catalog />;
}
