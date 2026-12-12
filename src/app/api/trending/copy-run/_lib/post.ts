import { NextRequest, NextResponse } from "next/server";
import { failed, type SessionUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { CopyRunError, copyPrice, copyRun, readCopyReq } from "@/lib/trending/copyRun";
import { actorOf } from "@/lib/team";

// POST /api/trending/copy-run (the Queue, and a dry run's price) and POST /api/trending/copy-run/price (the Lightbox's
// price: `dryOnly`, a body without dryRun → 400) — one handler, moved here unchanged from ../route.ts (SP-W5 2). The
// route opens with requireActiveUser (before the body is read) and hands the user here (SP-W5 2b).

/** what the price route says to a body that is not a dry run */
export const PRICE_ONLY = "This prices a copy only (dryRun: true); POST /api/trending/copy-run queues it.";

export async function copyRunPOST(req: NextRequest, user: SessionUser, { dryOnly = false }: { dryOnly?: boolean } = {}): Promise<NextResponse> {
  const read = readCopyReq(await req.json().catch(() => null));
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  if (dryOnly && !read.req.dryRun) return NextResponse.json({ error: PRICE_ONLY }, { status: 400 });
  try {
    if (read.req.dryRun) return NextResponse.json(await copyPrice(user.id, read.req));
    // the account's copy (user.id), queued_by = the person (team.ts actorOf)
    return NextResponse.json(await copyRun(createAdminClient(), user.id, read.req, actorOf(user)));
  } catch (err) {
    if (err instanceof CopyRunError) return NextResponse.json({ error: err.message, ...err.more }, { status: err.status });
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message, ...(err.id ? { id: err.id } : {}) }, { status: err.status });
    console.error("trending copy-run:", err instanceof Error ? err.message : err);
    return failed(err);
  }
}
