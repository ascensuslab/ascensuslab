import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireUser, unauthorized } from "@/lib/apiRoute";
import { reconcileUserGenerations } from "@/lib/generations";

// Rescue pass: sweep the caller's stuck generations against their providers
// and apply terminal results. Fired on studio/history mounts and by the slow
// fallbacks while work is active; also the only resolver in local dev, where
// provider webhooks can't reach us. Safe to spam — every write inside is an
// idempotent transition.
// The generations sweep stops after its 20 s budget (reconcileUserGenerations);
// 60 s leaves room for the budget's last row. (The describes sweep beside it
// went with the Describe page — Daniel, 2026-10-06.)
export const maxDuration = 60;

export async function POST() {
  const user = await requireUser();
  if (!user) return unauthorized();

  const admin = createAdminClient();
  const generations = await reconcileUserGenerations(admin, user.id);
  return NextResponse.json({ generations });
}
