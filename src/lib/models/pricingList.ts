// Models — the provider's PUBLIC pricing list, read and turned into our ModelPrice (docs/MODELS.md "Quoted prices").
// Shared so the sync (scripts/models-catalog-sync.mts — the committed snapshot) and the daily task
// (src/trigger/modelPrices.ts → the model_prices table) build the same thing. Server or script (fetch; no fs). Free and
// keyless: GET /api/v1/pricing/models with ATLAS_UA (Cloudflare answers a bare client 403).
//   fetchPricingList({ timeoutMs? }) → { ok, records } | { ok: false, why }
//   priceFromRecord(record) → ModelPrice: the tiers (price_rows → PriceRow: label, unit, usd, officialUsd, discountText,
//       estimated, quoteDefaults, requiresQuote), category, label, lowestText, discount, explanation[] (billing_explanation
//       lines), pricingMode, requiresQuote (requires_runtime_quote), pricingParams, priceVersion. The provider's name
//       scrubbed from every text (scrubProvider). Pure.
//   PR3b (2026-11-30, Adam: "every version must give an idea of the price"): a record whose tiers carry no figure (only
//       "Calculated from inputs" $0) keeps the figures the provider publishes elsewhere as ordinary extra tiers, after
//       the list's own: 1. the record's raw `pricing` block, per second by resolution (Bach 1.0 Pro "Per second (1080p)"
//       $0.12 · 4k $0.24; MiniMax H3 Max "Minimum price (480P output per second)"; H3 Developer) → unit "/s",
//       quoteDefaults { resolution }; 2. else the public CATALOG record's base price (`price.actual.base_price`, the
//       model page's "Starting from …" — Vega Video, H3 Fast) → one "Starting price" tier "/s". Both `estimated` (the
//       record is quoted at run). The $0 tier stays first, so an estimate that no setting selects stays "priced when it
//       runs". Same rows in the snapshot (the sync passes the catalog record) and the daily task (fetchCatalogPrices).
//   VG1 (2026-12-30): the list's rows became a base (`price_role`) + one row per changed option. Kept on a tier: base,
//       fixedUsd (`fixed_fee`, discounted), also ("(+1 more)": the values its explanation names). The rows that are not a
//       run's price ("fee": on the tiers already; "addon": each extra image, …) are no tiers — a "from" price would read
//       them; the add-ons go to explanation[]. A record with nothing else keeps them.
//   fetchCatalogPrices({ timeoutMs? }) → { ok, byId } — the public catalog's records by model id (free, keyless; the
//       same GET /api/v1/models the sync reads). Never throws.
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

export const CATALOG_LIST_URL = "https://api.atlascloud.ai/api/v1/models";

