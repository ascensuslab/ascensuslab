// The wardrobe's one-line descriptions — the PURE part (slice H4 addendum, 2026-10-14; migration
// supabase/phase-bb-wardrobe-descriptions.sql). Daniel: "we obviously can't feed the images, so maybe we can just work with
// descriptions of images" and "we have the tags though … but sure do descriptions too" → LABELS FIRST:
//   - an outfit with phase-al `labels` gets its line DERIVED, free (descriptionOfLabels: the garments, then the vibe, then
//     the settings, trimmed to 120 at a separator; description_model "labels", cost 0);
//   - only an outfit with no labels gets a Claude Haiku 5.5 call (wardrobeDescribeServer.ts), which answers the labels
//     in the MCP's shape (LABEL_SHAPE_WORDS — the wardrobe_label tool's words) AND the line, in one call.
// The outfit pick sends its candidates as `id · description` (no wardrobe pictures). The Copy sheet names an outfit by
// displayNameOf (the description, else labels.name humanized, else the file name). No server import: the client reads
// displayNameOf; the goldens read all of it.

/** The label shape, verbatim from Daniel's labelling run (moved here from mcp/tools/manage.ts, which re-exports it). */
export const LABEL_SHAPE_WORDS =
  '{name, category: "full outfit"|"top"|"bottom"|"swimwear"|"dress"|"accessory", folder (casual|streetwear|lounge|going-out|gym|swim|fall-winter|dress|lingerie), ' +
  'garments[], footwear, accessories[], colors[], vibe, settings[], season[], coverage, tags[] (lowercase, ≈8 per item), quality: "good"|"ok", notes, ' +
  'set: "full set"|"single piece"|"one-piece"}';

/** a description's length at most */
export const DESCRIPTION_MAX = 120;
/** the sheet's outfit name at most (then …) */
export const DISPLAY_MAX = 60;
/** description_model for a derived line */
export const DERIVED_MODEL = "labels";

type Obj = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : str(v) ? [str(v)] : []);
/** "white-ribbed-tee" → "white ribbed tee" */
export const humanize = (s: string): string => s.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();

/** Cut a line to `max` at the last separator that fits (" · ", then ", ", then a space); a line that fits is kept. */
export function cutAt(line: string, max = DESCRIPTION_MAX): string {
  const s = line.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  for (const sep of [" · ", ", ", " "]) {
    const i = s.lastIndexOf(sep, max);
    const head = i > 0 ? s.slice(0, i) : "";
    if (head && head.length <= max && head.length >= Math.min(24, max / 3)) return head.replace(/[\s,·]+$/, "");
  }
  return s.slice(0, max).trim();
}

/** The model's line as stored: one line, no trailing full stop, ≤ 120 (cut at a separator); "" = none. */
export function oneLine(s: unknown): string {
  return cutAt(str(s).replace(/[.!]+$/, "").trim());
}

/** The line derived from phase-al labels — "white cropped crewneck sweatshirt, black biker shorts · cozy loungewear ·
 *  home, street day, gym": the garments, then the vibe, then the settings, trimmed to 120 at a separator (the settings go
 *  first, then the vibe, then garments from the end). No garments → labels.name humanized stands in. null = nothing to
 *  derive (no labels, or none of those fields). */
export function descriptionOfLabels(labels: unknown): string | null {
  if (!labels || typeof labels !== "object" || Array.isArray(labels)) return null;
  const l = labels as Obj;
  const garments = list(l.garments);
  const head = garments.length ? garments : str(l.name) ? [humanize(str(l.name))] : [];
  if (!head.length) return null;
  const vibe = str(l.vibe);
  const settings = list(l.settings);
  const parts = [head.join(", "), vibe, settings.join(", ")].filter(Boolean);
  // drop whole parts from the end while it is too long, then cut the garments at a comma
  while (parts.length > 1 && parts.join(" · ").length > DESCRIPTION_MAX) parts.pop();
  return cutAt(parts.join(" · ")) || null;
}

/** What an outfit is called in the sheet: its description (≤ 60, then …), else labels.name humanized, else the file name. */
export function displayNameOf(w: { name?: string | null; description?: string | null; labels?: Obj | null }): string {
  const d = str(w.description) || str(w.labels?.name ? humanize(str(w.labels.name)) : "") || str(w.name) || "Outfit";
  return d.length > DISPLAY_MAX ? `${d.slice(0, DISPLAY_MAX - 1).trimEnd()}…` : d;
}

/** The line a candidate is offered by in the pick: the stored description, else the one its labels give, else its name. */
export function pickLineOf(w: { name?: string | null; description?: string | null; labels?: Obj | null }): string {
  return str(w.description) || descriptionOfLabels(w.labels) || (str(w.labels?.name) ? humanize(str(w.labels!.name)) : "") || str(w.name) || "Outfit";
}

// ── the describe call's words + shape (wardrobeDescribeServer.ts sends them; the golden pins them) ──
export const DESCRIBE_INSTRUCTION =
  "Describe this outfit picture for a wardrobe. " +
  `labels: its structured description in this shape: ${LABEL_SHAPE_WORDS}; every value lowercase; garments name each piece with its colour and material. ` +
  `description: ONE line of at most ${DESCRIPTION_MAX} characters, garment-first — the pieces with their colours and materials, then the footwear when it shows — ` +
  'no brand names, no person, no full stop. Example: "white ribbed tee, light denim shorts, white sneakers".';
export const DESCRIBE_MAX_TOKENS = 700;
const S = { type: "string" } as const;
const A = { type: "array", items: { type: "string" } } as const;
export const LABEL_KEYS = ["name", "category", "folder", "garments", "footwear", "accessories", "colors", "vibe", "settings", "season", "coverage", "tags", "quality", "notes", "set"] as const;
const ARRAY_KEYS = new Set(["garments", "accessories", "colors", "settings", "season", "tags"]);
export const DESCRIBE_SCHEMA = {
  type: "object",
  properties: {
    labels: {
      type: "object",
      properties: Object.fromEntries(LABEL_KEYS.map((k) => [k, ARRAY_KEYS.has(k) ? A : S])),
      required: [...LABEL_KEYS],
      additionalProperties: false,
    },
    description: S,
  },
  required: ["labels", "description"],
  additionalProperties: false,
} as const;

/** The model's answer → { labels (lowercased, empty values left out), description } — the line falls back to the one
 *  the labels give; null = nothing usable. */
export function readDescribeAnswer(text: string): { labels: Obj; description: string } | null {
  let a: unknown;
  try {
    a = JSON.parse(text);
  } catch {
    return null;
  }
  if (!a || typeof a !== "object") return null;
  const raw = (a as Obj).labels;
  const labels: Obj = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const k of LABEL_KEYS) {
      const v = (raw as Obj)[k];
      if (ARRAY_KEYS.has(k)) {
        const xs = list(v).map((x) => x.toLowerCase());
        if (xs.length) labels[k] = xs;
      } else if (str(v)) labels[k] = str(v).toLowerCase();
    }
  }
  const description = oneLine((a as Obj).description) || descriptionOfLabels(labels) || "";
  return description ? { labels, description } : null;
}

/** an item to describe: no description yet (or `force`) */
export const needsDescription = (w: { description?: string | null }, force = false): boolean => force || !str(w.description);
/** labels worth deriving from */
export const hasLabels = (w: { labels?: Obj | null }): boolean => !!w.labels && Object.keys(w.labels).length > 0 && descriptionOfLabels(w.labels) !== null;
