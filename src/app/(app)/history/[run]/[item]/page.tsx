// One item of a run `/history/<run>/<item>` (slice U2, 2026-10-12 — round 7 CHANGES §7 "Run view": "reached by the id",
// the item = c-NNN / p-NNN). A short run id resolves to the full one first. The page is
// src/components/history/run/RunView.tsx.

import { notFound, redirect } from "next/navigation";
import RunView from "@/components/history/run/RunView";
import { isRunUuid, resolveRunPath } from "@/components/history/run/resolveRun";
import "@/components/history/history.css";
import "@/components/lightbox/lightbox.css";
import "@/components/history/run/run.css";

export default async function HistoryItemPage({ params }: { params: Promise<{ run: string; item: string }> }) {
  const { run, item } = await params;
  const seg = decodeURIComponent(item).toLowerCase();
  if (!isRunUuid(run)) {
    const path = await resolveRunPath(decodeURIComponent(run), seg);
    if (!path) notFound();
    redirect(path);
  }
  return <RunView key={`${run}/${seg}`} runId={run} item={seg} />;
}
