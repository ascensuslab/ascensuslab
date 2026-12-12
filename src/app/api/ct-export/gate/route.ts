import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { ctUserAllowed } from "@/lib/ctExport/route";

// OP5b (CT-5, 2026-12-07) — may this person use Send to Content Tracker? The page's gate (useCtGate), with no CRM round
// trip, so a slow or down CRM never hides the marks and the Send buttons, and a person off the gate gets
// 200 { connected: false } — not a 403 in the console of every Feed and Saved load.
// CT12 (2026-12-12): answered from the person's Trend Hub connection (Settings › Trend Hub; lib/ctExport/route.ts
// ctUserAllowed — one row read) instead of an account list. Not cached, so a Connect or Disconnect shows on the next page.
//   GET → 200 { connected: boolean } · not signed in → 401 (requireActiveUser)
// The CRM's model list stays on GET /api/ct-export/models, read only when a picker needs it.

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const connected = await ctUserAllowed(user);
  return NextResponse.json({ connected }, { headers: { "Cache-Control": "private, no-store" } });
}
