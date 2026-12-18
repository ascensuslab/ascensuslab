// LY1 (2026-12-18, Bartolic: "we need to have, like, a uniform way to display all these settings. So it's not confusing.
// Each time you click a new model, there's a new UI of the settings"; the design he approved — "yeah i love it", "go
// ship this" — docs/changes/2026-12-18-settings-layout-ly1.md): the Studio's open Settings in ONE layout for every model.
// Atlas names the same setting differently per model (GPT Image's n, Grok's num_images; size / aspect_ratio / ratio;
// audio / generate_audio …); here each one gets one name, one place and one way of writing its options:
//   the main rows, always in this order — Quality · Shape · Resolution · Pictures · Duration · Sound — then a model's
//   other everyday rows as its schema gives them;
//   the rare rows under "More settings" (closed by default), in one fixed order — Format · Background · Thinking · …;
//   the option words written alike (auto → Auto, png → PNG, xhigh → XHigh); a resolution's options low to high.
// Only how the rows are SHOWN changes: the values, and what Generate sends, are the schema's own (the 12-04 rule).
// The Shape picker's fixed places are STUDIO_SHAPES. Pure.

import { LIKE_VIDEO, SMART_DURATION, isCountSetting, isShapeField } from "./play";

/** where a row goes: one of the main places, "other" (a model's own everyday row), or "more" (under More settings) */
export type LayoutPlace = "quality" | "shape" | "resolution" | "pictures" | "duration" | "sound" | "other" | "more";

/** the main rows' order (the fixed places; "other" after them) */
export const MAIN_ORDER: readonly LayoutPlace[] = ["quality", "shape", "resolution", "pictures", "duration", "sound", "other"];

/** the main rows' one name each */
export const MAIN_LABELS: Readonly<Partial<Record<LayoutPlace, string>>> = {
  quality: "Quality",
  shape: "Shape",
  resolution: "Resolution",
  pictures: "Pictures",
  duration: "Duration",
  sound: "Sound",
};

/** the rare rows: their one name and the schema names that mean it, in the order they are shown under More settings */
export const MORE_ROWS: readonly { label: string; names: RegExp }[] = [
  { label: "Format", names: /^output_format$/ },
  { label: "Frame count", names: /^frame_count$/ },
  { label: "Frame time", names: /^frame_duration_ms$/ },
  { label: "Background", names: /^background$/ },
  { label: "Thinking", names: /^(thinking|thinking_level|thinking_mode|enable_thinking)$/ },
  { label: "Web search", names: /^enable_web_search$/ },
  { label: "Image search", names: /^enable_image_search$/ },
  { label: "Input detail", names: /^media_resolution$/ },
  { label: "Complexity", names: /^complexity$/ },
  { label: "Moderation", names: /^moderation$/ },
  { label: "Watermark", names: /^(watermark|add_watermark|enable_watermark)$/ },
  { label: "Return last frame", names: /^return_last_frame$/ },
  { label: "Draft", names: /^draft$/ },
  { label: "Prompt rewrite", names: /^(prompt_extend|prompt_expansion|enable_prompt_expansion|prompt_optimizer|enhance_prompt)$/ },
  { label: "Negative prompt", names: /^negative_prompt$/ },
  { label: "Link", names: /^link$/ },
  { label: "Top p", names: /^top_p$/ },
  { label: "Temperature", names: /^temperature$/ },
  { label: "Safety checker", names: /^enable_safety_checker$/ },
];

/** the Shape picker's fixed places, by Studio: "auto" = the model picks (or, on a model without its own, like picture
 *  1). The everyday shapes of the last two weeks' tries (3:4 by far, then 9:16, GPT's 2:3, 1:1, auto); a shape a model
 *  does not offer keeps its place, greyed; the others are behind +N. */
export const STUDIO_SHAPES: Readonly<Record<"image" | "video", readonly string[]>> = {
  image: ["auto", "3:4", "9:16", "2:3", "1:1", "4:5", "16:9"],
  video: ["auto", "9:16", "3:4", "1:1", "4:3", "16:9", "21:9"],
};

type Opt = { value: string | number | boolean; label: string };
type RowField = { name: string; kind?: string; advanced?: boolean; options?: { value: string | number; label: string }[]; default?: unknown };
type Row = { field: RowField; label: string; control?: string; options: Opt[] };

