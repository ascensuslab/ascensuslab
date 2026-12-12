import type { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { makingGET } from "./_lib/making";
import { copyRunPOST } from "./_lib/post";

// Queue from Trending (src/lib/trending/copyRun.ts is the work).
//   POST copy-request.json's shape → { run_id, items: [{ reel_id, run_id }] } · with dryRun: true → the price (the run
//        route's own dry run of one run)
//   GET  ?id=<feed item id> → the lightbox's making part for one reel: { item | null (not a reel / gone),
//        for_character_id (by the agency's names — the reel's own, else its profile's), done_for, copies }
// Session auth. A refusal of the run route passes through with its status and words.
// SP-W5 2 (2026-12-12): the Trending Lightbox's two reads per reel opened go to config-free siblings, so they run in the
// project's default function (warm from the pages' reads) instead of this maxDuration 300 one (bundled apart, warmed
// only by the Queue and a few long POSTs): GET ./context?id= (the making part, ./_lib/making.ts) and POST ./price (the
// dry run only; not logged — it was an account event "Started a copy" on every open). One code path: both POSTs are
// ./_lib/post.ts copyRunPOST (the price with dryOnly). The Queue stays here.
// SP-W5 2b: every method opens with its own requireActiveUser and hands the user to the handler (hardening E reads the
// gate in each route file).

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return copyRunPOST(req, user);
}

// SP-W5 2: the Lightbox asks GET /api/trending/copy-run/context (the same handler, the default function); this one stays
// for any other caller
export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return makingGET(req, user);
}
