import { NextResponse } from "next/server";
import { ctCaller } from "@/lib/ctExport/crm";
import { ctAccountLock, ctModelsAnswer } from "@/lib/ctExport/server";
import { requireCtUser } from "@/lib/ctExport/route";

// CT1 (2026-12-05) — the Content Tracker's model names (the picker when her agency names match none).
//   GET → { models: string[] } · the CRM down → 502 { error: "ct_unreachable" } · CT8: the CT refused the CRM's own
//   signature → 502 { error: "relay_refused" }
// Session auth; 403 { error: "not_connected" } off the agency gate. CT7c: + account_lock ("on" | "off"): is the
// account allow-list (CT_EXPORT_ACCOUNT_IDS) active on this deploy — a plain word, never an id.

export async function GET() {
  const gate = await requireCtUser();
  if (!gate.user) return gate.refusal;
  const r = await ctModelsAnswer(ctCaller());
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 502 });
  return NextResponse.json({ models: r.models, account_lock: ctAccountLock() }, { headers: { "Cache-Control": "private, max-age=60" } });
}
