import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { getCatalogEntry, getModel, getModelReadme } from "@/lib/models/catalog";
import type { ModelInfoAnswer } from "@/lib/models/types";

// Models — one model's card (docs/MODELS.md §3 A, 2026-10-06): the catalog entry with its inputs normalised from
// the published schema (FieldSpec[], the endpoint, the result path, `unsupported` when we cannot run it), the
// provider's example inputs, and the readme (≤ 2,000 chars).
//   GET ?model=<id>  → ModelInfoAnswer { model: CatalogModel, readme: string | null }
// 401 not signed in · 400 no model · 404 an id the catalog does not hold · 502 the model's inputs could not be
// read right now (the schema fetch failed and no saved copy holds it). Never cached (Cache-Control: no-store).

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
