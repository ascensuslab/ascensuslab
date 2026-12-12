import type { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { copyRunPOST } from "../_lib/post";

// Trending · the price of a copy for the Lightbox (SP-W5 2, 2026-12-12): POST /api/trending/copy-run/price with
// copy-request.json's shape and dryRun: true → the price, the same handler as POST /api/trending/copy-run
// (../_lib/post.ts) with dryOnly: a body without dryRun → 400 (the Queue is POST /api/trending/copy-run). No config of
// its own, so it runs in the project's default function (copy-run's maxDuration 300 is bundled apart and cold); not
// logged (accountEvents NOT_LOGGED: a price is no person's act). scripts/warm-routes-golden.mts pins it.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return copyRunPOST(req, user, { dryOnly: true });
}
