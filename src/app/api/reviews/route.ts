// GET /api/reviews?status=&kind=&cursor=&limit= — the reviews board's list (/reviews), newest first (Hairline A1; docs/REVIEWS.md).
//   → { reviews, names: { characters, workflows, runs }, next_cursor, tools } — `tools` = the MCP server's tool count
//     (the Connect button's "Connected · 78 tools"). A queued plan whose run ended outside a settle closes on this read.
import type { NextRequest } from "next/server";
import { REVIEW_KINDS, REVIEW_STATUSES, type ReviewKind, type ReviewStatus } from "@/lib/reviews/types";
import { listReviews, settleDue } from "@/lib/reviews/store";
import { mcpToolCount } from "@/lib/reviews/toolCount";
import { json, viewOf, withUser } from "./_lib";

export async function GET(req: NextRequest) {
  return withUser(async (userId, admin) => {
    const q = req.nextUrl.searchParams;
    const statuses = (q.get("status") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (statuses.some((s) => !(REVIEW_STATUSES as readonly string[]).includes(s))) return json({ error: `status: ${REVIEW_STATUSES.join(" | ")}` }, 400);
    const kind = q.get("kind") ?? "";
    if (kind && !(REVIEW_KINDS as readonly string[]).includes(kind)) return json({ error: `kind: ${REVIEW_KINDS.join(" | ")}` }, 400);
    const limit = Number(q.get("limit") ?? 100);
    const opts = {
      status: statuses.length ? (statuses as ReviewStatus[]) : undefined,
      kind: (kind || undefined) as ReviewKind | undefined,
      limit: Number.isFinite(limit) ? limit : 100,
      cursor: q.get("cursor"),
    };
    let page = await listReviews(admin, userId, opts);
    if (await settleDue(admin, userId, page.reviews)) page = await listReviews(admin, userId, opts);
    const [view, tools] = await Promise.all([viewOf(admin, userId, page.reviews), mcpToolCount().catch(() => null)]);
    return json({ ...view, next_cursor: page.next_cursor, tools });
  });
}
