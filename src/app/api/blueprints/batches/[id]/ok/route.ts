import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { BatchRefusal, markOk } from "@/lib/blueprintMode/server";

// OK (or un-OK) a check on reels of a batch (Create · Studio slice 4 — the tick on a tile, OK all):
//   POST { check, reels: [<reel's run id>], ok: true | false } → { marked } (a tile not made yet is not OK'd) · 400 · 404

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => null)) as { check?: unknown; reels?: unknown; ok?: unknown } | null;
    const reels = Array.isArray(body?.reels) ? body.reels.filter((r): r is string => typeof r === "string") : [];
    if (!body || typeof body.check !== "string" || !reels.length || typeof body.ok !== "boolean") return bad("Send { check, reels: [ids], ok }.");
    return NextResponse.json(await markOk(createAdminClient(), user.id, id.toLowerCase(), body.check, reels.slice(0, 500), body.ok), { headers: NO_STORE });
  } catch (err) {
    if (err instanceof BatchRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
