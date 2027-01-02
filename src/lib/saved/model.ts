// Saved — the user's own folders of agency reels (docs/SAVED.md). PURE and CLIENT-SAFE: the page, the routes, the
// store, the MCP tools and scripts/saved-golden.mts all read it.
// A save is a POINTER (saved_items) to a trending_items row — never a copy of a file; removing one deletes the pointer.
//   the tree      buildTree(rows, counts) → nested nodes with `own` (the folder's pointers) and `total` (its subtree's
//                 distinct reels); depth ≤ MAX_DEPTH (4 levels) — enforced here, in code (the migration leaves it free)
//   names         checkFolderName: trimmed, 1–80, never "/" (the path separator); unique among siblings, case aside
//   paths         splitPath("Anna/walking reels") → the names; findByPath → the folder, or how far it got (the MCP
//                 creates the rest)
//   the list      groupSaves → one entry per reel (its saves in scope, newest first); filterEntries / sortEntries;
//                 the pages (windowedList, savedOrder / savedOutputOrder, leanMedia, appendSavedPage)
//   the filters   FL1: the Filters popover's five (SavedMore: person, output kind, Content Tracker, remade, save date) —
//                 read against what the page knows (SavedFacts), ANDed with Type / Character / search. SL1
//                 (2026-12-16): Kind (Videos / Photos) asks reels and outputs alike, From (Trending / ours) picks one kind
//   the URL       /saved?folder=<id>&type=&character=&sort=&q= + FL1's by, who, kind, ct, remade, with, when + SL1's from
//                 (readSavedUrl / savedSearch)
//   the bodies    the routes' validation (read*Body) — the words a refusal says
// A save may also point at one of the user's OWN outputs (saved_items.generation_id; item_id null). The tree counts
// distinct TARGETS (a reel or an output, two key spaces), the list answers the outputs beside the reels (groupOutputs /
// filterOutputs / sortOutputs), the bodies take generation_ids beside ids. An output in Trash is left out of every
// folder (its pointer kept).
// A pointer may name ONE PICTURE of a post (saved_items.media_index; 0-based, -1 = the whole post). Its ADDRESS everywhere
// the user / the agent sees it is `<post id>#<n>`, n 1-BASED (pictureRef ↔ readPictureRef — the one mapping). The tree
// counts (post, picture) as a target (`p:<id>:<index>`), the list groups by it (SavedEntry.slide), the bodies take
// `<id>#<n>` in the same `ids` list.
// SV2a (2026-12-05 — Daniel: "store the file itself"): a picture pointer may carry its OWN stored copy of the picture
// (saved_items.file — `SavedFile`, own storage only, `savedFileOf` checks it). The list's picture entry carries it
// (`SavedEntry.file`), and an entry with a file stays when its post no longer has that picture; `entryMedia` = what to
// show (the pinned file first, else media[slide]).
// The list comes in PAGES (readListQuery's `offset` + `limit`, LIST_PAGE by default) — `windowedList` names the reads
// whose window the pointers alone decide (`savedOrder` / `savedOutputOrder` — the "saved" order before any item is read),
// `leanMedia` the media fields a list entry carries, `appendSavedPage` how the page joins the next page to the loaded ones.

import { NOTE_MAX, readNote } from "@/lib/saved/note";
import type { TrendingItem, TrendingMedia } from "@/lib/trending/types";
import { orderIds } from "@/lib/trending/order";
import { inWindow, readDateWindow, type DateWindow } from "@/lib/filters/dateWindow";
import { pickedPerson, readPeopleIds, type PersonRow } from "@/lib/filters/people";
import { isVideoJob, rowToJob, type GenRow } from "@/lib/jobs";
import { lengthOf } from "@/components/feed/jobsView";
import { isOwnStorageUrl } from "@/lib/media";
import { mediaFamilyOf, typeOfExt } from "@/lib/mediaTypes";
import { outputClassOf, type UploadClass, type UploadSets } from "@/lib/saved/upload";

// ── the words ──
/** UA1: a folder card's three counts — generated (outputs that are neither still Imported nor counted as Originals),
 *  imported, originals (the Trending saves + the uploads counted as Originals) */
function cardCounts(total: number, outputs: number, imported: number, upOriginals: number): { gen: number; imported: number; orig: number } {
  const imp = Math.max(0, Math.min(imported, outputs));
  const upo = Math.max(0, Math.min(upOriginals, outputs - imp));
  return { gen: Math.max(0, outputs - imp - upo), imported: imp, orig: Math.max(0, total - outputs + upo) };
}

