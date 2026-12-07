// RD4 (2026-12-07, Adam: « an outfit can belong to several models … once there are many models it is unreadable ») — the
// PURE part of every list of models in the Library and the Studio's Library dialogs (no React, no DOM): the names that fit
// beside a stack of photos then « +N » (never an ellipsis cut mid-list), the order (by name; the selected ones first), the
// « Search models » filter, the short names of a toast (« Katzu, Valentine +3 models »), and the filter chips' overflow
// (one line; what does not fit goes into a « +N ▾ » menu; the selected chips always visible).
// UI: ModelList.tsx (ModelStack, ModelSearchField). Checked by scripts/model-list-golden.mts.

export type NamedModel = { id: string; name: string };

/** a menu of models shows « Search models » past this many (Adam: today 6, tomorrow 30+) */
export const MODEL_SEARCH_AT = 8;
/** the stack of photos: at most this many, then the « +N » bubble */
export const STACK_PHOTOS = 3;
/** the Location block (the detail): this many paths, then « Show all N » */
export const LOCATION_ROWS = 4;
/** a toast names at most this many models, then « +N models » */
export const TOAST_NAMES = 2;

export const MODEL_LIST_WORDS = {
  search: "Search models",
  searchTip: "Type part of a name to narrow the list; Esc clears it",
  noMatch: "No model matches",
  more: (n: number) => `+${n}`,
  models: (n: number) => `${n} ${n === 1 ? "model" : "models"}`,
  moreTip: (n: number) => `${n} more ${n === 1 ? "model" : "models"} — pick the ones to filter by`,
  showAll: (n: number) => `Show all ${n}`,
  showAllTip: (n: number) => `List every one of the ${n} models that hold this picture`,
  showFewer: "Show fewer",
  showFewerTip: "Back to the first four",
  stackLabel: (names: readonly string[]) => `Models: ${names.join(", ")}`,
};

/** a name compare that reads like a person would (case and accents aside, « Isa 2 » before « Isa 10 ») */
const collator = typeof Intl !== "undefined" ? new Intl.Collator(undefined, { sensitivity: "base", numeric: true }) : null;
export const byName = (a: { name: string }, b: { name: string }): number => (collator ? collator.compare(a.name, b.name) : a.name.localeCompare(b.name));

/** the models by name (a copy; the input kept) */
export function sortModels<T extends { name: string }>(models: readonly T[]): T[] {
  return [...models].sort(byName);
}

/** a menu's order: the selected ones first, then the others — each part by name. Taken once when the menu opens (a click
 *  never makes the rows jump). */
export function selectedFirst<T extends NamedModel>(models: readonly T[], selected: ReadonlySet<string> | readonly string[]): T[] {
  const on = new Set([...selected].map((s) => s.toLowerCase()));
  const sorted = sortModels(models);
  return [...sorted.filter((m) => on.has(m.id.toLowerCase())), ...sorted.filter((m) => !on.has(m.id.toLowerCase()))];
}

/** lower case, accents off (« Éva » ↔ « eva ») */
const fold = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** the « Search models » filter: every word of the query at the start of a word of her name or inside it, case and accents
 *  aside; "" (or spaces) → every model; the order kept */
export function filterModels<T extends { name: string }>(models: readonly T[], q: string): T[] {
  const words = fold(q).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [...models];
  return models.filter((m) => {
    const n = fold(m.name);
    return words.every((w) => n.includes(w));
  });
}

/** the search field shows past MODEL_SEARCH_AT models */
export const showModelSearch = (n: number): boolean => n > MODEL_SEARCH_AT;

/** The names beside a stack: the first names that fit `budget` (px), then « +N » — never an ellipsis cut mid-list.
 *  `width(s)` measures a text. One model → her full name (the CSS may still end it with an ellipsis if it is longer than
 *  the whole card). At least one name is always shown. `sep` between names, `gap` before the « +N ». */
export function namesThatFit(names: readonly string[], budget: number, width: (s: string) => number, sep = ", ", gap = " "): { shown: string[]; more: number } {
  if (names.length <= 1) return { shown: [...names], more: 0 };
  const all = names.join(sep);
  if (width(all) <= budget) return { shown: [...names], more: 0 };
  for (let k = names.length - 1; k >= 1; k--) {
    const text = names.slice(0, k).join(sep) + gap + MODEL_LIST_WORDS.more(names.length - k);
    if (width(text) <= budget) return { shown: names.slice(0, k), more: names.length - k };
  }
  return { shown: [names[0]], more: names.length - 1 };
}

/** a text width guess for when nothing can be measured (a server render, a test): ≈ 0.56 em a letter */
export const roughWidth = (fontPx: number) => (s: string) => s.length * fontPx * 0.56;

/** A toast's models: one → « Anna », two → « Isa and Elena », more → « Katzu, Valentine +3 models » (at most TOAST_NAMES
 *  names). */
export function namesShort(names: readonly string[], max = TOAST_NAMES): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= max) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const rest = names.length - max;
  return `${names.slice(0, max).join(", ")} +${rest} ${rest === 1 ? "model" : "models"}`;
}

/** The stack's photos: the first STACK_PHOTOS, then how many more (the « +N » bubble). */
export function stackOf<T>(models: readonly T[], max = STACK_PHOTOS): { photos: T[]; more: number } {
  return models.length <= max ? { photos: [...models], more: 0 } : { photos: models.slice(0, max), more: models.length - max };
}

/** The Location block: every path when ≤ LOCATION_ROWS (or `all`), else the first LOCATION_ROWS and how many are hidden. */
export function locationRows<T>(rows: readonly T[], all: boolean, max = LOCATION_ROWS): { rows: T[]; hidden: number } {
  return all || rows.length <= max ? { rows: [...rows], hidden: 0 } : { rows: rows.slice(0, max), hidden: rows.length - max };
}

/** The filter chips on one line: `ids` in their order, each chip's `widths` (px, same order), the room `budget` (px) for
 *  the model chips, `gap` between chips, `moreW` the « +N ▾ » button's width. The selected chips are always visible
 *  (even past the room — the row then scrolls); the others fill what is left in their order; the rest goes in the menu.
 *  Returns the visible ids (in their order) and the hidden ones. */
export function chipsOverflow(o: { ids: readonly string[]; selected: ReadonlySet<string>; widths: readonly number[]; budget: number; gap: number; moreW: number }): { visible: string[]; hidden: string[] } {
  const { ids, selected, widths, budget, gap, moreW } = o;
  const w = (i: number) => (widths[i] ?? 0) + gap;
  const total = ids.reduce((s, _, i) => s + w(i), 0);
  if (total <= budget) return { visible: [...ids], hidden: [] };
  const room = budget - moreW - gap;
  let used = 0;
  const keep = new Set<string>();
  ids.forEach((id, i) => {
    if (selected.has(id)) {
      keep.add(id);
      used += w(i);
    }
  });
  ids.forEach((id, i) => {
    if (keep.has(id)) return;
    if (used + w(i) <= room) {
      keep.add(id);
      used += w(i);
    }
  });
  // the order holds: a chip left out means every later unselected one is too (no gaps a person would wonder about)
  let cut = false;
  const visible: string[] = [];
  const hidden: string[] = [];
  for (const id of ids) {
    if (selected.has(id)) visible.push(id);
    else if (!cut && keep.has(id)) visible.push(id);
    else {
      cut = true;
      hidden.push(id);
    }
  }
  return { visible, hidden };
}
