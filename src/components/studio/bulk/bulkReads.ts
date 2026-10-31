"use client";

// The bulk's one read of its own (round 11, slice SR4, 2026-10-31): her versions — the generations the bulk's runs made.
// Each finished run (a ▶ run, or a batch's child) stamps its row `params.workflow.runId` with its own id (the same read as
// History's thumbs — runs/useRunData.ts fetchRunThumbs; here the row's id too, for Download's zip — feed/useDownloadSet).
// Under RLS (the browser's session): only the user's own rows. Nothing is written, nothing is spent.

import { createClient } from "@/lib/supabase/client";

export type RunOutput = { id: string; url: string };

/** run id → its first finished output (the video) and the row's id */
export async function fetchRunOutputs(runIds: readonly string[]): Promise<Record<string, RunOutput>> {
  if (!runIds.length) return {};
  const { data } = await createClient()
    .from("generations")
    .select("id, image_urls, status, created_at, run_id:params->workflow->>runId")
    .in("params->workflow->>runId", [...runIds])
    .eq("status", "completed")
    .order("created_at", { ascending: true })
    .limit(200);
  const out: Record<string, RunOutput> = {};
  for (const g of (data ?? []) as unknown as { id: string; image_urls: string[] | null; run_id: string }[]) {
    const url = g.image_urls?.[0];
    if (url && g.run_id && !out[g.run_id]) out[g.run_id] = { id: g.id, url };
  }
  return out;
}
