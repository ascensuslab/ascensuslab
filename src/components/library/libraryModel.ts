// The Library's model (docs/LIBRARY.md). Pure (no React, no fetch): the folder tree, a view's pictures, the search, every
// string. LibraryBody.tsx draws it (the pick window, the /library page, the Character page's section) and
// scripts/library-ui-golden.mts pins it.
//   - ONE tree (libraryTree): "Characters" over each character — her row (a view of her Clean), Raw (+ her raw
//     folders), Clean (+ her style folders) —, then Pictures: the whole Library FLAT, the KIND as a tag (the chips All ·
//     Clothing · Backgrounds · Misc — topFolderWord's words; the URL's &kind=). A path is data (the Studio's pickers, the
//     agent's tools, the R2 prefixes read it); the app ignores its depth. A picture's place in her folders is its LINK's
//     path only (WardrobeItem.paths — wardrobe.ts linkPathOf). A folder the agent made carries the sparkle.
//   - topFolderWord: the three kinds' top folders as shown — outfits → Clothing, backgrounds → Backgrounds, props → Misc.
//     Display only (paths, `kind`, LIBRARY_TOP, the R2 prefixes unchanged). The one map every frame reads.
//   - Search: every word of the query (split on spaces, case aside) appears somewhere in the picture's name (its slug and
//     its display name — displayNameOf), its tags or its derived line (`description`) — tags live in ONE place in the app
//     (docs/MCP.md "Wardrobe labels"). A folder's name alone does not match.
//   - Add to… lists every folder of every character ("Anna Lush · Clean · gym girl") — a tick on the one it is in
//     (choosing another MOVES it, the ticked one unlinks); Tag as / the detail's kind chip set the kind (PATCH folder =
//     LIBRARY_TOP[kind]). The default outfit is not shown in the Library (characters.default_outfit_id is read elsewhere).
//   - the page's URL (?folder=<path>&kind=&q=), a picture's label rows (read-only — the agent writes them), "Used in"
//     (one row per run, "<name> · 4 Nov", linking to /history/<runId>), the folder menu's and the confirm's words (which
//     folders may go is wardrobe.ts' canDeleteFolder), the Select mode's counts (selectSetOf / selectAllOf), the drag
//     image's stack (dragStackOf).



import {
  LIBRARY_TOP,
  WARDROBE_KINDS,
  characterFolderPath,
  folderLeaf,
  RAW_DONE_PATH,
  isInLinkView,
  isLinkPathIn,
  isRawDonePath,
  isRawTodoPath,
  isWardrobeKind,
  itemsIn,
  librarySlug,
  linkPathOf,
  linkRootOf,
  normalizeFolder,
  readCharacterFolder,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeKind,
} from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { ALL_OUTFITS_FOLDER, isAllOutfitsFolder } from "@/lib/wardrobeAllOutfits";
import { displayUrl, thumbUrl } from "@/lib/thumb";
import { dragStackOf as stackOf, type DragStack } from "@/components/ui/dragGhost";
import { savedOnDate } from "@/lib/team";
import { readPeopleIds } from "@/lib/filters/people";
import { namesShort } from "./modelListModel";
import { FOLDER_FIXED, LINKS_NOT_SET_UP, PATHS_NOT_SET_UP, type ExtractedOutfit, type WardrobeUse } from "@/lib/wardrobe";
import { plainLbItem } from "@/components/lightbox/compareModel";
import type { LbCompareSides, LbItem } from "@/components/lightbox/lightboxModel";

export { CHARACTER_FOLDER } from "@/lib/wardrobe";

/** "Isa", "Isa and Elena", "Isa, Elena and Anna" (RD1o: the assign toast) */
/** RD4 (2026-12-07): a toast names at most 2 models, then « +N models » (« Katzu, Valentine +3 models ») — modelListModel */
const namesList = (names: readonly string[]): string => namesShort(names);

