import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";

// Trending (2026-09-30, PLAN.md §4) — the filter lists behind the page's chips.
//   GET → { countries, networks, tags: {slug,name}[], models: {id,name}[], added_by: {id,name}[] }
// Session auth; the agency's failures as in ../route.ts (502 / 504).

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    return NextResponse.json(await getSource(user.id).meta());
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
