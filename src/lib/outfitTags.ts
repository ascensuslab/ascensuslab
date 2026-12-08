// OT1 (2026-12-08, Bartolic: "whenever there's a new clean outfit, we need to get tag captions … that's how we search
// them … a button to write captions for the missing stuff … use the cheap model, something like DeepSeek"): the outfit
// tagger. One picture-reader call per Clean outfit (MODELS.pictureReader, DeepSeek V4.1 Flash, ≈ $0.0005) writes the
// labels and tags the Library search reads (libraryModel.ts searchTextOf: name, tags, description) in
// the shape the old labelling run used (wardrobeDescribe.ts LABEL_SHAPE_WORDS), and the outfit's one-line description is
// derived from them (descriptionOfLabels — free, no second call).
// Pure: the prompt, the answer's schema, the answer → the row's columns, which items need tags. The calls and the writes
// are src/lib/outfitTagsServer.ts.

import { descriptionOfLabels } from "@/lib/wardrobeDescribe";

/** an outfit with no tags is untagged (labels alone do not count: the agent's labels came without tags) */
export const needsTags = (item: { kind?: string | null; tags?: readonly string[] | null }): boolean =>
  (item.kind ?? "outfit") === "outfit" && !(item.tags ?? []).some((t) => typeof t === "string" && t.trim());

/** the most outfits one tagging request takes (the browser sends the missing ones in parts of this many) */
export const TAG_BATCH_MAX = 24;
/** how many reader calls run at once */
export const TAG_PARALLEL = 12;
/** ≈ one outfit's call: one picture + ≈ 700 words of instructions in, ≈ 300 tokens out at DeepSeek V4.1 Flash's prices */
export const TAG_USD = 0.0005;
/** the description_model written beside derived tags' line ("labels" = derived from labels, no extra call) */
export const TAG_MODEL_NOTE = "labels";

export const FOLDERS = ["casual", "streetwear", "lounge", "going-out", "gym", "swim", "fall-winter", "dress", "lingerie"] as const;
export const CATEGORIES = ["full outfit", "top", "bottom", "swimwear", "dress", "accessory"] as const;
export const SEASONS = ["spring", "summer", "fall", "winter"] as const;

export const TAG_SYSTEM = `You label clothing pictures for a fashion library's search box. The picture shows one outfit (worn on a grey mannequin-like body, laid flat, or as a product shot). Describe ONLY the clothes and accessories, never the person, the body, the pose or the background.

Answer with JSON only, exactly these keys:
- name: a short kebab-case name, colour first, 3-7 words (e.g. "white-ribbed-tank-black-biker-shorts")
- category: one of "full outfit" | "top" | "bottom" | "swimwear" | "dress" | "accessory"
- folder: one of casual | streetwear | lounge | going-out | gym | swim | fall-winter | dress | lingerie
- set: "full set" | "single piece" | "one-piece"
- garments: each garment as a short phrase, colour + fit + fabric/detail + type (e.g. "white ribbed cropped tank top", "light-wash baggy straight jeans")
- footwear: the shoes as one phrase, or "" when none are shown
- accessories: bags, jewellery, belts, hats, sunglasses… as short phrases ([] when none)
- colors: the main colours, plain words (white, black, grey, beige, cream, brown, navy, blue, light blue, red, pink, green, olive, yellow, orange, purple, silver, gold…), most visible first
- vibe: 2-3 words for the style (e.g. "cozy loungewear", "clean girl casual", "edgy going-out", "sporty gym")
- settings: where she would wear it, 2-4 of: home, bed, street day, street night, city, cafe, school, office, gym, beach, pool, party, club, date, restaurant, travel, nature
- season: the seasons it suits, from spring | summer | fall | winter
- coverage: a few words on how revealing / fitted it is (e.g. "cropped top, short shorts", "fully covered, oversized")
- tags: 10-16 lowercase search words a person would type to find it: each garment type (and common synonyms: "tee" and "t-shirt", "pants" and "trousers", "sweatpants" and "joggers"), the cut/length (cropped, oversized, fitted, baggy, mini, midi, maxi, low-rise, high-waisted, wide-leg…), the fabric or pattern (denim, leather, knit, ribbed, satin, lace, mesh, cotton, striped, plaid, floral, graphic…), notable details (logo brand names when readable, zip, buttons, cut-out, halter, strapless, off-shoulder…), footwear type, and the style words (y2k, sporty, preppy, minimal, streetwear, cozy, sexy…). One or two words each, no colours alone (colours have their own key), no duplicates.

Be concrete and plain. Name only what you can see.`;

