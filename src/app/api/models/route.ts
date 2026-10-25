import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { isCatalogKind, listCatalog, refreshPrices, snapshotSyncedAt } from "@/lib/models/catalog";
import type { ModelListAnswer } from "@/lib/models/types";

// Models — the list (docs/MODELS.md §3 A, 2026-10-06): the curated set by default (curated.json's order), the
// whole snapshot with all=1. The Models page and anything else signed in read it; the MCP's list_models calls
// listCatalog directly.
//   GET ?all=1 &vertical=influencer &kind=video|image|audio|tools &q=kling  → ModelListAnswer
//       { models: CatalogEntry[], count, curated (false with all=1), pricesAsOf (the snapshot's syncedAt, or the daily
//       task's newer rows' — QP1: their prices overlay the snapshot's, catalog.ts refreshPrices) }
// 401 not signed in · 400 an unknown kind. Never cached (Cache-Control: no-store).

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const sp = req.nextUrl.searchParams;
    const all = ["1", "true", "yes"].includes((sp.get("all") ?? "").toLowerCase());
    const kind = sp.get("kind")?.trim().toLowerCase() || undefined;
    if (kind !== undefined && !isCatalogKind(kind)) {
      return NextResponse.json({ error: "kind must be video, image, audio or tools" }, { status: 400, headers: NO_STORE });
    }
    await refreshPrices();
    const models = listCatalog({ all, kind, vertical: sp.get("vertical") ?? undefined, query: sp.get("q") ?? undefined });
    const answer: ModelListAnswer = { models, count: models.length, curated: !all, pricesAsOf: snapshotSyncedAt() };
    return NextResponse.json(answer, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
