// Models — the provider's PUBLIC pricing list, read and turned into our ModelPrice (slice QP1, 2026-10-21; docs/MODELS.md
// "Quoted prices (QP1)"). Lifted out of scripts/models-catalog-sync.mts so the sync (the committed snapshot, the goldens'
// and the offline copy) and the daily task (src/trigger/modelPrices.ts → the model_prices table) build the same thing.
// Server or script (fetch; no fs). Free and keyless: GET /api/v1/pricing/models with ATLAS_UA (Cloudflare answers a bare
// client 403).
//   fetchPricingList({ timeoutMs? }) → { ok, records } | { ok: false, why }
//   priceFromRecord(record) → ModelPrice: the tiers (price_rows → PriceRow: label, unit, usd, officialUsd, discountText,
//       estimated, quoteDefaults, requiresQuote), category, label, lowestText, discount, explanation[] (billing_explanation
//       lines) and the list's new fields — pricingMode, requiresQuote (requires_runtime_quote), pricingParams,
//       priceVersion. The provider's name scrubbed from every text (scrubProvider). Pure.
//   priceDrift(before, after) → the lines the daily task logs: a changed price_version, a tier's price or unit, a tier
//       new or gone, the billing category. Pure.

import { ATLAS_UA } from "@/lib/atlas";
import { scrubProvider } from "./schema";
import type { ModelPrice, PriceRow } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export const PRICING_LIST_URL = "https://api.atlascloud.ai/api/v1/pricing/models";

export type PricingList = { ok: true; records: Obj[] } | { ok: false; why: string };

/** The public pricing list's records (no key). Never throws. */
export async function fetchPricingList(opts: { timeoutMs?: number } = {}): Promise<PricingList> {
  try {
    const res = await fetch(PRICING_LIST_URL, {
      headers: { "User-Agent": ATLAS_UA, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
    });
    if (!res.ok) return { ok: false, why: `HTTP ${res.status}` };
    const json: unknown = await res.json();
    const data = isObj(json) && Array.isArray(json.data) ? json.data.filter(isObj) : null;
    return data ? { ok: true, records: data } : { ok: false, why: "no data array in the answer" };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : String(e) };
  }
}

const num0 = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const hasPrice = (v: unknown) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(Number(v));

/** The record's billing_explanation lines, the provider's name scrubbed (E3). */
export const explanationOf = (p: Obj | undefined): string[] =>
  isObj(p?.billing_explanation) ? strs((p!.billing_explanation as Obj).lines).map((l) => scrubProvider(l)).filter(Boolean) : [];

/** One pricing record → our ModelPrice (see the header). `p` absent → the "unknown" price the sync gives a catalog-only
 *  model. Pure. */
export function priceFromRecord(p: Obj | undefined): ModelPrice {
  const rows: PriceRow[] = (p && Array.isArray(p.price_rows) ? (p.price_rows as unknown[]) : []).filter(isObj).map((r) => ({
    label: scrubProvider(str(r.model_label) || str(r.row_id)),
    unit: str(r.billing_unit),
    usd: num0(r.our_price),
    officialUsd: num0(r.official_price),
    discountText: str(r.discount_text),
    estimated: r.estimated === true || !hasPrice(r.our_price),
    quoteDefaults: isObj(r.quote_defaults) ? r.quote_defaults : null,
    ...(typeof r.requires_quote === "boolean" ? { requiresQuote: r.requires_quote } : {}),
  }));
  const discount = Number(p?.discount);
  const explanation = explanationOf(p);
  const params = strs(p?.pricing_params);
  return {
    category: str(p?.billing_category) || "unknown",
    label: scrubProvider(str(p?.billing_label)),
    lowestText: scrubProvider(str(p?.lowest_price_text)),
    discount: Number.isFinite(discount) ? discount : 1,
    rows,
    // E3: the page's billing explanation (what is billed — e.g. per output image), kept for model_info
    ...(explanation.length ? { explanation } : {}),
    // QP1: the list's own words on how a price is made
    ...(str(p?.pricing_mode) ? { pricingMode: str(p?.pricing_mode) } : {}),
    ...(typeof p?.requires_runtime_quote === "boolean" ? { requiresQuote: p.requires_runtime_quote } : {}),
    ...(params.length ? { pricingParams: params } : {}),
    ...(str(p?.price_version) ? { priceVersion: str(p?.price_version) } : {}),
  };
}

/** What changed between two prices of one model (the daily task's drift lines; [] = nothing). Pure. */
export function priceDrift(id: string, before: ModelPrice | null | undefined, after: ModelPrice): string[] {
  if (!before) return [`${id}: new`];
  const out: string[] = [];
  if (before.priceVersion && after.priceVersion && before.priceVersion !== after.priceVersion) out.push(`${id}: price_version changed`);
  if (before.category !== after.category) out.push(`${id}: billing ${before.category} → ${after.category}`);
  const was = new Map(before.rows.map((r) => [r.label, r]));
  const now = new Map(after.rows.map((r) => [r.label, r]));
  for (const [label, r] of now) {
    const w = was.get(label);
    if (!w) out.push(`${id} · ${label}: new tier $${r.usd} ${r.unit}`);
    else if (w.usd !== r.usd || w.unit !== r.unit) out.push(`${id} · ${label}: $${w.usd} ${w.unit} → $${r.usd} ${r.unit}`);
  }
  for (const label of was.keys()) if (!now.has(label)) out.push(`${id} · ${label}: tier gone`);
  return out;
}
