// FM1 (2026-11-30, Adam: in Image Studio every model offers a format AND a size). Some image models take their size as
// free text ("W*H") with no list to pick from: Flux 2 Pro / Flex, MiniMax H3 (developer, highspeed, plain, edit-lora),
// Qwen Image 3.0 / 3.0 Pro, Qwen Image 2.0 / 2.0 Pro, Seedream 4, Flux Kontext dev LoRA. For the Image Studio only (the
// Playground keeps the provider's raw text field), such a field becomes a list of "W*H" values — one per (format,
// class) the model's own rules allow — so the Studio's shape tiles and its 1K / 2K / 4K segment (ShapePicker) work as
// for every other model, and the value sent is exactly the one picked.
//
//   formats  3:4, 9:16, 1:1, 2:3, 4:3, 3:2, 16:9 (the Studio's order: SHAPE_ORDER puts 3:4 · 9:16 · 1:1 · 2:3 first,
//            "Picture 1" sits before 4:3; "Picture 1" = the nearest of these to picture 1's shape, as for every model)
//   classes  1K = 1024² px, 2K = 2048² px, 4K = 4096² px, at the format's ratio — capped by the model's largest size
//            (sides, then area); a class is offered only when the capped size still reads as that class by SZ1's
//            megapixel bounds (≤ 2 MP 1K, ≤ 5 MP 2K, ≤ 20 MP 4K) and obeys every rule of the schema
//   rounding each side to the model's multiple (16 when the schema states none), nearest first, then down when the
//            nearest breaks a bound
//   default  3:4 at the highest class offered (the Studio's start shape; max quality)
//
// The rules come from the schema's own words (MiniMax: "multiple of 32", "area between 655,360 and 20,000,000",
// "aspect ratio between 1:3 and 3:1", "each side to 480 to 7712"; Qwen 3.0: "Valid range: 512*512–1440*1440" — it can
// mean each side 512–1440 OR a pixel count 512²–1440², so a size must obey BOTH readings) or, where only the raw schema's minimum / maximum state them (dropped by normalizeSchema for a
// text field), from SIDE_BOUNDS below — copied from those schemas. A model whose text states no size format at all
// (Flux Kontext dev: "The size of the generated image.") is left as it is.
//
// Wan 2.7 / 2.7 Pro image-edit take only 1K / 2K and follow picture 1's format (wan27FollowsPicture: the Studio shows a
// note). Pure; no React, no network.

import { imageClassOf } from "@/lib/models/sizeClass";
import { ratioOf } from "@/lib/studio/play";
import type { FieldSpec } from "@/lib/models/types";

export type FreeSizeRule = {
  /** between width and height: "*" ("1024*1024") or "x" ("1024x1024") */
  sep: "*" | "x";
  /** each side a multiple of this */
  step: number;
  /** each side, inclusive */
  side: [number, number];
  /** width × height, inclusive */
  area: [number, number];
  /** width ÷ height, inclusive */
  ratio: [number, number];
};

/** the Studio's formats for a free size, in the order emitted (ShapePicker re-orders by SHAPE_ORDER; the rest keep this) */
export const FREE_SHAPES: readonly [number, number][] = [[3, 4], [9, 16], [1, 1], [2, 3], [4, 3], [3, 2], [16, 9]];
/** the class's canonical pixel count */
export const CLASS_PX: Readonly<Record<string, number>> = { "4K": 4096 ** 2, "2K": 2048 ** 2, "1K": 1024 ** 2 };
const CLASSES = ["4K", "2K", "1K"] as const;

/** sides stated only by the raw schema's minimum / maximum (normalizeSchema keeps no bounds for a text field) */
const SIDE_BOUNDS: readonly [RegExp, [number, number]][] = [
  [/^black-forest-labs\/flux-2-(pro|flex)\/(edit|text-to-image)$/, [256, 2048]],
  [/^qwen\/qwen-image-2\.0(-pro)?\/edit$/, [512, 2048]],
  [/^bytedance\/seedream-v4\/(edit|edit-sequential)$/, [1024, 4096]],
  [/^black-forest-labs\/flux-kontext-dev-lora$/, [1, 1536]],
];

