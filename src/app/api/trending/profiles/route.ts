import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { timedPart } from "@/lib/serverTiming";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { profilesTimingOf, type ProfilesTimings } from "@/lib/trending/profilesTiming";
import type { TrendingProfilesAnswer } from "@/lib/trending/types";

// Trending · the profiles the agency follows.
//   GET → { profiles: [{ handle, name, avatar_url, network, country, reel_count, last_check_at, status,
//          expected_count }], source: "agency" | "mock" }
// Session auth; the agency's failures as in ../route.ts (502 / 504).
// Server-Timing (W7 P1a, 2026-12-13; lib/trending/profilesTiming.ts): gate, read, rows, types, json (ms) + bytes (the
// body's size, in the dur field). Measure only: the same body NextResponse.json sent.

export async function GET() {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: ProfilesTimings = { gate: performance.now() - t0 };
  try {
    const source = getSource(user.id);
    const answer: TrendingProfilesAnswer = { profiles: await timedPart(t, "read", () => source.profiles(t)), source: source.kind };
    // the same body NextResponse.json(answer) sends, its JSON timed and sized
    const j0 = performance.now();
    const body = JSON.stringify(answer);
    t.json = performance.now() - j0;
    t.bytes = Buffer.byteLength(body);
    return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": profilesTimingOf(t) } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
