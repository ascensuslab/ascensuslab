import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { agencyVoices } from "@/lib/trending/agencyVoices";
import { TrendingSourceError } from "@/lib/trending/errors";

// The agency's model voices, for the Characters pages (docs/TRENDING.md "Agency voices"):
//   GET → { voices: [{ model, market, voice_id, voice_name, tags, note, sample_url, updated_at }], as_of, cached,
//           source: "agency" | "mock" }
// Read once an hour per server instance (src/lib/trending/agencyVoices.ts). Session auth; the agency's failures as in
// ../agency-names (502 / 504). Private, short browser cache (the listing is the agency's, but behind a session).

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
