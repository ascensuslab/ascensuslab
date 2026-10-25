// The reviews routes' shared scaffolding (Hairline A1, 2026-10-12; docs/REVIEWS.md "Routes"): the session first, the
// service-role client scoped to that user, a ReviewError → its status and words, anything else → 500 in words.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { ReviewError, namesFor, type ReviewNamesMap } from "@/lib/reviews/store";
import type { ReviewRow } from "@/lib/reviews/types";

const NO_STORE = { "Cache-Control": "no-store" };
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function withUser(work: (userId: string, admin: SupabaseClient) => Promise<Response>): Promise<Response> {
  try {
    const { user, refusal } = await requireActiveUser(); // 401 not signed in · 403 deactivated · 503 not checkable (H1)
    if (!user) return refusal;
    return await work(user.id, createAdminClient());
  } catch (e) {
    if (e instanceof ReviewError) return json({ error: e.message }, e.status);
    const words = e instanceof Error ? e.message : String(e);
    console.error(`reviews route: ${words}`);
    return json({ error: words || "Something went wrong." }, 500);
  }
}

export async function paramId(ctx: { params: Promise<{ id: string }> }): Promise<string> {
  return String((await ctx.params).id ?? "").trim();
}

/** what a view of reviews carries: the rows + the names their cards print + their runs' states */
export async function viewOf(admin: SupabaseClient, userId: string, rows: ReviewRow[]): Promise<{ reviews: ReviewRow[]; names: ReviewNamesMap }> {
  return { reviews: rows, names: await namesFor(admin, userId, rows) };
}
