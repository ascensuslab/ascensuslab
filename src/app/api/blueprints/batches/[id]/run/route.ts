import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { BatchRefusal, runCheck } from "@/lib/blueprintMode/server";

// Run for N (Create · Studio slice 4 — handoff 9b): the reels OK'd at the check before and waiting there go on to this
// check (their runs continue with the new stop); the others stay where they are. Paid: the person's own keys.
//   POST { check, reels: [<reel's run id>] } → { continued, left: [{ id, why }] } · 400 · 404 · 409

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => null)) as { check?: unknown; reels?: unknown } | null;
    const reels = Array.isArray(body?.reels) ? body.reels.filter((r): r is string => typeof r === "string") : [];
    if (!body || typeof body.check !== "string" || !reels.length) return bad("Send { check, reels: [ids] }.");
    return NextResponse.json(await runCheck(createAdminClient(), user.id, id.toLowerCase(), body.check, reels.slice(0, 500)), { headers: NO_STORE });
  } catch (err) {
    if (err instanceof BatchRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
