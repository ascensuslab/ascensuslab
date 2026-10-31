// The Playground's models catalogue — its pure parts (slice U4, 2026-10-12 — Hairline README §4 "Playground — models
// catalogue", ModelCatalog.dc.html's inline values and logic; the phone package CHANGES §5 "Models"). No React, no
// network: Catalog.tsx, the one-model page and scripts/models-page-golden.mts read these. What lives here:
//   the copy (CAT_COPY — the spec's strings verbatim);
//   the capability of a catalog entry (capabilityOf): its input type(s) → its output type + the name ("Text to image",
//     "Image to video", "Reference to video" = video + image in, "Upscale video" …), derived from the catalog's task, kind
//     and id (README §4 "Capabilities"); the type icons (the prototype's IC paths);
//   the price a tile shows (priceOf): the cheapest priced tier "$0.0612" + "/ s · your key" (every catalog model runs on
//     the user's own key; "· app" was the app-billed unit word — no model is billed by the app since PK1); no priced tier → the
//     prototype's "Price shown before it runs" — a zero price never shows;
//   the model a version belongs to (groupKeyOf / modelNameOf / versionLabelOf / versionsOf): "Wan 3.0 Prime" and its
//     versions "Image to video · Reference to video · Text to video" (the catalog's twins: the same id but its last part);
//   the id the product shows and hands to the agent (displayIdOf / entryOfDisplayId): the catalog's id, except the
//     provider's own models, which carry its name — those read "realstagram/…", the spelling the agent's tools accept
//     (src/lib/mcp/tools/read.ts agentModelId; BRIEF-COMMON rule 6: the provider is never named);
//   the account's use (usedCountsOf: how many of its workflows — the system ones it shows and its own — call the model);
//     the picture (catalogIdOfRow: which catalog model made a generations row, so the tile can show the account's own
//     still); the filters, their counts, the order, the grid sizes (COLS [9, 7, 6, 5], default 7);
//   AR4 (2026-10-24 — Daniel: "there's a lot of fucking models … display a couple that are important to us and then have
//     others listed as others … maybe add some to the favorites and they are displayed first"): the sections
//     (catalogSections: the user's Favourites, then the important set — src/lib/models/important.json, data — then Others),
//     the app's own two models as tiles (AR4's appRowOf — since PV1 the worker's and the chat models' rows: gpuRowOf, llmRowOf), the
//     "for" line under a twin's name (forLineOf: from the catalog's own version words + its developer flag), and the order
//     every model picker uses (favouritesFirst, modelMenuOptions — the Workflows model node's menu).
//   PV1 (2026-10-30 — Daniel: "do the same thing with OpenRouter … it needs to show if it's from OpenRouter or from Atlas";
//     decisions: the provider QUIET — a badge + a filter here; the LLM list = the curated seven as tiles + "Others" with
//     search and filters over all of them): one catalogue over every provider (src/lib/models/unified.ts — AnyEntry). A row
//     carries its `provider` (the tile's small `.pg-prov` badge, `data-provider`), its `kind` (video · image · audio · llm
//     · gpu), its developer word, the id the "used" counts speak (`usedKey`) and, for a chat model, `llm` (context, JSON,
//     free, the per-1M prices). rowOf dispatches: the media mapper, llmRowOf ("$0.75 / 1M in · $3.75 / 1M out · your key",
//     "free · your key"; its page /playground/llm/<id>), gpuRowOf (the face swap — `external`: its tile opens where it
//     runs, the Studio). Every row is on the user's own key ("· your key"; the app bills nothing since PK1). The filters
//     add the providers, JSON answers, Free and a search (the Others head); the counts add the providers and Text out. The
//     app's own list (appModels.ts) is gone: the GPU worker and the chat models are rows like any other.
//   PC1 (2026-10-31 — Daniel: "show the input and output right in the cards"): a row's picture = the model's designed file,
//     else its family's (pictureOf — /models/<slug>.webp, the manifest modelPictures.ts), else the still → the cover.

import type { AnyEntry, CatalogEntry, GpuEntry, LlmEntry, PriceRow } from "@/lib/models/types";
import { BRAND, ownModelPrefix, ownModelRest } from "@/lib/brand";
import { fmtRate, unitWord, vendorName } from "@/components/models/modelsView";
import { PROVIDER_IDS, type ProviderId } from "@/lib/providers";
import importantJson from "@/lib/models/important.json";
import { MODEL_PICTURE_SET } from "./modelPictures";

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
  /** the phone's Filters row (CHANGES §5 "Filter row": role="group" aria-label "Filters") */
  filtersLabel: "Filters",
  // AR4 (2026-10-24): the sections, the ★, the twins' line
  favourites: "Favourites",
  important: "Important",
  others: "Others",
  othersShow: "Show",
  othersHide: "Hide",
  starAdd: "Add to favourites",
  starRemove: "Remove from favourites",
  starOff: "Favourites aren’t available yet",
  developer: "the cheaper tier, same model",
  // PV1 (2026-10-30): the providers, the language models' filters, the search
  provider: "Provider",
  /** the badge's title (and the filter row's): who serves the model */
  providerTitle: (name: string) => `Served by ${name}`,
  llms: "Language models",
  json: "JSON answers",
  free: "Free",
  search: "Search models",
  searchHint: "Name, id or developer",
  /** a chat model's price words: "$0.75 / 1M in · $3.75 / 1M out · your key", "free · your key" */
  perMIn: "/ 1M in",
  perMOut: "/ 1M out",
  freeWord: "free",
  perImage: "/ image",
} as const;