export const SAVED_COPY = {
  title: "Saved",
  /** SV3: the count's place while a sort's order is not here yet (the grid shows its skeleton) */
  loading: "Loading…",
  /** "{n} saved in {m} folders" as soon as an output is in it — SV3b (B7): the tree counts SAVES (an output's save = its
   *  row: a swap ×4 is ONE save, four tiles), so it never says "outputs"; reels alone → "12 reels in 3 folders" */
  meta: (reels: number, folders: number, outputs = 0) =>
    `${outputs > 0 ? `${(reels + outputs).toLocaleString("en-US")} saved` : kindWords(reels, "reel")} in ${folders.toLocaleString("en-US")} ${folders === 1 ? "folder" : "folders"}`,
  /** the grid's count line — `{r} reels · {o} outputs`; one kind alone → that one. SV4: `outputs` counts SAVES (an
   *  output's row: a swap ×4 is one output); `files` = the tiles they show, said when it differs ("2 outputs (5 files)") —
   *  left out while not every output is read */
  countLine: (reels: number, outputs: number, files?: number) => {
    const o = outputsWords(outputs, files);
    return reels > 0 && outputs > 0 ? `${kindWords(reels, "reel")} · ${o}` : outputs > 0 ? o : kindWords(reels, "reel");
  },
  /** SV4: "2 outputs" · "2 outputs (5 files)" — saves, then the files they show when the two differ */
  outputsN: (outputs: number, files?: number) => outputsWords(outputs, files),
  /** SV3b (B7): a folder's count (the tree's, All saved's) on hover — what it counts */
  countTip: (n: number) => `${n.toLocaleString("en-US")} saved — an output with several pictures is one save`,
  /** the Outputs block's heading (`Outputs · {n}`) and the Type filter's third choice */
  outputsHead: "Outputs",
  /** SV4: the heading's number — the outputs (saves), then the files they show when the two differ: `2 (5 files)` */
  outputsHeadN: (outputs: number, files: number) => `${outputs.toLocaleString("en-US")}${files !== outputs ? ` (${kindWords(files, "file")})` : ""}`,
  /** SV4: the hover on a number that names outputs and files */
  filesTip: "An output with several pictures is one output (one save) — each picture is one of its files",
  /** SV4: the set bar's `{n} selected` hover — the kinds, then the files when they differ ("1 reel and 1 output · 5 files") */
  setTitle: (words: string, saves: number, files: number) => (files !== saves ? `${words} · ${kindWords(files, "file")}` : words),
  /** SV4: Saved's `Download {n} originals` hover — it counts files, the bar's other numbers count saves */
  downloadTip: "Downloads the selected originals as a zip — every file of an output with several pictures, so this number can be higher than the selection's.",
  typeOutputs: "Outputs",
  allSaved: "All saved",
  newFolder: "+ New folder",
  newFolderPlain: "New folder",
  newFolderField: "Folder name",
  newSubfolder: "New subfolder",
  rename: "Rename",
  moveTo: "Move to…",
  delete: "Delete",
  /** EF1: the folder menu's Empty folder… — every save in it and its subfolders leaves Saved, the folders stay */
  empty: "Empty folder…",
  emptyGo: "Empty folder",
  emptyNothing: "Nothing in this folder to take out",
  folderMenu: (name: string) => `${name} · folder actions`,
  topLevel: "Top level",
  includeSub: "Include subfolders",
  includeSubTip: "Show the reels of the subfolders too",
  sort: "Sort",
  sortSaved: "Saved newest",
  sortPosted: "Posted newest",
  sortLength: "Length",
  sortSavedTip: "Last saved first",
  // RV1 (2027-01-02, the owner: "filter by recent action or like recently saved"): one list of everything saved, newest
  // first, day by day — in a folder with everything inside it
  recent: "Recently saved",
  recentTip: "Everything saved here, newest first, day by day. In a folder: with everything inside it",
  recentInside: (name: string) => `Everything saved in ${name} and its folders, newest first. A tile's Saved tag shows where it is.`,
  sortPostedTip: "Newest posted on the network first",
  sortLengthTip: "Longest videos first",
  searchPlaceholder: "Handle, caption or note",
  search: "Search",
  emptyAll: "Save reels from Trending Hub into folders of your own. Nothing is copied twice.",
  emptyFolder: "Nothing in this folder yet.",
  // FL1: the Filters popover
  filterPerson: [["saved", "Saved by"], ["made", "Made by"]] as const,
  filterOutputs: [["photo", "Photos"], ["video", "Videos"]] as const,
  filterCt: "Content Tracker",
  filterCtOpts: [["sent", "Sent"], ["unsent", "Not sent yet"]] as const,
  filterRemade: "Remade",
  filterRemadeHint: "Reels and carousels we already made with one of our characters",
  filterRemadeOpts: [["no", "Not remade yet"], ["yes", "Already remade"]] as const,
  filterWith: "With",
  filterAnyCharacter: "Any character",
  filterDate: "Saved",
  // SL1 (2026-12-16 — the owner: "we dont know whats where … the filtering doesnt really work well"): the row's Kind and
  // From, a folder's folders as cards, and where an item sits when a view shows more than one folder
  kind: "Kind",
  kindOpts: [["all", "All"], ["video", "Videos"], ["photo", "Photos"]] as const,
  kindTip: "Videos = reels and our video outputs; Photos = posts, pictures and our picture outputs",
  from: "From",
  // SL6 (the owner 12-17: "clearly able to distinguish between generated content and content that needs to be copied or
  // is imported or saved from trending"): From = Generated (made in the app) · Originals (saved from Trending + uploaded);
  // SL7 (12-21, "filter through generated and through original saved content"): "To copy" is now "Originals";
  // the keys stay "ours" / "trending" (old links). UA1 (12-21, "uploads should count as uploads/imported unless we move
  // it to other"): Imported = the files uploaded, a fourth choice (key "uploads") — until one is counted as Generated or
  // as an Original (lib/saved/upload.ts uploadClassOf)
  fromOpts: [["all", "All"], ["ours", "Generated"], ["trending", "Originals"], ["uploads", "Imported"]] as const,
  fromTip: "Generated = made in the app; Originals = reels, posts and pictures saved from Trending; Imported = files you uploaded (right-click one to count it as Generated or Original)",
  /** a popover filter that keeps one kind: its section's note (picking it switches From) */
  onlyTrending: "Trending saves only",
  onlyOurs: "Generated only",
  /** SL6: a folder's shelves — what we made on top, the originals under it; UA1: the files uploaded between them */
  genHead: "Generated",
  copyHead: "Originals",
  importHead: "Imported",
  genTip: "Made in the app (and uploaded files counted as Generated)",
  copyTip: "Saved from Trending (and uploaded files counted as Originals)",
  importTip: "Files you uploaded. Right-click one (or open it) to count it as Generated or Original",
  /** SL6: the pane's row of every generation, wherever it is filed (All saved, From = Generated) */
  allGenerated: "All generations",
  allGeneratedTip: "Every generation saved in any folder (an uploaded file only once it counts as Generated)",
  /** SL6: an output tile's foot tag — who made it (a spark), or who uploaded it (an arrow) */
  madeTag: "Generated",
  madeTip: (who: string) => `Generated by ${who}`,
  uploadTag: "Uploaded",
  uploadTip: (who: string) => `Uploaded by ${who}`,
  foldersHead: "Folders",
  /** the items saved in the open folder itself, under its folders' cards */
  hereHead: (name: string) => `In ${name} itself`,
  /** a folder card's count: what is inside it, its subfolders too */
  // SL6: generated first, then originals (Trending saves). UA1: the uploads still Imported between them (`imported` of
  // the outputs), an upload counted as an Original among the originals (`upOriginals` of the outputs)
  cardWords: (total: number, outputs: number, imported = 0, upOriginals = 0) => {
    const c = cardCounts(total, outputs, imported, upOriginals);
    const parts = [c.gen ? `${c.gen.toLocaleString("en-US")} generated` : "", c.imported ? `${c.imported.toLocaleString("en-US")} imported` : "", c.orig ? `${c.orig.toLocaleString("en-US")} ${c.orig === 1 ? "original" : "originals"}` : ""].filter(Boolean);
    return parts.length ? parts.join(" · ") : "0 originals";
  },
  cardTip: (total: number, outputs: number, imported = 0, upOriginals = 0) => {
    const c = cardCounts(total, outputs, imported, upOriginals);
    return `${total.toLocaleString("en-US")} saved inside — ${c.gen.toLocaleString("en-US")} generated, ${c.imported ? `${c.imported.toLocaleString("en-US")} imported, ` : ""}${c.orig.toLocaleString("en-US")} ${c.orig === 1 ? "original" : "originals"}`;
  },
  /** the header's line in a folder: everything inside it, its folders */
  insideMeta: (n: number, folders: number) => `${n.toLocaleString("en-US")} saved inside${folders ? ` · ${folders.toLocaleString("en-US")} ${folders === 1 ? "folder" : "folders"}` : ""}`,
  searchInside: "Search inside this folder",
  /** a filter or a search in a folder looks through everything inside it */
  everyInside: (name: string) => `Everything inside ${name} and its folders that matches. A tile's Saved tag shows where it is.`,
  // SL5 (the owner 12-16: "instead of where it's saved, show who saved it … if you click on that button, it will show
  // where it's saved"): the tile's saved tag = who saved it; a press lists where (components/saved/SavedWhere.tsx)
  /** the tag's words when no name is known (one person on the account, or a save made before saves were signed) */
  savedTag: "Saved",
  /** the tag's hover, under who saved it */
  whereTip: "Click to see where it is saved",
  whereHead: "Saved in",
  whereReading: "Reading…",
  whereOpen: (path: string) => `Open ${path}`,
  whereNone: "In no folder you can open",
  /** items a filter cannot answer yet (their runs, their Content Tracker state, what was made from them) */
  notChecked: (n: number) => `${n.toLocaleString("en-US")} not checked yet`,
  emptyFilter: "Nothing matches",
  checking: "Checking…",
  setup: "Saved is being set up",
  setupDetail: "The Saved tables are not on this server yet — try again in a little while.",
  // Save to… (Trending + Saved)
  saveTo: "Save to…",
  saveToTip: "Save this reel into one of your folders — a pointer, nothing is copied",
  /** the Feed's / Made with's lightbox row on an output */
  saveToTipOutput: "Save this output into one of your folders — a pointer, nothing is copied",
  save: "Save",
  moveHere: "Move here",
  pickerTitle: "Save to",
  pickerMoveTitle: "Move to",
  pickerSearch: "Find a folder",
  already: "Already here",
  savedTo: (path: string) => `Saved to ${path}`,
  /** the Feed's set bar after a save */
  savedN: (n: number, path: string) => `Saved ${n.toLocaleString("en-US")} to ${path}`,
  movedTo: (path: string) => `Moved to ${path}`,
  open: "Open",
  // the Saved context
  inFolder: "In",
  removeFromFolder: "Remove from folder",
  removeFromSaved: "Remove from Saved",
  remove: "Remove",
  /** the set bar's Download (the count is in `{n} selected`; Zipping… and the tip: TRASH_COPY's) */
  download: "Download",
  /** SV4: `n` = the saves removed (an output with several pictures is one) — the Remove button's unit */
  removed: (n: number) => `${n.toLocaleString("en-US")} removed`,
  savedMark: (n: number) => (n > 1 ? `Saved in ${n} folders` : "Saved"),
  /** `n` = the folder's saves (both kinds); `outputs` = how many of them are outputs */
  deleteConfirm: (name: string, n: number, outputs = 0) =>
    n > 0 && outputs > 0
      ? `Delete “${name}”? Its ${n.toLocaleString("en-US")} ${n === 1 ? "save leaves" : "saves leave"} Saved — nothing is deleted (reels stay on Trending Hub, outputs in the Feed).`
      : n > 0
        ? `Delete “${name}”? Its ${n.toLocaleString("en-US")} saved ${n === 1 ? "reel leaves" : "reels leave"} Saved — ${n === 1 ? "the reel stays" : "the reels stay"} on Trending Hub.`
        : `Delete “${name}”?`,
  /** EF1: `n` = the folder's saves with its subfolders' (the pane's count); `outputs` = how many of them are outputs */
  emptyConfirm: (name: string, n: number, outputs = 0) =>
    `Empty “${name}”? ${n === 1 ? "Its 1 save leaves" : `All ${n.toLocaleString("en-US")} saves in it leave`} Saved, subfolders included — the folders stay. Nothing is deleted: ${
      outputs > 0 ? (outputs < n ? "reels stay on Trending Hub, outputs in All generations" : `${outputs === 1 ? "the output stays" : "the outputs stay"} in All generations`) : n === 1 ? "the reel stays on Trending Hub" : "the reels stay on Trending Hub"
    }. Trash keeps it 30 days.`,
  dragHint: "Drag a reel onto a folder to move it",
  // the picker's switch on a post's slide (the Type filter's seg look) and a picture entry's Info row
  pictureSwitch: "What to save",
  thisPicture: "This picture",
  wholePost: "Whole post",
  pictureRow: "Picture",
  /** "2 of 7 in the post" — `n` 1-based */
  pictureOf: (n: number, of: number) => `${n} of ${of} in the post`,
} as const;

/** the route / tool refusals (the agent reads them too — each says what to give instead) */
export const SAVED_ERR = {
  noName: "A folder needs a name.",
  slash: 'A folder name can\'t hold "/" (it separates the folders of a path).',
  long: (max: number) => `A folder name is at most ${max} characters.`,
  clash: (name: string) => `There is already a folder “${name}” there.`,
  depth: (max: number) => `Folders go ${max} levels deep at most.`,
  intoItself: "A folder can't move into itself or one of its subfolders.",
  noFolder: "No such folder in your Saved (list_saved_folders has yours).",
  /** `outputs` = the saved outputs among them */
  notEmpty: (n: number, outputs = 0) =>
    outputs > 0
      ? `That folder holds ${n > outputs ? `${n - outputs} saved ${n - outputs === 1 ? "reel" : "reels"} and ` : ""}${outputs} saved ${outputs === 1 ? "output" : "outputs"} — remove them first, or delete with force (only the saves go; nothing is deleted).`
      : `That folder holds ${n} saved ${n === 1 ? "reel" : "reels"} — remove them first, or delete with force (the reels stay on Trending).`,
  badIds: (max: number) => `ids: 1–${max} trending item ids (as list_trending / get_trending_item give them), or "<id>#<n>" for picture n of a post.`,
  /** a picture named before its migration is applied (the routes answer 503 { setup: true }; a whole post saves as before) */
  picturesMissing: "Saved pictures are being set up — the migration is not applied yet",
  badGenIds: (max: number) => `generation_ids: 1–${max} of your job ids (uuids, as list_feed / list_jobs give them).`,
  noTargets: "Send ids (trending reels), generation_ids (your outputs), or both.",
  badCharacter: "character_id is one of your characters' ids.",
  noteLong: (max: number) => `A note is at most ${max} characters.`,
  /** SN1: the save a note was for is gone (removed or in Trash) */
  noSave: "That save is no longer there. Reload and try again.",
  badBody: (shape: string) => `Send ${shape}.`,
  sameFolder: "From and to are the same folder.",
  /** CF1: a character's folder stays at the top level while she is there (its subfolders are free) */
  herFolderTop: (name: string) => `“${name}” is a character's folder: it stays at the top level.`,
  /** SV3a (A4): this move closed a loop with another move made at the same time — it was undone */
  moveLoop: "Another move changed these folders at the same time, so this one was undone. Reload and try again.",
  herFolderDelete: (name: string) => `“${name}” is a character's folder: it is kept while the character is there (delete or empty its subfolders instead).`,
  missing: "Saved is being set up on this server (the saved_folders / saved_items tables are not there yet).",
} as const;

