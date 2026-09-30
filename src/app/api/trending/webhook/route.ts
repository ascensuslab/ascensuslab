import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

// Trending (2026-09-30, PLAN.md §4) — the agency's push, as promised to Adam this morning:
//   POST /api/trending/webhook · Authorization: Bearer <TRENDING_WEBHOOK_SECRET>
//   body { event: "item.created" | "item.updated" | "item.deleted", item: Item } → 200 { ok: true }, fast.
// No session (the secret is the auth — compared in constant time; unset secret = every call 401).
// v1 stores nothing: it checks the event and item.id, logs ONE line ("trending webhook: item.updated
// <id>") and answers; the page's poll (focus + every 3 min, `since`) stays the way changes arrive.
// Answers: bad / missing bearer 401 · unreadable body, unknown event, no item.id 400 · GET etc. 405
// (only POST is exported, like the other webhooks).
// NOTE: src/middleware.ts must let /api/trending/webhook through without a session (Glue for Fable) —
// until then Adam's calls get the middleware's 401 "not signed in".

const EVENTS = new Set(["item.created", "item.updated", "item.deleted"]);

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
  const body = (await req.json().catch(() => null)) as { event?: unknown; item?: unknown } | null;
  if (!body || typeof body.event !== "string" || !EVENTS.has(body.event)) {
    return NextResponse.json({ error: "event must be item.created, item.updated or item.deleted" }, { status: 400 });
  }
  const item = body.item && typeof body.item === "object" ? (body.item as { id?: unknown }) : null;
  const id = typeof item?.id === "string" || typeof item?.id === "number" ? String(item.id) : "";
  if (!id || id.length > 200) return NextResponse.json({ error: "item.id missing" }, { status: 400 });
  console.info(`trending webhook: ${body.event} ${id.replace(/[^\w.:-]/g, "_").slice(0, 80)}`);
  return NextResponse.json({ ok: true });
}
