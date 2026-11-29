import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { pickerSpecs } from "@/lib/models/pickerSpecs";
import type { EngineSpecsAnswer } from "@/lib/models/enginePicker";

// Models — the chips' facts for the Studio's engine pickers (VP1 video, IP1 image, 2026-11-29; lib/models/pickerSpecs.ts):
// read from each model's input schema, once per server instance and kind (6 h), never per row in the browser.
//   GET ?kind=video → { specs: { [model id]: { res?: {min,max,up?,k2?}, dur?: {min,max}, audio?: true } } }
//   GET ?kind=image → { specs: { [model id]: { size?: {min,max,k?} (long side, px), refs?: {min,max} } } }
// A model whose inputs could not be read is absent. 401 not signed in · 400 another kind.

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const kind = req.nextUrl.searchParams.get("kind")?.trim().toLowerCase() || "video";
    if (kind !== "video" && kind !== "image") return NextResponse.json({ error: "kind must be video or image" }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const answer: EngineSpecsAnswer = { specs: await pickerSpecs(kind) };
    return NextResponse.json(answer, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (err) {
    return failed(err);
  }
}
