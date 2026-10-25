import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError } from "@/lib/trending/errors";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { PrepareError, reelClip } from "@/lib/studio/prepare";

// The Studio's clip from a reel (slice ST1, 2026-10-17; moved from M1's /api/playground/clip): POST { reel_id } → our
// stored copy of it { reel_id, url, seconds, handle, network, poster } — the store's shared copy when it landed, else the
// per-user copy first (copy.ts copyMany, as the copy-run route does). Nothing is spent. Session auth.

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = (await req.json().catch(() => null)) as { reel_id?: unknown } | null;
  const id = typeof body?.reel_id === "string" ? body.reel_id.trim() : "";
  if (!ITEM_ID_RE.test(id)) return NextResponse.json({ error: "Send { reel_id: <a feed item's id> }." }, { status: 400 });
  try {
    return NextResponse.json(await reelClip(user.id, id), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof PrepareError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("studio clip:", err instanceof Error ? err.message : err);
    return failed(err);
  }
}