// ── shapes ──
export const MAX_DEPTH = 4;
export const NAME_MAX = 80;
export { NOTE_MAX };
export const MAX_IDS = 200;
/** a path as the page shows it: "Anna / walking reels"; as the MCP takes it: "Anna/walking reels" */
export const PATH_SHOWN = " / ";

/** `character_id` (CF1, 2026-12-03) = the character a top-level folder belongs to — her folder (null / absent = a free one) */
export type SavedFolderRow = { id: string; parent_id: string | null; name: string; sort: number; created_at: string; updated_at?: string; character_id?: string | null };
export type SavedFolderNode = {
  id: string;
  parent_id: string | null;
  name: string;
  sort: number;
  /** CF1: the character whose folder this is (top level only); null = a free folder */
  character_id: string | null;
  /** 1 = a top-level folder … MAX_DEPTH */
  level: number;
  path: string;
  /** the folder's own pointers */
  own: number;
  /** the distinct targets (reels and outputs) in the folder and its subfolders */
  total: number;
  /** how many of `total` are outputs */
  outputs: number;
  /** UA1: how many of `outputs` are uploaded files still Imported (neither Generated nor Originals); absent = not counted */
  imported?: number;
  /** UA1: how many of `outputs` are uploaded files counted as Originals; absent = none */
  upOriginals?: number;
  children: SavedFolderNode[];
};
/** a pointer: to a trending reel (item_id) OR to one of the user's own outputs (generation_id); exactly one is set.
*  `media_index` = the picture of the post it names (0-based; -1 = the whole post / a reel / an output) */
export type SaveRow = { id: string; folder_id: string; item_id: string | null; generation_id: string | null; media_index: number; character_id: string | null; note: string | null; sort: number; created_at: string; saved_by?: string | null; file?: SavedFile | null };
/** SV1 (2026-12-14): the Trending Hub's sorts among the saves — by the numbers the tile shows (sortEntries) */
export type SavedRankSort = "trending_now" | "trending" | "views" | "likes";
/** RV1: "recent" = the "saved" order drawn as one list, day by day (Recently saved, its own button beside the menu); a
 *  folder is read with everything inside it */
export type SavedSort = "saved" | "recent" | SavedRankSort | "posted" | "length";
/** the sorts in the saves' own order, the newest first */
const bySaved = (s: SavedSort): boolean => s === "saved" || s === "recent";
/** the menu's order; the first is the default (never in the URL) */
export const SORTS: readonly SavedSort[] = ["saved", "trending_now", "trending", "views", "likes", "posted", "length"];
/** SV3: the whole order of a ranked view: the entries' ids (entryIdOf) and the outputs' row ids. `viral` = each entry's
 *  multiplier (beside `entries`; null = none) under the two Trending sorts, which rank on it. `partial` (SV4) = some
 *  multipliers could not be read: the order is not the final one, the reader asks again once */
export type SavedRank = { entries: string[]; outputs: string[]; viral?: (number | null)[]; partial?: true };
export const isRankSort = (s: SavedSort): s is SavedRankSort => s === "trending_now" || s === "trending" || s === "views" || s === "likes";
/** "output" = the user's own outputs only (Reels / Carousels leave them out) */
export type SavedType = "reel" | "carousel" | "output";
export type SavedFilters = { type: SavedType | null; character: string | null; sort: SavedSort; q: string };
export const SAVED_DEFAULTS: SavedFilters = { type: null, character: null, sort: "saved", q: "" };

// ── FL1 (2026-12-14): the Filters popover ──
export type OutputKind = "photo" | "video";
/** the popover's filters; each combines (AND) with the others and with SavedFilters. `by` + `who`: whose saves, or whose
 *  generations (none = no filter; one person at most once usableMore has read it, an old address may name several). `with` = the character Remade is asked for (null = any) */
export type SavedMore = { by: "saved" | "made"; who: readonly string[]; kind: OutputKind | null; from: SavedFrom | null; ct: "sent" | "unsent" | null; remade: "yes" | "no" | null; with: string | null; when: DateWindow | null };
/** SL1 (2026-12-16): where a save came from — a reel / post / picture of the Trending Hub, or one of our own outputs;
 *  UA1 (12-21): "uploads" = a file uploaded into Saved, still Imported */
export type SavedFrom = "trending" | "ours" | "uploads";
/** UA1: an output's From — made in the app (or an upload counted as Generated), an upload counted as an Original, an
 *  upload still Imported */
const FROM_OF_CLASS: Record<UploadClass, SavedFrom> = { generated: "ours", original: "trending", imported: "uploads" };
export const outputFromOf = (row: Parameters<typeof outputClassOf>[0]): SavedFrom => FROM_OF_CLASS[outputClassOf(row)];
export const MORE_NONE: SavedMore = { by: "saved", who: [], kind: null, from: null, ct: null, remade: null, with: null, when: null };
/** how many of the popover's filters are on (the button's count) */
export const moreCount = (m: SavedMore | null | undefined): number => (m ? [m.who.length > 0, m.kind, m.from, m.ct, m.remade, m.when].filter(Boolean).length : 0);
/** SL1: the popover's own filters (Person, Content Tracker, Remade, Saved) — Kind and From sit in the row */
export const popoverCount = (m: SavedMore | null | undefined): number => (m ? [m.who.length > 0, m.ct, m.remade, m.when].filter(Boolean).length : 0);
/** the filters this account can use: one person, with a row in the list (`people`, empty outside team mode), no Content
 *  Tracker one when it isn't connected — the rest of a URL filters nothing (nothing on screen would undo it) */
export function usableMore(m: SavedMore, on: { people: readonly PersonRow[]; ct: boolean }): SavedMore {
  const who = pickedPerson(m.who, on.people);
  return { ...m, who: who ? [who] : [], ct: on.ct ? m.ct : null };
}
/** what the page knows and the filters ask; undefined = not read yet (the item is left out, and counted: keepPassing) */
export type SavedFacts = {
  now: number;
  /** an output row's maker (an actor id; null = not recorded) */
  makerOf: (rowId: string) => string | null | undefined;
  /** an entry remade for SavedMore.with — marked Done, or with a finished output (savedView remadeOf) */
  remadeOf: (entryId: string) => boolean | undefined;
};
export type SavedMoreCtx = { more: SavedMore; facts: SavedFacts };
type SaveWho = Pick<SaveRef, "saved_by" | "saved_at">;
/** one save that answers both the person (Saved by) and the date */
const saveMatches = (s: SaveWho, { more, facts }: SavedMoreCtx): boolean =>
  (more.by !== "saved" || !more.who.length || (!!s.saved_by && more.who.includes(s.saved_by))) && inWindow(s.saved_at, more.when, facts.now);
/** the save a tile and its opened item sign ("Saved by X · 4 Nov"): the newest one the filters keep, else the newest */
export const signedSaveOf = <S extends SaveWho>(saves: readonly S[], ctx: SavedMoreCtx | null): S | undefined => (ctx && saves.find((s) => saveMatches(s, ctx))) ?? saves[0];
/** SL1: what an entry shows — a reel (or a video slide) is a video, a post or a picture a photo (its own file first,
 *  then the slide, then the post's first) */
export const entryKindOf = (e: Pick<SavedEntry, "item" | "slide" | "file">): OutputKind => (entryMedia(e)?.kind === "video" ? "video" : "photo");
/** does a reel / post / picture pass? SL1: Kind (Videos / Photos) asks both kinds; From "ours", Made by and Content
 *  Tracker keep outputs only (the page switches From with them, so nothing leaves unsaid) */
export function entryPasses(e: SavedEntry, ctx: SavedMoreCtx): boolean | undefined {
  const m = ctx.more;
  if (m.from === "ours" || m.from === "uploads" || m.ct || (m.by === "made" && m.who.length)) return false;
  if (m.kind && entryKindOf(e) !== m.kind) return false;
  if (!e.saves.some((s) => saveMatches(s, ctx))) return false;
  if (!m.remade) return true;
  const made = ctx.facts.remadeOf(entryIdOf(e));
  return made === undefined ? undefined : made === (m.remade === "yes");
}
/** does an output pass? Remade is about what was saved from Trending. The Content Tracker is asked per TILE (ctPasses:
 *  each picture of a swap ×4 has its own mark) */
export function outputPasses(o: SavedOutput, ctx: SavedMoreCtx): boolean | undefined {
  const m = ctx.more;
  if (m.remade) return false;
  // SL6 + UA1: an uploaded file is Imported (From "uploads") until it is counted as Generated ("ours") or an Original
  // ("trending"); a row made in the app is Generated
  if (m.from && outputFromOf(o.row) !== m.from) return false;
  if (m.kind && isVideoJob(rowToJob(o.row)) !== (m.kind === "video")) return false;
  if (!o.saves.some((s) => saveMatches(s, ctx))) return false;
  if (m.by !== "made" || !m.who.length) return true;
  const by = ctx.facts.makerOf(o.row.id);
  return by === undefined ? undefined : !!by && m.who.includes(by);
}
/** the Content Tracker filter on one tile, from its mark: there or on its way = sent; no mark or a failed send = not sent
 *  yet (it still has to go). `state` undefined = not read yet */
