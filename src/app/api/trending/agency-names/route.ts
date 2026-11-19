import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { agencyNames } from "@/lib/trending/agencyNames";
import { TrendingSourceError, getSource } from "@/lib/trending/source";

// The names the agency knows our characters by, for the character page's agency-names picker (docs/TRENDING.md):
//   GET → { names: string[] (the agency's spelling, sorted), source: "agency" | "mock", as_of, cached }
// Read once per 10 minutes (src/lib/trending/agencyNames.ts). Session auth; the agency's failures as in ../meta (502 / 504).
// Private, short browser cache (per agency, not per user, but behind a session).

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const out = await agencyNames(getSource(user.id));
    return NextResponse.json(out, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
