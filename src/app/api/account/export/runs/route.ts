import { NextRequest } from "next/server";
import { failed, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { exportGateOf, runsExport } from "@/lib/activityExportServer";

// Settings › Activity → Export runs (SR3 — docs/SETTINGS.md "Activity export").
//   GET ?from=<ISO instant>&to=<ISO instant, exclusive>&person=<user id, optional> → runs.csv (text/csv; charset=utf-8,
//       an attachment "ascensus-runs-<from day>-to-<to day>[-<person>].csv"): the ACCOUNT's runs of the range, newest first —
//       Started (UTC) · Person · What · Models · Character · Status · Cost USD · Outputs · Run id — Costs' ledger rows
//       (lib/costLedger.ts, the one money rule) grouped as Costs groups them; at most 100,000 rows (the last line says
//       so). OWNERS only (a manager → 403 in words); a bad range → 400 in words (at most 366 days).
// Session auth; read with the service role (lib/activityExportServer.ts). A GET is never logged.

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const admin = sessionAdmin();
    const { gate, refusal: no } = await exportGateOf(admin, user, req.nextUrl.searchParams);
    if (!gate) return no;
    return await runsExport(admin, gate);
  } catch (err) {
    return failed(err);
  }
}