const SOUND_RE = /^(audio|sound|generate_audio|enable_audio)$/;
const RESOLUTION_RE = /^(resolution|output_resolution|video_resolution)$/;
/** a resolution's word: "480p", "1080P", "1K", "1.5K", "4k" */
const TIER_RE = /^(\d+(?:\.\d+)?)\s*([kKpP])$/;

/** a row's place in the layout, by its schema name (and its shape options) */
export function placeOf(f: RowField): LayoutPlace {
  const n = f.name;
  if (isShapeField({ name: n, options: f.options, default: f.default })) return "shape";
  if (n === "quality") return "quality";
  if (RESOLUTION_RE.test(n)) return "resolution";
  // a size that is only a resolution (Wan 2.7 Pro's 1K · 2K): no shape among its options
  if (n === "size" && (f.options ?? []).length > 0 && (f.options ?? []).every((o) => TIER_RE.test(String(o.label).trim()) || TIER_RE.test(String(o.value).trim()))) return "resolution";
  if (isCountSetting(n)) return "pictures";
  if (n === "duration") return "duration";
  if (f.kind === "boolean" && SOUND_RE.test(n)) return "sound";
  if (MORE_ROWS.some((m) => m.names.test(n))) return "more";
  return f.advanced ? "more" : "other";
}

/** a resolution word's rank, low to high ("480p" 480, "1080p" 1080, "1K" 1000, "1.5K" 1500, "4K" 4000); null = not one */
export function tierRank(word: string): number | null {
  const m = TIER_RE.exec(word.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return /k/i.test(m[2]) ? n * 1000 : n;
}

/** words written one way in every model: the formats in capitals, a lone lower-case word with its first letter up */
const WORDS: Readonly<Record<string, string>> = {
  png: "PNG", jpeg: "JPEG", jpg: "JPEG", webp: "WebP", gif: "GIF", mp4: "MP4", mov: "MOV", webm: "WebM", mp3: "MP3", wav: "WAV",
  xhigh: "XHigh", xlow: "XLow", hd: "HD", sd: "SD",
};
/** an option's word as the Studio writes it: "auto" → "Auto", "png" → "PNG", "1k" → "1K", "768P" → "768p"; a label with
 *  capitals, spaces or numbers of its own stays as it is. Pure. */
export function optionWord(label: string): string {
  const t = label.trim();
  const w = WORDS[t.toLowerCase()];
  if (w) return w;
  const tier = TIER_RE.exec(t);
  if (tier) return /k/i.test(tier[2]) ? `${tier[1]}K` : `${tier[1]}p`;
  if (/^[a-z][a-z_-]*$/.test(t)) return t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, " ");
  return label;
}

/** a menu of a few short options reads as buttons (GPT Image's Quality: Auto · Low · Medium · High · XHigh · Max) */
const SEG_MAX_OPTIONS = 6;
const SEG_MAX_CHARS = 36;

/** one row as the Studio shows it: its one name, its options' words, a resolution low to high, a short menu as buttons */
export function shownRow<R extends Row>(row: R, place: LayoutPlace = placeOf(row.field)): R {
  const more = place === "more" ? MORE_ROWS.find((m) => m.names.test(row.field.name)) : undefined;
  const label = MAIN_LABELS[place] ?? more?.label ?? row.label;
  // Duration's own words ("5 s", "Smart", "Auto · 8 s") and a typed row's stay; a switch's On / Off are already alike
  const words = place !== "duration" && row.field.kind !== "boolean";
  let options = words ? row.options.map((o) => ({ ...o, label: optionWord(o.label) })) : row.options;
  if (place === "resolution") {
    const ranked = options.map((o, i) => ({ o, i, r: tierRank(o.label) }));
    if (ranked.every((x) => x.r !== null)) options = ranked.sort((a, b) => a.r! - b.r! || a.i - b.i).map((x) => x.o);
  }
  const chars = options.reduce((a, o) => a + o.label.length, 0);
  const control = row.control === "menu" && place !== "duration" && options.length <= SEG_MAX_OPTIONS && chars <= SEG_MAX_CHARS ? "seg" : row.control;
  return { ...row, label, options, control };
}

