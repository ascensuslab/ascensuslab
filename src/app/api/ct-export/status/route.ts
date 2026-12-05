import { NextRequest, NextResponse } from "next/server";
import { failed } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readStatusBody } from "@/lib/ctExport/model";
import { ctCaller } from "@/lib/ctExport/crm";
import { readPendingCtNativeStatus } from "@/lib/ctExport/nativeDispatch";
import { dbCt, statusOfOutputs } from "@/lib/ctExport/server";
import { badBody, requireCtUser } from "@/lib/ctExport/route";

// CT1 (2026-12-05) — the Content Tracker's state of the account's outputs.
//   POST { items: [{ generation_id, media_index }] (1–200) }
//     → { items: [{ labId, ok, state?, model?, fileId?, duplicate?, error?, at?, by?, reason? }] } (in order; no state = the CT
//       never saw it; not the account's output → reason "not_an_output") · the CRM down → 502 { error: "ct_unreachable" } (CT8: or "relay_refused" / "ct_refused")
// Session auth (owner or manager); 403 { error: "not_connected" } off the agency gate.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireCtUser();
  if (!user) return refusal;
  const b = readStatusBody(await req.json().catch(() => null));
  if ("error" in b) return badBody(b.error);
  try {
    const r = await statusOfOutputs(dbCt(createAdminClient()), ctCaller(), user.id, b.ok, {
      pendingNativeStatus: readPendingCtNativeStatus,
    });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 502 });
    return NextResponse.json({ items: r.items });
  } catch (err) {
    return failed(err);
  }
}
