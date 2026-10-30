import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { isCatalogKind, listCatalog, refreshPrices, snapshotSyncedAt } from "@/lib/models/catalog";
import { listUnified, readProvidersParam, unifiedSyncedAt } from "@/lib/models/unified";
import type { ModelListAnswer, UnifiedListAnswer } from "@/lib/models/types";

// Models — the list (docs/MODELS.md §3 A, 2026-10-06): the curated set by default (curated.json's order), the
// whole snapshot with all=1. The Models page and anything else signed in read it; the MCP's list_models calls
// listCatalog directly.
//   GET ?all=1 &vertical=influencer &kind=video|image|audio|tools &q=kling  → ModelListAnswer
//       { models: CatalogEntry[], count, curated (false with all=1), pricesAsOf (the snapshot's syncedAt, or the daily
//       task's newer rows' — QP1: their prices overlay the snapshot's, catalog.ts refreshPrices) }
// PV1 (2026-10-30 — docs/MODELS.md "Providers (PV1)"): + &providers=all | atlas,openrouter,runpod → the ONE list over the
// providers (src/lib/models/unified.ts listUnified) → UnifiedListAnswer { models: AnyEntry[] (each with its `provider`),
// count, curated, providers, pricesAsOf, llmPricesAsOf }; `kind` may then also be llm | gpu. Without `providers` the answer
// is the media list as before (listCatalog — the editor's picker and every other reader; its entries now carry
// `provider: "atlas"`, set at load).
// 401 not signed in · 400 an unknown kind or provider. Never cached (Cache-Control: no-store).

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const sp = req.nextUrl.searchParams;
    const all = ["1", "true", "yes"].includes((sp.get("all") ?? "").toLowerCase());
    const kind = sp.get("kind")?.trim().toLowerCase() || undefined;
    const providersRaw = sp.get("providers");
    if (providersRaw !== null) {
      const providers = readProvidersParam(providersRaw);
      if (!providers) return NextResponse.json({ error: "providers is all, or a comma list of atlas, openrouter, runpod" }, { status: 400, headers: NO_STORE });
      if (kind !== undefined && !isCatalogKind(kind) && kind !== "llm" && kind !== "gpu") {
        return NextResponse.json({ error: "kind must be video, image, audio, tools, llm or gpu" }, { status: 400, headers: NO_STORE });
      }
      await refreshPrices();
      const models = listUnified({ all, kind, providers, vertical: sp.get("vertical") ?? undefined, query: sp.get("q") ?? undefined });
      const at = unifiedSyncedAt();
      const answer: UnifiedListAnswer = { models, count: models.length, curated: !all, providers, pricesAsOf: at.media, llmPricesAsOf: at.llm };
      return NextResponse.json(answer, { headers: NO_STORE });
    }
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
