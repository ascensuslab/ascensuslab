// RS1 (2026-12-08, Adam) · Raw sort — the pure rules. No imports: the recipe (Trigger worker), the server and the page
// read them.
//   readSortAnswer   the reader's JSON → { why, person_visible, clothes_shown }, or null (a failed / unclear answer)
//   isProductAnswer  a product picture = no person visible AND garments shown; anything else (null included) → stays Raw
//   sortOfLabels     the answer stored on the Library item, `labels.sort` = { person_visible, clothes_shown, why, at, model }
//                    (a labels key outside the labelling run's shape, like `labels.source`) — null when none / not one
//   isSortedProduct  the item's stored answer says product
//   sortStep         the recipe's `decide` step: the answer read → { sort, product }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the reader's answer as the rules read it */
export type RawSortAnswer = { why: string; person_visible: boolean; clothes_shown: boolean };
/** the answer as stored on the Library item (`labels.sort`) */
export type RawSortLabel = RawSortAnswer & { at: string; model: string | null };

/** the labels key the answer is stored under */
export const RAW_SORT_LABEL_KEY = "sort";
/** `why` is kept short on the item */
export const SORT_WHY_MAX = 300;

const whyOf = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, SORT_WHY_MAX) : "");

/** The reader's answer: both booleans must be there (strict schema), `why` read as text ("" when absent). Anything else
 *  (no answer, a wrong shape, a refusal) → null. Pure. */
export function readSortAnswer(json: unknown): RawSortAnswer | null {
  if (!isObj(json) || typeof json.person_visible !== "boolean" || typeof json.clothes_shown !== "boolean") return null;
  return { why: whyOf(json.why), person_visible: json.person_visible, clothes_shown: json.clothes_shown };
}

/** Product = no person visible and garments shown. A null answer (failed, unclear) is never a product. Pure. */
export const isProductAnswer = (a: Pick<RawSortAnswer, "person_visible" | "clothes_shown"> | null | undefined): boolean =>
  !!a && a.person_visible === false && a.clothes_shown === true;

/** The stored answer of a Library item (`labels.sort`), or null (none, or not one). Pure. */
export function sortOfLabels(labels: unknown): RawSortLabel | null {
  const s = isObj(labels) ? labels[RAW_SORT_LABEL_KEY] : null;
  const a = readSortAnswer(s);
  if (!a || !isObj(s)) return null;
  return { ...a, at: typeof s.at === "string" ? s.at : "", model: typeof s.model === "string" ? s.model : null };
}

/** The item was sorted already (any answer stored): the sort never runs again for it. Pure. */
export const isSorted = (it: { labels?: unknown }): boolean => sortOfLabels(it.labels) !== null;

/** The item's stored answer says product (clothes alone): it belongs in Clean. Pure. */
export const isSortedProduct = (it: { labels?: unknown }): boolean => isProductAnswer(sortOfLabels(it.labels));

/** The answer as stored on the item. Pure. */
export const sortLabelOf = (a: RawSortAnswer, at: string, model: string | null): RawSortLabel => ({
  person_visible: a.person_visible, clothes_shown: a.clothes_shown, why: a.why, at, model,
});

/** The recipe's `decide` step (JSON in, JSON out): the reader's answer → { sort (null = no clear answer), product }. Pure. */
export function sortStep(i: { answer?: unknown }): { sort: RawSortAnswer | null; product: boolean } {
  const sort = readSortAnswer(i.answer);
  return { sort, product: isProductAnswer(sort) };
}