export function ctPasses(want: SavedMore["ct"], state: "done" | "sending" | "failed" | null | undefined): boolean | undefined {
  if (!want) return true;
  if (state === undefined) return undefined;
  return (state === "done" || state === "sending") === (want === "sent");
}

/** the items a filter keeps, and how many could not be answered yet (never shown as if they passed or failed) */
export function keepPassing<T>(xs: readonly T[], pass: (x: T) => boolean | undefined): { kept: T[]; unread: number } {
  const kept: T[] = [];
  let unread = 0;
  for (const x of xs) {
    const p = pass(x);
    if (p) kept.push(x);
    else if (p === undefined) unread++;
  }
  return { kept, unread };
}

/** one save of an entry, as the page and the tools read it. `saved_by` = the person who saved it (present only when it
*  was read — the Saved route reads it; null = saved before team accounts) */
export type SaveRef = { id: string; folder_id: string; folder: string; character_id: string | null; note: string | null; saved_at: string; saved_by?: string | null };
/** a pointer's SaveRef (saved_by carried only when the row was read with it — the MCP's answers stay as they were) */
const saveRefOf = (s: SaveRow, folders: readonly SavedFolderRow[]): SaveRef => ({
  id: s.id,
  folder_id: s.folder_id,
  folder: pathOf(folders, s.folder_id),
  character_id: s.character_id,
  note: s.note,
  saved_at: s.created_at,
  ...(s.saved_by !== undefined ? { saved_by: s.saved_by ?? null } : {}),
});
/** one reel of a Saved list: the trending item (Done per character, our copies, the chips — as on Trending) + its saves
 *  in scope, newest first. `slide` = the picture of the post the entry is (0-based — media[slide]); null = the whole
 *  post / a reel. A post and one of its pictures are two entries. */
export type SavedEntry = { item: TrendingItem; slide: number | null; saves: SaveRef[]; saved_at: string; file?: SavedEntryFile };

// ── SV2a: a picture's own stored file (saved_items.file) ──
/** the column as written: the save's own copy of its picture — OUR storage only (`url`, `poster_url`). `key` = the
 *  bucket key, `content_type` the stored type, `src` = the address it was copied from (no query string — the agency's, or since SV2c a shared object on our storage) */
export type SavedFile = { url: string; poster_url?: string | null; key?: string; content_type?: string; src?: string };
/** a picture entry's file as the list answers it */
export type SavedEntryFile = { url: string; poster_url: string | null; kind: "image" | "video" };
/** what an entry shows: its pinned file, else its post's media[slide] (a whole post: media[0]) */
export type EntryMediaShown = { url: string; poster_url: string | null; kind: "image" | "video" };
const str = (v: unknown, max = 2048): string | undefined => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined);
/** a saved_items.file value → the file, or null (not an object, or its url is not on OUR storage). A poster that is not
 *  ours is dropped (never shown). Pure. */
