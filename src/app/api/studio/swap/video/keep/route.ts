import { NextResponse, type NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { keepVideoTry } from "@/lib/characterSwap/videoKeep";

// Keep on a finished Character swap video (CSW4, 2026-12-01 — the handoff's section 5, "the brief's single Yes"): the try is
// marked kept (params.studio.swapVideo.kept = { at }; its tile and its Keep button show the green dot). Nothing else
// happens yet (README 11, open question 10). Session auth; the write is the account's run only, once it is done.
//   POST { id, kept? } → { id, kept: { at, by } | null }   (kept: false takes the mark off)

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = (await req.json().catch(() => null)) as { id?: unknown; kept?: unknown } | null;
  try {
    const r = await keepVideoTry(createAdminClient(), user.id, null, body?.id, body?.kept !== false);
    return NextResponse.json(r.ok ? { id: r.id, kept: r.kept } : { error: r.error }, { status: r.ok ? 200 : r.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
