import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { BRAND } from "@/lib/brand";
import { isClientEmail } from "@/lib/trending/hubAuto";
import { VOICES_OFF, clientDomains } from "@/lib/voice/gate";
import { agencyVoices } from "@/lib/trending/agencyVoices";
import { TrendingSourceError } from "@/lib/trending/errors";

// The agency's model voices, for the Characters pages (docs/TRENDING.md "Agency voices"):
//   GET → { voices: [{ model, market, voice_id, voice_name, tags, note, sample_url, updated_at }], as_of, cached,
//           source: "agency" | "mock" }
// Read once an hour per server instance (src/lib/trending/agencyVoices.ts). Session auth; the agency's failures as in
// ../agency-names (502 / 504). Private, short browser cache (the listing is the agency's, but behind a session).
// RV1 (2026-12-05): client accounts (@clients.ascensuslab.com / the brand's client domain) never see agency voices.
// OP5a A4 (2026-12-07): they are answered 200 { off: true, voices: [] } (the listing never read) instead of a 404 that
// showed as a red console error on every Characters load. Never cached: a browser cache is per URL, not per account.


export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  if (isClientEmail(user.email, clientDomains(BRAND.clientEmailDomain))) return NextResponse.json(VOICES_OFF, { headers: { "Cache-Control": "private, no-store" } });
  try {
    const out = await agencyVoices();
    return NextResponse.json(out, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