export const TAG_ASK = "Label this outfit.";

type Obj = Record<string, unknown>;

/** The reader's text → its JSON object (a ```json fence or words around it allowed); null = none. Plain text, not
 *  json_schema: not every picture reader on OpenRouter takes structured output. */
export function parseAnswer(text: string): unknown {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(text.slice(a, b + 1));
  } catch {
    return null;
  }
}
const one = (v: unknown, max = 120): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const many = (v: unknown, max = 24): string[] => (Array.isArray(v) ? v.map((x) => one(x)).filter(Boolean).slice(0, max) : []);
const low = (s: string) => s.toLowerCase();
const uniq = (xs: readonly string[]) => [...new Set(xs)];

/** The search tags of an answer: its own tags, then the colours, the category, the folder, the seasons and the footwear's
 *  last word ("black chunky sneakers" → "sneakers"), lowercased, de-duplicated, ≤ 30. */
export function tagsOfLabels(l: Obj): string[] {
  const footwear = one(l.footwear);
  const shoe = footwear ? low(footwear).split(/\s+/).pop() ?? "" : "";
  const all = [
    ...many(l.tags, 30),
    ...many(l.colors),
    one(l.category),
    one(l.folder),
    ...many(l.season),
    shoe,
  ].map((t) => low(t).replace(/[^\p{L}\p{N}\s&'+-]/gu, "").replace(/\s+/g, " ").trim());
  return uniq(all.filter((t) => t && t.length <= 40)).slice(0, 30);
}

/** The model's answer → clean labels (only the known keys, trimmed). null = no garments and no tags (nothing usable). */
export function labelsOfAnswer(a: unknown): Obj | null {
  if (!a || typeof a !== "object" || Array.isArray(a)) return null;
  const x = a as Obj;
  const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | "" => (allowed.includes(low(one(v)) as T) ? (low(one(v)) as T) : "");
  const labels: Obj = {
    name: low(one(x.name, 80)).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
    category: pick(x.category, CATEGORIES),
    folder: pick(x.folder, FOLDERS),
    set: one(x.set),
    garments: many(x.garments, 8),
    footwear: one(x.footwear),
    accessories: many(x.accessories, 8),
    colors: many(x.colors, 8).map(low),
    vibe: low(one(x.vibe, 40)),
    settings: many(x.settings, 6).map(low),
    season: many(x.season, 4).map(low).filter((s) => (SEASONS as readonly string[]).includes(s)),
    coverage: one(x.coverage),
    quality: "good",
  };
  const tags = tagsOfLabels({ ...labels, tags: x.tags });
  if (!(labels.garments as string[]).length && !tags.length) return null;
  return { ...labels, tags };
}

/** The columns one outfit's tagging writes: tags always; labels only where it has none (the agent's labels stay); the
 *  description only where it has none (derived from the labels: free). */
export function tagColumnsOf(
  item: { labels?: Obj | null; description?: string | null },
  answer: Obj,
  now: string,
  model: string,
  usd: number,
): Obj {
  const { tags, ...labels } = answer;
  const hadLabels = !!item.labels && Object.keys(item.labels).length > 0;
  const line = item.description?.trim() ? null : descriptionOfLabels(hadLabels ? item.labels : labels) ?? descriptionOfLabels(labels);
  return {
    tags,
    ...(hadLabels ? {} : { labels: { ...labels, notes: `tagged by ${model}` }, labelled_at: now }),
    ...(line ? { description: line, description_model: TAG_MODEL_NOTE, described_at: now, description_cost_usd: usd } : {}),
  };
}
