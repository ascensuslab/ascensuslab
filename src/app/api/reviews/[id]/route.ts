// GET   /api/reviews/[id] → { review, names } (a queued plan whose run ended closes on this read)
// PATCH /api/reviews/[id] { items?: { <item key | output id>: {decision?, pick?, rank?, outfit?, keep_own_clothes?, note?}
//       | null }, settings_changes?: { <seg field key>: value } } → { review, names } — while the review waits; a
//       `reprices` field asks the engine again (Hairline A1; docs/REVIEWS.md "Routes")
import type { NextRequest } from "next/server";
import { DecisionsPatch } from "@/lib/reviews/types";
import { patchReview, readReview, settleDue } from "@/lib/reviews/store";
import { json, paramId, viewOf, withUser } from "../_lib";

// a re-price asks the engine for two dry runs (free, reads only)
export const maxDuration = 60;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const id = await paramId(ctx);
    let r = await readReview(admin, userId, id);
    if (!r) return json({ error: "No such review." }, 404);
    if (await settleDue(admin, userId, [r])) r = (await readReview(admin, userId, id)) ?? r;
    const v = await viewOf(admin, userId, [r]);
    return json({ review: v.reviews[0], names: v.names });
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const body = await req.json().catch(() => null);
    const p = DecisionsPatch.safeParse(body);
    if (!p.success) return json({ error: `Not saved — ${p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` }, 400);
    const r = await patchReview(admin, userId, await paramId(ctx), p.data);
    const v = await viewOf(admin, userId, [r]);
    return json({ review: v.reviews[0], names: v.names });
  });
}
