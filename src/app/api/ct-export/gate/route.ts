import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { BRAND } from "@/lib/brand";
import { ctAccountGate } from "@/lib/ctExport/server";

// OP5b (CT-5, 2026-12-07) — is this account on the agency's Content Tracker? The page's gate (useCtGate), answered from
// env + the session only (server.ts ctAccountGate, a pure function): no CRM round trip, so a slow or down CRM no longer
// hides the marks and the Send buttons, and an account off the gate gets 200 { connected: false } — not a 403 in the
// console of every Feed and Saved load.
//   GET → 200 { connected: boolean } · not signed in → 401 (requireActiveUser)
// The CRM's model list stays on GET /api/ct-export/models, read only when a picker needs it.

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const connected = ctAccountGate(user, process.env, BRAND.clientEmailDomain);
  return NextResponse.json({ connected }, { headers: { "Cache-Control": "private, max-age=60" } });
}
