import { NextRequest, NextResponse } from "next/server";
import { failed } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readExportBody } from "@/lib/ctExport/model";
import { ctCaller } from "@/lib/ctExport/crm";
import { dbCt, exportOutputs } from "@/lib/ctExport/server";
import { badBody, requireCtUser } from "@/lib/ctExport/route";

// CT1 (2026-12-05, docs/changes/2026-12-05-ct1-export-rules.md) — Export to Content Tracker. Only an output SAVED for a
// model goes (a pointer in a folder under her folder — src/lib/ctExport/model.ts eligibilityOf, re-checked here).
//   POST { items: [{ generation_id, media_index }] (1–50), character_id?, dry? } (CT2a: dry = the rules only, no import)
//     → { items: [{ labId, ok, state?, model?, already?, fileId?, error?, reason?, models?, characterIds? }] } (in order)
// Session auth (owner or manager), the account's rows only; 403 { error: "not_connected" } off the agency gate.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireCtUser();
  if (!user) return refusal;
  const b = readExportBody(await req.json().catch(() => null));
  if ("error" in b) return badBody(b.error);
  try {
    const items = await exportOutputs(dbCt(createAdminClient()), ctCaller(), user.id, b.ok.items, {
      characterId: b.ok.character_id,
      by: user.actorName || user.email || null,
      dry: !!b.ok.dry,
    });
    return NextResponse.json({ items });
  } catch (err) {
    return failed(err);
  }
}
