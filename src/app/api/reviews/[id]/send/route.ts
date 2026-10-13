// POST /api/reviews/[id]/send — Send on a Sources / Results / Compare / Custom review: status marked, locked (the agent's
// get_review reads the picks) → { review, names } (Hairline A1; docs/REVIEWS.md).
import type { NextRequest } from "next/server";
import { sendReview } from "@/lib/reviews/store";
import { json, paramId, viewOf, withUser } from "../../_lib";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const r = await sendReview(admin, userId, await paramId(ctx));
    const v = await viewOf(admin, userId, [r]);
    return json({ review: v.reviews[0], names: v.names });
  });
}
