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
import { kindOfFolder, librarySlug, topKindOf, type WardrobeFolderRow, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { readFileSync } from "node:fs";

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
check("(h) the page's tree: the window's rows in Saved's pane — Everything + 11 folders, Clothing · Backgrounds · Misc, New folder; Everything open (no ?folder)", [
  count(all, '<nav class="lib-tree libp-tree" aria-label="Folders">'), count(all, 'class="lib-frow'), count(all, 'class="lib-frow on" style="padding-left:8px" aria-current="true" data-folder=""'),
  ["Clothing", "Backgrounds", "Misc"].map((w) => count(all, `<span class="n">${w}</span>`)), count(all, ">New folder<"), count(all, '<span class="h">Everything</span>'), count(all, ">10 pictures<"),
], [1, 12, 1, [1, 1, 1], 1, 1, 1]);
check("(h) the page's grid: no None tile, no pick hint, the Upload tile (Everything → to Clothing)", [count(all, 'class="lib-tile none'), count(all, "Click to pick"), count(all, ">to Clothing<"), count(all, '<div class="tr-scroll libp-scroll"><div class="lib-gridwrap" data-testid="library-grid">')], [0, 0, 1, 1]);
check("(h) the ★ chip on a character's default (Elena wears the labelled outfit, Aria hers), none elsewhere", [
  count(all, 'class="star"'), all.includes('<span class="star">★ Elena/Valentine</span>'), all.includes('<span class="star">★ Aria</span>'),
], [2, true, true]);
const street = page("folder=outfits%2Fstreet");
check("(h) ?folder=outfits/street: the crumb Library / Clothing / street (Library goes up), the heading, the count, the row lit", [
  /<button type="button" class="t up">Library<\/button><span class="c"><span class="sl">\/<\/span><span class="p">Clothing<\/span><\/span><span class="c"><span class="sl">\/<\/span><span class="h">street<\/span><\/span>/.test(street),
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
  ["folder", "Folder", "Clothing / street"],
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
const ph = page("folder=outfits", { phone: true });
check("(i) the phone page: the second bar's folder buttons (Clothing lit), the search row, the sub-header with Upload + Manage, the 3-across grid's root, no tree, no header bands", [
  count(ph, 'class="libp-root phone" data-testid="library-page"'), count(ph, '<div class="tr-sub libp-psub"><nav class="lib-fbtns" aria-label="Folders">'),
  /<button type="button" class="lib-fbtn on" aria-pressed="true">[\s\S]*?<span class="n">Clothing<\/span><span class="k tnum">5<\/span><\/button>/.test(ph),
  count(ph, '<div class="lib-searchrow"><label class="lib-search">'), /<div class="lib-sub libp-psubl"><span class="h">Clothing<\/span><span class="c tnum">5 pictures<\/span><span class="sp"><\/span><button type="button" class="lib-btn">[\s\S]*?Upload<\/button><button type="button" class="lib-btn" aria-pressed="false">Manage<\/button><\/div>/.test(ph),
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

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
