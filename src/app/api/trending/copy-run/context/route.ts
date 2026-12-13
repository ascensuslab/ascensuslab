import type { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { makingGET } from "../_lib/making";

// Trending · a reel's making part for the Lightbox (SP-W5 2, 2026-12-12): GET /api/trending/copy-run/context?id=
// (../_lib/making.ts), from a route with NO config of its own, so it runs in the project's default function, which the
// pages' reads keep warm. CR2 (2026-12-13): the only copy-run route left (the Queue and the price went with the Copy
// sheet). scripts/warm-routes-golden.mts pins it.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return makingGET(req, user);
}
