// POST /api/blueprints/frame { url, at } → { url }: one full-size PNG frame of a reel on our storage (the blueprint
// page's "Use this frame"). lib/blueprints/frameServer.ts does the work.

import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { FrameError, grabFrame, readFrameBody } from "@/lib/blueprints/frameServer";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readFrameBody(await req.json().catch(() => null));
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  try {
    const out = await grabFrame({ userId: user.id, ownerIds: user.ownerIds, url: read.url, at: read.at });
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof FrameError) return NextResponse.json({ error: err.message }, { status: err.status });
    return failed(err);
  }
}
