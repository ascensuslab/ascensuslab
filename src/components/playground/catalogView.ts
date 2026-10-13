// The Playground's models catalogue — its pure parts (slice U4, 2026-10-12 — Hairline README §4 "Playground — models
// catalogue", ModelCatalog.dc.html's inline values and logic; the phone package CHANGES §5 "Models"). No React, no
// network: Catalog.tsx, the one-model page and scripts/models-page-golden.mts read these. What lives here:
//   the copy (CAT_COPY — the spec's strings verbatim);
//   the capability of a catalog entry (capabilityOf): its input type(s) → its output type + the name ("Text to image",
//     "Image to video", "Reference to video" = video + image in, "Upscale video" …), derived from the catalog's task, kind
//     and id (README §4 "Capabilities"); the type icons (the prototype's IC paths);
//   the price a tile shows (priceOf): the cheapest priced tier "$0.0612" + "/ s · your key" (every catalog model runs on
//     the user's own key; "· app" is the app-billed unit word, kept for a model the app bills); no priced tier → the
//     prototype's "Price shown before it runs" — a zero price never shows;
//   the model a version belongs to (groupKeyOf / modelNameOf / versionLabelOf / versionsOf): "Wan 3.0 Prime" and its
//     versions "Image to video · Reference to video · Text to video" (the catalog's twins: the same id but its last part);
//   the id the product shows and hands to the agent (displayIdOf / entryOfDisplayId): the catalog's id, except the
//     provider's own models, which carry its name — those read "realstagram/…", the spelling the agent's tools accept
//     (src/lib/mcp/tools/read.ts agentModelId; BRIEF-COMMON rule 6: the provider is never named);
//   the account's use (usedCountsOf: how many of its workflows — the system ones it shows and its own — call the model);
//     the picture (catalogIdOfRow: which catalog model made a generations row, so the tile can show the account's own
//     still); the filters, their counts, the order, the grid sizes (COLS [9, 7, 6, 5], default 7).

import type { CatalogEntry, PriceRow } from "@/lib/models/types";
import { fmtRate, unitWord, vendorName } from "@/components/models/modelsView";

// ── the copy (README §4; ModelCatalog.dc.html) ───────────────────────────────────────────────────────────────────────
export const CAT_COPY = {
  title: "Models",
  filters: "Filters",
  clear: "Clear",
  input: "Input",
  output: "Output",
  used: "Used in my workflows",
  empty: "No model matches these filters.",
  meta: (total: number, n: number) => `${total.toLocaleString("en-US")} models · showing ${n.toLocaleString("en-US")}`,
  smaller: "Smaller",
  bigger: "Bigger",
  gridTitle: "Grid · switch to list",
  listTitle: "List · switch to grid",
  colModel: "Model",
  colDoes: "What it does",
  colPrice: "Price",
  colUsed: "Used in",
  usedTitle: (n: number) => `Used in ${n} of your workflows`,
  usedCell: (n: number) => (n > 0 ? `${n} workflow${n > 1 ? "s" : ""}` : "—"),
  noPrice: "Price shown before it runs",
  yourKey: "your key",
  app: "app",
  /** the phone's Filters row (CHANGES §5 "Filter row": role="group" aria-label "Filters") */
  filtersLabel: "Filters",
} as const;

