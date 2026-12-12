// DN3 (2026-12-12, Adam): « a confirm window on every delete, from wherever we delete — it says the picture leaves the
// Library for every model, and offers its raw / clean version too » (a check box). Every Library delete goes through
// askDelete: the right-click menu, the selection bars (All outfits, a model's folders, Pictures), the detail panel.
//   · deletePlanOf (pure): the picked pictures, the clean outfits made from the picked raws that are not picked (« Also
//     delete its clean outfit » — TICKED at first), the raw photos the picked outfits were made from that are not picked
//     (« Also delete its raw photo » — NOT ticked: a clean is often deleted to redo it from its raw), the models that hold
//     any of them (named in the body);
//   · askDelete: asks AT ONCE (ui/Dialog confirmChecks) while it reads the account's raw ↔ outfit pairs (fetchOutfitPairs,
//     cached; a cold read took ~6 s in the walk): the boxes come in when the pairs do, the Delete held until then (a failed
//     or a > 20 s read → no boxes) → the ids to delete (the picked + the ticked boxes'), or null when cancelled.
//   · a picture with no real name ("_", none — the grid's « picture ») is « this picture » in the title, never « "_" ».
// Deleted = moved to the Trash for every model (restorable; emptying the Trash is the only final delete).
import { confirmChecks, type ConfirmCheck } from "@/components/ui/Dialog";
import { thumbUrl } from "@/lib/thumb";
import { fetchOutfitPairs, librarySlug, type WardrobeItem } from "@/lib/wardrobe";
import type { LibCharacter } from "./libraryModel";

const lc = (s: string): string => s.toLowerCase();
const many = (n: number, one: string, more: string): string => (n === 1 ? `1 ${one}` : `${n.toLocaleString("en-US")} ${more}`);

export const DELETE_WORDS = {
  title: (n: number, name: string | null) =>
    n === 1 ? (name ? `Delete “${name}”?` : "Delete this picture?") : `Delete ${n.toLocaleString("en-US")} pictures?`,
  waiting: (n: number) => `Looking for ${n === 1 ? "its" : "their"} clean outfit or raw photo…`,
  body: (n: number, models: readonly string[]) =>
    `${n === 1 ? "It leaves" : "They leave"} the Library${models.length ? ` for every model that has ${n === 1 ? "it" : "them"} (${namesOf(models)})` : ""}. You can restore ${n === 1 ? "it" : "them"} from Media › Trash.`,
  alsoClean: (n: number, k: number) => `Also delete ${n === 1 ? "its" : "their"} ${k === 1 ? "clean outfit" : `${k.toLocaleString("en-US")} clean outfits`}`,
  alsoRaw: (n: number, k: number) => `Also delete ${n === 1 ? "its" : "their"} ${k === 1 ? "raw photo" : `${k.toLocaleString("en-US")} raw photos`}`,
  confirm: (total: number) => (total === 1 ? "Delete" : `Delete ${many(total, "picture", "pictures")}`),
  keep: "Keep",
} as const;

/** a name worth showing: one with a letter or a digit ("_", "-", "" → null) */
export function shownName(slug: string): string | null {
  return /[\p{L}\p{N}]/u.test(slug) ? slug : null;
}

/** "Isa, Valentine and Aria", past 3 → "Isa, Valentine, Aria +2" */
function namesOf(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
}

export type DeletePlan = {
  /** the picked pictures (each once, in their order) */
  ids: string[];
  /** clean outfits made from the picked raws, not picked themselves, still in the Library */
  cleans: string[];
  /** raw photos the picked outfits were made from, not picked themselves, still in the Library */
  raws: string[];
  /** the models (roster order) that hold any picked picture */
  models: string[];
};

/** the plan (see the header). `itemOf`: the Library's picture by id (any case) — a partner the Library no longer has is
 *  left out. Pure. */
