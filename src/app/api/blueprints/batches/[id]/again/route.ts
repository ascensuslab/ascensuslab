import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { BatchRefusal, runAgain } from "@/lib/blueprintMode/server";

// A band again (CSW5 — the Blueprints page's magnifying glass: "Swap again", "Cut out again for 1"): for each reel
// waiting, the band's steps made anew (the redo steps when it is out of date), the reel stopping right after it.
// Paid: the person's own keys.
//   POST { band, reels: [<reel's run id>] } → { continued, left: [{ id, why }] } · 400 · 404 · 409

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => null)) as { band?: unknown; reels?: unknown } | null;
    const reels = Array.isArray(body?.reels) ? body.reels.filter((r): r is string => typeof r === "string") : [];
    if (!body || typeof body.band !== "string" || !reels.length) return bad("Send { band, reels: [ids] }.");
    return NextResponse.json(await runAgain(createAdminClient(), user.id, id.toLowerCase(), body.band, reels.slice(0, 500)), { headers: NO_STORE });
  } catch (err) {
    if (err instanceof BatchRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