// ── the types and their icons (ModelCatalog.dc.html `IC`; a 24 px viewBox, stroke icons) ─────────────────────────────
export type InType = "Text" | "Image" | "Video" | "Audio";
/** the output side: the three the filter offers, plus what a few catalog models give (text, a 3D model) */
export type OutType = "Image" | "Video" | "Audio" | "Text" | "3D";
export const IN_TYPES: readonly InType[] = ["Text", "Image", "Video", "Audio"];
export const OUT_TYPES: readonly Extract<OutType, "Image" | "Video" | "Audio">[] = ["Image", "Video", "Audio"];
export const TYPE_ICON: Record<InType | OutType, string> = {
  Text: "M5 6h14 M5 10h14 M5 14h9",
  Image: "M4 5h16v14H4z M4 15l5-5 4 4 3-3 4 4",
  Video: "M4 5h16v14H4z M10 9.5v5l4-2.5z",
  Audio: "M4 10v4 M8 7v10 M12 4v16 M16 8v8 M20 11v2",
  // not in the prototype (no 3D model there): the search spec's model glyph, a cube (round 7 CHANGES §2 "Search")
  "3D": "M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12L4 7.5",
};
/** the arrow between the input icons and the output icon (9 px in the caption) */
export const ARROW_PATH = "M5 12h14 M13 6l6 6-6 6";
/** the workflow icon of the "used" badge (two boxes + an elbow) */
export const WORKFLOW_PATH = "M4 4.5h6.5v5H4z M13.5 14.5H20v5h-6.5z M7.25 9.5v4.5a3 3 0 0 0 3 3h3.25";
export const VIEW_ICON = { grid: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z", list: "M4 6h16 M4 12h16 M4 18h16" } as const;
export const CHECK_PATH = "M5 12.5l4.5 4.5L19 7.5";

// ── the capability (README §4 "Capabilities") ────────────────────────────────────────────────────────────────────────
export type Capability = { cap: string; ins: InType[]; out: OutType };

const lastPart = (id: string) => id.split("/").pop() ?? id;
const has = (e: Pick<CatalogEntry, "id" | "name">, re: RegExp) => re.test(e.id) || re.test(e.name);
const KIND_OUT: Record<CatalogEntry["kind"], OutType> = { video: "Video", image: "Image", audio: "Audio" };

/** What a model does, from the catalog alone (no schema read): the task is the provider's first category ("image-to-
 *  video", "video-to-video", "tools" …), the kind its output; the id names the special ones (reference-to-video, an
 *  upscaler). The inputs are the capability's "from" side (a prompt rides along with most; README §4's Text to image is
 *  [Text], Image to image [Image], Reference to video [Video, Image]). */
export function capabilityOf(e: Pick<CatalogEntry, "id" | "name" | "kind" | "task">): Capability {
  const out = KIND_OUT[e.kind] ?? "Image";
  const ref = /reference-to-video/i.test(e.id);
  const upscale = has(e, /upscal/i);
  switch (e.task) {
    case "text-to-image":
      return { cap: "Text to image", ins: ["Text"], out: "Image" };
    case "image-to-image":
      return { cap: "Image to image", ins: ["Image"], out: "Image" };
    case "text-to-video":
      return { cap: "Text to video", ins: ["Text"], out: "Video" };
    case "reference-to-video":
      return { cap: "Reference to video", ins: ["Video", "Image"], out: "Video" };
    case "image-to-video":
      return ref ? { cap: "Reference to video", ins: ["Video", "Image"], out: "Video" } : { cap: "Image to video", ins: ["Image"], out: "Video" };
    case "video-to-video":
    case "video-generation":
      if (ref) return { cap: "Reference to video", ins: ["Video", "Image"], out: "Video" };
      if (upscale) return { cap: "Upscale video", ins: ["Video"], out: "Video" };
      return { cap: "Video to video", ins: ["Video"], out: "Video" };
    case "audio-to-video":
      return { cap: "Audio to video", ins: ["Audio", "Image"], out: "Video" };
    case "text-to-speech":
    case "text-to-audio":
      return { cap: "Text to audio", ins: ["Text"], out: "Audio" };
    case "speech-to-text":
      return { cap: "Audio to text", ins: ["Audio"], out: "Text" };
    case "video-understanding":
      return { cap: "Video to text", ins: ["Video"], out: "Text" };
    case "image-to-3d":
      return { cap: "Image to 3D", ins: ["Image"], out: "3D" };
    case "text-to-3d":
      return { cap: "Text to 3D", ins: ["Text"], out: "3D" };
    case "tools":
      if (out === "Video") return upscale ? { cap: "Upscale video", ins: ["Video"], out: "Video" } : { cap: "Video to video", ins: ["Video"], out: "Video" };
      return upscale ? { cap: "Upscale image", ins: ["Image"], out: "Image" } : { cap: "Image to image", ins: ["Image"], out: "Image" };
  }
  // a task this build has not seen: its own words ("x-to-y" → "X to y"), its kind as the output
  const words = (e.task || lastPart(e.id)).replace(/[-_]+/g, " ").trim();
  return { cap: words ? words.charAt(0).toUpperCase() + words.slice(1) : out, ins: [], out };
}

// ── the price (README §4 "the price (12.5 px 600) + unit (11.5 px --m-mute), e.g. "$0.0612 / s · your key"") ─────────
/** a tier's unit as the catalogue spells it: the Models words (unitWord: "/s" → "/ s", "/pic" → "/ image", "/minute" →
 *  "/ min") with "/ 1K characters" for the per-character models (ModelCatalog.dc.html: Eleven v3 "$0.10 / 1K characters") */
export function unitOf(unit: string): string {
  const w = unitWord(unit);
  return w === "/ 1K chars" ? "/ 1K characters" : w;
}
export type Billed = "key" | "app";
export type TilePrice = { main: string; unit: string };
/** the cheapest priced tier (a tier priced $0 is never shown — the rule "a zero price never shows"); none → the
 *  prototype's "Price shown before it runs" in the unit's place */
export function cheapestTier(e: Pick<CatalogEntry, "price">): PriceRow | null {
  const priced = e.price.rows.filter((r) => r.usd > 0);
  return priced.length ? priced.reduce((a, b) => (b.usd < a.usd ? b : a)) : null;
}
export function priceOf(e: Pick<CatalogEntry, "price">, billed: Billed = "key"): TilePrice {
  const t = cheapestTier(e);
  if (!t) return { main: "", unit: CAT_COPY.noPrice };
  return { main: fmtRate(t.usd), unit: `${unitOf(t.unit)} · ${billed === "key" ? CAT_COPY.yourKey : CAT_COPY.app}` };
}
/** "$0.0612 / s · your key" (the list view's Price cell, the aria-label) */
export const priceLine = (p: TilePrice): string => (p.main ? `${p.main} ${p.unit}` : p.unit);

// ── the model a version belongs to ───────────────────────────────────────────────────────────────────────────────────
/** The twins' key: the id without its last part — "alibaba/wan-3.0-prime" for the three Wan 3.0 Prime versions,
 *  "qwen-image-3.0" for "qwen-image-3.0/edit". A one-part prefix that is only a company ("black-forest-labs/flux-dev",
 *  "bytedance/seedream-v4") has no digit: then the id stands alone (no twins). */
export function groupKeyOf(id: string): string {
  const parts = id.split("/");
  if (parts.length < 2) return id;
  const prefix = parts.slice(0, -1);
  if (prefix.length >= 2) return prefix.join("/");
  return /\d/.test(prefix[0]) ? prefix[0] : id;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** The version's own words, from its last id part: "reference-to-video" → "Reference to video", "edit-developer" →
 *  "Edit developer" (the Versions switch's labels; README §5 "Reference to video · Image to video · Text to video"). */
export function versionLabelOf(id: string): string {
  const w = lastPart(id).replace(/[-_]+/g, " ").trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : id;
}
/** The model's name without its version words, for a model with twins: "Wan-3.0-Prime Reference-to-video" → "Wan 3.0
 *  Prime" (the hyphens of the pricing page's name read as spaces, as README §4 / §5 write it); "Nano Banana 2 Edit
 *  Developer" → "Nano Banana 2". A model without twins (`twins` false, or an id with no twin key), or a name that does
 *  not end with its version's words, keeps the pricing page's exact name ("BytePlus Video Upscaler"). */
export function modelNameOf(e: Pick<CatalogEntry, "id" | "name">, twins = true): string {
  if (!twins || groupKeyOf(e.id) === e.id) return e.name;
  const words = e.name.trim().split(/\s+/);
  const tail = norm(lastPart(e.id)).split(" ");
  // drop the trailing words that spell the version ("Reference-to-video" = reference to video)
  let i = words.length;
  let t = tail.length;
  while (i > 1 && t > 0) {
    const w = norm(words[i - 1]).split(" ");
    const seg = tail.slice(Math.max(0, t - w.length), t);
    if (w.join(" ") !== seg.join(" ")) break;
    i--;
    t -= w.length;
  }
  if (t > 0 || i === words.length) return e.name;
  return words.slice(0, i).join(" ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
}
/** The versions of the model an entry belongs to, in the catalog's order (itself alone when it has no twins). */
export function versionsOf<T extends Pick<CatalogEntry, "id">>(e: T, all: readonly T[]): T[] {
  const key = groupKeyOf(e.id);
  if (key === e.id) return [e];
  const out = all.filter((x) => groupKeyOf(x.id) === key);
  return out.length ? out : [e];
}
/** "Alibaba" (the breadcrumb's developer); a blank vendor = the app's own model */
export const developerOf = (e: Pick<CatalogEntry, "vendor">): string => vendorName(e.vendor) || "Realstagram";

// ── the id the product shows (and hands to the agent) ────────────────────────────────────────────────────────────────
const OWN_PREFIX = "realstagram/";
/** The catalog's id, except the provider's own models (no vendor: their id's first part is the provider's name) —
 *  those read "realstagram/<rest>", the spelling the agent's tools accept. */
export function displayIdOf(e: Pick<CatalogEntry, "id" | "vendor">): string {
  if (e.vendor) return e.id;
  const rest = e.id.split("/").slice(1).join("/");
  return rest ? `${OWN_PREFIX}${rest}` : e.id;
}
/** The catalog entry an address names (/playground/<display id>): its display id, or its catalog id. */
export function entryOfDisplayId<T extends Pick<CatalogEntry, "id" | "vendor">>(shown: string, all: readonly T[]): T | null {
  const s = shown.trim().replace(/^\/+|\/+$/g, "");
  if (!s) return null;
  return all.find((e) => displayIdOf(e) === s) ?? all.find((e) => e.id === s) ?? null;
}
/** /playground/<display id> (each part encoded; the slashes stay) */
export const modelHref = (e: Pick<CatalogEntry, "id" | "vendor">): string =>
  `/playground/${displayIdOf(e).split("/").map(encodeURIComponent).join("/")}`;

// ── the account's use of a model ─────────────────────────────────────────────────────────────────────────────────────
type CardLike = { ref?: string; steps: readonly { model?: string }[] };
/** catalog id → how many of the account's workflows call it (each workflow once; the system ones the library lists —
 *  not the hidden — and the account's own; README §4 "the "used" badge … count") */
export function usedCountsOf(cards: readonly CardLike[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of cards) {
    const ids = new Set(c.steps.map((s) => s.model).filter((m): m is string => typeof m === "string" && !!m));
    for (const id of ids) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/** The catalog models the app's own rows were made with (their `model` column / mode), for the account's stills:
 *  a Wan bar video (src/lib/atlas.ts WAN_MODEL), an upscale (UPSCALE_MODEL), a carousel slide (NANO_EDIT_MODEL). */
export const WAN_BAR_MODEL = "alibaba/wan-3.0-prime/reference-to-video";
export type RowLike = { mode?: string | null; model?: string | null; runModel?: string | null };
/** Which catalog model made a generations row: a model run's params.run.model; a Wan bar row ("wan3") the Wan 3.0
 *  Prime reference-to-video; else the row's `model` when it is a catalog id (an upscale, a carousel slide). */
export function catalogIdOfRow(r: RowLike, known: (id: string) => boolean): string | null {
  if (r.mode === "model") return r.runModel && known(r.runModel) ? r.runModel : null;
  if (r.model === "wan3") return WAN_BAR_MODEL;
  return r.model && known(r.model) ? r.model : null;
}

// ── the filters, their counts, the order ─────────────────────────────────────────────────────────────────────────────
export type CatFilters = { ins: readonly InType[]; outs: readonly OutType[]; used: boolean };
export const NO_FILTERS: CatFilters = { ins: [], outs: [], used: false };
export type CatRow = {
  id: string;
  shownId: string;
  href: string;
  name: string;
  cap: Capability;
  price: TilePrice;
  used: number;
  /** the picture: the account's still made with this model, else the model's own cover; null = none (audio: a waveform) */
  picture: string | null;
  /** the picture is the account's own (a video's still goes through VideoStill) */
  own: boolean;
  video: boolean;
};

/** README §4 / CHANGES §5 "Toggles": a model stays if any of its inputs is on, if its output is on, and (Used in my
 *  workflows) if it is used at least once. */
export function matchesFilters(r: Pick<CatRow, "cap" | "used">, f: CatFilters): boolean {
  if (f.ins.length && !r.cap.ins.some((t) => f.ins.includes(t))) return false;
  if (f.outs.length && !f.outs.includes(r.cap.out)) return false;
  if (f.used && !(r.used > 0)) return false;
  return true;
}
/** the counts beside each filter (over every model, as the prototype counts them) */
export function filterCounts(rows: readonly Pick<CatRow, "cap">[]): { ins: Record<InType, number>; outs: Record<"Image" | "Video" | "Audio", number> } {
  const ins = { Text: 0, Image: 0, Video: 0, Audio: 0 } as Record<InType, number>;
  const outs = { Image: 0, Video: 0, Audio: 0 } as Record<"Image" | "Video" | "Audio", number>;
  for (const r of rows) {
    for (const t of r.cap.ins) ins[t]++;
    if (r.cap.out === "Image" || r.cap.out === "Video" || r.cap.out === "Audio") outs[r.cap.out]++;
  }
  return { ins, outs };
}

/** The catalogue's rows: the used models first (most used first), then the curated set in its order, then the rest by
 *  id. The picture: the account's newest still made with the model (`stills`), else its cover; an audio model has none
 *  (its tile is a waveform). */
export function catalogRows(
  all: readonly CatalogEntry[],
  opts: { used?: ReadonlyMap<string, number>; stills?: ReadonlyMap<string, { url: string; video: boolean }>; curatedOrder?: readonly string[] } = {},
): CatRow[] {
  const used = opts.used ?? new Map<string, number>();
  const rank = new Map((opts.curatedOrder ?? []).map((id, i) => [id, i]));
  const groupSize = new Map<string, number>();
  for (const e of all) groupSize.set(groupKeyOf(e.id), (groupSize.get(groupKeyOf(e.id)) ?? 0) + 1);
  const rows = all.map((e, i) => {
    const still = opts.stills?.get(e.id) ?? null;
    const audio = e.kind === "audio";
    return {
      row: {
        id: e.id,
        shownId: displayIdOf(e),
        href: modelHref(e),
        name: modelNameOf(e, (groupSize.get(groupKeyOf(e.id)) ?? 0) > 1),
        cap: capabilityOf(e),
        price: priceOf(e),
        used: used.get(e.id) ?? 0,
        picture: audio ? null : (still?.url ?? e.coverUrl ?? null),
        own: !audio && !!still,
        video: !audio && !!still?.video,
      } satisfies CatRow,
      i,
    };
  });
  const curatedRank = (id: string) => rank.get(id) ?? Number.POSITIVE_INFINITY;
  rows.sort((a, b) => b.row.used - a.row.used || curatedRank(a.row.id) - curatedRank(b.row.id) || a.i - b.i);
  return rows.map((r) => r.row);
}

/** the tile's accessible name (CHANGES §5 "Card": "{name} · {capability} · {price} {unit}") */
export const tileLabel = (r: Pick<CatRow, "name" | "cap" | "price">): string => `${r.name} · ${r.cap.cap} · ${priceLine(r.price)}`;

// ── the grid sizes (README §4 "repeat(N,…) with N [9, 7, 6, 5] (default 7)") ─────────────────────────────────────────
export const COLS = [9, 7, 6, 5] as const;
export const DEFAULT_Z = 1;
export const clampZ = (z: number): number => Math.max(0, Math.min(COLS.length - 1, Math.round(Number.isFinite(z) ? z : DEFAULT_Z)));
export type CatLayout = "grid" | "list";

/** the audio tile's waveform (ModelCatalog.dc.html `WAVE`: 22 bars) */
export const WAVE = Array.from({ length: 22 }, (_, i) => `${Math.round(14 + 66 * Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23 + 0.6)))}%`);
