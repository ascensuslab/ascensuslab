import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { ProviderKeyConfigError } from "@/lib/secretBox";
import { checkHubCall } from "@/lib/trending/hubCalls";
import { hubCall } from "@/lib/trending/hub";

// POST /api/trending/hub { path, method?, body } — ONE call to Trend Hub AS THE PERSON (user.actorId — their own
// connection, never the account's; docs/TRENDING.md "Trend Hub both ways"). Session auth; the cross-site rule applies.
// The call must be on the allow-list (src/lib/trending/hubCalls.ts) — else 400. The body goes to the CRM as sent; its 2xx
// / 4xx come back as its own, 502 / 504 when it is down, 428 { code: "no_hub_connection" } without a live connection
// (hub.ts). The change comes back to the page through the mirror (the webhook, the hourly sync).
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