export function deletePlanOf(
  ids: readonly string[],
  pairs: readonly { clean: string; raw: string }[],
  itemOf: (id: string) => Pick<WardrobeItem, "id" | "characters"> | undefined,
  roster: readonly Pick<LibCharacter, "id" | "name">[],
): DeletePlan {
  const picked: string[] = [];
  for (const id of ids) if (!picked.some((x) => lc(x) === lc(id))) picked.push(id);
  const isPicked = new Set(picked.map(lc));
  const cleans: string[] = [];
  const raws: string[] = [];
  const add = (into: string[], id: string) => {
    const it = itemOf(id);
    if (it && !isPicked.has(lc(it.id)) && !into.some((x) => lc(x) === lc(it.id))) into.push(it.id);
  };
  for (const p of pairs) {
    if (isPicked.has(lc(p.raw))) add(cleans, p.clean);
    if (isPicked.has(lc(p.clean))) add(raws, p.raw);
  }
  const holders = new Set(picked.flatMap((id) => (itemOf(id)?.characters ?? []).map(lc)));
  const models = roster.filter((c) => holders.has(lc(c.id))).map((c) => c.name);
  return { ids: picked, cleans, raws, models };
}

/** the boxes of a plan: « Also delete its clean outfit » (ticked) and « Also delete its raw photo » (not ticked), each only
 *  when it has pictures; `thumb` gives each picture's thumbnail url. Pure. */
export function deleteChecksOf(plan: DeletePlan, thumb: (id: string) => string | null): ConfirmCheck[] {
  const n = plan.ids.length;
  const thumbs = (xs: readonly string[]) => xs.map(thumb).filter((u): u is string => !!u).slice(0, 4);
  const out: ConfirmCheck[] = [];
  if (plan.cleans.length) out.push({ key: "clean", label: DELETE_WORDS.alsoClean(n, plan.cleans.length), on: true, thumbs: thumbs(plan.cleans) });
  if (plan.raws.length) out.push({ key: "raw", label: DELETE_WORDS.alsoRaw(n, plan.raws.length), on: false, thumbs: thumbs(plan.raws) });
  return out;
}

/** the ids a confirmed plan deletes: the picked, then the ticked boxes' pictures. Pure. */
export function deleteIdsOf(plan: DeletePlan, ticks: Readonly<Record<string, boolean>>): string[] {
  return [...plan.ids, ...(ticks.clean ? plan.cleans : []), ...(ticks.raw ? plan.raws : [])];
}

/** Ask before deleting `ids` (see the header) → the ids to delete, or null (cancelled / nothing picked). */
export async function askDelete(ids: readonly string[], ctx: { items: readonly WardrobeItem[]; roster: readonly LibCharacter[] }): Promise<string[] | null> {
  if (!ids.length) return null;
  const byId = new Map(ctx.items.map((it) => [lc(it.id), it]));
  const itemOf = (id: string) => byId.get(lc(id));
  // the plan without its partners first (the title, the body, the models); the partners when the pairs come
  let plan = deletePlanOf(ids, [], itemOf, ctx.roster);
  const first = itemOf(plan.ids[0]);
  const thumb = (id: string) => {
    const it = itemOf(id);
    return it ? thumbUrl(it.url, 200) : null;
  };
  const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("the pairs read took too long")), 20_000));
  const checks = Promise.race([fetchOutfitPairs(), late])
    .then((r) => r.pairs)
    .catch(() => [] as { clean: string; raw: string }[])
    .then((pairs) => {
      plan = deletePlanOf(ids, pairs, itemOf, ctx.roster);
      return deleteChecksOf(plan, thumb);
    });
  const ticks = await confirmChecks({
    title: DELETE_WORDS.title(plan.ids.length, first?.name?.trim() ? shownName(librarySlug(first)) : null),
    body: DELETE_WORDS.body(plan.ids.length, plan.models),
    checks,
    waitingNote: DELETE_WORDS.waiting(plan.ids.length),
    confirmLabel: DELETE_WORDS.confirm(plan.ids.length),
    confirmLabelOf: (on) => DELETE_WORDS.confirm(deleteIdsOf(plan, on).length),
    cancelLabel: DELETE_WORDS.keep,
    danger: true,
  });
  return ticks ? deleteIdsOf(plan, ticks) : null;
}
