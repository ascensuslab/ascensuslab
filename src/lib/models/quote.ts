// Models — QUOTED PRICES (slice QP1, 2026-10-21 — Daniel: "we need a way to update the prices regularly, because prices
// change … right now the price for Seedance 2.5 is different than the actual price I'm seeing on the browser"). SERVER
// ONLY. Every estimate asks the provider what the exact body would cost ON THE USER'S OWN KEY (src/lib/atlas.ts
// quotePrice — POST /model/calculate: free, no task, the account's own discount applied); the price list (the committed
// snapshot, or the daily task's row — catalog.ts) stays the fallback and the first paint.
//   quoteEstimate({ key, keyId?, model, body, base?, inputSeconds?, partial?, timeoutMs?, quote? }) → ModelEstimate:
//       the quote when it answers — usd = its price, estimated = the quote's `estimated || partial`, quoted: true,
//       discount, listUsd, partial — else `base` (or estimateUsd's tier) with quoted: false. Never throws.
//   quotedEstimate(base, quote) — the pure join (the golden pins its words).
//   quoteBodyOf(body) — what goes to the quote: the run's body less our callback; a data: URI stands in as a short
//       placeholder URL of its kind (the quote reads no file; a 3 MB body per keystroke is not sent).
// The cache: 60 s per (the key's id, the model, the quote body), the answer or its absence (15 s) — the Studio asks on
// every change. The words (QUOTE_WORDS): "quoted on your key" (a quote), "estimated" (the price list), "estimated from
// the clip" (a partial quote). The provider is never named; a quote is never "free" and never "$0" (a $0 answer is no
// quote: the list's figure stays).

import { createHash } from "node:crypto";
import { BRAND } from "@/lib/brand";
import { quotePrice, type AtlasQuote } from "@/lib/atlas";
import { estimateUsd, fmtUsd } from "./validate";
import type { CatalogModel, ModelEstimate } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export const QUOTE_WORDS = {
  onKey: "quoted on your key",
  estimated: "estimated",
  fromClip: "estimated from the clip",
} as const;

export const QUOTE_TTL_MS = 60_000;
const MISS_TTL_MS = 15_000;
/** a quote body bigger than this is not sent (the list's figure stays) */
const MAX_QUOTE_BODY_CHARS = 200_000;

const fmtRate = (n: number): string => `$${Number(n.toPrecision(4))}`;

/** the base estimate's quantity words ("10 s", "3 images") — validate.ts writes them between " × " and " ≈ " */
function qtyOf(base: ModelEstimate): string {
  const m = / × (.+?) ≈ \$/.exec(base.text ?? "");
  return m ? m[1] : "";
}

/** The quoted words: "720P · $0.126 /s × 10 s · quoted on your key $1.26" (exact) · "… · quoted on your key ≈ $2.12"
 *  (the provider estimates it). The rate is the quote over the base's units, kept in the words so the readers that
 *  take a step's rate from its text (the Studio, the Run popover) read the quoted one. Pure. */
export function quotedText(base: ModelEstimate, q: Pick<AtlasQuote, "usd" | "estimated" | "partial">): string {
  const approx = q.estimated || q.partial ? "≈ " : "";
  const tail = `${QUOTE_WORDS.onKey} ${approx}${fmtUsd(q.usd)}`;
  if (!base.row && !base.unit) return tail;
  const units = Number.isFinite(base.units) && base.units > 0 ? base.units : 1;
  const qty = qtyOf(base);
  const rate = base.unit ? `${fmtRate(q.usd / units)} ${base.unit}${qty ? ` × ${qty}` : ""}` : "";
  return [base.row, rate, tail].filter(Boolean).join(" · ");
}

/** The base estimate with the quote joined (or the base, quoted: false, when there is no quote / a $0 one). Pure. */
export function quotedEstimate(base: ModelEstimate, q: AtlasQuote | null, opts: { partial?: boolean } = {}): ModelEstimate {
  if (!q || !(q.usd > 0)) return { ...base, quoted: false };
  const partial = q.partial || opts.partial === true;
  const estimated = q.estimated || partial;
  return {
    ...base,
    usd: round6(q.usd),
    estimated,
    text: quotedText(base, { usd: q.usd, estimated: q.estimated, partial }),
    quoted: true,
    ...(partial ? { partial: true } : {}),
    ...(q.listUsd !== null ? { listUsd: round6(q.listUsd) } : {}),
    ...(q.discount !== null ? { discount: q.discount } : {}),
  };
}

