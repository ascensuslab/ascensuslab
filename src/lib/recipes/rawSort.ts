// Recipe · Raw sort (RS1, 2026-12-08, Adam) — one new Raw picture: a person, or the clothes alone? The outline is
// src/lib/rawSort/definition.ts; the rules are src/lib/rawSort/decide.ts (pure).
//   read     Gemini 3.8 Flash (SORT): { why, person_visible, clothes_shown }. A failed read (`onError: skip`) answers {}.
//   decide   product = person_visible false AND clothes_shown true; no clear answer → sort null, product false (stays Raw).
// Keyed steps: a re-entered task answers from the rows (the reader is never paid twice). The run only reads: the filing
// (labels.sort on the item, the links Raw → Clean) is the server's (src/lib/rawSortServer.ts fileRawSortRun, the minute
// tick) — the worker imports no Library code.
import { MODELS } from "@/lib/llm-models";
import { RAW_SORT_SLUG, RAW_SORT_VERSION } from "@/lib/rawSort/definition";
import { sortStep } from "@/lib/rawSort/decide";
import { SORT_FORMAT, SORT_PHOTO_LABEL, SORT_SYSTEM } from "@/lib/rawSort/words";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = { reader: MODELS.rawSortReader } as const;

type Obj = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** SORT's call. Pure. */
export const sortFields = (photo: string): Obj => ({
  model: SETTINGS.reader, system: SORT_SYSTEM, parts: [{ text: SORT_PHOTO_LABEL }, { file: photo, kind: "image" }], response_format: SORT_FORMAT,
});

export const rawSort: Recipe = {
  slug: RAW_SORT_SLUG,
  name: "Raw sort",
  settings: SETTINGS,
  outline: { slug: RAW_SORT_SLUG, version: RAW_SORT_VERSION },
  // a reader only: no step makes a generations row
  finals: [],
  async run({ input, node, code }) {
    const photo = str(input("photo"));
    const read = await node("read", sortFields(photo));
    const d = await code("decide", sortStep, { answer: read.json ?? null });
    return { sort: d.sort ?? null, product: d.product === true, model: typeof read.model === "string" ? read.model : null };
  },
};
