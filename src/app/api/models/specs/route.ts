import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { videoSpecs } from "@/lib/models/videoSpecs";
import type { ModelSpecsAnswer } from "@/lib/models/videoPicker";

// Models — the chips' facts for Video Studio's picker (VP1, 2026-11-29; lib/models/videoSpecs.ts): read from each model's
// input schema, once per server instance (6 h), never per row in the browser.
//   GET ?kind=video → { specs: { [model id]: { res?: {min,max,up?,k2?}, dur?: {min,max}, audio?: true } } }
// A model whose inputs could not be read is absent. 401 not signed in · 400 another kind.

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const kind = req.nextUrl.searchParams.get("kind")?.trim().toLowerCase() || "video";
    if (kind !== "video") return NextResponse.json({ error: "kind must be video" }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const answer: ModelSpecsAnswer = { specs: await videoSpecs() };
    return NextResponse.json(answer, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (err) {
    return failed(err);
  }
}
