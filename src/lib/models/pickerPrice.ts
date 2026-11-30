// The Studio pickers' price chip (PR2, 2026-11-29): one chip per version in the engine menu — "$0.061–0.25/s",
// "≈$0.14–1.23/s", "$0.034/image" — read from the model's own price tiers (the catalog's price list: the committed
// snapshot, overlaid by the daily model_prices rows — the figures the Playground shows). Pure, no React, no network.
//   pickerPriceOf(price, kind) → { min, max, unit, est?, up? } | undefined — the tiers billed in the kind's unit:
//       video: per second ("/s", "/s (estimated)"), else per video; image: per image ("/pic", "/image"), else per run
//       ("/generation", "/task", "/request"). A tier priced $0 and every other unit (per token …) are left out.
//       PR2b (2026-11-30): an image version with no per-image tier whose tiers are listed "/MP" but labelled "Per image,
//       …" ("Per image, 1K (total pixels <= 2 MP)" $0.03 · 2K $0.05 · 4K $0.08 — the GPT Image 2.5 Dev builds) reads
//       them as a flat price per image: the provider mislabels the unit (the rate rises by tier; the model says "a flat
//       per-image price by 1K / 2K / 4K tier"). Read after the per-image tiers, before the per-run ones; always
//       estimated (≈); `mpLabel` names it in the tooltip. Every other "/MP" tier stays out.
//       An extra billed on top ("Price for the input image", "each additional …", prompt expansion) is left out too and
//       sets `extras`: the chip then reads "from" the cheapest tier. Video: an upscaled tier (-sr / -esr) is out of the
//       range, as in the resolution chip; `up` = the dearest one when it beats the native top. The range spans every
//       other tier (resolution, quality, sound on / off, search on / off …). No such tier → none.
//       PR3 (2026-11-30, Adam: "every version must show a price idea"): when none of that reads, the FULL price record
//       (not rows alone) gets two more readings, so a rows-only caller sees no change:
//         1. the list's own headline "… as low as $X /unit" (lowestText) — the provider's stated figure, in its unit:
//            "/MP" (FLUX.2 Flex "Generated image as low as $0.05 /MP" → "from $0.05/MP"), "/1M tokens" … The tiers in
//            that unit (reference / input lines left out) give the range; any other priced line → "from".
//         2. no figure at all: every tier is $0 / "Calculated from inputs" and the list says so ("Calculated from request
//            parameters", or a tier `requiresQuote`) → `quote`: the chip reads "priced at run", no number (Vega Video,
//            MiniMax H3 Max / Fast / Developer, Bach 1.0 Pro). A record with no tier at all → none.
//       PR3b (2026-11-30): those 10 now carry the figures the provider publishes outside the tiers (pricingList.ts
//       publishedRows: the raw per-second block, else the catalog's "Starting from" base price), read as ordinary tiers
//       above. A tier the list words as a floor ("Minimum price (480P …)", "Starting price (per second)") sets `floor`:
//       the chip reads "from $X/s".
//   priceChipOf(p) → { key: "price", label, title } | null — the chip.

import { readHeight } from "@/lib/models/videoPicker";
import { unitWord } from "@/components/models/modelsView";
import type { ModelPrice, PriceRow } from "@/lib/models/types";

export type PickerPrice = {
  min: number;
  max: number;
  unit: "s" | "video" | "image" | "run" | "mp" | "other";
  /** PR3: unit "other" — the list's unit as written ("1M tokens") */
  unitText?: string;
  /** PR3: the list gives no figure — the price is calculated from the inputs at run time (min = max = 0) */
  quote?: true;
  /** PR3: the list's billing line ("Billed by output duration"), for a `quote` chip's tooltip */
  basis?: string;
  est?: true;
  up?: number;
  extras?: true;
  /** PR3b: every tier is the list's minimum / starting price — the chip reads "from" */
  floor?: true;
  /** PR2b: the figures come from tiers the list marks "/MP" but labels "Per image" — read as a flat price per image */
  mpLabel?: true;
};
export type PriceChip = { key: "price"; label: string; title: string };

