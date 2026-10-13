import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

// Trending (2026-09-30, PLAN.md §4) — the agency's push, as promised to Adam this morning:
//   POST /api/trending/webhook · Authorization: Bearer <TRENDING_WEBHOOK_SECRET>
//   body { event: "item.created" | "item.updated" | "item.deleted", item: Item } → 200 { ok: true }, fast.
// No session (the secret is the auth — compared in constant time; unset secret = every call 401).
// v1 stores nothing: it checks the event and item.id, logs ONE line ("trending webhook: item.updated
// <id>") and answers; the page's poll (focus + every 3 min, `since`) stays the way changes arrive.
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

const EVENTS = new Set(["item.created", "item.updated", "item.deleted"]);
const PROFILE_EVENT = "profile.updated";
const clean = (s: string, n = 80) => s.replace(/[^\w.:@-]/g, "_").slice(0, n);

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
  const body = (await req.json().catch(() => null)) as { event?: unknown; item?: unknown; profile?: unknown } | null;
  if (!body || typeof body.event !== "string" || !body.event.trim()) {
    return NextResponse.json({ error: "the body is { event, item } or { event, profile }" }, { status: 400 });
  }
  if (body.event === PROFILE_EVENT) {
    const p = body.profile && typeof body.profile === "object" ? (body.profile as { handle?: unknown; network?: unknown; models?: unknown }) : null;
    const handle = typeof p?.handle === "string" ? p.handle : "";
    if (!handle || handle.length > 200) return NextResponse.json({ error: "profile.handle missing" }, { status: 400 });
    const network = typeof p?.network === "string" ? p.network : "?";
    const models = Array.isArray(p?.models) ? p.models.length : 0;
    console.info(`trending webhook: ${PROFILE_EVENT} ${clean(network, 20)}:${clean(handle)} models ${models}`);
    return NextResponse.json({ ok: true });
  }
  if (!EVENTS.has(body.event)) {
    console.info(`trending webhook: ignored event ${clean(body.event, 40)}`);
    return NextResponse.json({ ok: true, ignored: true });
  }
  const item = body.item && typeof body.item === "object" ? (body.item as { id?: unknown }) : null;
  const id = typeof item?.id === "string" || typeof item?.id === "number" ? String(item.id) : "";
  if (!id || id.length > 200) return NextResponse.json({ error: "item.id missing" }, { status: 400 });
  console.info(`trending webhook: ${body.event} ${id.replace(/[^\w.:-]/g, "_").slice(0, 80)}`);
  return NextResponse.json({ ok: true });
}
