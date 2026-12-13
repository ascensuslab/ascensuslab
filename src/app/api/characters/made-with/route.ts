import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readUuid } from "@/lib/charactersServer";
import { MADE_WITH_MAX_IDS, MADE_WITH_PAGE, madeWithRows, readRowRuns } from "@/lib/characterRowsServer";
import { olderThanFilter } from "@/components/feed/olderRows";
import { readSheetHidden } from "@/lib/sheetBuildsServer";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";

// A character's "made with" rows (the character page's grid) — the Feed's row columns (lib/jobs ROW_COLUMNS).
//   GET ?id=<character>                     → { rows } the newest page (200), newest first by created_at, then id
//   GET ?id=…&at=<created_at>&atId=<row id> → { rows } the next page older than that row (feed/olderRows cursor)
//   GET ?id=…&ids=a,b                       → { rows } those rows only (the in-flight re-read, ≤ 40)
// SP-W5 2 (2026-12-12): a page (the newest, or older than a row) also answers `runs` + `runsAsked`: the workflow runs its
// rows name and their batches (characterRowsServer readRowRuns), which the page lays into the Feed's runs store
// (useFeedRuns noteRuns) instead of reading them from the browser in two more trips. A failed runs read → no `runs`:
// the page reads them itself, as before. The in-flight re-read carries none (its rows' runs came with their page).
// SH1 (2026-12-13): a page also answers `sheetHidden` — the ids her grid hides as sheet builds (lib/sheetBuilds.ts): with
// the newest page her whole stored list plus the page's rows of marked runs, with an older page those rows. A failed read
// → no `sheetHidden`: the grid hides nothing, as before.
// Service role, scoped to the account's rows (src/lib/characterRowsServer.ts says why the server reads them). Reads only.
// C4 (2026-12-13): every 200 answers a Server-Timing header — measure only, the same reads and the same body:
//   gate (the session + the lock check) · rows (her rows) · runs (their runs, two rounds) · sheet (her sheet builds;
//   runs and sheet go out together) · json (the body's JSON) · bytes (its size, in the dur field) · n (the rows).

const MADE_WITH_TIMING_PARTS = ["gate", "rows", "runs", "sheet", "json", "bytes", "n"] as const;
type MadeWithPart = (typeof MADE_WITH_TIMING_PARTS)[number];
/** the same body NextResponse.json sends, with its JSON timed and sized into the header */
function timedJson(t: Timings<MadeWithPart>, answer: { rows: unknown[] } & Record<string, unknown>): NextResponse {
  const j0 = performance.now();
  const body = JSON.stringify(answer);
  t.json = performance.now() - j0;
  t.bytes = Buffer.byteLength(body);
  t.n = answer.rows.length;
  return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": timingOf(MADE_WITH_TIMING_PARTS, t) } });
}

const AT_RE = /^\d{4}-\d{2}-\d{2}[T ][\d:.]+(Z|[+-]\d{2}(:?\d{2})?)?$/;

export async function GET(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: Timings<MadeWithPart> = { gate: performance.now() - t0 };
  const q = req.nextUrl.searchParams;
  const id = readUuid(q.get("id"));
  if (!id) return NextResponse.json({ error: "character not found" }, { status: 404 });
  const ids = (q.get("ids") ?? "")
    .split(",")
    .map((x) => readUuid(x.trim()))
    .filter((x): x is string => !!x)
    .slice(0, MADE_WITH_MAX_IDS);
  const at = q.get("at");
  if (at !== null && !AT_RE.test(at)) return NextResponse.json({ error: "bad cursor" }, { status: 400 });
  const atId = readUuid(q.get("atId"));
  try {
    const admin = createAdminClient();
    let read = madeWithRows(admin, user.id, id);
    if (q.has("ids")) {
      if (!ids.length) return timedJson(t, { rows: [] });
      read = read.in("id", ids);
    } else if (at) {
      // OP8 (PF-8): the bound again as a plain filter, so the created_at index can start at the cursor
      read = read.or(olderThanFilter({ at, id: atId })).lte("created_at", at);
    }
    const { data, error } = await timedPart(t, "rows", async () => await read.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(MADE_WITH_PAGE));
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { params?: unknown }[];
    if (q.has("ids")) return timedJson(t, { rows });
    const [runs, sheetHidden] = await Promise.all([
      timedPart(t, "runs", () => readRowRuns(admin, user.id, rows)),
      timedPart(t, "sheet", () => readSheetHidden(admin, user.id, id, rows as { id?: unknown; params?: unknown }[], !at)),
    ]);
    return timedJson(t, { rows, ...(runs ? { runs: runs.runs, runsAsked: runs.asked } : {}), ...(sheetHidden ? { sheetHidden } : {}) });
  } catch (e) {
    return failed(e);
  }
}
