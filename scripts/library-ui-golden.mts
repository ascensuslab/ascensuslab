// The Library golden (Hairline U5, 2026-10-12 — round 7 CHANGES §7 "Library"; the phone package CHANGES §4). Pins:
//   (a) the tree from a known item set + agent / empty folders: Everything first, character folders first, then
//       outfits / backgrounds / props (always there), then the rest; the depth (18 px a level), the sparkle, the counts
//   (b) a folder's pictures (its own + its subfolders'), the search (name contains, the whole Library), the headings,
//       the upload folder + caption, the phone's folder label parts, openFolderOf, manageLive, newFolderPath
//   (c) the strings (None · keeps own clothes, the counts, the manage label, the empty lines)
//   (d) the kinds ↔ top folders (kindOfFolder / topKindOf, librarySlug)
//   (e) the window rendered (desktop): the header, the tree rows + indent, the sub-header, None first + ringed when
//       current is null, the tiles with the slug, the current pick ticked, the Upload tile last "to {folder}"
//   LB1 (2026-11-04 — the Library tab; opus5-changes/2026-11-04-library-tab/BRIEF.md §6). The window is drawn through
//   LibraryBody.tsx now; its markup is the same but for the three top folders' words (NOTES: the before / after renders):
//   (f) topFolderWord — outfits → Clothing, backgrounds → Backgrounds, props → Misc, every other folder its own name —
//       and where it shows (the tree's labels, the headings, the Upload caption, the phone's folder buttons, the crumb)
//   (g) the window: the three words in its tree, no ★ chip; the phone sheet (forced) — the folder buttons, Tap to pick, the
//       bar, the None tile
//   (h) the page at desktop from `preload`: the header ("Library" · "{n} pictures in {m} folders" · search · Upload ·
//       Manage), the tree with Clothing · Backgrounds · Misc, no None tile, the ★ chip, ?folder= (the crumb, the heading),
//       the detail of a labelled outfit (its rows in order, only the present ones; the tags as words; Default for…;
//       Open original; Rename · Move to · Remove)
//   (i) the page at the phone: the second bar's folder buttons, the search row, the sub-header's Upload + Manage, no tree,
//       the detail as a tall sheet
//   (j) the URL, the label rows, the tags line, the ★ defaults, the Default for… toggle, the copy shared with the
//       character page; (k) "Default for…" calls PATCH /api/characters with the character's id (set, then cleared)
//   LB2 (2026-11-04 — opus5-changes/2026-11-04-library-references/BRIEF.md): (m) the detail's "Used in" — two uses as rows
//       "<name> · 4 Nov" linking to /history/<run>, between the rows and the actions; none → "Not used in a run yet"; nothing
//       while it loads; the phone sheet the same; the words and helpers; (n) the themed scrollbars — no
//       `scrollbar-width:thin` left in library.css / saved.css (Chrome would draw its own bar and skip the hairline one)
//   LB3 (2026-11-05 — opus5-changes/2026-11-05-library-characters-lb3/BRIEF.md §7): the page's tree is pageTree (REPINS in (h)
//       and (i), each named where it stands); (o) the model — pageTree (the characters first, then Everything's children:
//       Clothing's folders hoisted, Backgrounds, Misc, the rest), a character's folder (linked + her ★ default), the page's
//       words (the crumb, the captions, the drop's), the phone parts, Move to, addToRow / pageManageLive, the strings;
//       (p) the page's tree rendered (Characters over her rows, Everything, the hoisted rows' indent), a character's folder
//       (her grid, her empty line, a search within it), the desktop tiles draggable (not the window's, not the phone's);
//       (q) the detail's Add to… (ticks, a default-only row shown not toggled) and Remove from <name> in her folder;
//       (r) Manage's Add to… + Remove from <name>; (s) the drop overlay's words; (t) the phone page; (u) uploadPictures — the
//       drop's and the tile's path (presign with the Library's scope → POST /api/wardrobe → ONE link POST in her folder;
//       fetch stubbed); (v) the window's renders byte for byte as before LB3 (sha-256 of the three renders) and the wiring
//   LB4 (2026-11-05 — opus5-changes/2026-11-05-delete-folder-lb4/BRIEF.md §4): (w) deleting an EMPTY folder — canDeleteFolder /
//       isFixedFolder (Everything, a kind's top, a character's folder, not a path → never; a picture in it or under it → not
//       now; an empty one → yes), the words; the page's tree: a "…" (data-folder-menu) on every deletable row — not Everything,
//       Backgrounds / Misc or a character's — its menu's Delete folder live on an empty folder, off with its title on one
//       holding pictures; the phone page's sub-header button on an empty open folder only; none of it in the pick window (its
//       three renders stay byte for byte — (v)); deleteLibraryFolder → DELETE /api/wardrobe { folder } (fetch stubbed)
//   LB5 (2026-11-06 — opus5-changes/2026-11-06-library-flat-lb5/BRIEF.md; docs/LIBRARY.md "Flat (LB5)"): the Library goes FLAT —
//       ONE tree for the page AND the window (libraryTree: "Characters" over each character — her row (her Clean), Raw (+ her raw
//       folders), Clean (+ her style folders) — then Pictures); Pictures = every picture with the kind chips All · Clothing ·
//       Backgrounds · Misc (&kind=); no Everything, no path folders, no New folder at the foot. REPINS, each named where it stands:
//       (a) the tree (libraryTree's new shape); (b) the views (pageTree / folderPictures / headingOf / uploadFolderOf / newFolderPath /
//       openFolderOf / phoneFolderParts retired → kindPictures, viewPictures, headingOf(view), uploadTargetOf, newCharacterFolderPath,
//       openViewOf, phoneSubParts); (c) the empty line of a character's folder ("Nothing here yet."); (e) (g) the window's renders
//       (its tree is the page's now, the chips over Pictures); (f) the tree's labels and the captions; (h) (i) the page (the meta
//       "N pictures", the crumb "Library / Pictures", the detail's Where row, the Tags row's kind chip, no Move to in Pictures);
//       (j) the URL (&kind=); (o)–(t) LB3's model and renders → her folders and their paths; (u) uploadPictures' link POST carries
//       the path; (w) LB4's "…" — Delete folder on a folder under her Raw / Clean, New folder on Raw / Clean, none on Pictures;
//       (v) the window's sha-256 (the tree changed — F5). NEW: (x) the links' paths on the client (normalizeLinkPath,
//       readCharacterFolder, linkPathOf, canDeleteFolder for her folders, linkWardrobeItems' path); (y) "Added by" (team mode only,
//       a seeded team seed — saverName + saverRowOf); (z) Tag as (Manage) and the detail's kind chip → PATCH /api/wardrobe
//       { id, folder: the kind's top } (fetch stubbed).
//   LB6 (2026-11-06 — opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md; docs/LIBRARY.md "Cuts and Select (LB6)"): two cuts and
//       Trending's Select mode. The FIXTURE: the two ★ defaults (Elena · the labelled outfit, Aria · the red tee) became CLEAN LINKS
//       — her folders are her links only now, so the same pictures sit in the same folders and the window's three renders stay byte
//       for byte ((v) unchanged — the proof the pick window is untouched). REPINS, each named where it stands: (h) no ★ chip, no
//       "Default for" row, no Default for… / Add to… in the desktop detail, no Manage; (i) the phone's sub-header (Upload — no Manage),
//       its detail's rows; (j) the ★ / Default for… / SET_COPY pins retired → the words and helpers gone; (k) the PATCH retired → no
//       PATCH /api/characters from the Library; (o) isLinked / addToRow / pageManageLive on the labelled outfit (linked now; no
//       `locked`), the LB3 strings (defaultStays gone); (p) her row's grid (no ★), the drop wiring (the drop leaves the mode); (q) the
//       detail's Add to… → the phone's only, no locked row; (r) Manage → Select mode (start.sel; the bar in header row 1); (t) the
//       phone's sub-header. NEW: (A) the cuts; (B) the hover box / no Manage; (C) the mode in Pictures; (D) the mode in her folder;
//       (E) the bar's menus; (F) the phone's mode (the summary, the bar, Add to…); (G) the model (selectSetOf · selectAllOf · the
//       words); (H) the wiring (the hold on the phone only, the drop / Move to / Esc leave the mode, the frames used, the window
//       without `select`).
//   LB6b (2026-11-06 — opus5-changes/2026-11-06-library-drag-ghost-lb6b/BRIEF.md): NEW (I) the drag image of a drag carrying more than
//       one picture — dragStackOf (1 / 3 / 7 pictures: the front first, ≤ 3 thumbnails = the tiles' own thumbUrl(url, 200), the count of
//       the whole selection), the wiring (only past one picture; setDragImage(ghost, 48, 85); removed on the next frame) and library.css'
//       .lib-drag-ghost (off-screen, never display:none). Nothing else repinned. The DOM builder (dragGhostOf) is the harness's.
//   SD2 (2026-12-14): NEW (J) a drop's plan, writes, toast and Undo (libraryDropModel.ts). REPINNED: (p) / (H) the drop's wiring,
//       (H) the tile's gesture (useHold.ts dragAction, as Saved's), (C) the checkbox's data-selbox.
//       SD1 (2026-12-14): all of it moved to components/ui/dragGhost.ts + .css (.ui-drag-ghost), shared with Saved; the same pins.
//   FL2 (2026-12-14): NEW (K) the Filters button (libraryFilterModel.ts, LibraryFilters.tsx): the three filters, the URL, the page's
//       markup. Nothing repinned. What a static render cannot click: scripts/library-filters-walk.mts.
//        npm run library:ui-golden   (exit 0 = N/N OK)
// RD5b: the `.css` imports of the components (lightbox.css via LibrarySelect → CompareLightbox) stubbed first
import "./fixtures/css-stub.mts";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import LibraryMod from "@/components/library/Library";
import * as PageMod from "@/components/library/LibraryPage";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import {
  KIND_CHIPS,
  LIB_COPY,
  TOP_FOLDER_WORDS,
  addToRow,
  characterFolderOf,
  characterIdOf,
  characterPictures,
  dragStackOf,
  folderChoices,
  folderLabel,
  folderPathLabels,
  headingOf,
  herFolders,
  inCharacterFolder,
  isCurrent,
  isLinked,
  kindPictures,
  kindWord,
  labelRowsOf,
  libraryTree,
  librarySearch,
  linkPathWords,
  manageLive,
  newCharacterFolderPath,
  openCharacterOf,
  openViewOf,
  pageManageLive,
  pagePathLabels,
  phoneSubParts,
  readLibraryUrl,
  searchPictures,
  selectAllOf,
  selectSetOf,
  tagsLine,
  toRetag,
  topFolderWord,
  uploadCaptionOf,
  uploadTargetOf,
  usedInHref,
  usedInLine,
  viewPictures,
  viewWords,
  whereOf,
  CHARACTER_FOLDER,
  type LibCharacter,
} from "@/components/library/libraryModel";
import * as BodyMod from "@/components/library/LibraryBody";
import { dragEffectOf, dropPlanOf, moveToastOf, runMove, runMoveUndo, startsSort, type MovePlan, type MoveWrites } from "@/components/library/libraryDropModel";
import {
  FOLDER_FIXED,
  FOLDER_NOT_EMPTY,
  LIBRARY_KEY,
  LINKS_NOT_SET_UP,
  PATHS_NOT_SET_UP,
  canDeleteFolder,
  deleteLibraryFolder,
  isFixedFolder,
  isCharacterPath,
  kindOfFolder,
  librarySlug,
  linkPathOf,
  linkWardrobeItems,
  moveWardrobeItem,
  normalizeLinkPath,
  readCharacterFolder,
  topKindOf,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeUse,
} from "@/lib/wardrobe";
import { soloSeed, type TeamSeed } from "@/lib/team";
import { FILTERS_NONE, NO_MODEL, filtersIn, filtersOn, passesFilters, usableFilters, type LibraryFilters } from "@/components/library/libraryFilterModel";
import { UNKNOWN_PERSON } from "@/lib/filters/people";
import { thumbUrl } from "@/lib/thumb";
import { BRAND } from "@/lib/brand";
import { TeamProvider } from "@/lib/useTeam";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const Library = comp(LibraryMod);

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const count = (html: string, needle: string) => html.split(needle).length - 1;
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'");
const between = (html: string, open: string, close: string) => {
  const i = html.indexOf(open);
  return i < 0 ? "" : html.slice(i, html.indexOf(close, i) + close.length);
};
const attrs = (html: string, name: string) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((m) => m[1]);

// ── the fixtures ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let n = 0;
const item = (folder: string, name: string, kind: WardrobeItem["kind"] = "outfit"): WardrobeItem => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  user_id: "u",
  kind,
  folder,
  url: `https://storage.realstagram.ai/wardrobe/u/${kind}/${name}.jpg`,
  name: `${name}.jpg`,
  width: 900,
  height: 1600,
  sort: n,
  created_at: `2026-10-0${(n % 9) + 1}T10:00:00Z`,
});
// the paths are DATA (the old folders stay on the rows — the page ignores their depth)
const items: WardrobeItem[] = [
  item("elena", "grey-cropped-hoodie-set"), // [0]
  item("elena", "white-hoodie-black-shorts"), // [1]
  item("aria", "red-tee-light-barrel-jeans"), // [2] Aria · clean (LB6: was her ★ default without a link)
  item("outfits/street", "red-cropped-zip-hoodie"), // [3] Elena · clean/gym girl, Aria · raw
  item("outfits/street", "grey-oversized-hoodie"), // [4]
  item("outfits/gym", "black-crop-tee-biker"), // [5]
  item("outfits/dresses", "black-slip-dress"), // [6]
  item("backgrounds/rooms", "white-room", "background"), // [7] Elena · raw
  item("plan 3 picks", "navy-boat-neck-tee"), // [8]
  item("props/references", "car-ref", "misc"), // [9] a reference (LB2) — on the page simply a Misc picture
];
const OUTFIT = "00000000-0000-4000-8000-0000000000aa";
const DANIEL_P = "d0000000-0000-4000-8000-0000000000d1";
const labelled: WardrobeItem = {
  id: OUTFIT, user_id: "u", kind: "outfit", folder: "outfits/street",
  url: "https://storage.realstagram.ai/wardrobe/u/outfit/red-zip-set.jpg", name: "red-zip-set.jpg", width: 900, height: 1600, sort: 99, created_at: "2026-10-20T10:00:00Z",
  labels: { name: "red-zip-set", category: "full outfit", folder: "streetwear", garments: ["red cropped zip hoodie", "black biker shorts"], footwear: "white sneakers", colors: ["red", "black"], vibe: "sporty street", settings: ["street day", "gym"], quality: "good", set: "full set", accessories: [], notes: "  " },
  tags: ["red", "hoodie", "street"],
  description: "red cropped zip hoodie, black biker shorts · sporty street · street day, gym",
  uploaded_by: DANIEL_P,
};
const ELENA = "11111111-1111-4111-8111-111111111111";
const ISABELLE = "33333333-3333-4333-8333-333333333333";
const ARIA = "22222222-2222-4222-8222-222222222222";
// LB6 REPIN of the fixture: no default outfits — the two ★ defaults of before (Elena · the labelled outfit, Aria · the red tee) are
// CLEAN links (her folders are her links only); the same pictures in the same folders, so the window's renders stay byte for byte
const roster: LibCharacter[] = [
  { id: ELENA, name: "Elena/Valentine" },
  { id: ISABELLE, name: "Isabelle" },
  { id: ARIA, name: "Aria" },
];
const linksOf: Record<string, Record<string, string>> = {
  [items[3].id]: { [ELENA]: "clean/gym girl", [ARIA]: "raw" },
  [items[7].id]: { [ELENA]: "raw" },
  [OUTFIT]: { [ELENA]: "clean" },
  [items[2].id]: { [ARIA]: "clean" },
};
const all: WardrobeItem[] = [...items, labelled].map((it) => ({ ...it, characters: Object.keys(linksOf[it.id] ?? {}), paths: { ...(linksOf[it.id] ?? {}) } }));
const byId = (id: string) => all.find((x) => x.id === id)!;
const rows: WardrobeFolderRow[] = [
  // picture folders' rows (team-2026-11/12 deletes them — the page never draws them)
  { path: "plan 3 picks", made_by: "agent", created_at: "2026-10-12T09:00:00Z" },
  { path: "isabelle", made_by: "user", created_at: "2026-10-12T09:00:00Z" },
  // her empty folders
  { path: `character:${ELENA}/raw/trip`, made_by: "user", created_at: "2026-11-06T09:00:00Z" },
  { path: `character:${ISABELLE}/clean/street`, made_by: "user", created_at: "2026-11-06T09:00:00Z" },
];
const E = characterFolderOf(ELENA);
const I = characterFolderOf(ISABELLE);
const A = characterFolderOf(ARIA);
const ids = (xs: readonly WardrobeItem[]) => xs.map((x) => x.id);
const slugs = (xs: readonly WardrobeItem[]) => xs.map(librarySlug);
const PICTURES = [items[2], items[7], items[0], items[1], items[6], items[5], items[3], items[4], labelled, items[8], items[9]].map((x) => x.id);

// (a) LB5 REPIN — the ONE tree (the page's and the window's): the characters (her row · Raw · her raw folders · Clean · her style
//     folders), then Pictures. Was: Everything first, the character-named PATH folders, the kinds' folders, the rest (LB1–LB4).
const tree = libraryTree(all, rows, roster);
check("(a) the tree: per character her row (depth 0), Raw (1) + her raw folders (2), Clean (1) + her style folders (2); then Pictures", [
  tree.characters.map((f) => `${f.path.replace(ELENA, "E").replace(ISABELLE, "I").replace(ARIA, "A")}|${f.label}|${f.depth}|${f.role}|${f.count}`),
  [tree.pictures.path, tree.pictures.label, tree.pictures.depth, tree.pictures.role, tree.pictures.count],
], [
  [
    "character:E|Elena/Valentine|0|her|2", "character:E/raw|Raw|1|raw|1", "character:E/raw/trip|trip|2|sub|0", "character:E/clean|Clean|1|clean|2", "character:E/clean/gym girl|gym girl|2|sub|1",
    "character:I|Isabelle|0|her|0", "character:I/raw|Raw|1|raw|0", "character:I/clean|Clean|1|clean|0", "character:I/clean/street|street|2|sub|0",
    "character:A|Aria|0|her|1", "character:A/raw|Raw|1|raw|1", "character:A/clean|Clean|1|clean|1",
  ],
  ["", "Pictures", 0, "pictures", 11],
]);
check("(a) the rows carry her id and the link path they show (her row → \"clean\"); Pictures none; no path folder anywhere (no outfits / elena / plan 3 picks row)", [
  tree.characters.filter((f) => f.character === ELENA).map((f) => f.link), tree.pictures.character ?? null,
  [...tree.characters, tree.pictures].some((f) => ["outfits", "outfits/street", "elena", "plan 3 picks", "isabelle", "backgrounds", "props"].includes(f.path)),
], [["clean", "raw", "raw/trip", "clean", "clean/gym girl"], null, false]);
check("(a) no characters (a name-only roster — no ids) → Pictures alone; an empty Library: her Raw and Clean always, Pictures 0", [
  libraryTree(all, rows, [{ id: "", name: "Nameonly" }]).characters.length,
  libraryTree([], [], [roster[1]]).characters.map((f) => f.label), libraryTree([], [], []).pictures.count,
], [0, ["Isabelle", "Raw", "Clean"], 0]);
check("(a) a deeper folder of hers keeps its nesting (clean/gym/2 → depth 3) and its parent appears; another character's rows never leak", [
  libraryTree([{ ...all[0], characters: [ELENA], paths: { [ELENA]: "clean/gym/2" } }], [], [roster[0]]).characters.map((f) => `${f.label}:${f.depth}`),
  herFolders(all, rows, roster[1]),
], [["Elena/Valentine:0", "Raw:1", "Clean:1", "gym:2", "2:3"], ["raw", "clean", "clean/street"]]);