const num = (s: string) => Number(s.replace(/,/g, ""));

/** a free-text size field's rules, read from its description (and SIDE_BOUNDS); null = not a free size (a list, or a
 *  text that states no width × height format). Pure. */
export function freeSizeRule(modelId: string, f: Pick<FieldSpec, "name" | "kind" | "description" | "options">): FreeSizeRule | null {
  if (f.name !== "size" || f.options?.length || (f.kind !== "text" && f.kind !== "textarea")) return null;
  const d = f.description ?? "";
  if (!/width\s*[*x×]\s*height/i.test(d)) return null;
  const sep: "*" | "x" = /width\s*x\s*height/i.test(d) && !/width\s*\*\s*height/i.test(d) ? "x" : "*";
  const step = Number(/multiple of (\d+)/i.exec(d)?.[1]) || 16;
  let side: [number, number] = [1, Infinity];
  const sideTxt = /each side (?:to|between) (\d[\d,]*) (?:to|and) (\d[\d,]*)/i.exec(d);
  if (sideTxt) side = [num(sideTxt[1]), num(sideTxt[2])];
  const known = SIDE_BOUNDS.find(([re]) => re.test(modelId));
  if (known) side = known[1];
  let area: [number, number] = [1, Infinity];
  const areaTxt = /area[^.]*?between (\d[\d,]*) and (\d[\d,]*)/i.exec(d);
  if (areaTxt) area = [num(areaTxt[1]), num(areaTxt[2])];
  const range = /valid range:\s*(\d+)\s*\*\s*(\d+)\s*[–—-]\s*(\d+)\s*\*\s*(\d+)/i.exec(d);
  if (range) {
    // ambiguous (each side, or the pixel count?): both readings at once
    area = [Number(range[1]) * Number(range[2]), Number(range[3]) * Number(range[4])];
    side = [Math.max(side[0], Math.min(Number(range[1]), Number(range[2]))), Math.min(side[1], Math.max(Number(range[3]), Number(range[4])))];
  }
  let ratio: [number, number] = [0, Infinity];
  const ratioTxt = /aspect ratio[^.]*?between (\d+):(\d+) and (\d+):(\d+)/i.exec(d);
  if (ratioTxt) ratio = [Number(ratioTxt[1]) / Number(ratioTxt[2]), Number(ratioTxt[3]) / Number(ratioTxt[4])];
  if (!sideTxt && !known && !areaTxt && !range) return null;
  return { sep, step, side, area, ratio };
}

/** whether w × h obeys every rule. Pure. */
export function obeys(rule: FreeSizeRule, w: number, h: number): boolean {
  const r = w / h;
  return (
    Number.isInteger(w) && Number.isInteger(h) && w % rule.step === 0 && h % rule.step === 0 &&
    Math.min(w, h) >= rule.side[0] && Math.max(w, h) <= rule.side[1] &&
    w * h >= rule.area[0] && w * h <= rule.area[1] &&
    r >= rule.ratio[0] - 1e-9 && r <= rule.ratio[1] + 1e-9
  );
}

/** the size sent for a format (a:b) and a class, as "W*H" / "WxH" — null when the model cannot make that class in that
 *  format. Pure. */
