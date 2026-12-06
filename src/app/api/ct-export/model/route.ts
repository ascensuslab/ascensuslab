import { NextRequest, NextResponse } from "next/server";
import { failed } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readModelBody } from "@/lib/ctExport/model";
import { ctCaller } from "@/lib/ctExport/crm";
import { dbCt, setCtModel } from "@/lib/ctExport/server";
import { badBody, requireCtUser } from "@/lib/ctExport/route";

// CT1 (2026-12-05) — her Content Tracker model, picked once: characters.settings.ct_model (no migration — the jsonb the
// characters already have; every other settings writer keeps it, charactersServer.updateCharacter).
//   POST { character_id, ct_model: string | null } → { ok: true, ct_model } (the CT's own spelling; null = cleared)
//     · not on the CT's list → 400 { error: "model_not_found", models } · not the account's character → 404
//     · the CRM down → 502 { error: "ct_unreachable" } (CT8: the relay refused → "relay_refused")
// Session auth (owner or manager); 403 { error: "not_connected" } off the agency gate.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireCtUser();
  if (!user) return refusal;
  const b = readModelBody(await req.json().catch(() => null));
  if ("error" in b) return badBody(b.error);
  try {
    const r = await setCtModel(dbCt(createAdminClient()), ctCaller(), user.id, b.ok.character_id, b.ok.ct_model);
    if (!r.ok) return NextResponse.json({ error: r.error, ...(r.models ? { models: r.models } : {}) }, { status: r.status });
    return NextResponse.json(r);
  } catch (err) {
    return failed(err);
  }
}
