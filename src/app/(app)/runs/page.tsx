"use client";

// Runs (slice U3, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Shell": the dock's Runs): the latest
// runs, the agent's and yours; a row opens /runs/<id>. The page is src/components/runs/RunsList.tsx. Shell + auth live
// in (app)/layout.tsx; the run view's stylesheet is loaded here (pure goldens import the components, tsx loads no CSS).

import RunsList from "@/components/runs/RunsList";
import "@/components/runs/runs.css";

export default function RunsPage() {
  return <RunsList />;
}
