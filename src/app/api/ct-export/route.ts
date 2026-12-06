import type { NextRequest } from "next/server";
import { exportRoute } from "@/lib/ctExport/route";

// CT1 (2026-12-05, docs/changes/2026-12-05-ct1-export-rules.md) — Export to Content Tracker. Only an output SAVED for a
// model goes (a pointer in a folder under her folder — src/lib/ctExport/model.ts eligibilityOf, re-checked here).
//   POST { items: [{ generation_id, media_index, character_id? }] (1–50), character_id?, dry?, native_export?, replace? }
//   (CT10: `replace: true` with native_export on — re-export a done card's file with Native Export, replaced in place)
//     → { items: [{ labId, ok, state?, model?, already?, fileId?, error?, reason?, models?, characterIds? }] } (in order)
// CT7: the page's dry check goes to POST /api/ct-export/check (left out of the activity log): one row here = one send.
// Session auth (owner or manager), the account's rows only; 403 { error: "not_connected" } off the agency gate.

export async function POST(req: NextRequest) {
  return exportRoute(req, false);
}
