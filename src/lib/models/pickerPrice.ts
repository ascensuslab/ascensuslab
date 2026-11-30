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
//   priceChipOf(p) → { key: "price", label, title } | null — the chip.

import { readHeight } from "@/lib/models/videoPicker";
import { unitWord } from "@/components/models/modelsView";
import type { ModelPrice, PriceRow } from "@/lib/models/types";

export type PickerPrice = {
  min: number;
  max: number;
  unit: "s" | "video" | "image" | "run";
  est?: true;
  up?: number;
  extras?: true;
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

export function pickerPriceOf(price: Pick<ModelPrice, "rows"> | null | undefined, kind: "video" | "image"): PickerPrice | undefined {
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

const UNIT_LABEL: Record<PickerPrice["unit"], string> = { s: "/s", video: "/video", image: "/image", run: "/run" };
const UNIT_WORDS: Record<PickerPrice["unit"], string> = { s: "per second", video: "per video", image: "per image", run: "per run" };

export function priceChipOf(p: PickerPrice | undefined): PriceChip | null {
  if (!p) return null;
  const a = chipUsd(p.min);
  const b = chipUsd(p.max);
  const est = p.est ? "list price, estimated: the exact price is shown before it runs" : "list price";
  // PR2b: "/MP" tiers labelled "Per image" — always "≈", the reading named in the tooltip
  const mp = p.mpLabel ? "list says /MP, read as a flat price per image" : null;
  if (p.extras) {
    const label = `from ${p.mpLabel ? "≈" : ""}$${a}${UNIT_LABEL[p.unit]}`;
    const title = [`From ${p.est ? "about " : ""}$${a} ${UNIT_WORDS[p.unit]}, plus extras billed on top`, ...(mp ? [mp] : []), est];
    return { key: "price", label, title: title.join(" · ") };
  }
  const fig = a === b ? `$${a}` : `$${a}–${b}`;
  const label = `${p.est ? "≈" : ""}${fig}${UNIT_LABEL[p.unit]}`;
  const parts = [`${p.est ? "About " : ""}${fig} ${UNIT_WORDS[p.unit]}${a === b ? "" : ", by the settings picked"}`];
  if (mp) parts.push(mp);
  // SZ1b (Adam: "do it like Higgsfield"): upscale tiers are not offered in a model's settings — no longer named here
  parts.push(est);
  return { key: "price", label, title: parts.join(" · ") };
}
