// SG1 (2026-12-13, Adam: content made FOR one character could be saved into ANOTHER character's folder in one click —
// "almost always a mistake"): the save guard, pure. Before a save / move into a folder that sits in a character's folder
// (CF1: the top-level folder linked to her, `saved_folders.character_id`), every output is checked against the character
// it was made for (its row's own character — `model.rowCharacterOf`: Subject 1, else params.characterIds[0], else a model
// run's params.run.characterId). One made for someone else → the app's dialog asks first:
//   "This was made for Katzu. Save it to Elena's folder anyway?"   [Cancel] (the safe default) · [Save to Elena anyway] ·
//   [Save to Katzu instead] (only when EVERY item was made for that one character and her folder is there)
// Several at once: ONE question for the set — "3 of 5 were made for Katzu."
// No warning: a folder that is no character's (a free folder, its subfolders), the same character, an output whose
// character is unknown or gone, and anything that is no output (a Trending reel / picture, an upload, a copy's item).
// Used by the Saved picker (components/saved/SavePicker.tsx — every output save / move that picks a folder) and, since SD1
// (2026-12-14), by a drop of outputs on a folder of the Saved pane (components/saved/SavedPage.tsx), with
// the dialog components/saved/SaveGuardDialog.tsx. `npm run save-guard:golden`.

import { GENERATIONS_FOLDER, rowCharacterOf, type SavedFolderNode } from "@/lib/saved/model";
import type { GenRow } from "@/lib/jobs";

/** what the guard needs of a folder node (the picker's tree) */
export type GuardFolder = Pick<SavedFolderNode, "id" | "name" | "character_id"> & { children: readonly GuardFolder[] };
/** an output: its row id, the character it was made for (null = unknown) and, for a move, the folder it leaves (an
 *  output already in the target character's folder — moved between her own subfolders — is never asked about again) */
export type GuardItem = { id: string; origin: string | null; from?: string | null };
export type GuardOp = "save" | "move";
export type GuardWho = { id: string; name: string };
/** the question to ask, or null (go through as today) */
export type SaveGuard = {
  op: GuardOp;
  /** the character whose folder was picked */
  target: GuardWho;
  /** the characters the mismatched items were made for, most items first */
  origins: GuardWho[];
  /** how many items were made for someone else / how many are saved in all */
  off: number;
  total: number;
  /** "Save to Katzu instead": her Generations folder when it is there, else her folder; null = not offered */
  instead: { folderId: string; character: GuardWho } | null;
};

/** a move's outputs as the guard takes them: each with its origin (the facts read) and the folder it leaves */
export function moveGuardItems(groups: readonly { from: string; outputs?: readonly string[] }[], facts: readonly GuardItem[]): GuardItem[] {
  const origin = new Map(facts.map((i) => [i.id, i.origin]));
  return groups.flatMap((g) => (g.outputs ?? []).map((id) => ({ id, origin: origin.get(id) ?? null, from: g.from })));
}

/** the top-level folder a folder sits in (itself when it is one); null = not in the tree */
export function topFolderOf<F extends GuardFolder>(tree: readonly F[], folderId: string | null | undefined): F | null {
  if (!folderId) return null;
  const has = (n: GuardFolder): boolean => n.id === folderId || n.children.some(has);
  return tree.find(has) ?? null;
}

/** the character whose folder this folder sits in (CF1: only a top-level folder carries one); null = a free folder */
export function folderCharacterOf(tree: readonly GuardFolder[], folderId: string | null | undefined): string | null {
  return topFolderOf(tree, folderId)?.character_id ?? null;
}

/** where "instead" saves for a character: her Generations folder when it is there, else her folder; null = she has none */
export function herSaveFolderOf(tree: readonly GuardFolder[], characterId: string): string | null {
  const her = tree.find((n) => n.character_id === characterId);
  if (!her) return null;
  const gen = her.children.find((c) => c.name.trim().toLowerCase() === GENERATIONS_FOLDER.toLowerCase());
  return (gen ?? her).id;
}

/** The decision. `items` = the outputs (their origin), `others` = the rest of the set that has no origin (reels, pictures
 *  of a post); `names` = the account's live characters (id → name) — an origin not in it is unknown (gone) and never
 *  warns. The target's name falls back to her folder's name. */
