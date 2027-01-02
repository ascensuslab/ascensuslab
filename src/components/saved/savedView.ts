// Saved — the views' pure parts (docs/SAVED.md). Client-safe; the goldens render from them.

import { runsOf, type OriginalUses } from "@/lib/originals";
import { postKeyOfItem } from "@/lib/trending/postKey";
import { dayStartOf } from "@/lib/filters/dateWindow";
import type { UploadClass } from "@/lib/saved/upload";
import { MAX_DEPTH, MORE_NONE, SAVED_COPY, findByPath, flatTree, moreCount, searchTree, splitPath, subtreeIds, type SavedEntry, type SavedFolderNode, type SavedFolderRow, type SavedFrom, type SavedMore, type SavedOutput, type SavedPageAnswer, type SavedUrl } from "@/lib/saved/model";

/** `her` (CF1) = a character's folder (drawn with the person glyph, as the Library's) */
export type PickerRow = { id: string; name: string; path: string; level: number; count: number; kids: boolean; open: boolean; already: boolean; disabled: boolean; her?: boolean };

/** `open` = the disclosed folders (a search discloses every match's ancestors); `holding` = folder id → how many of the
 *  `n` reels it already holds; `exclude` = a folder being moved (it and its subtree can't take it) */
export function pickerRowsOf(tree: readonly SavedFolderNode[], opts: { q?: string; open: ReadonlySet<string>; holding?: Readonly<Record<string, number>>; n?: number; exclude?: string | null; maxLevel?: number }): PickerRow[] {
  const searching = !!opts.q?.trim();
  const nodes = searchTree(tree, opts.q ?? "");
  const rows = flatTree(nodes, searching ? undefined : opts.open);
  const flatAll = flatTree(tree);
  const banned = new Set(opts.exclude ? subtreeIds(flatAll.map(rowOf), opts.exclude) : []);
  const n = opts.n ?? 0;
  return rows.map((f) => ({
    id: f.id,
    name: f.name,
    path: f.path,
    level: f.level,
    count: f.total,
    kids: f.children.length > 0,
    open: searching || opts.open.has(f.id),
    already: n > 0 && (opts.holding?.[f.id] ?? 0) >= n,
    disabled: banned.has(f.id) || (opts.maxLevel !== undefined && f.level > opts.maxLevel),
    ...(f.character_id ? { her: true } : {}),
  }));
}

/** CF1 (2026-12-03): the top folder a path starts in ("Anna/Walking reels" → Anna, case aside) moved first; no such
 *  folder, or no path → the tree as it is */
export function leadFirst(tree: readonly SavedFolderNode[], path: string | null): SavedFolderNode[] {
  const top = (path ?? "").split("/")[0].trim().toLowerCase();
  const i = top ? tree.findIndex((n) => n.name.trim().toLowerCase() === top) : -1;
  return i <= 0 ? [...tree] : [tree[i], ...tree.slice(0, i), ...tree.slice(i + 1)];
}

/** a node back to a row (the model's rules take rows) */
export const rowOf = (n: SavedFolderNode): SavedFolderRow => ({ id: n.id, parent_id: n.parent_id, name: n.name, sort: n.sort, created_at: "", character_id: n.character_id });
/** every node of the tree as rows */
export const rowsOfTree = (tree: readonly SavedFolderNode[]): SavedFolderRow[] => flatTree(tree).map(rowOf);

/** a folder can take a new subfolder (the depth cap) */
export const canNest = (n: Pick<SavedFolderNode, "level"> | null): boolean => !n || n.level < MAX_DEPTH;

/** `count` = the folder's saves (both kinds, its subfolders' too); `outputs` = how many of them are outputs */
export type PaneRow = { id: string; name: string; level: number; count: number; outputs: number; kids: boolean; open: boolean; her?: boolean };
export function paneRowsOf(tree: readonly SavedFolderNode[], open: ReadonlySet<string>): PaneRow[] {
  return flatTree(tree, open).map((f) => ({ id: f.id, name: f.name, level: f.level, count: f.total, outputs: f.outputs ?? 0, kids: f.children.length > 0, open: open.has(f.id), ...(f.character_id ? { her: true } : {}) }));
}

/** the ancestors of a folder (to disclose the path to it — the URL's folder opens its branch) */
export function ancestorsOf(tree: readonly SavedFolderNode[], id: string | null): string[] {
  if (!id) return [];
  const rows = rowsOfTree(tree);
  const out: string[] = [];
  const seen = new Set<string>();
  for (let cur = rows.find((r) => r.id === id); cur?.parent_id && !seen.has(cur.parent_id); cur = rows.find((r) => r.id === cur!.parent_id)) {
    seen.add(cur.parent_id);
    out.unshift(cur.parent_id);
  }
  return out;
}

