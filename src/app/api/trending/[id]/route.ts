import { NextRequest, NextResponse } from "next/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { MAX_MODEL_NAME, MAX_MODELS_DONE, type TrendingModelsAnswer, type TrendingStatusAnswer } from "@/lib/trending/types";

// Trending (2026-09-30, PLAN.md §3–§4) — Mark done / Mark todo (and the silent "done" after a Send or
// Copy caption).
//   PATCH { status: "todo" | "done" } → { result: "ok" | "unsupported", status }
// "unsupported" (200): the agency has no status sync yet (its PATCH, v1.1 of the spec, answered 404 /
// 405 / 501) — the page keeps its local state and says so once. Bad id / status → 400; an item the
// mock no longer has → 404; the agency's failures → 502 / 504. Session auth.
// Done by (2026-09-30): OR { models_done: string[] } → { result, models_done } — replaces the item's list
// (≤ 20 names, each 1–40 characters after trimming, deduped; anything else → 400). The agency's own 400 /
// 422 comes back as 400 with ITS text, so the page's toast shows Adam's words verbatim.

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const { id } = await params;
  if (!ITEM_ID_RE.test(id)) return NextResponse.json({ error: "bad item id" }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { status?: unknown; models_done?: unknown } | null;
  if (body && "models_done" in body) {
    const raw = body.models_done;
    if (!Array.isArray(raw) || raw.length > MAX_MODELS_DONE || !raw.every((n) => typeof n === "string" && n.trim().length >= 1 && n.trim().length <= MAX_MODEL_NAME)) {
      return NextResponse.json({ error: `models_done must be a list of up to ${MAX_MODELS_DONE} names, each 1–${MAX_MODEL_NAME} characters` }, { status: 400 });
    }
    const names = [...new Set((raw as string[]).map((n) => n.trim()))];
    try {
      const result = await getSource(user.id).setModelsDone(id, names);
      const answer: TrendingModelsAnswer = { result, models_done: names };
      return NextResponse.json(answer);
    } catch (err) {
      if (err instanceof TrendingSourceError) return failed(err, err.status);
      return failed(err);
    }
  }
  const status = body?.status;
  if (status !== "todo" && status !== "done") {
    return NextResponse.json({ error: 'send { status: "todo" | "done" } or { models_done: [names] }' }, { status: 400 });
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