/** each unit the chip shows, in the order a kind prefers them, with the tiers' unit words that bill it */
const UNITS: Record<"video" | "image", { unit: PickerPrice["unit"]; words: string[] }[]> = {
  video: [
    { unit: "s", words: ["/ s"] },
    { unit: "video", words: ["/ video"] },
  ],
  image: [
    { unit: "image", words: ["/ image"] },
    { unit: "run", words: ["/ run"] },
  ],
};
/** PR3b: a tier the list words as a floor, not a rate */
const FLOOR = /^(minimum|starting) price\b/i;
/** a line that prices an extra on top of the output, not the output itself */
const ADD_ON = /\bfor the input|additional|prompt expansion/i;

/** PR2b: tiers listed "/MP" but labelled "Per image, …" — a flat price per image, the unit mislabelled */
function perImageMislabelled(rows: PriceRow[]): PickerPrice | undefined {
  const usd = rows.filter((r) => unitWord(r.unit) === "/ MP" && /^per image\b/i.test(r.label.trim())).map((r) => r.usd);
  if (!usd.length) return undefined;
  return { min: Math.min(...usd), max: Math.max(...usd), unit: "image", est: true, mpLabel: true };
}

/** a tier that names an upscaled resolution ("720P-ESR", "1080p-esr & 60fps", resolution: "1080p-sr") */
function upscaled(r: PriceRow): boolean {
  const named = [r.quoteDefaults?.resolution, r.quoteDefaults?.quality, r.label.split(/ [·+] /)[0]];
  return named.some((v) => readHeight(v)?.up === true);
}

/** PR3: a line that prices an input (a reference / input picture), not the output — only in the fallback readings */
const INPUT_LINE = /\breference|\binput|additional|prompt expansion/i;
const LOWEST = /as low as\s*\$\s*([\d.]+)\s*\/\s*([^·,;()]+?)\s*$/i;

/** PR3: the list's headline figure and the tiers in its unit, else its "calculated at run" word — see the header */
function fallbackOf(price: PriceSource, kind: "video" | "image"): PickerPrice | undefined {
  const all = price.rows ?? [];
  if (!all.length) return undefined;
  const m = LOWEST.exec((price.lowestText ?? "").trim());
  const low = m ? Number(m[1]) : NaN;
  if (m && Number.isFinite(low) && low > 0) {
    const word = unitWord(`/${m[2].trim()}`);
    const known: Record<string, PickerPrice["unit"]> = kind === "video" ? { "/ s": "s", "/ video": "video" } : { "/ image": "image", "/ run": "run" };
    const unit: PickerPrice["unit"] = known[word] ?? (word === "/ MP" ? "mp" : "other");
    const priced = all.filter((r) => Number.isFinite(r.usd) && r.usd > 0);
    const tiers = priced.filter((r) => unitWord(r.unit) === word && !INPUT_LINE.test(r.label));
    const usd = tiers.length ? tiers.map((r) => r.usd) : [low];
    const out: PickerPrice = { min: Math.min(...usd), max: Math.max(...usd), unit };
    if (unit === "other") out.unitText = word.replace(/^\/\s*/, "");
    if (tiers.some((r) => r.estimated || /estimated/i.test(r.unit))) out.est = true;
    if (priced.length > tiers.length) out.extras = true;
    return out;
  }
  const noFigure = all.every((r) => !(Number.isFinite(r.usd) && r.usd > 0));
  const saysRun = /calculated from/i.test(price.lowestText ?? "") || all.some((r) => r.requiresQuote === true) || price.requiresQuote === true;
  if (noFigure && saysRun) {
    const out: PickerPrice = { min: 0, max: 0, unit: kind === "video" ? "s" : "image", quote: true };
    if (price.label?.trim()) out.basis = price.label.trim();
    return out;
  }
  return undefined;
}

type PriceSource = Pick<ModelPrice, "rows"> & Partial<Pick<ModelPrice, "label" | "lowestText" | "requiresQuote">>;

export function pickerPriceOf(price: PriceSource | null | undefined, kind: "video" | "image"): PickerPrice | undefined {
  const main = rowsPriceOf(price, kind);
  if (main || !price) return main;
  // PR3: only a full record (its billing line or headline) gets the fallback readings
  return price.label || price.lowestText || price.requiresQuote ? fallbackOf(price, kind) : undefined;
}