/** Every string of the Library. */
export const LIB_COPY = {
  title: "Library",
  pickingFor: "Picking an outfit for ",
  search: "Search the library",
  upload: "Upload",
  manage: "Manage",
  done: "Done",
  close: "Close",
  closeTip: "Close (esc)",
  closeScrim: "Close the Library",
  folders: "Folders",
  agentFolder: "Made by the agent",
  newFolder: "New folder",
  newFolderField: "Folder name",
  results: (q: string) => `Results for “${q}”`,
  count: (n: number) => (n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`),
  hint: "Click to pick",
  hintPhone: "Tap to pick",
  selectLabel: (n: number) => (n === 0 ? "Select pictures" : `${n} selected`),
  rename: "Rename",
  moveTo: "Move to",
  remove: "Remove",
  noneTitle: "None · keeps own clothes",
  noneLines: ["Keeps", "own clothes"] as const,
  noneCaption: "None",
  uploadTitle: "Upload to this folder",
  uploadTo: (heading: string) => `to ${heading}`,
  uploading: (done: number, total: number) => `${done} of ${total}`,
  emptySearch: "Nothing matches. Try another word.",
  emptyFolder: "Nothing in this folder yet.",
  removeTitle: (n: number, name: string) => (n === 1 ? `Remove ${name}?` : `Remove ${n} pictures?`),
  removeBody: (n: number) =>
    n === 1
      ? "It goes to the Trash (Media › Trash) — restore it there any time. Videos and runs made with it keep it."
      : "They go to the Trash (Media › Trash) — restore them there any time. Videos and runs made with them keep them.",
  removeOk: "Remove",
  removeKeep: "Keep",
  // ── the page and a picture's detail ──
  /** the page's header meta — the Library's pictures, no folder count ("545 pictures") */
  meta: (n: number) => (n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`),
  where: "Where",
  picture: "Picture",
  name: "Name",
  folder: "Folder",
  description: "Description",
  tags: "Tags",
  openOriginal: "Open original",
  labelsNote: "Labels and tags are the agent’s: it writes them.",
  noLabels: "No labels yet. The agent writes them.",
  // ── a picture's "Used in" ──
  usedIn: "Used in",
  notUsed: "Not used in a run yet",
  // ── the characters' folders, the links, the drop ──
  /** the small group label over the character rows of the tree */
  characters: "Characters",
  addTo: "Add to…",
  removeFrom: (name: string) => `Remove from ${name}`,
  /** a character's empty folder (the page and her character page alike) */
  nothingLinked: "Nothing here yet.",
  dropTo: (folder: string) => `Drop to upload to ${folder}`,
  picturesOnly: "Pictures only.",
  linksNotSetUp: LINKS_NOT_SET_UP,
  linkedTo: (n: number, name: string) => (n === 1 ? `Added to ${name}` : `${n} pictures added to ${name}`),
  // ── SD2: a drop out of a character's folder moves (libraryDropModel.ts) ──
  movedTo: (n: number, name: string) => (n === 1 ? `Moved to ${name}` : `${n} pictures moved to ${name}`),
  moving: (n: number, name: string) => `Moving ${n === 1 ? "1 picture" : `${n} pictures`} to ${name}…`,
  /** a drop where everything already is: nothing sent */
  alreadyIn: (name: string) => `Already in ${name}`,
  /** a drop while the last one is still being written */
  dropBusy: "Still moving the last pictures",
  dropBusyDetail: "Nothing was sent. Drop them again in a moment.",
  onlyAdded: (n: number, name: string) => `${n === 1 ? "1 picture" : `${n} pictures`} only added: not linked to ${name}, so nothing to take out`,
  inBoth: (n: number, from: string, to: string) => (n === 1 ? `Now in both ${from} and ${to}` : `${n} pictures are in both ${from} and ${to}`),
  notLeft: (from: string, why: string) => `They could not be taken out of ${from}: ${why}`,
  notMoved: (n: number, why: string) => `${n === 1 ? "1 picture" : `${n} pictures`} could not be moved: ${why}`,
  linkUnconfirmed: (n: number) => `${n === 1 ? "1 picture was" : `${n} pictures were`} not linked`,
  movedBack: (name: string) => `Moved back to ${name}`,
  notMovedBack: "Could not be moved back",
  undoSkipped: (n: number) => `${n === 1 ? "1 link" : `${n} links`} changed since, left as ${n === 1 ? "it is" : "they are"}`,
  undoGone: "Their place is no longer in the Trash: nothing was changed.",
  undoMissing: (n: number) => `${n === 1 ? "1 picture" : `${n} pictures`} did not come back`,
  unlinkedFrom: (n: number, name: string) => (n === 1 ? `Removed from ${name}` : `${n} pictures removed from ${name}`),
  /** TR2: a removal from her folder goes to the Trash too (the pictures stay in the Library) */
  unlinkedDetail: "Undo it from Media › Trash any time. The pictures stay in the Library.",
  linkFailed: "The character folder could not be changed",
  // ── deleting an EMPTY folder (the page's "…" on a folder row; the phone's sub-header) ──
  /** the "…" control's title and its menu's name */
  folderMenu: "Folder",
  deleteFolder: "Delete folder",
  deleteFolderTitle: (name: string) => `Delete ${name}?`,
  deleteFolderBody: "The folder goes; it holds no pictures.",
  /** the confirm's button and its cancel (the Remove confirm's "Keep") */
  deleteFolderOk: "Delete",
  /** the menu item's title while the folder (or one under it) holds a picture */
  folderNotEmpty: "Move or remove its pictures first.",
  folderDeleted1: (name: string) => `${name} deleted`,
  folderDeleteFailed: "The folder could not be deleted",
  /** = wardrobe.ts FOLDER_FIXED (the route's 400) */
  folderFixed: FOLDER_FIXED,
  // ── the flat Library — Pictures + the kinds as tags; her Raw / Clean / style folders; who added a picture ──
  pictures: "Pictures",
  raw: "Raw",
  clean: "Clean",
  /** the kind chips' first one (every kind) */
  all: "All",
  /** Manage's kind menu (Pictures) and the detail's kind chip's name */
  tagAs: "Tag as",
  /** the detail's line (team mode): "Added by | Daniel · 5 Nov" */
  addedBy: "Added by",
  /** a folder made: the toast */
  folderMade: (name: string) => `${name} made`,
  folderMakeFailed: "The folder could not be made",
  tagFailed: "The tag could not be changed",
  pathsNotSetUp: PATHS_NOT_SET_UP,
  /** the kind chips' row (aria-label) */
  kinds: "Kinds",
  // ── Select like Trending (the page and her character page's section) — the hover box, the set bar's verbs ──
  /** the hover box's title (= Trending's TR_COPY.select) */
  select: "Select",
  /** the verbs' tooltips and aria-labels: the full words with the count */
  tagAsN: (n: number) => `Tag ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`} as`,
  moveToN: (n: number) => `Move ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`} to`,
  // DN3: the Pictures bar's trash = Delete (a confirm window first), as everywhere else
  removeN: (n: number) => `Delete ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`}`,
  removeFromN: (n: number, name: string) => `Remove ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`} from ${name}`,
  // ── RD1: her Raw's Done folder — the raw outfits already extracted into her Clean ──
  /** the folder's name (link path "raw/done") */
  doneFolder: "Done",
  markDone: "Mark as done",
  markDoneTip: "This raw outfit is extracted: move it to Raw › Done, so her Raw shows only what is left to clean",
  backToRaw: "Move back to Raw",
  backToRawTip: "Not done after all: move it back to her Raw, with what is left to clean",
  markedDone: "Marked as done",
  movedBackToRaw: "Moved back to Raw",
  doneUndo: "Undo",
  doneUndone: "Moved back",
  // ── RD1d: a raw photo in Raw › Done → the outfit(s) extracted from it, side by side in the Lightbox ──
  seeExtracted: "See extracted outfit",
  seeExtractedTip: "Open this raw photo side by side with the outfit extracted from it and saved to her Clean",
  seeExtractedBusy: "Looking…",
  noExtracted: "No extracted outfit found",
  noExtractedDetail: "No outfit saved to her Clean was extracted from this raw photo in the Studio.",
  extractedFailed: "Couldn't read the extracted outfits",
  openInLibrary: "Open in Library",
  openInLibraryTip: "Close this and open the outfit in her Clean folder, its details open",
  rawPhoto: "Raw photo",
  cleanOutfit: "Clean outfit",
  extractedName: (i: number, n: number) => (n === 1 ? "Extracted outfit" : `Extracted outfit ${i} of ${n}`),
  // ── RD1i: the detail in sections (Adam's A, with B's raw / outfit pair on top) ──
  untitled: "Untitled",
  location: "Location",
  details: "Details",
  added: "Added",
  labels: "Labels",
  labelsNone: "None yet. The agent writes them.",
  doneBadgeTip: "Cleaned: the outfit was extracted and saved to her Clean",
  outfitExtracted: "Outfit extracted",
  pairRaw: "Raw",
  pairOutfit: "Outfit",
  pairRawTip: "The raw photo (this picture): open it side by side with the outfit extracted from it",
  pairOutfitTip: "The outfit extracted from this raw photo: open the two side by side",
  pairMore: (n: number) => `+${n}`,
  pairMoreTip: (n: number) => (n === 1 ? "1 more outfit was extracted from it: walk them in the side by side view" : `${n} more outfits were extracted from it: walk them in the side by side view`),
  pairLooking: "Looking for its outfit…",
  // RD1j: a Clean outfit's pair (the RD1i pair in reverse: the outfit first, then the raw it was extracted from)
  cleanOutfitTip: "This outfit (this picture): open it side by side with the raw photo it was extracted from",
  cleanRawTip: "The raw photo this outfit was extracted from: open the two side by side",
  openRawInLibraryTip: "Open this raw photo in the Library: her folder, its details",
  pairLookingRaw: "Looking for its raw…",
  crumbTip: (words: string) => `Open ${words}`,
  renameTip: "Give this picture a name you can find again",
  moveToTip: (name: string) => `Move it to another of ${name}'s folders`,
  addToTip: "Add it to a character's folder",
  openOriginalTip: "Open the full-size original in a new tab",
  removeFromTip: (name: string) => `Take it out of ${name}'s folders. The picture itself is kept in the Library`,
  removeTip: "Move it to the Trash (Media › Trash): restore it there any time",
  // RD1k: Library › All outfits
  allOutfits: "All outfits",
  allOutfitsTip: "Every model's outfits in one place, as Clean, Raw and Done: assign them to a model from here",
  outfitTabs: { clean: "Clean", raw: "Raw", done: "Done" } as Record<"clean" | "raw" | "done", string>,
  outfitTabTip: {
    clean: "Outfits ready to use: in a model's Clean, or a Studio copy no model has yet",
    raw: "Raw photos no outfit was extracted from yet",
    done: "Raw photos whose outfit was already extracted (in a model's Raw › Done)",
  } as Record<"clean" | "raw" | "done", string>,
  outfitFilters: "Filter by model",
  unassigned: "Unassigned",
  unassignedTip: "Show the pictures no model has yet",
  modelFilterTip: (name: string) => `Show only ${name}'s pictures (pick several to see them together)`,
  clearFilters: "All models",
  clearFiltersTip: "Show every model's pictures and the unassigned ones",
  outfitCount: (n: number) => (n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`),
  outfitsEmpty: "Nothing here yet.",
  pairsFailed: "The raw ↔ outfit pairs could not be read: Done and the raws that follow may be missing",
  selectTip: "Select this picture to assign it to a model",
  openTip: "Open its details",
  selected: (n: number) => `${n} selected`,
  clearSel: "Clear",
  clearSelTip: "Unselect every picture",
  assignTo: "Assign to",
  assignToTip: "Put the selected pictures in one or more models' folders: a Clean in her Clean (its raw follows to her Raw › Done), a Raw in her Raw. A picture she already has stays where it is",
  assignRowTip: (name: string) => `Check ${name}: Clean pictures go to her Clean (their raw to her Raw › Done), Raw ones to her Raw, already extracted ones to her Raw › Done. No file is copied`,
  assignFolderTip: (name: string, folder: string) => `Put the Clean pictures in ${name}'s ${folder} folder (Raw ones still go to her Raw)`,
  assignFoldersTip: (name: string) => `Choose one of ${name}'s Clean folders for the Clean pictures`,
  assignHasAll: "Already has all of them",
  assignHasSome: (k: number, n: number) => `has ${k} of ${n}`,
  assignHasSomeTip: (name: string, k: number, n: number) => `${name} already has ${k} of the ${n} selected pictures: those stay where they are, the others are added`,
  assignGo: (n: number) => (n ? `Assign to ${n} ${n === 1 ? "model" : "models"}` : "Assign"),
  assignGoTip: "Assign the selected pictures to every checked model, in one go (one Undo)",
  newModel: "New model",
  newModelTip: "Create a model (a name, Woman or Man) and check her for the assign",
  assigned: (n: number, names: readonly string[], already: number) =>
    `Assigned ${n} ${n === 1 ? "outfit" : "outfits"} to ${namesList(names)}${already ? ` · ${already} already there` : ""}`,
  assignedDetail: (n: { clean: number; raw: number; done: number; toDone: number; toClean?: number }) =>
    [
      n.clean && `${n.clean} clean`,
      n.raw && `${n.raw} raw`,
      n.done && `${n.done} done`,
      n.toDone && `${n.toDone === 1 ? "1 raw photo" : `${n.toDone} raw photos`} moved to Done`,
      // AS2: the clean outfits that came with a Done picture
      n.toClean && `${n.toClean === 1 ? "its clean outfit" : `${n.toClean} clean outfits`} added to Clean`,
    ]
      .filter(Boolean)
      .join(" · "),
  /** AS2: a write to her Done brought the pictures' clean outfit(s) to her Clean (the link toasts' detail) */
  cleanAdded: (n: number, name: string) => `${n === 1 ? "Its clean outfit" : `${n} clean outfits`} also added to ${name}'s Clean`,
  cleanAddFailed: "Its clean outfit could not be added to her Clean: assign it from All outfits",
  assignNothing: "Already there",
  assignNothingDetail: "Every checked model already has every selected picture: nothing moved.",
  /** RD1r: the sticky toast shown the moment "Assign to N models" is clicked, until the server answers */
  assigning: (n: number, names: readonly string[]) => `Assigning ${n} ${n === 1 ? "outfit" : "outfits"} to ${namesList(names)}…`,
  /** RD1r: the same, for its Undo */
  undoing: "Undoing…",
  assignUndone: "Assign undone",
  assignFailed: "The pictures could not be assigned",
  noPhoto: "No photo",
  // ── FL3: the Added by dropdown (its closed word: addedBy, above) ──
  everyone: "Everyone",
  addedByTip: "Show only the pictures one person added",
} as const;

