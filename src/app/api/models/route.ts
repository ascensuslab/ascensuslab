import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { isCatalogKind, listCatalog, refreshPrices, snapshotSyncedAt } from "@/lib/models/catalog";
import { listUnified, readProvidersParam, unifiedSyncedAt } from "@/lib/models/unified";
import { GRID_VIEW, gridAnswerOf } from "@/lib/models/gridShape";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";
import type { ModelListAnswer, UnifiedListAnswer } from "@/lib/models/types";

// Models — the list (docs/MODELS.md): the curated set by default (curated.json's order), the whole snapshot with all=1.
// The MCP's list_models calls listCatalog directly.
//   GET ?all=1 &vertical=influencer &kind=video|image|audio|tools &q=kling  → ModelListAnswer
//       { models, count, curated, pricesAsOf (the snapshot's syncedAt, or the daily price task's newer rows') }
//   + &providers=all | atlas,openrouter,runpod → the ONE list over the providers (src/lib/models/unified.ts listUnified)
//       → UnifiedListAnswer (each entry with its `provider`; + llmPricesAsOf); `kind` may then also be llm | gpu.
//   + &view=grid (PG-G1, with providers only) → GridListAnswer: the same list in the Playground grid's shape (the fields
//       its rows read, one price tier) + `curatedIds` (the curated set's order with the same filters) — lib/models/
//       gridShape.ts. Without `view` every answer is byte for byte what it was (scripts/playground-grid-golden.mts).
// 401 not signed in · 400 an unknown kind, provider or view. Never cached (Cache-Control: no-store).
// Server-Timing (PG-G1): auth, prices, list, json, bytes (the body's size, in the dur field).

const NO_STORE = { "Cache-Control": "no-store" };
const MODELS_TIMING_PARTS = ["auth", "prices", "list", "json", "bytes"] as const;
type Part = (typeof MODELS_TIMING_PARTS)[number];

/** the answer as NextResponse.json would send it (the same body), with the parts' times */
function answer(v: unknown, t: Timings<Part>): NextResponse {
  const a = performance.now();
  const body = JSON.stringify(v);
  t.json = performance.now() - a;
  t.bytes = Buffer.byteLength(body);
  return new NextResponse(body, { headers: { "Content-Type": "application/json", ...NO_STORE, "Server-Timing": timingOf(MODELS_TIMING_PARTS, t) } });
}

export async function GET(req: NextRequest) {
  const t: Timings<Part> = {};
  try {
    const { user, refusal } = await timedPart(t, "auth", () => requireActiveUser());
    if (!user) return refusal;
    const sp = req.nextUrl.searchParams;
    const all = ["1", "true", "yes"].includes((sp.get("all") ?? "").toLowerCase());
    const kind = sp.get("kind")?.trim().toLowerCase() || undefined;
    const providersRaw = sp.get("providers");
    const view = sp.get("view");
    if (view !== null && (view !== GRID_VIEW || providersRaw === null)) {
      return NextResponse.json({ error: "view is grid, with providers" }, { status: 400, headers: NO_STORE });
    }
    if (providersRaw !== null) {
      const providers = readProvidersParam(providersRaw);
      if (!providers) return NextResponse.json({ error: "providers is all, or a comma list of atlas, openrouter, runpod" }, { status: 400, headers: NO_STORE });
      if (kind !== undefined && !isCatalogKind(kind) && kind !== "llm" && kind !== "gpu") {
        return NextResponse.json({ error: "kind must be video, image, audio, tools, llm or gpu" }, { status: 400, headers: NO_STORE });
      }
      await timedPart(t, "prices", () => refreshPrices());
      const a = performance.now();
      const opts = { kind, providers, vertical: sp.get("vertical") ?? undefined, query: sp.get("q") ?? undefined };
      const models = listUnified({ all, ...opts });
      const at = unifiedSyncedAt();
      const out =
        view === GRID_VIEW
          ? gridAnswerOf(models, listUnified({ all: false, ...opts }), { curated: !all, providers, pricesAsOf: at.media, llmPricesAsOf: at.llm })
          : ({ models, count: models.length, curated: !all, providers, pricesAsOf: at.media, llmPricesAsOf: at.llm } satisfies UnifiedListAnswer);
      t.list = performance.now() - a;
      return answer(out, t);
    }
    if (kind !== undefined && !isCatalogKind(kind)) {
      return NextResponse.json({ error: "kind must be video, image, audio or tools" }, { status: 400, headers: NO_STORE });
    }
    await timedPart(t, "prices", () => refreshPrices());
    const a = performance.now();
    const models = listCatalog({ all, kind, vertical: sp.get("vertical") ?? undefined, query: sp.get("q") ?? undefined });
    const out: ModelListAnswer = { models, count: models.length, curated: !all, pricesAsOf: snapshotSyncedAt() };
    t.list = performance.now() - a;
    return answer(out, t);
  } catch (err) {
    return failed(err);
  }
}
