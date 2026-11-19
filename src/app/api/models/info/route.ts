import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { getCatalogEntry, getModel, getModelReadme } from "@/lib/models/catalog";
import type { ModelInfoAnswer } from "@/lib/models/types";

// Models — one model's card (docs/MODELS.md): the catalog entry with its inputs normalised from the published schema
// (FieldSpec[], the endpoint, the result path, `unsupported` when we cannot run it), example inputs, the readme (≤ 2,000).
//   GET ?model=<id>  → ModelInfoAnswer { model: CatalogModel, readme: string | null }
// 401 · 400 no model · 404 not in the catalog · 502 the inputs could not be read (schema fetch failed, no saved copy).
// Never cached.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const id = req.nextUrl.searchParams.get("model")?.trim() ?? "";
    if (!id) return NextResponse.json({ error: "send ?model=<model id>" }, { status: 400, headers: NO_STORE });
    if (!getCatalogEntry(id)) return NextResponse.json({ error: "unknown model" }, { status: 404, headers: NO_STORE });
    const [model, readme] = await Promise.all([getModel(id), getModelReadme(id)]);
    if (!model) {
      return NextResponse.json({ error: "this model's inputs could not be read right now — try again" }, { status: 502, headers: NO_STORE });
    }
    const answer: ModelInfoAnswer = { model, readme };
    return NextResponse.json(answer, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
