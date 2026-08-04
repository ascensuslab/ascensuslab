import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { reconcileUserGenerations } from "@/lib/generations";
import { reconcileUserDescribes } from "@/lib/describes";
import { drainPending, finalizeJobs, ingestApifyRun } from "@/lib/imports";

// Server-side reconciliation sweep (the safety-net layer real job systems
// pair with webhooks). Vercel Cron hits this every 10 minutes — a webhook
// lost in production self-heals within minutes, no client tab required, and
// usually inside RunPod's ~30-min result-retention window so the R2-artifact
// fallback rarely even fires. All writes inside are idempotent transitions,
// so racing the webhook or a user's own reconcile is harmless.

export const maxDuration = 60;

const STALE_MS = 2 * 60 * 1000; // ignore rows younger than 2min (webhook's job)
const MAX_USERS = 20;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - STALE_MS).toISOString();
  const { data: stale, error } = await admin
    .from("generations")
    .select("user_id")
    .in("status", ["pending", "processing"])
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const users = [...new Set((stale ?? []).map((r) => r.user_id as string))].slice(0, MAX_USERS);
  const results = [];
  for (const uid of users) {
    const [generations, describes] = await Promise.all([
      reconcileUserGenerations(admin, uid).catch((e) => ({
        error: e instanceof Error ? e.message : String(e),
      })),
      reconcileUserDescribes(admin, uid).catch(() => null),
    ]);
    results.push({ user: uid, generations, describes });
  }

  // Social imports sweep: ingest finished Apify runs whose webhook got lost,
  // then mop up pending media. Table may predate the phase-s migration —
  // treat query errors as "nothing to do".
  let imports: unknown = null;
  try {
    const { data: staleJobs } = await admin
      .from("import_jobs")
      .select("id")
      .in("status", ["running", "fetching"])
      .lt("created_at", cutoff)
      .limit(20);
    if (staleJobs?.length) {
      for (const j of staleJobs) await ingestApifyRun(admin, j.id).catch(() => null);
      const drained = await drainPending(admin, { budgetMs: 20_000 });
      const closed = await finalizeJobs(admin);
      imports = { jobs: staleJobs.length, drained, closed };
    }
  } catch {
    imports = null;
  }

  return NextResponse.json({ staleRows: stale?.length ?? 0, users: users.length, results, imports });
}