// ── the types and their icons (ModelCatalog.dc.html `IC`; a 24 px viewBox, stroke icons) ─────────────────────────────
export type InType = "Text" | "Image" | "Video" | "Audio";
/** the output side: the four the filter offers (PV1: + Text — the language models, a few media models), plus a 3D model */
export type OutType = "Image" | "Video" | "Audio" | "Text" | "3D";
export const IN_TYPES: readonly InType[] = ["Text", "Image", "Video", "Audio"];
export type FilterOut = Extract<OutType, "Image" | "Video" | "Audio" | "Text">;
export const OUT_TYPES: readonly FilterOut[] = ["Image", "Video", "Audio", "Text"];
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
/** the ★ (AR4: a favourite) — a five-point star in the 24 px box */
export const STAR_PATH = "M12 3.6l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.62l-5.1 2.68.98-5.68-4.13-4.02 5.7-.83z";

// ── the capability (README §4 "Capabilities") ────────────────────────────────────────────────────────────────────────
export type Capability = { cap: string; ins: InType[]; out: OutType };

const lastPart = (id: string) => id.split("/").pop() ?? id;
const has = (e: Pick<CatalogEntry, "id" | "name">, re: RegExp) => re.test(e.id) || re.test(e.name);
const KIND_OUT: Record<CatalogEntry["kind"], OutType> = { video: "Video", image: "Image", audio: "Audio" };

const IN_WORD: Record<InType, string> = { Text: "Text", Image: "pictures", Video: "video", Audio: "sound" };
/** PV1: a chat model's capability — what it reads (text, + pictures / video / sound) → Text: "Text to text", "Text and
 *  pictures to text", "Text, pictures and video to text" */
export function llmCapabilityOf(e: Pick<LlmEntry, "vision" | "video" | "audio">): Capability {
  const ins: InType[] = ["Text", ...(e.vision ? (["Image"] as const) : []), ...(e.video ? (["Video"] as const) : []), ...(e.audio ? (["Audio"] as const) : [])];
  const words = ins.map((t) => IN_WORD[t]);
  const from = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  return { cap: `${from} to text`, ins, out: "Text" };
}
/** PV1: a GPU worker's (the face swap): a photo in, a picture out */
export const GPU_CAPABILITY: Capability = { cap: "Face swap", ins: ["Image"], out: "Image" };

/** What a model does, from the catalog alone (no schema read): the task is the provider's first category ("image-to-
 *  video", "video-to-video", "tools" …), the kind its output; the id names the special ones (reference-to-video, an
 *  upscaler). The inputs are the capability's "from" side (a prompt rides along with most; README §4's Text to image is
 *  [Text], Image to image [Image], Reference to video [Video, Image]). PV1: a chat model → llmCapabilityOf, a GPU worker →
 *  "Face swap". */
