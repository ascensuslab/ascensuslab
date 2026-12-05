import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { BRAND } from "@/lib/brand";
import { isClientEmail } from "@/lib/trending/hubAuto";
import { clientDomains } from "@/lib/voice/gate";
import { agencyVoices } from "@/lib/trending/agencyVoices";
import { TrendingSourceError } from "@/lib/trending/errors";

// The agency's model voices, for the Characters pages (docs/TRENDING.md "Agency voices"):
//   GET → { voices: [{ model, market, voice_id, voice_name, tags, note, sample_url, updated_at }], as_of, cached,
//           source: "agency" | "mock" }
// Read once an hour per server instance (src/lib/trending/agencyVoices.ts). Session auth; the agency's failures as in
// ../agency-names (502 / 504). Private, short browser cache (the listing is the agency's, but behind a session).
// RV1 (2026-12-05): client accounts (@clients.ascensuslab.com / the brand's client domain) never see agency voices →
// 404 { error: "not_found" }, as if the route did not exist.

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  if (isClientEmail(user.email, clientDomains(BRAND.clientEmailDomain))) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const out = await agencyVoices();
    return NextResponse.json(out, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
