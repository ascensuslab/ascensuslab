import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { reconcileUserGenerations } from "@/lib/generations";
import { reconcileUserDescribes } from "@/lib/describes";

// Rescue pass: sweep the caller's stuck rows (generations AND describes)
// against their providers and apply terminal results. Fired on studio/
// describe/history mounts and by the slow fallbacks while work is active;
// also the only resolver in local dev, where provider webhooks can't reach
// us. Safe to spam — every write inside is an idempotent transition.
// The generations sweep stops after its 20 s budget (reconcileUserGenerations);
// 60 s leaves room for the budget's last row and the describes sweep beside it.
export const maxDuration = 60;

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "not signed in" }, { status: 401 });
  }

  const admin = createAdminClient();
  const [generations, describes] = await Promise.all([
    reconcileUserGenerations(admin, user.id),
    reconcileUserDescribes(admin, user.id).catch(() => null), // table may not exist until the Phase G migration runs
  ]);
  return NextResponse.json({ generations, describes });
}
