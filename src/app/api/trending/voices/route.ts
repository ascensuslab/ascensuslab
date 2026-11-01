import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { agencyVoices } from "@/lib/trending/agencyVoices";
import { TrendingSourceError } from "@/lib/trending/errors";

// VO1 (2026-11-01 — opus5-changes/2026-11-01-agency-voices/BRIEF.md; docs/TRENDING.md "Agency voices (VO1)") — the agency's
// model voices, for the Characters pages (a character's voice tiles, the cards' "Voice" chip):
//   GET → { voices: [{ model, market, voice_id, voice_name, tags, note, sample_url, updated_at }], as_of, cached,
//           source: "agency" | "mock" }
// The agency's GET /api/v1/voices, read once an hour per server instance (src/lib/trending/agencyVoices.ts — every row
// checked, a sample only on the agency's media host or our storage). Session auth; the agency's failures as in
// ../agency-names (502 / 504). Private, short browser cache (the listing is the agency's, not the user's, but behind a
// session). No /speak here (VO2, parked).

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const out = await agencyVoices();
    return NextResponse.json(out, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