/** RD1i: the file name when a picture's name is a meaningless leftover ("-7.jpg": only dashes, digits, underscores, dots,
 *  brackets, spaces) and nothing else names it (no description, no label name) — the detail says "Untitled · -7.jpg";
 *  else null. Pure. */
export function untitledFileOf(it: Pick<WardrobeItem, "name" | "description" | "labels">): string | null {
  const file = (it.name ?? "").trim();
  if (!file) return null;
  const labelName = it.labels && typeof it.labels.name === "string" ? it.labels.name.trim() : "";
  if ((it.description ?? "").trim() || labelName) return null;
  return /^[\s\d_\-.()]*$/.test(librarySlug(it)) ? file : null;
}
/** RD1i: the detail's title (its head, the phone sheet's): "Untitled" for a meaningless name, else the name shown. Pure. */
export const detailTitleOf = (it: Pick<WardrobeItem, "name" | "description" | "labels">): string => (untitledFileOf(it) ? LIB_COPY.untitled : displayNameOf(it));

/** the three kinds' top folders as shown. Display only; also the kinds' tags' words (the chips, the detail's kind chip,
 *  Tag as). */
export const TOP_FOLDER_WORDS: Readonly<Record<WardrobeKind, string>> = { outfit: "Clothing", background: "Backgrounds", misc: "Misc" };