// ── SS3 (2026-12-03): the picker's start folder (`home`, a path — the Studio's "<her folder>[/<content folder>]") ──
/** the start folder against the tree: `id` when it is there, else the deepest folder that is (`parent`, null = none) and
 *  the names still to make below it; null = no start folder (or a path the rules refuse) */
export type HomeAt = { id: string | null; parent: string | null; rest: string[] };
export function homeAtOf(tree: readonly SavedFolderNode[], home: string | null): HomeAt | null {
  if (!home) return null;
  const p = splitPath(home);
  return "error" in p ? null : findByPath(rowsOfTree(tree), p.names);
}
/** the branch the picker opens on: the start folder's ancestors; not there yet → the deepest folder that is, and its */
export function homeOpenOf(tree: readonly SavedFolderNode[], at: HomeAt | null): string[] {
  if (!at) return [];
  if (at.id) return ancestorsOf(tree, at.id);
  return at.parent ? [...ancestorsOf(tree, at.parent), at.parent] : [];
}

/** a set's For character: the one every reel shares, else the hint (the page's Character), else none */
export function saveCharacterOf(chars: readonly (string | null | undefined)[], hint: string | null): string | null {
  const f = chars[0] ?? null;
  if (f && chars.every((c) => c === f)) return f;
  return hint;
}

/** the folders a reel sits in, with their ancestors (a clip picker's folder filter: a parent folder shows its
 *  subfolders' reels too) */
export function folderSetOf(tree: readonly SavedFolderNode[], folderIds: readonly string[]): string[] {
  const out = new Set<string>();
  for (const id of folderIds) {
    out.add(id);
    for (const a of ancestorsOf(tree, id)) out.add(a);
  }
  return [...out];
}

/** the clip pickers' folder menu: All saved, then every folder by its path (indented by level) */
export function folderChoicesOf(tree: readonly SavedFolderNode[]): { id: string; label: string; level: number }[] {
  return flatTree(tree).map((f) => ({ id: f.id, label: f.name, level: f.level }));
}

