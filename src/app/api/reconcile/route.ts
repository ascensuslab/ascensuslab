import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { reconcileUserGenerations } from "@/lib/generations";
import { tickRuns } from "@/lib/workflows/tick";

// Rescue pass: sweep the caller's stuck generations against their providers and apply terminal results. Fired on the
// feed / history mounts and by the slow fallbacks while work is active; the only resolver in local dev, where provider
// webhooks can't reach us. Safe to spam — every write is an idempotent transition.
// The sweep stops after its 20 s budget; 60 s leaves room for the budget's last row. After it, the caller's stuck workflow
// runs are woken (tickRuns) with what is left, ≤ 20 s; a failure there never fails the sweep's answer.
export const maxDuration = 60;
const WORKFLOWS_MAX_MS = 20_000;
const HEADROOM_MS = 12_000; // the sweep's last row overran its budget + the answer

export async function POST() {
  const started = Date.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;

  const admin = createAdminClient();
  // a row's video copy ends with the headroom left for the answer (wanSettle mirrorBudgetMs)
  const generations = await reconcileUserGenerations(admin, user.id, { endsAt: started + maxDuration * 1000 - HEADROOM_MS });
  const budgetMs = Math.min(WORKFLOWS_MAX_MS, started + maxDuration * 1000 - HEADROOM_MS - Date.now());
  const workflows = budgetMs < 1_000 ? null : await tickRuns(admin, { userId: user.id, budgetMs }).catch((e: unknown) => {
    console.error("reconcile: workflow runs not woken:", e instanceof Error ? e.message : e);
    return null;
  });
  return NextResponse.json({ generations, ...(workflows ? { workflows } : {}) });
}