export function saveGuardOf(a: {
  op: GuardOp;
  folderId: string | null | undefined;
  tree: readonly GuardFolder[];
  items: readonly GuardItem[];
  others?: number;
  names: ReadonlyMap<string, string>;
}): SaveGuard | null {
  const top = topFolderOf(a.tree, a.folderId);
  const t = top?.character_id ?? null;
  if (!top || !t) return null;
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  for (const it of a.items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    const o = it.origin;
    if (!o || o === t || !a.names.has(o)) continue;
    if (it.from && folderCharacterOf(a.tree, it.from) === t) continue;
    counts.set(o, (counts.get(o) ?? 0) + 1);
  }
  if (!counts.size) return null;
  const off = [...counts.values()].reduce((s, n) => s + n, 0);
  const total = seen.size + Math.max(0, a.others ?? 0);
  const origins = [...counts.entries()]
    .sort((x, y) => y[1] - x[1] || (a.names.get(x[0]) ?? "").localeCompare(a.names.get(y[0]) ?? ""))
    .map(([id]) => ({ id, name: a.names.get(id) ?? "" }));
  const target = { id: t, name: a.names.get(t) ?? top.name };
  const one = origins.length === 1 && off === total ? origins[0] : null;
  const at = one ? herSaveFolderOf(a.tree, one.id) : null;
  return { op: a.op, target, origins, off, total, instead: one && at ? { folderId: at, character: one } : null };
}

/** "Katzu", "Katzu and Isa", "Katzu, Isa and Anna" */
export const namesLine = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
const possessive = (name: string): string => `${name}’s`;

/** the dialog's words (English UI) */
export const SAVE_GUARD_COPY = {
  title: (g: SaveGuard): string => {
    const who = namesLine(g.origins.map((o) => o.name));
    if (g.off < g.total) return `${g.off} of ${g.total} ${g.off === 1 ? "was" : "were"} made for ${who}.`;
    return g.total === 1 ? `This was made for ${who}.` : `These ${g.total} were made for ${who}.`;
  },
  ask: (g: SaveGuard): string => `${g.op === "move" ? "Move" : "Save"} ${g.total === 1 ? "it" : "them"} to ${possessive(g.target.name)} folder anyway?`,
  anyway: (g: SaveGuard): string => `${g.op === "move" ? "Move" : "Save"} to ${g.target.name} anyway`,
  instead: (g: SaveGuard): string => (g.instead ? `${g.op === "move" ? "Move" : "Save"} to ${g.instead.character.name} instead` : ""),
  cancel: "Cancel",
  tipCancel: "Don’t save — go back to the folder list. Enter or Esc does this.",
  /** SD1: after a drop there is no list to go back to */
  tipCancelDrop: "Leave everything where it is. Your selection is kept. Enter or Esc does this.",
  tipAnyway: (g: SaveGuard): string => `${g.op === "move" ? "Move" : "Save"} into the folder you picked, in ${possessive(g.target.name)} folder, as asked.`,
  tipInstead: (g: SaveGuard): string =>
    g.instead ? `${g.op === "move" ? "Move" : "Save"} into ${possessive(g.instead.character.name)} own folder (her Generations folder when she has one).` : "",
} as const;

/** the dialog's text in one line (the toast-free summary, the goldens) */
export const saveGuardText = (g: SaveGuard): string => `${SAVE_GUARD_COPY.title(g)} ${SAVE_GUARD_COPY.ask(g)}`;

/** a generation row as read for the guard (id, Subject 1, params.characterIds, params.run.characterId) → its origin:
 *  `model.rowCharacterOf` on those three places (one rule with Saved's Character filter and the save's own character) */
export function originOfGuardRow(r: { character_id?: unknown; cids?: unknown; rc?: unknown }): string | null {
  const params = { characterIds: r.cids ?? null, run: { characterId: r.rc ?? null } } as unknown as GenRow["params"];
  return rowCharacterOf({ character_id: typeof r.character_id === "string" && r.character_id ? r.character_id : null, params } as Pick<GenRow, "character_id" | "params">);
}