export function capabilityOf(
  e: Pick<CatalogEntry, "id" | "name" | "kind" | "task"> | Pick<LlmEntry, "kind" | "vision" | "video" | "audio"> | Pick<GpuEntry, "kind">,
): Capability {
  if (e.kind === "llm") return llmCapabilityOf(e);
  if (e.kind === "gpu") return GPU_CAPABILITY;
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
export type TilePrice = { main: string; unit: string };
/** the cheapest priced tier (a tier priced $0 is never shown — the rule "a zero price never shows"); none → the
 *  prototype's "Price shown before it runs" in the unit's place */
export function cheapestTier(e: Pick<CatalogEntry, "price">): PriceRow | null {
  const priced = e.price.rows.filter((r) => r.usd > 0);
  return priced.length ? priced.reduce((a, b) => (b.usd < a.usd ? b : a)) : null;
}
export function priceOf(e: Pick<CatalogEntry, "price">): TilePrice {
  const t = cheapestTier(e);
  if (!t) return { main: "", unit: CAT_COPY.noPrice };
  return { main: fmtRate(t.usd), unit: `${unitOf(t.unit)} · ${CAT_COPY.yourKey}` };
}
/** PV1: a chat model's price — per 1M tokens in and out ("$0.75 / 1M in · $3.75 / 1M out · your key"); a free one "free ·
 *  your key" */
export function llmPriceOf(e: Pick<LlmEntry, "free" | "pricing">): TilePrice {
  if (e.free) return { main: "", unit: `${CAT_COPY.freeWord} · ${CAT_COPY.yourKey}` };
  return { main: fmtRate(e.pricing.prompt), unit: `${CAT_COPY.perMIn} · ${fmtRate(e.pricing.completion)} ${CAT_COPY.perMOut} · ${CAT_COPY.yourKey}` };
}
/** PV1: a GPU worker's — one picture at its default steps ("≈ $0.064 / image · your key"); none → the no-price words */
export function gpuPriceOf(e: Pick<GpuEntry, "usdPerImage">): TilePrice {
  return e.usdPerImage > 0 ? { main: `≈ ${fmtRate(e.usdPerImage)}`, unit: `${CAT_COPY.perImage} · ${CAT_COPY.yourKey}` } : { main: "", unit: CAT_COPY.noPrice };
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
export const developerOf = (e: Pick<CatalogEntry, "vendor">): string => vendorName(e.vendor) || BRAND.name;

// ── the id the product shows (and hands to the agent) ────────────────────────────────────────────────────────────────
/** The catalog's id, except the provider's own models (no vendor: their id's first part is the provider's name) —
 *  those read "<slug>/<rest>" (BR1: the brand's prefix — Realstagram: "realstagram/<rest>"), the spelling the agent's
 *  tools accept. PV1: a chat model's row ("llm:<id>") and a worker's ("worker:<id>") show the bare id. */
export function displayIdOf(e: Pick<CatalogEntry, "id" | "vendor">): string {
  const bare = /^(?:llm|worker):(.+)$/.exec(e.id);
  if (bare) return bare[1];
  if (e.vendor) return e.id;
  const rest = e.id.split("/").slice(1).join("/");
  return rest ? `${ownModelPrefix()}${rest}` : e.id;
}
/** The catalog entry an address names (/playground/<display id>): its display id, or its catalog id. An own model's id
 *  under the legacy "realstagram/" prefix reads as the brand's (brand.ts ownModelRest — the same on Realstagram). */
export function entryOfDisplayId<T extends Pick<CatalogEntry, "id" | "vendor">>(shown: string, all: readonly T[]): T | null {
  const t = shown.trim().replace(/^\/+|\/+$/g, "");
  if (!t) return null;
  const rest = ownModelRest(t);
  const s = rest !== null ? `${ownModelPrefix()}${rest}` : t;
  return all.find((e) => displayIdOf(e) === s) ?? all.find((e) => e.id === t) ?? null;
}
/** PV1: a chat model's page — /playground/llm/<its id> (each part encoded; the slashes stay) */
export const llmHref = (modelId: string): string => `/playground/llm/${modelId.split("/").map(encodeURIComponent).join("/")}`;
/** /playground/<display id> (each part encoded; the slashes stay); PV1: a chat model's row → /playground/llm/<id> */
export const modelHref = (e: Pick<CatalogEntry, "id" | "vendor">): string =>
  e.id.startsWith("llm:") ? llmHref(e.id.slice(4)) : `/playground/${displayIdOf(e).split("/").map(encodeURIComponent).join("/")}`;

// ── the account's use of a model ─────────────────────────────────────────────────────────────────────────────────────
type CardLike = { ref?: string; steps: readonly { model?: string; worker?: string }[] };
/** catalog id → how many of the account's workflows call it (each workflow once; the system ones the library lists —
 *  not the hidden — and the account's own; README §4 "the "used" badge … count"). A step's `model` is a catalog id or
 *  the writer's (an llm step); a GPU step's `worker` counts as "worker:<id>" (AR4: the Qwen 2.1 BFS tile's badge). */
export function usedCountsOf(cards: readonly CardLike[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of cards) {
    const ids = new Set([
      ...c.steps.map((s) => s.model).filter((m): m is string => typeof m === "string" && !!m),
      ...c.steps.map((s) => s.worker).filter((w): w is string => typeof w === "string" && !!w).map((w) => `worker:${w}`),
    ]);
    for (const id of ids) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/** The catalog models the app's own rows were made with (their `model` column / mode), for the account's stills:
 *  a Wan bar video (src/lib/atlas.ts WAN_MODEL), an upscale (UPSCALE_MODEL), a carousel slide (NANO_EDIT_MODEL). */
export const WAN_BAR_MODEL = "alibaba/wan-3.0-prime/reference-to-video";
export type RowLike = { mode?: string | null; model?: string | null; runModel?: string | null };
/** Which catalog model made a generations row: a model run's params.run.model; a Wan bar row ("wan3") the Wan 3.0
 *  Prime reference-to-video; a GPU worker's row (a Qwen 2.1 swap: "qwen21-bfs") its row key ("worker:qwen21-bfs" — the
 *  tile's still; PV1: whenever the one catalog knows that worker); else the row's `model` when it is a catalog id (an
 *  upscale, a carousel slide). */
export function catalogIdOfRow(r: RowLike, known: (id: string) => boolean): string | null {
  if (r.mode === "model") return r.runModel && known(r.runModel) ? r.runModel : null;
  if (r.model === "wan3") return WAN_BAR_MODEL;
  if (r.model && known(`worker:${r.model}`)) return `worker:${r.model}`;
  return r.model && known(r.model) ? r.model : null;
}

// ── the filters, their counts, the order ─────────────────────────────────────────────────────────────────────────────
/** PV1: + the providers (none = every one), the language models' JSON answers / Free, the search words */
export type CatFilters = { ins: readonly InType[]; outs: readonly OutType[]; used: boolean; providers: readonly ProviderId[]; json: boolean; free: boolean; q: string };
export const NO_FILTERS: CatFilters = { ins: [], outs: [], used: false, providers: [], json: false, free: false, q: "" };
/** PV1: what a row is — a media model's kind, a chat model, a GPU worker */
export type RowKind = "video" | "image" | "audio" | "llm" | "gpu";
export type CatRow = {
  /** the row key: a media model's catalog id, "llm:<id>", "worker:<id>" (favourites, important.json) */
  id: string;
  shownId: string;
  href: string;
  name: string;
  cap: Capability;
  price: TilePrice;
  used: number;
  /** the picture (PC1): the model's designed file, else its family's (/models/<slug>.webp); else the account's still made
   *  with this model, else the model's own cover; null = none (audio: a waveform; a chat model, the worker: a glyph) */
  picture: string | null;
  /** PC1: the picture is a local designed / family file under public/models/ (drawn as it is: no thumb, no Referer rule) */
  designed: boolean;
  /** the picture is the account's own (a video's still goes through VideoStill) */
  own: boolean;
  video: boolean;
  /** AR4: the one line under the name saying what it is for — a twin's (forLineOf), a chat model's curated note, the
   *  worker's; null = none */
  forLine: string | null;
  /** PV1 (was AR4's `app`): the tile opens where the model runs (the GPU worker → the Studio), not a Playground page */
  external: boolean;
  /** PV1: who serves it (the quiet badge `.pg-prov`, the Provider filter) */
  provider: ProviderId;
  kind: RowKind;
  /** PV1: the breadcrumb's developer word ("Alibaba", "Google", "Qwen") — the search reads it */
  developer: string;
  /** PV1: the id the account's workflows name it by (usedCountsOf's key): a catalog id, a chat model's own id, "worker:<id>" */
  usedKey: string;
  /** PV1: a chat model's facts — its context, JSON answers, free, the per-1M prices */
  llm?: { context: number; json: boolean; free: boolean; inPerM: number; outPerM: number };
};

/** README §4 / CHANGES §5 "Toggles": a model stays if any of its inputs is on, if its output is on, and (Used in my
 *  workflows) if it is used at least once. PV1: if its provider is on (none on = every one), if it answers in JSON / is
 *  free (a language model's — those two keep only the chat models that do), and if every search word is in its name, its
 *  id, its developer or what it does. */
export function matchesFilters(r: Pick<CatRow, "cap" | "used"> & Partial<Pick<CatRow, "provider" | "llm" | "name" | "shownId" | "developer" | "forLine">>, f: CatFilters): boolean {
  if (f.ins.length && !r.cap.ins.some((t) => f.ins.includes(t))) return false;
  if (f.outs.length && !f.outs.includes(r.cap.out)) return false;
  if (f.used && !(r.used > 0)) return false;
  if (f.providers?.length && !(r.provider && f.providers.includes(r.provider))) return false;
  if (f.json && !r.llm?.json) return false;
  if (f.free && !r.llm?.free) return false;
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    const hay = [r.name ?? "", r.shownId ?? "", r.developer ?? "", r.cap.cap, r.forLine ?? ""].join(" ").toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  return true;
}
export type FilterCounts = {
  ins: Record<InType, number>;
  outs: Record<FilterOut, number>;
  /** PV1 */
  providers: Record<ProviderId, number>;
  json: number;
  free: number;
};
/** the counts beside each filter (over every model, as the prototype counts them); PV1: + the providers, Text out, the
 *  chat models that answer in JSON / are free */
export function filterCounts(rows: readonly (Pick<CatRow, "cap"> & Partial<Pick<CatRow, "provider" | "llm">>)[]): FilterCounts {
  const ins = { Text: 0, Image: 0, Video: 0, Audio: 0 } as Record<InType, number>;
  const outs = { Image: 0, Video: 0, Audio: 0, Text: 0 } as Record<FilterOut, number>;
  const providers = Object.fromEntries(PROVIDER_IDS.map((p) => [p, 0])) as Record<ProviderId, number>;
  let json = 0;
  let free = 0;
  for (const r of rows) {
    for (const t of r.cap.ins) ins[t]++;
    if (r.cap.out === "Image" || r.cap.out === "Video" || r.cap.out === "Audio" || r.cap.out === "Text") outs[r.cap.out]++;
    if (r.provider) providers[r.provider]++;
    if (r.llm?.json) json++;
    if (r.llm?.free) free++;
  }
  return { ins, outs, providers, json, free };
}

// ── PC1 (2026-10-31): the cards' pictures ───────────────────────────────────────────────────────────────────────────
// One picture per family ("input → output", the agency's own art) so the catalogue reads as one system; a model may get its
// own file later (Daniel's designs drop in under the same names). The manifest is generated from the folder, so the
// client never probes for a 404 (scripts/models-pictures.mts writes it; docs/MODELS.md "The cards' pictures").
/** the family a row's picture is drawn for: a chat model → "chat", the GPU worker → "face-swap", else its capability's
 *  words lower-cased, spaces → "-" ("Text to image" → "text-to-image", "Image to 3D" → "image-to-3d") */
export function familySlugOf(row: Pick<CatRow, "kind" | "cap">): string {
  if (row.kind === "llm") return "chat";
  if (row.kind === "gpu") return "face-swap";
  return row.cap.cap.toLowerCase().replace(/ /g, "-");
}
/** a model's own file name: its row key lower-cased, every character outside [a-z0-9.] → "-", the runs collapsed, the
 *  ends trimmed ("llm:google/gemini-3.8-flash" → "llm-google-gemini-3.8-flash") */
export const modelSlugOf = (rowId: string): string => rowId.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");
// PC1 part 2 (2026-10-31 — Daniel: "add the logo of the provider … the actual model provider … make like a logo based
// cards"): a card's hero is its developer's logo; the generator (scripts/models-pictures.mts) imports these two slug functions.
/** the developer words that name one maker several ways → its canonical slug (BRIEF-2's table: the logo file is chosen by
 *  the generator) */
const DEVELOPER_ALIAS: Readonly<Record<string, string>> = {
  "bytedance-seed": "bytedance",
  // BytePlus is ByteDance's cloud brand (the logo set has no BytePlus mark)
  byteplus: "bytedance",
  mistralai: "mistral",
  spacexai: "xai",
  "x-ai": "xai",
  moonshotai: "moonshot",
  "z-ai": "zai",
  "arcee-ai": "arcee",
  liquidai: "liquid",
  rekaai: "reka",
  kwaivgi: "kling",
  kuaishou: "kling",
  ltx: "lightricks",
  "ltx-2-3-quality": "lightricks",
  "meshy-v7": "meshy",
  "tripo-h3-1": "tripo",
  "krea-2-turbo": "krea",
  "qwen-image-3-0": "qwen",
  "qwen-image-3-0-pro": "qwen",
  "hidream-o1-1-5": "hidream",
  nousresearch: "nous",
  inclusionai: "inclusionai",
  // the catalog's vendor word "Sync.so" (the company is Sync)
  "sync-so": "sync",
};
const slugWords = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** a row's developer word (CatRow.developer: "ByteDance Seed", "MistralAI", "Kuaishou", the brand's name …) → the maker's
 *  canonical slug: lower case, every run outside [a-z0-9] → "-", trimmed, then the aliases; the brand's own name (the
 *  provider's own models, shown as the app's) → "ascensus-lab" */
export function developerSlugOf(developer: string): string {
  const s = slugWords(developer);
  if (s === slugWords(BRAND.name)) return "ascensus-lab";
  return DEVELOPER_ALIAS[s] ?? s;
}
/** The Wan models (Daniel, 2026-10-31 — Wan's own mark on their cards): "alibaba/wan-…" and the provider's own "wan-…" ones,
 *  read on the id the product SHOWS (displayIdOf — the provider's own read "<brand>/wan-…", brand.ts ownModelRest; the
 *  provider is never spelled). Their developer word stays Alibaba / the brand; only their picture's developer slug is "wan". */
export const isWanId = (shownId: string): boolean => shownId.startsWith("alibaba/wan-") || !!ownModelRest(shownId)?.startsWith("wan-");
/** the developer × family file: "<developer>__<family>" (two underscores — modelSlugOf never makes one); a Wan model's
 *  developer slug is "wan" (isWanId) */
export const vendorFamilySlugOf = (row: Pick<CatRow, "shownId" | "developer" | "kind" | "cap">): string =>
  `${isWanId(row.shownId) ? "wan" : developerSlugOf(row.developer)}__${familySlugOf(row)}`;
/** a slug has a file under public/models/ — the generated manifest (modelPictures.ts), never the network */
export const hasModelPicture = (slug: string): boolean => MODEL_PICTURE_SET.has(slug);
export const modelPictureUrl = (slug: string): string => `/models/${slug}.webp`;
/** The designed picture: the model's own file, else its developer × family file (part 2), else its family's; null = none
 *  (the row falls back to today's chain — the account's still, then the cover). `has` = which slugs have a file (the
 *  golden passes any set). */
export function pictureOf(row: Pick<CatRow, "id" | "shownId" | "kind" | "cap" | "developer">, has: (slug: string) => boolean = hasModelPicture): string | null {
  for (const slug of [modelSlugOf(row.id), vendorFamilySlugOf(row), familySlugOf(row)]) if (has(slug)) return modelPictureUrl(slug);
  return null;
}

/** what a row's mapper needs beside the entry: the account's use, its stills, the media catalog's twins */
export type RowCtx = {
  used?: ReadonlyMap<string, number>;
  stills?: ReadonlyMap<string, { url: string; video: boolean }>;
  /** PC1: which picture slugs have a file under public/models/ (absent = the manifest, hasModelPicture) */
  hasPicture?: (slug: string) => boolean;
  /** groupKeyOf → how many media entries share it (the model name without its version words) */
  groupSize?: ReadonlyMap<string, number>;
  /** twinKeyOf → how many media entries share it (the "for" line) */
  twins?: ReadonlyMap<string, number>;
};
/** a media model (Atlas Cloud) as a row: PC1 its designed / family picture; else the account's newest still, else its
 *  cover; an audio model without a file has none (a waveform) */
export function mediaRowOf(e: CatalogEntry, ctx: RowCtx = {}): CatRow {
  const still = ctx.stills?.get(e.id) ?? null;
  const audio = e.kind === "audio";
  const cap = capabilityOf(e);
  const developer = developerOf(e);
  const shownId = displayIdOf(e);
  // PC1: a designed / family picture wins over the account's still (the account's results live on the model page)
  const designed = pictureOf({ id: e.id, shownId, kind: e.kind, cap, developer }, ctx.hasPicture);
  const own = !designed && !audio && !!still;
  return {
    id: e.id,
    shownId,
    href: modelHref(e),
    name: modelNameOf(e, (ctx.groupSize?.get(groupKeyOf(e.id)) ?? 0) > 1),
    cap,
    price: priceOf(e),
    used: ctx.used?.get(e.id) ?? 0,
    picture: designed ?? (audio ? null : (still?.url ?? e.coverUrl ?? null)),
    designed: !!designed,
    own,
    video: own && !!still?.video,
    forLine: forLineOf(e, ctx.twins ?? new Map()),
    external: false,
    // every media model is Atlas Cloud's (catalog.ts sets it at load — a snapshot entry read as is has none)
    provider: "atlas",
    kind: e.kind,
    developer,
    usedKey: e.id,
  };
}
/** PV1: a chat model (OpenRouter) as a row — its page /playground/llm/<id>, PC1 the chat family's picture (none → the text
 *  glyph), the per-1M price, its curated note as the line under its name, its facts */
export function llmRowOf(e: LlmEntry, ctx: RowCtx = {}): CatRow {
  const cap = llmCapabilityOf(e);
  const developer = e.vendor || BRAND.name;
  const designed = pictureOf({ id: e.id, shownId: e.modelId, kind: "llm", cap, developer }, ctx.hasPicture);
  return {
    id: e.id,
    shownId: e.modelId,
    href: llmHref(e.modelId),
    name: e.name,
    cap,
    price: llmPriceOf(e),
    used: ctx.used?.get(e.modelId) ?? 0,
    picture: designed,
    designed: !!designed,
    own: false,
    video: false,
    forLine: e.curated?.note ?? null,
    external: false,
    provider: "openrouter",
    kind: "llm",
    developer,
    usedKey: e.modelId,
    llm: { context: e.context, json: e.structuredOutputs, free: e.free, inPerM: e.pricing.prompt, outPerM: e.pricing.completion },
  };
}
/** the GPU workers' one line (what it is for) */
const GPU_FOR: Readonly<Record<string, string>> = { "qwen21-bfs": "puts your character into a photo" };
/** PV1 (was AR4's appRowOf): a GPU worker (RunPod) as a row — its tile opens where it runs (the Studio's Image), PC1 the
 *  face swap's picture (none → the account's newest swap as its still, else a glyph), one picture's estimate, the used
 *  badge by "worker:<id>" */
export function gpuRowOf(e: GpuEntry, ctx: RowCtx = {}): CatRow {
  const still = ctx.stills?.get(e.id) ?? null;
  // "Face swap · Qwen 2.1" → "Qwen" (the model's maker)
  const developer = e.name.split(" · ").pop()?.split(" ")[0] || BRAND.name;
  const designed = pictureOf({ id: e.id, shownId: e.workerId, kind: "gpu", cap: GPU_CAPABILITY, developer }, ctx.hasPicture);
  const own = !designed && !!still;
  return {
    id: e.id,
    shownId: e.workerId,
    href: e.href,
    name: e.name,
    cap: GPU_CAPABILITY,
    price: gpuPriceOf(e),
    used: ctx.used?.get(e.id) ?? 0,
    picture: designed ?? still?.url ?? null,
    designed: !!designed,
    own,
    video: own && !!still?.video,
    forLine: GPU_FOR[e.workerId] ?? null,
    external: true,
    provider: "runpod",
    kind: "gpu",
    developer,
    usedKey: e.id,
  };
}
/** PV1: any entry of the one catalog → its row (by its kind) */
export function rowOf(e: AnyEntry, ctx: RowCtx = {}): CatRow {
  if (e.kind === "llm") return llmRowOf(e, ctx);
  if (e.kind === "gpu") return gpuRowOf(e, ctx);
  return mediaRowOf(e, ctx);
}

/** The catalogue's rows: the used models first (most used first), then the curated set in its order (PV1: the media
 *  curation, then the curated seven chat models — the curated list's ids), then the rest in the list's order. The
 *  picture (PC1): the model's designed file, else its family's (pictureOf over `hasPicture`, the manifest by default);
 *  else the account's newest still made with the model (`stills` — the safety net for a family without a file), else its
 *  cover; an audio model then has none (its tile is a waveform), a chat model neither (its glyph). */
export function catalogRows(
  all: readonly AnyEntry[],
  opts: {
    used?: ReadonlyMap<string, number>;
    stills?: ReadonlyMap<string, { url: string; video: boolean }>;
    curatedOrder?: readonly string[];
    hasPicture?: (slug: string) => boolean;
  } = {},
): CatRow[] {
  const rank = new Map((opts.curatedOrder ?? []).map((id, i) => [id, i]));
  const media = all.filter((e): e is CatalogEntry => e.kind === "video" || e.kind === "image" || e.kind === "audio");
  const groupSize = new Map<string, number>();
  for (const e of media) groupSize.set(groupKeyOf(e.id), (groupSize.get(groupKeyOf(e.id)) ?? 0) + 1);
  const ctx: RowCtx = { used: opts.used, stills: opts.stills, hasPicture: opts.hasPicture, groupSize, twins: twinCountsOf(media) };
  const rows = all.map((e, i) => ({ row: rowOf(e, ctx), i }));
  const curatedRank = (id: string) => rank.get(id) ?? Number.POSITIVE_INFINITY;
  rows.sort((a, b) => b.row.used - a.row.used || curatedRank(a.row.id) - curatedRank(b.row.id) || a.i - b.i);
  return rows.map((r) => r.row);
}

/** the tile's accessible name (CHANGES §5 "Card": "{name} · {capability} · {price} {unit}") */
export const tileLabel = (r: Pick<CatRow, "name" | "cap" | "price">): string => `${r.name} · ${r.cap.cap} · ${priceLine(r.price)}`;

// ── AR4 (2026-10-24): what a twin is for ─────────────────────────────────────────────────────────────────────────────
/** The twins' key: the model with its developer tier folded in — "openai/gpt-image-2-developer/edit" and
 *  "openai/gpt-image-2/text-to-image" share "openai/gpt-image-2"; "google/nano-banana-2/edit-developer" and
 *  "google/nano-banana-2/reference-to-image" share "google/nano-banana-2". */
export const twinKeyOf = (id: string): string => groupKeyOf(id.replace(/-developer(?=\/|$)/g, ""));
/** twin key → how many catalog entries share it (a model with one entry has no twin) */
export function twinCountsOf(all: readonly Pick<CatalogEntry, "id">[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of all) out.set(twinKeyOf(e.id), (out.get(twinKeyOf(e.id)) ?? 0) + 1);
  return out;
}
/** the version's words (the id's last part, its developer tier aside) → what it is for. Daniel's words for the four the
 *  brief names (edit · reference-to-image · text-to-image · developer); the video ones likewise. First match wins. */
const FOR_RULES: readonly [RegExp, string][] = [
  [/^(edit(-plus.*|-ultra)?|image-edit|image-to-image)$/, "change a picture with a prompt"],
  [/^edit-sequential$/, "change a picture into a set"],
  [/^sequential$/, "a set of new pictures from words"],
  [/^reference-to-image$/, "make a new picture from references"],
  [/^text-to-image(-.+)?$/, "a new picture from words"],
  [/^reference-to-video(-.+)?$/, "make a new video from references"],
  [/^(image-to-video(-.+)?|i2v-.+)$/, "animate a picture"],
  [/^(text-to-video(-.+)?|t2v-.+)$/, "a new video from words"],
  [/^(video-edit|edit-video)$/, "change a video with a prompt"],
  [/^(video-extend|extend-video)$/, "make a video longer"],
  [/^motion-control$/, "move a picture like a clip"],
  [/^(start-end.*|first-last-frame-to-video|keyframes-to-video)$/, "a video between pictures"],
  [/upscaler$/, "sharper and bigger"],
  [/^text-to-speech$/, "a voice from words"],
  [/^audio-to-video$/, "a talking video from a sound"],
  [/^avatar$/, "a talking picture from a sound"],
  [/^video-to-video$/, "change a video"],
  [/^image-to-3d$/, "a 3D model from a picture"],
  [/^text-to-3d$/, "a 3D model from words"],
  [/^animate-move$/, "move a picture like a clip"],
  [/^animate-mix$/, "put a picture's person into a clip"],
  [/^remove-background$/, "take the background out"],
  [/^style-transfer$/, "restyle a picture"],
  [/^blend$/, "blend pictures"],
  [/^layer-decomposition$/, "split a picture into layers"],
  [/^reframe$/, "reframe a video"],
  [/^(fast|turbo)$/, "the faster tier"],
  [/^pro$/, "the pro tier"],
  [/^standard$/, "the standard tier"],
];
/** what the version is for, from the catalog's own words (the id's version part) + its developer flag — "change a picture
 *  with a prompt · the cheaper tier, same model"; null when the words say nothing the capability does not */
export function forWordsOf(e: Pick<CatalogEntry, "id" | "developer">): string | null {
  const dev = e.developer === true || /-developer(\/|$)/.test(e.id);
  const version = lastPart(e.id).replace(/-developer$/, "");
  const words = FOR_RULES.find(([re]) => re.test(version))?.[1] ?? null;
  if (!dev) return words;
  return words ? `${words} · ${CAT_COPY.developer}` : CAT_COPY.developer;
}
/** The line under a name (README "Twins" — the brief: "one line under each name saying what it is for"): only for a model
 *  with a twin in the catalog (`twins` = twinCountsOf(the whole catalog)) — a model alone keeps its capability only. */
export function forLineOf(e: Pick<CatalogEntry, "id" | "developer">, twins: ReadonlyMap<string, number>): string | null {
  return (twins.get(twinKeyOf(e.id)) ?? 0) > 1 ? forWordsOf(e) : null;
}

// ── AR4: the sections — Favourites, the important set, Others ───────────────────────────────────────────────────────
/** the important set (src/lib/models/important.json — data; Daniel edits it) */
export const IMPORTANT_IDS: readonly string[] = (importantJson as { ids: string[] }).ids;
export type CatSections = { favourites: CatRow[]; important: CatRow[]; others: CatRow[] };
/** The catalogue in three: the user's favourites (the order starred; any row — a media model, "llm:<id>",
 *  "worker:<id>"), then the important set (its file's order, a favourite not twice), then Others = every other row in
 *  the catalogue's order (the used first, the curated, the rest — PV1: the chat models among them). An id no row holds
 *  (not in the snapshot yet) is skipped. */
export function catalogSections(
  rows: readonly CatRow[],
  opts: { favourites?: readonly string[] | null; important?: readonly string[] } = {},
): CatSections {
  const byId = new Map<string, CatRow>(rows.map((r) => [r.id, r]));
  const taken = new Set<string>();
  const pick = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const r = byId.get(id);
      if (!r || taken.has(id)) return [];
      taken.add(id);
      return [r];
    });
  const favourites = pick(opts.favourites ?? []);
  const important = pick(opts.important ?? IMPORTANT_IDS);
  return { favourites, important, others: rows.filter((r) => !taken.has(r.id)) };
}
/** the important ids the one catalog does not hold (shown once its snapshot does) — `known` over every row key */
export const missingImportant = (known: (id: string) => boolean, important: readonly string[] = IMPORTANT_IDS): string[] =>
  important.filter((id) => !known(id));

