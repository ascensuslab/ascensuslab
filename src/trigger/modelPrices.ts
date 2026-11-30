/**
 * The prices kept fresh (slice QP1, 2026-10-21 — docs/MODELS.md "Quoted prices (QP1)"; Daniel: "we need a way to update
 * the prices regularly, because prices change"). Once a day the provider's PUBLIC pricing list (no key, free —
 * src/lib/models/pricingList.ts, the reader the catalog sync shares) is read and every model's price upserted into
 * model_prices (supabase/phase-bh-model-prices.sql); the catalog (src/lib/models/catalog.ts) overlays a row newer than the
 * committed snapshot. The snapshot file is never touched (the sync script's job: the goldens and the offline copy).
 *   model-prices-daily   cron 04:00 UTC. Its output = the drift vs the rows it replaced: the ids whose price_version or a
 *                        tier's price / unit changed (new tiers, gone tiers, a new billing category), and the counts.
 *                        A list that cannot be read writes nothing (the last rows stand); the table missing → one
 *                        logged error, nothing else.
 *
 * Trigger.dev's golden rules, kept in every file under src/trigger/:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task (an unexported task is not registered);
 * - use the built-in fetch;
 * - never wrap `wait.*` or `triggerAndWait` in `Promise.all`.
 */
import { logger, schedules } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchCatalogPrices, fetchPricingList, priceDrift, priceFromRecord } from "@/lib/models/pricingList";
import type { ModelPrice } from "@/lib/models/types";

/** the upsert's page (PostgREST takes a long body; 100 rows of ≈ 2 KB each stay well under its limits) */
const PAGE = 100;

export type ModelPricesResult = {
  ok: boolean;
  error?: string;
  read: number;
  written: number;
  changed: string[];
  drift: string[];
};

export const modelPricesDaily = schedules.task({
  id: "model-prices-daily",
  cron: "0 4 * * *",
  maxDuration: 300,
  run: async (payload): Promise<ModelPricesResult> => {
    // a scheduled firing hands a Date; a manual fire through the API (Fable) a string — both read
    const at = new Date(payload.timestamp as unknown as string | Date).toISOString();
    const list = await fetchPricingList({ timeoutMs: 30_000 });
    if (!list.ok) {
      logger.error("model-prices-daily: the pricing list could not be read — nothing written", { why: list.why });
      return { ok: false, error: list.why, read: 0, written: 0, changed: [], drift: [] };
    }
    // PR3b: the public catalog's base prices, for the records whose tiers give no figure; unreadable → those keep only
    // the list's own tiers today (logged)
    const cat = await fetchCatalogPrices({ timeoutMs: 30_000 });
    if (!cat.ok) logger.warn("model-prices-daily: the catalog could not be read — no base prices today", { why: cat.why });
    const admin = createAdminClient();
    // the rows it replaces (the drift's "before")
    const before = new Map<string, { price: ModelPrice; version: string | null }>();
    const prev = await admin.from("model_prices").select("model_id, price, price_version");
    if (prev.error) {
      logger.error("model-prices-daily: model_prices could not be read (is phase-bh applied?) — nothing written", { error: prev.error.message });
      return { ok: false, error: prev.error.message, read: list.records.length, written: 0, changed: [], drift: [] };
    }
    for (const r of (prev.data ?? []) as { model_id: string; price: ModelPrice; price_version: string | null }[]) {
      before.set(r.model_id, { price: r.price, version: r.price_version });
    }

    const rows = list.records
      .map((p) => {
        const id = typeof p.id === "string" ? p.id.trim() : "";
        if (!id || p.type === "chat") return null;
        const price = priceFromRecord(p, cat.ok ? cat.byId.get(id) : undefined);
        return { model_id: id, price, price_version: price.priceVersion ?? null, synced_at: at };
      })
      .filter((r): r is NonNullable<typeof r> => !!r);

    const drift: string[] = [];
    const changed: string[] = [];
    for (const r of rows) {
      const was = before.get(r.model_id);
      if (!was) continue; // the first run (or a new model): not drift
      const lines = priceDrift(r.model_id, was.price, r.price);
      if (lines.length) {
        changed.push(r.model_id);
        drift.push(...lines);
      }
    }

    let written = 0;
    for (let i = 0; i < rows.length; i += PAGE) {
      const page = rows.slice(i, i + PAGE);
      const { error } = await admin.from("model_prices").upsert(page, { onConflict: "model_id" });
      if (error) {
        logger.error("model-prices-daily: an upsert failed", { error: error.message, from: i });
        return { ok: false, error: error.message, read: rows.length, written, changed, drift: drift.slice(0, 200) };
      }
      written += page.length;
    }
    const result: ModelPricesResult = { ok: true, read: rows.length, written, changed, drift: drift.slice(0, 200) };
    logger.info("model-prices-daily done", { read: rows.length, written, changed: changed.length, firstRun: before.size === 0 });
    if (drift.length) logger.info("model-prices-daily drift", { lines: drift.slice(0, 200) });
    return result;
  },
});