/** PR3b: the public catalog's records by model id, for their base price (no key). Never throws. */
export async function fetchCatalogPrices(opts: { timeoutMs?: number } = {}): Promise<{ ok: true; byId: Map<string, Obj> } | { ok: false; why: string }> {
  try {
    const res = await fetch(CATALOG_LIST_URL, {
      headers: { "User-Agent": ATLAS_UA, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
    });
    if (!res.ok) return { ok: false, why: `HTTP ${res.status}` };
    const json: unknown = await res.json();
    const data = isObj(json) && Array.isArray(json.data) ? json.data.filter(isObj) : null;
    return data ? { ok: true, byId: new Map(data.map((c) => [str(c.model), c])) } : { ok: false, why: "no data array in the answer" };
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

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const isSecond = (u: unknown) => /^(s|sec|second)s?$/i.test(str(u).trim());
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** PR3b: the figures published outside the tiers, for a record whose tiers carry none (see the header). Pure. */
function publishedRows(p: Obj | undefined, cat: Obj | undefined, listRows: PriceRow[]): PriceRow[] {
  if (listRows.some((r) => r.usd > 0)) return [];
  const discount = Number(p?.discount);
  const off = Number.isFinite(discount) && discount > 0 && discount <= 1 ? discount : 1;
  const discountText = listRows.find((r) => r.discountText)?.discountText ?? "";
  const raw = isObj(p?.pricing) ? (p!.pricing as Obj) : null;
  const res = raw && Array.isArray(raw.resolutions) ? raw.resolutions.filter(isObj) : [];
  const fromRaw: PriceRow[] = res
    .filter((r) => isSecond(r.unit ?? raw?.unit) && num0(r.video) > 0)
    .map((r) => {
      const usd = num0(r.video);
      const resolution = str(r.resolution).trim();
      return {
        label: cap(scrubProvider(str(r.description).trim() || `Per second (${resolution})`)),
        unit: "/s",
        usd,
        officialUsd: round6(usd / off),
        discountText,
        estimated: true,
        quoteDefaults: resolution ? { resolution } : null,
      };
    });
  if (fromRaw.length) return fromRaw;
  const cp = isObj(cat?.price) ? (cat!.price as Obj) : null;
  const actual = cp && isObj(cp.actual) ? (cp.actual as Obj) : null;
  const origin = cp && isObj(cp.origin) ? (cp.origin as Obj) : null;
  const usd = num0(actual?.base_price);
  if (!actual || !(usd > 0) || !isSecond(actual.unit)) return [];
  const official = num0(origin?.base_price);
  return [{ label: "Starting price (per second)", unit: "/s", usd, officialUsd: official > 0 ? official : usd, discountText, estimated: true, quoteDefaults: null }];
}

/** One pricing record → our ModelPrice (see the header). `p` absent → the "unknown" price the sync gives a catalog-only
 *  model. `cat` = the public catalog's record of the same model (PR3b: its base price when the tiers give none). Pure. */
export function priceFromRecord(p: Obj | undefined, cat?: Obj): ModelPrice {
  const lines = explanationOf(p);
  const raw = (p && Array.isArray(p.price_rows) ? (p.price_rows as unknown[]) : []).filter(isObj);
  const isExtra = (r: Obj) => r.price_role === "fee" || r.price_role === "addon";
  const tiers = raw.some((r) => !isExtra(r)) ? raw.filter((r) => !isExtra(r)) : raw;
  const addons = tiers === raw ? [] : raw.filter((r) => r.price_role === "addon");
  const listRows: PriceRow[] = tiers.map((r) => {
    const fixed = num0(r.fixed_fee) * (num0(r.official_price) > 0 ? num0(r.our_price) / num0(r.official_price) : 1);
    const more = /^(.*) \(\+\d+ more\)/.exec(str(r.model_label))?.[1];
    const named = more ? lines.find((l) => l.startsWith(`${more}: `)) : undefined;
    return {
      label: scrubProvider(str(r.model_label) || str(r.row_id)),
      unit: str(r.billing_unit),
      usd: num0(r.our_price),
      officialUsd: num0(r.official_price),
      discountText: str(r.discount_text),
      estimated: r.estimated === true || !hasPrice(r.our_price),
      quoteDefaults: isObj(r.quote_defaults) ? r.quote_defaults : null,
      ...(typeof r.requires_quote === "boolean" ? { requiresQuote: r.requires_quote } : {}),
      ...(r.price_role === "base" ? { base: true } : {}),
      ...(fixed > 0 ? { fixedUsd: round6(fixed) } : {}),
      ...(more && named ? { also: named.slice(more.length + 2).replace(/\.$/, "").split(", ") } : {}),
    };
  });
  const rows = p ? [...listRows, ...publishedRows(p, cat, listRows)] : listRows;
  const discount = Number(p?.discount);
  const explanation = [...lines, ...addons.map((r) => scrubProvider(`${str(r.model_label)}: $${num0(r.our_price)} ${str(r.billing_unit)}`))];
  const params = strs(p?.pricing_params);
  return {
    category: str(p?.billing_category) || "unknown",
    label: scrubProvider(str(p?.billing_label)),
    lowestText: scrubProvider(str(p?.lowest_price_text)),
    discount: Number.isFinite(discount) ? discount : 1,
    rows,
    // E3: the page's billing explanation (what is billed — e.g. per output image), kept for model_info
    ...(explanation.length ? { explanation } : {}),
    // the list's own words on how a price is made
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