// ── AR4: the order every model picker uses ───────────────────────────────────────────────────────────────────────────
/** the favourites first (in the order starred), then the rest in the list's own order (a stable partition) */
export function favouritesFirst<T>(list: readonly T[], favourites: readonly string[] | null | undefined, idOf: (x: T) => string): T[] {
  if (!favourites?.length) return [...list];
  const rank = new Map(favourites.map((id, i) => [id, i]));
  const fav = list.filter((x) => rank.has(idOf(x))).sort((a, b) => rank.get(idOf(a))! - rank.get(idOf(b))!);
  return [...fav, ...list.filter((x) => !rank.has(idOf(x)))];
}
/** The picker's lead list (the Workflows "New from a model" picker — ModelPicker's default set): the favourites (the
 *  order starred), then the important set, then the curated set; each model once, every one a catalog entry (a chat model,
 *  the GPU worker or an id the catalog lacks is skipped). */
export function pickerLead<T extends { id: string }>(curated: readonly T[], all: readonly T[] | null, favourites: readonly string[] | null | undefined, important: readonly string[] = IMPORTANT_IDS): T[] {
  const pool = new Map<string, T>([...(all ?? []), ...curated].map((e) => [e.id, e]));
  const seen = new Set<string>();
  const out: T[] = [];
  for (const id of [...(favourites ?? []), ...important, ...curated.map((e) => e.id)]) {
    const e = pool.get(id);
    if (!e || seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out;
}
export type ModelMenuOption = { value: string; label: string; sub?: string; star?: boolean; group?: string };
/** The Workflows model node's menu: the favourites (★), then the important set, then the rest in the list's order; a
 *  twin carries its "for" line (`twins` over the whole catalog when read). The group words only when more than one group
 *  is there. */
export function modelMenuOptions(
  list: readonly Pick<CatalogEntry, "id" | "name" | "developer">[],
  opts: { favourites?: readonly string[] | null; important?: readonly string[]; twins?: ReadonlyMap<string, number>; label?: (name: string) => string },
): ModelMenuOption[] {
  const fav = new Set(opts.favourites ?? []);
  const imp = opts.important ?? IMPORTANT_IDS;
  const impRank = new Map(imp.map((id, i) => [id, i]));
  const favs = favouritesFirst(list.filter((e) => fav.has(e.id)), opts.favourites, (e) => e.id);
  const important = list.filter((e) => !fav.has(e.id) && impRank.has(e.id)).sort((a, b) => impRank.get(a.id)! - impRank.get(b.id)!);
  const rest = list.filter((e) => !fav.has(e.id) && !impRank.has(e.id));
  const twins = opts.twins ?? twinCountsOf(list);
  const groups = [favs.length, important.length, rest.length].filter((n) => n > 0).length;
  const one = (e: Pick<CatalogEntry, "id" | "name" | "developer">, group: string, star: boolean): ModelMenuOption => {
    const sub = forLineOf(e, twins);
    return { value: e.id, label: opts.label ? opts.label(e.name) : e.name, ...(sub ? { sub } : {}), ...(star ? { star } : {}), ...(groups > 1 ? { group } : {}) };
  };
  return [
    ...favs.map((e) => one(e, CAT_COPY.favourites, true)),
    ...important.map((e) => one(e, CAT_COPY.important, false)),
    ...rest.map((e) => one(e, CAT_COPY.others, false)),
  ];
}

// ── the grid sizes (README §4 "repeat(N,…) with N [9, 7, 6, 5] (default 7)") ─────────────────────────────────────────
export const COLS = [9, 7, 6, 5] as const;
export const DEFAULT_Z = 1;
export const clampZ = (z: number): number => Math.max(0, Math.min(COLS.length - 1, Math.round(Number.isFinite(z) ? z : DEFAULT_Z)));
export type CatLayout = "grid" | "list";

/** the audio tile's waveform (ModelCatalog.dc.html `WAVE`: 22 bars) */
export const WAVE = Array.from({ length: 22 }, (_, i) => `${Math.round(14 + 66 * Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23 + 0.6)))}%`);
