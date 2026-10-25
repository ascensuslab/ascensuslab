import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { reconcileUserGenerations } from "@/lib/generations";
import { advanceDueRuns } from "@/lib/workflows/tick";

// Rescue pass: sweep the caller's stuck generations against their providers
// and apply terminal results. Fired on the feed / history mounts and by the slow
// fallbacks while work is active; also the only resolver in local dev, where
// provider webhooks can't reach us. Safe to spam — every write inside is an
// idempotent transition.
// The generations sweep stops after its 20 s budget (reconcileUserGenerations);
// 60 s leaves room for the budget's last row. (The describes sweep beside it
// went with the Describe page — Daniel, 2026-10-06.)
// Workflows (2026-10-07, docs/WORKFLOWS.md EC): after the sweep the caller's due runs advance (advanceDueRuns —
// a step whose row the sweep just settled starts its next steps here) with what is left, ≤ 20 s; a failure there
// never fails the sweep's answer.
export const maxDuration = 60;
const WORKFLOWS_MAX_MS = 20_000;
const HEADROOM_MS = 12_000; // the sweep's last row overran its budget + the answer

export async function POST() {
  const started = Date.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;

  const admin = createAdminClient();
  const generations = await reconcileUserGenerations(admin, user.id);
  const budgetMs = Math.min(WORKFLOWS_MAX_MS, started + maxDuration * 1000 - HEADROOM_MS - Date.now());
  const workflows = budgetMs < 1_000 ? null : await advanceDueRuns(admin, { userId: user.id, budgetMs, source: "ui" }).catch((e) => {
    console.error("reconcile: workflows did not advance:", e instanceof Error ? e.message : e);
    return null;
  });
  return NextResponse.json({ generations, ...(workflows ? { workflows } : {}) });
}
