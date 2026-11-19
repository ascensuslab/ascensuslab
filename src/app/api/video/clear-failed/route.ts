import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";

// "Clear failed": failed videos leave the Studio feed and a character's videos; History (and Costs, the reconcile sweep)
// still show them — nothing is deleted, the row only gets generations.dismissed_at.
//   POST {}                       → every failed row of the caller
//   POST { characterId: <uuid> }  → only the failed rows the character page lists (the character as ANY subject)
//     → { cleared: n, ids: string[] }
// The one write (service role, so the WHERE is the whole guard):
//   update generations set dismissed_at = now()
//   where user_id = <the session's user> and status = 'failed' and dismissed_at is null
//     and (mode in ('video', 'upscale') or (mode = 'model' and params->run->>kind in ('video', 'image') [and character_id is not null]))
//     [and (character_id = X or params->characterIds @> '["X"]' or params->run->>characterId = X)]
// user_id comes from the session cookie, never the body; the body can only NARROW the set. Failed model runs match what
// the feed shows (jobs.ts isFeedRun), so the count and the toast agree. A sound is never listed, so never cleared.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the rows "Clear failed" may touch (PostgREST or()): the bespoke videos, and the model runs the feed shows (video or
 *  image about a character) — the Studio's set */
const CLEARABLE_FEED = "mode.in.(video,upscale),and(mode.eq.model,params->run->>kind.in.(video,image),character_id.not.is.null)";
/** a character page's set: the same kinds; the character filter narrows it (an old run names X only in params.run) */
const CLEARABLE_FOR_CHARACTER = "mode.in.(video,upscale),and(mode.eq.model,params->run->>kind.in.(video,image))";

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;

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
      // only what the Studio feed and the character pages list, so the link's count and the toast agree (on a character page
      // the character filter below narrows it)
      .or(characterId ? CLEARABLE_FOR_CHARACTER : CLEARABLE_FEED)
      .is("dismissed_at", null);
    // two or() filters AND together in PostgREST (History's applyGenFilter relies on it too)
    if (characterId) {
      q = q.or(`character_id.eq.${characterId},params->characterIds.cs.["${characterId}"],params->run->>characterId.eq.${characterId}`);
    }
    const { data, error } = await q.select("id");
    if (error) return failed(error.message);
    const ids = (data ?? []).map((r: { id: string }) => r.id);
    return NextResponse.json({ cleared: ids.length, ids });
  } catch (err) {
    return failed(err);
  }
}