function rowsPriceOf(price: Pick<ModelPrice, "rows"> | null | undefined, kind: "video" | "image"): PickerPrice | undefined {
  const priced = (price?.rows ?? []).filter((r) => Number.isFinite(r.usd) && r.usd > 0);
  const rows = priced.filter((r) => !ADD_ON.test(r.label));
  const extras = rows.length < priced.length;
  for (const { unit, words } of UNITS[kind]) {
    // an image version whose "/MP" tiers say "Per image": a flat per-image price, before a per-run tier
    if (unit === "run") {
      const mp = perImageMislabelled(rows);
      if (mp) return extras ? { ...mp, extras: true } : mp;
    }
    const billed = rows.filter((r) => words.includes(unitWord(r.unit)));
    if (!billed.length) continue;
    const ups = kind === "video" ? billed.filter(upscaled) : [];
    const native = billed.filter((r) => !ups.includes(r));
    const tiers = native.length ? native : billed;
    const usd = tiers.map((r) => r.usd);
    const out: PickerPrice = { min: Math.min(...usd), max: Math.max(...usd), unit };
    if (tiers.some((r) => r.estimated || /estimated/i.test(r.unit))) out.est = true;
    if (extras) out.extras = true;
    if (tiers.every((r) => FLOOR.test(r.label))) out.floor = true;
    if (native.length && ups.length) {
      const up = Math.max(...ups.map((r) => r.usd));
      if (up > out.max) out.up = up;
    }
    return out;
  }
  return undefined;
}

/** a chip's figure: ≥ $0.10 two decimals ("0.25", "1.23", "0.40"), below two significant digits ("0.061", "0.034") */
export function chipUsd(usd: number): string {
  return usd >= 0.1 ? usd.toFixed(2) : String(Number(usd.toPrecision(2)));
}

const UNIT_LABEL: Record<PickerPrice["unit"], string> = { s: "/s", video: "/video", image: "/image", run: "/run", mp: "/MP", other: "" };
const UNIT_WORDS: Record<PickerPrice["unit"], string> = { s: "per second", video: "per video", image: "per image", run: "per run", mp: "per megapixel", other: "" };

export function priceChipOf(p: PickerPrice | undefined): PriceChip | null {
  if (!p) return null;
  // PR3: no figure on the list — say so, never a number
  if (p.quote) {
    const basis = p.basis ? `${p.basis.replace(/\.$/, "")}, ` : "";
    return { key: "price", label: "priced at run", title: `No fixed rate on the list: ${basis}calculated from the settings picked · the exact price is shown before it runs` };
  }
  const ul = p.unit === "other" ? `/${p.unitText ?? ""}` : UNIT_LABEL[p.unit];
  const uw = p.unit === "other" ? `per ${p.unitText ?? ""}` : UNIT_WORDS[p.unit];
  const a = chipUsd(p.min);
  const b = chipUsd(p.max);
  const est = p.est ? "list price, estimated: the exact price is shown before it runs" : "list price";
  // PR2b: "/MP" tiers labelled "Per image" — always "≈", the reading named in the tooltip
  const mp = p.mpLabel ? "list says /MP, read as a flat price per image" : null;
  if (p.extras) {
    const label = `from ${p.mpLabel ? "≈" : ""}$${a}${ul}`;
    const title = [`From ${p.est ? "about " : ""}$${a} ${uw}, plus extras billed on top`, ...(mp ? [mp] : []), est];
    return { key: "price", label, title: title.join(" · ") };
  }
  // PR3b: the list's minimum / starting price — "from", the dearer settings unknown
  if (p.floor) {
    const title = [`From ${p.est ? "about " : ""}$${a} ${uw}, more at higher settings`, est];
    return { key: "price", label: `from $${a}${ul}`, title: title.join(" · ") };
  }
  const fig = a === b ? `$${a}` : `$${a}–${b}`;
  const label = `${p.est ? "≈" : ""}${fig}${ul}`;
  const parts = [`${p.est ? "About " : ""}${fig} ${uw}${a === b ? "" : ", by the settings picked"}`];
  if (mp) parts.push(mp);
  // SZ1b (Adam: "do it like Higgsfield"): upscale tiers are not offered in a model's settings — no longer named here
  parts.push(est);
  return { key: "price", label, title: parts.join(" · ") };
}