/** a data: URI's stand-in for the quote (its kind's placeholder on our storage — never read) */
function standIn(dataUri: string): string {
  const t = /^data:([a-z]+)\//i.exec(dataUri)?.[1]?.toLowerCase();
  return `${BRAND.storageUrl}/estimate/stand-in.${t === "video" ? "mp4" : t === "audio" ? "mp3" : "jpg"}`;
}
function scrubData(v: unknown, depth = 0): unknown {
  if (typeof v === "string") return v.startsWith("data:") ? standIn(v) : v;
  if (depth > 4) return v;
  if (Array.isArray(v)) return v.map((x) => scrubData(x, depth + 1));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrubData(x, depth + 1)]));
  return v;
}
/** the body a quote is asked on: the run's, `model` first, our callback left out, data: URIs as stand-ins. Pure. */
export function quoteBodyOf(model: string, body: Obj): Obj {
  const out: Obj = { model };
  for (const [k, v] of Object.entries(body)) {
    if (k === "model" || k === "webhook_url" || v === undefined) continue;
    out[k] = scrubData(v);
  }
  return out;
}

/** a stable JSON (sorted keys) — the cache's key */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

type Quoter = (key: string, body: Obj, opts: { timeoutMs?: number }) => Promise<AtlasQuote | null>;
const cache = new Map<string, { until: number; quote: Promise<AtlasQuote | null> }>();

/** One quote, cached 60 s (a miss 15 s) per key · body; concurrent asks share one call. Never throws. */
export async function cachedQuote(key: string, body: Obj, opts: { keyId?: string | null; timeoutMs?: number; quote?: Quoter } = {}): Promise<AtlasQuote | null> {
  const text = stable(body);
  if (text.length > MAX_QUOTE_BODY_CHARS) return null;
  const who = opts.keyId || createHash("sha256").update(key).digest("hex").slice(0, 16);
  const ck = `${who}|${createHash("sha256").update(text).digest("hex")}`;
  const now = Date.now();
  const hit = cache.get(ck);
  if (hit && hit.until > now) return hit.quote;
  const ask = opts.quote ?? quotePrice;
  const p = ask(key, body, { timeoutMs: opts.timeoutMs }).catch(() => null);
  cache.set(ck, { until: now + QUOTE_TTL_MS, quote: p });
  const q = await p;
  if (!q) cache.set(ck, { until: Date.now() + MISS_TTL_MS, quote: Promise.resolve(null) });
  if (cache.size > 500) for (const [k, v] of cache) if (v.until <= Date.now()) cache.delete(k);
  return q;
}

/** tests only: forget every cached quote */
export function clearQuoteCache(): void {
  cache.clear();
}

export type QuoteEstimateInput = {
  /** the user's ACTIVE key (atlasKeyStore.getActiveAtlasKey) — server only, never logged */
  key: string;
  /** the key's row id (the cache's key); absent = a hash of the key */
  keyId?: string | null;
  model: CatalogModel;
  /** the body as a run would send it (validateInputs' — or a workflow step's literal fields) */
  body: Obj;
  /** the price list's estimate of this body, when the caller has it (else estimateUsd's) */
  base?: ModelEstimate;
  inputSeconds?: number;
  /** a reference video the run will send that is not on our storage yet: quoted without it, marked partial */
  partial?: boolean;
  timeoutMs?: number;
  /** the transport (the goldens pass a fake) */
  quote?: Quoter;
};

/** The quote on the user's key, else the price list's figure (quoted: false). Never throws. */
export async function quoteEstimate(i: QuoteEstimateInput): Promise<ModelEstimate> {
  let base: ModelEstimate;
  try {
    base = i.base ?? estimateUsd(i.model, i.body, i.inputSeconds === undefined ? undefined : { inputSeconds: i.inputSeconds });
  } catch {
    base = { usd: 0, row: "", unit: "", units: 1, estimated: true, text: "priced when it runs" };
  }
  try {
    const q = await cachedQuote(i.key, quoteBodyOf(i.model.id, i.body), { keyId: i.keyId, timeoutMs: i.timeoutMs, quote: i.quote });
    return quotedEstimate(base, q, { partial: i.partial });
  } catch {
    return { ...base, quoted: false };
  }
}
