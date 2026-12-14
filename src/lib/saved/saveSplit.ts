// SG2 (2026-12-14, Adam: a selection of several models' outputs had to go into ONE folder): the Saved picker's "Each
// model's folder", pure. The outputs are grouped by the character each was made for (SG1's facts: their rows' origins,
// the live characters' names) and each group goes to that character's default folder — saveGuard.herSaveFolderOf, SG1's
// "instead": her Generations folder when it is there, else her folder. An output with no known character (none, or one
// that is gone), or whose character has no folder, is left out and said so.
// The option is there only with 2 groups or more; one model = the picker as before.
// Used by components/saved/SavePicker.tsx; the toasts' words by the Studio and the Feed. `npm run save-guard:golden`.

import { herSaveFolderOf, type GuardFolder, type GuardItem, type GuardWho } from "@/lib/saved/saveGuard";

export type SplitGroup = { character: GuardWho; folderId: string; ids: string[] };
/** `groups` = most outputs first (a tie: by name); `left` = the outputs that go nowhere */
export type SaveSplit = { groups: SplitGroup[]; left: string[] };
/** what was saved where (the picker's answer) */
export type SplitDone = { folder: { id: string; path: string }; name: string; ids: string[] };

/** the split, or null (fewer than 2 models with a folder: no option) */
export function saveSplitOf(a: { tree: readonly GuardFolder[]; items: readonly GuardItem[]; names: ReadonlyMap<string, string> }): SaveSplit | null {
  const groups = new Map<string, SplitGroup>();
  const left: string[] = [];
  for (const [id, origin] of new Map(a.items.map((i) => [i.id, i.origin]))) {
    const name = origin ? a.names.get(origin) : undefined;
    const folderId = origin && name !== undefined ? herSaveFolderOf(a.tree, origin) : null;
    if (!origin || name === undefined || !folderId) {
      left.push(id);
      continue;
    }
    const g = groups.get(origin);
    if (g) g.ids.push(id);
    else groups.set(origin, { character: { id: origin, name }, folderId, ids: [id] });
  }
  if (groups.size < 2) return null;
  return { groups: [...groups.values()].sort((x, y) => y.ids.length - x.ids.length || x.character.name.localeCompare(y.character.name)), left };
}

const count = (n: number): string => n.toLocaleString("en-US");

/** the option's words (English UI) */
export const SAVE_SPLIT_COPY = {
  name: "Each model’s folder",
  /** "Aria 20 · Katzu 14 · Anna 12" */
  line: (groups: readonly { name: string; ids: readonly string[] }[]): string => groups.map((g) => `${g.name} ${count(g.ids.length)}`).join(" · "),
  /** "" = none left out */
  left: (n: number): string => (!n ? "" : `${count(n)} without a model folder ${n === 1 ? "stays" : "stay"} out`),
  tip: "Saves each one into the folder of the model it was made for (her Generations folder when she has one).",
  /** where they went — the toasts' "Saved 46 to 3 models’ folders" */
  path: (models: number): string => `${count(models)} ${models === 1 ? "model’s folder" : "models’ folders"}`,
} as const;

/** the picker's split, as the words take it */
export const splitNamed = (s: SaveSplit): { name: string; ids: string[] }[] => s.groups.map((g) => ({ name: g.character.name, ids: g.ids }));

/** the toast's detail after a save with the option: the split, then what stayed out; "" = another save */
export const splitDetailOf = (d: { split?: readonly SplitDone[]; leftOut?: number }): string =>
  d.split ? [SAVE_SPLIT_COPY.line(d.split), SAVE_SPLIT_COPY.left(d.leftOut ?? 0)].filter(Boolean).join(" · ") : "";