/** A top folder's name as shown: "outfits" → "Clothing", "backgrounds" → "Backgrounds", "props" → "Misc"; any other folder
 *  keeps its own name ("elena", "plan 3 picks"). THE one map — the page and the window both read it. */
export function topFolderWord(top: string): string {
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === top) return TOP_FOLDER_WORDS[k];
  return top;
}

/** A folder's name as shown: a top folder through topFolderWord, a subfolder its leaf ("outfits/street" → "street"). */
export const folderLabel = (path: string): string => (path.includes("/") ? folderLeaf(path) : topFolderWord(path));

/** A folder's whole path as shown, top word first: "outfits/street" → ["Clothing", "street"]; "" → []. */
export function folderPathLabels(path: string): string[] {
  if (!path) return [];
  const [top, ...rest] = path.split("/");
  return [topFolderWord(top), ...rest];
}

/** One row of the tree: Pictures, or one of a character's folders. */
export type LibFolder = {
  /** "" = Pictures; "character:<id>" her row; "character:<id>/raw", "…/clean", "…/clean/gym girl" */
  path: string;
  /** the leaf ("gym girl"; her name on her row; "Raw" / "Clean") */
  name: string;
  /** the name as shown */
  label: string;
  depth: number;
  /** the agent made it (the sparkle) */
  agent: boolean;
  /** the pictures it shows (deep: her row and Clean = Clean and every folder under it) */
  count: number;
  /** a character's folder: her id */
  character?: string;
  /** what the row is — Pictures · her row (a view of her Clean) · Raw · Clean · a folder under Raw / Clean */
  role: "pictures" | "her" | "raw" | "clean" | "sub" | "outfits";
  /** a character's folder: the link path it shows ("clean" on her row) */
  link?: string;
};

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const byName = (a: string, b: string): number => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
/** tree order for link paths: Raw (and its folders) before Clean, then name by name, a folder right before its subfolders */
function compareLinkPaths(a: string, b: string): number {
  const pa = a.split("/");
  const pb = b.split("/");
  const ra = pa[0] === "raw" ? 0 : 1;
  const rb = pb[0] === "raw" ? 0 : 1;
  if (ra !== rb) return ra - rb;
  for (let i = 1; i < Math.min(pa.length, pb.length); i++) {
    const c = byName(pa[i], pb[i]);
    if (c) return c;
  }
  return pa.length - pb.length;
}

/** The characters as the page reads them (/api/characters): her id and name. No default outfit — her folders are her
 *  links only (linkPathOf's default branch never runs for the Library). */
/** RD1k: `photo` = her face picture (the house rule: the photo before the name in every menu); absent / null = none */
export type LibCharacter = { id: string; name: string; photo?: string | null };

/** "character:<id>" (her row) or "character:<id>/<path>" (one of her folders). */
export const characterFolderOf = (id: string, path?: string): string => characterFolderPath(id, path);
/** Any character folder path ("character:<id>", "character:<id>/clean/gym") → her id; anything else → null. */
export function characterIdOf(folder: string | null | undefined): string | null {
  return readCharacterFolder(folder)?.id ?? null;
}

/** where the picture sits in her folders — its LINK's path only (wardrobe.ts linkPathOf, handed her id alone: a character
 *  object that still carries a default_outfit_id — the API's — never puts her ★ default in her Clean). */
const herLinkPath = (it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: Pick<LibCharacter, "id">): string | null => linkPathOf(it, { id: c.id });

/** The picture is LINKED to her (a wardrobe_character_items row — WardrobeItem.characters). */
export const isLinked = (it: Pick<WardrobeItem, "characters">, c: Pick<LibCharacter, "id">): boolean => !!c.id && (it.characters ?? []).includes(c.id);
/** The picture is in her folder `at` (deep — "clean" = Clean and every folder under it; absent = any folder of hers): its
 *  link's path (links only). */
export const inCharacterFolder = (it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: Pick<LibCharacter, "id">, at?: string): boolean => {
  const p = herLinkPath(it, c);
  // RD1: her Raw's Done folder stays out of the Raw view (wardrobe.ts isInLinkView) — reachable as its own folder
  return p !== null && (at === undefined || isInLinkView(p, at));
};

/** A character's folder `at` (default her Clean — her row's view): the pictures there (deep), in the Library's order. */
export function characterPictures<T extends WardrobeItem>(items: readonly T[], c: Pick<LibCharacter, "id">, at = "clean"): T[] {
  return itemsIn(items, "", true).filter((it) => inCharacterFolder(it, c, at));
}

/** Her folders' link paths in tree order — Raw, her raw folders, Clean, her style folders: her links' paths ∪ her
 *  wardrobe_folders rows ("character:<id>/…"), each with its ancestors; Raw and Clean always. */
export function herFolders(items: readonly Pick<WardrobeItem, "id" | "characters" | "paths">[], rows: readonly Pick<WardrobeFolderRow, "path">[], c: Pick<LibCharacter, "id">): string[] {
  const out = new Set<string>(["raw", "clean"]);
  const add = (p: string) => {
    const parts = p.split("/");
    for (let k = 1; k <= parts.length; k++) out.add(parts.slice(0, k).join("/"));
  };
  for (const it of items) {
    const p = herLinkPath(it, c);
    if (p) add(p);
  }
  for (const r of rows) {
    const f = readCharacterFolder(r.path);
    if (f && !f.root && f.id === c.id) add(f.path);
  }
  return [...out].sort(compareLinkPaths);
}

/** The tree (every frame's): the characters in their order (a character without an id is left out) — her row (depth 0,
 *  her Clean's count), Raw (1), her raw folders (2…), Clean (1), her style folders (2…) —, then Pictures (the whole
 *  Library). 18 px a level, no collapse. */
export type LibTree = { characters: LibFolder[]; pictures: LibFolder };
export function libraryTree(items: readonly WardrobeItem[], rows: readonly Pick<WardrobeFolderRow, "path" | "made_by">[], roster: readonly LibCharacter[]): LibTree {
  const characters: LibFolder[] = [];
  const agent = new Set(rows.filter((r) => r.made_by === "agent").map((r) => normalizeFolder(r.path) ?? r.path));
  for (const c of roster) {
    if (!c.id) continue;
    // her pictures per link path, read in ONE pass; a folder's count adds the paths its view holds (inCharacterFolder's
    // rule). Never characterPictures(…).length here: that filters and sorts the whole Library once per folder row.
    const held = new Map<string, number>();
    for (const it of items) {
      const p = herLinkPath(it, c);
      if (p !== null) held.set(p, (held.get(p) ?? 0) + 1);
    }
    const count = (at: string) => {
      let n = 0;
      for (const [p, k] of held) if (isInLinkView(p, at)) n += k;
      return n;
    };
    characters.push({ path: characterFolderOf(c.id), name: c.name, label: c.name, depth: 0, agent: false, count: count("clean"), character: c.id, role: "her", link: "clean" });
    for (const p of herFolders(items, rows, c)) {
      const sub = p.includes("/");
      const role: LibFolder["role"] = sub ? "sub" : p === "raw" ? "raw" : "clean";
      const label = sub ? (p === RAW_DONE_PATH ? LIB_COPY.doneFolder : folderLeaf(p)) : p === "raw" ? LIB_COPY.raw : LIB_COPY.clean;
      const path = characterFolderOf(c.id, p);
      characters.push({ path, name: label, label, depth: p.split("/").length, agent: agent.has(path), count: count(p), character: c.id, role, link: p });
    }
  }
  return { characters, pictures: { path: "", name: LIB_COPY.pictures, label: LIB_COPY.pictures, depth: 0, agent: false, count: items.length, role: "pictures" } };
}

