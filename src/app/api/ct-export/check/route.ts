import type { NextRequest } from "next/server";
import { exportRoute } from "@/lib/ctExport/route";

// CT7 (2026-12-05, docs/changes/2026-12-05-ct7-export-audit-fixes.md) — the dry check before a send: the same body and
// answers as POST /api/ct-export with `dry: true` (the rules and her model only; nothing goes to the CRM's import).
// Its own path so the activity log (accountEvents NOT_LOGGED) leaves it out: a cancelled send logs nothing.

export async function POST(req: NextRequest) {
  return exportRoute(req, true);
}