export function savedFileOf(v: unknown): SavedFile | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!isOwnStorageUrl(o.url)) return null;
  const key = str(o.key, 1024);
  const type = str(o.content_type, 200);
  const src = str(o.src);
  return {
    url: o.url,
    ...(isOwnStorageUrl(o.poster_url) ? { poster_url: o.poster_url } : {}),
    ...(key ? { key } : {}),
    ...(type ? { content_type: type } : {}),
    ...(src ? { src } : {}),
  };
}
/** a file's kind: its stored type's family (mediaTypes), else its extension's, else a picture. Pure. */
export function savedFileKind(f: Pick<SavedFile, "url" | "content_type">): "image" | "video" {
  const ext = f.url.split(/[?#]/)[0].split("/").pop()?.split(".").pop();
  return (mediaFamilyOf(f.content_type) ?? mediaFamilyOf(typeOfExt(ext))) === "video" ? "video" : "image";
}
/** the list's view of a pinned file (null = none, or not ours) */
export function entryFileOf(v: unknown): SavedEntryFile | null {
  const f = savedFileOf(v);
  return f ? { url: f.url, poster_url: f.poster_url ?? null, kind: savedFileKind(f) } : null;
}
/** an already-shaped SavedEntryFile on our storage (the list's) */
const isEntryFile = (v: unknown): v is SavedEntryFile => {
  const o = v as SavedEntryFile | null;
  return !!o && typeof o === "object" && isOwnStorageUrl(o.url) && (o.kind === "image" || o.kind === "video") && (o.poster_url === null || isOwnStorageUrl(o.poster_url));
};
/** what to show for an entry: its pinned file (the list's `SavedEntryFile`, or a raw `SavedFile`; own storage only) when
 *  there is one, else `item.media[slide]` (a null slide = media[0]), else null (the post lost that picture and nothing was
 *  pinned). Pure — the screens' one choice. */
export function entryMedia(e: { item: Pick<TrendingItem, "media">; slide: number | null; file?: SavedEntryFile | SavedFile | null }): EntryMediaShown | null {
  const f = isEntryFile(e.file) ? e.file : entryFileOf(e.file);
  if (f) return { url: f.url, poster_url: f.poster_url, kind: f.kind };
  const m = e.item.media[e.slide ?? 0];
  return m?.url ? { url: m.url, poster_url: m.poster_url ?? null, kind: m.kind } : null;
}
/** one of the user's own outputs in a Saved list: its generations row (the Feed's columns) + its saves in scope,
 *  newest first */
export type SavedOutput = { row: GenRow & { started_by?: string | null }; saves: SaveRef[]; saved_at: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);
const lower = (s: string) => s.trim().toLowerCase();
const kindWords = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;
/** SV4: "2 outputs" · "2 outputs (5 files)" (the files said only when given and different) */
function outputsWords(outputs: number, files?: number): string {
  return `${kindWords(outputs, "output")}${files !== undefined && files !== outputs ? ` (${kindWords(files, "file")})` : ""}`;
}

/** what a pointer names — `r:<reel id>` or `g:<generation id>` (two key spaces: a reel id never meets a uuid);
*  `p:<post id>:<index>` for one picture of a post (0-based — the whole post and its picture are two targets) */
export type SaveTarget = Pick<SaveRow, "folder_id"> & { item_id?: string | null; generation_id?: string | null; media_index?: number | null };
export const targetOf = (s: Pick<SaveTarget, "item_id" | "generation_id" | "media_index">): string | null =>
  s.item_id ? ((s.media_index ?? -1) >= 0 ? `p:${s.item_id}:${s.media_index}` : `r:${s.item_id}`) : s.generation_id ? `g:${s.generation_id}` : null;
const isOutputKey = (k: string) => k.startsWith("g:");

// ── a picture of a post — the ONE mapping (the column 0-based ↔ the address 1-based) ──
/** the largest picture number an address takes (`<id>#999` — the export's "<id>#n" takes the same) */
export const PICTURE_MAX = 999;
/** a reel / post id (the trending store's ITEM_ID_RE) or `<id>#<n>` (n 1–999, no leading zero) — the MCP's ids, the
 *  routes' `ids`, the export's `saved` */
export const TARGET_ID_RE = /^((?=[^#]*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200})(?:#([1-9][0-9]{0,2}))?$/;
/** picture `index` (0-based — media[index], the column) of post `id` → its address `<id>#<index + 1>` */
export const pictureRef = (id: string, index: number): string => `${id}#${index + 1}`;
/** an address → `{ id, index }` (index 0-based; -1 = the bare id: a whole post or a reel); null = not an id */
export function readPictureRef(raw: unknown): { id: string; index: number } | null {
  const m = typeof raw === "string" ? TARGET_ID_RE.exec(raw.trim()) : null;
  if (!m) return null;
  return { id: m[1], index: m[2] ? Number(m[2]) - 1 : -1 };
}
/** `{ id, index }` → the address (index -1 = the bare id) */
export const refOf = (id: string, index: number): string => (index >= 0 ? pictureRef(id, index) : id);
/** a Saved entry's id: its post / reel id, or `<id>#<n>` for a picture (the picks, the routes, Download, the drag) */
export const entryIdOf = (e: Pick<SavedEntry, "item" | "slide">): string => (e.slide === null ? e.item.id : pictureRef(e.item.id, e.slide));

// ── names ──
/** a folder's name as typed → the name kept (trimmed, inner spaces folded) or the refusal */
export function checkFolderName(raw: unknown): { name: string } | { error: string } {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) return { error: SAVED_ERR.noName };
  if (name.includes("/")) return { error: SAVED_ERR.slash };
  if (name.length > NAME_MAX) return { error: SAVED_ERR.long(NAME_MAX) };
  return { name };
}

/** a sibling of `parentId` already named `name` (case aside), other than `exceptId` */
export function siblingClash(rows: readonly SavedFolderRow[], parentId: string | null, name: string, exceptId?: string): SavedFolderRow | null {
  return rows.find((r) => (r.parent_id ?? null) === (parentId ?? null) && r.id !== exceptId && lower(r.name) === lower(name)) ?? null;
}

// ── the tree ──
const byId = (rows: readonly SavedFolderRow[]) => new Map(rows.map((r) => [r.id, r]));

/** the folder's level (1 = top); a parent that is gone (or a loop) ends the chain there */
export function levelOf(rows: readonly SavedFolderRow[], id: string | null): number {
  if (!id) return 0;
  const m = byId(rows);
  let n = 0;
  const seen = new Set<string>();
  for (let cur = m.get(id); cur && !seen.has(cur.id); cur = cur.parent_id ? m.get(cur.parent_id) : undefined) {
    seen.add(cur.id);
    n++;
  }
  return n;
}

/** the folder and every folder under it */
export function subtreeIds(rows: readonly SavedFolderRow[], id: string): string[] {
  const kids = new Map<string, string[]>();
  for (const r of rows) if (r.parent_id) kids.set(r.parent_id, [...(kids.get(r.parent_id) ?? []), r.id]);
  const out: string[] = [];
  const walk = (x: string) => {
    if (out.includes(x)) return;
    out.push(x);
    for (const k of kids.get(x) ?? []) walk(k);
  };
  if (rows.some((r) => r.id === id)) walk(id);
  return out;
}

/** how many levels the folder's subtree spans (1 = no subfolders) */
export function heightOf(rows: readonly SavedFolderRow[], id: string): number {
  const base = levelOf(rows, id);
  return Math.max(1, ...subtreeIds(rows, id).map((x) => levelOf(rows, x) - base + 1));
}

/** SV3a (A4): the folder's ancestry never reaches the top — it runs into a loop (two moves made at the same time can
 *  close one: A into B while B goes into A). A parent that is gone ends the chain (no loop). */
export function loopsAbove(rows: readonly SavedFolderRow[], id: string): boolean {
  const m = byId(rows);
  const seen = new Set<string>();
  for (let cur = m.get(id); cur; cur = cur.parent_id ? m.get(cur.parent_id) : undefined) {
    if (seen.has(cur.id)) return true;
    seen.add(cur.id);
  }
  return false;
}
/** SV3a (A4): the folder sits on a loop itself (walking up from it comes back to it) */
const onLoop = (m: ReadonlyMap<string, SavedFolderRow>, id: string): boolean => {
  const seen = new Set<string>();
  for (let cur = m.get(id); cur?.parent_id && !seen.has(cur.id); cur = m.get(cur.parent_id)) {
    seen.add(cur.id);
    if (cur.parent_id === id) return true;
  }
  return false;
};

/** "Anna / walking reels" (or with "/" for the MCP) */
export function pathOf(rows: readonly SavedFolderRow[], id: string, sep: string = PATH_SHOWN): string {
  const m = byId(rows);
  const names: string[] = [];
  const seen = new Set<string>();
  for (let cur = m.get(id); cur && !seen.has(cur.id); cur = cur.parent_id ? m.get(cur.parent_id) : undefined) {
    seen.add(cur.id);
    names.unshift(cur.name);
  }
  return names.join(sep);
}

const order = (a: SavedFolderRow, b: SavedFolderRow) => a.sort - b.sort || a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id);
/** the top level: a model's folder (character_id kept by buildTree) before any other folder */
const modelsFirst = (a: SavedFolderNode, b: SavedFolderNode) => Number(!a.character_id) - Number(!b.character_id);

/** The nested tree. `saves` = the user's pointers (folder_id + item_id | generation_id): `own` counts a folder's,
*  `total` its subtree's distinct targets (a reel or an output — `outputs` of them outputs). A folder whose parent is
*  gone sits at the top. Siblings by `sort`, then name (SL7 12-21: no folder leads any more — there is no Generations
*  folder); at the top the models' folders (linked to a character still there) come first, then the others. SV3a (A4): a loop already in the rows never hides its folders —
*  its first folder (by the siblings' order) sits at the top, the others under it. SV3a (A8): `live` = the user's
*  characters there now; given, a folder linked to a character no longer there is drawn as a plain folder. */
export function buildTree(rows: readonly SavedFolderRow[], saves: readonly SaveTarget[], live?: ReadonlySet<string>, uploads?: UploadSets): SavedFolderNode[] {
  const ids = new Set(rows.map((r) => r.id));
  const items = new Map<string, Set<string>>();
  for (const s of saves) {
    const k = targetOf(s);
    if (!ids.has(s.folder_id) || !k) continue;
    const set = items.get(s.folder_id) ?? new Set<string>();
    set.add(k);
    items.set(s.folder_id, set);
  }
  const node = (r: SavedFolderRow, level: number, parentPath: string, seen: Set<string>): { n: SavedFolderNode; all: Set<string> } => {
    seen.add(r.id);
    const path = parentPath ? `${parentPath}${PATH_SHOWN}${r.name}` : r.name;
    const all = new Set(items.get(r.id) ?? []);
    const children = rows
      .filter((c) => c.parent_id === r.id && !seen.has(c.id))
      .sort(order)
      .map((c) => {
        const k = node(c, level + 1, path, seen);
        for (const x of k.all) all.add(x);
        return k.n;
      });
    const outs = [...all].filter(isOutputKey);
    const her = (!r.parent_id && r.character_id) || null;
    // SL6 + UA1: the uploads among them still Imported, and those counted as Originals (an output's key is "g:" + its
    // row id — targetOf); an upload counted as Generated is a generation like any other
    const up = uploads ? { imported: outs.filter((k) => uploads.imported.has(k.slice(2))).length, upOriginals: outs.filter((k) => uploads.original.has(k.slice(2))).length } : {};
    return { n: { id: r.id, parent_id: r.parent_id, name: r.name, sort: r.sort, character_id: her && (!live || live.has(her)) ? her : null, level, path, own: items.get(r.id)?.size ?? 0, total: all.size, outputs: outs.length, ...up, children }, all };
  };
  const seen = new Set<string>();
  const out = rows
    .filter((r) => !r.parent_id || !ids.has(r.parent_id))
    .sort(order)
    .map((r) => node(r, 1, "", seen).n);
  if (seen.size < rows.length) {
    // SV3a (A4): folders on a loop (and what hangs under them) — each loop drawn from its first folder, at the top
    const m = byId(rows);
    for (const r of [...rows].sort(order)) if (!seen.has(r.id) && onLoop(m, r.id)) out.push({ ...node(r, 1, "", seen).n, parent_id: null });
    out.sort((a, b) => order(m.get(a.id)!, m.get(b.id)!));
  }
  // the models' folders first (a top folder linked to a character still there), then every other top folder — each
  // group keeps the order above (a stable sort), so a model added later lands among the models
  return out.sort(modelsFirst);
}

/** the tree depth-first, as the pane draws it (`open` = the folders whose children show; absent = all) */
export function flatTree(nodes: readonly SavedFolderNode[], open?: ReadonlySet<string>): SavedFolderNode[] {
  const out: SavedFolderNode[] = [];
  const walk = (ns: readonly SavedFolderNode[]) => {
    for (const n of ns) {
      out.push(n);
      if (!open || open.has(n.id)) walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

/** a folder node by id */
export function findNode(nodes: readonly SavedFolderNode[], id: string | null): SavedFolderNode | null {
  if (!id) return null;
  return flatTree(nodes).find((n) => n.id === id) ?? null;
}

/** the distinct reels across the whole tree, the folder count (the header's meta) and the distinct outputs. `reels`
*  counts the reel / post targets — a picture saved alone is one (a post and its picture: two) */
export function treeMeta(saves: readonly Pick<SaveTarget, "item_id" | "generation_id" | "media_index">[], rows: readonly SavedFolderRow[]): { reels: number; folders: number; outputs: number } {
  const reels = new Set(saves.map((s) => (s.item_id ? targetOf(s) : null)).filter(Boolean)).size;
  const outputs = new Set(saves.map((s) => (s.item_id ? null : s.generation_id)).filter(Boolean)).size;
  return { reels, folders: rows.length, outputs };
}

/** the tree filtered by a search (the picker's search line): the folders whose path matches, with their ancestors */
export function searchTree(nodes: readonly SavedFolderNode[], q: string): SavedFolderNode[] {
  const t = lower(q);
  if (!t) return [...nodes];
  const keep = (n: SavedFolderNode): SavedFolderNode | null => {
    const kids = n.children.map(keep).filter((x): x is SavedFolderNode => !!x);
    return n.name.toLowerCase().includes(t) || kids.length ? { ...n, children: kids } : null;
  };
  return nodes.map(keep).filter((x): x is SavedFolderNode => !!x);
}

// ── the rules of a change ──
/** a new folder under `parentId` (null = top): the refusal, or null */
export function createRule(rows: readonly SavedFolderRow[], parentId: string | null, name: string): string | null {
  if (parentId && !rows.some((r) => r.id === parentId)) return SAVED_ERR.noFolder;
  if (levelOf(rows, parentId) + 1 > MAX_DEPTH) return SAVED_ERR.depth(MAX_DEPTH);
  if (siblingClash(rows, parentId, name)) return SAVED_ERR.clash(name);
  return null;
}
/** a rename: the refusal, or null */
export function renameRule(rows: readonly SavedFolderRow[], id: string, name: string): string | null {
  const r = rows.find((x) => x.id === id);
  if (!r) return SAVED_ERR.noFolder;
  if (siblingClash(rows, r.parent_id, name, id)) return SAVED_ERR.clash(name);
  return null;
}
/** a folder moved under `parentId` (null = top): the refusal, or null.
*  `herThere` (SV3a, A8): the character the folder is linked to is still one of the user's (absent = assumed there) —
*  once she is gone her folder moves as any folder */
export function moveFolderRule(rows: readonly SavedFolderRow[], id: string, parentId: string | null, herThere = true): string | null {
  const r = rows.find((x) => x.id === id);
  if (!r) return SAVED_ERR.noFolder;
  if (parentId && r.character_id && herThere) return SAVED_ERR.herFolderTop(r.name);
  if (parentId && !rows.some((x) => x.id === parentId)) return SAVED_ERR.noFolder;
  if (parentId && subtreeIds(rows, id).includes(parentId)) return SAVED_ERR.intoItself;
  if (levelOf(rows, parentId) + heightOf(rows, id) > MAX_DEPTH) return SAVED_ERR.depth(MAX_DEPTH);
  if (siblingClash(rows, parentId, r.name, id)) return SAVED_ERR.clash(r.name);
  return null;
}

// ── paths (the MCP: "Anna/walking reels") ──
/** a path as given → its names (each checked); "/" and " / " both separate; empty segments are dropped */
export function splitPath(raw: unknown): { names: string[] } | { error: string } {
  const parts = (typeof raw === "string" ? raw : "").split("/").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!parts.length) return { error: SAVED_ERR.noName };
  if (parts.length > MAX_DEPTH) return { error: SAVED_ERR.depth(MAX_DEPTH) };
  for (const p of parts) {
    const c = checkFolderName(p);
    if ("error" in c) return c;
  }
  return { names: parts };
}

/** walks the names from the top (case aside): `id` = the folder the whole path names (null = not all there); `parent` =
 *  the deepest folder found; `rest` = the names still to create under it */
export function findByPath(rows: readonly SavedFolderRow[], names: readonly string[]): { id: string | null; parent: string | null; rest: string[] } {
  let parent: string | null = null;
  for (let i = 0; i < names.length; i++) {
    const hit = siblingClash(rows, parent, names[i]);
    if (!hit) return { id: null, parent, rest: names.slice(i) };
    parent = hit.id;
  }
  return { id: parent, parent, rest: [] };
}

// ── the list ──
/** the pointers newest first, then their id (groupSaves, groupOutputs, savedOrder / savedOutputOrder — one order) */
const newestSave = (a: SaveRow, b: SaveRow) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
/** the "saved" sort's comparison (sortEntries / sortOutputs and the window orders): the newest save first, then the id */
const savedCmp = (atA: string, idA: string, atB: string, idB: string) => (-Date.parse(atA) || 0) - (-Date.parse(atB) || 0) || idA.localeCompare(idB);

/** the saves in scope → one entry per reel still in the store (its saves newest first); `folders` names each save's
*  folder. An item the store no longer answers is left out (the pointer stays — originals are sacred). One entry per
*  TARGET — a post and one of its pictures are two entries (`slide` 0-based; null = the whole post); a picture the post
*  no longer has (a re-scrape with fewer) is left out the same way — unless one of its pointers carries its own stored
*  file (SV2a: then it stays, with `file`; the post's shared `media` is never rewritten). */
export function groupSaves(saves: readonly SaveRow[], items: ReadonlyMap<string, TrendingItem>, folders: readonly SavedFolderRow[]): SavedEntry[] {
  const by = new Map<string, { id: string; slide: number | null; refs: SaveRef[]; file: SavedEntryFile | null }>();
  const sorted = [...saves].sort(newestSave);
  // SV2a: a picture's file = its newest pointer's pinned one; a target with a file stays when its post lost the picture
  const files = new Map<string, SavedEntryFile>();
  for (const s of sorted) {
    if (!s.item_id || (s.media_index ?? -1) < 0 || !s.file) continue;
    const k = targetOf(s)!;
    const f = files.has(k) ? null : entryFileOf(s.file);
    if (f) files.set(k, f);
  }
  for (const s of sorted) {
    if (!s.item_id || !items.has(s.item_id)) continue;
    const slide = (s.media_index ?? -1) >= 0 ? s.media_index : null;
    const k = targetOf(s)!;
    if (slide !== null && !items.get(s.item_id)!.media[slide] && !files.has(k)) continue;
    const ref = saveRefOf(s, folders);
    const g = by.get(k) ?? { id: s.item_id, slide, refs: [], file: slide !== null ? (files.get(k) ?? null) : null };
    g.refs.push(ref);
    by.set(k, g);
  }
  return [...by.values()].map((g) => ({ item: items.get(g.id)!, slide: g.slide, saves: g.refs, saved_at: g.refs[0].saved_at, ...(g.file ? { file: g.file } : {}) }));
}

/** the saves in scope → one entry per OUTPUT row the user can still see and that is not in Trash (its saves newest
 *  first). A row left out (archived, or in Trash) keeps its pointer — Restore shows it again. */
export function groupOutputs(saves: readonly SaveRow[], rows: ReadonlyMap<string, GenRow & { trashed_at?: string | null }>, folders: readonly SavedFolderRow[]): SavedOutput[] {
  const by = new Map<string, SaveRef[]>();
  const sorted = [...saves].sort(newestSave);
  for (const s of sorted) {
    const g = s.item_id ? null : s.generation_id;
    const r = g ? rows.get(g) : undefined;
    if (!g || !r || r.trashed_at) continue;
    const ref = saveRefOf(s, folders);
    by.set(g, [...(by.get(g) ?? []), ref]);
  }
  return [...by.entries()].map(([id, refs]) => {
    const { trashed_at: _t, ...row } = rows.get(id)!;
    void _t;
    return { row, saves: refs, saved_at: refs[0].saved_at };
  });
}

/** an output row's own character — its Subject 1 (character_id), else params.characterIds[0], else a model run's
 *  params.run.characterId (characterRowsFilter's three places) */
export function rowCharacterOf(row: Pick<GenRow, "character_id" | "params">): string | null {
  if (row.character_id) return row.character_id;
  const p = row.params && typeof row.params === "object" ? row.params : {};
  const ids = (p as { characterIds?: unknown }).characterIds;
  if (Array.isArray(ids) && typeof ids[0] === "string" && ids[0]) return ids[0];
  const run = (p as { run?: unknown }).run;
  const rc = run && typeof run === "object" ? (run as { characterId?: unknown }).characterId : null;
  return typeof rc === "string" && rc ? rc : null;
}
/** CF1 (2026-12-03 — the owner: "whenever a new model or character is created, automatically attach it to a folder in
 *  saved tied to its name"): what makes a character's folder when she has none — `link` a free top-level folder named
 *  exactly as she is (case aside), else `make` one by her name ("Mia 2", "Mia 3"… when that name is another
 *  character's folder). `name` = her name as stored. */
export type CharacterFolderPlan = { link: string } | { make: string };
export const folderNameOf = (name: string | null): string => (name ?? "").replace(/\//g, " ").replace(/\s+/g, " ").trim().slice(0, NAME_MAX) || "Character";
export function characterFolderPlan(rows: readonly SavedFolderRow[], name: string | null): CharacterFolderPlan {
  const base = folderNameOf(name);
  const top = (n: string) => rows.find((r) => !r.parent_id && lower(r.name) === lower(n)) ?? null;
  const same = top(base);
  if (!same) return { make: base };
  if (!same.character_id) return { link: same.id };
  for (let k = 2; ; k++) {
    const n = `${base.slice(0, NAME_MAX - String(k).length - 1)} ${k}`;
    if (!top(n)) return { make: n };
  }
}
/** CF1: her folder's name after she is renamed — her new name, or null (keep it) when another top-level folder holds it */
export function renamedFolderOf(rows: readonly SavedFolderRow[], folderId: string, name: string | null): string | null {
  const want = folderNameOf(name);
  const r = rows.find((x) => x.id === folderId);
  if (!r || r.name === want) return null;
  return siblingClash(rows, null, want, folderId) ? null : want;
}
/** a video output's seconds (its settings / its run's duration), a picture 0 */
export function outputSecondsOf(row: GenRow): number {
  const j = rowToJob(row);
  return isVideoJob(j) ? lengthOf(j) : 0;
}

/** an entry's length: the reel's / the post's first file — a picture's own file (a photo 0, a video slide its seconds) */
const secondsOf = (e: Pick<SavedEntry, "item" | "slide">) => e.item.media[e.slide ?? 0]?.duration_seconds ?? 0;
/** Type ∣ Character (the save's For character) ∣ search (the handle, the caption, a note) */
export function filterEntries(entries: readonly SavedEntry[], f: Pick<SavedFilters, "type" | "character" | "q">): SavedEntry[] {
  const q = lower(f.q ?? "");
  return entries.filter((e) => {
    // Outputs leaves every reel out
    if (f.type === "output") return false;
    if (f.type && e.item.type !== f.type) return false;
    if (f.character && !e.saves.some((s) => s.character_id === f.character)) return false;
    if (q) {
      const hay = [e.item.author_handle, e.item.caption ?? "", ...e.saves.map((s) => readNote(s.note).words)].join("\n").toLowerCase();
      if (!hay.includes(q.replace(/^@/, "")) && !hay.includes(q)) return false;
    }
    return true;
  });
}
/** Type (Reels / Carousels leave the outputs out; Outputs keeps them) ∣ Character (the row's own) ∣ search (the
 *  prompt, the character's name — `names` id → name —, a note) */
export function filterOutputs(outputs: readonly SavedOutput[], f: Pick<SavedFilters, "type" | "character" | "q">, names: ReadonlyMap<string, string> = new Map()): SavedOutput[] {
  if (f.type && f.type !== "output") return [];
  const q = lower(f.q ?? "");
  return outputs.filter((o) => {
    const c = rowCharacterOf(o.row);
    if (f.character && c !== f.character) return false;
    if (q) {
      const hay = [o.row.prompt ?? "", c ? (names.get(c) ?? "") : "", ...o.saves.map((s) => readNote(s.note).words)].join("\n").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
/** saved newest (default) · posted newest (the day it was made: the row's created_at) · length (a video's
 *  seconds, a picture 0); ties by the row's id. An output has no views nor likes: under the Trending Hub's sorts (isRankSort) it stays saved newest */
export function sortOutputs(outputs: readonly SavedOutput[], sort: SavedSort): SavedOutput[] {
  if (bySaved(sort) || isRankSort(sort)) return [...outputs].sort((a, b) => savedCmp(a.saved_at, a.row.id, b.saved_at, b.row.id));
  const key = (o: SavedOutput): number => (sort === "posted" ? -Date.parse(o.row.created_at) || 0 : -outputSecondsOf(o.row));
  return [...outputs].sort((a, b) => key(a) - key(b) || a.row.id.localeCompare(b.row.id));
}

/** saved newest (default) · posted newest (SV2: the Hub's Latest — the day the reel went up, `stats.posted_at`, else the
 *  day it was added; ties: saved newest) · length (longest first); ties by the entry's id (a post before its
*  pictures). SV1: Trending now · Trending (all time) · Most viewed · Most liked = the Trending Hub's own order
*  (lib/trending/order.ts orderIds, its median and its views-per-hour fallback read over `entries`) on the stats the tile
*  shows (`item.stats`; a picture = its post's); without the number → last; ties: saved newest. `now` = Trending now's clock */
export function sortEntries(entries: readonly SavedEntry[], sort: SavedSort, now?: number): SavedEntry[] {
  if (bySaved(sort)) return [...entries].sort((a, b) => savedCmp(a.saved_at, entryIdOf(a), b.saved_at, entryIdOf(b)));
  if (isRankSort(sort) || sort === "posted") {
    const newest = sortEntries(entries, "saved");
    const by = new Map(newest.map((e) => [entryIdOf(e), e]));
    return orderIds(newest.map((e) => ({ id: entryIdOf(e), agency_created_at: e.item.created_at, stats: e.item.stats })), sort === "posted" ? "latest" : sort, { now, ties: "given" }).map((id) => by.get(id)!);
  }
  return [...entries].sort((a, b) => secondsOf(b) - secondsOf(a) || entryIdOf(a).localeCompare(entryIdOf(b)));
}

// ── the pages ──
/** a list read whose window the POINTERS alone decide — sort "saved" (or RV1's "recent"), no Type / Character / search, none of the Filters
 *  popover's (FL1: Saved's own) (the Saved tab's every read; the MCP's list_saved without a filter): its order is the
 *  saves' own, so store.listSaved takes the page from them and reads only that page's items / rows. Any other sort or
 *  filter needs the items' fields (posted, length, the type, the handle / caption) or the rows' (the outputs' character,
 *  prompt) — that read loads them all, then cuts. */
export const windowedList = (f: Pick<SavedFilters, "type" | "character" | "q"> & { more?: SavedMore }, sort: SavedSort): boolean => bySaved(sort) && !f.type && !f.character && !lower(f.q ?? "") && !moreCount(f.more);

/** the reels' targets of these pointers in the "saved" order (sortEntries' — the newest save first, then the entry's
 *  id), BEFORE any item is read: `key` = targetOf, `id` the post / reel, `slide` 0-based (null = the whole post). The
 *  entries a window of it makes keep this order; a target whose item the store no longer answers drops out of its page. */
export function savedOrder(saves: readonly SaveRow[]): { key: string; id: string; slide: number | null }[] {
  const by = new Map<string, { key: string; id: string; slide: number | null; at: string; ref: string }>();
  for (const s of [...saves].sort(newestSave)) {
    if (!s.item_id) continue;
    const key = targetOf(s)!;
    if (by.has(key)) continue;
    const slide = (s.media_index ?? -1) >= 0 ? s.media_index : null;
    by.set(key, { key, id: s.item_id, slide, at: s.created_at, ref: refOf(s.item_id, slide ?? -1) });
  }
  return [...by.values()].sort((a, b) => savedCmp(a.at, a.ref, b.at, b.ref)).map(({ key, id, slide }) => ({ key, id, slide }));
}
/** the outputs' generation ids among these pointers that a folder shows (`live` — the user's, not archived, not in Trash)
 *  in sortOutputs' "saved" order (the newest save first, then the row's id) */
export function savedOutputOrder(saves: readonly SaveRow[], live: ReadonlySet<string>): string[] {
  const at = new Map<string, string>();
  for (const s of [...saves].sort(newestSave)) {
    const g = s.item_id ? null : s.generation_id;
    if (g && live.has(g) && !at.has(g)) at.set(g, s.created_at);
  }
  return [...at.entries()].sort(([ga, a], [gb, b]) => savedCmp(a, ga, b, gb)).map(([g]) => g);
}

/** a media entry as the list answers it — the fields the Saved tab reads: the tile (`kind`, `url`, `poster_url`, its
 *  corner's `duration_seconds`), the lightbox (`width` × `height` = the stage's shape, `duration_seconds`, `bytes` = the
 *  Download row's "MP4 · 13.4 MB") and the Length sort (`duration_seconds`). `content_type` (and anything else) stays out. */
export type LeanMedia = Pick<TrendingMedia, "kind" | "url" | "poster_url" | "width" | "height" | "duration_seconds" | "bytes">;
/** the item with its media entries lean (every entry kept — a carousel's slide count is `media.length`; nothing else of
 *  the item changes). Applied once, in store.listSaved, to the answer — the store's own reads keep the full item. The
 *  type says TrendingMedia: no Saved reader asks for `content_type` (LeanMedia names what is there). */
export function leanMedia<T extends Pick<TrendingItem, "media">>(item: T): T {
  const media: LeanMedia[] = item.media.map((m) => ({ kind: m.kind, url: m.url, poster_url: m.poster_url, width: m.width, height: m.height, duration_seconds: m.duration_seconds, bytes: m.bytes }));
  return { ...item, media: media as TrendingMedia[] };
}

/** one page of GET /api/saved/items as the Saved tab keeps it (the loaded pages = one answer: offset 0, `limit` = the
 *  window loaded so far) */
export type SavedPageAnswer = { entries: SavedEntry[]; outputs?: SavedOutput[]; total: number; offset: number; limit: number; has_more: boolean; entry_total: number; output_total: number };
/** the next page joined to the loaded ones — only when it starts where they end (else null: a page read before a re-read,
 *  dropped); an entry / an output already there is not added twice; the counts and `has_more` are the newer page's */
export function appendSavedPage<A extends SavedPageAnswer>(a: A, b: SavedPageAnswer): A | null {
  if (b.offset !== a.offset + a.limit) return null;
  const seen = new Set(a.entries.map(entryIdOf));
  const seenOut = new Set((a.outputs ?? []).map((o) => o.row.id));
  return {
    ...a,
    entries: [...a.entries, ...b.entries.filter((e) => !seen.has(entryIdOf(e)))],
    outputs: [...(a.outputs ?? []), ...(b.outputs ?? []).filter((o) => !seenOut.has(o.row.id))],
    limit: a.limit + b.limit,
    has_more: b.has_more,
    total: b.total,
    entry_total: b.entry_total,
    output_total: b.output_total,
  };
}

// ── the URL ──
/** `?folder=trash` = Saved › Trash (the system folder — its id is not in the URL; it may not exist yet) */
/** `more` = the Filters popover's (absent when none is on) */
export type SavedUrl = SavedFilters & { folder: string | null; trash?: boolean; more?: SavedMore };
/** one of the values a param takes, else null */
const oneOf = <T extends string>(v: string | null, ...of: readonly T[]): T | null => of.find((x) => x === v) ?? null;
function readMore(sp: URLSearchParams): SavedMore | null {
  const remade = oneOf(sp.get("remade"), "yes", "no");
  const c = sp.get("with");
  const m: SavedMore = {
    by: oneOf(sp.get("by"), "made") ?? "saved",
    who: readPeopleIds(sp.get("who")),
    kind: oneOf(sp.get("kind"), "photo", "video"),
    from: oneOf(sp.get("from"), "trending", "ours", "uploads"),
    ct: oneOf(sp.get("ct"), "sent", "unsent"),
    remade,
    with: remade && isUuid(c) ? c.toLowerCase() : null,
    when: readDateWindow(sp.get("when")),
  };
  return moreCount(m) ? m : null;
}
export function readSavedUrl(sp: URLSearchParams): SavedUrl {
  const folder = sp.get("folder");
  const type = sp.get("type");
  const character = sp.get("character");
  const sort = sp.get("sort") as SavedSort | null;
  const more = readMore(sp);
  return {
    ...(folder === "trash" ? { trash: true } : {}),
    folder: isUuid(folder) ? folder.toLowerCase() : null,
    type: type === "reel" || type === "carousel" || type === "output" ? type : null,
    character: isUuid(character) ? character.toLowerCase() : null,
    sort: sort && (SORTS.includes(sort) || sort === "recent") ? sort : "saved",
    q: (sp.get("q") ?? "").slice(0, 120),
    ...(more ? { more } : {}),
  };
}
/** the query string (defaults left out) */
export function savedSearch(u: SavedUrl): string {
  const sp = new URLSearchParams();
  if (u.trash) sp.set("folder", "trash");
  else if (u.folder) sp.set("folder", u.folder);
  if (u.type) sp.set("type", u.type);
  if (u.character) sp.set("character", u.character);
  if (u.sort !== "saved") sp.set("sort", u.sort);
  if (u.q.trim()) sp.set("q", u.q.trim());
  const m = u.more;
  if (m) {
    if (m.who.length && m.by === "made") sp.set("by", "made");
    if (m.who.length) sp.set("who", m.who.join(","));
    if (m.kind) sp.set("kind", m.kind);
    if (m.from) sp.set("from", m.from);
    if (m.ct) sp.set("ct", m.ct);
    if (m.remade) sp.set("remade", m.remade);
    if (m.remade && m.with) sp.set("with", m.with);
    if (m.when) sp.set("when", m.when);
  }
  return sp.toString();
}

// ── the routes' bodies ──
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
type Read<T> = { ok: T } | { error: string };

/** trending ids: 1–MAX_IDS, each an agency id (shape.ITEM_ID_RE) or `<id>#<n>` (picture n of a post, 1-based;
*  TARGET_ID_RE) — deduped in order */
export function readIds(v: unknown, max = MAX_IDS): string[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > max) return null;
  const out: string[] = [];
  for (const x of v) {
    const s = typeof x === "string" ? x.trim() : "";
    if (!TARGET_ID_RE.test(s)) return null;
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

/** POST /api/saved/folders { name, parent_id? } */
export function readFolderCreate(b: unknown): Read<{ name: string; parent_id: string | null }> {
  if (!isObj(b)) return { error: SAVED_ERR.badBody("{ name, parent_id? }") };
  const n = checkFolderName(b.name);
  if ("error" in n) return n;
  if (b.parent_id != null && !isUuid(b.parent_id)) return { error: SAVED_ERR.noFolder };
  return { ok: { name: n.name, parent_id: b.parent_id ? String(b.parent_id).toLowerCase() : null } };
}
/** PATCH /api/saved/folders { id, name } (rename) | { id, parent_id } (move; null = the top level) */
export function readFolderPatch(b: unknown): Read<{ id: string; name: string } | { id: string; parent_id: string | null }> {
  const shape = "{ id, name } to rename, or { id, parent_id } to move (parent_id null = the top level)";
  if (!isObj(b) || !isUuid(b.id)) return { error: SAVED_ERR.badBody(shape) };
  const id = b.id.toLowerCase();
  const hasName = "name" in b;
  const hasParent = "parent_id" in b;
  if (hasName === hasParent) return { error: SAVED_ERR.badBody(shape) };
  if (hasName) {
    const n = checkFolderName(b.name);
    return "error" in n ? n : { ok: { id, name: n.name } };
  }
  if (b.parent_id !== null && !isUuid(b.parent_id)) return { error: SAVED_ERR.noFolder };
  return { ok: { id, parent_id: b.parent_id ? String(b.parent_id).toLowerCase() : null } };
}
/** DELETE /api/saved/folders?id=&force=1 · EF1 ?id=&empty=1 (the saves go, the folders stay) */
export function readFolderDelete(sp: URLSearchParams): Read<{ id: string; force: boolean; empty: boolean }> {
  const id = sp.get("id");
  if (!isUuid(id)) return { error: SAVED_ERR.badBody("?id=<folder id>[&force=1 | &empty=1]") };
  const on = (k: string) => sp.get(k) === "1" || sp.get(k) === "true";
  return { ok: { id: id.toLowerCase(), force: on("force"), empty: on("empty") } };
}
/** generation ids (the user's own outputs): 1–MAX_IDS uuids, lower case, deduped in order */
export function readGenIds(v: unknown, max = MAX_IDS): string[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > max) return null;
  const out: string[] = [];
  for (const x of v) {
    if (!isUuid(typeof x === "string" ? x.trim() : x)) return null;
    const s = (x as string).trim().toLowerCase();
    if (!out.includes(s)) out.push(s);
  }
  return out;
}
/** the targets of a body — `ids` (trending reels) and / or `generation_ids` (the user's outputs); at least one list,
 *  either alone or both; an absent list = [] */
function readTargets(b: Obj): Read<{ ids: string[]; generation_ids: string[] }> {
  const hasIds = b.ids !== undefined && b.ids !== null;
  const hasGens = b.generation_ids !== undefined && b.generation_ids !== null;
  if (!hasIds && !hasGens) return { error: SAVED_ERR.noTargets };
  const ids = hasIds ? readIds(b.ids) : [];
  if (!ids) return { error: SAVED_ERR.badIds(MAX_IDS) };
  const generation_ids = hasGens ? readGenIds(b.generation_ids) : [];
  if (!generation_ids) return { error: SAVED_ERR.badGenIds(MAX_IDS) };
  return { ok: { ids, generation_ids } };
}

/** POST /api/saved/items { folder_id, ids?, generation_ids?, character_id?, note? } (at least one list) */
export function readSaveBody(b: unknown): Read<{ folder_id: string; ids: string[]; generation_ids: string[]; character_id: string | null; note: string | null }> {
  if (!isObj(b) || !isUuid(b.folder_id)) return { error: SAVED_ERR.badBody("{ folder_id, ids[] and / or generation_ids[], character_id?, note? }") };
  const t = readTargets(b);
  if ("error" in t) return t;
  if (b.character_id != null && !isUuid(b.character_id)) return { error: SAVED_ERR.badCharacter };
  if (b.note != null && typeof b.note !== "string") return { error: SAVED_ERR.badBody("note as words") };
  const note = typeof b.note === "string" ? b.note.trim() : "";
  if (note.length > NOTE_MAX) return { error: SAVED_ERR.noteLong(NOTE_MAX) };
  return { ok: { folder_id: b.folder_id.toLowerCase(), ...t.ok, character_id: b.character_id ? String(b.character_id).toLowerCase() : null, note: note || null } };
}
/** SS3 (2026-12-03): POST /api/saved/outputs { urls } — the outputs the Studio's Save picker will save, named by their
 *  files (what the Studio shows), 1–GENERATIONS_SAVE_MAX https URLs */
export const GENERATIONS_SAVE_MAX = 200;
export function readGenerationsSaveBody(b: unknown): Read<{ urls: string[] }> {
  const urls = isObj(b) && Array.isArray(b.urls) ? b.urls : null;
  if (!urls || !urls.length || urls.length > GENERATIONS_SAVE_MAX || !urls.every((u) => typeof u === "string" && u.length <= 2048 && /^https:\/\/\S+$/.test(u)))
    return { error: SAVED_ERR.badBody(`{ urls: [1–${GENERATIONS_SAVE_MAX} file URLs] }`) };
  return { ok: { urls: [...new Set(urls as string[])] } };
}
/** SN1: PATCH /api/saved/note { id, note } — one save's note, written over ("" / null = none); { ids: [1–NOTE_IDS_MAX], note }
 *  — the note ADDED to each of several (what they hold stays) */
export const NOTE_IDS_MAX = 200;
export function readNoteBody(b: unknown): Read<{ id: string; note: string | null } | { ids: string[]; note: string }> {
  const ids = isObj(b) && Array.isArray(b.ids) ? b.ids : null;
  if (!isObj(b) || (ids ? !ids.length || ids.length > NOTE_IDS_MAX || !ids.every(isUuid) : !isUuid(b.id)) || (b.note != null && typeof b.note !== "string"))
    return { error: SAVED_ERR.badBody(`{ id (the save's), note } or { ids: [1–${NOTE_IDS_MAX}], note }`) };
  const note = typeof b.note === "string" ? b.note.trim() : "";
  if (note.length > NOTE_MAX) return { error: SAVED_ERR.noteLong(NOTE_MAX) };
  if (ids) return note ? { ok: { ids: [...new Set((ids as string[]).map((x) => x.toLowerCase()))], note } } : { error: SAVED_ERR.badBody("a note to add") };
  return { ok: { id: String(b.id).toLowerCase(), note: note || null } };
}
/** PATCH /api/saved/items { from, to, ids?, generation_ids? } — a move between folders */
export function readMoveBody(b: unknown): Read<{ from: string; to: string; ids: string[]; generation_ids: string[] }> {
  if (!isObj(b) || !isUuid(b.from) || !isUuid(b.to)) return { error: SAVED_ERR.badBody("{ from, to, ids[] and / or generation_ids[] } (folder ids)") };
  const t = readTargets(b);
  if ("error" in t) return t;
  if (b.from.toLowerCase() === b.to.toLowerCase()) return { error: SAVED_ERR.sameFolder };
  return { ok: { from: b.from.toLowerCase(), to: b.to.toLowerCase(), ...t.ok } };
}
/** DELETE /api/saved/items { folder_id | null (every folder), ids?, generation_ids? } — the pointers only */
export function readUnsaveBody(b: unknown): Read<{ folder_id: string | null; ids: string[]; generation_ids: string[] }> {
  if (!isObj(b) || (b.folder_id != null && !isUuid(b.folder_id))) return { error: SAVED_ERR.badBody("{ folder_id (null = every folder), ids[] and / or generation_ids[] }") };
  const t = readTargets(b);
  if ("error" in t) return t;
  return { ok: { folder_id: b.folder_id ? String(b.folder_id).toLowerCase() : null, ...t.ok } };
}
/** GET /api/saved/items?folder=&recursive=1&type=&character=&sort=&q=&offset=&limit= — a page: `offset` ≥ 0
*  (default 0), `limit` 1–LIST_MAX (default LIST_PAGE) */
export const LIST_MAX = 1000;
/** one page of the Saved tab (the route's default `limit`) */
export const LIST_PAGE = 60;
/** `&order=1` = the whole order in the answer too; `&now=` = Trending now's clock (ms; SV3: the page's own, one for every read) */
export function readListQuery(sp: URLSearchParams): { folder: string | null; recursive: boolean; filters: SavedFilters; offset: number; limit: number; order?: boolean; now?: number } {
  const u = readSavedUrl(sp);
  const r = sp.get("recursive");
  const limit = Number(sp.get("limit"));
  const offset = Number(sp.get("offset"));
  const now = Number(sp.get("now"));
  return {
    folder: u.folder,
    recursive: r === "1" || r === "true",
    filters: { type: u.type, character: u.character, sort: u.sort, q: u.q },
    offset: Number.isSafeInteger(offset) && offset > 0 ? offset : 0,
    limit: Number.isInteger(limit) && limit >= 1 ? Math.min(limit, LIST_MAX) : LIST_PAGE,
    ...(sp.get("order") === "1" ? { order: true } : {}),
    ...(Number.isSafeInteger(now) && now > 0 ? { now } : {}),
  };
}
/** POST /api/saved/page { folder, recursive, ids, generation_ids }: a page of an order the reader holds, ≤ LIST_MAX of each */
export function readPageBody(b: unknown): Read<{ folder: string | null; recursive: boolean; ids: string[]; generation_ids: string[] }> {
  if (!isObj(b)) return { error: SAVED_ERR.badBody("{ folder, recursive?, ids, generation_ids }") };
  if (b.folder != null && !isUuid(b.folder)) return { error: SAVED_ERR.noFolder };
  const none = (v: unknown) => v == null || (Array.isArray(v) && !v.length);
  const ids = none(b.ids) ? [] : readIds(b.ids, LIST_MAX);
  const gens = none(b.generation_ids) ? [] : readGenIds(b.generation_ids, LIST_MAX);
  if (!ids) return { error: SAVED_ERR.badIds(LIST_MAX) };
  if (!gens) return { error: SAVED_ERR.badGenIds(LIST_MAX) };
  if (!(ids.length + gens.length)) return { error: SAVED_ERR.noTargets };
  return { ok: { folder: b.folder ? String(b.folder).toLowerCase() : null, recursive: b.recursive === true, ids, generation_ids: gens } };
}
