import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { timingOf, type Timings } from "@/lib/serverTiming";
import { readMadeBody } from "@/lib/studio/alreadyMade";
import { MADE_TIMING_PARTS, readAlreadyMade, type MadePart } from "@/lib/studio/alreadyMadeServer";

// AM1 (2026-12-14): was this photo already made for this character? Read only (a POST because the files' keys are long).
//   POST { characterId, runs?: [run id], files?: [file key], find?: boolean } → { runs: MadeRun[] }
//     `runs` = runs the browser knows by themselves (a Trending original's, from its uses), `files` = the bar's other photos
//     (lib/studio/alreadyMade.ts fileKeyOf), `find: false` = do not look for the files' runs, only read the runs named
// Service role, scoped by the acting account. 400 a malformed body · 401 · 500 on a database error (the bar shows nothing).
// Server-Timing: gate · runs · outputs (beside the children and the folders) · saved · n (the runs found).

export async function POST(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const t: Timings<MadePart> = { gate: performance.now() - t0 };
  const ask = readMadeBody(await req.json().catch(() => null));
  if (!ask) return NextResponse.json({ error: "bad question" }, { status: 400 });
  try {
    const runs = ask.runs.length || ask.files.length ? await readAlreadyMade(createAdminClient(), user.id, ask, t) : [];
    return NextResponse.json({ runs }, { headers: { "Server-Timing": timingOf(MADE_TIMING_PARTS, t) } });
  } catch (e) {
    return failed(e);
  }
}