// (b) LB5 REPIN — the views (Pictures with a chip, her folders), the search inside a view, the words, where an upload lands
check("(b) Pictures (All) = every picture, the Library's order (folder, then sort — the paths still order it); the chips filter by kind", [
  ids(kindPictures(all, null)), slugs(kindPictures(all, "background")), slugs(kindPictures(all, "misc")), kindPictures(all, "outfit").length,
], [PICTURES, ["white-room"], ["car-ref"], 9]);
check("(b) her folders (deep): her row / Clean = Clean and every folder under it (LB6: her links only — the labelled outfit is linked at clean); Raw; a style folder; Aria's", [
  slugs(viewPictures(all, { folder: E, kind: null }, roster)), slugs(viewPictures(all, { folder: `${E}/clean/gym girl`, kind: null }, roster)), slugs(viewPictures(all, { folder: `${E}/raw`, kind: null }, roster)),
  slugs(viewPictures(all, { folder: `${A}/clean`, kind: null }, roster)), slugs(viewPictures(all, { folder: `${A}/raw`, kind: null }, roster)), viewPictures(all, { folder: I, kind: null }, roster).length,
], [["red-cropped-zip-hoodie", "red-zip-set"], ["red-cropped-zip-hoodie"], ["white-room"], ["red-tee-light-barrel-jeans"], ["red-cropped-zip-hoodie"], 0]);
check("(b) the search works INSIDE the view (a chip, her folder): every word, case aside, in the name / tags / line; empty → none", [
  slugs(searchPictures(kindPictures(all, "outfit"), "  HOODIE ") ?? []), slugs(searchPictures(viewPictures(all, { folder: E, kind: null }, roster), "hoodie") ?? []),
  (searchPictures(kindPictures(all, "background"), "hoodie") ?? []).length, searchPictures(all, "  "), (searchPictures(all, "street") ?? []).map(librarySlug),
], [["grey-cropped-hoodie-set", "white-hoodie-black-shorts", "red-cropped-zip-hoodie", "grey-oversized-hoodie", "red-zip-set"], ["red-cropped-zip-hoodie", "red-zip-set"], 0, null, ["red-zip-set"]]);
check("(b) the heading: the open row's own words (her name on her row, Raw / Clean / the folder, Pictures); a search → Results for", [
  headingOf({ folder: null, kind: null }, "", roster), headingOf({ folder: null, kind: "outfit" }, "", roster), headingOf({ folder: E, kind: null }, "", roster), headingOf({ folder: `${E}/raw`, kind: null }, "", roster),
  headingOf({ folder: `${E}/clean/gym girl`, kind: null }, "", roster), headingOf({ folder: E, kind: null }, " red ", roster), headingOf({ folder: characterFolderOf("zzz"), kind: null }, "", roster),
], ["Pictures", "Pictures", "Elena/Valentine", "Raw", "gym girl", "Results for “red”", "Pictures"]);
check("(b) the view's words (the drop, the Upload caption): Pictures / the chip's word / her path in full", [
  viewWords({ folder: null, kind: null }, roster), viewWords({ folder: null, kind: "background" }, roster), viewWords({ folder: E, kind: null }, roster), viewWords({ folder: `${E}/clean/gym girl`, kind: null }, roster),
  viewWords({ folder: `${A}/raw`, kind: null }, roster), uploadCaptionOf({ folder: null, kind: "misc" }, roster), uploadCaptionOf({ folder: `${E}/clean`, kind: null }, roster),
], ["Pictures", "Backgrounds", "Elena/Valentine", "Elena/Valentine / Clean / gym girl", "Aria / Raw", "to Misc", "to Elena/Valentine / Clean"]);
check("(b) where an upload lands: Pictures → the chip's kind's top (All → outfits); her folder → outfits + ONE link at its path (her row → clean)", [
  uploadTargetOf({ folder: null, kind: null }), uploadTargetOf({ folder: null, kind: "background" }), uploadTargetOf({ folder: null, kind: "misc" }), uploadTargetOf({ folder: E, kind: null }),
  uploadTargetOf({ folder: `${E}/raw/trip`, kind: null }), kindOfFolder(uploadTargetOf({ folder: null, kind: "background" }).folder),
], [
  { folder: "outfits", characterId: null, path: null }, { folder: "backgrounds", characterId: null, path: null }, { folder: "props", characterId: null, path: null },
  { folder: "outfits", characterId: ELENA, path: "clean" }, { folder: "outfits", characterId: ELENA, path: "raw/trip" }, "background",
]);
check("(b) the window opens (F5): outfits → Pictures · Clothing, backgrounds → Backgrounds, props → Misc, one of her folders → it, any other path / none → Pictures · All", [
  openViewOf("outfits"), openViewOf("backgrounds"), openViewOf("props"), openViewOf(`${E}/raw`), openViewOf("outfits/street"), openViewOf(undefined), openViewOf("props/references"),
], [{ folder: null, kind: "outfit" }, { folder: null, kind: "background" }, { folder: null, kind: "misc" }, { folder: `${E}/raw`, kind: null }, { folder: null, kind: null }, { folder: null, kind: null }, { folder: null, kind: null }]);
check("(b) current by id or url; manage: Rename at exactly 1, Tag as / Move to / Remove at ≥ 1", [
  [isCurrent(items[0], items[0].id), isCurrent(items[0], items[0].url), isCurrent(items[0], null)], [manageLive(0), manageLive(1), manageLive(2)],
], [[true, true, false], [{ rename: false, move: false, remove: false }, { rename: true, move: true, remove: true }, { rename: false, move: true, remove: true }]]);
check("(b) a new folder of hers: under Raw / Clean / a folder of hers (her row → Clean); not a name, \"..\", or not one of hers → none", [
  newCharacterFolderPath(`${E}/clean`, " gym girl "), newCharacterFolderPath(E, "lounge"), newCharacterFolderPath(`${E}/raw`, "trip 2"), newCharacterFolderPath(`${E}/clean/gym girl`, "2"),
  newCharacterFolderPath(`${E}/clean`, "  "), newCharacterFolderPath(`${E}/clean`, "a/../b"), newCharacterFolderPath("outfits", "x"), newCharacterFolderPath("", "x"),
], [`${E}/clean/gym girl`, `${E}/clean/lounge`, `${E}/raw/trip 2`, `${E}/clean/gym girl/2`, null, null, null, null]);
check("(b) the phone's second row: her folders with the parent faint (Raw/ · trip), Raw / Clean alone", [phoneSubParts({ link: "raw/trip" }), phoneSubParts({ link: "clean" }), phoneSubParts({ link: "clean/gym/2" })], [
  { parent: "Raw/", leaf: "trip" }, { parent: "", leaf: "Clean" }, { parent: "Clean/gym/", leaf: "2" },
]);

// (c) strings
check("(c) the None tile", [LIB_COPY.noneTitle, LIB_COPY.noneLines, LIB_COPY.noneCaption], ["None · keeps own clothes", ["Keeps", "own clothes"], "None"]);
check("(c) counts", [LIB_COPY.count(1), LIB_COPY.count(15), LIB_COPY.count(1240)], ["1 picture", "15 pictures", "1,240 pictures"]);
check("(c) the manage label", [LIB_COPY.selectLabel(0), LIB_COPY.selectLabel(2)], ["Select pictures", "2 selected"]);
// LB5 REPIN: a character's empty folder reads "Nothing here yet." (was "Nothing linked yet — add from Everything." — Everything is gone)
check("(c) empty lines", [LIB_COPY.emptySearch, LIB_COPY.emptyFolder, LIB_COPY.nothingLinked], ["Nothing matches. Try another word.", "Nothing in this folder yet.", "Nothing here yet."]);
check("(c) the header + hint words", [LIB_COPY.title, LIB_COPY.search, LIB_COPY.upload, LIB_COPY.manage, LIB_COPY.done, LIB_COPY.closeTip, LIB_COPY.hint, LIB_COPY.hintPhone], [
  "Library", "Search the library", "Upload", "Manage", "Done", "Close (esc)", "Click to pick", "Tap to pick",
]);
// TR1 REPIN (2026-11-25): a removed picture goes to the Trash for 30 days (was "The file stays in storage" — still true, docs/TRASH.md)
check("(c) the remove confirm says it goes to the Trash", [LIB_COPY.removeTitle(1, "black-slip-dress"), LIB_COPY.removeTitle(3, ""), LIB_COPY.removeBody(1).includes("restore it there any time")], [
  "Remove black-slip-dress?", "Remove 3 pictures?", true,
]);
check("(c) LB5's words: Pictures · Raw · Clean · All · Tag as · Added by · the kinds' row; the 503's words name phase-cc", [
  LIB_COPY.pictures, LIB_COPY.raw, LIB_COPY.clean, LIB_COPY.all, LIB_COPY.tagAs, LIB_COPY.addedBy, LIB_COPY.kinds, LIB_COPY.pathsNotSetUp, LIB_COPY.pathsNotSetUp === PATHS_NOT_SET_UP,
  KIND_CHIPS.map(kindWord), LIB_COPY.meta(1), LIB_COPY.meta(545),
], [
  "Pictures", "Raw", "Clean", "All", "Tag as", "Added by", "Kinds", "Character folders are not set up yet — run supabase/phase-cc-character-link-paths.sql first.", true,
  ["All", "Clothing", "Backgrounds", "Misc"], "1 picture", "545 pictures",
]);

// (d) kinds ↔ folders (wardrobe.ts — unchanged: the paths are data)
check("(d) kindOfFolder", ["outfits/gym", "backgrounds", "props/cars", "elena", ""].map(kindOfFolder), ["outfit", "background", "misc", "outfit", "outfit"]);
check("(d) topKindOf (a move outside the three keeps the kind)", ["props/x", "plan 3 picks"].map(topKindOf), ["misc", null]);
check("(d) the slug", [librarySlug({ name: "grey-cropped-hoodie-set.jpg" }), librarySlug({ name: "x.PNG" }), librarySlug({ name: null })], ["grey-cropped-hoodie-set", "x", "picture"]);

// (e) LB5 REPIN — the window (desktop): its tree is the page's now (F5) — "Characters" over her rows, Pictures last, no "…", no
//     New folder; `folder: "outfits"` opens Pictures with the Clothing chip lit. The header, None, the tiles, the tick: as before.
const winPreload = { items: all, folders: rows, characters: roster.map((c) => c.name), roster };
const html = renderToStaticMarkup(h(Library, { for: "Sidewalk", folder: "outfits", current: items[0].id, onClose: () => {}, preload: winPreload }));
check("(e) the dialog + title + context", [count(html, 'role="dialog" aria-label="Library"'), count(html, ">Library<"), count(html, 'Picking an outfit for <span class="who">Sidewalk</span>')], [1, 1, 1]);
check("(e) the header controls", [count(html, 'placeholder="Search the library"'), count(html, ">Upload<"), count(html, ">Manage<"), count(html, 'title="Close (esc)"')], [1, 2, 1, 1]);
const winNav = between(html, '<nav class="lib-tree" aria-label="Folders">', "</nav>");
check("(e) the tree: \"Characters\" + the 12 rows of her folders + Pictures (lit — the chip is Clothing), her style folder at 44 px; no \"…\", no New folder, no path folder", [
  count(winNav, 'class="lib-frow'), count(winNav, '<span class="lib-tgrp">Characters</span>'), count(winNav, 'class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder=""'),
  count(winNav, `style="padding-left:44px" data-folder="${E}/clean/gym girl"`), count(html, "data-folder-menu"), count(html, ">New folder<"), count(winNav, 'data-folder="outfits'),
], [13, 1, 1, 1, 0, 0, 0]);
check("(e) the kind chips over the grid: All · Clothing (lit) · Backgrounds · Misc; the sub-header Pictures · 9 pictures · Click to pick", [
  [...between(html, '<div class="lib-chips" role="group" aria-label="Kinds">', "</div>").matchAll(/<button type="button" class="lib-chip( on)?" aria-pressed="(true|false)" data-kind="([a-z]*)">([^<]+)<\/button>/g)].map((m) => `${m[1] ? "*" : ""}${m[4]}:${m[3]}`),
  count(html, '<span class="h">Pictures</span>'), count(html, ">9 pictures<"), count(html, ">Click to pick<"),
], [["All:", "*Clothing:outfit", "Backgrounds:background", "Misc:misc"], 1, 1, 1]);
check("(e) None first (not ringed: a picture is current), the nine clothing tiles, Upload last \"to Clothing\"", [
  html.indexOf("None · keeps own clothes") < html.indexOf("grey-cropped-hoodie-set"), count(html, 'class="lib-tile none"'), count(html, 'class="lib-tile cur"'), count(html, 'class="lib-tile" ') + count(html, 'class="lib-tile cur"'),
  count(html, 'title="Upload to this folder"'), count(html, ">to Clothing<"), html.lastIndexOf("Upload to this folder") > html.lastIndexOf("navy-boat-neck-tee"),
], [true, 1, 1, 9, 1, 1, true]);
check("(e) the current pick ticked, its caption in ink", [count(html, 'class="badge"'), count(html, '<span class="cap ink">grey-cropped-hoodie-set</span>')], [1, 1]);
const none = renderToStaticMarkup(h(Library, { folder: `${I}/clean/street`, current: null, onClose: () => {}, preload: winPreload }));
check("(e) current null → None ringed; one of her empty folders open (her rows are pickable here too): its row lit, \"Nothing here yet.\"; no context line, no chips", [
  count(none, 'class="lib-tile none cur"'), count(none, `class="lib-frow on" style="padding-left:44px" aria-current="true" data-folder="${I}/clean/street"`), count(none, "Nothing here yet."),
  count(none, "Picking an outfit for"), count(none, "lib-chips"),
], [1, 1, 1, 0, 0]);

// (f) the three words (topFolderWord — the kinds' tags now)
check("(f) topFolderWord: the three kinds in Daniel's words, every other folder its own name (case kept)", [
  topFolderWord("outfits"), topFolderWord("backgrounds"), topFolderWord("props"), topFolderWord("elena"), topFolderWord("plan 3 picks"), topFolderWord("Outfits"), topFolderWord(""),
], ["Clothing", "Backgrounds", "Misc", "elena", "plan 3 picks", "Outfits", ""]);
check("(f) the one map (kind → word)", TOP_FOLDER_WORDS, { outfit: "Clothing", background: "Backgrounds", misc: "Misc" });
check("(f) folderLabel / folderPathLabels (still the words of a path)", [["outfits", "outfits/street", "props", "props/cars"].map(folderLabel), folderPathLabels("outfits/street"), folderPathLabels("")], [["Clothing", "street", "Misc", "cars"], ["Clothing", "street"], []]);
// LB5 REPIN: the tree's labels are her folders' (was the path folders' — "elena", "Clothing", "street", "Backgrounds", …)
check("(f) the tree's labels and the chips' words", [tree.characters.slice(0, 5).map((f) => f.label), KIND_CHIPS.map(kindWord)], [["Elena/Valentine", "Raw", "trip", "Clean", "gym girl"], ["All", "Clothing", "Backgrounds", "Misc"]]);
check("(f) display only: the kinds and the paths stay", [kindOfFolder("outfits/street"), kindOfFolder("props"), byId(items[3].id).folder, byId(items[9].id).folder], ["outfit", "misc", "outfits/street", "props/references"]);

// (g) LB5 REPIN — the window's phone sheet: row 1 = the characters + Pictures, row 2 = the kind chips (Pictures open)
check("(g) the window has no ★ chip and no page parts", [count(html, 'class="star"'), count(html, "libp-"), count(none, 'class="star"'), count(html, 'draggable="true"')], [0, 0, 0, 0]);
const winPhone = renderToStaticMarkup(h(Library, { for: "Sidewalk", folder: "backgrounds", current: null, phone: true, onClose: () => {}, preload: winPreload }));
const btnsOf = (x: string, open: string) =>
  [...between(x, open, "</nav>").matchAll(/<button type="button" class="lib-fbtn( on)?" aria-pressed="(?:true|false)"(?: data-kind="[a-z]*")?>([\s\S]*?)<\/button>/g)].map((m) => {
    const k = /<span class="k tnum">(\d+)<\/span>/.exec(m[2])?.[1] ?? "";
    return `${m[1] ? "*" : ""}${text(m[2].replace(/<span class="k tnum">\d+<\/span>/, ""))}${k ? `:${k}` : ""}`;
  });
check("(g) the window's phone sheet: the scrim button, the grabber, row 1 (the characters with her Clean's count, Pictures lit), row 2 the chips (Backgrounds lit), Tap to pick, the bar, None ringed, no tree", [
  count(winPhone, '<div class="lib-root phone" data-testid="library">'), count(winPhone, 'class="lib-scrim" aria-label="Close the Library"'), count(winPhone, 'class="lib-grab"'),
  btnsOf(winPhone, '<nav class="lib-fbtns" aria-label="Folders">'), btnsOf(winPhone, '<nav class="lib-fbtns lib-fbtns2" aria-label="Kinds">'),
  count(winPhone, ">Tap to pick<"), count(winPhone, 'class="lib-bar"'), count(winPhone, 'class="lib-tile none cur"'), count(winPhone, 'class="lib-tree"'), count(winPhone, ">1 picture<"),
], [1, 1, 1, ["Elena/Valentine:2", "Isabelle", "Aria:1", "*Pictures:11"], ["All", "Clothing", "*Backgrounds", "Misc"], 1, 1, 1, 0, 1]);

