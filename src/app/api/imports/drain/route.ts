import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { drainPending, finalizeJobs } from "@/lib/imports";

// Session-scoped media fetcher: claims the caller's pending import_items and
// streams each (expiring) CDN url to R2. The /imports page calls this in its
// fallback loop while anything is pending; the Apify webhook does the same
// work server-side in prod. Claims are atomic — concurrent drains coexist.

export const maxDuration = 60;

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const admin = createAdminClient();
    const result = await drainPending(admin, { userId: user.id, budgetMs: 45_000 });
    const closed = await finalizeJobs(admin, { userId: user.id });
    return NextResponse.json({ ...result, closed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