/** What is open: a folder of a character's ("character:…") or Pictures (null) with its kind chip (null = All). */
export type LibView = { folder: string | null; kind: WardrobeKind | null };

/** The kind chips over Pictures, in order: All (null) · Clothing · Backgrounds · Misc. */
export const KIND_CHIPS: readonly (WardrobeKind | null)[] = [null, ...WARDROBE_KINDS];
/** A chip's word: All, or the kind's (topFolderWord's). */
export const kindWord = (k: WardrobeKind | null): string => (k ? TOP_FOLDER_WORDS[k] : LIB_COPY.all);

/** Pictures with a chip: every picture of that kind (null = every picture), in the Library's order. */
export function kindPictures<T extends WardrobeItem>(items: readonly T[], kind: WardrobeKind | null): T[] {
  const all = itemsIn(items, "", true);
  return kind ? all.filter((it) => it.kind === kind) : all;
}

/** What the search looks through for one picture, lower case, one field a line (a word never spans two): its slug, its
 *  display name (displayNameOf), its tags, its derived line. */
export function searchTextOf(it: Pick<WardrobeItem, "name" | "tags" | "description" | "labels">): string {
  return [librarySlug(it), displayNameOf(it), ...(it.tags ?? []), it.description ?? ""].join("\n").toLowerCase();
}

/** The search (see the header): every word of the query, case aside, somewhere in searchTextOf, among `items` (the open
 *  view's — a chip, her folder; the order kept). "" (or only spaces) → null (no search). */
export function searchPictures<T extends WardrobeItem>(items: readonly T[], q: string): T[] | null {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return items.filter((it) => {
    const text = searchTextOf(it);
    return words.every((w) => text.includes(w));
  });
}

/** The current pick: an item whose id or URL is `current`. */
export const isCurrent = (it: Pick<WardrobeItem, "id" | "url">, current: string | null | undefined): boolean =>
  !!current && (it.id === current || it.url === current);

/** Rename is live with exactly one selected; Move to / Tag as and Remove with one or more. */
export const manageLive = (n: number): { rename: boolean; move: boolean; remove: boolean } => ({ rename: n === 1, move: n >= 1, remove: n >= 1 });

/** The window's opening view: `openLibrary({ folder })` — "outfits" → Pictures · Clothing, "backgrounds" → Backgrounds,
 *  "props" → Misc; a character's folder → that folder; any other path (or none) → Pictures · All. */
export function openViewOf(want: string | null | undefined): LibView {
  const w = normalizeFolder(want ?? "") ?? "";
  // RD1k: Library › All outfits (every model's outfits, wardrobeAllOutfits.ts)
  if (isAllOutfitsFolder(w)) return { folder: ALL_OUTFITS_FOLDER, kind: null };
  if (readCharacterFolder(w)) return { folder: w, kind: null };
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === w) return { folder: null, kind: k };
  return { folder: null, kind: null };
}

// ── the page ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The page's URL: /library?folder=<a character's folder>&kind=<outfit|background|misc>&q= (Saved's way — a folder pushes, the chip
 *  and the search rewrite in place). */
/** FL3: `who` = the Added by dropdown's person, absent when none (the page writes one; an address of before may name several:
 *  lib/filters/people pickedPerson). FL2's `model` and `when` are not read, and not written back. */
export type LibraryUrl = { folder: string | null; kind: WardrobeKind | null; q: string; who?: readonly string[] };
/** The URL → the page's state: a character's folder in its stored form (anything else → Pictures — a kind's top word, an
 *  old link's "?folder=outfits", opens Pictures with that chip), the kind (not one → All), the query (≤ 120). */
export function readLibraryUrl(sp: URLSearchParams | null | undefined): LibraryUrl {
  const raw = sp?.get("folder");
  const k = sp?.get("kind");
  const kind = isWardrobeKind(k) ? k : null;
  const q = (sp?.get("q") ?? "").slice(0, 120);
  const v = openViewOf(raw ?? "");
  const who = readPeopleIds(sp?.get("who"));
  return { folder: v.folder, kind: v.folder ? null : (kind ?? v.kind), q, ...(who.length ? { who } : {}) };
}
/** RD1d: the Library page at a character's folder (`path` = her link path, "clean/gym girl") with this picture's detail open
 *  (`&open=<id>` — the page opens it, then drops the parameter). Pure. */
export const libraryOpenHref = (characterId: string, path: string, itemId: string): string =>
  `/library?${librarySearch({ folder: characterFolderPath(characterId, path), kind: null, q: "" })}&open=${encodeURIComponent(itemId)}`;