// (h) LB5 REPIN — the page at desktop
const pagePreload = { items: all, folders: rows, characters: roster.map((c) => c.name), roster };
const pushed: string[] = [];
const router = { push: (u: string) => pushed.push(u), replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
const PageComp = comp((PageMod as unknown as { default: unknown }).default ?? PageMod) as unknown as (p: unknown) => null;
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
const TEAM: TeamSeed = { ...soloSeed(DANIEL_P, "Daniel"), mode: true, people: [{ id: DANIEL_P, name: "Daniel" }, { id: "e0000000-0000-4000-8000-0000000000e2", name: "Adam" }] };
const page = (qs: string, props: Record<string, unknown> = {}, team?: TeamSeed) => {
  const el = h(AppRouterContext.Provider, { value: router }, h(SearchParamsContext.Provider, { value: new URLSearchParams(qs) }, h(PageComp as never, { preload: pagePreload, ...props } as never)));
  return renderToStaticMarkup(team ? h(TeamProvider, { team, children: el }) : el);
};
const qsOf = (folder: string, more = "") => `folder=${encodeURIComponent(folder)}${more}`;
const pg = page("");
// LB6 REPIN: no Manage (Select mode replaces it — the hover box / the hold enter it; (B))
check("(h) the page: its root, the header — Library / Pictures · \"11 pictures\" (the meta has no folder count) · search · Upload; no Manage (LB6)", [
  count(pg, 'class="libp-root" data-testid="library-page"'), /<button type="button" class="t">Library<\/button><span class="c"><span class="sl">\/<\/span><span class="h">Pictures<\/span><\/span><\/nav>/.test(pg),
  count(pg, '<span class="tr-meta">11 pictures</span>'), count(pg, 'placeholder="Search the library"'), count(pg, ">Upload<"), count(pg, ">Manage<"), count(pg, 'role="dialog"'),
], [1, true, 1, 1, 2, 0, 0]);
const nav = between(pg, '<nav class="lib-tree libp-tree" aria-label="Folders">', "</nav>");
check("(h) the page's tree: the 12 rows of her folders + Pictures (lit) — no Everything, no path folder, no New folder at the foot", [
  attrs(nav, "data-folder").map((p) => p.replace(ELENA, "E").replace(ISABELLE, "I").replace(ARIA, "A")), count(nav, 'class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder=""'),
  count(pg, "Everything"), count(pg, ">New folder<"),
], [
  ["all-outfits", /* RD1k REPIN (12-06): Library › All outfits first */ "character:E", "character:E/raw", "character:E/raw/trip", "character:E/clean", "character:E/clean/gym girl", "character:I", "character:I/raw", "character:I/clean", "character:I/clean/street", "character:A", "character:A/raw", "character:A/clean", ""],
  1, 0, 0,
]);
check("(h) Pictures: the kind chips (All lit), no None tile, no pick hint, the sub-header Pictures · 11 pictures, the Upload tile \"to Pictures\"", [
  count(pg, '<button type="button" class="lib-chip on" aria-pressed="true" data-kind="">All</button>'), count(pg, 'class="lib-tile none'), count(pg, "Click to pick"),
  count(pg, '<span class="h">Pictures</span><span class="c tnum">11 pictures</span>'), count(pg, ">to Pictures<"),
  count(pg, '<div class="tr-scroll libp-scroll"><div class="lib-gridwrap" data-testid="library-grid"><div class="lib-chips" role="group" aria-label="Kinds">'),
], [1, 0, 0, 1, 1, 1]);
// LB6 REPIN: the ★ chip is gone (was 2 — Elena's and Aria's defaults)
check("(h) no ★ chip on any tile (LB6 — the default outfit left the Library's UI)", [count(pg, 'class="star"'), count(pg, "★")], [0, 0]);
const gridIds = (x: string) => attrs(between(x, '<div class="lib-grid">', 'title="Upload to this folder"'), "data-id");
const bgc = page("kind=background");
check("(h) ?kind=background: the chip lit, the grid = the one background, \"to Backgrounds\"; an old ?folder=outfits link → Pictures · Clothing; ?folder=<a path folder> → Pictures · All", [
  count(bgc, 'class="lib-chip on" aria-pressed="true" data-kind="background"'), gridIds(bgc), count(bgc, ">to Backgrounds<"),
  count(page("folder=outfits"), 'class="lib-chip on" aria-pressed="true" data-kind="outfit"'), gridIds(page("folder=outfits%2Fstreet")).length,
], [1, [items[7].id], 1, 1, 11]);
check("(h) ?q= → the results heading (inside the chip: a background search finds no hoodie)", [count(page("q=hoodie"), "Results for “hoodie”"), gridIds(page("q=hoodie&kind=background")).length, count(page("q=hoodie&kind=background"), "Nothing matches.")], [1, 0, 1]);
const det = page("", { open: OUTFIT });
check("(h) the detail: the right panel, the grid narrows (root .detail), the open tile ringed without a tick", [
  count(det, 'class="libp-root detail"'), count(det, '<aside class="libp-detail" aria-label="Picture">'), count(det, `class="lib-tile cur" title="red-zip-set" data-id="${OUTFIT}"`), count(det, 'class="badge"'),
], [1, 1, 1, 0]);
const rowsOf = (x: string) => [...x.matchAll(/<div class="kv" data-row="([a-z]+)"><span class="l">([^<]+)<\/span><span class="v">([\s\S]*?)<\/span><\/div>(?=<div class="kv"|<\/div>)/g)].map((m) => [m[1], m[2], text(m[3])]);
check("(h) the detail's title + rows: Name · Where (Pictures) · the labels in order, only the present ones · Tags (the kind chip first, then the agent's tags); no Added by outside team mode; LB6: no Default for row", [
  count(det, '<span class="t" title="red cropped zip hoodie, black biker shorts · sporty street…">red cropped zip hoodie, black biker shorts · sporty street…</span>'),
  rowsOf(det),
], [1, [
  // RD1i REPIN: Rename sits in the Name row; Where left the rows (the Location section's crumbs); Tags before the labels
  ["name", "Name", "red-zip-setRename"],
  ["description", "Description", "red cropped zip hoodie, black biker shorts · sporty street · street day, gym"],
  ["tags", "Tags", "Clothingred, hoodie, street"],
  ["category", "Category", "full outfit"],
  ["garments", "Garments", "red cropped zip hoodie, black biker shorts"],
  ["footwear", "Footwear", "white sneakers"],
  ["colors", "Colors", "red, black"],
  ["vibe", "Vibe", "sporty street"],
  ["settings", "Settings", "street day, gym"],
  ["set", "Set", "full set"],
  ["quality", "Quality", "good"],
  // LB6 REPIN: no ["default", "Default for", "Elena/Valentine"] row
]]);
// LB6 REPIN: no Default for… (was 1), no Add to… on the desktop (was 1 — the desktop drags a tile onto her rows)
check("(h) the detail's actions in Pictures: the labels note, Open original (the URL, a new tab), Rename · Remove — no Move to (LB5: the kind chip), no Default for…, no Add to… (LB6)", [
  count(det, LIB_COPY.labelsNote), count(det, ">Default for…<"), count(det, "data-add-to"), count(det, `href="${labelled.url}" target="_blank" rel="noopener noreferrer" title="${LIB_COPY.openOriginalTip}" data-tip="Open original" data-tip-say="${LIB_COPY.openOriginalTip}">Open original<`), // RD1i REPIN: + its hover tip
  [">Rename<", ">Remove<", ">Move to<"].map((w) => count(det, w)), count(det, "libp-rename"),
], [1, 0, 0, 1, [1, 1, 0], 0]);
const bg = page("", { open: items[7].id });
check("(h) a background's detail: no Default for… (none anywhere since LB6), no labels → the agent's line; its kind chip reads Backgrounds", [count(bg, ">Default for…<"), count(bg, LIB_COPY.labelsNone), rowsOf(bg).map((r) => r[0]), count(bg, 'data-kind-chip="background">Backgrounds')], [0, 1, ["name", "tags", "labels"], 1]); // RD1i REPIN: the Labels row says none (was the note); no Where row
check("(h) a stale ?open (a removed picture) draws no panel", count(page("", { open: "00000000-0000-4000-8000-0000000000ff" }), "libp-detail"), 0);

// (i) LB5 REPIN — the page at the phone: row 1 in the bar (the characters, Pictures), row 2 at the top of the scroller (the chips)
const ph = page("", { phone: true });
// LB6 REPIN: the sub-header carries Upload alone (Manage is gone — the phone's hold enters Select mode)
check("(i) the phone page: row 1 (the characters + Pictures lit), row 2 the chips (All lit), the search row, the sub-header with Upload (no Manage — LB6), the 3-across grid's root, no tree, no header bands", [
  count(ph, 'class="libp-root phone" data-testid="library-page"'), btnsOf(ph, '<div class="tr-sub libp-psub"><nav class="lib-fbtns" aria-label="Folders">'),
  btnsOf(ph, '<nav class="lib-fbtns lib-fbtns2 libp-psub2" aria-label="Kinds">'), count(ph, '<div class="tr-scroll libp-scroll"><nav class="lib-fbtns lib-fbtns2 libp-psub2"'),
  /<div class="lib-sub libp-psubl"><span class="h">Pictures<\/span><span class="c tnum">11 pictures<\/span><span class="sp"><\/span><button type="button" class="lib-btn">[\s\S]*?Upload<\/button><\/div>/.test(ph),
  count(ph, 'class="lib-tree'), count(ph, "tr-heads"), count(ph, 'class="lib-bar'), count(ph, "lib-chips"),
], [1, ["All outfits", /* RD1k REPIN (12-06): Library › All outfits first */ "Elena/Valentine:2", "Isabelle", "Aria:1", "*Pictures:11"], ["*All", "Clothing", "Backgrounds", "Misc"], 1, true, 0, 0, 0, 0]);
const phDet = page("", { phone: true, open: OUTFIT });
// LB6 REPIN: 12 rows (was 13 — the Default for row is gone)
check("(i) the phone detail: a tall sheet titled with the outfit's name, the same rows (phone sizes), Done closes", [
  count(phDet, '<section class="hl-sheet tall" aria-label="red cropped zip hoodie, black biker shorts · sporty street…">'), count(phDet, 'class="libp-dbody ph"'), rowsOf(phDet).length, count(phDet, ">Done<"), count(phDet, "libp-detail"),
], [1, 1, 11, 1, 0]); // RD1i REPIN: 11 rows (Where left for the Location section)

// (j) the model's page helpers
// LB5 REPIN: the URL carries &kind= (the chip) and ?folder= is one of her folders only (an old path → Pictures, a kind's top → its chip)
check("(j) the URL: read (her folder normalized; a kind's top → its chip; any other path → Pictures; a bad kind → All; q ≤ 120) and written (Pictures, All and no search left out)", [
  readLibraryUrl(new URLSearchParams(`folder=${encodeURIComponent(` ${E}//clean `)}&q=red`)), readLibraryUrl(new URLSearchParams("folder=outfits&kind=misc")), readLibraryUrl(new URLSearchParams("folder=a/../b")),
  readLibraryUrl(new URLSearchParams("kind=background")), readLibraryUrl(new URLSearchParams("kind=shoes")), readLibraryUrl(null), readLibraryUrl(new URLSearchParams(`q=${"x".repeat(200)}`)).q.length,
  librarySearch({ folder: `${E}/clean/gym girl`, kind: null, q: " red " }), librarySearch({ folder: null, kind: "background", q: "" }), librarySearch({ folder: null, kind: null, q: "  " }),
], [
  { folder: `${E}/clean`, kind: null, q: "red" }, { folder: null, kind: "misc", q: "" }, { folder: null, kind: null, q: "" }, { folder: null, kind: "background", q: "" }, { folder: null, kind: null, q: "" },
  { folder: null, kind: null, q: "" }, 120, `folder=${encodeURIComponent(`${E}/clean/gym girl`).replace(/%20/g, "+")}&q=red`, "kind=background", "",
]);
check("(j) labelRowsOf: the shape's fields in order, lists joined, empty / non-text / unknown keys left out; not an object → none", [
  labelRowsOf({ notes: "keep  the zip  open", category: "top", garments: ["white tee", "", 3], season: "summer", extra: "x", coverage: 7 }).map((r) => `${r.label}: ${r.value}`),
  labelRowsOf([]), labelRowsOf(null), labelRowsOf("x"),
], [["Category: top", "Garments: white tee", "Season: summer", "Notes: keep the zip open"], [], [], []]);
check("(j) tagsLine: words, not chips", [tagsLine(["red", " street ", ""]), tagsLine(undefined)], ["red, street", ""]);
// LB6 REPIN: the ★ defaults (defaultsByItem · starChip), the Default for… toggle (defaultPatchOf · canBeDefault) and the words shared
// with the character page (LIB_COPY.defaultClear = SET_COPY.outfitClear) are retired — both sides' words are gone
const ModelNs = (await import("@/components/library/libraryModel")) as unknown as Record<string, unknown>;
const SetMod = await import("@/components/characters/CharacterSettings");
const SET_COPY = named<Record<string, unknown>>(SetMod, "SET_COPY");
const copyKeys = Object.keys(LIB_COPY);
check("(j) LB6: the default outfit's helpers and words are gone — the model's (defaultsByItem, starChip, defaultPatchOf, canBeDefault), LIB_COPY's (default…, noCharacters), SET_COPY's (outfit…); Open original stays", [
  ["defaultsByItem", "starChip", "defaultPatchOf", "canBeDefault"].filter((k) => k in ModelNs), copyKeys.filter((k) => /^default|^noCharacters$/.test(k)), Object.keys(SET_COPY).filter((k) => /^outfit/.test(k)), LIB_COPY.openOriginal,
], [[], [], [], "Open original"]);
check("(j) the page's strings carry no host name", /atlas|openrouter|runpod/i.test(text(pg + det + ph + phDet)), false);

// (l) the search finds a tag, the derived line (past the 60 a display name keeps), every word somewhere; an unrelated word nothing
{
  const knit: WardrobeItem = {
    ...items[0], id: "00000000-0000-4000-8000-0000000000bb", folder: "outfits/knits", name: "pic-001.jpg",
    tags: ["seersucker", "Autumn"], labels: {}, description: "cream cable knit sweater, wide-leg trousers, brown loafers · cozy autumn · city weekend",
  };
  const pool = [...all, knit];
  const found = (q: string) => (searchPictures(pool, q) ?? []).map((it) => it.id);
  check("(l) search: a tag only (any case) · the line only (a word past the display name's 60) · two words from two fields · an unrelated word · the file name still", [
    found("seersucker"), found("SEERSUCKER"), found("weekend"), found("cable knit"), found("seersucker loafers"), found("tuxedo"), found("seersucker tuxedo"), found("pic-001"),
  ], [[knit.id], [knit.id], [knit.id], [knit.id], [knit.id], [], [], [knit.id]]);
  const viaUrl = renderToStaticMarkup(h(AppRouterContext.Provider, { value: router }, h(SearchParamsContext.Provider, { value: new URLSearchParams("q=seersucker") }, h(PageComp as never, { preload: { ...pagePreload, items: pool } } as never))));
  check("(l) search through the body (?q=seersucker): the results heading, the one tag match, nothing else", [count(viaUrl, "Results for “seersucker”"), count(viaUrl, `data-id="${knit.id}"`), count(viaUrl, 'class="lib-tile"'), count(viaUrl, ">1 picture<")], [1, 1, 1, 1]);
}

// (m) LB2: the detail's "Used in"
{
  const R1 = "c0000000-0000-4000-8000-000000000001";
  const R2 = "c0000000-0000-4000-8000-000000000002";
  const two: WardrobeUse[] = [
    { runId: R2, at: "2026-11-04T12:00:00.000Z", name: "Image · Nano Banana 2", status: "running" },
    { runId: R1, at: "2026-10-30T12:00:00.000Z", name: "Video", status: "succeeded" },
  ];
  const used = page("", { open: OUTFIT, uses: { [OUTFIT]: two } });
  // RD1i REPIN: Used in is a Details row (was its own block under the rows)
  const block = /<div class="kv" data-row="uses" data-uses="2"><span class="l">Used in<\/span><span class="v"><span class="libp-uses">(.*?)<\/span><\/span><\/div>/.exec(used);
  const links = [...(block?.[1] ?? "").matchAll(/<a data-run="([^"]+)" data-status="([^"]+)" href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2], m[3], m[4]]);
  check("(m) two uses: one row each, newest first as given — \"<name> · 4 Nov\" linking to the run's History page (/history/<run>)", links, [
    [R2, "running", `/history/${R2}`, "Image · Nano Banana 2 · 4 Nov"],
    [R1, "succeeded", `/history/${R1}`, "Video · 30 Oct"],
  ]);
  check("(m) the row sits between Tags and the labels, above the actions (RD1i REPIN)", /<div class="kv" data-row="tags">[\s\S]*?<div class="kv" data-row="uses" data-uses="2">[\s\S]*?<div class="kv" data-row="category">[\s\S]*?<div class="acts libp-acts">/.test(used), true);
  const noUse = page("", { open: OUTFIT, uses: { [OUTFIT]: [] } });
  check("(m) no use → \"Not used in a run yet\" in the mute words, no list", [
    count(noUse, '<div class="kv" data-row="uses" data-uses="0"><span class="l">Used in</span><span class="v"><span class="faint">Not used in a run yet</span></span></div>'), count(noUse, "<ul>"),
  ], [1, 0]);
  check("(m) while the uses load (not read yet) → nothing drawn, no spinner", [count(page("", { open: OUTFIT }), "libp-uses"), count(page("", { open: OUTFIT }), "Not used")], [0, 0]);
  const phUsed = page("", { phone: true, open: OUTFIT, uses: { [OUTFIT]: two } });
  check("(m) the phone sheet draws the same block (one body)", [count(phUsed, 'class="libp-dbody ph"'), count(phUsed, '<div class="kv" data-row="uses" data-uses="2">'), count(phUsed, `href="/history/${R1}"`)], [1, 1, 1]);
  check("(m) the words and the helpers: Used in · Not used in a run yet; the History link encoded; a line without a date when the time is none", [
    LIB_COPY.usedIn, LIB_COPY.notUsed, usedInHref("fde5/x"), usedInLine({ name: "Video", at: "nope" }), usedInLine({ name: "Copy", at: "2026-11-04T12:00:00Z" }),
  ], ["Used in", "Not used in a run yet", "/history/fde5%2Fx", "Video", "Copy · 4 Nov"]);
}

// (n) LB2: the themed scrollbars — an element with `scrollbar-width:thin` gets Chrome's own bar (≥ 121 ignores its
// ::-webkit-scrollbar rules); the hairline bar (hairline.css) needs none
const cssOf = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
check("(n) no scrollbar-width:thin in library.css and saved.css", ["src/components/library/library.css", "src/components/saved/saved.css"].map((p) => /scrollbar-width\s*:\s*thin/.test(cssOf(p))), [false, false]);
check("(n) the hairline rules stay where they are (hairline.css: 6 px, the Firefox fallback)", [/html ::-webkit-scrollbar\{width:6px;height:6px\}/.test(cssOf("src/app/hairline.css")), /@supports not selector\(::-webkit-scrollbar\)\{html \*\{scrollbar-width:thin;/.test(cssOf("src/app/hairline.css"))], [true, true]);

// (k) LB6 REPIN — Default for… → PATCH /api/characters is retired: nothing in the Library (or the character page's settings) writes
//     characters.default_outfit_id any more; the column and its readers outside stay (the Studio, the routes, the MCP — dormant)
{
  const libSrc = ["LibraryDetail.tsx", "LibraryPage.tsx", "LibraryBody.tsx", "CharacterFolder.tsx", "LibrarySelect.tsx", "libraryModel.ts"].map((f) => readFileSync(new URL(`../src/components/library/${f}`, import.meta.url), "utf8")).join("\n");
  const setSrc = readFileSync(new URL("../src/components/characters/CharacterSettings.tsx", import.meta.url), "utf8");
  const code = (x: string) => x.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join("\n");
  check("(k) LB6: no writer of the default outfit — no updateCharacter / default_outfit_id in the Library's code (comments aside), no writeDefaultFor export; the settings sheet: no default_outfit_id patch, no Library pick, no default-outfit row", [
    /updateCharacter|default_outfit_id/.test(code(libSrc)), named<unknown>(PageMod, "writeDefaultFor") === undefined,
    /default_outfit_id|openLibrary|data-testid="default-outfit"/.test(code(setSrc)),
  ], [false, true, false]);
}

// ── LB3 → LB5: the characters' folders (her Raw · Clean · her folders), the links' paths, the drop ─────────────────────────────
// LB5 REPIN (v): the window's renders from this tree — desktop (Pictures · Clothing), None + Isabelle's empty style folder, the phone sheet (Backgrounds)
const WINDOW_SHAS: [number, string][] = [
  [12313, "f331263f61b7ebac818c213197d83f5e9d082d2832f14ca936ec25ebe44c4538"], // RD4 REPIN (12-07): « Characters » above the scrolling list, Pictures below it (same bytes, moved)
  [7953, "df05e6fb2679893d7a4820ceac648aa87fcacfbe24e32c07cfda63c4f1321c59"],
  [5396, "b707cd819da0917bbbb346b27494c996d23ef35acaa1dd5e81927e479c5896d4"],
];
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// (o) LB5 REPIN of LB3's model — a picture's place in her folders is its link's PATH (LB6: links only — no ★ default in her Clean)
{
  const hoodie = byId(items[3].id);
  const room = byId(items[7].id);
  const lab = byId(OUTFIT);
  // LB6 REPIN of the fixture: the labelled outfit is LINKED at clean now (it was her ★ default without a link) — wardrobe.ts linkPathOf
  // itself is untouched (it still reads a default when handed one; the Library never hands it one)
  check("(o) linkPathOf (wardrobe.ts, unchanged): the link's path; linked without a path read → raw; else none", [
    linkPathOf(hoodie, roster[0]), linkPathOf(hoodie, roster[2]), linkPathOf(room, roster[0]), linkPathOf(lab, roster[0]), linkPathOf(lab, roster[1]),
    linkPathOf({ id: "x", characters: [ELENA] }, roster[0]), linkPathOf(hoodie, { id: "" }),
  ], ["clean/gym girl", "raw", "raw", "clean", null, "raw", null]);
  // LB6 REPIN: isLinked(the labelled outfit, Elena) → true (it is a Clean link now; was false — her default without a link)
  check("(o) isLinked (a row) vs inCharacterFolder (deep at a path — her row's Clean holds the style folders)", [
    isLinked(hoodie, roster[0]), isLinked(lab, roster[0]), inCharacterFolder(hoodie, roster[0], "clean"), inCharacterFolder(hoodie, roster[0], "clean/gym girl"), inCharacterFolder(hoodie, roster[0], "raw"),
    inCharacterFolder(lab, roster[0], "clean"), inCharacterFolder(lab, roster[0], "raw"), inCharacterFolder(lab, roster[0]), inCharacterFolder(hoodie, roster[1]),
  ], [true, true, true, true, false, true, false, true, false]);
  // LB6 NEW: a character as the API answers it (it may still carry a default_outfit_id) never puts that picture in her folders
  const apiElena = { id: ELENA, name: "Elena/Valentine", default_outfit_id: items[0].id };
  const plain = byId(items[0].id);
  check("(o) LB6: her folders are her LINKS only — a character carrying a default_outfit_id (the API's shape): that picture is not in her Clean, not in her tree's counts, Where says Pictures; wardrobe.ts linkPathOf would still read it (untouched)", [
    inCharacterFolder(plain, apiElena), inCharacterFolder(plain, apiElena, "clean"), characterPictures(all, apiElena).map((x) => x.id).includes(plain.id), whereOf(plain, E, [apiElena]),
    libraryTree(all, rows, [apiElena]).characters[0].count, addToRow([plain], apiElena, "clean"), linkPathOf(plain, apiElena),
  ], [false, false, false, "Pictures", 2, { on: false, link: true }, "clean"]);
  check("(o) characterPictures: her Clean by default (deep), or any folder of hers", [
    slugs(characterPictures(all, roster[0])), slugs(characterPictures(all, roster[0], "raw")), slugs(characterPictures(all, roster[2], "clean")), characterPictures(all, roster[1]).length,
  ], [["red-cropped-zip-hoodie", "red-zip-set"], ["white-room"], ["red-tee-light-barrel-jeans"], 0]);
  check("(o) the folder's id: character:<id>[/…] ↔ the id; anything else none; the word", [
    characterFolderOf("abc"), characterFolderOf("abc", "clean/x"), characterIdOf("character:abc"), characterIdOf("character:abc/raw"), characterIdOf("character:"), characterIdOf("outfits"), characterIdOf(null), CHARACTER_FOLDER,
  ], ["character:abc", "character:abc/clean/x", "abc", "abc", null, null, null, "character:"]);
  check("(o) the path words (the crumb, the drop): her name, then Raw / Clean and the names; Pictures for Pictures or an unknown character", [
    pagePathLabels(E, roster), pagePathLabels(`${E}/clean/gym girl`, roster), pagePathLabels(`${A}/raw`, roster), pagePathLabels(null, roster), pagePathLabels(characterFolderOf("zzz"), roster), linkPathWords("raw/trip"),
  ], [["Elena/Valentine"], ["Elena/Valentine", "Clean", "gym girl"], ["Aria", "Raw"], ["Pictures"], ["Pictures"], ["Raw", "trip"]]);
  check("(o) openCharacterOf: her, the path the view shows, her row or not; Pictures / unknown → none", [
    (() => { const o = openCharacterOf(E, roster); return o && [o.c.id, o.at, o.root]; })(), (() => { const o = openCharacterOf(`${E}/raw/trip`, roster); return o && [o.c.id, o.at, o.root]; })(),
    openCharacterOf(null, roster), openCharacterOf(characterFolderOf("zzz"), roster),
  ], [[ELENA, "clean", true], [ELENA, "raw/trip", false], null, null]);
  check("(o) whereOf (the detail's Where): Pictures outside her folders; in hers where it sits in HER folders (not the open one's words)", [
    whereOf(hoodie, null, roster), whereOf(hoodie, E, roster), whereOf(hoodie, `${A}/clean`, roster), whereOf(lab, `${E}/raw`, roster), whereOf(byId(items[0].id), E, roster),
  ], ["Pictures", "Elena/Valentine / Clean / gym girl", "Aria / Raw", "Elena/Valentine / Clean", "Pictures"]);
  const choices = folderChoices(all, rows, roster);
  check("(o) folderChoices (Add to…): each character's Clean (+ her style folders) then Raw (+ hers), \"Name · Clean · gym girl\"; her character page: her Clean ones only", [
    choices.map((c) => c.label), folderChoices(all, rows, roster, { character: ELENA, root: "clean" }).map((c) => c.path),
  ], [[
    "Elena/Valentine · Clean", "Elena/Valentine · Clean · gym girl", "Elena/Valentine · Raw", "Elena/Valentine · Raw · trip",
    "Isabelle · Clean", "Isabelle · Clean · street", "Isabelle · Raw", "Aria · Clean", "Aria · Raw",
  ], ["clean", "clean/gym girl"]]);
  // LB6 REPIN: no `locked` (every row a toggle); the labelled outfit's Clean row is ticked like any link (was ticked + locked)
  check("(o) addToRow at a path: the folder it sits in → ticked (a choice unlinks); another folder of hers → a link there (it MOVES); a mixed selection → link them all; nothing asked → no tick", [
    addToRow([hoodie], roster[0], "clean/gym girl"), addToRow([hoodie], roster[0], "clean"), addToRow([hoodie], roster[0], "raw"), addToRow([lab], roster[0], "clean"), addToRow([lab], roster[0], "raw"),
    addToRow([hoodie, room], roster[0], "raw"), addToRow([room], roster[0], "raw"), addToRow([], roster[0], "clean"),
  ], [
    { on: true, link: false }, { on: false, link: true }, { on: false, link: true }, { on: true, link: false }, { on: false, link: true },
    { on: false, link: true }, { on: true, link: false }, { on: false, link: true },
  ]);
  // LB6 REPIN: the set bar's live rule; the labelled outfit (linked now) can be removed from her (was unlink: false — a default alone)
  check("(o) pageManageLive (the set bar's rule): Add to… with ≥ 1; Remove from <name> in her folder with ≥ 1 LINKED picture; another character's picture none", [
    pageManageLive([], null), pageManageLive([hoodie], roster[0]), pageManageLive([lab], roster[0]), pageManageLive([hoodie], null), pageManageLive([byId(items[0].id)], roster[0]),
  ], [{ addTo: false, unlink: false }, { addTo: true, unlink: true }, { addTo: true, unlink: true }, { addTo: true, unlink: false }, { addTo: true, unlink: false }]);
  check("(o) the LB3 strings that stay", [
    LIB_COPY.characters, LIB_COPY.addTo, LIB_COPY.removeFrom("Anna Lush"), LIB_COPY.dropTo("Pictures"), LIB_COPY.picturesOnly, LIB_COPY.linksNotSetUp === LINKS_NOT_SET_UP,
    LIB_COPY.linkedTo(1, "Aria · Clean"), LIB_COPY.linkedTo(3, "Aria"), LIB_COPY.unlinkedFrom(1, "Aria"), LIB_COPY.unlinkedFrom(2, "Aria"), "defaultStays" in LIB_COPY, "defaultHere" in LIB_COPY,
  ], [
    // LB6 REPIN: defaultStays / defaultHere (the locked row's words) are gone
    "Characters", "Add to…", "Remove from Anna Lush", "Drop to upload to Pictures", "Pictures only.", true,
    "Added to Aria · Clean", "3 pictures added to Aria", "Removed from Aria", "2 pictures removed from Aria", false, false,
  ]);
}

// (p) LB5 REPIN — her folders on the page: the rows, a folder open, the drag targets
{
  const navOf = (x: string) => between(x, '<nav class="lib-tree libp-tree" aria-label="Folders">', "</nav>");
  const indent = (x: string, p: string) => new RegExp(`style="padding-left:(\\d+)px"(?: aria-current="true")? data-folder="${esc(p)}"`).exec(navOf(x))?.[1];
  check("(p) the indent: her row 8 · Raw 26 · her raw folder 44 · Clean 26 · her style folder 44 · Pictures 8; \"Characters\" over the rows, a gap before Pictures (CSS)", [
    [E, `${E}/raw`, `${E}/raw/trip`, `${E}/clean`, `${E}/clean/gym girl`, ""].map((p) => indent(pg, p)), navOf(pg).indexOf("lib-tgrp") < navOf(pg).indexOf(`data-folder="${E}"`),
    /\.lib-tgrp ~ \.lib-frow\[data-folder=""\]\{margin-top:10px\}/.test(cssOf("src/components/library/library.css")),
  ], [["8", "26", "44", "26", "44", "8"], true, true]);
  const ef = page(qsOf(E));
  // LB6 REPIN: her Clean = the style folder's picture + the labelled outfit's Clean LINK (was her ★ default); no ★ chip (was 1)
  check("(p) her row open (?folder=character:<Elena>): her row lit, the crumb Library / Elena/Valentine (Library goes up), the heading + count, her Clean (the style folder's picture + her Clean link), \"to Elena/Valentine\", no chips, no ★", [
    count(ef, `class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder="${E}"`),
    /<button type="button" class="t up">Library<\/button><span class="c"><span class="sl">\/<\/span><span class="h">Elena\/Valentine<\/span><\/span><\/nav>/.test(ef),
    count(ef, '<span class="h">Elena/Valentine</span><span class="c tnum">2 pictures</span>'), gridIds(ef), count(ef, "★"), count(ef, ">to Elena/Valentine<"), count(ef, "lib-chips"),
  ], [1, true, 1, [items[3].id, OUTFIT], 0, 1, 0]);
  const egg = page(qsOf(`${E}/clean/gym girl`));
  check("(p) a style folder open: its row lit, the crumb Library / Elena/Valentine / Clean / gym girl (the last in ink), the heading gym girl, its one picture, \"to Elena/Valentine / Clean / gym girl\"", [
    count(egg, `class="lib-frow on" style="padding-left:44px" aria-current="true" data-folder="${E}/clean/gym girl"`),
    /<span class="c"><span class="sl">\/<\/span><span class="p">Elena\/Valentine<\/span><\/span><span class="c"><span class="sl">\/<\/span><span class="p">Clean<\/span><\/span><span class="c"><span class="sl">\/<\/span><span class="h">gym girl<\/span><\/span><\/nav>/.test(egg),
    count(egg, '<span class="h">gym girl</span><span class="c tnum">1 picture</span>'), gridIds(egg), count(egg, ">to Elena/Valentine / Clean / gym girl<"),
  ], [1, true, 1, [items[3].id], 1]);
  const raw = page(qsOf(`${E}/raw`));
  check("(p) her Raw: the room (linked raw) only — the Clean links stay in her Clean", [gridIds(raw), count(raw, '<span class="h">Raw</span><span class="c tnum">1 picture</span>')], [[items[7].id], 1]);
  const isa = page(qsOf(`${I}/clean/street`));
  check("(p) an empty folder of hers: \"Nothing here yet.\" (not the empty-folder line), the Upload tile there", [count(isa, "Nothing here yet."), count(isa, "Nothing in this folder yet."), gridIds(isa).length, count(isa, ">to Isabelle / Clean / street<")], [1, 0, 0, 1]);
  const efq = page(qsOf(E, "&q=hoodie"));
  check("(p) a search in her folder searches within it, her row stays lit, the crumb keeps her name", [
    gridIds(efq), count(efq, "Results for “hoodie”"), count(efq, `class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder="${E}"`), /<span class="h">Elena\/Valentine<\/span><\/span><\/nav>/.test(efq),
  ], [[items[3].id, OUTFIT], 1, 1, true]);
  check("(p) an unknown character's folder (the characters read) → Pictures; a folder of hers that does not exist → Pictures", [
    count(page(qsOf(characterFolderOf("99999999-9999-4999-8999-999999999999"))), '<span class="h">Pictures</span><span class="c tnum">11 pictures</span>'), count(page(qsOf(`${E}/clean/nope`)), '<span class="h">Pictures</span><span class="c tnum">11 pictures</span>'),
  ], [1, 1]);
  check("(p) the desktop page's tiles drag (one per picture); the window's never; the phone page's never", [count(pg, 'draggable="true"'), gridIds(pg).length, count(html, 'draggable="true"'), count(ph, 'draggable="true"')], [11, 11, 0, 0]);
  const bodySrc = readFileSync(new URL("../src/components/library/LibraryBody.tsx", import.meta.url), "utf8");
  // LB6 REPIN of the wiring: the ids read first, then the link at ITS path — and a dropped selection (Select mode) leaves the mode
  check("(p) the drop target: ANY of her folder rows (dropOn by f.character — her row, Raw, Clean, a folder of hers) links / moves the dragged pictures to ITS path (her row → clean); \"text/x-wardrobe-items\", never Files", [
    /const ids = raw \? raw\.split\("\\n"\)\.filter\(Boolean\) : dragIds\.current;\s*void dropIn\(ids, c, f\.link \?\? "clean", select && selecting && ids\.length > 0 && ids\.every\(\(x\) => sel\.has\(x\)\)\);/.test(bodySrc) /* SD2 REPIN: the drop's plan (libraryDropModel.ts), section (J) */, /const c = f\.character \? roster\.find\(\(x\) => x\.id === f\.character\) : undefined;/.test(bodySrc),
    BodyMod.LIB_DRAG_TYPE, BodyMod.LIB_DRAG_TYPE.includes("Files"),
  ], [true, true, "text/x-wardrobe-items", false]);
}

// (q) LB5 REPIN — the detail: Where, the kind chip (Tag as), Add to… (every character's folders), Move to (her folders), Remove from
{
  const menuRows = (x: string, label: string) =>
    [...between(x, `role="menu" aria-label="${label}">`, "</div>").matchAll(/<button type="button" role="menuitemcheckbox" aria-checked="(true|false)" class="row( on)?"( disabled="")? title="[^"]*" data-character="([^"]+)" data-path="([^"]+)">([\s\S]*?)<\/button>/g)]
      .map((m) => `${m[1] === "true" ? "*" : ""}${m[3] ? "!" : ""}${m[4] === ELENA ? "E" : m[4] === ISABELLE ? "I" : "A"}:${m[5]}|${text(m[6])}`);
  // LB6 REPIN: Add to… is the PHONE's (the sheet — no drag there); the desktop detail has none even when asked open (was 1 + the menu)
  const hoodieAdd = page(qsOf(E), { phone: true, open: items[3].id, menu: "add" });
  const deskAdd = page(qsOf(E), { open: items[3].id, menu: "add" });
  check("(q) the desktop detail: no Add to… (the button nor its menu, even asked open — LB6: the desktop drags a tile onto her rows)", [count(deskAdd, "data-add-to"), count(deskAdd, 'aria-label="Add to…"')], [0, 0]);
  check("(q) the phone detail's Add to…: every character's folders, a tick on the one it sits in for each (Elena · gym girl, Aria · Raw) — another row moves it there, the ticked one unlinks", [
    count(hoodieAdd, 'aria-expanded="true" data-add-to=""'), menuRows(hoodieAdd, "Add to…"),
  ], [1, [
    "E:clean|Elena/Valentine · Clean", "*E:clean/gym girl|Elena/Valentine · Clean · gym girl", "E:raw|Elena/Valentine · Raw", "E:raw/trip|Elena/Valentine · Raw · trip",
    "I:clean|Isabelle · Clean", "I:clean/street|Isabelle · Clean · street", "I:raw|Isabelle · Raw", "A:clean|Aria · Clean", "*A:raw|Aria · Raw",
  ]]);
  // LB6 REPIN: no locked row any more — the labelled outfit (a Clean link) is ticked like any link and toggles; Remove from <name> live
  const defAdd = page(qsOf(E), { phone: true, open: OUTFIT, menu: "add" });
  check("(q) LB6: no locked row — a Clean link's row is ticked and toggles (no \"Default outfit\" mark, nothing disabled); Remove from <name> live", [
    menuRows(defAdd, "Add to…")[0], count(defAdd, "Default outfit"), count(between(defAdd, 'role="menu" aria-label="Add to…">', "</div>"), 'disabled=""'),
    count(page(qsOf(E), { open: OUTFIT }), '<button type="button" class="lib-act sm danger" style="opacity:1" data-unlink=""'), // RD1i REPIN: red, with its tip
  ], ["*E:clean|Elena/Valentine · Clean", 0, 0, 1]);
  const hoodieOpen = page(qsOf(E), { open: items[3].id });
  // LB6 REPIN: Default for… is gone (was 1)
  check("(q) in her folder: the Where row her path, Move to (her folders), \"Remove from Elena/Valentine\" (live: linked) in place of Remove; no Default for… (LB6)", [
    // RD1i REPIN: Where = the Location section's crumbs (was a row); the buttons carry their tips
    text(between(hoodieOpen, '<div class="libp-crumbs" aria-label="Where" data-loc-path="0">', "</div>")) /* RD4 REPIN: each Location path numbered */, count(hoodieOpen, 'data-move-to=""'), count(hoodieOpen, '<button type="button" class="lib-act sm danger" style="opacity:1" data-unlink=""'),
    count(hoodieOpen, ">Remove<"), count(hoodieOpen, ">Default for…<"),
  ], ["Elena/Valentine›Clean›gym girl", 1, 1, 0, 0]);
  const moveOpen = page(qsOf(E), { open: items[3].id, menu: "move" });
  check("(q) the detail's Move to in her folder: HER folders only, short words (Clean · gym girl), the tick on where it sits", [menuRows(moveOpen, "Move to")], [[
    "E:clean|Clean", "*E:clean/gym girl|Clean · gym girl", "E:raw|Raw", "E:raw/trip|Raw · trip",
  ]]);
  const kindOpen = page("", { open: items[3].id, menu: "kind" });
  check("(q) the Tags row's kind chip: its word first (Clothing), a click opens Tag as — the three kinds, the picture's ticked", [
    count(kindOpen, `aria-label="Tag as: Clothing" aria-expanded="true" data-kind-chip="outfit">Clothing`),
    [...between(kindOpen, 'role="menu" aria-label="Tag as">', "</div>").matchAll(/role="menuitemradio" aria-checked="(true|false)" class="row( on)?" data-kind="([a-z]+)">[\s\S]*?<span class="n">([^<]+)<\/span>/g)].map((m) => `${m[1] === "true" ? "*" : ""}${m[3]}:${m[4]}`),
  ], [1, ["*outfit:Clothing", "background:Backgrounds", "misc:Misc"]]);
  const evOpen = page("", { open: items[3].id });
  // LB6 REPIN: Add to… on a background — the phone's (any picture links there); the desktop's none
  check("(q) in Pictures: Remove (the row) as before, no Remove from, no Move to; Add to… on a background too on the phone (any picture links), none on the desktop; a Misc reference reads Misc", [
    // RD5a REPIN (12-07): outside a model's folder each Location row has its own × "Remove from <model>" (aria-label + tip) — no Remove from BUTTON in the actions
    count(evOpen, ">Remove<"), count(evOpen, ">Remove from"), count(evOpen, ">Move to<"), count(page("", { phone: true, open: items[7].id }), 'data-add-to=""'), count(page("", { open: items[7].id }), "data-add-to"),
    count(page("", { open: items[9].id }), 'data-kind-chip="misc">Misc'),
  ], [1, 0, 0, 1, 0, 1]);
  check("(q) the phone sheet draws the same Add to… (inline) and Remove from <name>", [
    menuRows(page(qsOf(E), { phone: true, open: items[3].id, menu: "add" }), "Add to…").length, count(page(qsOf(E), { phone: true, open: items[3].id }), ">Remove from Elena/Valentine<"),
  ], [9, 1]);
}

// (y) NEW — "Added by <name> · 5 Nov" (team mode only — team.ts saverName + saverRowOf over uploaded_by; none → no line)
{
  const tdet = page("", { open: OUTFIT }, TEAM);
  check("(y) in team mode: one line \"Added by | Daniel · 20 Oct\" after Where (the person's name from the seed's people, the day the picture came in)", [
    rowsOf(tdet).slice(0, 3).map((r) => r.slice(0, 3)), count(tdet, '<div class="kv" data-row="added"><span class="l">Added</span><span class="v">Daniel · 20 Oct 2026</span></div>'),
  ], [[["name", "Name", "red-zip-setRename"], ["description", "Description", "red cropped zip hoodie, black biker shorts · sporty street · street day, gym"], ["added", "Added", "Daniel · 20 Oct 2026"]], 1]); // RD1i REPIN: "Added", the year
  check("(y) no line: an individual account (not team mode), a picture with no uploaded_by (the rows from before TM1), a person not among the people", [
    count(page("", { open: OUTFIT }, soloSeed(DANIEL_P, "Daniel")), 'data-row="added"'), count(page("", { open: items[3].id }, TEAM), 'data-row="added"'),
    count(page("", { open: OUTFIT }, { ...TEAM, people: TEAM.people.slice(1) }), 'data-row="added"'),
  ], [0, 0, 0]);
  check("(y) the phone sheet draws it too; the word lives in LIB_COPY (team.ts not edited — its two helpers read)", [
    count(page("", { phone: true, open: OUTFIT }, TEAM), ">Added<"), LIB_COPY.added, /import \{ saverName \} from "@\/lib\/team";/.test(readFileSync(new URL("../src/components/library/LibraryDetail.tsx", import.meta.url), "utf8")),
  ], [1, "Added", true]); // RD1i REPIN: "Added" (the year in the date — LibraryDetail's addedDateOf)
}

// (r) LB6 REPIN — Manage is GONE: Select mode's set bar carries its verbs (start.sel enters the mode — was start.manage + sel). The bar
//     at the right end of header row 1 (LibrarySelect LibSetBar): the selection pill · the tools pill (Rename · Tag as / Move to ·
//     Remove / Remove from <name>, icon buttons, the tooltip = the full words with the count) · Done; Add to… is the phone's only
{
  const two = [items[3].id, items[7].id];
  const barOf = (x: string) => between(x, '<div class="libp-selbar">', '<div class="tr-h2 libp-h2">');
  const tools = (x: string) => [...between(x, 'data-tools="true">', '</div>').matchAll(/<button type="button" class="(?:ib|sec)" aria-label="([^"]+)" title="[^"]+" aria-disabled="(true|false)"(?: aria-haspopup="menu" aria-expanded="(true|false)")? (data-[a-z-]+)=""/g)].map((m) => `${m[2] === "true" ? "-" : ""}${m[3] === "true" ? "^" : ""}${m[4]}|${m[1]}`);
  const m = page(qsOf(`${E}/raw`), { start: { sel: [items[7].id], menu: "move" } });
  // DN2 REPIN (2026-12-12, Adam): Remove from <name> left the tools pill (a trash icon, read as Delete) for a worded button after it,
  // her photo first; CP1's Compare leads the pill
  const unlinkBtn = between(barOf(m), 'class="lib-btn libp-unlink"', "</button>");
  check("(r) Select mode in her Raw: the bar — Compare (off at one) · Rename (one) · Move to (her folders, open), then the worded « Remove from Elena/Valentine » (live: linked; her photo; the tip says the picture stays) — no Remove, no Tag as, no Add to… (the desktop); no Manage line in row 2", [
    tools(m), count(barOf(m), 'role="menu" aria-label="Move to"'), count(m, "data-tag-as"), count(m, "data-add-to"), count(m, "data-set-remove"), count(between(m, '<div class="tr-h2 libp-h2">', "</div>"), "selected"),
    count(barOf(m), 'data-unlink=""'), /aria-disabled="false"/.test(unlinkBtn), /libp-mph/.test(unlinkBtn), unlinkBtn.includes(">Remove from Elena/Valentine"), unlinkBtn.includes("kept in the Library"),
  ], [["-data-set-compare|Pick 2 or more to compare them", "data-set-rename|Rename", "^data-move-to|Move 1 picture to"], 1, 0, 0, 0, 0, 1, true, true, true, true]);
  const mm = page(qsOf(E), { start: { sel: two, menu: "move" } });
  check("(r) the bar's Move to in her folder: her folders (short words) — ticked only where EVERY selected picture sits (none here: the hoodie is in gym girl, the room in Raw)", [
    [...between(mm, 'role="menu" aria-label="Move to">', "</div>").matchAll(/aria-checked="(true|false)"[^>]*data-path="([^"]+)"/g)].map((x) => `${x[1] === "true" ? "*" : ""}${x[2]}`),
  ], [["clean", "clean/gym girl", "raw", "raw/trip"]]);
  const ev = page("", { start: { sel: [items[0].id, items[1].id], menu: "tag" } });
  check("(r) Select mode in Pictures: Rename (off at 2) · Tag as (open — Clothing ticked: both are clothing) · Remove 2 pictures; no Move to, no Remove from, no Add to… (the desktop)", [
    tools(ev), [...between(ev, 'role="menu" aria-label="Tag as">', "</div>").matchAll(/aria-checked="(true|false)"[^>]*data-kind="([a-z]+)"/g)].map((x) => `${x[1] === "true" ? "*" : ""}${x[2]}`),
    count(ev, "data-move-to"), count(ev, "data-unlink"), count(ev, "data-add-to"),
  ], [["data-set-compare|Compare 2", "-data-set-rename|Rename", "^data-tag-as|Tag 2 pictures as", "data-set-remove|Delete 2 pictures"], ["*outfit", "background", "misc"], 0, 0, 0]); // CP1 REPIN (12-03): Compare first; DN3 (12-12): Delete in words
  check("(r) a mixed selection's Tag as has no tick; desktop `menu: \"add\"` draws nothing (Add to… is the phone's)", [
    [...between(page("", { start: { sel: [items[0].id, items[7].id], menu: "tag" } }), 'aria-label="Tag as">', "</div>").matchAll(/aria-checked="true"/g)].length,
    count(page("", { start: { sel: [items[0].id], menu: "add" } }), 'role="menu"'),
  ], [0, 0]);
  const phm = page(qsOf(E), { phone: true, start: { sel: two } });
  check("(r) the phone's bar in her folder (PhoneSelBarFrame): Clear · Rename (off at 2) · Move to · Add to… · Remove from Elena/Valentine (the two linked)", [
    count(phm, '<div class="hl-abar tr-abar" role="toolbar" aria-label="Select" data-sel-bar="true">'), /<button type="button" class="clr" aria-disabled="false" data-clear="true">Clear<\/button>/.test(phm),
    [...between(phm, 'data-sel-bar="true">', '</div>').matchAll(/<button type="button" class="sec" aria-label="([^"]+)"[^>]*?aria-disabled="(true|false)"/g)].map((x) => `${x[2] === "true" ? "-" : ""}${x[1]}`),
  ], [1, true, ["-Pick 2 or more to compare them", "-Rename", "Move 2 pictures to", "Add to…", "Remove 2 pictures from Elena/Valentine"]]); // CP1 REPIN: Compare first (off below 2 compared)
  check("(r) toRetag: only the pictures whose kind differs are PATCHed (Tag as Clothing on two outfits + a room → the room)", [toRetag([byId(items[0].id), byId(items[1].id), byId(items[7].id)], "outfit"), toRetag([byId(items[7].id)], "background")], [[items[7].id], []]);
}

// (s) the drop overlay — LB5 REPIN: the open view's words in full
{
  const ov = (qs: string, extra: Record<string, unknown> = {}) => /<div class="libp-drop" data-drop="" aria-hidden="true"><span class="w">([^<]+)<\/span><\/div>/.exec(page(qs, { dropping: true, ...extra }))?.[1] ?? null;
  check("(s) the drop overlay: \"Drop to upload to <view>\" — Pictures, the chip's kind, her name (her row), her folder's whole path; the phone too; none while nothing is dragged", [
    ov(""), ov("kind=background"), ov(qsOf(E)), ov(qsOf(`${E}/clean/gym girl`)), ov(qsOf(`${A}/raw`)), ov("", { phone: true }), count(pg, "libp-drop"),
  ], ["Drop to upload to Pictures", "Drop to upload to Backgrounds", "Drop to upload to Elena/Valentine", "Drop to upload to Elena/Valentine / Clean / gym girl", "Drop to upload to Aria / Raw", "Drop to upload to Pictures", 0]);
  const css = cssOf("src/components/library/library.css");
  check("(s) the overlay takes no pointer (the drop lands beneath, the window listeners take it); -webkit-backdrop-filter before backdrop-filter", [
    /\.libp-drop\{[^}]*pointer-events:none/.test(css), /\.libp-drop\{[^}]*-webkit-backdrop-filter:blur\(6px\);backdrop-filter:blur\(6px\)/.test(css),
  ], [true, true]);
  const pageSrc = readFileSync(new URL("../src/components/library/LibraryPage.tsx", import.meta.url), "utf8");
  check("(s) the drop zone: window listeners for files only (\"Files\" in the drag's types — a dragged tile never has it), the drop runs the Upload tile's path (body.addFiles)", [
    /\.includes\("Files"\)/.test(pageSrc), ["dragenter", "dragover", "dragleave", "drop"].every((evn) => pageSrc.includes(`window.addEventListener("${evn}"`) && pageSrc.includes(`window.removeEventListener("${evn}"`)),
    /addFiles\.current\(files\)/.test(pageSrc),
  ], [true, true, true]);
}

// (t) LB5 REPIN — the phone page: row 1 the characters + Pictures; a character open → row 2 her folders (the open one lit — her row =
//     Clean); New folder (her Raw / Clean) / Delete folder (an empty folder of hers) in the sub-header, in place of the count
{
  const phe = page(qsOf(E), { phone: true });
  const row2 = (x: string) => btnsOf(x, '<nav class="lib-fbtns lib-fbtns2 libp-psub2"');
  check("(t) her row on the phone: her button lit (row 1), row 2 Raw · Raw/trip · Clean (lit) · Clean/gym girl with their counts", [
    btnsOf(phe, '<nav class="lib-fbtns" aria-label="Folders">'), row2(phe),
  ], [["All outfits", /* RD1k REPIN (12-06): Library › All outfits first */ "*Elena/Valentine:2", "Isabelle", "Aria:1", "Pictures:11"], ["Raw:1", "Raw/trip", "*Clean:2", "Clean/gym girl:1"]]);
  const subOf = (x: string) => between(x, '<div class="lib-sub libp-psubl">', "</div>");
  // LB6 REPIN: Upload closes the line (Manage is gone)
  check("(t) her Clean / Raw on the phone: \"New folder\" in place of the count (before Upload — no Manage, LB6); a style folder with pictures: the count; an EMPTY one: Delete folder", [
    /^<div class="lib-sub libp-psubl"><span class="h">Elena\/Valentine<\/span><span class="sp"><\/span><button type="button" class="lib-btn" data-folder-new="">[\s\S]*?New folder<\/button><button type="button" class="lib-btn">[\s\S]*?Upload<\/button><\/div>$/.test(subOf(phe)),
    count(page(qsOf(`${E}/raw`), { phone: true }), 'data-folder-new=""'), count(subOf(page(qsOf(`${E}/clean/gym girl`), { phone: true })), '<span class="c tnum">1 picture</span>'),
    /<span class="h">trip<\/span><span class="sp"><\/span><button type="button" class="lib-btn" data-folder-delete="">Delete folder<\/button>/.test(subOf(page(qsOf(`${E}/raw/trip`), { phone: true }))),
  ], [true, 1, 1, true]);
  check("(t) the phone: no New folder / Delete folder in Pictures or while searching; no \"…\" on the phone", [
    ["", "kind=misc", qsOf(E, "&q=x"), qsOf(`${E}/raw/trip`, "&q=x")].map((qs) => count(page(qs, { phone: true }), "data-folder-new") + count(page(qs, { phone: true }), "data-folder-delete")), count(ph, "data-folder-menu"),
  ], [[0, 0, 0, 0], 0]);
  const phNew = page(qsOf(`${E}/clean`), { phone: true, start: { newFolder: `${E}/clean` } });
  check("(t) the phone's New folder field under the sub-header (Folder name)", [count(phNew, `<label class="lib-newf field ph" style="margin-left:0" data-new-folder="${E}/clean">`), count(phNew, 'placeholder="Folder name"')], [1, 1]);
}

// (x) NEW — the links' paths on the client (wardrobe.ts): the path rule (= phase-cc's check), her folder paths, which may go
{
  check("(x) normalizeLinkPath: raw | clean, then names (trimmed, \"//\" collapsed); anything else none — = ^(raw|clean)(/[^/]+)*$", [
    ["raw", "clean", " clean//gym girl/ ", "raw/trip 3", "Clean", "cleaner", "clean/../x", "", "outfits", 5].map(normalizeLinkPath),
    ["raw", "clean", "clean/gym girl", "raw/trip 3"].every((p) => /^(raw|clean)(\/[^/]+)*$/.test(normalizeLinkPath(p) ?? "")),
  ], [["raw", "clean", "clean/gym girl", "raw/trip 3", null, null, null, null, null, null], true]);
  check("(x) readCharacterFolder: her row (→ clean, root), Raw, Clean, a folder of hers; not hers / a bad root / no id → none; isCharacterPath", [
    readCharacterFolder(E), readCharacterFolder(`${E}/raw`), readCharacterFolder(` ${E}/clean/gym girl/ `), readCharacterFolder(`${E}/misc`), readCharacterFolder("character:"), readCharacterFolder("outfits/gym"),
    [E, `${E}/x`, "character:", "outfits", null].map(isCharacterPath),
  ], [
    { id: ELENA, path: "clean", root: true }, { id: ELENA, path: "raw", root: false }, { id: ELENA, path: "clean/gym girl", root: false }, null, null, null, [true, true, true, false, false],
  ]);
  check("(x) isFixedFolder: her row, Raw, Clean (and a \"character:\" path that is not hers) fixed; a folder under Raw / Clean not; the kinds' tops / Pictures fixed as before", [
    [E, `${E}/raw`, `${E}/clean`, `${E}/other`, "character:", `${E}/clean/gym girl`, `${E}/raw/trip`, "outfits", "", null, "outfits/gym"].map(isFixedFolder),
  ], [[true, true, true, true, true, false, false, true, true, true, false]]);
  check("(x) canDeleteFolder for her folders: empty (no LINK of hers at it or under it — her ★ default never counts: it is in her Clean root) → yes; a link in it or under it → no; another character's link never blocks", [
    canDeleteFolder(`${E}/raw/trip`, all), canDeleteFolder(`${E}/clean/gym girl`, all), canDeleteFolder(`${A}/clean/x`, all), canDeleteFolder(`${I}/clean/street`, all),
    canDeleteFolder(`${E}/clean/gym`, [{ folder: "outfits", paths: { [ELENA]: "clean/gym/2" } }]), canDeleteFolder(`${E}/clean/gym`, [{ folder: "outfits", paths: { [ARIA]: "clean/gym" } }]),
    canDeleteFolder(`${E}/clean`, []), canDeleteFolder("outfits/street", all), canDeleteFolder("isabelle", all),
  ], [true, false, true, true, false, true, false, false, true]);
  const sent: { url: string; method: string; body: unknown }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    sent.push({ url, method: init?.method ?? "GET", body });
    if (url === "/api/wardrobe/links") return new Response(JSON.stringify({ items: body.item_ids.map((id: string) => ({ id, characters: [body.character_id], paths: { [body.character_id]: body.path ?? "raw" } })) }), { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ item: { ...byId(items[7].id), folder: body.folder, kind: "outfit" } }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const moved = await linkWardrobeItems(["i1"], ELENA, true, "clean/gym girl");
  await linkWardrobeItems(["i1"], ELENA, false, "clean");
  await linkWardrobeItems(["i2"], ELENA, true);
  const tagged = await moveWardrobeItem(items[7].id, { folder: "outfits" });
  globalThis.fetch = real;
  check("(x) linkWardrobeItems: the path rides along on a link (absent → the route's raw); never on an unlink; the answer's paths", [sent.slice(0, 3).map((c) => c.body), moved], [
    [{ item_ids: ["i1"], character_id: ELENA, on: true, path: "clean/gym girl" }, { item_ids: ["i1"], character_id: ELENA, on: false }, { item_ids: ["i2"], character_id: ELENA, on: true }],
    [{ id: "i1", characters: [ELENA], paths: { [ELENA]: "clean/gym girl" } }],
  ]);
  // (z) NEW — Tag as / the kind chip → PATCH /api/wardrobe { id, folder: LIBRARY_TOP[kind] } (the route's updateWardrobeItem: the kind follows)
  check("(z) Tag as Clothing on a room → ONE PATCH /api/wardrobe { folder: \"outfits\", id } (the kind follows the folder on the server)", [sent[3], tagged.folder], [
    { url: "/api/wardrobe", method: "PATCH", body: { folder: "outfits", id: items[7].id } }, "outfits",
  ]);
  const bodySrc = readFileSync(new URL("../src/components/library/LibraryBody.tsx", import.meta.url), "utf8");
  const srvSrc = readFileSync(new URL("../src/lib/wardrobeServer.ts", import.meta.url), "utf8");
  check("(z) the wiring: tagIds PATCHes only the pictures whose kind differs, into the kind's top folder; the server's update makes the kind follow a top folder (topKindOf)", [
    /await moveIds\(toRetag\(items\.filter\(\(x\) => pick\.includes\(x\.id\)\), kind\), LIBRARY_TOP\[kind\]\);/.test(bodySrc), /const k = topKindOf\(change\.folder\);\s*if \(k && k !== item\.kind\) patch\.kind = k;/.test(srvSrc),
  ], [true, true]);
}

// (u) uploadPictures — the Upload tile's and a drop's path (fetch and the browser's Image stubbed; nothing leaves the machine)
{
  type Body = Record<string, unknown>;
  const net: { url: string; method: string; body: Body | null }[] = [];
  let nextId = 0;
  let linkStatus = 200;
  let presignFail = "";
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = (typeof init?.body === "string" ? JSON.parse(init.body) : null) as Body | null;
    net.push({ url, method: init?.method ?? "GET", body });
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/upload/presign") {
      if (presignFail && body?.filename === presignFail) return ok({ error: "The file is too large." }, 400);
      return ok({ uploadUrl: `https://r2.golden.invalid/put/${net.length}`, publicUrl: `https://storage.realstagram.ai/wardrobe/u/x/${net.length}-${String(body?.filename)}` });
    }
    if (url.startsWith("https://r2.golden.invalid/")) return new Response(null, { status: 200 });
    if (url === "/api/wardrobe") return ok({ item: { id: `n${++nextId}`, user_id: "u", kind: body?.kind, folder: body?.folder, url: body?.url, name: body?.name, width: body?.width, height: body?.height, sort: 0, created_at: "2026-11-05T12:00:00Z" } });
    if (url === "/api/wardrobe/links") {
      if (linkStatus !== 200) return ok({ error: PATHS_NOT_SET_UP }, linkStatus);
      return ok({ items: (body?.item_ids as string[]).map((id) => ({ id, characters: [body?.character_id], paths: { [String(body?.character_id)]: body?.path ?? "raw" } })) });
    }
    throw new Error(`golden: no network (${url})`);
  }) as typeof fetch;
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 1080;
    naturalHeight = 1920;
    set src(_v: string) {
      setTimeout(() => this.onload?.(), 1);
    }
  }
  (globalThis as unknown as { window?: unknown }).window = { Image: FakeImage };
  const pic = (name: string) => ({ file: new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, { type: "image/jpeg" }), preview: `blob:${name}` });
  const seen: string[] = [];
  // LB5 REPIN: the drop into one of her folders carries ITS path on the ONE link POST (uploadTargetOf)
  const into = uploadTargetOf({ folder: `${E}/clean/gym girl`, kind: null });
  const herDrop = await BodyMod.uploadPictures([pic("a.jpg"), pic("b.jpg")], into, (e) => seen.push(e.file.name));
  const kinds = net.map((c) => `${c.method} ${c.url.startsWith("https://r2.golden.invalid/") ? "R2" : c.url}`);
  check("(u) a drop in her style folder: per picture presign (the Library's outfit scope) · PUT · POST /api/wardrobe (kind outfit, folder outfits, its name and size); then ONE link POST for the two AT the folder's path, last", [
    kinds.filter((k) => k === "POST /api/upload/presign").length, kinds.filter((k) => k === "PUT R2").length, net.filter((c) => c.url === "/api/upload/presign").map((c) => c.body?.scope),
    net.filter((c) => c.url === "/api/wardrobe").map((c) => [c.body?.kind, c.body?.folder, c.body?.name, c.body?.width, c.body?.height]),
    net.filter((c) => c.url === "/api/wardrobe/links").map((c) => c.body), kinds[kinds.length - 1],
  ], [2, 2, [{ kind: "wardrobe" }, { kind: "wardrobe" }], [["outfit", "outfits", "a.jpg", 1080, 1920], ["outfit", "outfits", "b.jpg", 1080, 1920]], [{ item_ids: ["n1", "n2"], character_id: ELENA, on: true, path: "clean/gym girl" }], "POST /api/wardrobe/links"]);
  check("(u) …the answer: the two added (the batch's order), nothing failed, linked; each picture reported once (the tile's count)", [herDrop.added.map((x) => x.id), herDrop.failed, herDrop.linkError, seen.sort()], [["n1", "n2"], [], null, ["a.jpg", "b.jpg"]]);
  net.length = 0;
  const bgDrop = await BodyMod.uploadPictures([pic("room.jpg")], uploadTargetOf({ folder: null, kind: "background" }));
  const miscDrop = await BodyMod.uploadPictures([pic("car.jpg")], uploadTargetOf({ folder: null, kind: "misc" }));
  const allDrop = await BodyMod.uploadPictures([pic("tee.jpg")], uploadTargetOf({ folder: null, kind: null }));
  check("(u) Pictures with a chip: the background / misc scope and kind, All → outfit; no link POST", [
    net.filter((c) => c.url === "/api/upload/presign").map((c) => (c.body?.scope as { kind?: string } | undefined)?.kind), net.filter((c) => c.url === "/api/wardrobe").map((c) => [c.body?.kind, c.body?.folder]),
    net.some((c) => c.url === "/api/wardrobe/links"), [bgDrop.added.length, miscDrop.added.length, allDrop.added.length],
  ], [["backgrounds", "misc", "wardrobe"], [["background", "backgrounds"], ["misc", "props"], ["outfit", "outfits"]], false, [1, 1, 1]]);
  net.length = 0;
  linkStatus = 503;
  presignFail = "big.jpg";
  const partial = await BodyMod.uploadPictures([pic("ok.jpg"), pic("big.jpg")], uploadTargetOf({ folder: `${A}/clean`, kind: null }));
  check("(u) a picture that fails is reported in words, the others go on; the link POST carries the added ones only; a 503 (phase-cc not applied) → the link's error in its words, the pictures stay added", [
    partial.added.length, partial.failed, net.filter((c) => c.url === "/api/wardrobe/links").map((c) => [(c.body?.item_ids as string[]).length, c.body?.path]), partial.linkError,
  ], [1, ["big.jpg: The file is too large."], [[1, "clean"]], PATHS_NOT_SET_UP]);
  delete (globalThis as unknown as { window?: unknown }).window;
  globalThis.fetch = real;
}

