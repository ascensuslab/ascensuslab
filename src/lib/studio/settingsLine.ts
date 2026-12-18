// SF1b (2026-12-07): the folded Settings row's one line — what Generate sends, in the words the open rows use.
// Shape = the sent shape as its option reads ("2K · 3:4"), else its ratio, "Picture 1" while it follows the first picture; a range Duration on Auto
// = "Auto · 9 s"; a switch = its name when on, left out when off;
// typed rows (text, json, a line) are left out; LY1: a count (n, num_images) = "4 pictures", left out at one; a range Duration set by hand = "7 s"; any other row = its chosen option's label. Pure.

import { autoDurationLabel, followsPicture, isCountSetting, isLikePicture, isShapeField, likeTierOf, ratioOf, shapeOf } from "./play";

type LineOpt = { value: string | number | boolean; label: string; on: boolean };
type LineRow = {
  field: { name: string; kind?: string; default?: unknown; options?: { value: string | number; label: string }[] };
  label: string;
  control?: string;
  options: readonly LineOpt[];
  auto?: { on: boolean; seconds: number | null };
};

/** at most this many values on the line */
export const LINE_MAX = 5;

const blank = (v: unknown) => v === undefined || v === null || v === "";

function shapeWord(row: LineRow, shown: unknown, sent: unknown): string | null {
  // PL3: kept to a tier, "Picture 1 · 1.5K"
  if (isLikePicture(shown) || (blank(sent) && followsPicture(row.field))) return likeTierOf(shown) ? `Picture 1 · ${likeTierOf(shown)}` : "Picture 1";
  const v = blank(sent) ? shown : sent;
  if (blank(v)) return null;
  const own = row.options.find((o) => String(o.value) === String(v))?.label;
  if (own) return own;
  const s = shapeOf(v);
  return s ? ratioOf(s.w, s.h) : String(v);
}

/** the line: values as shown (`shown`, the form's) and as sent (`sent`, Generate's) */
export function settingsLineOf(rows: readonly LineRow[], shown: Readonly<Record<string, unknown>>, sent: Readonly<Record<string, unknown>>): string {
  const words = rows.map((row): string | null => {
    const name = row.field.name;
    if (isShapeField(row.field)) return shapeWord(row, shown[name], sent[name]);
    if (row.control === "text" || row.control === "json" || row.control === "line") return null; // typed words, not a setting's value
    if (row.auto?.on) return autoDurationLabel({ seconds: row.auto.seconds });
    // LY1: the pictures one press makes (GPT Image's n, Grok's num_images …) — "4 pictures", nothing for one
    if (isCountSetting(name)) {
      const on = row.options.find((o) => o.on);
      const n = Number(on ? on.value : blank(sent[name]) ? shown[name] : sent[name]);
      return Number.isInteger(n) && n > 1 ? `${n} pictures` : null;
    }
    if (row.field.kind === "boolean") return shown[name] === true || shown[name] === "true" ? row.label : null;
    const on = row.options.find((o) => o.on);
    if (on) return on.label;
    const v = blank(sent[name]) ? shown[name] : sent[name];
    if (blank(v)) return null;
    return name === "duration" && row.control === "range" ? `${v} s` : String(v);
  });
  return words.filter((w): w is string => !!w).slice(0, LINE_MAX).join(" · ");
}