/** RD5b: Library › All outfits with this picture's detail open (a picture no model holds) */
export const allOutfitsOpenHref = (itemId: string): string => `/library?${librarySearch({ folder: ALL_OUTFITS_FOLDER, kind: null, q: "" })}&open=${encodeURIComponent(itemId)}`;
/** RD1d: the picture id a page URL asks to open (`open`, a UUID), else null. Pure. */
export function readOpenParam(sp: URLSearchParams | null | undefined): string | null {
  const v = (sp?.get("open") ?? "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : null;
}
/** RD1d: "See extracted outfit" is offered on a picture of hers in Raw › Done (doneActionOf's "Move back to Raw"). Pure. */
export const offersExtracted = (it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: Pick<LibCharacter, "id">): boolean => doneActionOf(it, c)?.done === false;
/** RD1j: a picture of hers in her Clean (or a folder under it) — "Use in Studio", and the raw it was extracted from looked up. Pure. */
export const isCleanPhoto = (it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: Pick<LibCharacter, "id">): boolean => {
  const p = herLinkPath(it, c);
  return !!p && linkRootOf(p) === "clean";
};

/** RD5c (Adam: raw photo on the left, clean outfit on the right, in every side by side): a Library pair's Side by side,
 *  by what the Lightbox's item itself is — a clean outfit (its raw is the original: already on the left) or a raw photo
 *  (its clean outfit is the original: the output starts on the left). Tags « Raw photo » / « Clean outfit ». Pure. */
export function libCompareSidesOf(item: "raw" | "clean"): LbCompareSides {
  return item === "clean" ? { original: LIB_COPY.rawPhoto, output: LIB_COPY.cleanOutfit } : { original: LIB_COPY.cleanOutfit, output: LIB_COPY.rawPhoto, outputFirst: true };
}

/** RD1d: the Lightbox's items for "See extracted outfit": one per outfit, the raw photo as its original (Side by side on at once — `pair`), the
 *  "Open in Library" link (`studio`'s row), the folder it sits in. Pure. */
export function extractedLbItems(raw: WardrobeItem, outfits: readonly ExtractedOutfit[], roster: readonly LibCharacter[]): LbItem[] {
  const rawName = displayNameOf(raw) || LIB_COPY.rawPhoto;
  return outfits.map((o, i) => {
    const who = roster.find((c) => c.id === o.character)?.name;
    // RD5b: an outfit no model holds (character "") — "Unassigned", Open in Library → All outfits with its detail
    const where = o.character ? [...(who ? [who] : []), ...linkPathWords(o.path)].join(" / ") : LIB_COPY.unassigned;
    return {
      ...plainLbItem({ key: o.id, url: o.url, video: false, name: LIB_COPY.extractedName(i + 1, outfits.length) }),
      // RD1f: the stage shows a screen-sized variant of each side (a 4 MP PNG took 20 s+); url stays the original
      display: displayUrl(o.url),
      sub: where,
      sources: [{ label: LIB_COPY.rawPhoto, meta: rawName, thumb: raw.url, url: raw.url, display: displayUrl(raw.url), original: true }],
      info: [{ label: "Folder", value: where }],
      pair: true,
      compareSides: libCompareSidesOf("clean"),
      studio: { href: o.character ? libraryOpenHref(o.character, o.path, o.id) : allOutfitsOpenHref(o.id), hint: LIB_COPY.openInLibraryTip, label: LIB_COPY.openInLibrary },
    };
  });
}

/** The page's query string (Pictures, All and no search left out). */
export function librarySearch(u: LibraryUrl): string {
  const sp = new URLSearchParams();
  if (u.folder) sp.set("folder", u.folder);
  if (!u.folder && u.kind) sp.set("kind", u.kind);
  if (u.q.trim()) sp.set("q", u.q.trim());
  if (u.who?.length) sp.set("who", u.who.join(","));
  return sp.toString();
}

/** A picture's labels as rows, in this order, only the ones present (the wardrobe_label tool's shape —
 *  wardrobeDescribe.ts LABEL_SHAPE_WORDS; `name` and `folder` are left out: the title and the Where row say those).
 *  Read-only: the agent writes them (docs/MCP.md "Wardrobe labels"). */
export const LABEL_ROWS: readonly (readonly [key: string, label: string])[] = [
  ["category", "Category"],
  ["garments", "Garments"],
  ["footwear", "Footwear"],
  ["accessories", "Accessories"],
  ["colors", "Colors"],
  ["vibe", "Vibe"],
  ["settings", "Settings"],
  ["season", "Season"],
  ["coverage", "Coverage"],
  ["set", "Set"],
  ["quality", "Quality"],
  ["notes", "Notes"],
];

const oneLine = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
/** A label's value as text: a string as it is (spaces collapsed), a list joined with ", "; anything else → "". */
function labelText(v: unknown): string {
  if (Array.isArray(v)) return v.map(oneLine).filter(Boolean).join(", ");
  return oneLine(v);
}

export type LabelRow = { key: string; label: string; value: string };
/** The rows of a picture's labels (LABEL_ROWS' order; an empty or missing field has no row). Not an object → none. */
export function labelRowsOf(labels: unknown): LabelRow[] {
  if (!labels || typeof labels !== "object" || Array.isArray(labels)) return [];
  const l = labels as Record<string, unknown>;
  const out: LabelRow[] = [];
  for (const [key, label] of LABEL_ROWS) {
    const value = labelText(l[key]);
    if (value) out.push({ key, label, value });
  }
  return out;
}

/** A picture's tags as one line ("red, hoodie, street") — words, not chips (no chips, no tag editor). */
export const tagsLine = (tags: readonly string[] | undefined): string => (tags ?? []).map(oneLine).filter(Boolean).join(", ");

// ── the open view's words, its pictures, where an upload lands ────────────────────────────────────────────────────────

/** A character's folder path → [her name, Raw | Clean, the names under it] ("character:<id>" alone → [her name]); Pictures
 *  ("" / null) → ["Pictures"]; an unknown character → ["Pictures"]. The crumb and the drop's words. */
export function pagePathLabels(path: string | null | undefined, roster: readonly LibCharacter[] = []): string[] {
  if (isAllOutfitsFolder(path)) return [LIB_COPY.allOutfits];
  const f = readCharacterFolder(path);
  if (!f) return [LIB_COPY.pictures];
  const c = roster.find((x) => x.id === f.id);
  if (!c) return [LIB_COPY.pictures];
  if (f.root) return [c.name];
  return [c.name, ...linkPathWords(f.path)];
}
/** "clean/gym girl" → ["Clean", "gym girl"] · "raw" → ["Raw"] · "raw/done" → ["Raw", "Done"] (RD1). */
export const linkPathWords = (path: string): string[] => {
  const [root, ...rest] = path.split("/");
  return [root === "clean" ? LIB_COPY.clean : LIB_COPY.raw, ...rest.map((w, i) => (i === 0 && root === "raw" && w === "done" ? LIB_COPY.doneFolder : w))];
};

/** RD1: the detail's Done action for a picture in her folder — "Mark as done" while it sits in her Raw (or a folder under
 *  it, not Done), "Move back to Raw" while it sits in Done; null elsewhere (her Clean, not linked to her). `to` = the link
 *  path it moves to. */
export function doneActionOf(it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: Pick<LibCharacter, "id">): { to: string; done: boolean } | null {
  const p = herLinkPath(it, c);
  if (!p) return null;
  if (isRawDonePath(p)) return { to: "raw", done: false };
  return isRawTodoPath(p) ? { to: RAW_DONE_PATH, done: true } : null;
}

/** The open view's words in full (the drop overlay, the Upload caption): "Anna Lush / Clean / gym girl", her name on her row,
 *  "Pictures", the chip's word ("Backgrounds") with one. */
export function viewWords(v: LibView, roster: readonly LibCharacter[] = []): string {
  if (!v.folder) return v.kind ? TOP_FOLDER_WORDS[v.kind] : LIB_COPY.pictures;
  return pagePathLabels(v.folder, roster).join(" / ");
}

/** The sub-header's heading: Results for “q”, else the open row's own words — her name (her row), Raw / Clean / the folder's
 *  name, Pictures. */
export function headingOf(v: LibView, q: string, roster: readonly LibCharacter[] = []): string {
  const t = q.trim();
  if (t) return LIB_COPY.results(t);
  const labels = pagePathLabels(v.folder, roster);
  return labels[labels.length - 1];
}

/** The open character's folder: her (from the roster) and the link path the view shows — null for Pictures (or a character not
 *  in the roster). */
export function openCharacterOf(folder: string | null | undefined, roster: readonly LibCharacter[]): { c: LibCharacter; at: string; root: boolean } | null {
  const f = readCharacterFolder(folder);
  const c = f ? roster.find((x) => !!x.id && x.id === f.id) : undefined;
  return f && c ? { c, at: f.path, root: f.root } : null;
}

/** The open view's pictures (before a search): her folder at its path (deep), else Pictures with its chip. */
export function viewPictures<T extends WardrobeItem>(items: readonly T[], v: LibView, roster: readonly LibCharacter[]): T[] {
  const open = openCharacterOf(v.folder, roster);
  return open ? characterPictures(items, open.c, open.at) : kindPictures(items, v.kind);
}

// ── SL4: the Studio's Library rail — the page's tree, read as it is ──────────────────────────────────────────────────────

/** The rail's (and the phone's folder menu's) rows, the page's tree in its order: each character's folders (her row, Raw +
 *  her raw folders, Clean + her style folders), then Pictures. */
export const railFolders = (tree: LibTree): LibFolder[] => [...tree.characters, tree.pictures];

/** The rail's pick checked against the tree: null = "All clean" (the Studio's own clean view); "" = Pictures; a character's
 *  folder the tree has → itself; one it no longer has (once read) → null. `tree` null = not read yet (the pick kept). */
export function railPick(pick: string | null, tree: LibTree | null): string | null {
  if (pick === null || pick === "" || !tree) return pick;
  return tree.characters.some((f) => f.path === pick) ? pick : null;
}

// ── RD1b: the Studio's Save to Library picker — the rail's tree, Clean only ─────────────────────────────────────────────

/** Whose Raw a try was made from: its reference pictures (`refs` — its stamp's picture urls, as the server's
 *  extractionRefsOf reads them) matched to the Library's pictures by url; each match linked to a character at Raw, a
 *  folder under it or Raw › Done counts once for her (`roster` given: its characters only). The most matches wins; a tie →
 *  the one matched first (refs order). Nothing → null. Pure. */
export function rawOwnerOf(
  refs: readonly string[],
  items: readonly Pick<WardrobeItem, "id" | "url" | "characters" | "paths">[],
  roster?: readonly Pick<LibCharacter, "id">[],
): string | null {
  const allowed = roster ? new Set(roster.map((c) => c.id)) : null;
  const byUrl = new Map<string, Pick<WardrobeItem, "id" | "url" | "characters" | "paths">[]>();
  for (const it of items) {
    const list = byUrl.get(it.url);
    if (list) list.push(it);
    else byUrl.set(it.url, [it]);
  }
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  for (const ref of refs) {
    for (const it of byUrl.get(ref) ?? []) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      for (const id of new Set([...(it.characters ?? []), ...Object.keys(it.paths ?? {})])) {
        if (allowed && !allowed.has(id)) continue;
        const p = herLinkPath(it, { id });
        if (p && isLinkPathIn(p, "raw")) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
  }
  let best: string | null = null;
  for (const [id, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = id;
  return best;
}

/** The Save to Library picker's rows: the rail's tree (libraryTree) cut to each character's row, her Clean and the
 *  folders under it — no Raw, no Raw › Done, no Pictures; `first` (a character's id) moves her group to the top. Pure. */
export function cleanRailFolders(tree: LibTree, first: string | null = null): LibFolder[] {
  const rows = tree.characters.filter((f) => f.role === "her" || (f.link !== undefined && isLinkPathIn(f.link, "clean")));
  if (!first) return rows;
  return [...rows.filter((f) => f.character === first), ...rows.filter((f) => f.character !== first)];
}

/** A picked folder's pictures in the Studio: the page's view of that folder (viewPictures — her folder deep, Raw included;
 *  "" = Pictures), of one kind (the Studio's Kind menu), then the page's search inside it. */
export function folderPicks<T extends WardrobeItem>(items: readonly T[], folder: string, kind: WardrobeKind, roster: readonly LibCharacter[], q: string): T[] {
  const base = viewPictures(items, { folder: folder || null, kind }, roster).filter((it) => it.kind === kind);
  return searchPictures(base, q) ?? base;
}

/** DN1 (2026-12-12, Adam): the view an upload lands in — her Raw's Done folder (or a folder under it) takes no upload: Done
 *  means an outfit was extracted from the picture, and a new one has none yet, so it lands in her Raw. Any other view as it is. */
export function uploadViewOf(v: LibView): LibView {
  const f = readCharacterFolder(v.folder);
  return f && isRawDonePath(f.path) ? { ...v, folder: characterFolderOf(f.id, "raw") } : v;
}

/** Where an upload (the tile's, a drop's) lands: Pictures → the chip's kind's top ("outfits" for All); her folder → "outfits" + ONE
 *  link at the folder's path (her row → "clean"; her Done → her Raw, uploadViewOf). */
export function uploadTargetOf(v: LibView): { folder: string; characterId: string | null; path: string | null } {
  const f = readCharacterFolder(uploadViewOf(v).folder);
  if (f) return { folder: LIBRARY_TOP.outfit, characterId: f.id, path: f.path };
  return { folder: LIBRARY_TOP[v.kind ?? "outfit"], characterId: null, path: null };
}
/** The Upload tile's caption: "to Pictures", "to Backgrounds", "to Anna Lush / Clean / gym girl" (her Done → "… / Raw"). */
export const uploadCaptionOf = (v: LibView, roster: readonly LibCharacter[] = []): string => LIB_COPY.uploadTo(viewWords(uploadViewOf(v), roster));

/** A new folder of hers under `parent` (her Raw / Clean, or a folder of hers): "character:<id>/clean/<name>". null = not a name
 *  (empty, "..", too long) or not under one of her folders. */
export function newCharacterFolderPath(parent: string, name: string): string | null {
  const f = readCharacterFolder(parent);
  const leaf = name.trim();
  if (!f || !leaf) return null;
  const at = f.root ? "clean" : f.path;
  const p = normalizeFolder(`${at}/${leaf}`);
  if (!p || p === at) return null;
  const full = characterFolderOf(f.id, p);
  return readCharacterFolder(full) ? full : null;
}

/** The phone's second row of buttons for an open character: her folders (Raw · her raw folders · Clean · her style folders),
 *  the open one lit (her row → Clean). A folder under Raw / Clean reads with its parent faint ("Clean/" · "gym girl"). */
export function phoneSubParts(f: Pick<LibFolder, "link">): { parent: string; leaf: string } {
  const words = linkPathWords(f.link ?? "clean");
  return words.length === 1 ? { parent: "", leaf: words[0] } : { parent: `${words.slice(0, -1).join("/")}/`, leaf: words[words.length - 1] };
}

/** The detail's Where row: in her folder → where the picture sits in hers ("Anna Lush / Clean / gym girl"); in Pictures →
 *  "Pictures". */
export function whereOf(it: Pick<WardrobeItem, "id" | "characters" | "paths">, folder: string | null, roster: readonly LibCharacter[]): string {
  return whereCrumbsOf(it, folder, roster)
    .map((c) => c.label)
    .join(" / ");
}
/** RD1i: the detail's Location — the same place as whereOf, one crumb per folder with the folder it opens: her name
 *  ("character:<id>"), Raw ("character:<id>/raw"), Done ("character:<id>/raw/done"); in Pictures → one crumb (null). Pure. */
export function whereCrumbsOf(it: Pick<WardrobeItem, "id" | "characters" | "paths">, folder: string | null, roster: readonly LibCharacter[]): { label: string; folder: string | null }[] {
  const open = openCharacterOf(folder, roster);
  const p = open ? herLinkPath(it, open.c) : null;
  if (!open || !p) return [{ label: LIB_COPY.pictures, folder: null }];
  const parts = p.split("/");
  return [{ label: open.c.name, folder: characterFolderPath(open.c.id) }, ...linkPathWords(p).map((label, i) => ({ label, folder: characterFolderPath(open.c.id, parts.slice(0, i + 1).join("/")) }))];
}
/** "Add to…" / Move to: one row per folder of a character's — the label ("Anna Lush · Clean · gym girl"), her id, the path. */
export type FolderChoice = { character: string; name: string; path: string; label: string; depth: number };
/** Every folder of every character, for Add to…: each character's Clean (+ her style folders) first, then Raw (+ hers);
 *  `only` = one character's Clean folders (her character page: Raw is never reachable there). */
export function folderChoices(
  items: readonly WardrobeItem[],
  rows: readonly Pick<WardrobeFolderRow, "path">[],
  roster: readonly LibCharacter[],
  only?: { character: string; root: "clean" },
): FolderChoice[] {
  const out: FolderChoice[] = [];
  for (const c of roster) {
    if (!c.id || (only && only.character !== c.id)) continue;
    const all = herFolders(items, rows, c);
    const clean = all.filter((p) => linkRootOf(p) === "clean");
    const raw = only ? [] : all.filter((p) => linkRootOf(p) === "raw");
    for (const p of [...clean, ...raw]) out.push({ character: c.id, name: c.name, path: p, label: [c.name, ...linkPathWords(p)].join(" · "), depth: p.split("/").length - 1 });
  }
  return out;
}

/** "Add to…" / Move to — a folder's row for the pictures asked (one in the detail, the selection): `on` = every one sits in that
 *  folder of hers (exactly — not deeper); a choice writes `link` — true = link them all THERE (a link elsewhere of hers moves),
 *  false = unlink them. Every row is a toggle. */
export function addToRow(its: readonly Pick<WardrobeItem, "id" | "characters" | "paths">[], c: Pick<LibCharacter, "id">, path = "clean"): { on: boolean; link: boolean } {
  const on = its.length > 0 && its.every((it) => herLinkPath(it, c) === path);
  return { on, link: !on };
}

/** The set bar's live rule: Add to… (the phone) with one or more; in a character's folder "Remove from <name>" (unlink)
 *  with at least one LINKED picture selected — Remove (the row) is not offered there. */
export const pageManageLive = (selected: readonly Pick<WardrobeItem, "characters">[], c: Pick<LibCharacter, "id"> | null): { addTo: boolean; unlink: boolean } => ({
  addTo: selected.length >= 1,
  unlink: !!c && selected.some((it) => isLinked(it, c)),
});

/** Tag as: the pictures whose kind is not `kind` — the ones a choice PATCHes (folder = LIBRARY_TOP[kind]: the kind follows). */
export const toRetag = <T extends Pick<WardrobeItem, "id" | "kind">>(its: readonly T[], kind: WardrobeKind): string[] => its.filter((it) => it.kind !== kind).map((it) => it.id);

// ── Select like Trending — the set bar's counts (the page, her character page's section) ──────────────────────────────────

/** The set bar's numbers: `n` selected, `hidden` of them not in the open view (a chip, a search, her folder — "3 selected · 1
 *  hidden", Trending's words), `allN` = the view's pictures (Select all {n}). */
export function selectSetOf(selected: ReadonlySet<string>, shown: readonly Pick<WardrobeItem, "id">[]): { n: number; hidden: number; allN: number } {
  const here = new Set(shown.map((it) => it.id));
  let hidden = 0;
  for (const id of selected) if (!here.has(id)) hidden++;
  return { n: selected.size, hidden, allN: shown.length };
}
/** Select all: the view's pictures join the set (the hidden ones stay picked — Trending's selectAllOf). */
export const selectAllOf = (selected: ReadonlySet<string>, shown: readonly Pick<WardrobeItem, "id">[]): Set<string> => new Set([...selected, ...shown.map((it) => it.id)]);

// ── the drag image of a drag that carries more than one picture (ui/dragGhost.ts draws it) ────────────────────────

/** What the stack under the cursor shows: `thumbs` — up to three of the dragged pictures' thumbnails (the tiles' own
 *  thumbUrl(url, 200): the grid has them loaded), the dragged tile's (`frontId`) first, then the selection's in its order (the
 *  order picked) — ids the Library does not hold are skipped; `count` — the whole selection the drag carries (7 even though
 *  three thumbnails show). One picture → the browser's own ghost (the caller asks only when it carries more). */
export function dragStackOf(ids: readonly string[], items: readonly Pick<WardrobeItem, "id" | "url">[], frontId: string): DragStack {
  return stackOf(
    ids,
    (id) => {
      const it = items.find((x) => x.id === id);
      return it ? thumbUrl(it.url, 200) : null;
    },
    frontId,
  );
}

// ── "Used in" ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A run's History page (= studioView.runHref — the Studio is not imported here). */
export const usedInHref = (runId: string): string => `/history/${encodeURIComponent(runId)}`;
/** One "Used in" row: "Video · 4 Nov" (the date left out when the time is not one). */
export function usedInLine(u: Pick<WardrobeUse, "name" | "at">): string {
  const d = savedOnDate(u.at);
  return d ? `${u.name} · ${d}` : u.name;
}