// (w) LB4 → LB5 REPIN: deleting an EMPTY folder — now one of HER folders (a folder under her Raw / Clean); New folder on Raw / Clean
{
  const navOf = (x: string) => between(x, '<nav class="lib-tree libp-tree" aria-label="Folders">', "</nav>");
  check("(w) the words", [
    LIB_COPY.folderMenu, LIB_COPY.deleteFolder, LIB_COPY.deleteFolderTitle("gym girl"), LIB_COPY.deleteFolderBody, LIB_COPY.folderNotEmpty, LIB_COPY.folderDeleted1("gym girl"),
    LIB_COPY.folderFixed, LIB_COPY.folderFixed === FOLDER_FIXED, FOLDER_NOT_EMPTY, LIB_COPY.deleteFolderOk, LIB_COPY.removeKeep, LIB_COPY.newFolder, LIB_COPY.newFolderField,
  ], [
    "Folder", "Delete folder", "Delete gym girl?", "The folder goes; it holds no pictures.", "Move or remove its pictures first.", "gym girl deleted",
    "That folder cannot be deleted.", true, "The folder is not empty — move or remove its pictures first.", "Delete", "Keep", "New folder", "Folder name",
  ]);
  check("(w) the page's tree: a \"…\" on her Raw, Clean and every folder under them — not on her row, not on Pictures; each in a wrapper, the rows themselves as before", [
    attrs(navOf(pg), "data-folder-menu").map((p) => p.replace(ELENA, "E").replace(ISABELLE, "I").replace(ARIA, "A")), count(navOf(pg), '<div class="lib-frw">'), count(navOf(pg), 'class="lib-frow'),
  ], [["character:E/raw", "character:E/raw/trip", "character:E/clean", "character:E/clean/gym girl", "character:I/raw", "character:I/clean", "character:I/clean/street", "character:A/raw", "character:A/clean"], 9, 14]); // RD1k REPIN: + the All outfits row
  const menuOf = (x: string) => between(x, '<div class="lib-menu hl-pop lib-fmenu" role="menu" aria-label="Folder">', "</div>");
  check("(w) her Raw / Clean's menu: one item, New folder (data-folder-new) — they are never deleted", [menuOf(page("", { start: { folderMenu: `${E}/clean` } })), menuOf(page("", { start: { folderMenu: `${A}/raw` } })).includes("Delete folder")], [
    '<div class="lib-menu hl-pop lib-fmenu" role="menu" aria-label="Folder"><button type="button" role="menuitem" class="row" data-folder-new=""><span class="n">New folder</span></button></div>', false,
  ]);
  check("(w) an EMPTY folder of hers: Delete folder live (no title); one holding a picture of hers: shown off, its title says why", [
    menuOf(page("", { start: { folderMenu: `${E}/raw/trip` } })),
    count(menuOf(page("", { start: { folderMenu: `${E}/clean/gym girl` } })), '<button type="button" role="menuitem" class="row" disabled="" title="Move or remove its pictures first." data-folder-delete=""><span class="n">Delete folder</span></button>'),
  ], ['<div class="lib-menu hl-pop lib-fmenu" role="menu" aria-label="Folder"><button type="button" role="menuitem" class="row" data-folder-delete=""><span class="n">Delete folder</span></button></div>', 1]);
  const nf = page("", { start: { newFolder: `${E}/clean` } });
  check("(w) New folder → the inline field right under the row, one level in (Folder name)", [
    /data-folder-menu="character:11111111-1111-4111-8111-111111111111\/clean"><svg[\s\S]*?<\/svg><\/button><\/div><div><label class="lib-newf field" style="margin-left:36px" data-new-folder="character:11111111-1111-4111-8111-111111111111\/clean">/.test(navOf(nf)),
    count(nf, 'placeholder="Folder name"'),
  ], [true, 1]);
  const win4 = renderToStaticMarkup(h(Library, { folder: `${E}/raw/trip`, current: null, onClose: () => {}, preload: winPreload }));
  const winPh4 = renderToStaticMarkup(h(Library, { folder: `${E}/raw/trip`, current: null, phone: true, onClose: () => {}, preload: winPreload }));
  check("(w) the pick window has none of it — no \"…\", no menu, no New folder / Delete folder (desktop and phone, an empty folder of hers open)", [
    [win4, winPh4].map((x) => [count(x, "data-folder-menu"), count(x, "lib-frw"), count(x, "data-folder-delete"), count(x, "data-folder-new"), count(x, "Delete folder")]),
  ], [[[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]]);

  // deleteLibraryFolder → DELETE /api/wardrobe { folder } (fetch stubbed; nothing leaves the machine)
  const sent: { url: string; method: string; body: unknown }[] = [];
  let answer: { status: number; body: unknown } = { status: 200, body: { ok: true, removed: 1 } };
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    sent.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const removed = await deleteLibraryFolder(`${E}/raw/trip`);
  answer = { status: 409, body: { error: FOLDER_NOT_EMPTY } };
  const refused = await deleteLibraryFolder(`${E}/clean/gym girl`).then(() => "", (e: Error) => e.message);
  globalThis.fetch = real;
  const wardrobeSrc = readFileSync(new URL("../src/lib/wardrobe.ts", import.meta.url), "utf8");
  check("(w) deleteLibraryFolder: ONE DELETE /api/wardrobe { folder } each → the rows removed; a 409 → the route's words; through `write` (every \"wardrobe:\" list dropped — the characters' kept)", [
    sent, removed, refused, /export async function deleteLibraryFolder\(path: string\): Promise<number> \{\n\s*return \(await write<\{ ok: true; removed: number \}>\("DELETE", "\/api\/wardrobe", \{ folder: path \}, false\)\)\.removed;/.test(wardrobeSrc), LIBRARY_KEY.startsWith("wardrobe:"),
  ], [
    [{ url: "/api/wardrobe", method: "DELETE", body: { folder: `${E}/raw/trip` } }, { url: "/api/wardrobe", method: "DELETE", body: { folder: `${E}/clean/gym girl` } }], 1, FOLDER_NOT_EMPTY, true, true,
  ]);
  const bodySrc = readFileSync(new URL("../src/components/library/LibraryBody.tsx", import.meta.url), "utf8");
  check("(w) the wiring: the delete asks the shell's confirm first (its words), then the route, then the Library again; the deleted folder open → its parent; New folder → createLibraryFolder(character:<id>/…/<name>) then the folder opened", [
    /const ok = await confirm\(\{\s*title: LIB_COPY\.deleteFolderTitle\(f\.label\),\s*body: LIB_COPY\.deleteFolderBody,\s*confirmLabel: LIB_COPY\.deleteFolderOk,/.test(bodySrc),
    /await deleteLibraryFolder\(f\.path\);\s*await changed\(\);\s*if \(wasOpen\) openFolder\(f\.path\.slice\(0, f\.path\.lastIndexOf\("\/"\)\) \|\| null\);/.test(bodySrc),
    /const path = newCharacterFolderPath\(parent, name\);[\s\S]*?await createLibraryFolder\(path\);\s*await changed\(\);\s*if \(openIt\) openFolder\(path\);/.test(bodySrc),
  ], [true, true, true]);
}

// (v) the window — LB5 REPIN of LB3's byte-pin: its tree is the page's now (F5 — the characters' folders, Pictures, the chips), so the
//     three renders' sha-256 are pinned anew (from this LB5 tree; were 8076 / 7146 / 8773 bytes at 62f9cb7); and the wiring
{
  const sha = (x: string) => createHash("sha256").update(x).digest("hex");
  const shas = [[html.length, sha(html)], [none.length, sha(none)], [winPhone.length, sha(winPhone)]];
  check("(v) the window's three renders (the Studio's pickers open it): desktop with the Clothing chip, None + an empty folder of hers, the phone sheet with Backgrounds", shas, WINDOW_SHAS);
  const winSrc = readFileSync(new URL("../src/components/library/Library.tsx", import.meta.url), "utf8");
  const pageSrc = readFileSync(new URL("../src/components/library/LibraryPage.tsx", import.meta.url), "utf8");
  check("(v) the page asks for its own parts (`page: true`), the window does not; no `characterFolders` option left (only the history in the comments)", [/page: true,/.test(pageSrc), /page: true/.test(winSrc), /characterFolders: true/.test(pageSrc + winSrc)], [true, false, false]);
}

// ── LB6 (2026-11-06): the two cuts (no Add to… on the desktop, no default outfit) and Trending's Select mode ───────────────────────
const TrModel = await import("@/components/trending/trendingModel");
const TR = named<{ select: string; selectAll: (n: number) => string; selectDone: string }>(TrModel, "TR_COPY");
const actsOf = (x: string) => [...between(x, '<div class="acts libp-acts">', '</div></div>').matchAll(/class="lib-act[^"]*"[^>]*>([\s\S]*?)<\/(?:button|a)>/g)].map((m) => text(m[1]).trim());

// (A) NEW — the cuts: the desktop detail has no Add to… / Default for… and keeps LB5's order; the phone's keeps Add to…; no ★ anywhere
{
  const det6 = page("", { open: OUTFIT });
  const her6 = page(qsOf(E), { open: items[3].id });
  check("(A) the desktop detail (Pictures): no Add to…, no Default for…, no \"Default for\" row; the rows Name · Where · Description · the labels · Tags (LB5's order, kept); the actions Open original · Rename · Remove", [
    count(det6, "data-add-to"), count(det6, "Default for"), count(det6, 'data-row="default"'), rowsOf(det6).map((r) => r[0]), actsOf(det6),
  ], [0, 0, 0, ["name", "description", "tags", "category", "garments", "footwear", "colors", "vibe", "settings", "set", "quality"], ["Open original", "Remove"]]); // RD1i REPIN: A's order; Rename in the Name row
  check("(A) the desktop detail in her folder: Open original · Rename · Move to · Remove from <name> — no Add to…", [actsOf(her6), count(her6, "data-add-to")], [["Use in Studio", "Move to", "Open original", "Remove from Elena/Valentine"], 0]); // RD1i REPIN: the small row, then Remove alone — RD1j REPIN (12-06): a Clean picture's Use in Studio first
  check("(A) the phone detail keeps Add to… (Pictures and her folder — no drag on the phone), never Default for…", [
    count(page("", { phone: true, open: OUTFIT }), 'data-add-to=""'), count(page(qsOf(E), { phone: true, open: items[3].id }), 'data-add-to=""'), count(page("", { phone: true, open: OUTFIT }), "Default for"),
  ], [1, 1, 0]);
  check("(A) no ★ anywhere: the page (desktop, phone, her folder, a detail), the window", [[pg, ph, page(qsOf(E)), det6, html, winPhone].map((x) => count(x, "★") + count(x, 'class="star"'))], [[0, 0, 0, 0, 0, 0]]);
  check("(A) the Remove confirm no longer speaks of a default outfit (SR6 — the line it explained is gone)", [LIB_COPY.removeBody(1), LIB_COPY.removeBody(3)], [
    // TR1 REPIN: the Trash's words
    "It goes to the Trash (Media › Trash) — restore it there any time. Videos and runs made with it keep it.",
    "They go to the Trash (Media › Trash) — restore them there any time. Videos and runs made with them keep them.",
  ]);
}

// (B) NEW — outside the mode: every desktop page tile carries the hover box (Trending's checkbox, the click target — no Select button);
//     the phone's none (the hold); the window none (one click picks; it keeps its Manage); the page has no Manage and no bar
{
  const box = '<span class="box hov" aria-hidden="true" data-pickbox="" title="Select"></span>';
  // TR1 REPIN: the tile is one role="button" element in both modes (a paint that enters the mode keeps the pressed tile)
  check("(B) the hover box on every desktop page tile (11) — inside the tile, after the picture; none on the phone page; none in the window (its tiles as before)", [
    count(pg, box), /<div role="button" tabindex="0" class="lib-tile" title="[^"]+" data-id="[^"]+" draggable="true"><span class="pic"><img [^>]+\/><span class="box hov" aria-hidden="true" data-pickbox="" title="Select"><\/span><\/span><span class="cap">/.test(pg),
    count(ph, "box hov"), count(html, "box hov"), count(winPhone, "box hov"), count(none, "data-pickbox"),
  ], [11, true, 0, 0, 0, 0]);
  check("(B) no Manage on the page (desktop, phone, her folder) and no set bar outside the mode; the window keeps Manage", [
    [pg, ph, page(qsOf(E)), page(qsOf(E), { phone: true })].map((x) => count(x, ">Manage<") + count(x, "data-setbar") + count(x, "data-sel-bar") + count(x, "data-sel-summary") + count(x, 'data-select="on"')), count(html, ">Manage<"), count(winPhone, ">Manage<"),
  ], [[0, 0, 0, 0], 1, 1]);
}

// (C) NEW — the mode in Pictures (start.sel: two outfits): the bar at the right end of header row 1, after Upload; every tile a toggle
//     with its box (the two ticked); row 2 = the heading · the count; no hover box in the mode
{
  const sel2 = page("", { start: { sel: [items[0].id, items[1].id] } });
  const h1 = between(sel2, '<div class="tr-h1">', '<div class="tr-h2 libp-h2">');
  check("(C) the mode: data-select on the root; the bar inside header row 1 after Upload (Upload stays); the pill — Select all 11 · \"2 selected\" · Clear the selection; Done (Leave Select mode)", [
    count(sel2, 'class="libp-root" data-testid="library-page" data-select="on"'), h1.indexOf(">Upload<") > 0 && h1.indexOf(">Upload<") < h1.indexOf('<div class="libp-selbar">'),
    /<button type="button" class="ib sq" aria-label="Select all 11" title="Select all 11" aria-disabled="false" data-select-all="true">/.test(h1), /<span class="n" title="2 pictures" data-sel-line="true">2 selected<\/span>/.test(h1),
    /<button type="button" class="ib sq x" aria-label="Clear the selection" title="Clear the selection" data-clear="true">/.test(h1), /<button type="button" class="tr-quiet" title="Leave Select mode" data-select-done="true">Done<\/button>/.test(h1),
    count(h1, 'class="tr-pill"'), TR.selectAll(11), TR.selectDone,
  ], [1, true, true, true, true, true, 2, "Select all 11", "Done"]);
  check("(C) the grid in the mode: every tile a toggle (lib-tile manage, aria-pressed), the two picked ticked, the box on every tile (no hover box), still draggable on the desktop (the selection drags)", [
    count(sel2, 'class="lib-tile manage'), count(sel2, 'class="lib-tile manage on" aria-pressed="true"'), count(sel2, '<span class="box" data-selbox="">') /* SD2 REPIN: the checkbox is its own target on a tile that drags */, count(sel2, "box hov"), count(sel2, 'draggable="true"'),
  ], [11, 2, 11, 0, 11]);
  check("(C) row 2 keeps the heading · the count (no \"{n} selected\" line there — the bar says it)", [between(sel2, '<div class="tr-h2 libp-h2">', "</div>")], ['<div class="tr-h2 libp-h2"><span class="h">Pictures</span><span class="c tnum">11 pictures</span><span class="sp"></span></div>']);
  const hid = page("kind=background", { start: { sel: [items[0].id, items[1].id, items[7].id] } });
  check("(C) a chip hides some of the set: \"3 selected · 2 hidden\" (Trending's words), Select all {the view's}", [/data-sel-line="true">3 selected · 2 hidden</.test(hid), /aria-label="Select all 1"/.test(hid)], [true, true]);
}

// (D) NEW — the mode in her folder: Move to (her folders) · Remove from <name> counting the LINKED ones; a picture of Pictures picked
//     too reads hidden
{
  const mix = page(qsOf(`${E}/raw`), { start: { sel: [items[7].id, items[0].id] } });
  check("(D) her Raw with a linked picture + one from Pictures: \"2 selected · 1 hidden\"; Move 2 pictures to; Remove 1 picture from Elena/Valentine (only the linked one unlinks)", [
    /data-sel-line="true">2 selected · 1 hidden</.test(mix), count(mix, 'aria-label="Move 2 pictures to"'), count(mix, 'aria-label="Remove 1 picture from Elena/Valentine"'), count(mix, "data-tag-as"),
  ], [true, 1, 1, 0]);
}

// (E) NEW — the bar's menus hang under it (inside .libp-selbar): Tag as (Pictures), Move to (her folder); one at a time
{
  const tagOpen = page("", { start: { sel: [items[0].id], menu: "tag" } });
  check("(E) the menus sit in the bar's wrapper (after the pills), the scrim first; the button says it is expanded", [
    /<div class="libp-selbar"><div class="tr-acts" data-setbar="true">[\s\S]*?<\/div><button type="button" class="lib-menu-scrim" aria-label="Close"><\/button><div class="lib-menu hl-pop libp-amenu libp-kmenu" role="menu" aria-label="Tag as">/.test(tagOpen),
    /aria-expanded="true" data-tag-as=""/.test(tagOpen), count(page(qsOf(E), { start: { sel: [items[3].id], menu: "move" } }), '<div class="lib-menu hl-pop libp-amenu" role="menu" aria-label="Move to">'),
    count(page("", { start: { menu: "tag" } }), 'role="menu"'),
  ], [true, true, 1, 0]);
}

// (F) NEW — the phone's mode: the summary line (PhoneSelSummaryFrame) in place of the sub-header line, the bottom bar (PhoneSelBarFrame:
//     Clear · Rename · Tag as · Add to… · Remove), the open menu above it; the tiles toggle (no hover box)
{
  const p2 = page("", { phone: true, start: { sel: [items[0].id, items[1].id] } });
  check("(F) the phone in the mode: the root .sel + data-select; the summary — \"2 selected\" · Select all 11 · Done; no sub-header line; the bar Clear · Rename (off) · Tag 2 pictures as · Add to… · Remove 2 pictures", [
    count(p2, 'class="libp-root phone sel" data-testid="library-page" data-select="on"'),
    /<div class="tr-count sel" data-sel-summary="true"><span class="l" data-sel-line="true">2 selected<\/span><button type="button" class="all" aria-disabled="false" data-select-all="true">Select all 11<\/button><button type="button" class="all done" data-select-done="true">Done<\/button><\/div>/.test(p2),
    count(p2, "libp-psubl"), [...between(p2, 'data-sel-bar="true">', "</div>").matchAll(/<button type="button" class="(clr|sec)"(?: aria-label="([^"]+)")?[^>]*?aria-disabled="(true|false)"/g)].map((x) => `${x[3] === "true" ? "-" : ""}${x[2] ?? x[1]}`),
    count(p2, 'class="lib-tile manage'), count(p2, "box hov"),
  ], [1, true, 0, ["clr", "Compare 2", "-Rename", "Tag 2 pictures as", "Add to…", "Delete 2 pictures"], 11, 0]); // CP1 REPIN: Compare; DN3 REPIN: Delete in words
  const pAdd = page("", { phone: true, start: { sel: [items[0].id], menu: "add" } });
  check("(F) the phone's Add to… opens every character's folders inside the bar (above it — library.css)", [
    /data-sel-bar="true">[\s\S]*<div class="lib-menu hl-pop libp-amenu" role="menu" aria-label="Add to…">/.test(pAdd), [...between(pAdd, 'aria-label="Add to…">', "</div>").matchAll(/data-path=/g)].length,
    /\.libp-root\.phone \.tr-abar \.lib-menu\{left:16px;right:16px;top:auto;bottom:88px;/.test(cssOf("src/components/library/library.css")),
  ], [true, 9, true]);
}

// (G) NEW — the model: the set's numbers, Select all, the words (Trending's where they are Trending's)
{
  const a = byId(items[0].id), b = byId(items[1].id), c = byId(items[7].id);
  check("(G) selectSetOf: n · hidden (picked, not in the view) · allN (the view); selectAllOf: the view joins, the hidden stay", [
    selectSetOf(new Set([a.id, b.id, c.id]), [a, b]), selectSetOf(new Set(), [a]), [...selectAllOf(new Set([c.id]), [a, b])],
  ], [{ n: 3, hidden: 1, allN: 2 }, { n: 0, hidden: 0, allN: 1 }, [c.id, a.id, b.id]]);
  check("(G) the words: the hover box's = Trending's \"Select\"; the verbs' tooltips (the full words with the count)", [
    LIB_COPY.select, LIB_COPY.select === TR.select, LIB_COPY.tagAsN(1), LIB_COPY.tagAsN(1240), LIB_COPY.moveToN(2), LIB_COPY.removeN(1), LIB_COPY.removeN(3), LIB_COPY.removeFromN(2, "Anna Lush"),
  ], ["Select", true, "Tag 1 picture as", "Tag 1,240 pictures as", "Move 2 pictures to", "Delete 1 picture", "Delete 3 pictures" /* DN3 REPIN: the Pictures trash = Delete */, "Remove 2 pictures from Anna Lush"]);
}

// (H) NEW — the wiring (what a static render cannot click: the walk and the harness drive it)
{
  const bodySrc = readFileSync(new URL("../src/components/library/LibraryBody.tsx", import.meta.url), "utf8");
  const pageSrc = readFileSync(new URL("../src/components/library/LibraryPage.tsx", import.meta.url), "utf8");
  const winSrc = readFileSync(new URL("../src/components/library/Library.tsx", import.meta.url), "utf8");
  const herSrc = readFileSync(new URL("../src/components/library/CharacterFolder.tsx", import.meta.url), "utf8");
  const selSrc = readFileSync(new URL("../src/components/library/LibrarySelect.tsx", import.meta.url), "utf8");
  const css = cssOf("src/components/library/library.css");
  // TR1 REPIN (2026-11-25, Bartolic: "the selection doesn't work exactly the same as in Trending Hub or Feed"): the hold on the
  // desktop too (outside the mode the way in; in the mode armed but idle, so a held drag keeps the selection) and the paint
  // (useHold.ts usePaint — Trending's and the Feed's); a dragstart before the hold's 450 ms is a paint, not a drag onto a folder
  const tileSrc = bodySrc.split("function SelectTile")[1]?.split("\nfunction ")[0] ?? "x";
  check("(H) the tile: the hover box's click enters the mode, any other click opens; Space enters; the hold (phone and desktop) and the paint as Trending's", [
    /else if \(!phone && \(e\.target as Element\)\.closest\?\.\("\[data-pickbox\]"\)\) onEnter\(\);\s*else onOpen\(\);/.test(tileSrc), /else if \(!selecting && e\.key === " "\) \{[\s\S]*?e\.preventDefault\(\);\s*onEnter\(\);/.test(tileSrc),
    // SD2 REPIN: Saved's rule (useHold.ts dragAction) on a tile that drags; her section's tiles (no drag) as before
    /const held = act && !phone && selecting \? \(\) => holdOnDragTile\(press\.current, \(\) => false\) : act;/.test(tileSrc) && /startPaint && drags \? \(p\) => \(dragAction\(press\.current, performance\.now\(\)\) === "drag" \? false : startPaint\(p\)\) : startPaint/.test(tileSrc),
    /paint\.start\(id, value, p\)/.test(tileSrc) && /if \(dragAction\(press\.current, performance\.now\(\)\) === "paint"\) \{\s*e\.preventDefault\(\);/.test(tileSrc) && /usePaint\(select \? paintSet : null/.test(bodySrc),
  ], [true, true, true, true]);
  check("(H) the mode: the empty set leaves it (selecting = a non-empty set); the last one unpicked closes its menu; Esc leaves it; a dropped selection and Move to leave it; a selected tile drags the selection", [
    /const selecting = select \? sel\.size > 0 && !inAllOutfits : manage;/.test(bodySrc) /* RD1q REPIN (12-06): no stale selection in All outfits */, /if \(select && n\.size === 0\) \{\s*setMenu\(null\);/.test(bodySrc), /const selEsc = s\.selOn && !document\.querySelector\("\.lib-root, \[data-lightbox\]"\) && !layerAboveDetail\(\);/.test(bodySrc) /* RD1q REPIN: Esc yields to a layer above */ && /else if \(selEsc\) setSel\(new Set\(\)\);/.test(bodySrc),
    /if \(done && fromSel\) endSelect\(\);/.test(bodySrc) && /if \(rest\.length\) setSel\(new Set\(rest\)\);\s*else endSelect\(\);/.test(bodySrc) /* SD2 REPIN: an add, a move; a failed write keeps what did not move */,
    /void linkIds\(\[\.\.\.sel\], charFolder, true, ch\.path\)\.then\(\(done\) => \{\s*if \(done && select\) endSelect\(\);/.test(bodySrc), /const ids = selecting && sel\.has\(id\) \? \[\.\.\.sel\] : \[id\];/.test(bodySrc),
  ], [true, true, true, true, true, true]);
  check("(H) the frames: the page and her section ask for `select` (entering it closes the detail; the phone hides the tab bar); the window does not (it keeps Manage); the bar uses Trending's phone frames, never Trending's writes", [
    /select: true,\s*onSelect: closeDetail,/.test(pageSrc), /useHideTabBar\(phone && \(selecting \|\| \(allView && ao\.selecting\)\)\);/.test(pageSrc) /* RD1k REPIN: All outfits' Select too */, /select: true,\s*onSelect: detail\.close,/.test(herSrc), /useHideTabBar\(phone && selecting\);/.test(herSrc),
    /select:/.test(winSrc), /toggleManage/.test(winSrc), /toggleManage|LIB_COPY\.manage/.test(pageSrc),
    /import \{ PhoneSelBarFrame, PhoneSelSummaryFrame \} from "@\/components\/trending\/TrendingSelect";/.test(selSrc), /useTrendingDownload|ActionSetBar|ToolsSaved|fetch\(/.test(selSrc.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")),
  ], [true, true, true, true, false, true, false, true, false]);
  check("(H) library.css: the box = Trending's checkbox (20 × 20 at 7, 7, radius 4, rgba(0,0,0,.25) + the 1.5 white ring; picked --m-btn; the phone 24 / radius 5); the hover box fades in on hover / focus (120 ms), none on a touch screen", [
    /\.libp-root \.lib-tile \.box\{left:7px;top:7px;z-index:3;width:20px;height:20px;box-sizing:border-box;border-radius:4px;background:rgba\(0,0,0,\.25\);box-shadow:inset 0 0 0 1\.5px #fff;/.test(css),
    /\.libp-root \.lib-tile\.manage\.on \.box\{background:var\(--m-btn\);box-shadow:none\}/.test(css), /\.libp-root \.lib-tile \.box\.hov\{opacity:0;pointer-events:auto;cursor:pointer;transition:opacity 120ms ease-out\}/.test(css),
    /@media \(hover:hover\)\{\.libp-root \.lib-tile:hover \.box\.hov\{opacity:1\}\}/.test(css), /@media \(hover:none\)\{\.libp-root \.lib-tile \.box\.hov\{display:none\}\}/.test(css),
    /\.libp-root\.phone \.lib-tile \.box\{left:6px;top:6px;width:24px;height:24px;border-radius:5px\}/.test(css), /\.lib-tile \.star\{/.test(css),
  ], [true, true, true, true, true, true, false]);
}

// (J) NEW (SD2, 2026-12-14) — a drop on one of her folder rows: out of a character's folder it MOVES (linked there, then unlinked
// here), out of Pictures it is added; the Undo only when it is exact. The real gesture: scripts/library-drag-walk.mts
{
  const id = (k: number) => `00000000-0000-4000-8000-0000000007${String(k).padStart(2, "0")}`;
  const anna: LibCharacter = { id: "00000000-0000-4000-8000-00000000aaaa", name: "Anna" };
  const elena: LibCharacter = { id: "00000000-0000-4000-8000-00000000eeee", name: "Elena" };
  const A = anna.id, E2 = elena.id;
  const SORTED = { sort: { why: "x", person_visible: true, clothes_shown: true, at: "", model: null } };
  const pic = (k: number, paths: Record<string, string>, sorted = true) => ({ id: id(k), characters: Object.keys(paths), paths, labels: sorted ? SORTED : {} });
  const all = [pic(1, { [A]: "clean" }), pic(2, { [A]: "clean/gym", [E2]: "raw" }), pic(3, { [A]: "clean", [E2]: "clean" }), pic(4, {}), pic(5, { [A]: "raw" }, false), pic(6, { [A]: "raw/done" }, false), pic(7, { [E2]: "clean" })];
  const plan = (ks: number[], open: LibCharacter | null, to: LibCharacter, path: string) => dropPlanOf({ ids: ks.map(id), items: all, open, to, path });
  const short = (p: ReturnType<typeof plan>) => {
    const k = (xs: string[]) => xs.map((x) => Number(x.slice(-2)));
    return p.kind === "here" ? "here" : p.kind === "add" ? ["add", k(p.ids), p.stays] : ["move", k(p.link), k(p.leave), p.moves, p.added, p.before.map((b) => b.from), p.sorts];
  };
  check("(J) the cursor: a move out of a character's folder, a copy out of Pictures", [dragEffectOf(anna), dragEffectOf(null)], ["move", "copy"]);
  check("(J) Anna's folder → Elena's Clean: the ones not there are linked, all leave Anna; what Elena had is kept for the Undo", short(plan([1, 2, 3], anna, elena, "clean")), ["move", [1, 2], [1, 2, 3], 3, 0, [null, "raw"], false]);
  check("(J) all in Elena's Clean already: they only leave Anna", short(plan([3], anna, elena, "clean")), ["move", [], [3], 1, 0, [], false]);
  check("(J) a picture with no link to Anna (her ★ default, one picked elsewhere) is only added; alone, the drop is an add that says so", [short(plan([1, 4], anna, elena, "clean")), short(plan([4], anna, elena, "clean"))], [["move", [1, 4], [1], 1, 1, [null, null], false], ["add", [4], "Anna"]]);
  check("(J) inside Anna: her link's path changes, nothing is unlinked; onto the folder where they are: nothing", [short(plan([1, 2], anna, anna, "clean/gym")), short(plan([1], anna, anna, "clean")), short(plan([7], anna, elena, "clean"))], [["move", [1], [], 1, 0, ["clean"], false], "here", "here"]);
  check("(J) Pictures: as before, the dropped ones are added and nothing leaves; all there: nothing", [short(plan([1, 3, 4], null, elena, "clean")), short(plan([3, 7], null, elena, "clean"))], [["add", [1, 3, 4], null], "here"]);
  check("(J) the Raw sort starts for a first raw never sorted, in her Raw itself only (the route's rule)", [startsSort([all[4]], "raw"), startsSort([all[4]], "raw/done"), startsSort([all[5]], "raw"), startsSort([{ ...all[4], labels: SORTED }], "raw"), startsSort([all[0]], "raw"), startsSort([all[3]], "raw")], [true, false, false, false, false, false]);

  // the writes, on links in memory
  const run = async (p: ReturnType<typeof plan>, o: { fail?: "link" | "unlink"; noTrash?: boolean; clean?: "added" | "failed"; miss?: string } = {}) => {
    const at = new Map(all.map((x) => [x.id, { ...x.paths } as Record<string, string>]));
    const log: string[] = [];
    const now = (ids: string[]) => ids.map((x) => ({ id: x, characters: Object.keys(at.get(x)!), paths: { ...at.get(x)! } }));
    const w: MoveWrites = {
      link: async (ids, c, path) => {
        log.push(`link ${ids.length}`);
        if (o.fail === "link") throw new Error("no");
        for (const x of ids) if (x !== o.miss) at.get(x)![c] = path;
        return { items: now(ids), cleanAdded: o.clean === "added" ? [{ id: id(1), character: c, from: null, to: "clean" }] : [], cleanN: o.clean === "added" ? 1 : 0, cleanFailed: o.clean === "failed" };
      },
      unlink: async (ids, c) => {
        log.push(`unlink ${ids.length}`);
        if (o.fail === "unlink") throw new Error("no");
        for (const x of ids) delete at.get(x)![c];
        return { items: now(ids), trash: o.noTrash ? [] : ["t1"] };
      },
      patch: () => void log.push("patch"),
    };
    const d = await runMove(p as MovePlan, w);
    return { d, log, toast: moveToastOf(p as MovePlan, d) };
  };
  const p3 = plan([1, 2, 3], anna, elena, "clean");
  const ok = await run(p3);
  check("(J) the move: linked first, then unlinked; its Undo holds the Trash row and Elena's links as they were", [ok.log, ok.toast, ok.d.undo?.trash, ok.d.undo?.changes.map((c) => [c.from, c.to]), ok.d.undo?.left], [["link 2", "patch", "unlink 3", "patch"], { kind: "ok", title: "3 pictures moved to Elena · Clean" }, ["t1"], [[null, "clean"], ["raw", "clean"]], 3]);
  const noLink = await run(p3, { fail: "link" });
  check("(J) the link refused: the one that was there already leaves, the others stay in Anna; no Undo", [noLink.log, noLink.toast, noLink.d.undo], [["link 2", "unlink 1", "patch"], { kind: "err", title: "Moved to Elena · Clean", detail: "2 pictures could not be moved: no" }, null]);
  const all2 = await run(plan([1, 2], anna, elena, "clean"), { fail: "link" });
  check("(J) the link refused for all: nothing is unlinked", [all2.log, all2.toast], [["link 2"], { kind: "err", title: LIB_COPY.linkFailed, detail: "no" }]);
  const both = await run(p3, { fail: "unlink" });
  check("(J) the unlink refused: in both, said so, no Undo", [both.toast, both.d.undo], [{ kind: "err", title: "3 pictures are in both Anna and Elena", detail: "They could not be taken out of Anna: no" }, null]);
  const miss = await run(plan([1, 2], anna, elena, "clean"), { miss: id(1) });
  check("(J) only a picture whose link is in the answer leaves", [miss.d.left, miss.toast], [[id(2)], { kind: "err", title: "Moved to Elena · Clean", detail: "1 picture could not be moved: 1 picture was not linked" }]);
  const extra = await run(plan([1, 4], anna, elena, "clean"));
  check("(J) the toast says what could not leave Anna", extra.toast, { kind: "ok", title: "Moved to Elena · Clean", detail: "1 picture only added: not linked to Anna, so nothing to take out" });
  const done = await run(plan([6], anna, elena, "raw/done"), { clean: "added" });
  check("(J) onto Elena's Done: the clean outfit that came along is in the toast and in the Undo", [done.toast, done.d.undo?.changes.length], [{ kind: "ok", title: "Moved to Elena · Raw · Done", detail: "Its clean outfit also added to Elena's Clean" }, 2]);
  check("(J) no Undo when it would not be exact: the clean outfits' follow failed, no Trash row, a Raw sort started", [(await run(plan([6], anna, elena, "raw/done"), { clean: "failed" })).d.undo, (await run(p3, { noTrash: true })).d.undo, (await run(plan([5], anna, elena, "raw"))).d.undo], [null, null, null]);
  const undoLog: string[] = [];
  const back = await runMoveUndo(ok.d.undo!, { restore: async (t) => (undoLog.push(`restore ${t.length}`), { restored: 3 }), revert: async (c) => (undoLog.push(`revert ${c.length}`), { skipped: 1, items: [] }), patch: () => void undoLog.push("patch") });
  check("(J) the Undo: Anna's links back first, then Elena's as they were; a link changed since is counted", [undoLog, back], [["restore 1", "revert 2", "patch"], { missing: 0, skipped: 1 }]);
  let why = "";
  let reverted = false;
  await runMoveUndo(ok.d.undo!, { restore: async () => ({ restored: 0 }), revert: async () => ((reverted = true), { skipped: 0, items: [] }), patch: () => {} }).catch((e: Error) => (why = e.message));
  check("(J) nothing comes back from the Trash: nothing is taken out of Elena", [why, reverted], [LIB_COPY.undoGone, false]);
  const body = readFileSync("src/components/library/LibraryBody.tsx", "utf8");
  check("(J) the wiring: one drop at a time, planned on the open character; the Undo on the toast for UNDO_MS; the unlink without the shell's own Undo toast", [
    /if \(dropping\.current\) return toast\(/.test(body), /dropPlanOf\(\{ ids, items, open: charFolder, to: c, path \}\)/.test(body), /undo \? \{ ms: UNDO_MS, action:/.test(body), /unlink: unlinkWardrobeItems,/.test(body),
  ], [true, true, true, true]);
}

// (I) NEW (LB6b) — the drag image of a drag carrying MORE than one picture: a small stack (the dragged tile's thumbnail in front, two more
// of the selection behind) and the count of the whole selection; one picture keeps the browser's own ghost
{
  const t = (x: WardrobeItem) => thumbUrl(x.url, 200);
  const P = PICTURES.map(byId);
  check("(I) dragStackOf — one picture: its thumbnail, count 1 (the caller asks only past one: the browser's own ghost)", dragStackOf([P[0].id], all, P[0].id), { thumbs: [t(P[0])], count: 1 });
  check("(I) dragStackOf — 3 picked, the middle one dragged: it in front, then the others in the selection's order; count 3", dragStackOf([P[0].id, P[1].id, P[2].id], all, P[1].id), {
    thumbs: [t(P[1]), t(P[0]), t(P[2])], count: 3,
  });
  check("(I) dragStackOf — 7 picked, the fifth dragged: three thumbnails (it, then the first two others), the count of the whole selection (7)", dragStackOf(P.slice(0, 7).map((x) => x.id), all, P[4].id), {
    thumbs: [t(P[4]), t(P[0]), t(P[1])], count: 7,
  });
  check("(I) dragStackOf — an id the Library does not hold is skipped (still carried: counted), a repeated id counted once", dragStackOf([P[0].id, "00000000-0000-4000-8000-0000000000ff", P[0].id, P[2].id], all, P[2].id), {
    thumbs: [t(P[2]), t(P[0])], count: 3,
  });
  const own = { id: "own", url: `${BRAND.storageUrl}/wardrobe/u/outfit/a.jpg` };
  check("(I) the thumbnails are the tiles' own: thumbUrl(url, 200) on the storage host (the 200 variant), the same src the page's tiles draw", [
    dragStackOf([own.id, P[0].id], [own, ...all], own.id).thumbs[0], count(pg, `src="${t(P[0])}"`) === 1, count(pg, `src="${t(P[3])}"`) === 1,
  ], [`${BRAND.storageUrl}/cdn-cgi/image/width=200,quality=78,format=auto/wardrobe/u/outfit/a.jpg`, true, true]);
  const bodySrc = readFileSync(new URL("../src/components/library/LibraryBody.tsx", import.meta.url), "utf8");
  const ghostSrc = readFileSync(new URL("../src/components/ui/dragGhost.ts", import.meta.url), "utf8").split("export function dragGhostOf")[1] ?? ""; // SD1 REPIN (2026-12-14): the ghost lives in ui/dragGhost (Saved's drag shares it), same element, same rules
  const dragSrc = bodySrc.split("const dragTile = ")[1]?.split("\n  };\n")[0] ?? "";
  check("(I) the wiring: the drag still carries the selection (LB6); past one picture the ghost is built, appended, handed to setDragImage(ghost, 48, 85) and removed on the next frame; no state", [
    /const ids = selecting && sel\.has\(id\) \? \[\.\.\.sel\] : \[id\];/.test(dragSrc),
    /if \(ids\.length > 1\) showDragStack\(e\.dataTransfer, dragStackOf\(ids, items, id\)\);/.test(dragSrc) && /const ghost = dragGhostOf\(stack\);\s*document\.body\.appendChild\(ghost\);\s*dt\.setDragImage\(ghost, 48, 85\);\s*requestAnimationFrame\(\(\) => ghost\.remove\(\)\);/.test(ghostSrc),
    /\bset[A-Z]\w*\(/.test(dragSrc.replace(/setData|setDragImage/g, "")), /use(State|Effect|Ref)\b/.test(ghostSrc),
  ], [true, true, false, false]);
  check("(I) the builder: the ghost .ui-drag-ghost (aria-hidden), one .t per thumbnail (--i its place, back to front) with the picture, the .n badge = the count", [
    /ghost\.className = "ui-drag-ghost";/.test(ghostSrc), /ghost\.setAttribute\("aria-hidden", "true"\);/.test(ghostSrc), /for \(let i = stack\.thumbs\.length - 1; i >= 0; i--\)/.test(ghostSrc),
    /t\.className = "t";\s*t\.style\.setProperty\("--i", String\(i\)\);/.test(ghostSrc), /img\.src = stack\.thumbs\[i\];/.test(ghostSrc), /n\.className = "n";\s*n\.textContent = stack\.count\.toLocaleString\("en-US"\);/.test(ghostSrc),
  ], [true, true, true, true, true, true]);
  const css = cssOf("src/components/ui/dragGhost.css");
  // RD1k REPIN (12-12): the ghost's own rules only (the file's later rules — All outfits' cards, .box.hov{opacity:0} — are not the ghost)
  const ghostCss = (css.match(/\.ui-drag-ghost[^{]*\{[^}]*\}/g) ?? []).join("\n");
  // DS1 (2026-11-27) repin: the count badge is a tag, radius 4 (var(--r-icon)) — no circles but switches
  check("(I) dragGhost.css: off-screen and painted (fixed at top:-1000px, never display:none); 96 × 171 thumbs (9:16 — the desktop tiles' shape), radius 6, the hairline edge + the tiles' lift, 6 px right / up a place; the badge 20 px, radius 4, 11/600 tabular, ink on --m-solid", [
    /\.ui-drag-ghost\{position:fixed;left:0;top:-1000px;width:128px;height:211px;pointer-events:none;/.test(css), /display:\s*none|visibility:\s*hidden|opacity:\s*0/.test(ghostCss),
    /\.ui-drag-ghost \.t\{position:absolute;left:calc\(8px \+ var\(--i\) \* 6px\);top:calc\(22px - var\(--i\) \* 6px\);width:96px;height:171px;box-sizing:border-box;border-radius:6px;overflow:hidden;background:#fff;\s*box-shadow:0 0 0 1px var\(--m-edge-2\),var\(--m-lift\)\}/.test(css),
    /\.ui-drag-ghost \.t img\{display:block;width:100%;height:100%;object-fit:contain\}/.test(css),
    /\.ui-drag-ghost \.n\{[^}]*min-width:20px;height:20px;[^}]*border-radius:var\(--r-icon\);[^}]*background:var\(--m-solid\);color:var\(--m-ink\);[^}]*font-size:11px;font-weight:600;[^}]*font-variant-numeric:tabular-nums/.test(css),
  ], [true, false, true, true, true]);
  check("(I) SD1: the Library's page loads the ghost's stylesheet; library.css keeps no copy of it", [
    readFileSync("src/app/(app)/library/page.tsx", "utf8").includes('import "@/components/ui/dragGhost.css";'), cssOf("src/components/library/library.css").includes("drag-ghost"),
  ], [true, false]);
}

// (K) NEW (FL2, 2026-12-14) — the Filters button: Added by · Model · Added, combined with each other, the chips and the search
{
  const ADAM_P = TEAM.people[1].id;
  const GONE = "f0000000-0000-4000-8000-0000000000f3"; // someone the team no longer has
  const names = { [ADAM_P]: "Adam", [DANIEL_P]: "Daniel" };
  const now = new Date(2026, 11, 14, 15).getTime();
  const at = (d: number, h = 12) => new Date(2026, 11, 14 - d, h).toISOString();
  const P = [
    { k: 1, uploaded_by: ADAM_P, characters: [ELENA], created_at: at(0, 0) },
    { k: 2, uploaded_by: DANIEL_P, characters: [ELENA, ARIA], created_at: at(1, 23) },
    { k: 3, uploaded_by: GONE, characters: [], created_at: at(6) },
    { k: 4, uploaded_by: null, characters: undefined, created_at: at(7) },
    { k: 5, uploaded_by: ADAM_P, characters: [ARIA], created_at: at(40) },
  ] as unknown as (WardrobeItem & { k: number })[];
  const by = (f: Partial<LibraryFilters>) => P.filter((x) => passesFilters(x, { ...FILTERS_NONE, ...f }, { names, now })).map((x) => x.k);
  check("(K) Added by: none ticked = everyone; several = any of them; Unknown = nobody recorded, or someone with no name any more", [
    by({}), by({ who: [ADAM_P] }), by({ who: [ADAM_P, DANIEL_P] }), by({ who: [UNKNOWN_PERSON] }),
  ], [[1, 2, 3, 4, 5], [1, 5], [1, 2, 5], [3, 4]]);
  check("(K) Model: in the folder of at least one of the ticked (a link), or in no model's folder", [by({ models: [ELENA] }), by({ models: [ELENA, ARIA] }), by({ models: [NO_MODEL] }), by({ models: [ARIA, NO_MODEL] })], [[1, 2], [1, 2, 5], [3, 4], [2, 3, 4, 5]]);
  check("(K) a ★ default without a link is not in her folder, as in the tree (LB6)", passesFilters({ ...P[2], default_for: [ELENA] } as never, { ...FILTERS_NONE, models: [ELENA] }, { names, now }), false);
  check("(K) Added: the viewer's own days — today from midnight; 7 and 30 days with today in them", [by({ when: "today" }), by({ when: "7d" }), by({ when: "30d" })], [[1], [1, 2, 3], [1, 2, 3, 4]]);
  check("(K) the sections combine: all must hold", [by({ who: [ADAM_P], models: [ARIA] }), by({ who: [ADAM_P], models: [ARIA], when: "30d" }), by({ who: [UNKNOWN_PERSON], models: [NO_MODEL], when: "7d" })], [[5], [], [3]]);
  const full: LibraryFilters = { who: [ADAM_P, UNKNOWN_PERSON], models: [ELENA, NO_MODEL], when: "7d" };
  check("(K) the button's number = the sections on; her folder has no Model section, so its part is dropped there", [filtersOn(FILTERS_NONE), filtersOn(full), filtersOn(filtersIn(full, E)), filtersIn(full, null) === full], [0, 3, 2, true]);
  check("(K) what nobody could untick filters nothing: a person without a row, any person outside team mode, a model the Library does not have", [
    usableFilters({ who: [ADAM_P, GONE], models: [ELENA, GONE, NO_MODEL], when: "7d" }, { team: true, names, models: roster }),
    usableFilters(full, { team: false, names, models: roster }).who,
    usableFilters({ ...FILTERS_NONE, models: [GONE] }, { team: true, names, models: null }).models,
  ], [{ who: [ADAM_P], models: [ELENA, NO_MODEL], when: "7d" }, [], [GONE]]);

  // the URL
  const read = (qs: string) => readLibraryUrl(new URLSearchParams(qs));
  const url = { folder: null, kind: "outfit" as const, q: "tee", filters: full };
  check("(K) the URL there and back; in her folder the models are left out", [read(librarySearch(url)), read(librarySearch({ ...url, folder: E, kind: null })).filters], [url, { ...full, models: [] }]);
  const OLD = ["", "kind=outfit&q=tee", `folder=${encodeURIComponent(E)}&q=tee`];
  check("(K) an address of before: read without a `filters` key, written back the same", OLD.map((qs) => ["filters" in read(qs), librarySearch(read(qs)) === new URLSearchParams(qs).toString()]), OLD.map(() => [false, true]));
  check("(K) unknown values are ignored", ["filters" in read("who=bob&model=elena,all&when=yesterday"), read(`who=bob,${ADAM_P}&model=${ELENA},x,${ELENA}&when=never`).filters], [false, { who: [ADAM_P], models: [ELENA], when: null }]);

  // the page
  const btn = (html: string) => (html.match(/<button[^>]*data-control="filters">.*?<\/button>/) ?? [""])[0];
  check("(K) the page: one button, between the search and Upload, no number while nothing filters", [
    count(pg, 'data-control="filters"'), pg.indexOf('placeholder="Search the library"') < pg.indexOf('data-control="filters"') && pg.indexOf('data-control="filters"') < pg.indexOf(">Upload<"), text(btn(pg)), btn(pg).includes('class="flt-btn"'),
  ], [1, true, "Filters", true]);
  const two = page(`model=${ELENA}&who=${DANIEL_P}`, {}, TEAM);
  const heads = (html: string) => [...html.matchAll(/(\d+) pictures?</g)].map((m) => m[1]);
  check("(K) Elena's pictures Daniel added: the button says 2, the heading counts what is shown, the tree still counts everything", [text(btn(two)), heads(two).includes("1"), text(between(two, '<nav class="lib-tree libp-tree" aria-label="Folders">', "</nav>")) === text(nav)], ["Filters2", true, true]);
  check("(K) without a team `who` filters nothing; in her folder `model` does not either", [text(btn(page(`who=${DANIEL_P}`))), text(btn(page(qsOf(E, `&model=${ARIA}`))))], ["Filters", "Filters"]);
  const nothing = page("when=today"); // the fixtures are of October
  check("(K) nothing left: « Nothing matches » with Clear filters, never the folder's empty line", [count(nothing, "data-filters-none"), text(between(nothing, '<div class="flt-none"', "</div>")), count(nothing, LIB_COPY.nothingLinked)], [1, "Nothing matchesClear filters", 0]);
  check("(K) All outfits has it (who and when: its model chips stay its own), the phone's page has it, the pick window does not", [
    [count(page("folder=all-outfits"), 'data-control="filters"'), text(btn(page(`folder=all-outfits&model=${ELENA}`)))],
    [count(page("", { phone: true }), 'data-control="filters"'), btn(page("", { phone: true })).includes("flt-btn ph")],
    count(html + none + winPhone, 'data-control="filters"'),
  ], [[1, "Filters"], [1, true], 0]);
  const body = readFileSync("src/components/library/LibraryBody.tsx", "utf8");
  check("(K) an upload clears the search and the filters, so the new pictures are in view", /async function addFiles\([\s\S]{0,700}?if \(nav && filtering\) nav\.go\(\{ q: "", filters: FILTERS_NONE \}\);/.test(body), true);
  check("(K) the words", [LIB_COPY.addedBy, LIB_COPY.filterModel, LIB_COPY.filterNoModel, LIB_COPY.added], ["Added by", "Model", "In no model’s folder", "Added"]);
  check("(K) the page loads the button's stylesheet", readFileSync("src/app/(app)/library/page.tsx", "utf8").includes('import "@/components/ui/filters/filters.css";'), true);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
