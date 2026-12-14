// The Library page's Filters button (FL2, 2026-12-14), the PURE part: who added a picture, the models whose folders hold it,
// the day it was added. The three combine (AND) with each other, the kind chips and the search. The sections:
// LibraryFilters.tsx; the URL: libraryModel.ts (readLibraryUrl, librarySearch). Pinned by scripts/library-ui-golden.mts (K).
//   - Added by: `uploaded_by`, team mode only, "Unknown" = nobody recorded or a person with no name any more (the tile
//     shows no name for either).
//   - Model: Pictures only. In a model's folder the tree already chose her, All outfits has its own model filter: the
//     section isn't there and its part of the state is dropped, so nothing filters unseen. "In her folder" is the tree's
//     rule: a LINK to her, at any path (the Library does not show a ★ default outfit).
//   - Added: lib/filters/dateWindow, on `created_at`.

import { inWindow, readDateWindow, type DateWindow } from "@/lib/filters/dateWindow";
import { UNKNOWN_PERSON, personKeyOf, readPeopleKeys } from "@/lib/filters/people";
import type { WardrobeItem } from "@/lib/wardrobe";

/** the Model section's key for a picture no model's folder holds */
export const NO_MODEL = "none";
export type LibraryFilters = { who: readonly string[]; models: readonly string[]; when: DateWindow | null };
export const FILTERS_NONE: LibraryFilters = { who: [], models: [], when: null };

/** how many of the sections filter (the button's number) */
export const filtersOn = (f: LibraryFilters): number => [f.who.length > 0, f.models.length > 0, f.when !== null].filter(Boolean).length;
/** one state, one text (a grid's key, the URL's order aside) */
export const filtersKeyOf = (f: LibraryFilters): string => (filtersOn(f) ? `${f.who.join(",")}|${f.models.join(",")}|${f.when ?? ""}` : "");

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const readModelKeys = (v: string | null): string[] => [...new Set((v ?? "").toLowerCase().split(",").map((s) => s.trim()).filter((s) => s === NO_MODEL || ID_RE.test(s)))];

/** the filters a view has: the models only over Pictures (folder null) */
export const filtersIn = (f: LibraryFilters, folder: string | null): LibraryFilters => (folder === null || !f.models.length ? f : { ...f, models: [] });

/** the URL's `who`, `model` and `when` → the filters, or null when none is on (an unknown value is left out) */
export function readLibraryFilters(sp: URLSearchParams | null | undefined, folder: string | null): LibraryFilters | null {
  if (!sp) return null;
  const f = filtersIn({ who: readPeopleKeys(sp.get("who")), models: readModelKeys(sp.get("model")), when: readDateWindow(sp.get("when")) }, folder);
  return filtersOn(f) ? f : null;
}
export function writeLibraryFilters(sp: URLSearchParams, filters: LibraryFilters | null | undefined, folder: string | null): void {
  if (!filters) return;
  const f = filtersIn(filters, folder);
  if (f.who.length) sp.set("who", f.who.join(","));
  if (f.models.length) sp.set("model", f.models.join(","));
  if (f.when) sp.set("when", f.when);
}

/** The filters that can be undone here: no person outside team mode, nor one who has no row in the section; no model the
 *  Library doesn't have (`models` null = not read yet: kept). Anything else of a URL filters nothing and counts for nothing. */
export function usableFilters(f: LibraryFilters, on: { team: boolean; names: Readonly<Record<string, string>>; models: readonly { id: string }[] | null }): LibraryFilters {
  const who = on.team ? f.who.filter((k) => k === UNKNOWN_PERSON || !!on.names[k]) : [];
  const have = on.models ? new Set(on.models.map((c) => c.id)) : null;
  const models = have ? f.models.filter((k) => k === NO_MODEL || have.has(k)) : f.models;
  return who.length === f.who.length && models.length === f.models.length ? f : { ...f, who, models };
}

type Judged = Pick<WardrobeItem, "characters" | "uploaded_by" | "created_at">;
/** `now` = any moment of the viewer's day (useDayStart) */
export function passesFilters(it: Judged, f: LibraryFilters, on: { names: Readonly<Record<string, string>>; now: number }): boolean {
  if (f.who.length && !f.who.includes(personKeyOf(it.uploaded_by, on.names))) return false;
  if (f.models.length) {
    const hers = it.characters ?? [];
    if (!(hers.length ? hers.some((c) => f.models.includes(c)) : f.models.includes(NO_MODEL))) return false;
  }
  return inWindow(it.created_at, f.when, on.now);
}