/** The open Settings in the layout: the main rows in their fixed order (a model's other everyday rows after them, in the
 *  schema's order) and the rare ones for More settings in theirs — every row with its one name and its words. Pure. */
export function settingsLayout<R extends Row>(rows: readonly R[]): { main: R[]; more: R[] } {
  const placed = rows.map((row, i) => ({ row, i, place: placeOf(row.field) }));
  const mainAt = (p: LayoutPlace) => MAIN_ORDER.indexOf(p);
  const moreAt = (name: string) => {
    const k = MORE_ROWS.findIndex((m) => m.names.test(name));
    return k < 0 ? MORE_ROWS.length : k;
  };
  const main = placed
    .filter((x) => x.place !== "more")
    .sort((a, b) => mainAt(a.place) - mainAt(b.place) || a.i - b.i)
    .map((x) => shownRow(x.row, x.place));
  const more = placed
    .filter((x) => x.place === "more")
    .sort((a, b) => moreAt(a.row.field.name) - moreAt(b.row.field.name) || a.i - b.i)
    .map((x) => shownRow(x.row, x.place));
  return { main, more };
}

/** the rows the folded Settings line reads: the main ones in the layout's order (the rare ones have their own line under
 *  More settings; a model with no main row reads those) */
export function lineRowsOf<R extends Row>(rows: readonly R[]): R[] {
  const { main, more } = settingsLayout(rows);
  return main.length ? main : more;
}

/** More settings' folded words: the first few rows that are a choice, "Format PNG · Background Auto" */
export function moreLineOf(rows: readonly Row[], max = 3): string {
  return rows
    .filter((r) => r.control === "seg" || r.control === "menu")
    .map((r) => {
      const on = r.options.find((o) => (o as Opt & { on?: boolean }).on);
      return on ? `${r.label} ${on.label}` : null;
    })
    .filter((w): w is string => !!w)
    .slice(0, max)
    .join(" · ");
}

/** the pictures one press makes (GPT Image's n, Grok's num_images …), as sent; 1 when the model has none */
export function picturesOf(sent: Readonly<Record<string, unknown>>): number {
  for (const [k, v] of Object.entries(sent)) {
    if (!isCountSetting(k)) continue;
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isInteger(n) && n > 1) return n;
  }
  return 1;
}

/** the whole numbers a Pictures row steps through, low to high (its options, else its range); [] = none (it stays the
 *  schema's own row) */
export function pictureSteps(row: { field: { min?: number; max?: number }; options: readonly { value: unknown }[] }): number[] {
  const own = row.options.map((o) => Number(o.value)).filter((n) => Number.isInteger(n) && n >= 1);
  if (own.length) return [...new Set(own)].sort((a, b) => a - b);
  const { min, max } = row.field;
  if (typeof min === "number" && typeof max === "number" && Number.isInteger(min) && Number.isInteger(max) && min >= 1 && max >= min && max - min <= 50) {
    return Array.from({ length: max - min + 1 }, (_, i) => min + i);
  }
  return [];
}

/** the seconds a label names ("Auto · 8 s" → 8); null = none */
export const secondsIn = (label: string): number | null => {
  const m = /(\d+(?:\.\d+)?)\s*s\b/.exec(label);
  return m ? Number(m[1]) : null;
};
export type DurationParts<O> = { lengths: O[]; modes: O[] };
/** a Duration row that is a list of lengths, as the Studio draws it: its lengths low to high (one slider) and its modes
 *  (Auto = the reference video's length, Smart = the model picks: SMART_DURATION); null = not one (a range Duration keeps its own
 *  slider; fewer than two lengths stay the row as it is) */
export function durationParts<O extends { value: string | number | boolean; label: string }>(row: { field: { name: string }; control?: string; options: readonly O[] }): DurationParts<O> | null {
  if (row.field.name !== "duration" || (row.control !== "seg" && row.control !== "menu")) return null;
  const lengths = row.options.filter((o) => typeof o.value === "number" && o.value > 0).sort((a, b) => Number(a.value) - Number(b.value));
  if (lengths.length < 2) return null;
  const modes = row.options.filter((o) => o.value === LIKE_VIDEO || o.value === SMART_DURATION);
  return { lengths, modes };
}
