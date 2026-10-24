// The Playground — the models catalogue /playground (slice U4, 2026-10-12 — Hairline README §4; the page is
// src/components/playground/Catalog.tsx, its sheet playground.css loaded here — the pure goldens import the components,
// which load no CSS). Shell + auth live in (app)/layout.tsx.
// /playground?run=<generation id> (History's Reuse on a model run — modelsView.runHref): the run's model is read under
// the user's own rows (RLS) and the address becomes /playground/<model>?run=<id>, where the form is filled from it. A
// run that is not the user's, not a model run, or of a model the catalog no longer holds → the catalogue.
// AR4 (2026-10-24): the app's own two models' per-run estimates are read here (the writer's price needs its catalog,
// which the client never loads for one number): Qwen 2.1 BFS = one picture at the worker's default steps (pricing.ts —
// app spend); Gemini 3.8 Flash = one call as the Workflows library prices it (llmCatalog.estimateLlmUsd).

import { redirect } from "next/navigation";
import "@/components/playground/playground.css";
import Catalog from "@/components/playground/Catalog";
import { getCatalogEntry } from "@/lib/models/catalog";
import { createClient } from "@/lib/supabase/server";
import { isRunId } from "@/components/playground/modelPageView";
import { modelHref } from "@/components/playground/catalogView";
import { estSwapUsd } from "@/lib/pricing";
import { estimateLlmUsd } from "@/lib/workflows/llmCatalog";
import { APP_MODELS } from "@/lib/models/appModels";
import runpodWorkers from "@/lib/workflows/runpod.json";

/** a GPU worker's default steps, as its runpod.json entry declares them (80 for qwen21-bfs) */
function workerSteps(id: string): number {
  const w = (runpodWorkers as unknown as Record<string, { inputs?: { name: string; default?: unknown }[] } | undefined>)[id];
  const d = w?.inputs?.find((i) => i.name === "steps")?.default;
  return typeof d === "number" && d > 0 ? d : 80;
}
/** app id → one run's estimate (a writer: one call; the GPU worker: one picture at its default steps) */
const appPrices = (): Record<string, number> =>
  Object.fromEntries(
    APP_MODELS.map((m) => [m.id, m.id.startsWith("llm:") ? estimateLlmUsd(m.id.slice(4)).usd : m.id.startsWith("worker:") ? estSwapUsd(workerSteps(m.id.slice(7)), 1) : 0]),
  );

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
  return <Catalog appPrices={appPrices()} />;
}
