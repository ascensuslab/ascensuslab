import { NextResponse } from "next/server";
import { ctCaller } from "@/lib/ctExport/crm";
import { ctModels } from "@/lib/ctExport/server";
import { requireCtUser } from "@/lib/ctExport/route";

// CT1 (2026-12-05) — the Content Tracker's model names (the picker when her agency names match none).
//   GET → { models: string[] } · the CRM down → 502 { error: "ct_unreachable" }
// Session auth; 403 { error: "not_connected" } off the agency gate. CT7b: + owner_check ("ok" | "owner_missing" |
// "owner_client" | "unchecked"), the diagnostic-only owner check (never an e-mail, never an id).

export async function GET() {
  const gate = await requireCtUser({ ownerCheck: true });
  if (!gate.user) return gate.refusal;
  const models = await ctModels(ctCaller());
  if (!models) return NextResponse.json({ error: "ct_unreachable" }, { status: 502 });
  return NextResponse.json({ models, owner_check: gate.ownerCheck }, { headers: { "Cache-Control": "private, max-age=60" } });
}
