import { NextRequest, NextResponse } from "next/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import type { TrendingStatusAnswer } from "@/lib/trending/types";

// Trending (2026-09-30, PLAN.md §3–§4) — Mark done / Mark todo (and the silent "done" after a Send or
// Copy caption).
//   PATCH { status: "todo" | "done" } → { result: "ok" | "unsupported", status }
// "unsupported" (200): the agency has no status sync yet (its PATCH, v1.1 of the spec, answered 404 /
// 405 / 501) — the page keeps its local state and says so once. Bad id / status → 400; an item the
// mock no longer has → 404; the agency's failures → 502 / 504. Session auth.

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const { id } = await params;
  if (!ITEM_ID_RE.test(id)) return NextResponse.json({ error: "bad item id" }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { status?: unknown } | null;
  const status = body?.status;
  if (status !== "todo" && status !== "done") {
    return NextResponse.json({ error: 'status must be "todo" or "done"' }, { status: 400 });
  }
  try {
    const result = await getSource(user.id).setStatus(id, status);
    const answer: TrendingStatusAnswer = { result, status };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
