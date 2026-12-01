import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { BatchRefusal, takeFrame } from "@/lib/blueprintMode/server";

// Take this frame for Reel n (CSW5 — the Blueprints page's Keyframe tool): the reel's frame at `at` seconds (ffmpeg, a
// PNG on our storage — free) becomes its keyframe; the bands after it are then out of date.
//   POST { reel: <reel's run id>, at: seconds } → { url } · 400 · 404 · 409

const NO_STORE = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const maxDuration = 120;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => null)) as { reel?: unknown; at?: unknown } | null;
    const at = typeof body?.at === "number" ? body.at : NaN;
    if (!body || typeof body.reel !== "string" || !Number.isFinite(at) || at < 0 || at > 600) return bad("Send { reel, at: the second to take, 0–600 }.");
    return NextResponse.json(await takeFrame(createAdminClient(), user, id.toLowerCase(), body.reel, at), { headers: NO_STORE });
  } catch (err) {
    if (err instanceof BatchRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}
