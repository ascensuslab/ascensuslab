// POST /api/media/play { urls: [video URL, ≤ PLAY_ASK_MAX] } (VL1, 2026-12-14) — which of these videos have a playback
// copy (the light file the players show instead of a heavy original: lib/playCopy.ts). → { copies: { <url>: <copy URL> |
// null } }. A read only (one storage HEAD per candidate; POST because the URLs are long; not logged — accountEvents
// NOT_LOGGED). no-store: a copy is made a few seconds after its video settles, so a "none" may not hold for long.
// 400 a malformed body · 401 · 500.

import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { PLAY_ASK_MAX, readPlayCopiesBody } from "@/lib/playCopy";
import { playCopiesOf } from "@/lib/playCopyServer";

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const urls = readPlayCopiesBody(await req.json().catch(() => null));
  if (!urls) return NextResponse.json({ error: `Send { urls: [...] } with 1 to ${PLAY_ASK_MAX} https video URLs.` }, { status: 400 });
  try {
    return NextResponse.json({ copies: await playCopiesOf(urls) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failed(err);
  }
}
