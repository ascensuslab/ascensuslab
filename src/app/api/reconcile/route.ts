import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { reconcileUserGenerations } from "@/lib/generations";

// Rescue pass: sweep the caller's stuck pending/processing rows against
// RunPod and apply terminal results. Fired on studio mount and by the slow
// fallback while jobs are active; also the only resolver in local dev, where
// RunPod webhooks can't reach us. Safe to spam — every write inside is the
// same idempotent transition the webhook uses.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "not signed in" }, { status: 401 });
  }

  const summary = await reconcileUserGenerations(createAdminClient(), user.id);
  return NextResponse.json(summary);
}