export function freeSizeOf(rule: FreeSizeRule, a: number, b: number, cls: string, largest = false): string | null {
  const px = largest ? Infinity : CLASS_PX[cls];
  if (!px) return null;
  const r = a / b;
  // no pixel cap at all (the largest size, a model bounded by its sides only): start from a square of its longest side
  const target = Math.min(px, rule.area[1], rule.side[1] ** 2);
  if (!Number.isFinite(target)) return null;
  let w0 = Math.sqrt(target * r);
  let h0 = Math.sqrt(target / r);
  const s = Math.min(1, rule.side[1] / Math.max(w0, h0));
  w0 *= s;
  h0 *= s;
  const near = (x: number) => Math.round(x / rule.step) * rule.step;
  const down = (x: number) => Math.floor(x / rule.step) * rule.step;
  const want = ratioOf(a, b);
  const ok = ([w, h]: number[]) => obeys(rule, w, h) && imageClassOf(w, h) === cls && ratioOf(w, h) === want;
  // the nearest when it obeys; else the largest of the rounded-down ones that does (so 3:4 and 4:3 mirror each other)
  let best = ok([near(w0), near(h0)]) ? [near(w0), near(h0)] : null;
  if (!best) for (const c of [[down(w0), near(h0)], [near(w0), down(h0)], [down(w0), down(h0)]]) if (ok(c) && (!best || c[0] * c[1] > best[0] * best[1])) best = c;
  return best ? `${best[0]}${rule.sep}${best[1]}` : null;
}

/** every (format, class) the model allows, formats in FREE_SHAPES order, classes high → low. Pure. */
export function freeSizeOptions(rule: FreeSizeRule): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (const [a, b] of FREE_SHAPES) {
    const got = CLASSES.map((c) => [c, freeSizeOf(rule, a, b, c)] as const).filter(([, v]) => v);
    // a format whose only class is 1K (the model's cap keeps it there): its largest valid size, not 1024²
    if (got.length === 1 && got[0][0] === "1K") {
      const v = freeSizeOf(rule, a, b, "1K", true) ?? got[0][1]!;
      out.push({ value: v, label: v });
      continue;
    }
    for (const [, v] of got) out.push({ value: v!, label: v! });
  }
  return out;
}

/** a field as the Image Studio offers it: a free size → its list (default 3:4 at the highest class); any other field,
 *  or a free size whose rules allow nothing, as it is. Pure. */
export function studioSizeField(modelId: string, f: FieldSpec, rule: FreeSizeRule | null = freeSizeRule(modelId, f)): FieldSpec {
  if (!rule) return f;
  const options = freeSizeOptions(rule);
  if (!options.length) return f;
  return { ...f, kind: "select", options, default: options[0].value };
}

/** FM1: the Image Studio's view of a model's fields (free sizes become lists); a video model's fields as they are.
 *  `wan27fmt` (FM1-test): Wan 2.7 / 2.7 Pro image-edit's size as formats × 1K / 2K under WAN27_RULE. Pure. */
export function studioFieldsOf(modelId: string, fields: readonly FieldSpec[], kind: "image" | "video", wan27fmt = false): FieldSpec[] {
  if (kind !== "image") return [...fields];
  const wan = wan27fmt && wan27FollowsPicture(modelId);
  return fields.map((f) => (wan && f.name === "size" ? studioSizeField(modelId, f, WAN27_RULE) : studioSizeField(modelId, f)));
}

/** Wan 2.7 / 2.7 Pro image-edit: 1K / 2K only, the format follows picture 1 (the Studio notes it under the size) */
export const wan27FollowsPicture = (modelId: string): boolean => /^alibaba\/wan-2\.7(-pro)?\/image-edit$/.test(modelId);

// ── FM1-test (2026-11-30, a TEMPORARY switch until one real run confirms it — then promoted or reverted) ──
// With localStorage["rs.studio.wan27fmt"] === "1", Wan 2.7 / 2.7 Pro image-edit offer the format tiles + 1K / 2K and
// send `size` as "W*H" under Alibaba's upstream rule (not in Atlas's schema, which lists only "1K" / "2K"): total pixels
// 768*768–2048*2048, ratio 1:8–8:1, sides multiples of 16. Without the switch: FM1 exactly (1K / 2K, the note).
export const WAN27_FMT_KEY = "rs.studio.wan27fmt";
export const WAN27_RULE: FreeSizeRule = { sep: "*", step: 16, side: [1, Infinity], area: [768 * 768, 2048 * 2048], ratio: [1 / 8, 8] };
/** the test switch, read once (false on the server, or when storage throws) */
export function wan27FormatOn(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(WAN27_FMT_KEY) === "1";
  } catch {
    return false;
  }
}
