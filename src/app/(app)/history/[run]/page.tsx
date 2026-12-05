// The run view `/history/<run>`: a single-output run's one item, or a batch's run-level page (its outputs). A short id
// ("fde5") or a batch item's own run id resolves to its canonical path first (resolveRun.ts, under RLS). The page is
// src/components/history/run/RunView.tsx.

import { notFound, redirect } from "next/navigation";
import RunView from "@/components/history/run/RunView";
import { isRunUuid, resolveRunPath } from "@/components/history/run/resolveRun";
import "@/components/history/history.css";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/history/run/run.css";
import "@/components/saved/saved.css"; // the Lightbox's and the tries' Save to… (the picker); without it a cold load draws it bare

export default async function HistoryRunPage({ params }: { params: Promise<{ run: string }> }) {
  const { run } = await params;
  const path = await resolveRunPath(decodeURIComponent(run));
  if (!path) notFound();
  if (path !== `/history/${run}` || !isRunUuid(run)) redirect(path);
  return <RunView key={run} runId={run} item={null} />;
}