// ── SV1 audit (2026-12-05) ──
export const SV_AUDIT_COPY = {
  /** a Remove / Move whose picked items are no longer in this view (another tab, a drop, a re-read) */
  notHere: (n: number) => `${n.toLocaleString("en-US")} no longer here — left as they were.`,
  nothingRemoved: "Nothing removed",
  nothingMoved: "Nothing moved",
  /** SV3a (A6): a move into a folder already holding some of them — those are kept there once (the folder's one
   *  pointer per item; a pinned picture file stays with the one kept) */
  alreadyThere: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "was" : "were"} already there — kept once.`,
} as const;

/** SV3a (A6): a move's toast detail — the items already in the target (kept once), then the ones no longer in this view */
export function moveDetailOf(already: number, notSent = 0): string | undefined {
  const parts = [already > 0 ? SV_AUDIT_COPY.alreadyThere(already) : "", notSent > 0 ? SV_AUDIT_COPY.notHere(notSent) : ""].filter(Boolean);
  return parts.length ? parts.join(" ") : undefined;
}

/** one save of an entry / an output, as the page reads it */
type SaveAt = { folder_id: string };
/** SV1 audit: the move groups of these reels and output rows — EVERY save in scope leaves the folder it sits in (an
 *  item saved in A and B under All saved / Include subfolders: both move; the route drops the second as "already"
 *  there). `skipped` = the picked ones with no save in this view (nothing sent for them) */
export function moveGroupsOf(
  ids: readonly string[],
  outRows: readonly string[],
  savesOfEntry: (id: string) => readonly SaveAt[] | undefined,
  savesOfRow: (row: string) => readonly SaveAt[] | undefined,
): { groups: { from: string; ids: string[]; outputs: string[] }[]; skipped: { ids: string[]; outputs: string[] } } {
  const g = new Map<string, { ids: string[]; outputs: string[] }>();
  const at = (f: string) => g.get(f) ?? (g.set(f, { ids: [], outputs: [] }), g.get(f)!);
  const skipped = { ids: [] as string[], outputs: [] as string[] };
  for (const id of new Set(ids)) {
    const ss = savesOfEntry(id) ?? [];
    if (!ss.length) skipped.ids.push(id);
    for (const f of new Set(ss.map((s) => s.folder_id))) at(f).ids.push(id);
  }
  for (const r of new Set(outRows)) {
    const ss = savesOfRow(r) ?? [];
    if (!ss.length) skipped.outputs.push(r);
    for (const f of new Set(ss.map((s) => s.folder_id))) at(f).outputs.push(r);
  }
  return { groups: [...g.entries()].map(([from, v]) => ({ from, ...v })), skipped };
}

/** SV1 audit: `Select all {n}` while pages are still missing (nothing filters) — the loaded selectable ones + the entries
 *  and outputs not read yet (Select all takes every one of them); with a filter the rest is read first, so the loaded
 *  count stands. SV4: the outputs here are saves (rows), as the set bar now counts them (outSavesOf) */
export function selectAllMissingOf(a: { filtering: boolean; entryTotal: number; entriesLoaded: number; outputTotal: number; outputsLoaded: number } | null): number {
  if (!a || a.filtering) return 0;
  return Math.max(0, a.entryTotal - a.entriesLoaded) + Math.max(0, a.outputTotal - a.outputsLoaded);
}

/** SV3b (B7) → SV4: the grid's count line. Outputs count SAVES (an output's row: a swap ×4 is one output), the files
 *  they show said beside when they differ ("2 outputs (5 files)") — the same unit as the tree, the meta, the Outputs
 *  heading and the set bar. While pages are missing (nothing filters) the server's sizes stand in (entries: one tile
 *  each; outputs: saves), the files said once every output is read. */
export function countTextOf(a: { paged: boolean; entriesShown: number; rowsShown: number; tilesShown: number; entryTotal: number; outputTotal: number; outputsLoaded: number }): string {
  if (!a.paged) return SAVED_COPY.countLine(a.entriesShown, a.rowsShown, a.tilesShown);
  return SAVED_COPY.countLine(a.entryTotal, a.outputTotal, a.outputsLoaded >= a.outputTotal ? a.tilesShown : undefined);
}

/** one output tile as the set counts it: its key, its row (the save), whether it may be picked */
export type OutTile = { key: string; row: string; can: boolean };
/** SV4: the picked outputs in SAVES (rows) — `{n} selected`, `Select all {n}`, Remove / Restore {n} and their toasts —
 *  and the files they show (`files`: Download {n} originals). `hidden` = picked rows with no tile shown; `allN` = the
 *  pickable rows shown. */
export function outSavesOf(sel: ReadonlySet<string>, all: readonly OutTile[], shown: readonly OutTile[]): { rows: string[]; n: number; hidden: number; allN: number; files: number } {
  const shownKeys = new Set(shown.map((t) => t.key));
  const picked = all.filter((t) => t.can && sel.has(t.row));
  const rows: string[] = [];
  const seen = new Set<string>();
  const visible = new Set<string>();
  for (const t of picked) {
    if (!seen.has(t.row)) {
      seen.add(t.row);
      rows.push(t.row);
    }
    if (shownKeys.has(t.key)) visible.add(t.row);
  }
  const allN = new Set(shown.filter((t) => t.can).map((t) => t.row)).size;
  return { rows, n: rows.length, hidden: rows.filter((r) => !visible.has(r)).length, allN, files: picked.length };
}

// ── SD1 (2026-12-14): a drag onto a folder of the pane carries the whole selection, reels and outputs alike ──
/** what a drag carries: entries (a reel, a post, a picture `<id>#<n>`) and output rows (saves) */
export type DragItems = { ids: string[]; outputs: string[] };
export const SAVED_DROP_COPY = {
  /** dropped on the folder where everything already sits: nothing is sent, the selection stays */
  here: (path: string) => `Already in ${path}`,
  undo: "Undo",
  /** the Undo done: back to the one folder, or each to its own */
  movedBack: (paths: readonly string[]) => (paths.length === 1 ? `Moved back to ${paths[0]}` : `Moved back to their ${paths.length} folders`),
  notMovedBack: "Not moved back",
  /** a drop that failed */
  kept: "Your selection is kept.",
} as const;

/** the drag's payload (SavedTree DRAG_TYPE) and back; anything else reads as nothing */
export const dragDataOf = (d: DragItems): string => JSON.stringify(d);
export function readDragData(raw: string): DragItems {
  const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string" && !!v) : []);
  try {
    const d = JSON.parse(raw) as { ids?: unknown; outputs?: unknown } | null;
    return { ids: list(d?.ids), outputs: list(d?.outputs) };
  } catch {
    return { ids: [], outputs: [] };
  }
}

/** what dragging a tile carries: the whole selection when the tile is part of it, else that tile alone */
export function dragItemsOf(tile: { id: string } | { row: string }, set: DragItems): DragItems {
  if ("id" in tile) return set.ids.includes(tile.id) ? { ids: [...set.ids], outputs: [...set.outputs] } : { ids: [tile.id], outputs: [] };
  return set.outputs.includes(tile.row) ? { ids: [...set.ids], outputs: [...set.outputs] } : { ids: [], outputs: [tile.row] };
}

