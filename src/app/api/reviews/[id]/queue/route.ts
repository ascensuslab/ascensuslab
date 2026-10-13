// POST /api/reviews/[id]/queue — a plan's Queue (D16: no confirm; the button carries the count and the price): locks the
// review, starts ONE workflow run of the approved items (over the budget cap: the first that fit) through the engine's
// run route, writes run_ids, status queued → { review, names, runId }. The run is created and woken here; the page then
// nudges it (POST /api/workflows/advance) and the minute tick takes what is left. When it settles, the settle hook marks
// the plan done and the app presents its Results review (Hairline A1; docs/REVIEWS.md).
import type { NextRequest } from "next/server";
import { queueReview } from "@/lib/reviews/store";
import { json, paramId, viewOf, withUser } from "../../_lib";

export const maxDuration = 120;

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const { review, runId } = await queueReview(admin, userId, await paramId(ctx));
    const v = await viewOf(admin, userId, [review]);
    return json({ review: v.reviews[0], names: v.names, runId });
  });
}
