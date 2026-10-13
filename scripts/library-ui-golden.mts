// The Library golden (Hairline U5, 2026-10-12 — round 7 CHANGES §7 "Library"; the phone package CHANGES §4). Pins:
//   (a) the tree from a known item set + agent / empty folders: Everything first, character folders first, then
//       outfits / backgrounds / props (always there), then the rest; the depth (18 px a level), the sparkle, the counts
//   (b) a folder's pictures (its own + its subfolders'), the search (name contains, the whole Library), the headings,
//       the upload folder + caption, the phone's folder label parts, openFolderOf, manageLive, newFolderPath
//   (c) the strings (None · keeps own clothes, the counts, the manage label, the empty lines)
//   (d) the kinds ↔ top folders (kindOfFolder / topKindOf, librarySlug)
//   (e) the window rendered (desktop): the header, the tree rows + indent, the sub-header, None first + ringed when
//       current is null, the tiles with the slug, the current pick ticked, the Upload tile last "to {folder}"
//        npm run library:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import LibraryMod from "@/components/library/Library";
import {
  LIB_COPY,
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
} from "@/components/library/libraryModel";
import { kindOfFolder, librarySlug, topKindOf, type WardrobeFolderRow, type WardrobeItem } from "@/lib/wardrobe";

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
check("(b) search: name contains, case aside, across the Library", (searchPictures(items, "  HOODIE ") ?? []).map(librarySlug), [
  "grey-cropped-hoodie-set",
  "white-hoodie-black-shorts",
  "red-cropped-zip-hoodie",
  "grey-oversized-hoodie",
]);
check("(b) search: the folder name alone does not match", (searchPictures(items, "street") ?? []).length, 0);
check("(b) search: empty → none", searchPictures(items, "  "), null);
check("(b) headings", [headingOf("elena", ""), headingOf("outfits/street", ""), headingOf(null, ""), headingOf("elena", " hoodie ")], [
  "elena",
  "street",
  "Everything",
  "Results for “hoodie”",
]);
check("(b) upload folder + caption", [uploadFolderOf("elena"), uploadCaptionOf("elena"), uploadFolderOf(null), uploadCaptionOf(null), uploadCaptionOf("outfits/gym")], [
  "elena",
  "to elena",
  "outfits",
  "to outfits",
  "to gym",
]);
check("(b) the phone's folder label", [phoneFolderParts("outfits/street"), phoneFolderParts("elena")], [
  { parent: "outfits/", leaf: "street" },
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

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
