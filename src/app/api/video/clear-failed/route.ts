import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";

// "Clear failed" (phase-ah, 2026-09-26, Daniel): failed videos leave the Studio feed and a
// character's videos once cleared; History (and Costs, the batch monitor, the reconcile sweep)
// still show them — nothing is deleted, the row only gets generations.dismissed_at.
//   POST {}                       → every failed row of the caller
//   POST { characterId: <uuid> }  → only the failed rows the character page lists: the character
//                                   as ANY subject (character_id, or params.characterIds contains it)
//     → { cleared: n, ids: string[] } — the ids let the caller drop them from its state
// 401 not signed in · 400 a characterId that is not a uuid · 500 the update failed.
//
// The one write this route can make (service role, so the WHERE is the whole guard):
//   update generations set dismissed_at = now()
//   where user_id = <the session's user> and status = 'failed' and mode = 'video' and dismissed_at is null
//     [and (character_id = X or params->characterIds @> '["X"]')]
// user_id comes from the session cookie, never the body; the body can only NARROW the set.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const body: unknown = await req.json().catch(() => null);
    const raw = body && typeof body === "object" ? (body as { characterId?: unknown }).characterId : undefined;
    // the id is interpolated into a PostgREST or() filter below: a strict uuid, nothing else
    if (raw != null && (typeof raw !== "string" || !UUID_RE.test(raw))) {
      return NextResponse.json({ error: "bad characterId" }, { status: 400 });
    }
    const characterId = typeof raw === "string" ? raw.toLowerCase() : null;

    let q = createAdminClient()
      .from("generations")
      .update({ dismissed_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("status", "failed")
      // videos only: the Studio feed and the character pages list videos, so the link's count
      // and the toast agree; old image rows were never shown there (Fable, 2026-09-26)
      .in("mode", ["video", "upscale"])
      .is("dismissed_at", null);
    if (characterId) q = q.or(`character_id.eq.${characterId},params->characterIds.cs.["${characterId}"]`);
    const { data, error } = await q.select("id");
    if (error) return failed(error.message);
    const ids = (data ?? []).map((r: { id: string }) => r.id);
    return NextResponse.json({ cleared: ids.length, ids });
  } catch (err) {
    return failed(err);
  }
}
