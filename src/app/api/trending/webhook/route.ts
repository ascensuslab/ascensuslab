import { NextRequest, NextResponse, after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { deleteModelBrief, enqueueCopies, markDeleted, removeProfiles, storedEtag, upsertItem, upsertModelBrief, upsertProfile } from "@/lib/trending/store";
import { removeAccountType, upsertAccountType } from "@/lib/trending/accountTypes";
import { handleWebhook } from "@/lib/trending/webhook";
import { ringTrendingLive } from "@/lib/trending/live";

// The agency's push (docs/TRENDING.md): POST /api/trending/webhook · Authorization: Bearer <TRENDING_WEBHOOK_SECRET>,
// body { event, item | profile | … } → 200 { ok: true }, fast. No session: the secret is the auth (constant-time compare;
// unset secret = every call 401). src/middleware.ts lets this path through without a session.
// Events: item.created / .updated (the row + its copy queued; an item.updated with the etag we hold writes nothing),
// item.deleted (deleted_at — row and files stay), profile.updated / .deleted (soft), account_type.updated / .deleted,
// model_brief.updated / .deleted. Any other event → 200 { ok: true, ignored: true } (the agency asks us to ignore unknown
// events); a malformed body → 400; non-POST → 405. One log line per event.
// The logic is src/lib/trending/webhook.ts handleWebhook. A failed write is logged and still a 200 (the agency never
// retries; the hourly mirror, src/trigger/trendingMirror.ts, is the net). New/deleted trends ring the open Trending pages
// (live.ts, a Realtime Broadcast) AFTER the answer (next/server after()), so the 200 never waits on Realtime.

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
    // the client counts the daily copy cap (store.ts enqueueCopies); only a trend is queued (webhook.ts)
    enqueueCopies: (ids) => enqueueCopies(db(), ids),
    // after the answer is sent (never throws — live.ts)
    ring: async (event) => after(() => ringTrendingLive(db(), event)),
    log: (line) => console.info(line),
    storedEtag: (id) => storedEtag(db(), id),
    removeProfile: (p) => removeProfiles(db(), [p]),
    upsertAccountType: (raw) => upsertAccountType(db(), raw),
    removeAccountType: (id) => removeAccountType(db(), id),
    upsertModelBrief: (raw) => upsertModelBrief(db(), raw),
    deleteModelBrief: (id) => deleteModelBrief(db(), id),
  });
  return NextResponse.json(a.body, { status: a.status });
}
