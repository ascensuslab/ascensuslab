import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import type { TrendingProfilesAnswer } from "@/lib/trending/types";

// Trending · Profiles (2026-09-30, Adam's second tab) — the profiles the agency follows.
//   GET → { profiles: [{ handle, name, avatar_url, network, country, reel_count, last_check_at, status,
//          expected_count }], source: "agency" | "mock" }
// Session auth; the agency's failures as in ../route.ts (502 / 504).

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const source = getSource(user.id);
    const answer: TrendingProfilesAnswer = { profiles: await source.profiles(), source: source.kind };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
