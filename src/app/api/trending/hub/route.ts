import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { ProviderKeyConfigError } from "@/lib/secretBox";
import { checkHubCall } from "@/lib/trending/hubCalls";
import { hubCall } from "@/lib/trending/hub";

// POST /api/trending/hub { path, method?, body } — ONE call to Trend Hub AS THE PERSON (TH2, 2026-11-01 — the agency's
// contract §2; docs/TRENDING.md "Trend Hub both ways (TH2)"). Session auth; the middleware's cross-site rule applies.
// The call must be on the allow-list (src/lib/trending/hubCalls.ts — the four paths, their actions, PUT only to add by link,
// never list "track", ≤ 16 KB, ≤ 200 ids) — else 400 "Not a Trend Hub call this app makes." The body goes to the CRM as
// sent; the answer comes back as the CRM's (2xx), its 4xx with its own words, 502 / 504 when it is down, 428
// { code: "no_hub_connection" } without a live connection (src/lib/trending/hub.ts — the one mapping). The change comes
// back to the page by the mirror (the webhook, the hourly sync). TH3 builds the new edit surfaces on this route.
// TM1: the call goes as the PERSON (user.actorId — their own connection), never as the account.
export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const checked = checkHubCall(await req.json().catch(() => null));
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  try {
    const a = await hubCall(createAdminClient(), user.actorId, checked.call);
    return NextResponse.json(a.data, { status: a.status, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failed(err, err instanceof ProviderKeyConfigError ? 503 : 500);
  }
}
