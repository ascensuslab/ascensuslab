// The wardrobe's one-line descriptions — PURE (slice H4 addendum, 2026-10-14; migration
// supabase/phase-bb-wardrobe-descriptions.sql). Since AN1 (2026-10-29 — Daniel: "We don't need the guessing of the
// outfits": the outfit pick and the model-written describe are gone, no model is called for the wardrobe) the line is
// only ever DERIVED from an outfit's phase-al `labels`, free (descriptionOfLabels: the garments, then the vibe, then the
// settings, trimmed to 120 at a separator; description_model "labels", cost 0): written when an outfit is saved with
// labels (save_to_wardrobe — derivedColumnsOf) and re-derived on every labels write (wardrobeServer.writeWardrobeLabels).
// An upload without labels has no line; a line written from the picture before AN1 is kept.
// The sheets and the Studio name an outfit by displayNameOf (the description, else labels.name humanized, else the file
// name). LABEL_SHAPE_WORDS is the wardrobe_label tool's shape (re-exported by mcp/tools/manage.ts). No server import:
// the client reads displayNameOf; the golden (npm run wardrobe:labels-golden) reads all of it.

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

/** The four description columns an outfit saved WITH labels gets in its insert (free — the derived line, "labels", now,
 *  $0); {} when it is not an outfit or its labels give no line (an outfit without labels has no description). */
export function derivedColumnsOf(
  kind: string,
  labels: unknown,
  now: string,
): { description: string; description_model: string; described_at: string; description_cost_usd: number } | Record<string, never> {
  const line = kind === "outfit" ? descriptionOfLabels(labels) : null;
  return line ? { description: line, description_model: DERIVED_MODEL, described_at: now, description_cost_usd: 0 } : {};
}

/** An item as an answer gives it (save_to_wardrobe): `description` / `description_model` only when it has a line. */
export function withLineOnly<T extends { description?: string | null; description_model?: string | null }>(item: T): T {
  if (str(item.description)) return item;
  return Object.fromEntries(Object.entries(item).filter(([k]) => k !== "description" && k !== "description_model")) as T;
}
