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
//        npm run library:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import LibraryMod from "@/components/library/Library";
import * as PageMod from "@/components/library/LibraryPage";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import {
  LIB_COPY,
  TOP_FOLDER_WORDS,
  canBeDefault,
  defaultPatchOf,
  defaultsByItem,
  folderLabel,
  folderPathLabels,
  labelRowsOf,
  librarySearch,
  readLibraryUrl,
  starChip,
  tagsLine,
  topFolderWord,
  type LibCharacter,
  folderPictures,
  headingOf,
  isCurrent,
  libraryTree,
  manageLive,
  newFolderPath,
  openFolderOf,
  phoneFolderParts,
  searchPictures,
  uploadCaptionOf,
  uploadFolderOf,
  usedInHref,
  usedInLine,
} from "@/components/library/libraryModel";
import {
  CHARACTER_FOLDER,
  addToRow,
  characterFolderOf,
  characterIdOf,
  characterPictures,
  inCharacterFolder,
  isLinked,
  pageFolderWords,
  pageHeadingOf,
  pageManageLive,
  pageMoveTree,
  pageNewFolderPath,
  pagePathLabels,
  pagePhoneParts,
  pageTree,
  pageUploadCaptionOf,
  pageUploadFolderOf,
} from "@/components/library/libraryModel";
import * as BodyMod from "@/components/library/LibraryBody";
import { LINKS_NOT_SET_UP, kindOfFolder, librarySlug, linkWardrobeItems, topKindOf, type WardrobeFolderRow, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { FOLDER_FIXED, FOLDER_NOT_EMPTY, LIBRARY_KEY, canDeleteFolder, deleteLibraryFolder, isFixedFolder } from "@/lib/wardrobe";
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
const items: WardrobeItem[] = [
  item("elena", "grey-cropped-hoodie-set"),
  item("elena", "white-hoodie-black-shorts"),
  item("aria", "red-tee-light-barrel-jeans"),
  item("outfits/street", "red-cropped-zip-hoodie"),
  item("outfits/street", "grey-oversized-hoodie"),
  item("outfits/gym", "black-crop-tee-biker"),
  item("outfits/dresses", "black-slip-dress"),
  item("backgrounds/rooms", "white-room", "background"),
  item("plan 3 picks", "navy-boat-neck-tee"),
];
const rows: WardrobeFolderRow[] = [
  { path: "plan 3 picks", made_by: "agent", created_at: "2026-10-12T09:00:00Z" },
  { path: "isabelle", made_by: "user", created_at: "2026-10-12T09:00:00Z" },
];
const chars = ["Elena/Valentine", "Isabelle", "Aria"];

// (a) the tree
const tree = libraryTree(items, rows, chars);
check("(a) the tree's order", tree.map((f) => f.path), [
  "elena",
  "isabelle",
  "aria",
  "outfits",
  "outfits/dresses",
  "outfits/gym",
  "outfits/street",
  "backgrounds",
  "backgrounds/rooms",
  "props",
  "plan 3 picks",
]);
check("(a) depth + names", tree.map((f) => `${f.name}:${f.depth}`).slice(3, 7), ["outfits:0", "dresses:1", "gym:1", "street:1"]);
check("(a) the sparkle on the agent's folder only", tree.filter((f) => f.agent).map((f) => f.path), ["plan 3 picks"]);
check("(a) counts (deep): outfits 4, street 2, props 0, isabelle 0", ["outfits", "outfits/street", "props", "isabelle"].map((p) => tree.find((f) => f.path === p)?.count), [4, 2, 0, 0]);
check("(a) no characters: the kinds first", libraryTree(items, [], []).map((f) => f.path).slice(0, 4), ["outfits", "outfits/dresses", "outfits/gym", "outfits/street"]);
check("(a) an empty Library still has the three kinds", libraryTree([], [], []).map((f) => f.path), ["outfits", "backgrounds", "props"]);

// (b) pictures, search, headings
check("(b) outfits = its subfolders' pictures, tree order", folderPictures(items, "outfits").map(librarySlug), [
  "black-slip-dress",
  "black-crop-tee-biker",
  "red-cropped-zip-hoodie",
  "grey-oversized-hoodie",
]);
check("(b) Everything = the whole Library", folderPictures(items, null).length, items.length);
// LB1 (Fable, 2026-11-04 — Daniel's rule: the tags are searched) REPIN (the rule's name; the values hold): every word in the name / tags / line
check("(b) search: every word, case aside, in the name, the tags or the derived line — across the Library", (searchPictures(items, "  HOODIE ") ?? []).map(librarySlug), [
  "grey-cropped-hoodie-set",
  "white-hoodie-black-shorts",
  "red-cropped-zip-hoodie",
  "grey-oversized-hoodie",
]);
// LB1 REPIN (the rule's name; the value holds): the folder is still not searched
check("(b) search: the folder name alone does not match (not a name, a tag or the line)", (searchPictures(items, "street") ?? []).length, 0);
check("(b) search: empty → none", searchPictures(items, "  "), null);
check("(b) headings", [headingOf("elena", ""), headingOf("outfits/street", ""), headingOf(null, ""), headingOf("elena", " hoodie ")], [
  "elena",
  "street",
  "Everything",
  "Results for “hoodie”",
]);
// LB1 (2026-11-04) REPIN: the caption names the folder as shown — Everything uploads "to Clothing" (was "to outfits")
check("(b) upload folder + caption", [uploadFolderOf("elena"), uploadCaptionOf("elena"), uploadFolderOf(null), uploadCaptionOf(null), uploadCaptionOf("outfits/gym")], [
  "elena",
  "to elena",
  "outfits",
  "to Clothing",
  "to gym",
]);
// LB1 (2026-11-04) REPIN: the faint parent part reads the top word — "Clothing/" (was "outfits/")
check("(b) the phone's folder label", [phoneFolderParts("outfits/street"), phoneFolderParts("elena")], [
  { parent: "Clothing/", leaf: "street" },
  { parent: "", leaf: "elena" },
]);
check("(b) opens in: asked → current's folder → outfits", [
  openFolderOf(tree, items, "aria", null),
  openFolderOf(tree, items, undefined, items[5].id),
  openFolderOf(tree, items, "nope", undefined),
], ["aria", "outfits/gym", "outfits"]);
check("(b) current by id or url", [isCurrent(items[0], items[0].id), isCurrent(items[0], items[0].url), isCurrent(items[0], null)], [true, true, false]);
check("(b) manage: Rename at exactly 1, Move / Remove at ≥ 1", [manageLive(0), manageLive(1), manageLive(2)], [
  { rename: false, move: false, remove: false },
  { rename: true, move: true, remove: true },
  { rename: false, move: true, remove: true },
]);
check("(b) a new folder inside the open one", [newFolderPath("outfits", " beach "), newFolderPath(null, "trips"), newFolderPath("x", "  "), newFolderPath("x", "a/../b")], [
  "outfits/beach",
  "trips",
  null,
  null,
]);

// (c) strings
check("(c) the None tile", [LIB_COPY.noneTitle, LIB_COPY.noneLines, LIB_COPY.noneCaption], ["None · keeps own clothes", ["Keeps", "own clothes"], "None"]);
check("(c) counts", [LIB_COPY.count(1), LIB_COPY.count(15)], ["1 picture", "15 pictures"]);
check("(c) the manage label", [LIB_COPY.selectLabel(0), LIB_COPY.selectLabel(2)], ["Select pictures", "2 selected"]);
check("(c) empty lines", [LIB_COPY.emptySearch, LIB_COPY.emptyFolder], ["Nothing matches. Try another word.", "Nothing in this folder yet."]);
check("(c) the header + hint words", [LIB_COPY.title, LIB_COPY.search, LIB_COPY.upload, LIB_COPY.manage, LIB_COPY.done, LIB_COPY.closeTip, LIB_COPY.hint, LIB_COPY.hintPhone], [
  "Library",
  "Search the library",
  "Upload",
  "Manage",
  "Done",
  "Close (esc)",
  "Click to pick",
  "Tap to pick",
]);
check("(c) the remove confirm says the file stays", [LIB_COPY.removeTitle(1, "black-slip-dress"), LIB_COPY.removeTitle(3, ""), LIB_COPY.removeBody(1).includes("The file stays in storage")], [
  "Remove black-slip-dress?",
  "Remove 3 pictures?",
  true,
]);

// (d) kinds ↔ folders
check("(d) kindOfFolder", ["outfits/gym", "backgrounds", "props/cars", "elena", ""].map(kindOfFolder), ["outfit", "background", "misc", "outfit", "outfit"]);
check("(d) topKindOf (a move outside the three keeps the kind)", ["props/x", "plan 3 picks"].map(topKindOf), ["misc", null]);
check("(d) the slug", [librarySlug({ name: "grey-cropped-hoodie-set.jpg" }), librarySlug({ name: "x.PNG" }), librarySlug({ name: null })], ["grey-cropped-hoodie-set", "x", "picture"]);

// (e) the window
const html = renderToStaticMarkup(
  h(Library, { for: "Sidewalk", folder: "elena", current: items[0].id, onClose: () => {}, preload: { items, folders: rows, characters: chars } }),
);
check("(e) the dialog + title + context", [count(html, 'role="dialog" aria-label="Library"'), count(html, ">Library<"), count(html, 'Picking an outfit for <span class="who">Sidewalk</span>')], [1, 1, 1]);
check("(e) the header controls", [count(html, 'placeholder="Search the library"'), count(html, ">Upload<"), count(html, ">Manage<"), count(html, 'title="Close (esc)"')], [1, 2, 1, 1]);
check("(e) the tree: Everything + 11 folders, elena selected, street at 26 px", [
  count(html, 'class="lib-frow'),
  count(html, 'class="lib-frow on"'),
  count(html, 'style="padding-left:26px" data-folder="outfits/street"'),
  count(html, 'aria-label="Made by the agent"'),
  count(html, ">New folder<"),
], [12, 1, 1, 1, 1]);
check("(e) the sub-header", [count(html, '<span class="h">elena</span>'), count(html, ">2 pictures<"), count(html, ">Click to pick<")], [1, 1, 1]);
check("(e) None first (not ringed: a picture is current), the two tiles, Upload last", [
  html.indexOf("None · keeps own clothes") < html.indexOf("grey-cropped-hoodie-set"),
  count(html, 'class="lib-tile none"'),
  count(html, 'class="lib-tile cur"'),
  count(html, 'title="Upload to this folder"'),
  count(html, ">to elena<"),
  html.lastIndexOf("Upload to this folder") > html.lastIndexOf("white-hoodie-black-shorts"),
], [true, 1, 1, 1, 1, true]);
check("(e) the current pick ticked, its caption in ink", [count(html, 'class="badge"'), count(html, '<span class="cap ink">grey-cropped-hoodie-set</span>')], [1, 1]);
const none = renderToStaticMarkup(h(Library, { folder: "props", current: null, onClose: () => {}, preload: { items, folders: rows, characters: chars } }));
check("(e) current null → None ringed; an empty folder's line; no context line", [
  count(none, 'class="lib-tile none cur"'),
  count(none, "Nothing in this folder yet."),
  count(none, "Picking an outfit for"),
], [1, 1, 0]);

// ── LB1 (2026-11-04): the Library tab ───────────────────────────────────────────────────────────────────────────────
const PageComp = comp((PageMod as unknown as { default: unknown }).default ?? PageMod) as unknown as (p: unknown) => null;
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
const writeDefaultFor = named<(c: LibCharacter, itemId: string) => Promise<LibCharacter>>(PageMod, "writeDefaultFor");
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'");

// (f) the three words
check("(f) topFolderWord: the three kinds in Daniel's words, every other folder its own name (case kept)", [
  topFolderWord("outfits"), topFolderWord("backgrounds"), topFolderWord("props"), topFolderWord("elena"), topFolderWord("plan 3 picks"), topFolderWord("Outfits"), topFolderWord(""),
], ["Clothing", "Backgrounds", "Misc", "elena", "plan 3 picks", "Outfits", ""]);
check("(f) the one map (kind → word)", TOP_FOLDER_WORDS, { outfit: "Clothing", background: "Backgrounds", misc: "Misc" });
check("(f) folderLabel: a top folder's word, a subfolder's leaf", ["outfits", "outfits/street", "props", "props/cars", "elena", "backgrounds/rooms"].map(folderLabel), ["Clothing", "street", "Misc", "cars", "elena", "rooms"]);
check("(f) folderPathLabels: the top word first", [folderPathLabels("outfits/street"), folderPathLabels("props"), folderPathLabels("elena/valentine"), folderPathLabels("")], [["Clothing", "street"], ["Misc"], ["elena", "valentine"], []]);
check("(f) the tree's labels (paths and names unchanged)", tree.map((f) => f.label), ["elena", "isabelle", "aria", "Clothing", "dresses", "gym", "street", "Backgrounds", "rooms", "Misc", "plan 3 picks"]);
check("(f) headings + captions read the words", [headingOf("outfits", ""), headingOf("backgrounds", ""), headingOf("props", ""), headingOf("outfits/gym", ""), uploadCaptionOf("props"), uploadCaptionOf("backgrounds/rooms"), phoneFolderParts("props").leaf, phoneFolderParts("backgrounds/rooms").parent], [
  "Clothing", "Backgrounds", "Misc", "gym", "to Misc", "to rooms", "Misc", "Backgrounds/",
]);
check("(f) display only: the kinds and the paths stay", [kindOfFolder("outfits/street"), kindOfFolder("props"), tree.map((f) => f.path).includes("outfits"), tree.map((f) => f.path).includes("Clothing")], ["outfit", "misc", true, false]);

// (g) the window, through LibraryBody
check("(g) the window's tree says Clothing · Backgrounds · Misc (not the paths' words), data-folder keeps the path", [
  count(html, '<span class="n">Clothing</span>'), count(html, '<span class="n">Backgrounds</span>'), count(html, '<span class="n">Misc</span>'),
  count(html, '<span class="n">outfits</span>') + count(html, '<span class="n">props</span>'), count(html, 'data-folder="outfits"'),
], [1, 1, 1, 0, 1]);
check("(g) the window has no ★ chip and no page parts", [count(html, 'class="star"'), count(html, "libp-"), count(none, 'class="star"')], [0, 0, 0]);
const winPhone = renderToStaticMarkup(h(Library, { for: "Sidewalk", folder: "outfits", current: null, phone: true, onClose: () => {}, preload: { items, folders: rows, characters: chars } }));
check("(g) the window's phone sheet: the scrim button, the grabber, the folder buttons (Clothing/street faint parent), Tap to pick, the bar, None ringed", [
  count(winPhone, '<div class="lib-root phone" data-testid="library">'), count(winPhone, 'class="lib-scrim" aria-label="Close the Library"'), count(winPhone, 'class="lib-grab"'),
  count(winPhone, '<button type="button" class="lib-fbtn'), count(winPhone, '<span class="par">Clothing/</span>street'), count(winPhone, ">Tap to pick<"),
  count(winPhone, 'class="lib-bar"'), count(winPhone, 'class="lib-tile none cur"'), count(winPhone, '<span class="h">Clothing</span>'), count(winPhone, 'class="lib-tree"'),
], [1, 1, 1, 12, 1, 1, 1, 1, 1, 0]);

// (h) the page — the fixtures: a labelled outfit (the agent's labels + tags + the derived line), a character's default
const OUTFIT = "00000000-0000-4000-8000-0000000000aa";
const labelled: WardrobeItem = {
  id: OUTFIT, user_id: "u", kind: "outfit", folder: "outfits/street",
  url: "https://storage.realstagram.ai/wardrobe/u/outfit/red-zip-set.jpg", name: "red-zip-set.jpg", width: 900, height: 1600, sort: 99, created_at: "2026-10-20T10:00:00Z",
  labels: { name: "red-zip-set", category: "full outfit", folder: "streetwear", garments: ["red cropped zip hoodie", "black biker shorts"], footwear: "white sneakers", colors: ["red", "black"], vibe: "sporty street", settings: ["street day", "gym"], quality: "good", set: "full set", accessories: [], notes: "  " },
  tags: ["red", "hoodie", "street"],
  description: "red cropped zip hoodie, black biker shorts · sporty street · street day, gym",
};
const pageItems = [...items, labelled];
const ELENA = "11111111-1111-4111-8111-111111111111";
const ARIA = "22222222-2222-4222-8222-222222222222";
const roster: LibCharacter[] = [
  { id: ELENA, name: "Elena/Valentine", default_outfit_id: OUTFIT },
  { id: "33333333-3333-4333-8333-333333333333", name: "Isabelle", default_outfit_id: null },
  { id: ARIA, name: "Aria", default_outfit_id: items[2].id },
];
const pagePreload = { items: pageItems, folders: rows, characters: roster.map((c) => c.name), roster };
const pushed: string[] = [];
const router = { push: (u: string) => pushed.push(u), replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
const page = (qs: string, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(h(AppRouterContext.Provider, { value: router }, h(SearchParamsContext.Provider, { value: new URLSearchParams(qs) }, h(PageComp as never, { preload: pagePreload, ...props } as never))));
const all = page("");
check("(h) the page: its root, the header — Library · the meta · search · Upload · Manage", [
  count(all, 'class="libp-root" data-testid="library-page"'), count(all, '<button type="button" class="t">Library</button>'), count(all, '<span class="tr-meta">10 pictures in 11 folders</span>'),
  count(all, 'placeholder="Search the library"'), count(all, ">Upload<"), count(all, ">Manage<"), count(all, 'role="dialog"'), count(all, ">Close (esc)<") + count(all, 'title="Close (esc)"'),
], [1, 1, 1, 1, 2, 1, 0, 0]);
// LB3 (2026-11-05) REPIN: the page's tree is pageTree — the 3 characters' folders first, then Everything and its 10 children
// (Clothing's 3 subfolders hoisted, no "Clothing" row: "outfits" IS Everything) — 14 rows (was 12: Everything + 11 folders);
// Clothing · Backgrounds · Misc → 0 · 1 · 1 (was 1 · 1 · 1). The window keeps its 12 (e) and its words (g).
check("(h) the page's tree: the window's rows in Saved's pane — 3 characters + Everything + 10 folders, no Clothing row, Backgrounds · Misc, New folder; Everything open (no ?folder)", [
  count(all, '<nav class="lib-tree libp-tree" aria-label="Folders">'), count(all, 'class="lib-frow'), count(all, 'class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder=""'),
  ["Clothing", "Backgrounds", "Misc"].map((w) => count(all, `<span class="n">${w}</span>`)), count(all, ">New folder<"), count(all, '<span class="h">Everything</span>'), count(all, ">10 pictures<"),
], [1, 14, 1, [0, 1, 1], 1, 1, 1]);
// LB3 REPIN: Everything uploads "to Everything" (was "to Clothing") — Everything is the clothing library (it lands in outfits)
check("(h) the page's grid: no None tile, no pick hint, the Upload tile (Everything → to Everything)", [count(all, 'class="lib-tile none'), count(all, "Click to pick"), count(all, ">to Everything<"), count(all, '<div class="tr-scroll libp-scroll"><div class="lib-gridwrap" data-testid="library-grid">')], [0, 0, 1, 1]);
check("(h) the ★ chip on a character's default (Elena wears the labelled outfit, Aria hers), none elsewhere", [
  count(all, 'class="star"'), all.includes('<span class="star">★ Elena/Valentine</span>'), all.includes('<span class="star">★ Aria</span>'),
], [2, true, true]);
const street = page("folder=outfits%2Fstreet");
// LB3 REPIN: the crumb reads the page's words — Library / street (was Library / Clothing / street): street sits under Everything
check("(h) ?folder=outfits/street: the crumb Library / street (Library goes up), the heading, the count, the row lit", [
  /<button type="button" class="t up">Library<\/button><span class="c"><span class="sl">\/<\/span><span class="h">street<\/span><\/span><\/nav>/.test(street),
  count(street, '<span class="h">street</span><span class="c tnum">3 pictures</span>'), count(street, 'class="lib-frow on" style="padding-left:26px" aria-current="true" data-folder="outfits/street"'),
], [true, 1, 1]);
check("(h) ?folder=<unknown> → Everything; ?q= → the results heading", [count(page("folder=nope"), '<span class="h">Everything</span>'), count(page("q=hoodie"), "Results for “hoodie”")], [1, 1]);
const det = page("folder=outfits%2Fstreet", { open: OUTFIT });
check("(h) the detail: the right panel, the grid narrows (root .detail), the open tile ringed without a tick", [
  count(det, 'class="libp-root detail"'), count(det, '<aside class="libp-detail" aria-label="Picture">'), count(det, `class="lib-tile cur" title="red-zip-set" data-id="${OUTFIT}"`), count(det, 'class="badge"'),
], [1, 1, 1, 0]);
const rowsOf = (x: string) => [...x.matchAll(/<div class="kv" data-row="([a-z]+)"><span class="l">([^<]+)<\/span><span class="v">([^<]*)<\/span><\/div>/g)].map((m) => [m[1], m[2], m[3]]);
check("(h) the detail's title + rows: Name · Folder (the words) · the labels in order, only the present ones (no empty accessories / notes) · Tags · Default for", [
  count(det, '<span class="t" title="red cropped zip hoodie, black biker shorts · sporty street…">red cropped zip hoodie, black biker shorts · sporty street…</span>'),
  rowsOf(det),
], [1, [
  ["name", "Name", "red-zip-set"],
  ["folder", "Folder", "street"], // LB3 REPIN: the page's words (was "Clothing / street")
  ["description", "Description", "red cropped zip hoodie, black biker shorts · sporty street · street day, gym"],
  ["category", "Category", "full outfit"],
  ["garments", "Garments", "red cropped zip hoodie, black biker shorts"],
  ["footwear", "Footwear", "white sneakers"],
  ["colors", "Colors", "red, black"],
  ["vibe", "Vibe", "sporty street"],
  ["settings", "Settings", "street day, gym"],
  ["set", "Set", "full set"],
  ["quality", "Quality", "good"],
  ["tags", "Tags", "red, hoodie, street"],
  ["default", "Default for", "Elena/Valentine"],
]]);
check("(h) the detail's actions: read-only labels note, Default for… (an outfit, the characters there), Open original (the URL, a new tab), Rename · Move to · Remove", [
  count(det, LIB_COPY.labelsNote.replace("’", "’")), count(det, ">Default for…<"), count(det, `href="${labelled.url}" target="_blank" rel="noopener noreferrer">Open original<`),
  [">Rename<", ">Move to<", ">Remove<"].map((w) => count(det, w)), count(det, "libp-rename"),
], [1, 1, 1, [1, 1, 1], 0]);
const bg = page("", { open: items[7].id });
check("(h) a background's detail: no Default for… (only an outfit can be one), no labels → the agent's line", [count(bg, ">Default for…<"), count(bg, LIB_COPY.noLabels), rowsOf(bg).map((r) => r[0])], [0, 1, ["name", "folder"]]);
check("(h) a stale ?open (a removed picture) draws no panel", count(page("", { open: "00000000-0000-4000-8000-0000000000ff" }), "libp-detail"), 0);

// (i) the page at the phone
// LB3 REPIN: ?folder=outfits has no row in the page's tree ("outfits" IS Everything) → Everything lit, 10 (was Clothing, 5)
const ph = page("folder=outfits", { phone: true });
check("(i) the phone page: the second bar's folder buttons (?folder=outfits → Everything lit), the search row, the sub-header with Upload + Manage, the 3-across grid's root, no tree, no header bands", [
  count(ph, 'class="libp-root phone" data-testid="library-page"'), count(ph, '<div class="tr-sub libp-psub"><nav class="lib-fbtns" aria-label="Folders">'),
  /<button type="button" class="lib-fbtn on" aria-pressed="true">[\s\S]*?<span class="n">Everything<\/span><span class="k tnum">10<\/span><\/button>/.test(ph),
  count(ph, '<div class="lib-searchrow"><label class="lib-search">'), /<div class="lib-sub libp-psubl"><span class="h">Everything<\/span><span class="c tnum">10 pictures<\/span><span class="sp"><\/span><button type="button" class="lib-btn">[\s\S]*?Upload<\/button><button type="button" class="lib-btn" aria-pressed="false">Manage<\/button><\/div>/.test(ph),
  count(ph, 'class="lib-tree'), count(ph, "tr-heads"), count(ph, 'class="lib-bar'),
], [1, 1, true, 1, true, 0, 0, 0]);
const phDet = page("", { phone: true, open: OUTFIT });
check("(i) the phone detail: a tall sheet titled with the outfit's name, the same rows (phone sizes), Done closes", [
  count(phDet, '<section class="hl-sheet tall" aria-label="red cropped zip hoodie, black biker shorts · sporty street…">'), count(phDet, 'class="libp-dbody ph"'), rowsOf(phDet).length, count(phDet, ">Done<"), count(phDet, "libp-detail"),
], [1, 1, 13, 1, 0]);

// (j) the model's page helpers
check("(j) the URL: read (a path normalized, an invalid one → Everything, q ≤ 120) and written (defaults left out)", [
  readLibraryUrl(new URLSearchParams("folder=%20outfits//street%20&q=red")), readLibraryUrl(new URLSearchParams("folder=a/../b")), readLibraryUrl(null), readLibraryUrl(new URLSearchParams(`q=${"x".repeat(200)}`)).q.length,
  librarySearch({ folder: "plan 3 picks", q: " red " }), librarySearch({ folder: null, q: "  " }),
], [{ folder: "outfits/street", q: "red" }, { folder: null, q: "" }, { folder: null, q: "" }, 120, "folder=plan+3+picks&q=red", ""]);
check("(j) labelRowsOf: the shape's fields in order, lists joined, empty / non-text / unknown keys left out; not an object → none", [
  labelRowsOf({ notes: "keep  the zip  open", category: "top", garments: ["white tee", "", 3], season: "summer", extra: "x", coverage: 7 }).map((r) => `${r.label}: ${r.value}`),
  labelRowsOf([]), labelRowsOf(null), labelRowsOf("x"),
], [["Category: top", "Garments: white tee", "Season: summer", "Notes: keep the zip open"], [], [], []]);
check("(j) tagsLine: words, not chips", [tagsLine(["red", " street ", ""]), tagsLine(undefined)], ["red, street", ""]);
check("(j) the ★ defaults: who wears what (several share one), the chip", [
  [...defaultsByItem([...roster, { id: "z", name: "Zoe", default_outfit_id: OUTFIT }]).entries()], starChip(["Elena"]), starChip(["Elena", "Zoe"]), starChip([]), starChip(undefined),
], [[[OUTFIT, ["Elena/Valentine", "Zoe"]], [items[2].id, ["Aria"]]], "★ Elena", "★ Elena, Zoe", null, null]);
check("(j) Default for…: a toggle — another picture sets it, the same one clears it; only outfits", [
  defaultPatchOf(roster[1], OUTFIT), defaultPatchOf(roster[0], OUTFIT), defaultPatchOf(roster[0], items[0].id), [canBeDefault({ kind: "outfit" }), canBeDefault({ kind: "background" }), canBeDefault({ kind: "misc" })],
], [{ id: roster[1].id, default_outfit_id: OUTFIT }, { id: ELENA, default_outfit_id: null }, { id: ELENA, default_outfit_id: items[0].id }, [true, false, false]]);
const SetMod = await import("@/components/characters/CharacterSettings");
const SET_COPY = named<{ outfitClear: string }>(SetMod, "SET_COPY");
check("(j) the clear words are the character page's (SET_COPY.outfitClear); the page's words", [
  LIB_COPY.defaultClear === SET_COPY.outfitClear, LIB_COPY.meta(1, 1), LIB_COPY.meta(1240, 3), LIB_COPY.defaultSet("Elena"), LIB_COPY.defaultCleared("Elena"), LIB_COPY.defaultFor, LIB_COPY.openOriginal,
], [true, "1 picture in 1 folder", "1,240 pictures in 3 folders", "Default outfit for Elena", "Elena · No default outfit", "Default for…", "Open original"]);
check("(j) the page's strings carry no host name", /atlas|openrouter|runpod/i.test(text(all + det + ph + phDet)), false);

// (l) the search finds a tag, the derived line (past the 60 a display name keeps), every word somewhere; an unrelated word nothing
{
  const knit: WardrobeItem = {
    ...items[0], id: "00000000-0000-4000-8000-0000000000bb", folder: "outfits/knits", name: "pic-001.jpg",
    tags: ["seersucker", "Autumn"], labels: {}, description: "cream cable knit sweater, wide-leg trousers, brown loafers · cozy autumn · city weekend",
  };
  const pool = [...items, knit];
  const ids = (q: string) => (searchPictures(pool, q) ?? []).map((it) => it.id);
  check("(l) search: a tag only (any case) · the line only (a word past the display name's 60) · two words from two fields · an unrelated word · the file name still", [
    ids("seersucker"), ids("SEERSUCKER"), ids("weekend"), ids("cable knit"), ids("seersucker loafers"), ids("tuxedo"), ids("seersucker tuxedo"), ids("pic-001"),
  ], [[knit.id], [knit.id], [knit.id], [knit.id], [knit.id], [], [], [knit.id]]);
  // the page's ?q= runs through useLibraryBody — the window's body — so both search the same way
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
  const block = /<div class="libp-uses" data-uses="2"><span class="l">Used in<\/span><ul>(.*?)<\/ul><\/div>/.exec(used);
  const links = [...(block?.[1] ?? "").matchAll(/<li><a data-run="([^"]+)" data-status="([^"]+)" href="([^"]+)">([^<]+)<\/a><\/li>/g)].map((m) => [m[1], m[2], m[3], m[4]]);
  check("(m) two uses: one row each, newest first as given — \"<name> · 4 Nov\" linking to the run's History page (/history/<run>)", links, [
    [R2, "running", `/history/${R2}`, "Image · Nano Banana 2 · 4 Nov"],
    [R1, "succeeded", `/history/${R1}`, "Video · 30 Oct"],
  ]);
  check("(m) the block sits between the rows (+ the labels note) and the actions", /<p class="note">[^<]*<\/p><div class="libp-uses" data-uses="2">.*?<\/div><div class="acts">/.test(used), true);
  const none = page("", { open: OUTFIT, uses: { [OUTFIT]: [] } });
  check("(m) no use → \"Not used in a run yet\" in the mute words, no list", [
    count(none, '<div class="libp-uses" data-uses="0"><span class="l">Used in</span><span class="none">Not used in a run yet</span></div>'), count(none, "<ul>"),
  ], [1, 0]);
  check("(m) while the uses load (not read yet) → nothing drawn, no spinner", [count(page("", { open: OUTFIT }), "libp-uses"), count(page("", { open: OUTFIT }), "Not used")], [0, 0]);
  const phUsed = page("", { phone: true, open: OUTFIT, uses: { [OUTFIT]: two } });
  check("(m) the phone sheet draws the same block (one body)", [count(phUsed, 'class="libp-dbody ph"'), count(phUsed, '<div class="libp-uses" data-uses="2">'), count(phUsed, `href="/history/${R1}"`)], [1, 1, 1]);
  check("(m) the words and the helpers: Used in · Not used in a run yet; the History link encoded; a line without a date when the time is none", [
    LIB_COPY.usedIn, LIB_COPY.notUsed, usedInHref("fde5/x"), usedInLine({ name: "Video", at: "nope" }), usedInLine({ name: "Copy", at: "2026-11-04T12:00:00Z" }),
  ], ["Used in", "Not used in a run yet", "/history/fde5%2Fx", "Video", "Copy · 4 Nov"]);
}

// (n) LB2: the themed scrollbars — an element with `scrollbar-width:thin` gets Chrome's own bar (≥ 121 ignores its
// ::-webkit-scrollbar rules); the hairline bar (hairline.css) needs none
{
  const css = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  check("(n) no scrollbar-width:thin in library.css and saved.css", ["src/components/library/library.css", "src/components/saved/saved.css"].map((p) => /scrollbar-width\s*:\s*thin/.test(css(p))), [false, false]);
  check("(n) the hairline rules stay where they are (hairline.css: 6 px, the Firefox fallback)", [/html ::-webkit-scrollbar\{width:6px;height:6px\}/.test(css("src/app/hairline.css")), /@supports not selector\(::-webkit-scrollbar\)\{html \*\{scrollbar-width:thin;/.test(css("src/app/hairline.css"))], [true, true]);
}

// (k) Default for… → PATCH /api/characters {default_outfit_id, id} (fetch stubbed; nothing leaves the machine)
const calls: { url: string; method: string; body: unknown }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  calls.push({ url, method: init?.method ?? "GET", body });
  const c = { id: body?.id, name: "Isabelle", default_outfit_id: body?.default_outfit_id ?? null };
  return new Response(JSON.stringify({ character: c }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const set = await writeDefaultFor(roster[1], OUTFIT);
const cleared = await writeDefaultFor({ ...roster[1], default_outfit_id: OUTFIT }, OUTFIT);
globalThis.fetch = realFetch;
check("(k) Default for… sets: one PATCH to /api/characters with the character's id and the picture; the answer becomes the roster's row", [calls[0], set], [
  { url: "/api/characters", method: "PATCH", body: { default_outfit_id: OUTFIT, id: roster[1].id } },
  { id: roster[1].id, name: "Isabelle", default_outfit_id: OUTFIT },
]);
check("(k) …and the same character again clears it (default_outfit_id null)", [calls.length, calls[1].body, cleared.default_outfit_id], [2, { default_outfit_id: null, id: roster[1].id }, null]);

// ── LB3 (2026-11-05): the characters' folders first, then Everything; the links; drag-and-drop upload ──────────────────
// the fixtures: Elena is linked to the street hoodie and the white room (+ her ★ default, the labelled outfit — no link row);
// Aria to the street hoodie (+ her ★ default, items[2]); Isabelle to nothing
const ISABELLE = roster[1].id;
const linksOf: Record<string, string[]> = { [items[3].id]: [ELENA, ARIA], [items[7].id]: [ELENA] };
const lb3Items: WardrobeItem[] = pageItems.map((it) => ({ ...it, characters: linksOf[it.id] ?? [] }));
const lb3 = { ...pagePreload, items: lb3Items };
const pg3 = (qs: string, props: Record<string, unknown> = {}) => page(qs, { preload: lb3, ...props });
const folderQs = (id: string, more = "") => `folder=${encodeURIComponent(characterFolderOf(id))}${more}`;
const between = (html: string, open: string, close: string) => {
  const i = html.indexOf(open);
  return i < 0 ? "" : html.slice(i, html.indexOf(close, i) + close.length);
};
const attrs = (html: string, name: string) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((m) => m[1]);
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// (o) the model
{
  const t = pageTree(lb3Items, rows, roster);
  check("(o) pageTree: the characters first, in their order — her folder's path, her name, depth 0, her pictures' count (linked + her ★ default)", t.characters.map((f) => [f.path, f.label, f.depth, f.count, f.character]), [
    [`character:${ELENA}`, "Elena/Valentine", 0, 3, ELENA],
    [`character:${ISABELLE}`, "Isabelle", 0, 0, ISABELLE],
    [`character:${ARIA}`, "Aria", 0, 2, ARIA],
  ]);
  check("(o) pageTree: Everything's children — Clothing's folders hoisted (no \"outfits\" row, depth 1), Backgrounds + Misc (always there) one level down with their subfolders, then the rest by name; the paths kept, the sparkle kept", [
    t.folders.map((f) => f.path), t.folders.map((f) => f.label), t.folders.map((f) => f.depth), t.folders.filter((f) => f.agent).map((f) => f.path),
  ], [
    ["outfits/dresses", "outfits/gym", "outfits/street", "backgrounds", "backgrounds/rooms", "props", "aria", "elena", "isabelle", "plan 3 picks"],
    ["dresses", "gym", "street", "Backgrounds", "rooms", "Misc", "aria", "elena", "isabelle", "plan 3 picks"],
    [1, 1, 1, 1, 2, 1, 1, 1, 1, 1],
    ["plan 3 picks"],
  ]);
  check("(o) pageTree: a deeper Clothing folder keeps its nesting (outfits/agent/upscaled → agent 1 · upscaled 2); a character without an id (the window's name-only roster) has no folder; an empty Library still has Backgrounds and Misc", [
    pageTree([item("outfits/agent/upscaled", "up-1")], [], []).folders.map((f) => `${f.label}:${f.depth}`),
    pageTree(lb3Items, rows, [{ id: "", name: "Nameonly", default_outfit_id: null }]).characters.length,
    pageTree([], [], []).folders.map((f) => f.path),
  ], [["agent:1", "upscaled:2", "Backgrounds:1", "Misc:1"], 0, ["backgrounds", "props"]]);
  check("(o) the window's tree is not the page's: libraryTree unchanged (the kinds' word rows, the character-named folders first)", libraryTree(lb3Items, rows, chars).map((f) => f.label), ["elena", "isabelle", "aria", "Clothing", "dresses", "gym", "street", "Backgrounds", "rooms", "Misc", "plan 3 picks"]);
  check("(o) a character's folder = her linked pictures + her ★ default (always counted), in the Library's order; Isabelle none", [
    characterPictures(lb3Items, roster[0]).map(librarySlug), characterPictures(lb3Items, roster[2]).map(librarySlug), characterPictures(lb3Items, roster[1]).length,
  ], [["white-room", "red-cropped-zip-hoodie", "red-zip-set"], ["red-tee-light-barrel-jeans", "red-cropped-zip-hoodie"], 0]);
  const hoodie = lb3Items[3];
  const labelledLb3 = lb3Items.find((x) => x.id === OUTFIT)!;
  check("(o) isLinked (a row) vs inCharacterFolder (a row or her default); no `characters` read → not linked", [
    isLinked(hoodie, roster[0]), inCharacterFolder(hoodie, roster[0]), isLinked(labelledLb3, roster[0]), inCharacterFolder(labelledLb3, roster[0]), inCharacterFolder(labelledLb3, roster[1]), isLinked(items[3], roster[0]), isLinked(hoodie, { id: "" }),
  ], [true, true, false, true, false, false, false]);
  check("(o) the folder's id in the URL: character:<id> ↔ the id; anything else none", [
    characterFolderOf("abc"), characterIdOf("character:abc"), characterIdOf("character:"), characterIdOf("outfits"), characterIdOf(null), CHARACTER_FOLDER,
  ], ["character:abc", "abc", null, null, null, "character:"]);
  const E = characterFolderOf(ELENA);
  check("(o) the page's path words (the crumb, the detail's Folder row): Clothing's folders under Everything, Backgrounds / Misc by their word, her name", [
    pagePathLabels("outfits/street"), pagePathLabels("outfits"), pagePathLabels("outfits/agent/upscaled"), pagePathLabels("backgrounds/rooms"), pagePathLabels("props"), pagePathLabels("plan 3 picks"),
    pagePathLabels(E, roster), pagePathLabels(characterFolderOf("zzz"), roster),
  ], [["street"], [], ["agent", "upscaled"], ["Backgrounds", "rooms"], ["Misc"], ["plan 3 picks"], ["Elena/Valentine"], []]);
  check("(o) the open folder's words + heading: Everything (none, \"outfits\"), a folder's name, her name (unknown → Everything); a search → Results for", [
    [null, "outfits", "outfits/gym", "backgrounds", "props/references", E, characterFolderOf("zzz")].map((f) => pageFolderWords(f, roster)), pageHeadingOf(E, "", roster), pageHeadingOf(E, " red ", roster),
  ], [["Everything", "Everything", "gym", "Backgrounds", "references", "Elena/Valentine", "Everything"], "Elena/Valentine", "Results for “red”"]);
  const where = [null, E, "outfits/gym", "backgrounds", "props"];
  check("(o) where a page upload lands (Everything / her folder → outfits, kind outfit; a folder → itself, Backgrounds → background, Misc → misc) and its caption", [
    where.map((f) => pageUploadFolderOf(f)), where.map((f) => kindOfFolder(pageUploadFolderOf(f))), where.map((f) => pageUploadCaptionOf(f, roster)),
  ], [["outfits", "outfits", "outfits/gym", "backgrounds", "props"], ["outfit", "outfit", "outfit", "background", "misc"], ["to Everything", "to Elena/Valentine", "to gym", "to Backgrounds", "to Misc"]]);
  check("(o) a page New folder: Everything / her folder → under outfits (it shows under Everything); a folder → inside it", [
    pageNewFolderPath(null, " beach "), pageNewFolderPath(E, "trips"), pageNewFolderPath("backgrounds", "rooms 2"), pageNewFolderPath(null, " "),
  ], ["outfits/beach", "outfits/trips", "backgrounds/rooms 2", null]);
  check("(o) the page's phone button parts: the faint parent in the page's words", [pagePhoneParts("outfits/agent/upscaled"), pagePhoneParts("outfits/street"), pagePhoneParts("backgrounds/rooms"), pagePhoneParts("props")], [
    { parent: "agent/", leaf: "upscaled" }, { parent: "", leaf: "street" }, { parent: "Backgrounds/", leaf: "rooms" }, { parent: "", leaf: "Misc" },
  ]);
  check("(o) the page's Move to: Everything (= outfits, the clothing library's top) first, then Everything's children one level in", pageMoveTree(t, lb3Items).map((f) => `${f.path}|${f.label}|${f.depth}`).slice(0, 5), [
    "outfits|Everything|0", "outfits/dresses|dresses|1", "outfits/gym|gym|1", "outfits/street|street|1", "backgrounds|Backgrounds|1",
  ]);
  check("(o) addToRow: linked → ticked, a toggle (unlink); her default only → ticked, locked (no link to remove); not in → link; a mixed selection → link them all; all in (one by default) → unlink; nothing asked → no tick", [
    addToRow([hoodie], roster[0]), addToRow([labelledLb3], roster[0]), addToRow([hoodie], roster[1]), addToRow([hoodie, lb3Items[0]], roster[0]), addToRow([hoodie, labelledLb3], roster[0]), addToRow([], roster[0]),
  ], [
    { on: true, locked: false, link: false }, { on: true, locked: true, link: false }, { on: false, locked: false, link: true }, { on: false, locked: false, link: true }, { on: true, locked: false, link: false }, { on: false, locked: false, link: true },
  ]);
  check("(o) pageManageLive: Add to… with ≥ 1; Remove from <name> in her folder with ≥ 1 LINKED picture (her default alone has no link)", [
    pageManageLive([], null), pageManageLive([hoodie], roster[0]), pageManageLive([labelledLb3], roster[0]), pageManageLive([hoodie], null),
  ], [{ addTo: false, unlink: false }, { addTo: true, unlink: true }, { addTo: true, unlink: false }, { addTo: true, unlink: false }]);
  check("(o) the LB3 strings", [
    LIB_COPY.everything, LIB_COPY.characters, LIB_COPY.addTo, LIB_COPY.removeFrom("Anna Lush"), LIB_COPY.nothingLinked, LIB_COPY.dropTo("Everything"), LIB_COPY.picturesOnly,
    LIB_COPY.linksNotSetUp, LIB_COPY.linksNotSetUp === LINKS_NOT_SET_UP, LIB_COPY.linkedTo(1, "Aria"), LIB_COPY.linkedTo(3, "Aria"), LIB_COPY.unlinkedFrom(1, "Aria"), LIB_COPY.unlinkedFrom(2, "Aria"),
  ], [
    "Everything", "Characters", "Add to…", "Remove from Anna Lush", "Nothing linked yet — add from Everything.", "Drop to upload to Everything", "Pictures only.",
    "Character folders are not set up yet — run supabase/phase-ca-library-character-links.sql first.", true, "Added to Aria", "3 pictures added to Aria", "Removed from Aria", "2 pictures removed from Aria",
  ]);
}

// (p) the page's tree, a character's folder, the drag
{
  const all3 = pg3("");
  const nav3 = between(all3, '<nav class="lib-tree libp-tree" aria-label="Folders">', "</nav>");
  const indent = (p: string) => new RegExp(`style="padding-left:(\\d+)px"(?: aria-current="true")? data-folder="${esc(p)}"`).exec(nav3)?.[1];
  check("(p) the tree: \"Characters\" over her rows, the characters in their order, Everything, then the hoisted folders, Backgrounds, Misc, the rest; the indent (8 · 8 · 26 · 26 · 44)", [
    attrs(nav3, "data-folder"), count(nav3, '<span class="lib-tgrp">Characters</span>'), nav3.indexOf("lib-tgrp") < nav3.indexOf(`data-folder="character:${ELENA}"`),
    [`character:${ELENA}`, "", "outfits/street", "backgrounds", "backgrounds/rooms"].map(indent),
  ], [
    [`character:${ELENA}`, `character:${ISABELLE}`, `character:${ARIA}`, "", "outfits/dresses", "outfits/gym", "outfits/street", "backgrounds", "backgrounds/rooms", "props", "aria", "elena", "isabelle", "plan 3 picks"],
    1, true, ["8", "8", "26", "26", "44"],
  ]);
  check("(p) the header is unchanged: \"10 pictures in 11 folders\" (the real folders), the search, Upload, Manage", [count(all3, '<span class="tr-meta">10 pictures in 11 folders</span>'), count(all3, 'placeholder="Search the library"'), count(all3, ">Manage<")], [1, 1, 1]);
  const ef = pg3(folderQs(ELENA));
  const gridIds = (x: string) => attrs(between(x, '<div class="lib-grid">', 'title="Upload to this folder"'), "data-id");
  check("(p) ?folder=character:<Elena>: her row lit, the crumb Library / Elena/Valentine, the heading + count, her grid = the linked two + her ★ default, the Upload tile \"to Elena/Valentine\"", [
    count(ef, `class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder="character:${ELENA}"`),
    /<button type="button" class="t up">Library<\/button><span class="c"><span class="sl">\/<\/span><span class="h">Elena\/Valentine<\/span><\/span><\/nav>/.test(ef),
    count(ef, '<span class="h">Elena/Valentine</span><span class="c tnum">3 pictures</span>'), gridIds(ef),
    count(ef, '<span class="star">★ Elena/Valentine</span>'), count(ef, ">to Elena/Valentine<"),
  ], [1, true, 1, [lb3Items[7].id, lb3Items[3].id, OUTFIT], 1, 1]);
  const isa = pg3(folderQs(ISABELLE));
  check("(p) an empty character's folder: \"Nothing linked yet — add from Everything.\" (not the empty-folder line), the Upload tile there", [count(isa, "Nothing linked yet — add from Everything."), count(isa, "Nothing in this folder yet."), gridIds(isa).length, count(isa, ">to Isabelle<")], [1, 0, 0, 1]);
  const efq = pg3(folderQs(ELENA, "&q=hoodie"));
  check("(p) a search in her folder searches within it (the street hoodie + the labelled outfit — not elena's own hoodies), her row stays lit, the crumb keeps her name", [
    gridIds(efq), count(efq, "Results for “hoodie”"), count(efq, `class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder="character:${ELENA}"`),
    /<span class="h">Elena\/Valentine<\/span><\/span><\/nav>/.test(efq),
  ], [[lb3Items[3].id, OUTFIT], 1, 1, true]);
  check("(p) an unknown character's folder (the characters read) → Everything; ?folder=outfits → Everything (\"outfits\" IS Everything)", [count(pg3(folderQs("99999999-9999-4999-8999-999999999999")), '<span class="h">Everything</span>'), count(pg3("folder=outfits"), '<span class="h">Everything</span>')], [1, 1]);
  const win3 = renderToStaticMarkup(h(Library, { folder: "outfits", current: null, onClose: () => {}, preload: { items: lb3Items, folders: rows, characters: chars } }));
  check("(p) the desktop page's tiles drag (draggable, one per picture); the window's never; the phone page's never", [count(all3, 'draggable="true"'), gridIds(all3).length, count(win3, 'draggable="true"'), count(pg3("", { phone: true }), 'draggable="true"')], [10, 10, 0, 0]);
}

// (q) the detail's Add to… and Remove from <name>
{
  const menuRows = (x: string) =>
    [...between(x, '<div class="lib-menu hl-pop libp-amenu', "</div>").matchAll(/<button type="button" role="menuitemcheckbox" aria-checked="(true|false)" class="row( on)?"( disabled="")?(?: title="[^"]*")? data-character="([^"]+)">([\s\S]*?)<\/button>/g)]
      .map((m) => [m[4], m[1] === "true", !!m[3], text(m[5])]);
  const hoodieOpen = pg3(folderQs(ELENA), { open: lb3Items[3].id, menu: "add" });
  check("(q) the detail's Add to…: the characters in their order, a tick on the folders it is in (Elena, Aria), each a toggle", [count(hoodieOpen, 'aria-expanded="true" data-add-to="">Add to…'), menuRows(hoodieOpen)], [1, [
    [ELENA, true, false, "Elena/Valentine"], [ISABELLE, false, false, "Isabelle"], [ARIA, true, false, "Aria"],
  ]]);
  check("(q) in her folder: \"Remove from Elena/Valentine\" (live: it is linked) in place of Remove; Default for… stays; the menu has the detail's look", [
    count(hoodieOpen, '<button type="button" class="lib-act" style="opacity:1" data-unlink="">Remove from Elena/Valentine</button>'), count(hoodieOpen, ">Remove<"), count(hoodieOpen, ">Default for…<"), count(hoodieOpen, "libp-amenu libp-dmenu"),
  ], [1, 0, 1, 1]);
  const defOpen = pg3(folderQs(ELENA), { open: OUTFIT, menu: "add" });
  check("(q) her ★ default (no link row): her row ticked but locked — \"Default outfit\", not a toggle; Remove from <name> off (nothing to unlink, the title says why)", [
    menuRows(defOpen)[0], count(defOpen, 'disabled="" title="The default outfit of Elena/Valentine stays in the folder — Default for… changes it" data-unlink="">Remove from Elena/Valentine</button>'),
  ], [[ELENA, true, true, "Elena/ValentineDefault outfit"], 1]);
  const evOpen = pg3("", { open: lb3Items[3].id });
  check("(q) outside her folder: Remove (the row) as before, no Remove from; Add to… on a background too (any picture links)", [
    count(evOpen, ">Remove<"), count(evOpen, "Remove from"), count(pg3("", { open: lb3Items[7].id }), 'data-add-to="">Add to…'), count(pg3("", { open: lb3Items[7].id }), ">Default for…<"),
  ], [1, 0, 1, 0]);
  check("(q) the phone sheet draws the same Add to… (inline) and Remove from <name>", [
    menuRows(pg3(folderQs(ELENA), { phone: true, open: lb3Items[3].id, menu: "add" })).length, count(pg3(folderQs(ELENA), { phone: true, open: lb3Items[3].id }), ">Remove from Elena/Valentine<"),
  ], [3, 1]);
}

// (r) Manage's Add to… and Remove from <name>
{
  const two = [lb3Items[3].id, lb3Items[7].id];
  const m = pg3(folderQs(ELENA), { start: { manage: true, sel: two, addOpen: true } });
  const h2 = between(m, '<div class="tr-h2 libp-h2">', '<nav class="lib-tree');
  check("(r) Manage in her folder: 2 selected · Rename (off at 2) · Move to · Add to… (open) · Remove from Elena/Valentine (live) — no Remove", [
    count(h2, ">2 selected<"), /<button type="button" class="lib-act" style="opacity:0.35" disabled="">Rename<\/button>/.test(h2), count(h2, ">Move to<"),
    count(h2, 'aria-expanded="true" data-add-to="">Add to…'), count(h2, '<span class="lw">Remove from Elena/Valentine</span>'), count(h2, ">Remove<"),
  ], [1, true, 1, 1, 1, 0]);
  check("(r) Manage's Add to… menu: ticked where every selected picture is in her folder (Elena), not for Aria (the room is not hers), Isabelle", [...between(m, '<div class="lib-menu hl-pop libp-amenu"', "</div>").matchAll(/aria-checked="(true|false)"[^>]*data-character="([^"]+)"/g)].map((x) => [x[2], x[1]]), [
    [ELENA, "true"], [ISABELLE, "false"], [ARIA, "false"],
  ]);
  const ev = pg3("", { start: { manage: true, sel: [lb3Items[0].id] } });
  check("(r) Manage on Everything: Add to… (closed) beside Rename · Move to · Remove; nothing selected → Add to… off", [
    count(ev, 'aria-expanded="false" data-add-to="">Add to…'), count(ev, ">Remove<"), count(ev, "Remove from"), count(pg3("", { start: { manage: true } }), 'style="opacity:0.35" disabled="" aria-expanded="false" data-add-to=""'),
  ], [1, 1, 0, 1]);
  const phm = pg3(folderQs(ELENA), { phone: true, start: { manage: true, sel: two } });
  check("(r) the phone's Manage bar: Rename · Move to · Add to… · Remove from <name> (ellipsized) · Done", [count(phm, '<div class="lib-bar libp-bar">'), count(between(phm, '<div class="lib-bar libp-bar">', ">Done<"), 'class="lib-act'), count(phm, '<span class="lw">Remove from Elena/Valentine</span>')], [1, 4, 1]);
}

// (s) the drop overlay
{
  const ov = (qs: string, extra: Record<string, unknown> = {}) => /<div class="libp-drop" data-drop="" aria-hidden="true"><span class="w">([^<]+)<\/span><\/div>/.exec(pg3(qs, { dropping: true, ...extra }))?.[1] ?? null;
  check("(s) the drop overlay: \"Drop to upload to <folder>\" in the open folder's words — Everything, her name, a subfolder, Backgrounds, Misc; the phone too; none while nothing is dragged", [
    ov(""), ov(folderQs(ELENA)), ov("folder=outfits%2Fstreet"), ov("folder=backgrounds"), ov("folder=props"), ov("", { phone: true }), count(pg3(""), "libp-drop"),
  ], ["Drop to upload to Everything", "Drop to upload to Elena/Valentine", "Drop to upload to street", "Drop to upload to Backgrounds", "Drop to upload to Misc", "Drop to upload to Everything", 0]);
  const css = readFileSync(new URL("../src/components/library/library.css", import.meta.url), "utf8");
  check("(s) the overlay takes no pointer (the drop lands beneath, the window listeners take it); -webkit-backdrop-filter before backdrop-filter", [
    /\.libp-drop\{[^}]*pointer-events:none/.test(css), /\.libp-drop\{[^}]*-webkit-backdrop-filter:blur\(6px\);backdrop-filter:blur\(6px\)/.test(css),
  ], [true, true]);
  const pageSrc = readFileSync(new URL("../src/components/library/LibraryPage.tsx", import.meta.url), "utf8");
  check("(s) the drop zone: window listeners for files only (\"Files\" in the drag's types — a dragged tile never has it), the drop runs the Upload tile's path (body.addFiles)", [
    /\.includes\("Files"\)/.test(pageSrc), ["dragenter", "dragover", "dragleave", "drop"].every((ev) => pageSrc.includes(`window.addEventListener("${ev}"`) && pageSrc.includes(`window.removeEventListener("${ev}"`)),
    /addFiles\.current\(files\)/.test(pageSrc), BodyMod.LIB_DRAG_TYPE, BodyMod.LIB_DRAG_TYPE.includes("Files"),
  ], [true, true, true, "text/x-wardrobe-items", false]);
}

// (t) the phone page
{
  const btns = (x: string) =>
    [...between(x, '<nav class="lib-fbtns"', "</nav>").matchAll(/<button type="button" class="lib-fbtn( on)?" aria-pressed="(?:true|false)">([\s\S]*?)<\/button>/g)].map((m) => {
      const k = /<span class="k tnum">(\d+)<\/span>/.exec(m[2])?.[1] ?? "";
      return `${m[1] ? "*" : ""}${text(m[2].replace(/<span class="k tnum">\d+<\/span>/, ""))}${k ? `:${k}` : ""}`;
    });
  check("(t) the phone's folder buttons: the characters first (their counts; an empty one without), then Everything (lit), then Everything's children in the page's words", btns(pg3("", { phone: true })), [
    "Elena/Valentine:3", "Isabelle", "Aria:2", "*Everything:10", "dresses:1", "gym:1", "street:3", "Backgrounds:1", "Backgrounds/rooms:1", "Misc", "aria:1", "elena:2", "isabelle", "plan 3 picks:1",
  ]);
  const phe = pg3(folderQs(ELENA), { phone: true });
  check("(t) her folder on the phone: her button lit, the sub-header \"Elena/Valentine · 3 pictures\", her three tiles", [btns(phe)[0], count(phe, '<span class="h">Elena/Valentine</span><span class="c tnum">3 pictures</span>'), count(phe, 'class="lib-tile" ')], ["*Elena/Valentine:3", 1, 3]);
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
      if (linkStatus !== 200) return ok({ error: LINKS_NOT_SET_UP }, linkStatus);
      return ok({ items: (body?.item_ids as string[]).map((id) => ({ id, characters: [body?.character_id] })) });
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
  const herDrop = await BodyMod.uploadPictures([pic("a.jpg"), pic("b.jpg")], { folder: "outfits", characterId: ELENA }, (e) => seen.push(e.file.name));
  const kinds = net.map((c) => `${c.method} ${c.url.startsWith("https://r2.golden.invalid/") ? "R2" : c.url}`);
  check("(u) a drop in her folder: per picture presign (the Library's outfit scope) · PUT · POST /api/wardrobe (kind outfit, folder outfits, its name and size); then ONE link POST for the two, last", [
    kinds.filter((k) => k === "POST /api/upload/presign").length, kinds.filter((k) => k === "PUT R2").length, net.filter((c) => c.url === "/api/upload/presign").map((c) => c.body?.scope),
    net.filter((c) => c.url === "/api/wardrobe").map((c) => [c.body?.kind, c.body?.folder, c.body?.name, c.body?.width, c.body?.height]),
    net.filter((c) => c.url === "/api/wardrobe/links").map((c) => c.body), kinds[kinds.length - 1],
  ], [2, 2, [{ kind: "wardrobe" }, { kind: "wardrobe" }], [["outfit", "outfits", "a.jpg", 1080, 1920], ["outfit", "outfits", "b.jpg", 1080, 1920]], [{ item_ids: ["n1", "n2"], character_id: ELENA, on: true }], "POST /api/wardrobe/links"]);
  check("(u) …the answer: the two added (the batch's order), nothing failed, linked; each picture reported once (the tile's count)", [herDrop.added.map((x) => x.id), herDrop.failed, herDrop.linkError, seen.sort()], [["n1", "n2"], [], null, ["a.jpg", "b.jpg"]]);
  net.length = 0;
  const bgDrop = await BodyMod.uploadPictures([pic("room.jpg")], { folder: "backgrounds", characterId: null });
  const miscDrop = await BodyMod.uploadPictures([pic("car.jpg")], { folder: "props", characterId: null });
  check("(u) Backgrounds / Misc: the background / misc scope and kind, no link POST", [
    net.filter((c) => c.url === "/api/upload/presign").map((c) => (c.body?.scope as { kind?: string } | undefined)?.kind), net.filter((c) => c.url === "/api/wardrobe").map((c) => c.body?.kind),
    net.some((c) => c.url === "/api/wardrobe/links"), [bgDrop.added.length, miscDrop.added.length],
  ], [["backgrounds", "misc"], ["background", "misc"], false, [1, 1]]);
  net.length = 0;
  linkStatus = 503;
  presignFail = "big.jpg";
  const partial = await BodyMod.uploadPictures([pic("ok.jpg"), pic("big.jpg")], { folder: "outfits", characterId: ARIA });
  check("(u) a picture that fails is reported in words, the others go on; the link POST carries the added ones only; a 503 (the table missing) → the link's error in its words, the pictures stay added", [
    partial.added.length, partial.failed, net.filter((c) => c.url === "/api/wardrobe/links").map((c) => (c.body?.item_ids as string[]).length), partial.linkError,
  ], [1, ["big.jpg: The file is too large."], [1], LINKS_NOT_SET_UP]);
  net.length = 0;
  linkStatus = 200;
  const links = await linkWardrobeItems(["i1", "i2"], ARIA, false);
  check("(u) linkWardrobeItems → POST /api/wardrobe/links { item_ids, character_id, on } and the answer's links", [net.map((c) => [c.method, c.url, c.body]), links], [
    [["POST", "/api/wardrobe/links", { item_ids: ["i1", "i2"], character_id: ARIA, on: false }]], [{ id: "i1", characters: [ARIA] }, { id: "i2", characters: [ARIA] }],
  ]);
  delete (globalThis as unknown as { window?: unknown }).window;
  globalThis.fetch = real;
}

// (w) LB4: deleting an EMPTY folder
{
  // the fixtures: LB3's + an empty nested folder made with New folder (outfits/trips/beach — its parent exists only as its path)
  const nested: WardrobeFolderRow = { path: "outfits/trips/beach", made_by: "user", created_at: "2026-11-05T12:00:00Z" };
  const lb4 = { ...lb3, folders: [...rows, nested] };
  const pg4 = (qs: string, props: Record<string, unknown> = {}) => page(qs, { preload: lb4, ...props });
  const clients = [...lb3Items, item("clients/anna", "anna-coat"), item(" clients/bob ", "bob-coat")];
  check("(w) isFixedFolder: Everything (null, \"\", only slashes), the kinds' tops, a character's folder, not a path → fixed; any other folder (a subfolder, a top folder of its own, the references, a top word in another case) → not", [
    [null, undefined, "", " / ", "outfits", "backgrounds", "props", " props/ ", characterFolderOf(ELENA), "character:x", "a/../b"].map(isFixedFolder),
    ["outfits/gym", "props/references", "backgrounds/rooms", "elena", "plan 3 picks", "Outfits", "isabelle"].map(isFixedFolder),
  ], [[true, true, true, true, true, true, true, true, true, true, true], [false, false, false, false, false, false, false]]);
  check("(w) canDeleteFolder: a kind's top / Everything / a character's folder → never (even empty); a picture in it or under it → no; an empty one → yes; the path alone (no items) judges only the path", [
    ["outfits", "backgrounds", "props", null, "", characterFolderOf(ISABELLE)].map((p) => canDeleteFolder(p, [])),
    ["outfits/street", "elena", "backgrounds/rooms", "clients", "clients/anna", "clients/bob"].map((p) => canDeleteFolder(p, clients)),
    ["isabelle", "outfits/trips", "outfits/trips/beach", "clients/carl", "outfits/gy", "outfits/street2", "cli"].map((p) => canDeleteFolder(p, clients)),
    [canDeleteFolder("outfits/street"), canDeleteFolder("outfits"), canDeleteFolder(" isabelle/ ", clients)],
  ], [[false, false, false, false, false, false], [false, false, false, false, false, false], [true, true, true, true, true, true, true], [true, false, true]]);
  check("(w) the words", [
    LIB_COPY.folderMenu, LIB_COPY.deleteFolder, LIB_COPY.deleteFolderTitle("gym"), LIB_COPY.deleteFolderBody, LIB_COPY.folderNotEmpty, LIB_COPY.folderDeleted1("gym"),
    LIB_COPY.folderFixed, LIB_COPY.folderFixed === FOLDER_FIXED, FOLDER_NOT_EMPTY, LIB_COPY.deleteFolderOk, LIB_COPY.removeKeep,
  ], [
    "Folder", "Delete folder", "Delete gym?", "The folder goes; it holds no pictures.", "Move or remove its pictures first.", "gym deleted",
    "That folder cannot be deleted.", true, "The folder is not empty — move or remove its pictures first.", "Delete", "Keep",
  ]);
  const all4 = pg4("");
  const nav4 = between(all4, '<nav class="lib-tree libp-tree" aria-label="Folders">', "</nav>");
  check("(w) the page's tree: a \"…\" on every deletable row in tree order — not Everything, Backgrounds, Misc or a character's; each row in a wrapper, the row itself as before (the count of rows, their data-folder)", [
    attrs(nav4, "data-folder-menu"), count(nav4, '<div class="lib-frw">'), count(nav4, 'class="lib-frow'), attrs(nav4, "data-folder").length,
  ], [
    ["outfits/dresses", "outfits/gym", "outfits/street", "outfits/trips", "outfits/trips/beach", "backgrounds/rooms", "aria", "elena", "isabelle", "plan 3 picks"], 10, 16, 16,
  ]);
  check("(w) the \"…\" control: after its row, quiet words for a screen reader (Folder isabelle), a menu, closed; no menu drawn yet", [
    count(nav4, '<div class="lib-frw"><button type="button" class="lib-frow" style="padding-left:26px" data-folder="isabelle">'),
    count(nav4, '<button type="button" class="lib-fmore" title="Folder" aria-label="Folder isabelle" aria-haspopup="menu" aria-expanded="false" data-folder-menu="isabelle"><svg'),
    count(all4, "lib-fmenu"), count(all4, "data-folder-delete"),
  ], [1, 1, 0, 0]);
  const menuOf = (x: string) => between(x, '<div class="lib-menu hl-pop lib-fmenu" role="menu" aria-label="Folder">', "</div>");
  const isa4 = pg4("", { start: { folderMenu: "isabelle" } });
  check("(w) the menu on an EMPTY folder: one item, Delete folder, live (no title); the row's wrapper open, its \"…\" expanded, the scrim", [
    menuOf(isa4), count(isa4, '<div class="lib-frw open">'), count(isa4, 'aria-expanded="true" data-folder-menu="isabelle"'), count(isa4, 'class="lib-menu-scrim"'),
  ], ['<div class="lib-menu hl-pop lib-fmenu" role="menu" aria-label="Folder"><button type="button" role="menuitem" class="row" data-folder-delete=""><span class="n">Delete folder</span></button></div>', 1, 1, 1]);
  check("(w) an empty nested folder and its parent (which exists only as that path) — both live", [
    menuOf(pg4("", { start: { folderMenu: "outfits/trips" } })).includes('class="row" data-folder-delete=""'), menuOf(pg4("", { start: { folderMenu: "outfits/trips/beach" } })).includes('class="row" data-folder-delete=""'),
  ], [true, true]);
  const st4 = pg4("", { start: { folderMenu: "outfits/street" } });
  check("(w) the menu on a folder holding pictures: Delete folder shown off, its title says why (Move or remove its pictures first.)", [
    count(menuOf(st4), '<button type="button" role="menuitem" class="row" disabled="" title="Move or remove its pictures first." data-folder-delete=""><span class="n">Delete folder</span></button>'),
    count(menuOf(pg4("", { start: { folderMenu: "elena" } })), 'disabled="" title="Move or remove its pictures first."'),
  ], [1, 1]);
  check("(w) the desktop page's sub-header keeps its count on an empty folder (the \"…\" is the desktop's way); the folder open lights its row", [
    count(pg4("folder=isabelle"), '<span class="h">isabelle</span><span class="c tnum">0 pictures</span>'), count(pg4("folder=isabelle"), "data-folder-delete"),
    count(pg4("folder=isabelle"), 'class="lib-frow on" style="padding-left:26px" aria-current="true" data-folder="isabelle"'),
  ], [1, 0, 1]);
  const subOf = (x: string) => between(x, '<div class="lib-sub libp-psubl">', "</div>");
  check("(w) the phone: an EMPTY folder open → \"Delete folder\" in the sub-header, in place of \"0 pictures\" (before Upload · Manage); no \"…\" on the phone", [
    /^<div class="lib-sub libp-psubl"><span class="h">isabelle<\/span><span class="sp"><\/span><button type="button" class="lib-btn" data-folder-delete="">Delete folder<\/button><button type="button" class="lib-btn">[\s\S]*?Upload<\/button><button type="button" class="lib-btn" aria-pressed="false">Manage<\/button><\/div>$/.test(subOf(pg4("folder=isabelle", { phone: true }))),
    count(pg4("folder=outfits%2Ftrips", { phone: true }), 'data-folder-delete=""'), count(pg4("", { phone: true }), "data-folder-menu"),
  ], [true, 1, 0]);
  check("(w) the phone: none on a folder with pictures, Everything, Backgrounds (a kind's top, even empty), Misc, a character's folder, a search", [
    ["folder=outfits%2Fstreet", "", "folder=backgrounds", "folder=props", folderQs(ISABELLE), "folder=isabelle&q=coat"].map((qs) => count(pg4(qs, { phone: true }), "data-folder-delete")),
    count(pg4("folder=outfits%2Fstreet", { phone: true }), '<span class="c tnum">3 pictures</span>'),
  ], [[0, 0, 0, 0, 0, 0], 1]);
  const win4 = renderToStaticMarkup(h(Library, { folder: "isabelle", current: null, onClose: () => {}, preload: { items: lb3Items, folders: [...rows, nested], characters: chars } }));
  const winPh4 = renderToStaticMarkup(h(Library, { folder: "isabelle", current: null, phone: true, onClose: () => {}, preload: { items: lb3Items, folders: [...rows, nested], characters: chars } }));
  check("(w) the pick window has none of it — no \"…\", no menu, no Delete folder (desktop and phone, an empty folder open)", [
    [win4, winPh4].map((x) => [count(x, "data-folder-menu"), count(x, "lib-frw"), count(x, "data-folder-delete"), count(x, "Delete folder")]),
  ], [[[0, 0, 0, 0], [0, 0, 0, 0]]]);

  // deleteLibraryFolder → DELETE /api/wardrobe { folder } (fetch stubbed; nothing leaves the machine)
  const sent: { url: string; method: string; body: unknown }[] = [];
  let answer: { status: number; body: unknown } = { status: 200, body: { ok: true, removed: 2 } };
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    sent.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const removed = await deleteLibraryFolder("outfits/trips");
  answer = { status: 409, body: { error: FOLDER_NOT_EMPTY } };
  const refused = await deleteLibraryFolder("outfits/street").then(() => "", (e: Error) => e.message);
  globalThis.fetch = real;
  const wardrobeSrc = readFileSync(new URL("../src/lib/wardrobe.ts", import.meta.url), "utf8");
  check("(w) deleteLibraryFolder: ONE DELETE /api/wardrobe { folder } each → the rows removed; a 409 → the route's words; through `write` (every \"wardrobe:\" list dropped — the Library's key among them, cache:golden (2) — the characters' kept: no picture changes)", [
    sent, removed, refused, /export async function deleteLibraryFolder\(path: string\): Promise<number> \{\n\s*return \(await write<\{ ok: true; removed: number \}>\("DELETE", "\/api\/wardrobe", \{ folder: path \}, false\)\)\.removed;/.test(wardrobeSrc), LIBRARY_KEY.startsWith("wardrobe:"),
  ], [
    [{ url: "/api/wardrobe", method: "DELETE", body: { folder: "outfits/trips" } }, { url: "/api/wardrobe", method: "DELETE", body: { folder: "outfits/street" } }], 2, FOLDER_NOT_EMPTY, true, true,
  ]);
  const bodySrc = readFileSync(new URL("../src/components/library/LibraryBody.tsx", import.meta.url), "utf8");
  check("(w) the wiring: the delete asks the shell's confirm first (its words), then the route, then the Library again; the deleted folder open → Everything", [
    /const ok = await confirm\(\{\s*title: LIB_COPY\.deleteFolderTitle\(f\.label\),\s*body: LIB_COPY\.deleteFolderBody,\s*confirmLabel: LIB_COPY\.deleteFolderOk,/.test(bodySrc),
    /await deleteLibraryFolder\(f\.path\);\s*await changed\(\);\s*if \(wasOpen\) openFolder\(null\);/.test(bodySrc),
    /isFixedFolder\(f\.path\) \?/.test(bodySrc),
  ], [true, true, true]);
}

// (v) the window — byte for byte as before LB3 (sha-256 of the three renders at 62f9cb7, the commit LB3 starts from), and the wiring
{
  const sha = (x: string) => createHash("sha256").update(x).digest("hex");
  check("(v) the window's renders unchanged by LB3 (the Studio's pickers open it): desktop, None + an empty folder, the phone sheet", [
    [html.length, sha(html)], [none.length, sha(none)], [winPhone.length, sha(winPhone)],
  ], [
    [8076, "f1474124b59655ab244753ce9a53ac2c7eb785dd956738a2f6543f5d6ba558ce"],
    [7146, "6bebca1496b761eb274f32a8f7b25806340e587649d6e5f56b2059235ebfbf15"],
    [8773, "44edd0f5480d05ea940cc047354526c1a83d50508ab91ed93b3acf882b644782"],
  ]);
  const winSrc = readFileSync(new URL("../src/components/library/Library.tsx", import.meta.url), "utf8");
  const pageSrc = readFileSync(new URL("../src/components/library/LibraryPage.tsx", import.meta.url), "utf8");
  check("(v) the page asks for the characters' folders, the window does not", [/characterFolders: true,/.test(pageSrc), /characterFolders/.test(winSrc)], [true, false]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
