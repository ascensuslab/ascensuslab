import { NextRequest, NextResponse, after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { deleteModelBrief, enqueueCopies, markDeleted, removeProfiles, storedEtag, upsertItem, upsertModelBrief, upsertProfile } from "@/lib/trending/store";
import { removeAccountType, upsertAccountType } from "@/lib/trending/accountTypes";
import { handleWebhook } from "@/lib/trending/webhook";
import { ringTrendingLive } from "@/lib/trending/live";

// Trending (2026-09-30, PLAN.md §4) — the agency's push, as promised to Adam this morning:
//   POST /api/trending/webhook · Authorization: Bearer <TRENDING_WEBHOOK_SECRET>
//   body { event: "item.created" | "item.updated" | "item.deleted", item: Item } → 200 { ok: true }, fast.
// No session (the secret is the auth — compared in constant time; unset secret = every call 401).
// v1 stores nothing: it checks the event and item.id, logs ONE line ("trending webhook: item.updated
// <id>") and answers; the page's poll (focus + every 3 min, `since`) stays the way changes arrive (until RT1, below).
// Answers: bad / missing bearer 401 · unreadable body, no event, no item.id / profile.handle 400 · an unknown event 200
// (ignored, E4) · GET etc. 405
// (only POST is exported, like the other webhooks).
// NOTE: src/middleware.ts must let /api/trending/webhook through without a session (Glue for Fable) —
// until then Adam's calls get the middleware's 401 "not signed in".
// Hairline E4 (2026-10-12, docs/TRENDING_PROFILE_MODELS_2026-10-12.md §3): `profile.updated` { profile: { handle,
// network, models, … } } — sent once, no retry, when a profile's models change → 200, one log line ("trending webhook:
// profile.updated <network>:<handle> models 2"). Nothing is stored: the app reads a profile's models live (the profiles
// list, a reel's profile_models — U6), so there is no copy to refresh. Any OTHER event is ignored with a 200 { ok: true,
// ignored: true } (the agency: "please ignore any unknown event value"); a malformed body is still a 400.
// T1 (2026-10-14, BRIEF §3 — docs/TRENDING.md "Stored (T1)"): the webhook now WRITES the store — item.created / updated
// → the row (+ its copy queued on the worker), item.deleted → deleted_at (row + files stay), profile.updated → the
// profile row. The logic is src/lib/trending/webhook.ts handleWebhook (the store golden runs it with fakes); the answers
// and the log lines are unchanged; a write that fails is logged and still a 200 (the agency never retries — the daily
// walk completes the store).
// RT1 (2026-10-31, docs/TRENDING.md "Live (RT1)"): the open Trending pages no longer wait for their 3-minute poll — a
// stored trend's item.created and an item.deleted RING them (webhook.ts decides when; live.ts ringTrendingLive sends
// one public Realtime Broadcast on `trending:live` over HTTP, 3 s at most). The ring runs AFTER the answer (next/server
// after()), so Adam's 200 never waits on Realtime and a failed ring is one log line. The 3-minute / focus poll stays as
// the fallback.
// SY1 (2026-10-31, docs/TRENDING.md "The mirror (SY1)"): the agency's mirror contract — items carry an `etag` (an
// item.updated with the etag we hold writes nothing), and six more events land here: profile.deleted (the profile, its
// library and its highlights hidden — soft), account_type.updated / .deleted, model_brief.updated / .deleted. Same
// answers, same one log line per event; the hourly mirror (src/trigger/trendingMirror.ts) is the net.

function bearerOk(header: string | null): boolean {
  const expected = process.env.TRENDING_WEBHOOK_SECRET;
  const given = /^Bearer\s+(.+)$/i.exec(header ?? "")?.[1]?.trim();
  if (!expected || !given) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!bearerOk(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "bad bearer" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  // made on the first write (inside handleWebhook's try: a server with no database still answers 200 + a log line)
  let admin: ReturnType<typeof createAdminClient> | null = null;
  const db = () => (admin ??= createAdminClient());
  const a = await handleWebhook(body, {
    upsertItem: (item, raw) => upsertItem(db(), item, raw),
    markDeleted: (id) => markDeleted(db(), id),
    upsertProfile: (raw) => upsertProfile(db(), raw),
    // CP1: the client counts the daily copy cap (store.ts enqueueCopies); only a trend is queued (webhook.ts)
    enqueueCopies: (ids) => enqueueCopies(db(), ids),
    // RT1: after the answer is sent (never throws — live.ts)
    ring: async (event) => after(() => ringTrendingLive(db(), event)),
    log: (line) => console.info(line),
    // SY1
    storedEtag: (id) => storedEtag(db(), id),
    removeProfile: (p) => removeProfiles(db(), [p]),
    upsertAccountType: (raw) => upsertAccountType(db(), raw),
    removeAccountType: (id) => removeAccountType(db(), id),
    upsertModelBrief: (raw) => upsertModelBrief(db(), raw),
    deleteModelBrief: (id) => deleteModelBrief(db(), id),
  });
  return NextResponse.json(a.body, { status: a.status });
}