/** a drop on `to`, decided before anything is sent:
 *    here — every item already sits there and nowhere else in this view: nothing to do
 *    gone — none of them has a save in this view any more
 *    save — from All saved: saved there too (the items keep their other folders)
 *    move — from a folder: the set bar's Move to… groups (moveGroupsOf), less the target's own
 *  `skipped` = the dragged ones with no save in this view. */
export type DropPlan =
  | { kind: "here"; skipped: number }
  | { kind: "gone"; skipped: number }
  | { kind: "save"; ids: string[]; outputs: string[]; skipped: number }
  | { kind: "move"; groups: { from: string; ids: string[]; outputs: string[] }[]; skipped: number };
export function dropPlanOf(
  d: DragItems,
  to: string,
  allView: boolean,
  savesOfEntry: (id: string) => readonly SaveAt[] | undefined,
  savesOfRow: (row: string) => readonly SaveAt[] | undefined,
): DropPlan {
  const m = moveGroupsOf(d.ids, d.outputs, savesOfEntry, savesOfRow);
  const skipped = m.skipped.ids.length + m.skipped.outputs.length;
  if (!m.groups.length) return { kind: "gone", skipped };
  if (allView) {
    const there = (ss: readonly SaveAt[] | undefined) => !ss?.length || ss.some((s) => s.folder_id === to);
    if (d.ids.every((id) => there(savesOfEntry(id))) && d.outputs.every((r) => there(savesOfRow(r)))) return { kind: "here", skipped };
    const left = new Set([...m.skipped.ids, ...m.skipped.outputs]);
    return { kind: "save", ids: d.ids.filter((x) => !left.has(x)), outputs: d.outputs.filter((x) => !left.has(x)), skipped };
  }
  const groups = m.groups.filter((g) => g.from !== to);
  return groups.length ? { kind: "move", groups, skipped } : { kind: "here", skipped };
}

// ── FL1: what the Remade filter asks of a tile ──
/** the runs made from an entry, as its tile's ✦ badge counts them: a picture's own, a lone reel's / post's, or a whole
 *  carousel's (`n` null = every slide's) */
export function runsOfEntry(uses: OriginalUses, e: Pick<SavedEntry, "slide" | "item">): { n: number | null; runs: readonly string[] } {
  const n = e.slide !== null ? e.slide : e.item.type === "carousel" && e.item.media.length > 1 ? null : 0;
  // UB1: the post's runs under its other id count too (a reel saved from the Trending tab is also in its profile's library)
  return { n, runs: runsOf(uses, e.item.id, n, postKeyOfItem(e.item)) };
}
/** remade = the tile is marked Done (trendingModel isDoneFor) OR its ✦ badge counts a finished output (`made`, null = not
 *  read, "failed" = could not be read). undefined = the page can't say yet */
export function remadeOf(t: { done: boolean; marksRead: boolean; usesRead: boolean; made: number | null | "failed" }): boolean | undefined {
  if (t.done || (typeof t.made === "number" && t.made > 0)) return true;
  return t.marksRead && t.usesRead && t.made === 0 ? false : undefined;
}

// ── SVS1 (2026-12-16): the folders shown open — one list for the Saved page's pane and the Studio's Saved source ──
/** localStorage: the ids of the open folders (JSON) */
export const SAVED_OPEN_KEY = "rs.saved.open";

// ── SL1 (2026-12-16 — the owner: "we dont know whats where … when u click on the model folder it doesnt actually shwo
// subfolders … the filtering doesnt really work well"): a folder opens on its folders (cards), then what sits in it; a
// filter or a search looks through everything inside; a tile shown outside its own folder says where it is ──

/** the page's reading of an address: the retired Type (Reels / Carousels / Outputs) becomes Kind + From, and the retired
 *  Character filter (a hidden "saved for" tag that ignored the folders) filters nothing — the folder pane picks her */
export function pageUrlOf(u: SavedUrl): SavedUrl {
  const base = u.more ?? MORE_NONE;
  const fromType: Partial<SavedMore> =
    u.type === "reel" ? { kind: base.kind ?? "video", from: base.from ?? "trending" } : u.type === "carousel" ? { kind: base.kind ?? "photo", from: base.from ?? "trending" } : u.type === "output" ? { from: base.from ?? "ours" } : {};
  const more = { ...base, ...fromType };
  return { ...u, type: null, character: null, ...(moreCount(more) ? { more } : { more: undefined }) };
}

/** the kind a popover filter keeps on its own (Remade → Trending; Content Tracker or Made by a person → our outputs) */
const sideOf = (m: SavedMore): SavedFrom | null =>
  m.remade ? "trending" : m.ct || (m.by === "made" && m.who.length > 0) ? "ours" : null;

/** SL1: From's partners — a popover filter that keeps one kind sets From to it, and From set to the other kind (or All)
 *  clears it, so the row always says which kinds the grid holds. That filter turned off again (Everyone, Any, Clear)
 *  gives From back to All. `patch` = what the person changed */
export function withFromOf(m: SavedMore, patch: Partial<SavedMore>): SavedMore {
  const n = { ...m, ...patch };
  if ("from" in patch) {
    // From picked: what keeps the other kind goes
    if (n.from !== "trending") Object.assign(n, { remade: null, with: null });
    if (n.from !== "ours") Object.assign(n, { ct: null, ...(n.by === "made" ? { who: [] } : {}) });
    return n;
  }
  if (n.remade) return { ...n, from: "trending", ct: null, ...(n.by === "made" ? { who: [] } : {}) };
  if (sideOf(n) === "ours") return { ...n, from: "ours", remade: null, with: null };
  const was = sideOf(m);
  return was && n.from === was ? { ...n, from: null } : n;
}

/** the top folder a folder sits in (itself at the top) — its character (CF1), or null for a free folder */
export function herOfFolder(tree: readonly SavedFolderNode[], id: string | null): string | null {
  if (!id) return null;
  const top = ancestorsOf(tree, id)[0] ?? id;
  return tree.find((n) => n.id === top)?.character_id ?? null;
}

/** a folder card's pictures: the newest `n` saves inside it (both kinds, by the save's day), each its tile's still */
export function previewStillsOf(a: { entries: readonly SavedEntry[]; outputs: readonly SavedOutput[] }, stillOfEntry: (e: SavedEntry) => string | null, stillOfOutput: (o: SavedOutput) => string | null, n = 4): string[] {
  const all = [...a.entries.map((e) => ({ at: e.saved_at, still: () => stillOfEntry(e) })), ...a.outputs.map((o) => ({ at: o.saved_at, still: () => stillOfOutput(o) }))];
  all.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
  const out: string[] = [];
  for (const x of all) {
    if (out.length >= n) break;
    const s = x.still();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

// ── RV1 (2027-01-02): Recently saved — everything in one list, newest first, day by day ──
/** what the view sorts: when it was saved (the save the tile signs) and its shelf's kind */
export type RecentItem = { at: string | null | undefined; shelf: UploadClass };
/** a day's items of one kind, newest first */
export type RecentBlock<T> = { shelf: UploadClass; items: T[] };
/** one local day (`day` = its midnight, ms) */
export type RecentDay<T> = { day: number; blocks: RecentBlock<T>[] };
const savedMs = (x: { at: string | null | undefined }): number => (x.at && Date.parse(x.at)) || 0;
/** the days, the newest first; in a day one block per kind (each kind has its own tiles), the kind of the day's newest
 *  save first, so what was just saved is always on top. Saved at the same moment: as given */
export function recentDaysOf<T extends RecentItem>(items: readonly T[]): RecentDay<T>[] {
  const days: RecentDay<T>[] = [];
  for (const x of [...items].sort((a, b) => savedMs(b) - savedMs(a))) {
    const day = dayStartOf(savedMs(x));
    let d = days.at(-1);
    if (d?.day !== day) days.push((d = { day, blocks: [] }));
    const b = d.blocks.find((y) => y.shelf === x.shelf);
    if (b) b.items.push(x);
    else d.blocks.push({ shelf: x.shelf, items: [x] });
  }
  return days;
}
/** while pages are missing: the time the list is complete down to — the reels and the outputs are paged side by side, and
 *  one may reach further back than the other; what is older waits for the next page (-Infinity = everything is in) */
export function recentFloorOf(a: Pick<SavedPageAnswer, "entries" | "outputs" | "offset" | "limit" | "entry_total" | "output_total"> | null): number {
  if (!a) return -Infinity;
  const floor = (xs: readonly { saved_at: string }[], total: number) => (total > a.offset + a.limit && xs.length ? Math.min(...xs.map((x) => Date.parse(x.saved_at) || 0)) : -Infinity);
  return Math.max(floor(a.entries, a.entry_total), floor(a.outputs ?? [], a.output_total));
}
/** the items at or after that time */
export const sinceFloor = <T extends RecentItem>(items: readonly T[], floor: number): T[] => (floor === -Infinity ? [...items] : items.filter((x) => savedMs(x) >= floor));
