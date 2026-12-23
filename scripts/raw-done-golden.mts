// RD1 — Raw › Done (2026-12-06, Adam; docs/changes/2026-12-06-rd1-raw-done.md): an outfit extracted in the Studio from a raw
// photo of hers and saved to her Clean (Save to Library) moves that raw photo to her Raw's Done folder; Raw shows only what is
// left to do; Done is its own folder; the toast's Undo puts it back; the detail's Mark as done / Move back to Raw.
// Offline, free, NO network (fetch is a fake; the filing core runs on memory deps).
//   A  the paths: RAW_DONE_PATH, isRawDonePath, isRawTodoPath, isInLinkView (Raw's view leaves Done out; Done shows its own)
//   B  the Library's model: her Raw (view, count) without Done; Done its own row "Done" under Raw (the page's tree, the Studio's
//      rail and its phone menu); the Studio source's folderPicks; the words; doneActionOf (Mark as done / Move back to Raw)
//   C  extractionRefsOf: only an outfit extraction's stamp gives its pictures (no video); any other try, a tool's, a carousel → none
//   D  rawDoneMovesOf: her links at Raw or under it (not Done) move, with the path they had; Clean, Done, another character's,
//      the pictures just filed → never
//   E  fileOutputsToLibrary end to end: one link write at raw/done, the answer's rawDone.moved; a plain try → nothing moved;
//      a failing read → the save still answers (nothing moved); the old deps (no RD1 reads) → nothing moved
//   F  Undo (wardrobe.ts restoreLinkPaths): each picture back at its own path, one write per path
//   G  the wiring: the route's reads scoped to the account, the Studio toast (Undo first), the detail's button and its hover tip,
//      the Library page mounts HoverTips, no native dialogs, the npm script
//   H  RD1b: Save to Library's picker — rawOwnerOf (whose Raw the try's reference pictures sit in: the most matches, a tie → the
//      first matched; Clean / unknown / another account's character → none), cleanRailFolders (the rail's tree cut to Clean,
//      her group first), stampRefsOf (a stamp's picture urls, no video), the popover's wiring (TreeRow, no Change link)
//   I  RD1d: "See extracted outfit" — extractionRunIdsOf (the run's stamp, else its parent's; an extraction that sent the
//      raw), outfitCopyUrlsOf (= Save to Library's copy url; another account's / a video → none), extractedOutfitsOf (her
//      Clean only, the raw's character only, newest first), findExtractedOutfits end to end (a batch's child runs, a save
//      found back, not the account's → null), the Lightbox's items, the Open in Library url, the wiring (reads only, scoped)
//   J  RD1j: Library → Studio — the reverse lookup (isOutfitCopyUrl, runsOfCopy, rawUrlsOfRuns, rawsOfOutfit, findRawOfOutfit
//      end to end incl. a Save to Library round trip), the hand-off (pickExtractionTemplate: extraction templates only, the
//      most recently used or updated, its last try's picture engine; libraryStudioHref ↔ readLibraryHandoff: the picture =
//      the Library url as a Library pick, her id; handedDraft), the wiring (StudioPlay reads it, the detail's buttons + tips)
//   K, L  RD1k / RD1l: All outfits (the status rule, the pairs, Assign, Undo, the index)
//   M  RD1o: Assign to several models at once (one plan, one Undo), a picture she already holds stays put (counted), the
//      follower still to Done, heldCountsOf, the toast's words, the wiring (the multi-pick menu, the drag-select)
//   N  RD1p: the audit — made_from stores every raw (stored = derived), Done = raw/done (an assign never redoes it), the
//      Assign planned on the server + its compare-and-set Undo, no Trash rows on Undo, a conflict-safe save, the cache
//      (pairs only, added by Save to Library, dropped by the Trash), the UI (filters drop hidden picks, the empty box)
//   O  RI1 (2026-12-07): the agency's intake raws (…/outfit/raw-<16 hex>.<ext>, POST /api/agency/raw-outfits) count in All
//      outfits unlinked, as Raw · Unassigned; linked they follow the links like any picture
//   P  RD2b: Clean outfits (the UI half) — which selected photos the button sends, its state (none · all cleaning · > 100),
//      the progress line, a retried photo's state, the newly done ones, the price words, the error words, the stale-answer
//      key, the wiring (both select bars, the badges, the detail, one shared poll, no native dialog / select, tips)
//   Q  RD5b (2026-12-07): an UNASSIGNED raw (no link, not a Studio copy) with an outfit extracted from it is Done (it left
//      Raw — never cleaned and paid for twice); without the pairs it stays Raw; every linked picture keeps RD1p's rule (its
//      links only); allOutfitsOf and the assign plan read the pairs; the skip words
//   R  AS2 (2026-12-13, Adam): a Done picture given to her (the Assign, or a link write to her Done) brings its clean
//      outfit(s) to her Clean folder — one she holds stays put, a pick's own path wins, Undo reverts them, the toast counts
//      them; a raw with no pair and a Clean pick are unchanged; the server reads the picks' clean outfits; the wiring
//                                                                     npm run raw-done:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}
const section = (s: string) => console.log(`· ${s}`);

const W = await import("@/lib/wardrobe");
const M = await import("@/components/library/libraryModel");
const FO = await import("@/lib/wardrobeFromOutputs");
const { OUTFIT_SAVE_WORDS } = await import("@/lib/studio/outfitExtraction");
const { storageBase } = await import("@/lib/brand");

const ME = "11111111-1111-4111-8111-111111111111";
const HER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const B = storageBase();
const id = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ── A ──
section("A the paths");
check("A RAW_DONE_PATH", W.RAW_DONE_PATH, "raw/done");
check("A isRawDonePath: raw/done and under it only", ["raw/done", "raw/done/x", "raw", "raw/doner", "clean/done", "raw/x/done"].map(W.isRawDonePath), [true, true, false, false, false, false]);
check("A isRawTodoPath: Raw and its folders, not Done, not Clean", ["raw", "raw/gym", "raw/done", "raw/done/x", "clean", "clean/gym", "bogus"].map(W.isRawTodoPath), [true, true, false, false, false, false, false]);
check(
  "A isInLinkView: Raw's view holds Raw and its folders but not Done; Done's view holds Done; Clean as before",
  [
    W.isInLinkView("raw", "raw"),
    W.isInLinkView("raw/gym", "raw"),
    W.isInLinkView("raw/done", "raw"),
    W.isInLinkView("raw/done/x", "raw"),
    W.isInLinkView("raw/done", "raw/done"),
    W.isInLinkView("raw/done/x", "raw/done"),
    W.isInLinkView("clean/gym", "clean"),
    W.isInLinkView("raw/gym", "raw/gym"),
  ],
  [true, true, false, false, true, true, true, true],
);

// ── B ──
section("B the Library's model");
type It = Parameters<typeof M.characterPictures>[0][number];
const pic = (n: number, paths: Record<string, string>): It =>
  ({ id: id(n), user_id: ME, kind: "outfit", folder: "outfits", url: `${B}/wardrobe/${ME}/outfit/p${n}.png`, name: `p${n}`, width: 1, height: 1, sort: n, created_at: "2026-12-06T00:00:00Z", characters: Object.keys(paths), paths }) as unknown as It;
const items: It[] = [
  pic(1, { [HER]: "raw" }),
  pic(2, { [HER]: "raw/gym" }),
  pic(3, { [HER]: "raw/done" }),
  pic(4, { [HER]: "clean" }),
  pic(5, { [OTHER]: "raw/done" }),
  pic(6, { [HER]: "raw/done" }),
];
const roster = [{ id: HER, name: "Anna" }];
const ids = (xs: readonly { id: string }[]) => xs.map((x) => x.id.slice(-2));
check("B her Raw (the plain view): Raw and her raw folders, never Done", ids(M.characterPictures(items, roster[0], "raw")), ["01", "02"]);
check("B her Raw › Done: the Done ones only", ids(M.characterPictures(items, roster[0], W.RAW_DONE_PATH)), ["03", "06"]);
check("B her Clean unchanged", ids(M.characterPictures(items, roster[0], "clean")), ["04"]);
const tree = M.libraryTree(items as never, [], roster);
const rows = tree.characters.map((f) => [f.label, f.link, f.depth, f.count, f.role]);
check("B the tree: her row · Raw (2, Done left out) · Done (2, under Raw) · gym · Clean", rows, [
  ["Anna", "clean", 0, 1, "her"],
  ["Raw", "raw", 1, 2, "raw"],
  ["Done", "raw/done", 2, 2, "sub"],
  ["gym", "raw/gym", 2, 1, "sub"],
  ["Clean", "clean", 1, 1, "clean"],
]);
check("B the Studio's rail and its phone menu (railFolders) carry the Done row", M.railFolders(tree).map((f) => f.label), ["Anna", "Raw", "Done", "gym", "Clean", "Pictures"]);
check(
  "B the Studio source (folderPicks): Raw without Done; Done reachable",
  [ids(M.folderPicks(items, M.characterFolderOf(HER, "raw"), "outfit", roster, "")), ids(M.folderPicks(items, M.characterFolderOf(HER, "raw/done"), "outfit", roster, ""))],
  [["01", "02"], ["03", "06"]],
);
check("B the Library page's view of her Raw (viewPictures) leaves Done out", ids(M.viewPictures(items, { folder: M.characterFolderOf(HER, "raw"), kind: null }, roster)), ["01", "02"]);
check(
  "B the words: the crumb, Move to's label, the phone's row",
  [M.pagePathLabels(M.characterFolderOf(HER, "raw/done"), roster), M.linkPathWords("raw/done"), M.linkPathWords("raw/done/x"), M.linkPathWords("clean/done"), M.phoneSubParts({ link: "raw/done" })],
  [["Anna", "Raw", "Done"], ["Raw", "Done"], ["Raw", "Done", "x"], ["Clean", "done"], { parent: "Raw/", leaf: "Done" }],
);
check("B Move to lists Done among her folders", M.folderChoices(items as never, [], roster).map((c) => c.label), ["Anna · Clean", "Anna · Raw", "Anna · Raw · Done", "Anna · Raw · gym"]);
check(
  "B doneActionOf: Raw / a raw folder → Mark as done (to raw/done); Done → back to raw; Clean / not hers → none",
  [items[0], items[1], items[2], items[3], items[4]].map((it) => M.doneActionOf(it, roster[0])),
  [{ to: "raw/done", done: true }, { to: "raw/done", done: true }, { to: "raw", done: false }, null, null],
);
check("B the detail's words", [M.LIB_COPY.markDone, M.LIB_COPY.backToRaw, M.LIB_COPY.doneFolder, M.LIB_COPY.markedDone, M.LIB_COPY.doneUndo], ["Mark as done", "Move back to Raw", "Done", "Marked as done", "Undo"]);
check("B the toast's words (Studio)", [OUTFIT_SAVE_WORDS.rawDone(1), OUTFIT_SAVE_WORDS.rawDone(3), OUTFIT_SAVE_WORDS.undo], ["Raw photo moved to Done", "3 raw photos moved to Done", "Undo"]);

// ── C ──
section("C extractionRefsOf");
const rawUrl = (n: number) => `${B}/wardrobe/${ME}/outfit/p${n}.png`;
const P = (url: string, kind: "image" | "video" = "image") => ({ url, kind, label: "", from: "Library" });
const stamp = (prompt: string, pictures: unknown[], extra: Record<string, unknown> = {}) => ({ v: 1, model: "google/nano-banana", prompt, pictures, settings: {}, characterId: HER, template: null, edited: false, ...extra });
const EXTRACT = "Extract this outfit as if worn by an invisible person. White background.";
check("C an extraction's pictures (no video), deduped", FO.extractionRefsOf([stamp(EXTRACT, [P(rawUrl(1)), P(`${B}/x/clip.mp4`, "video"), P(rawUrl(2))]), stamp(EXTRACT, [P(rawUrl(1))])]), [rawUrl(1), rawUrl(2)]);
check("C a plain try → none", FO.extractionRefsOf([stamp("Anna wearing a red dress at the beach", [P(rawUrl(1))])]), []);
check("C the template's name counts (an edited prompt based on it too)", FO.extractionRefsOf([stamp("Use picture 1.", [P(rawUrl(3))], { basedOn: { id: id(99), name: "Outfit extraction" } })]), [rawUrl(3)]);
check(
  "C a tool's / step's run, a carousel, Character swap video, junk → none",
  FO.extractionRefsOf([stamp(EXTRACT, [P(rawUrl(1))], { page: "helper" }), stamp(EXTRACT, [P(rawUrl(1))], { model: "custom:carousel" }), stamp(EXTRACT, [P(rawUrl(1))], { model: "custom:character-swap-video" }), null, "x", { v: 2 }]),
  [],
);

// ── D ──
section("D rawDoneMovesOf");
const linkMap = new Map<string, { character: string; path: string }[]>([
  [id(1), [{ character: HER, path: "raw" }]],
  [id(2), [{ character: OTHER, path: "clean" }, { character: HER, path: "raw/gym" }]],
  [id(3), [{ character: HER, path: "raw/done" }]],
  [id(4), [{ character: HER, path: "clean" }]],
  [id(5), [{ character: OTHER, path: "raw" }]],
  [id(7), [{ character: HER, path: "raw" }]],
]);
check(
  "D her Raw and raw folders move with the path they had; Done, Clean, another's, unlinked, the just-filed → not",
  FO.rawDoneMovesOf([1, 2, 3, 4, 5, 6, 7, 1].map((n) => ({ id: id(n) })), linkMap, HER, new Set([id(7)])),
  [{ id: id(1), from: "raw" }, { id: id(2), from: "raw/gym" }],
);
check("D another character's save moves only hers", FO.rawDoneMovesOf([1, 5].map((n) => ({ id: id(n) })), linkMap, OTHER), [{ id: id(5), from: "raw" }]);

// ── E ──
section("E fileOutputsToLibrary");
const out1 = `${B}/generations/${ME}/run-a/output_0.png`;
function memory(stamps: unknown[] | (() => Promise<unknown[]>), lib: { id: string; url: string; paths: Record<string, string> }[]) {
  const writes: { ids: string[]; character: string; path: string }[] = [];
  const reads: string[] = [];
  const deps = {
    character: async (c: string) => (c === HER ? { id: HER, name: "Anna" } : null),
    ownOutputs: async (urls: readonly string[]) => new Set(urls),
    head: async () => ({ etag: "e", contentType: "image/png" }),
    copy: async (_s: string, d: string) => ({ url: `${B}/${d}` }),
    findByUrl: async () => null,
    size: async () => ({ width: 1, height: 1 }),
    insert: async (r: { url: string }) => ({ id: id(50), url: r.url, kind: "outfit", folder: "outfits" }) as never,
    link: async (xs: readonly string[], character: string, path: string) => {
      writes.push({ ids: [...xs], character, path });
      for (const x of xs) {
        const l = lib.find((i) => i.id === x);
        if (l) l.paths[character] = path;
      }
      return { items: xs.map((x) => ({ id: x, characters: [character], paths: { ...(lib.find((i) => i.id === x)?.paths ?? {}), [character]: path } })) };
    },
    stampsOf: async (urls: readonly string[]) => {
      reads.push(`stamps ${urls.length}`);
      return typeof stamps === "function" ? stamps() : stamps;
    },
    itemsOfUrls: async (urls: readonly string[]) => lib.filter((i) => urls.includes(i.url)).map((i) => ({ id: i.id, url: i.url })),
    linksOf: async (xs: readonly string[]) => new Map(xs.map((x) => [x, Object.entries(lib.find((i) => i.id === x)?.paths ?? {}).map(([character, path]) => ({ character, path }))])),
  };
  return { deps, writes, reads, lib };
}
{
  const m = memory([stamp(EXTRACT, [P(rawUrl(1)), P(rawUrl(4))])], [
    { id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } },
    { id: id(4), url: rawUrl(4), paths: { [HER]: "clean" } },
  ]);
  const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  const ok = "error" in r ? null : r;
  check("E saved to her Clean, then ONE write at raw/done for her raw photo (the Clean one stays)", [ok?.path, m.writes], ["clean", [{ ids: [id(50)], character: HER, path: "clean" }, { ids: [id(1)], character: HER, path: "raw/done" }]]);
  // RD1k repin: each move names its model (the global rule moves a raw for every model holding it in Raw)
  check("E the answer: rawDone.moved with the path it had", ok?.rawDone, { moved: [{ id: id(1), from: "raw", character: HER }] });
}
{
  const m = memory([stamp("Anna at the beach", [P(rawUrl(1))])], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
  const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  check("E a plain try's save → nothing moved (one write: the save)", ["error" in r ? null : r.rawDone, m.writes.length], [{ moved: [] }, 1]);
}
{
  const m = memory(async () => {
    throw new Error("db down");
  }, []);
  const warn = console.warn;
  console.warn = () => {};
  const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  console.warn = warn;
  check("E a failing read in the Done step → the save still answers, nothing moved", ["error" in r ? r : r.rawDone], [{ moved: [] }]);
}
{
  const m = memory([stamp(EXTRACT, [P(rawUrl(1))])], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
  const { stampsOf, itemsOfUrls, linksOf, ...old } = m.deps;
  void stampsOf;
  void itemsOfUrls;
  void linksOf;
  const r = await FO.fileOutputsToLibrary(old as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  check("E the deps without RD1's reads (the SV5 golden's) → nothing moved", ["error" in r ? r : r.rawDone, m.writes.length], [{ moved: [] }, 1]);
}

// ── F ──
section("F Undo — restoreLinkPaths");
{
  const posts: unknown[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => {
    const b = JSON.parse(String(init?.body ?? "{}"));
    posts.push(b);
    return new Response(JSON.stringify({ items: b.item_ids.map((x: string) => ({ id: x, characters: [b.character_id], paths: { [b.character_id]: b.path } })) }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const got = await W.restoreLinkPaths(HER, [
      { id: id(1), from: "raw" },
      { id: id(2), from: "raw/gym" },
      { id: id(6), from: "raw" },
    ]);
    check("F one link write per path, each picture back at its own", posts, [
      { item_ids: [id(1), id(6)], character_id: HER, on: true, path: "raw" },
      { item_ids: [id(2)], character_id: HER, on: true, path: "raw/gym" },
    ]);
    check("F the answer: every picture's links", got.map((l) => [l.id.slice(-2), l.paths?.[HER]]), [["01", "raw"], ["06", "raw"], ["02", "raw/gym"]]);
  } catch (e) {
    check("F restoreLinkPaths ran", String(e), "ok");
  } finally {
    globalThis.fetch = realFetch;
  }
}

// ── G ──
section("G the wiring");
const strip = (s: string) => s.replace(/\/\/.*$/gm, "");
const route = (src("src/app/api/wardrobe/from-outputs/route.ts") + src("src/lib/wardrobeFromOutputsServer.ts")) /* RD2a repin: the deps moved to the server module */;
check("G the route: the runs, the pictures and the links read for the account only", [
  // RD1l repin: the generations read also gives image_urls (each output's own stamp — made_from)
  /from\("generations"\)\.select\("id, params, image_urls"\)\.eq\("user_id", user\.id\)/.test(route),
  /from\("workflow_runs"\)\.select\("id, params, parent_run_id"\)\.eq\("user_id", user\.id\)/.test(route),
  /from\("wardrobe_items"\)\.select\("id, url"\)\.eq\("user_id", user\.id\)\.in\("url", part\)/.test(route),
  /linksOf: \(itemIds\) => linksOf\(admin, user\.id, itemIds\)/.test(route),
  /\.delete\(|deleteKeys|DeleteObject/.test(strip(route)),
], [true, true, true, true, false]);
const core = src("src/lib/wardrobeFromOutputs.ts");
check("G the core moves through the one link write (deps.link at RAW_DONE_PATH), no client of its own", [/deps\.link\(hers\.map\(\(m\) => m\.id\), c, RAW_DONE_PATH\)/.test(core), /@\/lib\/r2"|supabase/.test(strip(core))], [true, false]);
const save = src("src/components/studio/play/session/SaveToLibrary.tsx");
check("G the Studio toast: rawDone → Undo (restoreLinkPaths), else Open as before", [
  /if \(moved\.length\) toast\(\{ kind: "ok", title: W\.done, detail: `\$\{where\} · \$\{W\.rawDone\(moved\.length\)\}`, action: \{ label: W\.undo, run: \(\) => void undo\(\) \} \}\)/.test(save),
  /else toast\(\{ kind: "ok", title: W\.done, detail: where, action: \{ label: W\.open, run: \(\) => router\.push\(href\) \} \}\)/.test(save),
  /await restoreLinkPaths\(herId, moved\)/.test(save),
], [true, true, true]);
const detail = src("src/components/library/LibraryDetail.tsx");
const at = detail.indexOf("data-raw-done");
const doneBtn = at < 0 ? "" : detail.slice(at, detail.indexOf(">", detail.indexOf("tipAttrs", at)) + 1);
check("G the detail's Done button: shown in her folder for a raw / done picture, titled, with its hover tip, moveDone", [
  /\{charFolder && done && \(/.test(detail),
  /title=\{doneTip\}/.test(doneBtn),
  /\{\.\.\.tipAttrs\(\{ name: doneName, say: doneTip \}\)\}/.test(doneBtn),
  /onClick=\{\(\) => void body\.moveDone\(\[it\.id\], charFolder, done\.to\)\}/.test(detail),
], [true, true, true, true]);
const body = src("src/components/library/LibraryBody.tsx");
check("G moveDone: one link write, the toast's Undo → restoreLinkPaths", [/async function moveDone\(/.test(body), /lib\.patchLinks\(await restoreLinkPaths\(c\.id, moves\)\)/.test(body), /action: \{ label: LIB_COPY\.doneUndo/.test(body)], [true, true, true]);
const page = src("src/components/library/LibraryPage.tsx");
check("G the Library page mounts HoverTips and loads its css", [/<HoverTips \/>/.test(page), /import "@\/components\/ui\/hoverTip\.css"/.test(src("src/app/(app)/library/page.tsx"))], [true, true]);
check(
  "G no native dialogs in what RD1 touched",
  [save, detail, strip(body)].map((s) => /\b(?:window\.)?(?:alert|prompt)\(/.test(s)),
  [false, false, false],
);
check("G package.json: npm run raw-done:golden", JSON.parse(src("package.json")).scripts["raw-done:golden"], "tsx scripts/raw-done-golden.mts");

// ── H ──
section("H RD1b the Save to Library picker");
const VAL = "44444444-4444-4444-8444-444444444444";
const url = (n: number) => `${B}/wardrobe/${ME}/outfit/p${n}.png`;
const own: It[] = [
  pic(11, { [HER]: "raw" }),
  pic(12, { [VAL]: "raw/gym" }),
  pic(13, { [VAL]: "raw/done" }),
  pic(14, { [HER]: "clean" }),
  pic(15, { [VAL]: "clean/gym girl", [HER]: "raw" }),
  pic(16, { [OTHER]: "raw" }),
];
const both = [{ id: HER, name: "Anna" }, { id: VAL, name: "Valentine" }];
check(
  "H rawOwnerOf: whose Raw (raw, raw/<sub>, raw/done) the refs sit in — the most matches; a tie → the first matched",
  [
    M.rawOwnerOf([url(12), url(13), url(11)], own, both),
    M.rawOwnerOf([url(11), url(12)], own, both),
    M.rawOwnerOf([url(12), url(11)], own, both),
    M.rawOwnerOf([url(15)], own, both),
    M.rawOwnerOf([url(15), url(12), url(13)], own, both),
  ],
  [VAL, HER, VAL, HER, VAL],
);
check(
  "H rawOwnerOf: Clean only, no match, no refs, a character not in the roster → null; no roster → any",
  [M.rawOwnerOf([url(14)], own, both), M.rawOwnerOf(["https://elsewhere/x.png"], own, both), M.rawOwnerOf([], own, both), M.rawOwnerOf([url(16)], own, both), M.rawOwnerOf([url(16)], own)],
  [null, null, null, null, OTHER],
);
const ctree = M.libraryTree(own as never, [{ path: M.characterFolderOf(VAL, "clean/beach"), made_by: "user", created_at: "" }] as never, both);
const crow = (fs: readonly { label: string; link?: string; depth: number; role: string }[]) => fs.map((f) => [f.label, f.link, f.depth, f.role]);
check("H cleanRailFolders: each character's row, her Clean and its folders — no Raw, no Done, no Pictures", crow(M.cleanRailFolders(ctree)), [
  ["Anna", "clean", 0, "her"],
  ["Clean", "clean", 1, "clean"],
  ["Valentine", "clean", 0, "her"],
  ["Clean", "clean", 1, "clean"],
  ["beach", "clean/beach", 2, "sub"],
  ["gym girl", "clean/gym girl", 2, "sub"],
]);
check("H cleanRailFolders(first): her group on top, the rest in their order", crow(M.cleanRailFolders(ctree, VAL)).map((r) => r[0]), ["Valentine", "Clean", "beach", "gym girl", "Anna", "Clean"]);
const SR = await import("@/components/studio/play/useStudioRuns");
check(
  "H stampRefsOf: the stamp's picture urls, no video, deduped; a try carries them (tryOfRun refs)",
  [
    SR.stampRefsOf([{ url: "a", kind: "image" }, { url: "v", kind: "video" }, { url: "a", kind: "image" }, { url: "b", kind: "image" }]),
    SR.stampRefsOf(null),
    SR.tryOfRun(id(70), "2026-12-06T00:00:00Z", { studio: { v: 1, model: "m", prompt: EXTRACT, pictures: [P(url(12)), P(`${B}/x/clip.mp4`, "video")] } } as never).refs,
    "refs" in SR.tryOfRun(id(71), "2026-12-06T00:00:00Z", { studio: { v: 1, model: "m", prompt: EXTRACT, pictures: [] } } as never),
  ],
  [["a", "b"], [], [url(12)], false],
);
const pop = src("src/components/studio/play/session/SaveToLibrary.tsx");
const playSrc = src("src/components/studio/play/StudioPlay.tsx");
check("H the popover: the rail's rows (TreeRow) on cleanRailFolders(libraryTree), guessed by rawOwnerOf, no Change link; StudioPlay hands the refs", [
  /<TreeRow\b/.test(pop),
  /cleanRailFolders\(libraryTree\(lib\.items, lib\.folders, roster\), first\)/.test(pop),
  /rawOwnerOf\(/.test(pop),
  /W\.change|W\.whose/.test(pop),
  /refs=\{shown\.refs \?\? stampRefsOf\(shownUsed\?\.pictures\)\}/.test(playSrc),
  /refs=\{pickedTiles\.flatMap\(\(t\) => t\.refs \?\? \[\]\)\}/.test(playSrc),
], [true, true, true, false, true, true]);

// ── I ──
section("I RD1d See extracted outfit");
const XF = await import("@/lib/wardrobeExtractedFrom");
const RAW = rawUrl(40);
{
  const runs = [
    { id: id(81), parent_run_id: null, stamp: stamp(EXTRACT, [P(RAW)]) },
    { id: id(82), parent_run_id: id(81), stamp: null },
    { id: id(83), parent_run_id: null, stamp: stamp("Anna at the beach", [P(RAW)]) },
    { id: id(84), parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(41))]) },
    { id: id(85), parent_run_id: id(83), stamp: null },
    { id: id(86), parent_run_id: null, stamp: stamp(EXTRACT, [P(RAW)], { page: "helper" }) },
  ];
  check("I extractionRunIdsOf: its own extraction stamp, a child through its parent's; a plain try, another raw, a tool's → not", XF.extractionRunIdsOf(runs, RAW), [id(81), id(82)]);
}
const outA = `${B}/generations/${ME}/run-x/output_0.png`;
const outV = `${B}/generations/${ME}/run-x/output_1.mp4`;
const outOther = `${B}/generations/${OTHER}/run-y/output_0.png`;
const copies = XF.outfitCopyUrlsOf([outA, outA, outV, outOther, "https://elsewhere.example/a.png"], ME, [ME]);
check("I outfitCopyUrlsOf: the account's picture → Save to Library's copy url (outfitCopyKey); dup, video, another account's, foreign → none", [...copies.entries()], [[`${B}/${FO.outfitCopyKey(ME, `generations/${ME}/run-x/output_0.png`, "png")}`, outA]]);
{
  const links = new Map<string, { character: string; path: string }[]>([
    [id(91), [{ character: HER, path: "clean" }]],
    [id(92), [{ character: OTHER, path: "clean" }]],
    [id(93), [{ character: HER, path: "raw" }]],
    [id(94), [{ character: HER, path: "clean/gym girl" }]],
  ]);
  const cs = [
    { id: id(91), url: "u91", created_at: "2026-12-06T10:00:00Z" },
    { id: id(92), url: "u92", created_at: "2026-12-06T12:00:00Z" },
    { id: id(93), url: "u93", created_at: "2026-12-06T13:00:00Z" },
    { id: id(94), url: "u94", created_at: "2026-12-06T11:00:00Z" },
    { id: id(95), url: "u95", created_at: "2026-12-06T14:00:00Z" },
  ];
  check(
    "I extractedOutfitsOf: her Clean (and folders under it) only, newest first; another character's Clean, her Raw, unlinked → not",
    XF.extractedOutfitsOf([{ character: HER, path: "raw/done" }], cs, links),
    [
      { id: id(94), url: "u94", character: HER, path: "clean/gym girl" },
      { id: id(91), url: "u91", character: HER, path: "clean" },
    ],
  );
  check("I extractedOutfitsOf: a raw not in anyone's Raw → none", XF.extractedOutfitsOf([{ character: HER, path: "clean" }], cs, links), []);
}
/** RD1l: a fixture as the outfit index reads it (every copy in `lib`, every output in `gens`: run id → its pictures), and the
 *  single-picture lookups' deps over it (the index built under `acc`; `reads` counts the index reads) */
function indexDepsOf(o: { runs: { id: string; parent_run_id: string | null; stamp: unknown }[]; gens: Record<string, string[]>; lib: { id: string; url: string; created_at?: string; made_from?: string[] | null; checked?: boolean; paths: Record<string, string> }[]; unlinked?: string[] }, log: string[] = []) {
  return {
    copies: async () => (log.push("copies"), o.lib.map(({ id, url, created_at, made_from, checked }) => ({ id, url, created_at: created_at ?? null, ...(made_from !== undefined ? { made_from, checked: checked ?? false } : {}) }))),
    eachOutput: async (visit: (x: { url: string; runId: string | null }) => void) => {
      log.push("outputs");
      for (const [runId, urls] of Object.entries(o.gens)) for (const url of urls) visit({ url, runId });
    },
    runs: async (xs: readonly string[]) => (log.push(`runs ${xs.length}`), o.runs.filter((r) => xs.includes(r.id))),
    itemsOfUrls: async (us: readonly string[]) => (log.push(`items ${us.length}`), o.lib.filter((i) => us.includes(i.url)).map(({ id, url }) => ({ id, url }))),
    itemsOfIds: async (xs: readonly string[]) => (log.push(`ids ${xs.length}`), o.lib.filter((i) => xs.includes(i.id)).map(({ id, url }) => ({ id, url }))),
    unlinked: async () => o.unlinked ?? [],
  };
}
function xdeps(o: { raw?: { id: string; url: string } | null; runs: { id: string; parent_run_id: string | null; stamp: unknown }[]; gens: Record<string, string[]>; lib: { id: string; url: string; created_at?: string; made_from?: string[] | null; checked?: boolean; paths: Record<string, string> }[] }, acc = ME) {
  const calls: string[] = [];
  const deps = {
    item: async (x: string) => (o.raw && o.raw.id === x ? o.raw : (o.lib.find((i) => i.id === x) ?? null)),
    linksOf: async (xs: readonly string[]) => new Map(xs.map((x) => [x, Object.entries(o.lib.find((i) => i.id === x)?.paths ?? {}).map(([character, path]) => ({ character, path }))])),
    index: () => (calls.push("index"), XF.buildOutfitIndex(indexDepsOf(o), acc, [acc])),
  };
  return { deps, calls };
}
{
  const copyOf = (u: string) => [...XF.outfitCopyUrlsOf([u], ME, [ME]).keys()][0];
  const o1 = `${B}/generations/${ME}/r1/output_0.png`;
  const o2 = `${B}/generations/${ME}/r2/output_0.png`;
  const oPlain = `${B}/generations/${ME}/r3/output_0.png`;
  const fx = {
    raw: { id: id(40), url: RAW },
    // RD1l: the batch's tries (children) found through the index — each output's run, its parent's stamp
    runs: [
      { id: id(81), parent_run_id: null, stamp: stamp(EXTRACT, [P(RAW)]) },
      { id: id(82), parent_run_id: id(81), stamp: null },
      { id: id(87), parent_run_id: id(81), stamp: null },
      { id: id(83), parent_run_id: null, stamp: stamp("Anna at the beach", [P(RAW)]) },
    ],
    gens: { [id(82)]: [o1], [id(87)]: [o2], [id(83)]: [oPlain] },
    lib: [
      { id: id(40), url: RAW, paths: { [HER]: "raw/done" } },
      { id: id(96), url: copyOf(o1), created_at: "2026-12-06T10:00:00Z", paths: { [HER]: "clean" } },
      { id: id(97), url: copyOf(o2), created_at: "2026-12-06T11:00:00Z", paths: { [HER]: "clean/beach" } },
      { id: id(98), url: copyOf(oPlain), created_at: "2026-12-06T12:00:00Z", paths: { [HER]: "clean" } },
    ],
  };
  const x = xdeps(fx);
  check(
    "I findExtractedOutfits: the batch's tries' outputs → their copies in her Clean, newest first; the plain try's → not",
    await XF.findExtractedOutfits(x.deps, id(40)),
    [
      { id: id(97), url: copyOf(o2), character: HER, path: "clean/beach" },
      { id: id(96), url: copyOf(o1), character: HER, path: "clean" },
    ],
  );
  check("I findExtractedOutfits: not the account's picture → null; no run → []", [await XF.findExtractedOutfits(x.deps, id(39)), await XF.findExtractedOutfits(xdeps({ raw: { id: id(40), url: RAW }, runs: [], gens: {}, lib: [{ id: id(40), url: RAW, paths: { [HER]: "raw/done" } }] }).deps, id(40))], [null, []]);
  // another account's ids: the same outputs read under OTHER name other copies (wardrobe/OTHER/…) — never ME's pictures
  check("I scoped: under another account the copies are that account's urls (none of ME's found)", await XF.findExtractedOutfits(xdeps(fx, OTHER).deps, id(40)), []);
}
{
  // round trip: Save to Library (E's memory) files an output → findExtractedOutfits finds that very row back
  const m = memory([stamp(EXTRACT, [P(rawUrl(1))])], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
  const filed = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  const row = "error" in filed ? null : filed.items[0];
  const x = xdeps({
    raw: { id: id(1), url: rawUrl(1) },
    runs: [{ id: id(88), parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(1))]) }],
    gens: { [id(88)]: [out1] },
    lib: [
      { id: id(1), url: rawUrl(1), paths: { ...m.lib[0].paths } },
      { id: row?.id ?? "", url: row?.url ?? "", created_at: "2026-12-06T10:00:00Z", paths: { [HER]: "clean" } },
    ],
  });
  check("I round trip: what Save to Library filed (raw moved to Done) is found back from the raw", [m.lib[0].paths[HER], await XF.findExtractedOutfits(x.deps, id(1))], ["raw/done", [{ id: row?.id, url: row?.url, character: HER, path: "clean" }]]);
}
{
  const roster = [{ id: HER, name: "Valentine" }];
  const raw = { id: id(40), url: RAW, name: "red set", kind: "outfit", folder: "outfits" } as never;
  const lb = M.extractedLbItems(raw, [{ id: id(97), url: "https://s/o2.png", character: HER, path: "clean/beach" }, { id: id(96), url: "https://s/o1.png", character: HER, path: "clean" }], roster);
  check(
    "I the Lightbox's items: one per outfit, Side by side on its raw (pair, original), its folder, Open in Library → her folder with &open=",
    lb.map((x) => [x.key, x.url, x.name, x.sub, x.pair, x.sources[0]?.url, x.sources[0]?.original, x.studio?.label, x.studio?.href]),
    [
      [id(97), "https://s/o2.png", "Extracted outfit 1 of 2", "Valentine / Clean / beach", true, RAW, true, "Open in Library", `/library?folder=${encodeURIComponent(`character:${HER}/clean/beach`)}&open=${id(97)}`],
      [id(96), "https://s/o1.png", "Extracted outfit 2 of 2", "Valentine / Clean", true, RAW, true, "Open in Library", `/library?folder=${encodeURIComponent(`character:${HER}/clean`)}&open=${id(96)}`],
    ],
  );
  {
    // RD1f: the stage SHOWS a screen-sized Cloudflare variant of both sides; url (Download, Open original) stays the file
    const { BRAND } = await import("@/lib/brand");
    const S = BRAND.storageUrl;
    const [x] = M.extractedLbItems({ ...(raw as object), url: `${S}/wardrobe/u/outfit/r.jpg` } as never, [{ id: id(95), url: `${S}/wardrobe/u/outfit/studio-h.png`, character: HER, path: "clean" }], roster);
    check(
      "I RD1f/RD1h the Lightbox shows display variants (width 1200, format=webp) of the outfit and its raw; url stays the original",
      [x.url, x.display, x.sources[0]?.url, x.sources[0]?.display, lb[0].display],
      [
        `${S}/wardrobe/u/outfit/studio-h.png`,
        `${S}/cdn-cgi/image/width=1200,quality=85,format=webp/wardrobe/u/outfit/studio-h.png`,
        `${S}/wardrobe/u/outfit/r.jpg`,
        `${S}/cdn-cgi/image/width=1200,quality=85,format=webp/wardrobe/u/outfit/r.jpg`,
        "https://s/o2.png",
      ],
    );
  }
  {
    // OP1 (2026-12-07): the stage and the neighbours loaded ahead ask for the SAME file (stagePictureOf / stageRequestOf) —
    // the display variant when an item carries one, never its original as well
    const { BRAND } = await import("@/lib/brand");
    const L = await import("@/components/lightbox/lightboxModel");
    const S = BRAND.storageUrl;
    const [x] = M.extractedLbItems({ ...(raw as object), url: `${S}/wardrobe/u/outfit/r.jpg` } as never, [{ id: id(95), url: `${S}/wardrobe/u/outfit/studio-h.png`, character: HER, path: "clean" }], roster);
    const off = { feed: false, raw: false, original: false };
    const plain = { ...x, display: null, url: `${S}/generations/u/a.png` };
    const graded = { ...plain, raw: `${S}/generations/u/a-raw.png` };
    const ref = { ...plain, reference: { cut: `${S}/characters/u/c/cut.png` } } as never;
    const lbSrc = src("src/components/lightbox/Lightbox.tsx");
    check("I OP1 the stage's file = what is loaded ahead: a display variant (not the original), a plain picture, the raw while Raw is on (the Feed only), a reference's copy until Original, a video → nothing", [
      L.stageRequestOf(x, off) === x.display && x.display !== x.url, L.stagePictureOf(x, off),
      L.stageRequestOf(plain, off), L.stageRequestOf(graded, { ...off, feed: true, raw: true }), L.stageRequestOf(graded, { ...off, feed: true }), L.stageRequestOf(graded, { ...off, raw: true }),
      L.stageRequestOf(ref, off), L.stageRequestOf(ref, { ...off, original: true }), L.stageRequestOf({ ...plain, video: true }, off),
    ], [
      // OP12 repin: stagePictureOf now names `light` too (null here: the item carries a display); LS1 REPIN (2026-12-14): and `tile`
      true, { url: `${S}/wardrobe/u/outfit/studio-h.png`, display: `${S}/cdn-cgi/image/width=1200,quality=85,format=webp/wardrobe/u/outfit/studio-h.png`, light: null, tile: null },
      // LS1 REPIN: the same files, each asked as its screen-sized picture (displayUrl) — never the original (feed-light-golden D)
      ...[plain.url, graded.raw, plain.url, plain.url, `${S}/characters/u/c/cut.png`, plain.url].map((u) => `${S}/cdn-cgi/image/width=1200,quality=85,format=webp${u.slice(S.length)}`), null,
    ]);
    check("I OP1 the Lightbox: the stage and the preload read the one rule; the preload never names a neighbour's original, is keyed by its URLs and stands down when the browser saves data", [
      /const pic = stagePictureOf\(item, \{ feed: feedLb, raw: rawWanted, original: origWanted \}\);/.test(lbSrc), /preloadRequestOf\(stagePictureOf\(adj, \{ feed: feedLb, raw: rawWanted, original: origWanted \}\), isOriginalLoaded\)/.test(lbSrc), // OP12 REPIN: the preload's rule is stagePictureOf + preloadRequestOf (a neighbour's original only when this page already loaded it)
      // OP12 REPIN: a video neighbour's still is derived from its url (displayStillOf: the store's still or ours), never the file; PZ3 REPIN: + noteShape (a stable callback: the neighbour's shape, read as it loads)
      /(?<!displayStillOf\()adj\.url|adj\.reference/.test(lbSrc), /\}, \[ahead, noteShape\]\);/.test(lbSrc), /connection\?\.saveData\) return;/.test(lbSrc),
    ], [true, true, false, true, true]);
  }
  {
    // RD1h: one display URL, the same bytes for the browser and the server's warm-up; warming bounded, quiet, never awaited
    const { BRAND } = await import("@/lib/brand");
    const T = await import("@/lib/thumb");
    const S = BRAND.storageUrl;
    const u = `${S}/wardrobe/u/outfit/studio-h.png`;
    const th = src("src/lib/thumb.ts");
    const lbm = M.extractedLbItems({ ...(raw as object), url: `${S}/wardrobe/u/outfit/r.jpg` } as never, [{ id: id(95), url: u, character: HER, path: "clean" }], roster)[0];
    check("I RD1h displayUrl: one fixed URL (no Accept-dependent format=auto), the Lightbox's = the server warm-up's; thumb.ts reads BRAND.storageUrl only", [
      T.displayUrl(u) === lbm.display,
      T.displayUrl(u).includes("format=auto"),
      /process\.env|CLOUDFLARE_R2_PUBLIC_URL|typeof window[^\n]*displayUrl/.test(strip(th)),
      T.displayUrl("https://elsewhere.example/a.png"),
      T.displayUrl(`${S}/wardrobe/u/outfit/v.mp4`),
    ], [true, false, false, "https://elsewhere.example/a.png", `${S}/wardrobe/u/outfit/v.mp4`]);
    const asked: string[] = [];
    const fake = (async (url: string) => {
      asked.push(url);
      if (url.includes("bad")) throw new Error("network down");
      return new Response("x", { status: url.includes("miss") ? 404 : 200 });
    }) as unknown as typeof fetch;
    const many = Array.from({ length: 20 }, (_, i) => `${S}/wardrobe/u/outfit/n${i}.png`);
    const ok1 = await T.warmDisplayVariants([u, u, `${S}/wardrobe/u/outfit/bad.png`, `${S}/wardrobe/u/outfit/miss.png`, "https://elsewhere.example/a.png"], fake);
    const first = [...asked];
    asked.length = 0;
    await T.warmDisplayVariants(many, fake);
    check("I RD1h warmDisplayVariants: GETs exactly displayUrl() of each storage picture once (no retry), a failure swallowed, bounded", [
      first,
      ok1,
      asked.length === T.DISPLAY_WARM_MAX,
      asked.every((a, i) => a === T.displayUrl(many[i])),
    ], [[T.displayUrl(u), T.displayUrl(`${S}/wardrobe/u/outfit/bad.png`), T.displayUrl(`${S}/wardrobe/u/outfit/miss.png`)], 1, true, true]);
    const rt = strip((src("src/app/api/wardrobe/from-outputs/route.ts") + src("src/lib/wardrobeFromOutputsServer.ts")) /* RD2a repin: the deps moved to the server module */);
    check("I RD1h the route warms after the answer (next/server after), never awaited in the response path, with thumb.ts's helper", [
      /import \{ warmDisplayVariants \} from "@\/lib\/thumb";/.test(rt),
      /after\(\(\) => warmDisplayVariants\(/.test(rt),
      /await\s+warmDisplayVariants/.test(rt),
      rt.indexOf("after(() => warmDisplayVariants(") < rt.indexOf("return NextResponse.json(out);"),
    ], [true, true, false, true]);
    const cp = src("src/components/lightbox/ComparePair.tsx");
    const css = src("src/components/lightbox/lightbox.css");
    // REPIN (12-12, CH1): the open picture's reads moved unchanged into useDetailExtras.tsx (both pages call it): read with the page
    const lp = strip(src("src/components/library/LibraryPage.tsx") + src("src/components/library/useDetailExtras.tsx"));
    check("I RD1h no partial paint: the variant hidden until loaded + decoded, then faded in; the page preloads the raw's and outfits' variants", [
      /onLoad=\{[\s\S]*?im\.decode\(\)[\s\S]*?setDrawn\(shown\)/.test(cp),
      /lb-disp\$\{on \? " on" : ""\}/.test(cp),
      /img\.lb-disp\{opacity:0\}/.test(css) && /img\.lb-disp\.on\{opacity:1;transition:opacity \.15s/.test(css),
      /preloadDisplay\(\[aheadUrl, \.\.\.outfits\.map\(\(o\) => o\.url\)\]\)/.test(lp),
    ], [true, true, true, true]);
  }
  check("I readLibraryUrl reads the href's folder; readOpenParam its id (a UUID only)", [
    M.readLibraryUrl(new URLSearchParams(M.libraryOpenHref(HER, "clean/beach", id(97)).split("?")[1])).folder,
    M.readOpenParam(new URLSearchParams(M.libraryOpenHref(HER, "clean/beach", id(97)).split("?")[1])),
    M.readOpenParam(new URLSearchParams("open=nope")),
  ], [`character:${HER}/clean/beach`, id(97), null]);
  const her = { id: HER };
  check("I offersExtracted: in Raw › Done only (not Raw, not Clean, not another's)", [
    M.offersExtracted({ id: id(1), characters: [HER], paths: { [HER]: "raw/done" } }, her),
    M.offersExtracted({ id: id(1), characters: [HER], paths: { [HER]: "raw" } }, her),
    M.offersExtracted({ id: id(1), characters: [HER], paths: { [HER]: "clean" } }, her),
    M.offersExtracted({ id: id(1), characters: [OTHER], paths: { [OTHER]: "raw/done" } }, her),
  ], [true, false, false, false]);
}
{
  const xr = src("src/app/api/wardrobe/extracted-from/route.ts");
  const reads = xr.match(/\.from\("[a-z_]+"\)/g) ?? [];
  const scoped = xr.match(/\.eq\("user_id", user\.id\)/g) ?? [];
  // RD1l repin: the route's own read is the picture's (scoped); every other read is the account's index
  // (wardrobeOutfitIndexServer.ts — every read scoped, paged, no bound); reads only
  const ix = src("src/lib/wardrobeOutfitIndexServer.ts");
  check("I the route: its read scoped to the account, the rest through the account's index (every read scoped, no .limit bound but the keyset page), reads only", [
    reads.length,
    scoped.length,
    /const index = \(\) => readOutfitIndex\(admin, user\.id, user\.ownerIds\)/.test(xr),
    (ix.match(/\.from\("[a-z_]+"\)/g) ?? []).length === (ix.match(/\.eq\("user_id", accountId\)/g) ?? []).length, // the made_from write too
    (ix.match(/\.limit\(([A-Za-z0-9_]+)\)/g) ?? []).every((l) => l === ".limit(PAGE)" || l === ".limit(200)"),
    /\.(insert|update|upsert|delete)\(/.test(strip(xr)),
  ], [1, 1, true, true, true, false]);
  const d2 = src("src/components/library/LibraryDetail.tsx");
  const x2 = src("src/components/library/ExtractedOutfits.tsx");
  const p2 = src("src/components/library/LibraryPage.tsx");
  check("I the wiring: the detail's button (Raw › Done, hover tip), the Lightbox's Open in Library (hover tip, closes then opens), the page's &open=", [
    /offersExtracted\(it, charFolder\)/.test(d2),
    /\{\.\.\.tipAttrs\(\{ name: LIB_COPY\.seeExtracted, say: LIB_COPY\.seeExtractedTip \}\)\}/.test(d2),
    /\{\.\.\.tipAttrs\(\{ name: LIB_COPY\.openInLibrary, say: LIB_COPY\.openInLibraryTip \}\)\}/.test(x2),
    /onClose\(\);\s*router\.push\(item\.studio!\.href/.test(x2),
    /<Lightbox\b/.test(x2),
    /readOpenParam\(/.test(p2) && /detail\.openById\(openParam\)/.test(p2),
    [d2, x2, p2].some((t) => /\b(?:window\.)?(?:alert|confirm|prompt)\(/.test(strip(t))),
  ], [true, true, true, true, true, true, false]);
}

// ── J ──
section("J RD1j: Library → Studio, and a Clean outfit's raw");
{
  const H = await import("@/lib/studio/libraryHandoff");
  const copyOf = (u: string) => [...XF.outfitCopyUrlsOf([u], ME, [ME]).keys()][0];
  const o1 = `${B}/generations/${ME}/r1/output_0.png`;
  const o2 = `${B}/generations/${ME}/r2/output_0.png`;
  const C1 = copyOf(o1);
  check("J isOutfitCopyUrl: Save to Library's copy of the account → yes; a raw upload, another account's copy → no", [XF.isOutfitCopyUrl(C1, ME), XF.isOutfitCopyUrl(RAW, ME), XF.isOutfitCopyUrl(C1, OTHER)], [true, false, false]);
  check("J runsOfCopy: the run whose output is named by the copy; another output, no run → none", XF.runsOfCopy(C1, [{ url: o2, runId: id(72) }, { url: o1, runId: null }, { url: o1, runId: id(71).toUpperCase() }, { url: o1, runId: id(71) }], ME, [ME]), [id(71)]);
  check("J rawUrlsOfRuns: an extraction's pictures (its own stamp, else its parent's); a plain try → none", XF.rawUrlsOfRuns([
    { id: id(70), parent_run_id: null, stamp: stamp(EXTRACT, [P(RAW), P(`${B}/x.mp4`, "video")]) },
    { id: id(71), parent_run_id: id(70), stamp: null },
    { id: id(73), parent_run_id: null, stamp: stamp("Anna at the beach", [P(rawUrl(41))]) },
  ], [id(71), id(73)]), [RAW]);
  const links = new Map<string, { character: string; path: string }[]>([
    [id(40), [{ character: HER, path: "raw/done" }]],
    [id(41), [{ character: OTHER, path: "raw" }]],
    [id(42), [{ character: HER, path: "clean" }]],
  ]);
  check("J rawsOfOutfit: in the Raw (Done too) of the character whose Clean holds the outfit; another's Raw, her Clean → not", XF.rawsOfOutfit([{ character: HER, path: "clean/gym" }], [RAW, rawUrl(41), rawUrl(42)], [{ id: id(40), url: RAW }, { id: id(41), url: rawUrl(41) }, { id: id(42), url: rawUrl(42) }], links), [{ id: id(40), url: RAW, character: HER, path: "raw/done" }]);
  check("J rawsOfOutfit: an outfit in nobody's Clean → none", XF.rawsOfOutfit([{ character: HER, path: "raw" }], [RAW], [{ id: id(40), url: RAW }], links), []);
  // RD1l: the reverse lookup reads the account's index (every output, no bound); `seen` = the index reads
  function rdeps(o: { clean: { id: string; url: string; created_at?: string | null } | null; outputs: { url: string; runId: string | null }[]; runs: { id: string; parent_run_id: string | null; stamp: unknown }[]; lib: { id: string; url: string; made_from?: string[] | null; checked?: boolean; paths: Record<string, string> }[] }, acc = ME) {
    const seen: string[] = [];
    const gens: Record<string, string[]> = {};
    for (const x of o.outputs) if (x.runId) gens[x.runId] = [...(gens[x.runId] ?? []), x.url];
    return {
      seen,
      deps: {
        item: async (x: string) => (o.clean && o.clean.id === x ? o.clean : null),
        linksOf: async (xs: readonly string[]) => new Map(xs.map((x) => [x, Object.entries(o.lib.find((i) => i.id === x)?.paths ?? {}).map(([character, path]) => ({ character, path }))])),
        index: () => (seen.push("index"), XF.buildOutfitIndex(indexDepsOf({ runs: o.runs, gens, lib: o.lib }), acc, [acc])),
      },
    };
  }
  const r = rdeps({
    clean: { id: id(96), url: C1, created_at: "2026-12-06T10:00:00Z" },
    outputs: [{ url: o2, runId: id(82) }, { url: o1, runId: id(87) }],
    runs: [
      { id: id(81), parent_run_id: null, stamp: stamp(EXTRACT, [P(RAW)]) },
      { id: id(87), parent_run_id: id(81), stamp: null },
    ],
    lib: [
      { id: id(40), url: RAW, paths: { [HER]: "raw/done" } },
      { id: id(96), url: C1, paths: { [HER]: "clean" } },
    ],
  });
  check("J findRawOfOutfit: the copy → its output's run (a batch try: the parent's stamp) → the raw in her Raw › Done; the index read once (no bound)", [await XF.findRawOfOutfit(r.deps, ME, id(96)), r.seen], [[{ id: id(40), url: RAW, character: HER, path: "raw/done" }], ["index"]]);
  check("J findRawOfOutfit: not the account's → null; not a copy (an upload) → [] without reading the generations; another account → []", [
    await XF.findRawOfOutfit(r.deps, ME, id(95)),
    await (async () => { const u = rdeps({ clean: { id: id(96), url: RAW }, outputs: [], runs: [], lib: [{ id: id(96), url: RAW, paths: { [HER]: "clean" } }] }); return [await XF.findRawOfOutfit(u.deps, ME, id(96)), u.seen.length]; })(),
    await XF.findRawOfOutfit(r.deps, OTHER, id(96)),
  ], [null, [[], 0], []]);
  // round trip: what Save to Library filed (E's memory) → its raw found back from the Clean copy
  const m = memory([stamp(EXTRACT, [P(rawUrl(1))])], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
  const filed = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  const row = "error" in filed ? null : filed.items[0];
  const rt = rdeps({
    clean: { id: row?.id ?? "", url: row?.url ?? "" },
    outputs: [{ url: out1, runId: id(88) }],
    runs: [{ id: id(88), parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(1))]) }],
    lib: [
      { id: id(1), url: rawUrl(1), paths: { ...m.lib[0].paths } },
      { id: row?.id ?? "", url: row?.url ?? "", paths: { [HER]: "clean" } },
    ],
  });
  check("J round trip: Save to Library's copy → the raw it was extracted from (now in Done)", await XF.findRawOfOutfit(rt.deps, ME, row?.id ?? ""), [{ id: id(1), url: rawUrl(1), character: HER, path: "raw/done" }]);

  // the template choice
  const T = (n: number, name: string, prompt: string, updatedAt: string, kind: "image" | "video" | null = "image") => ({ id: id(n), name, prompt, kind, updatedAt, characters: [], engines: [] });
  const OUT = "Extract this outfit as if worn by an invisible person. White background, or light grey if the outfit is mostly white.";
  const tpls = [T(61, "Beach selfie", "Anna at the beach, golden hour", "2026-12-06T12:00:00Z"), T(62, "OUTFIT EXTRACT", OUT, "2026-12-01T10:00:00Z"), T(63, "Ghost mannequin", "Studio product shot", "2026-12-03T10:00:00Z"), T(64, "Outfit video", OUT, "2026-12-07T10:00:00Z", "video")];
  const pick = (uses: { template: string; model: string | null; at: string }[]) => {
    const g = H.pickExtractionTemplate(tpls, uses);
    return g ? [g.template.name, g.model] : null;
  };
  check("J pickExtractionTemplate: extraction templates only (a video one never), the most recently updated with no tries", pick([]), ["Ghost mannequin", null]);
  check("J pickExtractionTemplate: a newer try makes it the pick; its engine = its newest try's picture engine", pick([
    { template: id(62), model: "google/nano-banana-pro/edit", at: "2026-12-05T10:00:00Z" },
    { template: id(62).toUpperCase(), model: "bytedance/seedream-v5.5/edit", at: "2026-12-04T10:00:00Z" },
    { template: id(61), model: "x/y", at: "2026-12-09T10:00:00Z" },
  ]), ["OUTFIT EXTRACT", "google/nano-banana-pro/edit"]);
  check("J pickExtractionTemplate: a video / tool engine is no engine to hand over; none at all → null", [pick([{ template: id(62), model: "alibaba/wan-3.0/image-to-video", at: "2026-12-05T10:00:00Z" }, { template: id(62), model: "custom:carousel", at: "2026-12-06T10:00:00Z" }]), H.pickExtractionTemplate([tpls[0]], [])], [["OUTFIT EXTRACT", null], null]);

  // the link and its reading back
  const href = H.libraryStudioHref({ url: RAW, label: "red set", characterId: HER, templateId: id(62), model: "google/nano-banana-pro/edit" });
  const qs = href.slice(href.indexOf("?"));
  check("J libraryStudioHref: /studio?handoff=library, the Library url, her, the template, the engine", [href.startsWith("/studio?handoff=library&"), new URLSearchParams(qs).get("pic"), new URLSearchParams(qs).get("for"), new URLSearchParams(qs).get("template"), new URLSearchParams(qs).get("model")], [true, RAW, HER, id(62), "google/nano-banana-pro/edit"]);
  const hand = H.readLibraryHandoff(qs);
  check("J readLibraryHandoff: the picture = the Library url as the Studio's Library source adds it (from Library), her, the template, the engine", hand, { pic: { url: RAW, kind: "image", label: "red set", from: "Library" }, characterId: HER, templateId: id(62), model: "google/nano-banana-pro/edit" });
  check("J readLibraryHandoff: a foreign picture, no character, another hand-off → null; a bad template / model → left out", [
    H.readLibraryHandoff(H.libraryStudioHref({ url: "https://elsewhere.example/a.png", label: "", characterId: HER }).split("?")[1]),
    H.readLibraryHandoff(`?handoff=library&pic=${encodeURIComponent(RAW)}`),
    H.readLibraryHandoff(`?handoff=other&pic=${encodeURIComponent(RAW)}&for=${HER}`),
    (() => { const x = H.readLibraryHandoff(`?handoff=library&pic=${encodeURIComponent(RAW)}&for=${HER}&template=nope&model=${encodeURIComponent("<x>")}`); return x && [x.templateId, x.model, x.pic.label]; })(),
  ], [null, null, null, [null, null, "Library picture"]]);
  const P2 = await import("@/lib/studio/play");
  const base = { ...P2.newDraft(), model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "kept", pictures: [P(rawUrl(9))], characterId: OTHER };
  const kindOf = (m: string) => P2.studioKindOf(m);
  check("J handedDraft: the bar = this one Library pick, her, the engine named; else a video page → the picture Studio's default; the prompt kept", [
    (() => { const d = H.handedDraft(base, hand!, kindOf); return [d.model, d.pictures, d.characterId, d.prompt]; })(),
    H.handedDraft(base, { ...hand!, model: null }, kindOf).model,
    H.handedDraft({ ...base, model: "google/nano-banana/edit" }, { ...hand!, model: null }, kindOf).model,
  ], [["google/nano-banana-pro/edit", [{ url: RAW, kind: "image", label: "red set", from: "Library" }], HER, "kept"], P2.STUDIO_DEFAULT_MODEL.image, "google/nano-banana/edit"]);
  check("J the hover tips say what will happen", [H.HANDOFF_WORDS.extractTip("OUTFIT EXTRACT", "Valentine"), H.HANDOFF_WORDS.extractTip(null, "Valentine")], [
    "Opens the Studio with OUTFIT EXTRACT, this photo and Valentine ready — you press Generate",
    "Opens the Studio with this photo and Valentine ready (no outfit extraction template found yet) — you press Generate",
  ]);

  // the wiring
  const sp = src("src/components/studio/play/StudioPlay.tsx");
  const d3 = src("src/components/library/LibraryDetail.tsx");
  // REPIN (12-12, CH1): the raw read and the hand-off moved unchanged into useDetailExtras.tsx (both pages call it) — read with
  // the page, so its "reads only, no dialogs, no runs" rules cover the moved code too
  const p3 = src("src/components/library/LibraryPage.tsx") + src("src/components/library/useDetailExtras.tsx");
  const tr = src("src/app/api/studio/templates/outfit/route.ts") + src("src/lib/studio/outfitTemplateServer.ts"); // RD2a repin: the reads moved to the server module
  check("J the wiring: StudioPlay reads the hand-off first and applies the template by the ?template= path; the buttons carry their tips; reads only; no native dialogs", [
    /const hand = readLibraryHandoff\(window\.location\.search\);[\s\S]{0,200}handedDraft\(base, hand,[\s\S]{0,120}setWantTpl\(hand\.templateId\)[\s\S]{0,60}router\.replace\(BASE\);\s*return;/.test(sp),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.extract, say: extractTip \}\)/.test(d3),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.extractAgain, say: extractTip \}\)/.test(d3),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.useInStudio, say: HANDOFF_WORDS\.inStudioTip\(who\) \}\)/.test(d3),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.seeRaw, say: HANDOFF_WORDS\.seeRawTip \}\)/.test(d3),
    /askExtracted\(rawAsks\.current, cleanId, cleanKey, fetchRawOfOutfit\)/.test(p3),
    /router\.push\(libraryStudioHref\(/.test(p3),
    /\.eq\("user_id", (?:user\.id|accountId)\)/.test(tr) && !/\.(insert|update|upsert|delete)\(/.test(strip(tr)),
    [d3, p3, tr].some((t) => /\b(?:window\.)?(?:alert|confirm|prompt)\(/.test(strip(t))),
    /\/runs|generate|runDefinition/i.test(strip(p3).replace(/Generate —|press Generate/g, "")),
  ], [true, true, true, true, true, true, true, true, false, false]);
}

// ── K ── (RD1o repin: the plan's n names `assigned` and `already`)
section("K RD1k: Library › All outfits — the status rule, the batch pairs, Assign, Undo, the global Done rule");
{
  const A = await import("@/lib/wardrobeAllOutfits");
  const C = (n: number) => `${B}/wardrobe/${ME}/outfit/studio-${String(n).padStart(16, "0")}.png`;
  type K = { id: string; url: string; kind: "outfit" | "background" | "misc"; tags?: string[]; characters?: string[]; paths?: Record<string, string> };
  const k = (n: number, o: Partial<K> = {}): K => ({ id: id(n), url: rawUrl(n), kind: "outfit", characters: Object.keys(o.paths ?? {}), ...o });
  const lib: K[] = [
    k(1, { url: C(1), paths: { [HER]: "clean" } }), // a Clean outfit of hers
    k(2, { paths: { [HER]: "raw" } }), // its raw (pair 1 ↔ 2), still in her Raw
    k(3, { paths: { [HER]: "raw/done" } }), // Done by its link
    k(4, { paths: { [OTHER]: "raw" } }), // Raw (no outfit)
    k(5, { url: C(5) }), // unassigned Studio copy → Clean
    k(6), // unassigned upload: in All outfits only as one that lost its last model link (RD1l — `unlinked` below)
    k(7, { kind: "background" }), // a background with no link → not an outfit
    k(8, { kind: "background", paths: { [OTHER]: "clean/gym" } }), // linked → an outfit (Clean)
    k(9, { kind: "misc", tags: ["Outfit"] }), // tagged outfit, never linked → OUT (RD1l: general pictures stay in Pictures)
    k(10, { paths: { [HER]: "raw", [OTHER]: "raw/gym" } }), // a raw two models hold, its outfit extracted (pair 5 ↔ 10)
  ];
  const pairs = [{ clean: id(1), raw: id(2) }, { clean: id(5), raw: id(10) }];
  const idx = A.pairIndexOf(pairs);
  const st = (n: number) => {
    const r = A.outfitStatusOf(lib.find((x) => x.id === id(n)) as never, idx);
    return `${r.status}${r.unassigned ? "/u" : ""}`;
  };
  // RD1p repin: Done ⇔ a raw/done link — an extracted raw still in Raw (2, 10: the user's Undo / Move back to Raw) is Raw
  check("K the status rule (RD1p): Clean (a clean link) · Done (a raw/done link — never \"an outfit was extracted\") · Raw; unassigned: a studio copy Clean, else Raw", [1, 2, 3, 4, 5, 6, 8, 9, 10].map(st), ["clean", "raw", "done", "raw", "clean/u", "raw/u", "clean", "raw/u", "raw"]);
  // RD1l repin: id(6) lost its last model link (the server's `unlinked`); id(9) (tagged) and id(7) (a background) were never linked
  const all = A.allOutfitsOf(lib as never, idx, new Set([id(6)]));
  check("K which pictures (RD1l): every linked one + unassigned Studio copies + the ones that lost their last link; a never-linked upload / tagged / background out; each once", all.map((e) => Number(e.item.id.slice(-2))), [1, 2, 3, 4, 5, 6, 8, 10]);
  check("K the tab counts, and the filters (a model, several, Unassigned)", [
    A.tabCountsOf(all, A.NO_FILTER),
    A.tabCountsOf(all, { models: new Set([OTHER]), unassigned: false }),
    A.tabEntriesOf(all, "raw", { models: new Set(), unassigned: true }).map((e) => Number(e.item.id.slice(-2))),
    A.tabEntriesOf(all, "done", { models: new Set([HER, OTHER]), unassigned: false }).map((e) => Number(e.item.id.slice(-2))),
  ], [{ clean: 3, raw: 4, done: 1 }, { clean: 1, raw: 2, done: 0 }, [6], [3]]);
  check("K isStudioCopyUrl: a Save to Library copy name only", [A.isStudioCopyUrl(C(1)), A.isStudioCopyUrl(rawUrl(1)), A.isStudioCopyUrl(`${C(1)}?w=200`)], [true, false, true]);

  // Assign
  const plan1 = A.assignPlanOf([id(1)], lib as never, pairs, OTHER, "clean/gym");
  // RD1p repin: the follower goes to the RECEIVING model's Done only — HER link in Raw stays (no every-model move on an assign)
  check("K assign a Clean to another model (RD1p): it → her clean/gym; its raw follows to HER raw/done (added) — the other model's Raw link stays", plan1.writes, [
    { character: OTHER, path: "clean/gym", ids: [id(1)] },
    { character: OTHER, path: "raw/done", ids: [id(2)] },
  ]);
  check("K …and what each link was (Undo's input)", plan1.before, [
    { id: id(1), character: OTHER, path: null },
    { id: id(2), character: OTHER, path: null },
  ]);
  check("K assign a Raw: → her raw; an unassigned upload → raw", [A.assignPlanOf([id(4)], lib as never, pairs, HER).writes, A.assignPlanOf([id(6)], lib as never, pairs, HER).writes], [
    [{ character: HER, path: "raw", ids: [id(4)] }],
    [{ character: HER, path: "raw", ids: [id(6)] }],
  ]);
  const third = "44444444-4444-4444-8444-444444444444";
  const plan2 = A.assignPlanOf([id(10)], lib as never, pairs, third);
  check("K assign a raw whose outfit is extracted (RD1p): its status is its links (Raw) → her raw; no other model's link moves (the every-model Done is Save to Library's alone)", plan2.writes, [
    { character: third, path: "raw", ids: [id(10)] },
  ]);
  check("K the toast's numbers; a link already there is not written again", [plan2.n, A.assignPlanOf([id(3)], lib as never, pairs, HER).writes], [{ clean: 0, raw: 1, done: 0, toDone: 0, toClean: 0, assigned: 1, already: 0 }, []]);
  check("K a raw that follows never pulls a Clean link of hers back to Raw", A.assignPlanOf([id(5)], [...lib.filter((x) => x.id !== id(10)), k(10, { paths: { [HER]: "clean" } })] as never, pairs, HER).writes, [{ character: HER, path: "clean", ids: [id(5)] }]);

  // Undo restores the previous links exactly
  const after = A.applyLinkSets(lib, plan1.writes);
  const u = A.undoPlanOf(plan1.before);
  const back = A.applyLinkSets(after, u.restore, u.unlink);
  const linksOfAll = (xs: readonly K[]) => xs.map((x) => [x.id, [...(x.characters ?? [])].sort(), x.paths ?? {}]);
  check("K Undo: the moved links back where they were, the new ones removed — the links as before", [u, linksOfAll(back.filter((x) => [id(1), id(2)].includes(x.id))).map((r) => JSON.stringify(r))], [
    { restore: [], unlink: [{ character: OTHER, ids: [id(1), id(2)] }] },
    [JSON.stringify([id(1), [HER], { [HER]: "clean" }]), JSON.stringify([id(2), [HER], { [HER]: "raw" }])],
  ]);
  check("K applyLinkSets did the assign (the view after it)", [after.find((x) => x.id === id(2))?.paths, after.find((x) => x.id === id(1))?.paths], [{ [HER]: "raw", [OTHER]: "raw/done" }, { [HER]: "clean", [OTHER]: "clean/gym" }]);

  // the batch pairs: one pass for every copy, each output hashed once
  const copyOf = (u2: string) => [...XF.outfitCopyUrlsOf([u2], ME, [ME]).keys()][0];
  const o1 = `${B}/generations/${ME}/k1/output_0.png`;
  const o2 = `${B}/generations/${ME}/k2/output_0.png`;
  const reads: string[] = [];
  const pdeps = {
    copies: async () => (reads.push("copies"), [{ id: id(61), url: copyOf(o1) }, { id: id(62), url: copyOf(o2) }, { id: id(63), url: rawUrl(63) }]),
    eachOutput: async (visit: (x: { url: string; runId: string | null }) => void) => {
      reads.push("outputs");
      for (const x of [{ url: o1, runId: id(71) }, { url: o2, runId: id(72) }, { url: o1, runId: id(71) }]) visit(x);
    },
    itemsOfIds: async (xs: readonly string[]) => (reads.push(`ids ${xs.length}`), []),
    runs: async (xs: readonly string[]) => (reads.push(`runs ${xs.length}`), [
      { id: id(71), parent_run_id: id(70), stamp: null },
      { id: id(72), parent_run_id: null, stamp: stamp("Anna at the beach", [P(rawUrl(42))]) },
      { id: id(70), parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(41))]) },
    ].filter((r) => xs.includes(r.id))),
    itemsOfUrls: async (us: readonly string[]) => (reads.push(`items ${us.length}`), [{ id: id(41), url: rawUrl(41) }].filter((x) => us.includes(x.url))),
  };
  // RD1l repin: the batch is the account's index (buildOutfitIndex — no bound). RD1p repin: the copies are read FIRST (the
  // outputs are scanned only for the copies not checked)
  check("K buildOutfitIndex: every copy → its raw in one pass (a batch try's parent stamp; a plain try → none; not a copy → none); reads: copies first, then the outputs, runs (+ parents), the raws", [XF.pairsOfIndex(await XF.buildOutfitIndex(pdeps, ME, [ME])), reads], [
    [{ clean: id(61), raw: id(41) }],
    ["copies", "outputs", "runs 2", "runs 1", "items 1"],
  ]);
  check("K copyRunsOf: an output listed twice is hashed and kept once; no run → none", [...XF.copyRunsOf([{ url: o1, runId: id(71) }, { url: o1, runId: id(71).toUpperCase() }, { url: o2, runId: null }], ME, [ME]).entries()], [[copyOf(o1), [id(71)]]]);

  // the global rule in Save to Library
  const gm = memory([stamp(EXTRACT, [P(rawUrl(1))])], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw", [OTHER]: "raw/gym" } }]);
  const gr = await FO.fileOutputsToLibrary(gm.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  check("K Save to Library: the raw moves to Done for EVERY model holding it in Raw (one write per model), each move named", [gm.writes.slice(1), "error" in gr ? gr : gr.rawDone], [
    [{ ids: [id(1)], character: HER, path: "raw/done" }, { ids: [id(1)], character: OTHER, path: "raw/done" }],
    { moved: [{ id: id(1), from: "raw", character: HER }, { id: id(1), from: "raw/gym", character: OTHER }] },
  ]);
  check("K rawDoneMovesEveryOf: Raw and its folders of any model; Done, Clean, the just-filed → not", FO.rawDoneMovesEveryOf([1, 2, 3, 4, 5, 7].map((n) => ({ id: id(n) })), linkMap, new Set([id(7)])), [
    { id: id(1), from: "raw", character: HER },
    { id: id(2), from: "raw/gym", character: HER },
    { id: id(5), from: "raw", character: OTHER },
  ]);

  // Undo on a fake fetch: restoreLinkPaths writes one link per (model, path)
  const posts: { item_ids: string[]; character_id: string; path?: string }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => {
    const b = JSON.parse(init?.body ?? "{}");
    posts.push({ item_ids: b.item_ids, character_id: b.character_id, path: b.path });
    return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  await W.restoreLinkPaths(HER, [{ id: id(1), from: "raw", character: HER }, { id: id(1), from: "raw/gym", character: OTHER }, { id: id(2), from: "raw" }]);
  globalThis.fetch = realFetch;
  check("K Undo of Save to Library's moves: each model's link back at its path (a move without a model = the saved one's)", posts, [
    { item_ids: [id(1), id(2)], character_id: HER, path: "raw" },
    { item_ids: [id(1)], character_id: OTHER, path: "raw/gym" },
  ]);

  // the wiring
  const ao = src("src/components/library/AllOutfits.tsx");
  const body = src("src/components/library/LibraryBody.tsx");
  const pg = src("src/components/library/LibraryPage.tsx");
  const xr = src("src/app/api/wardrobe/extracted-from/route.ts");
  // each button (the menu's transparent scrim aside — a click-catcher, as the Library's other menus) carries a hover tip
  const btns = ao.split(/<button\b/).slice(1).map((b) => b.slice(0, b.search(/<\/button>|\/>/)));
  const tipped = btns.filter((b) => !b.includes("lib-menu-scrim")).length;
  const tips = btns.filter((b) => !b.includes("lib-menu-scrim") && b.includes("...tipAttrs(")).length;
  check("K the wiring: All outfits above Characters (the page only); one pairs read (cached, dropped after an assign); every button with a hover tip; no native select / dialog; links only (no copy)", [
    body.indexOf("RD1k: Library › All outfits") < body.indexOf("<span className=\"lib-tgrp\">{LIB_COPY.characters}</span>"),
    /\{page && \(\s*<button/.test(body),
    /fetchOutfitPairs\(\)/.test(ao) && !/fetchRawOfOutfit|fetchExtractedOutfits/.test(ao) && /invalidate\(OUTFIT_PAIRS_KEY\)/.test(ao),
    tipped > 0 && tips === tipped,
    /<select\b|\b(?:window\.)?(?:alert|confirm|prompt)\(/.test(strip(ao)),
    /from-outputs|saveOutputsToLibrary|copy\(/.test(strip(ao)),
    /useAllOutfits\(\{ lib, phone, active: allView, openId: detail\.openId, onOpen: detail\.open(?:, clean: cleaning)?(?:, ops: pictureOps, onMenu: \(r\) => pictureMenu\.open\(r\))? \}\)/.test(pg), // RD2b: + the page's Clean outfits; RD5a REPIN: + the picture menu's ops and opener
    /searchParams\.get\("pairs"\) === "1"/.test(xr) && /readOutfitIndex\(admin, user\.id, user\.ownerIds\)/.test(xr) && !/\.limit\(/.test(xr),
  ], [true, true, true, true, false, false, true, true]);
  check("K the URL: /library?folder=all-outfits opens the view; its crumb", [M.readLibraryUrl(new URLSearchParams("folder=all-outfits")).folder, M.pagePathLabels("all-outfits")], ["all-outfits", ["All outfits"]]);
}

// ── L ──
section("L RD1l: raw ↔ outfit always found — no bound, made_from first (fallback derived), the cache, the Unassigned rule");
{
  const A = await import("@/lib/wardrobeAllOutfits");
  const IX = await import("@/lib/wardrobeOutfitIndexServer");
  const PC = await import("@/lib/wardrobePairsCache");
  type Row = Record<string, unknown>;
  /** a fake Supabase client over memory tables: the filters the index's reads use, PostgREST's 1 000-row cap, a missing
   *  made_from column (42703 / PGRST204) on demand; `log` = each request's table */
  function fakeDb(tables: Record<string, Row[]>, opts: { noMadeFrom?: boolean } = {}) {
    const log: string[] = [];
    const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const from = (t: string) => {
      const st: { filters: ((r: Row) => boolean)[]; order: { col: string; asc: boolean } | null; lim: number; err: { code: string; message: string } | null; update: Row | null; cols: string | null } = { filters: [], order: null, lim: Infinity, err: null, update: null, cols: null };
      const get = (r: Row, c: string) => (c === "params->workflow->>runId" ? r.run : r[c]);
      const run = () => {
        log.push(t);
        if (st.err) return { data: null, error: st.err };
        // RD1p: the Trash's narrow reads — "alias:payload->tables->N->>t" / "alias:payload->tables->N->rows" projected
        const proj = (r: Row): Row => {
          if (!st.cols || !/payload->/.test(st.cols)) return { ...r };
          const o: Row = {};
          for (const part of st.cols.split(",").map((x) => x.trim())) {
            const m = /^(\w+):payload->tables->(\d+)->(>?)(\w+)$/.exec(part);
            if (!m) o[part] = r[part];
            else o[m[1]] = ((r.tables as Row[] | undefined)?.[Number(m[2])] ?? {})[m[4]] ?? null;
          }
          return o;
        };
        let rows = (tables[t] ?? []).filter((r) => st.filters.every((f) => f(r)));
        if (st.update) {
          for (const r of rows) Object.assign(r, st.update);
          return { data: null, error: null };
        }
        if (st.order) {
          const { col, asc } = st.order;
          rows = [...rows].sort((a, b) => (String(a[col]) === String(b[col]) ? 0 : (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1)));
        }
        return { data: rows.slice(0, Math.min(st.lim, 1000)).map(proj), error: null };
      };
      const q: Record<string, unknown> = {
        select: (c: string) => {
          st.cols = c;
          if (opts.noMadeFrom && /made_from/.test(c)) st.err = { code: "42703", message: `column ${t}.made_from does not exist` };
          return q;
        },
        update: (v: Row) => {
          st.update = v;
          if (opts.noMadeFrom && "made_from" in v) st.err = { code: "PGRST204", message: "Could not find the 'made_from' column of 'wardrobe_items'" };
          return q;
        },
        eq: (c: string, v: unknown) => (st.filters.push((r) => get(r, c) === v), q),
        not: (c: string) => (st.filters.push((r) => get(r, c) != null), q),
        like: (c: string, pat: string) => {
          const re = new RegExp(`^${pat.split("%").map(esc).join(".*")}$`);
          return st.filters.push((r) => re.test(String(get(r, c)))), q;
        },
        gt: (c: string, v: string) => (st.filters.push((r) => String(get(r, c)) > v), q),
        lt: (c: string, v: string) => (st.filters.push((r) => String(get(r, c)) < v), q),
        in: (c: string, vs: unknown[]) => (st.filters.push((r) => vs.includes(get(r, c))), q),
        is: (c: string, v: unknown) => (st.filters.push((r) => (get(r, c) ?? null) === v), q),
        order: (c: string, o?: { ascending?: boolean }) => ((st.order = { col: c, asc: o?.ascending !== false }), q),
        limit: (n: number) => ((st.lim = n), q),
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
      };
      return q;
    };
    return { admin: { from } as never, log };
  }
  const uid = (p: string, n: number) => `${p}-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const gOut = (n: number) => `${B}/generations/${ME}/g${n}/output_0.png`;
  const copyOf = (u: string) => [...XF.outfitCopyUrlsOf([u], ME, [ME]).keys()][0];
  const R0 = uid("cccccccc", 1); // the extraction batch (its stamp: rawUrl(1))
  const R1 = uid("cccccccc", 2); // its try (no stamp of its own) — made the OLDEST generation
  const R2 = uid("cccccccc", 3); // an extraction (rawUrl(2)) — made a generation that sits on a page's edge (a shared instant)
  const RP = uid("cccccccc", 4); // a plain try — made all the others
  // 2 500 generations (> 2 000), newest first one second apart; #998–#1003 share one instant (the page's edge)
  const N = 2500;
  const T0 = Date.parse("2026-12-06T12:00:00Z");
  const gens: Row[] = Array.from({ length: N }, (_, i) => {
    const at = new Date(T0 - (i >= 998 && i <= 1003 ? 998 : i) * 1000).toISOString();
    return { id: uid("dddddddd", i), user_id: ME, created_at: at, image_urls: [gOut(i)], run: i === N - 1 ? R1 : i === 1001 ? R2 : RP };
  });
  gens.push({ id: uid("dddddddd", 9999), user_id: OTHER, created_at: new Date(T0).toISOString(), image_urls: [gOut(9999)], run: R0 }); // another account's
  // 2 100 copies (> 2 000): the copies of generations #0–#2098, + the oldest's (#2499); their ids in the scan's order
  const copyIds = new Map<number, string>();
  const items: Row[] = [];
  for (const i of [...Array.from({ length: 2099 }, (_, k) => k), N - 1]) {
    copyIds.set(i, uid("eeeeeeee", i));
    items.push({ id: uid("eeeeeeee", i), user_id: ME, url: copyOf(gOut(i)), created_at: new Date(T0 + i).toISOString(), made_from: null });
  }
  items.push({ id: id(1), user_id: ME, url: rawUrl(1), created_at: null, made_from: null }, { id: id(2), user_id: ME, url: rawUrl(2), created_at: null, made_from: null });
  const runs: Row[] = [
    { id: R0, user_id: ME, parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(1))]) },
    { id: R1, user_id: ME, parent_run_id: R0, stamp: null },
    { id: R2, user_id: ME, parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(2))]) },
    { id: RP, user_id: ME, parent_run_id: null, stamp: stamp("Anna at the beach", [P(rawUrl(1))]) },
  ];
  const db = fakeDb({ generations: gens, wardrobe_items: items, workflow_runs: runs, trash_items: [] });
  const idx = await XF.buildOutfitIndex(IX.outfitIndexDeps(db.admin, ME), ME, [ME]);
  const sortP = (xs: { clean: string; raw: string }[]) => [...xs].sort((a, b) => (a.clean < b.clean ? -1 : 1));
  check("L no bound: 2 500 generations and 2 100 copies — the OLDEST generation's copy still finds its raw (a batch try → its parent's stamp), and the one on a page's shared instant", sortP(XF.pairsOfIndex(idx)), sortP([
    { clean: copyIds.get(1001)!, raw: id(2) },
    { clean: copyIds.get(N - 1)!, raw: id(1) },
  ]));
  check("L …paged by keyset: 3 copies pages, 3 generations pages + 2 shared-instant reads; every output read once (none skipped, none twice)", [
    db.log.filter((t) => t === "wardrobe_items").length - 1, // − the raws' read by url (no made_from → no read by id)
    db.log.filter((t) => t === "generations").length,
    await (async () => { let n = 0; await IX.outfitIndexDeps(db.admin, ME).eachOutput(() => n++); return n; })(),
  ], [3, 5, N]);
  // the single-picture lookups read the SAME index
  const links = new Map<string, { character: string; path: string }[]>([[copyIds.get(N - 1)!, [{ character: HER, path: "clean" }]], [id(1), [{ character: HER, path: "raw/done" }]]]);
  const look = {
    item: async (x: string) => (items.find((r) => r.id === x) as { id: string; url: string } | undefined) ?? null,
    linksOf: async (xs: readonly string[]) => new Map(xs.map((x) => [x, links.get(x) ?? []])),
    index: async () => idx,
  };
  check("L the single lookups share the index: the oldest outfit → its raw; the raw → that outfit", [
    await XF.findRawOfOutfit(look, ME, copyIds.get(N - 1)!),
    (await XF.findExtractedOutfits(look, id(1)))?.map((o) => o.id),
  ], [[{ id: id(1), url: rawUrl(1), character: HER, path: "raw/done" }], [copyIds.get(N - 1)!]]);

  // made_from read first; absent → the derived fallback. RD1p repin: made_from uuid[] + made_from_checked (checked = the
  // answer, '{}' = searched none found; not checked / no column → derived); an id that is not the account's is ignored
  const mk = (madeFrom: string[] | null | undefined, checked = false, log: string[] = []) => {
    const lib: { id: string; url: string; made_from?: string[] | null; checked?: boolean; paths: Record<string, string> }[] = [
      { id: id(61), url: copyOf(gOut(1)), paths: {}, ...(madeFrom !== undefined ? { made_from: madeFrom, checked } : {}) },
      { id: id(1), url: rawUrl(1), paths: {} },
      { id: id(3), url: rawUrl(3), paths: {} },
    ];
    return indexDepsOf({ runs: [{ id: R2, parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(1))]) }], gens: { [R2]: [gOut(1)] }, lib }, log);
  };
  const by = async (d: ReturnType<typeof mk>) => (await XF.buildOutfitIndex(d, ME, [ME])).pairs.map((p) => [Number(p.clean.slice(-2)), Number(p.raw.slice(-2)), p.by]);
  check("L made_from read FIRST when checked (it names rawUrl(3) — the derived chain would say rawUrl(1)); not checked, or no column → the derived pair; checked with an id that is no picture of the account's → ignored (no fallback); checked '{}' → none", [
    await by(mk([id(3)], true)),
    await by(mk([], false)),
    await by(mk(undefined)),
    await by(mk([uid("ffffffff", 1)], true)),
    await by(mk([], true)),
    await by(mk([id(3), id(1), id(3).toUpperCase()], true)),
  ], [[[61, 3, "made_from"]], [[61, 1, "derived"]], [[61, 1, "derived"]], [], [], [[61, 3, "made_from"], [61, 1, "made_from"]]]);
  {
    const log: string[] = [];
    const waits = await Promise.race([
      XF.buildOutfitIndex({ ...mk([id(3)], true, log), eachOutput: () => new Promise<void>(() => {}) }, ME, [ME]).then((x) => x.pairs.length),
      new Promise((r) => setTimeout(() => r("waited"), 500)),
    ]);
    const log2: string[] = [];
    await XF.buildOutfitIndex(mk([], true, log2), ME, [ME]);
    check("L RD1p: every copy checked → the generations are NEVER scanned (stored raws, or '{}' searched none found)", [waits, log.includes("outputs"), log2], [1, false, ["copies"]]);
  }
  const dbNo = fakeDb({ generations: gens.slice(0, 5), wardrobe_items: items.slice(0, 3).map((r) => ({ ...r })), workflow_runs: runs, trash_items: [] }, { noMadeFrom: true });
  check("L the column missing: the copies read again without it (made_from undefined → derived); the made_from write → \"missing\", nothing written", [
    (await IX.outfitIndexDeps(dbNo.admin, ME).copies()).map((c) => "made_from" in c),
    await IX.writeMadeFrom(dbNo.admin, ME, [{ id: uid("eeeeeeee", 0), madeFrom: [id(1)] }]),
  ], [[false, false, false], "missing"]);
  const wi: Row[] = [
    { id: id(61), user_id: ME, made_from: [], made_from_checked: false },
    { id: id(62), user_id: ME, made_from: [id(9)], made_from_checked: true },
    { id: id(63), user_id: OTHER, made_from: [], made_from_checked: false },
    { id: id(64), user_id: ME, made_from: [], made_from_checked: false },
  ];
  const dbW = fakeDb({ wardrobe_items: wi });
  check("L writeMadeFrom (RD1p): EVERY raw (sorted, the copy itself never) + checked, only where not checked yet (a set link never moves), only the account's rows; '{}' = searched none found", [
    await IX.writeMadeFrom(dbW.admin, ME, [{ id: id(61), madeFrom: [id(2), id(1), id(61)] }, { id: id(62), madeFrom: [id(1)] }, { id: id(63), madeFrom: [id(1)] }, { id: id(64), madeFrom: [] }]),
    wi.map((r) => [r.made_from, r.made_from_checked]),
  ], [4, [[[id(1), id(2)], true], [[id(9)], true], [[], false], [[], true]]]);

  // Save to Library writes made_from (per output: the output's own extraction)
  // SP-W5 1c REPIN (2026-12-12): an output the save's stamp read answered without a stamp (no generation, run or stamp
  // found) → '{}' checked, no longer left for the derived chain (which finds none for it either, and scans every
  // generation of the account on each outfit index build while one copy is unchecked: All outfits 0.74 → 1.4 s in walk 5)
  check("L madeFromOf (RD1p): each copy → EVERY one of its output's extraction pictures that is a Library picture (every row at that url); a plain try / the copy itself → '{}'; an output the stamp read found no stamp for → '{}' (SP-W5 1c)", FO.madeFromOf(
    [{ copyId: id(50), output: out1 }, { copyId: id(51), output: gOut(1) }, { copyId: id(52), output: gOut(2) }, { copyId: id(50), output: out1 }, { copyId: id(53), output: gOut(3) }, { copyId: id(54), output: gOut(4) }],
    new Map<string, unknown>([
      [out1, stamp(EXTRACT, [P(rawUrl(9)), P(rawUrl(1))])],
      [gOut(1), stamp("Anna at the beach", [P(rawUrl(1))])],
      [gOut(2), stamp(EXTRACT, [P(rawUrl(52))])],
      [gOut(3), stamp(EXTRACT, [P(rawUrl(1)), P(rawUrl(52)), P(rawUrl(7))])],
    ]),
    [{ id: id(1), url: rawUrl(1) }, { id: id(52), url: rawUrl(52) }, { id: id(7), url: rawUrl(7) }, { id: id(8), url: rawUrl(7) }],
  ), [{ id: id(50), madeFrom: [id(1)] }, { id: id(51), madeFrom: [] }, { id: id(52), madeFrom: [] }, { id: id(53), madeFrom: [id(1), id(52), id(7), id(8)] }, { id: id(54), madeFrom: [] }]);
  {
    const m = memory([], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
    const made: { id: string; madeFrom: string }[][] = [];
    const deps = { ...m.deps, stampsOf: undefined, stampsByOutput: async () => new Map<string, unknown>([[out1, stamp(EXTRACT, [P(rawUrl(1))])]]), madeFrom: async (rows: readonly { id: string; madeFrom: string }[]) => void made.push([...rows]) };
    const r = await FO.fileOutputsToLibrary(deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
    const failing = { ...deps, madeFrom: async () => Promise.reject(new Error("no column")) };
    const r2 = await FO.fileOutputsToLibrary(failing as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
    check("L Save to Library: made_from written for the filed copy (its raws), the raw still moves to Done; a failing write never fails the save", [made, "error" in r ? r : r.rawDone.moved.length, "error" in r2 ? "failed" : "saved"], [[[{ id: id(50), madeFrom: [id(1)] }]], 1, "saved"]);
  }
  {
    // SP-W5 1c: the stamp read answered but found no stamp for the output → the copy is written '{}' (checked); the read
    // failing → nothing written (the copy stays unchecked, the derived chain looks later)
    const m = memory([], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
    const made: { id: string; madeFrom: readonly string[] }[][] = [];
    const deps = { ...m.deps, stampsOf: undefined, stampsByOutput: async () => new Map<string, unknown>(), madeFrom: async (rows: readonly { id: string; madeFrom: readonly string[] }[]) => void made.push([...rows]) };
    const r = await FO.fileOutputsToLibrary(deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
    const m2 = memory([], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
    const made2: unknown[] = [];
    const failing = { ...m2.deps, stampsOf: undefined, stampsByOutput: async () => Promise.reject(new Error("generations read: timeout")), madeFrom: async (rows: readonly unknown[]) => void made2.push([...rows]) };
    const r2 = await FO.fileOutputsToLibrary(failing as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
    check("L SP-W5 1c Save to Library: no stamp found for the output → its copy written '{}' (searched, none); the stamp read failing → nothing written; both saves succeed, nothing moves to Done", [
      made, made2, "error" in r ? "failed" : r.rawDone.moved.length, "error" in r2 ? "failed" : r2.rawDone.moved.length,
    ], [[[{ id: id(50), madeFrom: [] }]], [], 0, 0]);
  }

  // the unlinked: the Trash's link rows (an unlink, a deleted character), the account's only
  const trash: Row[] = [
    { id: uid("abababab", 1), user_id: ME, kind: "library_links", tables: [{ t: "wardrobe_character_items", rows: [{ item_id: id(6).toUpperCase() }, { item_id: id(7) }] }] },
    { id: uid("abababab", 2), user_id: ME, kind: "character", tables: [{ t: "characters", rows: [{ id: HER }] }, { t: "wardrobe_character_items", rows: [{ item_id: id(8) }] }] },
    { id: uid("abababab", 3), user_id: ME, kind: "library_picture", tables: [{ t: "wardrobe_items", rows: [{ id: id(9) }] }] },
    { id: uid("abababab", 4), user_id: OTHER, kind: "library_links", tables: [{ t: "wardrobe_character_items", rows: [{ item_id: id(10) }] }] },
  ];
  check("L unlinked: the pictures an unlink (or a deleted character) took a link from — the account's Trash rows only; a deleted picture's row → not", (await IX.outfitIndexDeps(fakeDb({ trash_items: trash }).admin, ME).unlinked!()).sort(), [id(6), id(7), id(8)]);
  {
    // any chain → the table-missing error
    const missing: Record<string, unknown> = new Proxy({}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => unknown) => res({ data: null, error: { code: "42P01", message: "relation does not exist" } }) : () => missing) });
    check("L unlinked: the Trash table missing → none", await IX.outfitIndexDeps({ from: () => missing } as never, ME).unlinked!(), []);
  }

  // the Unassigned rule (Adam: the Raw tab showed 372 general pictures — headphones, product shots — as Unassigned)
  const it = (n: number, o: Partial<{ url: string; kind: string; tags: string[]; characters: string[]; paths: Record<string, string> }> = {}) => ({ id: id(n), url: rawUrl(n), kind: "outfit", tags: [], characters: [], paths: {}, ...o }) as unknown as import("@/lib/wardrobe").WardrobeItem;
  const unl = new Set([id(6)]);
  check("L the rule: linked (raw* / clean*) → in; an unassigned Studio copy → in; one that lost its last link → in; a general picture (kind outfit, a clothing tag, a product shot) → OUT", [
    A.isOutfitItem(it(1, { characters: [HER], paths: { [HER]: "raw/gym" } }), unl),
    A.isOutfitItem(it(2, { url: copyOf(gOut(2)) }), unl),
    A.isOutfitItem(it(6), unl),
    A.isOutfitItem(it(6, { tags: ["clothing"] })),
    A.isOutfitItem(it(7, { tags: ["outfit", "clothing"] }), unl),
    A.isOutfitItem(it(8, { kind: "misc" }), unl),
  ], [true, true, true, false, false, false]);
  check("L the view: general pictures out, the unlinked one Unassigned in Raw, the Studio copy Unassigned in Clean", A.allOutfitsOf([it(1, { characters: [HER], paths: { [HER]: "raw" } }), it(2, { url: copyOf(gOut(2)) }), it(6), it(7, { tags: ["outfit"] }), it(8, { kind: "misc" })], A.pairIndexOf([]), unl).map((e) => [Number(e.item.id.slice(-2)), e.status, e.unassigned]), [[1, "raw", false], [2, "clean", true], [6, "raw", true]]);

  // the server's per-account cache
  {
    let t = 1000;
    const now = () => t;
    let builds = 0;
    const build = () => new Promise<number>((r) => setTimeout(() => r(++builds), 5));
    const acc = uid("12121212", 1);
    const [a, b] = await Promise.all([PC.cachedOutfitIndex(acc, build, now), PC.cachedOutfitIndex(acc, build, now)]);
    const c = await PC.cachedOutfitIndex(acc.toUpperCase(), build, now);
    PC.dropOutfitIndex(acc);
    const d = await PC.cachedOutfitIndex(acc, build, now);
    t += PC.OUTFIT_INDEX_TTL_MS;
    const e = await PC.cachedOutfitIndex(acc, build, now);
    // a build in flight when a drop comes is answered, never kept
    const inflight = PC.cachedOutfitIndex(acc + "x", build, now);
    PC.dropOutfitIndex(acc + "x");
    const f = await inflight;
    const g = await PC.cachedOutfitIndex(acc + "x", build, now);
    check("L the cache: two reads share one build; kept (any case of the id); dropped → built again; the TTL → built again; a build in flight at a drop is not kept", [a, b, c, d, e, f, g], [1, 1, 1, 2, 3, 4, 5]);
  }

  // the wiring
  const lk = src("src/lib/wardrobeLinks.ts");
  const fo = (src("src/app/api/wardrobe/from-outputs/route.ts") + src("src/lib/wardrobeFromOutputsServer.ts")) /* RD2a repin: the deps moved to the server module */;
  const ao = src("src/components/library/AllOutfits.tsx");
  const sql = src("supabase/phase-rd1l-wardrobe-made-from.sql");
  const bf = src("scripts/wardrobe-made-from-backfill.mts");
  const pk = src("package.json");
  const wcl = lk.slice(lk.indexOf("export async function writeCharacterLinks"), lk.indexOf("// ── her folders"));
  // RD1p repin: a link write never drops the index (pairs only); Save to Library ADDS its pairs (drops only when a copy's
  // raws are unknown); the SQL = uuid[] + made_from_checked, NO foreign key, a GIN index
  check("L the wiring (RD1p): no link write drops the index; Save to Library writes made_from and adds its pairs to the cache; All outfits passes the unlinked; the SQL file (header, idempotent, uuid[] + checked, no foreign key, GIN); the backfill dry-run by default, its npm script", [
    (wcl.match(/dropOutfitIndex/g) ?? []).length,
    /addOutfitPairs\(user\.id, pairs\);\s*await writeMadeFrom\(admin, user\.id, rows\);/.test(fo) && /if \(out\.items\.some\(\(it\) => !told\.has\(it\.id\.toLowerCase\(\)\)\)\) dropOutfitIndex\(user\.id\);/.test(fo),
    /allOutfitsOf\(items, idx, unlinked\)/.test(ao) && /unlinked: new Set\(r\.unlinked/.test(ao),
    /FOR DANIEL TO REVIEW AND RUN/.test(sql) && /^begin;$/m.test(sql) && /^commit;$/m.test(sql),
    /add column if not exists made_from uuid\[\] not null default '\{\}';/.test(sql) && /add column if not exists made_from_checked boolean not null default false;/.test(sql) && !/\breferences\s+public\.|add constraint/i.test(sql.replace(/^--.*$/gm, "")),
    /create index if not exists wardrobe_items_made_from_gin on public\.wardrobe_items using gin \(made_from\);/.test(sql),
    /const apply = args\.includes\("--apply"\);/.test(bf) && /if \(!apply\) \{\s*console\.log\(`DRY/.test(bf) && /S\.writeMadeFrom\(admin, acc, rows\)/.test(bf),
    /"made-from:backfill": "tsx scripts\/wardrobe-made-from-backfill\.mts"/.test(pk),
  ], [0, true, true, true, true, true, true, true]);
}

// ── M ──
section("M RD1o: Assign to several models at once; a picture she already has stays put (no duplicate); the follower; one Undo");
{
  const A = await import("@/lib/wardrobeAllOutfits");
  const C = (n: number) => `${B}/wardrobe/${ME}/outfit/studio-${String(n).padStart(16, "0")}.png`;
  const THIRD = "44444444-4444-4444-8444-444444444444";
  type K = { id: string; url: string; kind: "outfit"; characters?: string[]; paths?: Record<string, string> };
  const k = (n: number, o: Partial<K> = {}): K => ({ id: id(n), url: rawUrl(n), kind: "outfit", characters: Object.keys(o.paths ?? {}), ...o });
  const lib: K[] = [
    k(1, { url: C(1), paths: { [HER]: "clean" } }), // a Clean outfit of hers (pair 1 ↔ 2)
    k(2, { paths: { [HER]: "raw" } }), // its raw, in her Raw
    k(3, { paths: { [OTHER]: "raw" } }), // a plain raw of OTHER's
    k(4, { paths: { [HER]: "raw/gym" } }), // a raw she holds in a folder under Raw
    k(5, { url: C(5) }), // an unassigned Studio copy (pair 5 ↔ 6)
    k(6, { paths: { [OTHER]: "raw/beach" } }), // its raw, in OTHER's Raw folder
    k(7, { url: C(7), paths: { [HER]: "clean/gym" } }), // a Clean outfit she holds in a Clean folder
    k(8, { paths: { [HER]: "raw", [OTHER]: "raw/done" } }), // Done by OTHER's link, still in HER Raw (no outfit extracted)
  ];
  const pairs = [{ clean: id(1), raw: id(2) }, { clean: id(5), raw: id(6) }];
  const who = (c: string) => ({ [HER]: "her", [OTHER]: "other", [THIRD]: "third" })[c] ?? c;
  const num = (x: string) => Number(x.slice(-2));
  const flat = (ws: readonly { character: string; path: string; ids: string[] }[]) => ws.map((w) => `${who(w.character)} ${w.path} ${w.ids.map(num).sort((a, b) => a - b).join(",")}`).sort();

  const many = A.assignPlanOf([id(1), id(3), id(5)], lib as never, pairs, [{ character: HER }, { character: OTHER, cleanPath: "clean/gym" }, { character: THIRD, cleanPath: "" }]);
  // RD1p repin: the raws follow to the Done of each model RECEIVING the outfit (HER already holds 1 → its raw 2 stays in her Raw)
  check("M the multi-model plan: one plan for three models, each with her own Clean folder (none → her clean); the raws follow to the Done of each model receiving the outfit (RD1p: only those)", flat(many.writes), [
    "her clean 5",
    "her raw 3",
    "her raw/done 6",
    "other clean/gym 1,5",
    "other raw/done 2,6",
    "third clean 1,5",
    "third raw 3",
    "third raw/done 2,6",
  ].sort());
  check("M …its numbers: 3 pictures assigned (2 clean, 1 raw), 2 raw photos to Done, 2 (picture, model) already there (1 with her, 3 with OTHER)", many.n, { clean: 2, raw: 1, done: 0, toDone: 2, toClean: 0, assigned: 3, already: 2 });
  check("M the toast's words (Adam's example) and the button's", [
    M.LIB_COPY.assigned(5, ["Isa", "Elena"], 2),
    M.LIB_COPY.assigned(1, ["Isa"], 0),
    M.LIB_COPY.assigned(3, ["Isa", "Elena", "Anna"], 1),
    [0, 1, 2].map(M.LIB_COPY.assignGo),
    M.LIB_COPY.assignHasAll,
    M.LIB_COPY.assignHasSome(2, 5),
  ], [
    "Assigned 5 outfits to Isa and Elena · 2 already there",
    "Assigned 1 outfit to Isa",
    // RD4 repin (2026-12-07): a toast names at most 2 models, then « +N models » (modelListModel.namesShort)
    "Assigned 3 outfits to Isa, Elena +1 model · 1 already there",
    ["Assign", "Assign to 1 model", "Assign to 2 models"],
    "Already has all of them",
    "has 2 of 5",
  ]);
  check("M a model given twice counts once (the first Clean folder kept); the old one-model call is the same plan", [
    flat(A.assignPlanOf([id(5)], lib as never, pairs, [{ character: THIRD, cleanPath: "clean/x" }, { character: THIRD.toUpperCase() }]).writes),
    JSON.stringify(A.assignPlanOf([id(5)], lib as never, pairs, THIRD, "clean/x")) === JSON.stringify(A.assignPlanOf([id(5)], lib as never, pairs, [{ character: THIRD, cleanPath: "clean/x" }])),
  ], [["third clean/x 5", "third raw/done 6"].sort(), true]);

  // already held → not moved, counted
  const p4 = A.assignPlanOf([id(4)], lib as never, pairs, HER);
  const p7 = A.assignPlanOf([id(7)], lib as never, pairs, HER, "clean");
  const p8 = A.assignPlanOf([id(8)], lib as never, pairs, HER);
  const p7b = A.assignPlanOf([id(7), id(4)], lib as never, pairs, [{ character: HER }, { character: OTHER }]);
  check("M a picture she already holds stays put: Raw › gym not moved to Raw, Clean › gym not moved to Clean, a Done picture in her Raw not moved to Done — each counted already there", [
    [p4.writes, p4.n.already, p4.n.assigned],
    [p7.writes, p7.n.already],
    [p8.writes, p8.n.already],
  ], [[[], 1, 0], [[], 1], [[], 1]]);
  check("M …with another model checked too: only the one without it gets a link; the toast's already = 2", [flat(p7b.writes), p7b.n.already, p7b.n.assigned], [["other clean 7", "other raw 4"], 2, 2]);
  check("M heldCountsOf: how many of the selected pictures each model holds (any folder) — the menu's has 2 of 5 / all of them", [...A.heldCountsOf([id(1), id(3), id(4), id(7), id(99)], lib as never).entries()].map(([c, n]) => `${who(c)} ${n}`).sort(), ["her 3", "other 1"]);

  // the follower rule still moves
  const pf = A.assignPlanOf([id(1)], lib as never, pairs, OTHER);
  const pr = A.assignPlanOf([id(2)], lib as never, pairs, HER);
  // RD1p repin: an assign never moves a model's raw unless she RECEIVES its outfit (the every-model Done is Save to Library's)
  check("M the follower (RD1p): an outfit assigned to OTHER → its raw to OTHER's Done only (HER Raw link stays — she is not a target); an extracted raw she holds in Raw stays where it is (already there, nothing moved — the user's Undo is respected)", [flat(pf.writes), flat(pr.writes), pr.n], [
    ["other clean 1", "other raw/done 2"],
    [],
    { clean: 0, raw: 0, done: 0, toDone: 0, toClean: 0, assigned: 0, already: 1 },
  ]);
  check("M …a raw she holds anywhere but Raw is never pulled by the follower (her Clean or Raw › Done kept)", [
    flat(A.assignPlanOf([id(5)], [...lib.filter((x) => x.id !== id(6)), k(6, { paths: { [HER]: "clean" } })] as never, pairs, HER).writes),
    flat(A.assignPlanOf([id(5)], [...lib.filter((x) => x.id !== id(6)), k(6, { paths: { [HER]: "raw/done/old" } })] as never, pairs, HER).writes),
  ], [["her clean 5"], ["her clean 5"]]);

  // one Undo for every model
  const after = A.applyLinkSets(lib, many.writes);
  const u = A.undoPlanOf(many.before);
  const back = A.applyLinkSets(after, u.restore, u.unlink);
  const links = (xs: readonly K[]) => xs.map((x) => JSON.stringify([x.id, Object.entries(x.paths ?? {}).sort()]));
  check("M Undo across three models: every link the action changed back where it was, every link it made removed (one Undo)", [
    links(after).join() !== links(lib).join(),
    links(back),
    u.unlink.map((x) => `${who(x.character)} ${x.ids.map(num).sort((a, b) => a - b).join(",")}`).sort(),
    flat(u.restore),
  ], [true, links(lib), ["her 3,5,6", "other 1,2,5", "third 1,2,3,5,6"], ["other raw/beach 6"]]);

  // the wiring
  const ao = src("src/components/library/AllOutfits.tsx");
  const css = src("src/components/library/library.css");
  check("M the wiring: the multi-pick menu (checks, has all → checked + disabled with its tip, has some, the folder ›, the footer), one plan for every checked model, one toast, + New model checks her; the drag-select = the grids' paint (useAreaPaint) on the grid, Select mode only", [
    /role="menuitemcheckbox"/.test(ao) && /aria-disabled=\{all \|\| undefined\}/.test(ao) && /LIB_COPY\.assignHasAll/.test(ao) && /LIB_COPY\.assignHasSome\(/.test(ao),
    /data-assign-folders=/.test(ao) && /data-assign-go=/.test(ao) && /LIB_COPY\.assignGo\(nPicked\)/.test(ao),
    // RD1p repin: one SERVER plan for every checked model (assignOutfits → POST /api/wardrobe/assign)
    /assignOutfits\(\[\.\.\.sel\], targets\.map\(/.test(ao) && !/assignPlanOf\(/.test(ao) && (ao.match(/LIB_COPY\.assigned\(/g) ?? []).length === 1,
    /setPicks\(\(m\) => new Map\(m\)\.set\(c\.id, "clean"\)\);\s*setMenu\(true\);/.test(ao),
    /import \{ useAreaPaint \} from "@\/lib\/ui\/useHold";/.test(ao) && /on: active && selecting && !loading/.test(ao) && /<div className="lib-grid" \{\.\.\.paint\}>/.test(ao),
    /\.libp-asgo\{/.test(css) && /\.libp-ashas\{/.test(css),
  ], [true, true, true, true, true, true]);
}

// ── N ──
section("N RD1p: the audit — every raw stored (stored = derived), Done = raw/done, the server's Assign + CAS Undo, no Trash rows on Undo, a conflict-safe save, the cache");
{
  const A = await import("@/lib/wardrobeAllOutfits");
  const AS = await import("@/lib/wardrobeAssignServer");
  const IX = await import("@/lib/wardrobeOutfitIndexServer");
  const PC = await import("@/lib/wardrobePairsCache");
  const LK = await import("@/lib/wardrobeLinks");
  const THIRD = "44444444-4444-4444-8444-444444444444";
  const num = (x: string) => Number(x.slice(-2));

  // 1 · an extraction made from SEVERAL raws: Save to Library stores every one; stored and derived give the same answer
  {
    const RUN = "cccccccc-0000-4000-8000-000000000077";
    const st2 = stamp(EXTRACT, [P(rawUrl(1)), P(rawUrl(2)), P(rawUrl(3))]);
    const lib = [
      { id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } as Record<string, string> },
      { id: id(2), url: rawUrl(2), paths: { [OTHER]: "raw" } as Record<string, string> },
      { id: id(9), url: rawUrl(2), paths: {} as Record<string, string> }, // a second row at the same url
    ]; // rawUrl(3): no Library picture (deleted) — neither side finds it
    const m = memory([], lib.map((x) => ({ ...x, paths: { ...x.paths } })));
    const made: { id: string; madeFrom: readonly string[] }[] = [];
    const deps = { ...m.deps, stampsOf: undefined, stampsByOutput: async () => new Map<string, unknown>([[out1, st2]]), madeFrom: async (rows: readonly { id: string; madeFrom: readonly string[] }[]) => void made.push(...rows) };
    const r = await FO.fileOutputsToLibrary(deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
    const copyUrl = "error" in r ? "" : r.items[0].url;
    const base = { runs: [{ id: RUN, parent_run_id: null, stamp: st2 }], gens: { [RUN]: [out1] } };
    const libOf = (made_from: string[] | undefined, checked: boolean) => [{ id: id(50), url: copyUrl, paths: {}, ...(made_from ? { made_from, checked } : {}) }, ...lib];
    const pairsSet = async (made_from: string[] | undefined, checked: boolean) =>
      (await XF.buildOutfitIndex(indexDepsOf({ ...base, lib: libOf(made_from, checked) }), ME, [ME])).pairs.map((p) => `${num(p.clean)}>${num(p.raw)}`).sort();
    const stored = made.find((x) => x.id === id(50))?.madeFrom as string[];
    check("N 1 Save to Library stores EVERY raw of a several-raw extraction (each row at a url; the deleted one not)", [...stored].sort(), [id(1), id(2), id(9)].sort());
    check("N 1 stored and derived give the same answer (the same pairs); a stored id gone since (deleted / another account's) is ignored", [await pairsSet(stored, true), await pairsSet(undefined, false), await pairsSet([...stored, id(77), "not-a-uuid"], true)], [
      ["50>1", "50>2", "50>9"], ["50>1", "50>2", "50>9"], ["50>1", "50>2", "50>9"],
    ]);
  }

  // 3 · Done = raw/done; an assign never redoes Done after the user's Undo / Move back to Raw
  {
    const C = (n: number) => `${B}/wardrobe/${ME}/outfit/studio-${String(n).padStart(16, "0")}.png`;
    const k = (n: number, paths: Record<string, string>, url = rawUrl(n)) => ({ id: id(n), url, kind: "outfit" as const, characters: Object.keys(paths), paths });
    const pairs = [{ clean: id(1), raw: id(2) }];
    // the user put the raw back in HER Raw after Save to Library (Undo / Move back to Raw)
    const lib = [k(1, { [HER]: "clean" }, C(1)), k(2, { [HER]: "raw", [OTHER]: "raw/x" })];
    const idx = A.pairIndexOf(pairs);
    check("N 3 status = the links: an extracted raw moved back to Raw is Raw (not Done); at raw/done for any model → Done", [
      A.outfitStatusOf(lib[1] as never, idx).status,
      A.outfitStatusOf(k(2, { [HER]: "raw", [OTHER]: "raw/done" }) as never, idx).status,
      A.outfitStatusOf(k(2, { [HER]: "raw/done/old" }) as never, idx).status,
    ], ["raw", "done", "done"]);
    const p = A.assignPlanOf([id(1)], lib as never, pairs, [{ character: HER }, { character: THIRD }]);
    check("N 3 assign the outfit again (HER has it) + to THIRD: only THIRD's links (the outfit in her Clean, its raw at her Done); HER's and OTHER's raw links untouched (the user's Move back to Raw respected)", p.writes.map((w) => `${w.character === THIRD ? "third" : w.character} ${w.path} ${w.ids.map(num).join(",")}`).sort(), ["third clean 1", "third raw/done 2"]);
    const lib2 = [k(1, { [HER]: "clean" }, C(1)), k(2, { [THIRD]: "raw/a" })];
    check("N 3 the follower: the receiving model's raw in Raw (or a raw folder) moves to HER Done; one in her Clean or Done is never pulled", [
      A.assignPlanOf([id(1)], lib2 as never, pairs, THIRD).writes.map((w) => `${w.path} ${w.ids.map(num).join(",")}`),
      A.assignPlanOf([id(1)], [lib2[0], k(2, { [THIRD]: "clean/b" })] as never, pairs, THIRD).writes.map((w) => `${w.path} ${w.ids.map(num).join(",")}`),
      A.assignPlanOf([id(1)], [lib2[0], k(2, { [THIRD]: "raw/done" })] as never, pairs, THIRD).writes.map((w) => `${w.path} ${w.ids.map(num).join(",")}`),
    ], [["clean 1", "raw/done 2"], ["clean 1"], ["clean 1"]]);
  }

  // 4 · the Assign planned on the SERVER (its own current links and pairs), the compare-and-set Undo
  {
    const C = (n: number) => `${B}/wardrobe/${ME}/outfit/studio-${String(n).padStart(16, "0")}.png`;
    const urls: Record<string, string> = { [id(1)]: C(1), [id(2)]: rawUrl(2), [id(3)]: rawUrl(3) };
    const links = new Map<string, Map<string, string>>([
      [id(1), new Map([[HER, "clean"], [OTHER, "clean/old"]])], // OTHER got it AFTER the page loaded — the server sees it
      [id(2), new Map([[HER, "raw/done"]])],
      [id(3), new Map([[HER, "raw"]])],
    ]);
    const writes: string[] = [];
    let failAt = -1;
    const deps = {
      characters: async (ids: readonly string[]) => new Set(ids.filter((c) => [HER, OTHER, THIRD].includes(c))),
      items: async (ids: readonly string[]) => ids.filter((x) => urls[x]).map((x) => ({ id: x, url: urls[x], kind: "outfit" })),
      linksOf: async (ids: readonly string[]) => new Map(ids.map((x) => [x, [...(links.get(x) ?? new Map()).entries()].map(([character, path]) => ({ character, path }))])),
      pairs: async () => [{ clean: id(1), raw: id(2) }],
      link: async (ids: readonly string[], c: string, path: string) => {
        if (writes.length === failAt) throw new Error("db down");
        writes.push(`${c === THIRD ? "third" : c === OTHER ? "other" : "her"} ${path} ${ids.map(num).join(",")}`);
        for (const x of ids) links.set(x, new Map([...(links.get(x) ?? new Map()), [c, path]]));
        return { items: [] };
      },
      revert: async (groups: { character: string; to: string; from: string | null; ids: string[] }[]) => {
        const done = new Set<string>();
        for (const g of groups)
          for (const x of g.ids) {
            const l = links.get(x);
            if (l?.get(g.character) !== g.to) continue; // compare-and-set
            if (g.from === null) l.delete(g.character);
            else l.set(g.character, g.from);
            done.add(`${x}|${g.character}`);
          }
        return done;
      },
    };
    const body = AS.readAssignBody({ item_ids: [id(1).toUpperCase(), id(3)], models: [{ character_id: OTHER }, { character_id: THIRD, clean_path: "clean/gym" }] });
    const r = "ok" in body ? await AS.assignOnServer(deps, body.ok) : body;
    check("N 4 the server plans from ITS links: OTHER already holds the outfit now (already, not moved); THIRD gets it + its raw at her Done; the raw to both", [writes.sort(), "n" in r ? r.n : r], [
      ["other raw 3", "third clean/gym 1", "third raw 3", "third raw/done 2"].sort(),
      { clean: 1, raw: 1, done: 0, toDone: 1, toClean: 0, assigned: 2, already: 1 },
    ]);
    check("N 4 the answer's changes = the exact before-state (from) and what was written (to), each (picture, model) once", "changes" in r ? r.changes.map((c) => `${num(c.id)} ${c.character === THIRD ? "third" : "other"} ${c.from} → ${c.to}`).sort() : r, [
      "1 third null → clean/gym", "2 third null → raw/done", "3 other null → raw", "3 third null → raw",
    ].sort());
    // someone moves THIRD's outfit to another folder before the Undo
    links.get(id(1))!.set(THIRD, "clean/beach");
    const u = "changes" in r ? await AS.undoAssignOnServer(deps, r.changes) : null;
    check("N 4 the Undo is compare-and-set: every link still as the assign wrote it goes back (removed: it had none); the one changed since stays (counted skipped)", [
      u && { reverted: u.reverted, skipped: u.skipped },
      [...links.entries()].map(([x, l]) => `${num(x)}: ${[...l.entries()].map(([c, p]) => `${c === THIRD ? "third" : c === OTHER ? "other" : "her"}=${p}`).sort().join(" ")}`),
    ], [{ reverted: 3, skipped: 1 }, ["1: her=clean other=clean/old third=clean/beach", "2: her=raw/done", "3: her=raw"]]);
    failAt = 1;
    writes.length = 0;
    let partial: unknown = null;
    await AS.assignOnServer(deps, { picks: [id(3)], targets: [{ character: OTHER }, { character: THIRD }] }).catch((e) => (partial = e));
    check("N 4 a write failing part-way → AssignPartial with the changes written before it (Undo can revert them)", partial instanceof AS.AssignPartial ? (partial as InstanceType<typeof AS.AssignPartial>).changes.map((c) => `${num(c.id)} ${c.to}`) : partial, ["3 raw"]);
    check("N 4 the bodies: ids lowercased, each model once, her Clean folder (none → clean; not under Clean → 400); a non-UUID → 404; the Undo's changes read back", [
      AS.readAssignBody({ item_ids: [id(1)], models: [{ character_id: HER }, { character_id: HER.toUpperCase(), clean_path: "clean/x" }] }),
      AS.readAssignBody({ item_ids: [id(1)], models: [{ character_id: HER, clean_path: "raw/x" }] }),
      AS.readAssignBody({ item_ids: ["nope"], models: [{ character_id: HER }] }),
      AS.readUndoBody({ changes: [{ id: id(1).toUpperCase(), character: HER, from: null, to: "clean" }, { id: id(2), character: HER, from: "raw", to: "raw/done" }] }),
      AS.readUndoBody({ changes: [{ id: id(1), character: HER, from: "nowhere", to: "clean" }] }),
    ], [
      { ok: { picks: [id(1)], targets: [{ character: HER, cleanPath: "clean" }] } },
      { error: AS.ASSIGN_ERR.badPath, status: 400 },
      { error: AS.ASSIGN_ERR.item, status: 404 },
      { ok: [{ id: id(1), character: HER, from: null, to: "clean" }, { id: id(2), character: HER, from: "raw", to: "raw/done" }] },
      { error: AS.ASSIGN_ERR.badUndo, status: 400 },
    ]);
  }

  // 6 · the Undo's revert path writes NO Trash row (casRevertLinks: compare-and-set in the database, no keepInTrash)
  {
    type Row = Record<string, unknown>;
    const tables: Record<string, Row[]> = {
      wardrobe_character_items: [
        { item_id: id(1), character_id: HER, user_id: ME, path: "clean" },
        { item_id: id(2), character_id: HER, user_id: ME, path: "raw/done" },
        { item_id: id(3), character_id: HER, user_id: ME, path: "clean/moved" },
        { item_id: id(1), character_id: HER, user_id: OTHER, path: "clean" },
      ],
      trash_items: [],
    };
    const from = (t: string) => {
      const st: { op: "delete" | "update" | "insert" | null; v: Row | null; f: ((r: Row) => boolean)[] } = { op: null, v: null, f: [] };
      const q: Record<string, unknown> = {
        delete: () => ((st.op = "delete"), q),
        update: (v: Row) => ((st.op = "update"), (st.v = v), q),
        insert: (v: Row) => ((st.op = "insert"), (st.v = v), q),
        eq: (c: string, v: unknown) => (st.f.push((r) => r[c] === v), q),
        in: (c: string, vs: unknown[]) => (st.f.push((r) => vs.includes(r[c])), q),
        select: () => q,
        then: (res: (v: unknown) => unknown) => {
          const rows = tables[t] ?? (tables[t] = []);
          if (st.op === "insert") rows.push(st.v as Row);
          const hit = rows.filter((r) => st.f.every((f) => f(r)));
          if (st.op === "delete") tables[t] = rows.filter((r) => !hit.includes(r));
          if (st.op === "update") for (const r of hit) Object.assign(r, st.v);
          return Promise.resolve({ data: hit.map((r) => ({ ...r })), error: null }).then(res);
        },
      };
      return q;
    };
    const done = await LK.casRevertLinks({ from } as never, ME, [
      { character: HER, to: "clean", from: null, ids: [id(1), id(3)] },
      { character: HER, to: "raw/done", from: "raw", ids: [id(2)] },
    ]);
    const lk = src("src/lib/wardrobeLinks.ts");
    const cas = lk.slice(lk.indexOf("export async function casRevertLinks"), lk.indexOf("// ── her folders"));
    check("N 6 the Undo's revert: removed / moved back only where still as written (compare-and-set), the account's rows only — and NO Trash row written", [
      [...done].map((k2) => num(k2.split("|")[0])).sort(),
      tables.wardrobe_character_items.map((r) => `${num(String(r.item_id))} ${r.user_id === ME ? "me" : "other"} ${r.path}`),
      tables.trash_items.length,
      /keepInTrash|trashLinks|trashDelete/.test(cas),
    ], [[1, 2], ["2 me raw", "3 me clean/moved", "1 other clean"], 0, false]);
  }

  // 7 · two saves of the same output at once: the late one's insert meets the unique (user_id, url) index → "already"
  {
    const m = memory([], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
    const late = { ...m.deps, insert: undefined, insertMany: async (rows: readonly { url: string }[]) => rows.map((r) => ({ id: id(50), url: r.url, kind: "outfit", folder: "outfits", already: true })) };
    const r = await FO.fileOutputsToLibrary(late as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
    const fo = (src("src/app/api/wardrobe/from-outputs/route.ts") + src("src/lib/wardrobeFromOutputsServer.ts")) /* RD2a repin: the deps moved to the server module */;
    check("N 7 the late save answers \"already\" (no 500), its row the database's; the route's insert is conflict-safe (on conflict do nothing on (user_id, url), the late rows read back)", [
      "error" in r ? r : [r.copied, r.already, r.items[0].id, "already" in r.items[0]],
      /\.upsert\(\s*rows\.map\([\s\S]*?\{ onConflict: "user_id,url", ignoreDuplicates: true \}/.test(fo) && /const theirs = late\.length \? await rowsAt\(late\)/.test(fo) && /return \{ \.\.\.other, already: true \};/.test(fo),
    ], [[0, 1, id(50), false], true]);
  }

  // 2 · the cache holds pairs only: Save to Library adds its pairs; a picture / character deleted or put back drops it
  {
    const acc = "12121212-0000-4000-8000-000000000099";
    let builds = 0;
    const pair = (c: number, r2: number) => ({ clean: id(c), cleanUrl: "c", cleanAt: null, raw: id(r2), rawUrl: "r", by: "made_from" as const });
    const build = async () => (builds++, { pairs: [pair(1, 2)] });
    IX.addOutfitPairs(acc, [pair(5, 6)]); // nothing cached → nothing
    const a = await PC.cachedOutfitIndex(acc, build);
    IX.addOutfitPairs(acc, [pair(5, 6), pair(1, 2), pair(7, 7)]);
    const b = await PC.cachedOutfitIndex(acc, build);
    check("N 2 the cache: Save to Library's pairs ADDED in place (no rebuild; a pair once; never a picture with itself); nothing cached → nothing", [builds, a.pairs.length, b.pairs.map((p) => `${num(p.clean)}>${num(p.raw)}`)], [1, 1, ["1>2", "5>6"]]);
    const lk = src("src/lib/wardrobeLinks.ts");
    const ts = src("src/lib/trash/store.ts");
    const ws = src("src/lib/wardrobeServer.ts");
    const xr = src("src/app/api/wardrobe/extracted-from/route.ts");
    const ix = src("src/lib/wardrobeOutfitIndexServer.ts");
    check("N 2 the wiring: no link write drops the index; the Trash (a picture / a character deleted, anything put back) and a plain delete drop it; the unlinked read FRESH beside the cached pairs, each Trash row read narrow (an unlink's links table only; a character's table names, then its links)", [
      /dropOutfitIndex/.test(lk),
      /OUTFIT_KINDS: ReadonlySet<TrashKind> = new Set<TrashKind>\(\["library_picture", "character"\]\)/.test(ts) && (ts.match(/dropOutfitIndex\(userId\)/g) ?? []).length === 3,
      /if \(data\?\.length\) dropOutfitIndex\(userId\);/.test(ws),
      /Promise\.all\(\[index\(\), readUnlinked\(admin, user\.id\)\]\)/.test(xr),
      /select\("id, t:payload->tables->0->>t, rows:payload->tables->0->rows"\)/.test(ix) && /payload->tables->\$\{i\}->rows/.test(ix) && !/tables:payload->tables"/.test(ix),
    ], [false, true, true, true, true]);
  }

  // 8 · All outfits: a filter drops the selected pictures it hides; the multi-pick's unticked rows show an empty box
  {
    const ao = src("src/components/library/AllOutfits.tsx");
    const css = src("src/components/library/library.css");
    check("N 8 the UI: a model filter / Unassigned drop the hidden selected pictures; Undo = the server's compare-and-set (skipped counted in the toast), the page reads again after both; the empty check box", [
      /const applyFilter = \(next: OutfitFilter\) => \{[\s\S]*?tabEntriesOf\(entries, tab, next\)[\s\S]*?setSel\(new Set\(\[\.\.\.sel\]\.filter\(\(id\) => on\.has\(id\)\)\)\)/.test(ao) && /onClick=\{\(\) => applyFilter\(\{ \.\.\.filter, unassigned: !filter\.unassigned \}\)\}/.test(ao) && /applyFilter\(\{ \.\.\.filter, models \}\)/.test(ao),
      /undoAssignedOutfits\(changes\)/.test(ao) && /r\.skipped \? UNDO_SKIPPED\(r\.skipped\)/.test(ao) && (ao.match(/reread\(\);/g) ?? []).length === 2 && !/linkWardrobeItems/.test(ao),
      /\.libp-asmenu \.row\[role="menuitemcheckbox"\] \.st\{[^}]*border:1\.5px solid/.test(css) && /\.libp-asmenu \.row\[role="menuitemcheckbox"\]\.on \.st\{/.test(css),
    ], [true, true, true]);
  }
}

// ── O · RI1: the agency's intake raws ───────────────────────────────────────────────────────────────────────────────
section("O RI1: intake raws in All outfits");
{
  const A = await import("@/lib/wardrobeAllOutfits");
  const base = storageBase();
  const acc = "11111111-2222-4333-8444-555555555555";
  const raw = (h: string, ext = "jpg") => `${base}/wardrobe/${acc}/outfit/raw-${h}.${ext}`;
  check("O 1 isRawIntakeUrl: …/outfit/raw-<16 hex>.<ext> only (a query kept off; not a Studio copy, not 15 / 17 hex, not another folder)", [
    A.isRawIntakeUrl(raw("0123456789abcdef")), A.isRawIntakeUrl(`${raw("0123456789abcdef", "webp")}?w=400`), A.isRawIntakeUrl(raw("0123456789ABCDEF", "png")),
    A.isRawIntakeUrl(raw("0123456789abcde")), A.isRawIntakeUrl(raw("0123456789abcdef0")), A.isRawIntakeUrl(`${base}/wardrobe/${acc}/misc/raw-0123456789abcdef.jpg`),
    A.isRawIntakeUrl(`${base}/wardrobe/${acc}/outfit/studio-0123456789abcdef.jpg`), A.isStudioCopyUrl(raw("0123456789abcdef")),
    A.isRawIntakeUrl(`${base}/wardrobe/${acc}/outfit/1730-raw-0123456789abcdef.jpg`),
  ], [true, true, true, false, false, false, false, false, false]);
  const it = (n: number, o: Record<string, unknown> = {}) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, kind: "outfit", url: raw(`000000000000000${n}`), tags: [], characters: [], paths: {}, ...o });
  check("O 2 isOutfitItem: an unlinked intake raw counts (rule 2b); a plain upload never linked still does not", [
    A.isOutfitItem(it(1) as never), A.isOutfitItem(it(2, { url: `${base}/wardrobe/${acc}/outfit/1730-ab12.jpg` }) as never),
  ], [true, false]);
  const idx = A.pairIndexOf([]);
  check("O 3 the status: unlinked → Raw · Unassigned (not Clean like a Studio copy); linked → the links (raw/done → Done, clean → Clean)", [
    A.outfitStatusOf(it(1) as never, idx),
    A.outfitStatusOf(it(1, { characters: ["c1"], paths: { c1: "raw/done" } }) as never, idx),
    A.outfitStatusOf(it(1, { characters: ["c1"], paths: { c1: "clean" } }) as never, idx),
  ], [{ status: "raw", unassigned: true }, { status: "done", unassigned: false }, { status: "clean", unassigned: false }]);
  const entries = A.allOutfitsOf([it(1), it(1), it(3), it(4, { url: `${base}/wardrobe/${acc}/outfit/plain.jpg` })] as never, idx);
  check("O 4 allOutfitsOf: each intake raw once, on the Raw tab; Unassigned passes the Unassigned filter, not a model's", [
    entries.map((e) => [e.item.id.slice(-1), e.status, e.unassigned]),
    A.tabCountsOf(entries, { models: new Set(), unassigned: true }),
    A.tabCountsOf(entries, { models: new Set(["c1"]), unassigned: false }),
  ], [[["1", "raw", true], ["3", "raw", true]], { clean: 0, raw: 2, done: 0 }, { clean: 0, raw: 0, done: 0 }]);
}

// ── P ──
section("P RD2b: Clean outfits — the selection, the button, the progress line, the words, the wiring");
{
  const C = await import("@/components/library/cleanBatchModel");
  const st: Record<string, "queued" | "running" | "saving" | "done" | "failed"> = { b: "running", c: "failed", d: "done", e: "saving" };
  const raw = new Set(["a", "b", "c", "d", "e"]);
  const el = C.cleanEligibleOf(["a", "b", "c", "d", "e", "x"], (id) => raw.has(id), (id) => st[id]);
  check("P 1 eligible: Raw photos not being cleaned (failed and done may go again), order kept; the others counted", el, { ids: ["a", "c", "d"], cleaning: 2, notRaw: 1 });
  check("P 2 the button: hidden with no Raw photo; off when all are cleaning; off over 100 (« 100 at a time »); on with its count and what is left out", [
    C.cleanButtonOf({ ids: [], cleaning: 0, notRaw: 3 }).show,
    C.cleanButtonOf({ ids: [], cleaning: 2, notRaw: 0 }).off,
    (() => { const b = C.cleanButtonOf({ ids: Array.from({ length: 101 }, (_, i) => `i${i}`), cleaning: 0, notRaw: 0 }); return [b.off, b.tip.startsWith("100 at a time")]; })(),
    (() => { const b = C.cleanButtonOf(el); return [b.show, b.off, b.n, /2 already cleaning are left out · 1 not in Raw is left out/.test(b.tip)]; })(),
    C.CLEAN_WORDS.button(3),
  ], [false, true, [true, true], [true, false, 3, true], "Clean outfits (3)"]);
  check("P 3 the progress line: only the running batches, summed; none → null", [
    C.cleanProgressOf([
      { batch_id: "1", total: 12, done: 5, failed: 1, created_at: "" },
      { batch_id: "2", total: 3, done: 2, failed: 1, created_at: "" },
    ])?.text,
    C.cleanProgressOf([{ batch_id: "2", total: 3, done: 2, failed: 1, created_at: "" }]),
    C.cleanProgressOf([{ batch_id: "3", total: 4, done: 0, failed: 0, created_at: "" }])?.text,
  ], ["Cleaning · 5/12 done · 1 failed", null, "Cleaning · 0/4 done"]);
  const it = (item_id: string, state: "queued" | "running" | "saving" | "done" | "failed", batch_id: string) => ({ item_id, state, batch_id, run_id: null });
  const states = C.cleanStatesOf([it("p", "failed", "1"), it("p", "queued", "2"), it("q", "failed", "1"), it("q", "done", "2"), it("r", "done", "1"), it("r", "failed", "3")]);
  check("P 4 a retried photo: the one cleaning wins, then done, then failed", [states.get("p")?.state, states.get("q")?.state, states.get("r")?.state], ["queued", "done", "done"]);
  check("P 5 newly settled: a photo seen before that turned done / failed; one first seen done is not new", C.newlySettled(new Map([["a", "running"], ["b", "saving"], ["c", "done"]]), [it("a", "done", "1"), it("b", "failed", "1"), it("c", "done", "1"), it("z", "done", "1")]), { done: ["a"], failed: ["b"] });
  check("P 6 the price words", [C.priceLineOf({ count: 12, unit_usd: 0.04, total_usd: 0.48 }), C.usd(0.07), C.usd(0.035), C.usd(1.2), C.CLEAN_WORDS.go(12, "$0.48"), C.CLEAN_WORDS.go(1, "$0.04")], ["12 × $0.04 = $0.48", "$0.07", "$0.035", "$1.20", "Clean 12 outfits · $0.48", "Clean 1 outfit · $0.04"]);
  check("P 7 the errors: 404 no template, 428 the key, 402 the cap, 503 the worker, else the server's words", [C.cleanErrorOf(404, "No outfit extraction template").title, C.cleanErrorOf(404, "destination not found").title, C.cleanErrorOf(428).title, C.cleanErrorOf(402).title, C.cleanErrorOf(503).title, C.cleanErrorOf(400, "item_ids: 1..100")], [
    "No outfit extraction template — make one in the Studio", "Cleaning could not start", "Your image provider key is missing — add it in Settings", "Today's spending cap is reached", "The worker is not answering — try again in a minute", { title: "Cleaning could not start", detail: "item_ids: 1..100" },
  ]);
  check("P 8 the dry run's key: the same photos in any order and engine → the same; another engine → another", [C.quoteKeyOf(["b", "a"], "m1") === C.quoteKeyOf(["a", "b"], "m1"), C.quoteKeyOf(["a"], "m1") === C.quoteKeyOf(["a"], "m2"), C.isCleaning("saving"), C.isCleaning("failed")], [true, false, true, false]);
  const ao = src("src/components/library/AllOutfits.tsx");
  const pg = src("src/components/library/LibraryPage.tsx");
  const det = src("src/components/library/LibraryDetail.tsx");
  const panel = src("src/components/library/CleanPanel.tsx");
  const cb = src("src/components/library/cleanBatch.tsx");
  const sel = src("src/components/library/LibrarySelect.tsx");
  const body = src("src/components/library/LibraryBody.tsx");
  check("P 9 the wiring: one shared poll (the page), All outfits' Raw tab + her Raw (never Done / Clean) on both bars, the badges, the detail's Clean outfit, the panel (no native dialog / select, every button tipped, Esc yields), the poll stops when nothing runs", [
    (pg.match(/useCleanBatches\(lib\)/g) ?? []).length === 1 && !/useCleanBatches\(/.test(ao) && /clean: cleaning(?:, ops: pictureOps, onMenu: \(r\) => pictureMenu\.open\(r\))? \}\)/.test(pg), // RD5a REPIN: + ops, onMenu
    /clean && tab === "raw" \? cleanEligibleOf\(/.test(ao) && /cleanButton\("bar"\)/.test(ao) && /cleanButton\("phone"\)/.test(ao) && /<CleanBadge st=\{clean\.stateOf\(it\.id\)\}/.test(ao),
    /herOpen && isRawTodoPath\(herOpen\.at\)/.test(pg) && /doneActionOf\(x, herOpen\.c\)\?\.done === true/.test(pg) && /<LibSetBar\s+body=\{body\}\s+extra=\{\s*<>\s*\{herDel\("bar"\)\}\s*\{herClean\("bar"\)\}/.test(pg) && /\{herDel\("phone"\)\}\s*\{herClean\("icon"\)\}/.test(pg) /* DN3 REPIN: Delete before Clean outfits */ && /\{extra\}/.test(sel),
    // OP10 REPIN (2026-12-08, LIB-2): the page hands the state (cleanOf) and the memoised tile draws the badge, so a Clean poll that
    // changes nothing redraws no tile
    /cleanOf: cleaning\.stateOf,\s*onRetry: cleaning\.retry,/.test(pg) && /badge=\{clean === undefined \? undefined : <CleanBadge st=\{clean\} onRetry=\{\(\) => acts\.retry\(id\)\} \/>\}/.test(body) && /clean=\{o\.cleanOf \? \(o\.cleanOf\(it\.id\) \?\? null\) : undefined\}/.test(body),
    /charFolder && done\?\.done && hand && cleanAct\(charFolder\)/.test(det) && /aoStatus === "raw" && cleanAct\(/.test(det),
    /<select\b|\b(?:window\.)?(?:alert|confirm|prompt)\(/.test(strip(panel + cb)),
    /className="rs-modal-ov libp-cbov"/.test(panel) && !/document\.querySelector\("\.vp-pop"\)/.test(panel) && /\.ch-dlg-ov, \.rs-modal-ov/.test(ao), // OC1 REPIN: no engine menu to yield to
    // OP1 REPIN (2026-12-07): the stop rule is cleanPollWait (pure) — an answer with nothing on its way stops the poll, a FAILED read never does
    // OP5b REPIN (LIB-4): the next poll waits for a visible tab (whenVisible), the same answer keeps the same object
    /const wait = cleanPollWait\(\{ answered: !!a, busy, grace: Date\.now\(\) < until\.current, failed \}\);/.test(panel) && /if \(wait !== null\)\s*timer = window\.setTimeout\(\(\) => \{\s*unwait = whenVisible\(\(\) => void loop\(\)\);/.test(panel) && /setActive\(\(old\) => \(sameActive\(old, a\) \? old : a\)\)/.test(panel) && C.CLEAN_POLL_MS === 4000 &&
      C.cleanPollWait({ answered: true, busy: false, grace: false, failed: 0 }) === null && C.cleanPollWait({ answered: true, busy: true, grace: false, failed: 0 }) === 4000 && C.cleanPollWait({ answered: true, busy: false, grace: true, failed: 0 }) === 4000 &&
      C.cleanPollWait({ answered: false, busy: true, grace: false, failed: 1 }) === 8000 && C.cleanPollWait({ answered: false, busy: true, grace: false, failed: 4 }) === 15000 && C.cleanPollWait({ answered: false, busy: false, grace: false, failed: 1 }) === null,
    /if \(my !== seq\.current\) return;/.test(panel) && /const asking = answer\?\.key !== key;/.test(panel),
    (() => { const bs = (panel + cb).split(/<(?:button|Button)\b/).slice(1).map((b) => b.slice(0, b.search(/>\s*\n|\/>/))); const real = bs.filter((b) => !b.includes("lib-menu-scrim")); return real.length > 0 && real.every((b) => b.includes("tipAttrs(")); })(),
  ], [true, true, true, true, true, false, true, true, true, true]);
  // RD2c: the Quality row
  const res = { field: "size", value: "1776*2368", options: [{ value: "864*1152", label: "1K", title: "864×1152 px", unit_usd: 0.0224 }, { value: "1776*2368", label: "2K", title: "1776×2368 px", unit_usd: 0.0344 }, { value: "2448*3264", label: "4K", title: "2448×3264 px", unit_usd: null }] };
  check("P 10 RD2c the Quality row's rules: the key changes with the pick; a pick → { its setting: value } only when the engine offers it; a choice's words; the per-engine memory key", [
    C.quoteKeyOf(["a"], "m1") === C.quoteKeyOf(["a"], "m1", null), C.quoteKeyOf(["a"], "m1", "size=864*1152") === C.quoteKeyOf(["a"], "m1"),
    C.cleanResAskOf(res, "864*1152"), C.cleanResAskOf(res, "1k"), C.cleanResAskOf(null, "864*1152"), C.cleanResAskOf(res, null),
    C.resChoiceOf(res.options[1]), C.resChoiceOf(res.options[2]), C.cleanResKeyOf("bytedance/seedream-v5.5/edit"), C.CLEAN_WORDS.quality,
  ], [true, false, { size: "864*1152" }, null, null, null, { label: "2K", price: "$0.034" }, { label: "4K", price: null }, "lib:clean-batch-res:bytedance/seedream-v5.5/edit", "Quality"]);
  // OC1 REPIN (2026-12-07): the engine picker and the Quality row are gone — the server picks the template and the engine
  check("P 11 OC1 the panel: no engine picker, no Quality row; the pair, the engines line, « ≈ $u per photo, up to $max with a retry »; the launch and a Retry send the photos and the destination only", [
    !/EnginePicker|shownRes|keepResPick|readResPick|libp-cbres/.test(panel),
    /CLEAN_WORDS\.engineLine/.test(panel) && /cleanPairNamesOf\(q\)/.test(panel) && /cleanUnitLineOf\(q\)/.test(panel),
    /const key = quoteKeyOf\(ids, null\);/.test(panel),
    // OP5b REPIN: the launch carries this press's batch id; a Retry is by reference (the failed run), never the tab's memory
    /postClean<CleanLaunch>\(\{ item_ids: \[\.\.\.ids\], destination: dest, batch_id: \(pressId\.current \?\?= crypto\.randomUUID\(\)\) \}\)/.test(panel) && /postClean<CleanLaunch>\(\{ retry_of: st\.run_id, batch_id: crypto\.randomUUID\(\) \}\)/.test(panel) && /retrying\.current\.has\(id\)/.test(panel) && !/sessionStorage|keepParams|paramsOf/.test(panel),
    C.CLEAN_WORDS.engineLine,
    C.cleanUnitLineOf({ unit_usd: 0.0316, unit_max_usd: 0.0738 }), C.cleanUnitLineOf({ unit_usd: 0.03, unit_max_usd: 0.03 }), C.cleanUnitLineOf({ unit_usd: 0.03 }),
    C.cleanPairNamesOf({ template: { id: "b", name: "Outfit · Front + back" }, templates: { front: { id: "a", name: "Outfit · Front" }, frontBack: { id: "b", name: "Outfit · Front + back" } } }),
    C.cleanPairNamesOf({ template: { id: "x", name: "Outfit" }, templates: { front: { id: "x", name: "Outfit" }, frontBack: { id: "x", name: "Outfit" } } }),
  ], [true, true, true, true, "Seedream 5.5 Edit · GPT Image 2.6 for micro shorts, micro skirts and mini dresses", "≈ $0.032 per photo, up to $0.074 with a retry", "≈ $0.03 per photo", "≈ $0.03 per photo", ["Outfit · Front", "Outfit · Front + back"], ["Outfit"]]);
  check("P 12 OC1 the badge from /active's trace: running, a retry, before the reader; done not checked; failed keeps « Failed · Retry »; OC2: done kept for review → « To check » (why on hover), on the raw and on its Clean outfit", [
    C.cleanBadgeOf({ view: "back", engine: "seedream", attempt: 1 }).text,
    C.cleanBadgeOf({ view: "front", engine: "seedream", attempt: 1 }).text,
    C.cleanBadgeOf({ view: "back", engine: "gpt", attempt: 2 }).text,
    C.cleanBadgeOf({ view: "front", engine: "seedream", attempt: 2 }).text,
    C.cleanBadgeOf({}).text,
    C.cleanBadgeOf({ view: "back" }).text,
    /st\.state === "done"/.test(cb) && /st\.checked !== false/.test(cb) && /CLEAN_WORDS\.notChecked/.test(cb),
    C.CLEAN_WORDS.failed, C.CLEAN_WORDS.retryTip("No picture: both tries with Seedream failed to generate."),
    /st\.review === true/.test(cb) && /CLEAN_WORDS\.toCheckTip\(st\.review_reason\)/.test(cb) && /data-clean-review="true"/.test(cb) && /it\.checked === false \|\| it\.review === true/.test(panel),
    C.CLEAN_WORDS.toCheck, C.CLEAN_WORDS.toCheckTip("Both tries failed the check; the first try is kept (as many issues): Garment changed."),
  ], ["Cleaning · Front + back · Seedream", "Cleaning · Front · Seedream", "Retry · GPT Image", "Retry · Seedream", "Cleaning…", "Cleaning · Front + back", true, "Failed · Retry", "No picture: both tries with Seedream failed to generate. — click to clean this photo again.",
    true, "To check", "Saved to Clean, but no try passed the check. Both tries failed the check; the first try is kept (as many issues): Garment changed. Look at this outfit."]);
}

// ── Q · RD5b ─────────────────────────────────────────────────────────────────────────────────────────────────────────
section("Q RD5b: an unassigned raw already cleaned is Done");
{
  const A = await import("@/lib/wardrobeAllOutfits");
  const C = await import("@/components/library/cleanBatchModel");
  const base = storageBase();
  const acc = "11111111-2222-4333-8444-555555555555";
  const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const intake = (n: number) => `${base}/wardrobe/${acc}/outfit/raw-${String(n).padStart(16, "0")}.jpg`;
  const copy = (n: number) => `${base}/wardrobe/${acc}/outfit/studio-${String(n).padStart(16, "0")}.png`;
  const it = (n: number, o: Record<string, unknown> = {}) => ({ id: uid(n), kind: "outfit", url: intake(n), tags: [], characters: [], paths: {}, ...o });
  // 1 = an intake raw cleaned (its outfit 11, unassigned) · 2 = an intake raw not cleaned · 3 = a raw a model holds in Raw,
  // cleaned (outfit 13 — RD1p: still Raw by its link) · 4 = one held at raw/done · 5 = unassigned Studio copy that is ALSO
  // named as a raw (never Done: a Studio copy is Clean) · 6 = an unlinked upload cleaned (outfit 16)
  const pairs = [{ clean: uid(11), raw: uid(1) }, { clean: uid(13), raw: uid(3) }, { clean: uid(15), raw: uid(5) }, { clean: uid(16), raw: uid(6) }];
  const idx = A.pairIndexOf(pairs);
  const st = (x: ReturnType<typeof it>, p?: typeof idx) => {
    const r = A.outfitStatusOf(x as never, p);
    return `${r.status}${r.unassigned ? "/u" : ""}`;
  };
  check("Q 1 the rule: unassigned + an outfit extracted → Done; unassigned, none → Raw; a Studio copy → Clean; linked → its links only (RD1p: a cleaned raw in her Raw stays Raw)", [
    st(it(1), idx), st(it(2), idx), st(it(5, { url: copy(5) }), idx), st(it(6, { url: `${base}/wardrobe/${acc}/outfit/up-6.jpg` }), idx),
    st(it(3, { characters: ["c1"], paths: { c1: "raw" } }), idx), st(it(4, { characters: ["c1"], paths: { c1: "raw/done" } }), idx), st(it(3, { characters: ["c1"], paths: { c1: "clean" } }), idx),
  ], ["done/u", "raw/u", "clean/u", "done/u", "raw", "done", "clean"]);
  check("Q 2 the pairs not read yet (no index) → Raw, as before (the page shows skeletons until they are)", [st(it(1)), st(it(1), A.pairIndexOf([]))], ["raw/u", "raw/u"]);
  const entries = A.allOutfitsOf([it(1), it(2), it(11, { url: copy(11) })] as never, idx);
  check("Q 3 allOutfitsOf passes the pairs: the cleaned intake raw on the Done tab (Unassigned filter), its outfit Clean, the other raw Raw", [
    entries.map((e) => [Number(e.item.id.slice(-2)), e.status, e.unassigned]),
    A.tabEntriesOf(entries, "raw", { models: new Set(), unassigned: true }).map((e) => Number(e.item.id.slice(-2))),
    A.tabCountsOf(entries, A.NO_FILTER),
  ], [[[1, "done", true], [2, "raw", true], [11, "clean", true]], [2], { clean: 1, raw: 1, done: 1 }]);
  const plan = A.assignPlanOf([uid(1), uid(2)], [it(1), it(2)] as never, idx, "c9");
  check("Q 4 assign: the Done (cleaned) unassigned raw goes to her raw/done, the Raw one to her raw — as their tabs say", plan.writes.map((w) => `${w.path} ${w.ids.map((x) => Number(x.slice(-2))).join(",")}`).sort(), ["raw 2", "raw/done 1"]);
  check("Q 5 the Clean panel's skip words say why (already cleaned)", C.CLEAN_SKIP_WORDS.not_raw, "Already cleaned, or not a raw photo");
}

// ── R · AS2 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
section("R AS2: a Done picture given to her brings its clean outfit(s) to her Clean (the Assign, the server, the Library's writes to her Done)");
{
  const A = await import("@/lib/wardrobeAllOutfits");
  const AS = await import("@/lib/wardrobeAssignServer");
  const THIRD = "44444444-4444-4444-8444-444444444444";
  const num = (x: string) => Number(x.slice(-2));
  const who = (c: string) => (c === HER ? "her" : c === OTHER ? "other" : c === THIRD ? "third" : c);
  const C = (n: number) => `${B}/wardrobe/${ME}/outfit/studio-${String(n).padStart(16, "0")}.png`;
  const R = (n: number) => `${B}/wardrobe/${ME}/outfit/up-${n}.jpg`;
  const I = (n: number) => `${B}/wardrobe/${ME}/outfit/raw-${String(n).padStart(16, "0")}.jpg`;
  const k = (n: number, paths: Record<string, string>, url = R(n)) => ({ id: id(n), url, kind: "outfit" as const, tags: [], characters: Object.keys(paths), paths });
  const flat = (p: { writes: { character: string; path: string; ids: string[] }[] }) => p.writes.map((w) => `${who(w.character)} ${w.path} ${w.ids.map(num).join(",")}`).sort();
  // 1 = a raw OTHER holds in her Done, its clean outfit 11 (OTHER's Clean) · 2 = a raw with two clean outfits (12, 13) ·
  // 3 = a raw with no pair (OTHER's Done) · 4 = an unassigned intake raw already cleaned (outfit 14) · 5 = a raw in OTHER's Raw
  const pairs = [{ clean: id(11), raw: id(1) }, { clean: id(12), raw: id(2) }, { clean: id(13), raw: id(2) }, { clean: id(14), raw: id(4) }];
  const lib = [
    k(1, { [OTHER]: "raw/done" }),
    k(11, { [OTHER]: "clean" }, C(11)),
    k(2, { [OTHER]: "raw/done" }),
    k(12, { [OTHER]: "clean" }, C(12)),
    k(13, {}, C(13)),
    k(3, { [OTHER]: "raw/done" }),
    k(4, {}, I(4)),
    k(14, {}, C(14)),
    k(5, { [OTHER]: "raw" }),
  ];
  const p1 = A.assignPlanOf([id(1)], lib as never, pairs, HER);
  check("R 1 the bug: a Done outfit assigned to her → her Done AND its clean outfit to her Clean; the toast counts the clean", [flat(p1), p1.n], [
    ["her clean 11", "her raw/done 1"],
    { clean: 0, raw: 0, done: 1, toDone: 0, toClean: 1, assigned: 1, already: 0 },
  ]);
  check("R 2 her Clean folder is the target's (clean/gym); two clean outfits both follow; several models at once (each her own folder)", [
    flat(A.assignPlanOf([id(1)], lib as never, pairs, HER, "clean/gym")),
    flat(A.assignPlanOf([id(2)], lib as never, pairs, HER)),
    flat(A.assignPlanOf([id(1)], lib as never, pairs, [{ character: HER, cleanPath: "clean/gym" }, { character: THIRD }])),
  ], [
    ["her clean/gym 11", "her raw/done 1"],
    ["her clean 12,13", "her raw/done 2"],
    ["her clean/gym 11", "her raw/done 1", "third clean 11", "third raw/done 1"],
  ]);
  const lib3 = [...lib.filter((x) => x.id !== id(11)), k(11, { [OTHER]: "clean", [HER]: "clean/beach" }, C(11))];
  check("R 3 a clean outfit she already holds stays where she sorted it (nothing moved; its Done still goes to her Done)", flat(A.assignPlanOf([id(1)], lib3 as never, pairs, HER)), ["her raw/done 1"]);
  const lib4 = [...lib.filter((x) => x.id !== id(1)), k(1, { [OTHER]: "raw/done", [HER]: "raw/done/old" })];
  const p4 = A.assignPlanOf([id(1)], lib4 as never, pairs, HER);
  check("R 4 she already holds the Done picture in her Done (a folder under it too) → it stays, its missing clean outfit is added (counted)", [flat(p4), p4.n.already, p4.n.toClean], [["her clean 11"], 1, 1]);
  const lib5 = [...lib.filter((x) => x.id !== id(1)), k(1, { [OTHER]: "raw/done", [HER]: "raw" })];
  check("R 5 she holds it in her Raw (not her Done) → it stays there, no clean outfit follows", flat(A.assignPlanOf([id(1)], lib5 as never, pairs, HER)), []);
  const p6 = A.assignPlanOf([id(3), id(5)], lib as never, pairs, HER);
  check("R 6 unchanged: a Done / Raw picture with no pair → only itself; a Clean pick → itself + its raw to her Done (no clean added)", [flat(p6), p6.n.toClean, flat(A.assignPlanOf([id(12)], lib as never, pairs, HER))], [
    ["her raw 5", "her raw/done 3"],
    0,
    ["her clean 12", "her raw/done 2"],
  ]);
  check("R 7 an unassigned intake raw already cleaned (Done, RD5b) → her Done + its clean outfit to her Clean", flat(A.assignPlanOf([id(4)], lib as never, pairs, HER)), ["her clean 14", "her raw/done 4"]);
  // the clean outfit 11 is ITSELF a pick that goes to her Raw (OTHER holds it in Raw — its status is Raw): the pick's own
  // path wins over the follower, in either order
  const lib8 = [...lib.filter((x) => x.id !== id(11)), k(11, { [OTHER]: "raw" }, C(11))];
  check("R 8 a pick's own path always wins over the follower, whatever the order of the picks", [
    flat(A.assignPlanOf([id(1), id(11)], lib8 as never, pairs, HER)),
    flat(A.assignPlanOf([id(11), id(1)], lib8 as never, pairs, HER)),
  ], [
    ["her raw 11", "her raw/done 1"],
    ["her raw 11", "her raw/done 1"],
  ]);
  const ch = A.changesOfPlan(p1);
  check("R 9 Undo's input: the clean link is in the changes (null → clean), beside the Done one", ch.map((c) => `${num(c.id)} ${who(c.character)} ${c.from} → ${c.to}`).sort(), ["1 her null → raw/done", "11 her null → clean"]);

  // the server: assignOnServer reads the picks' clean outfits (the pairs whose RAW is a pick) and writes them; the Undo
  // reverts them; followCleansOnServer (the links route's follow) writes only the clean outfit(s)
  {
    const urls: Record<string, string> = Object.fromEntries(lib.map((x) => [x.id, x.url]));
    const links = new Map<string, Map<string, string>>(lib.map((x) => [x.id, new Map(Object.entries(x.paths))]));
    const writes: string[] = [];
    const reads: string[][] = [];
    const deps = {
      characters: async (ids: readonly string[]) => new Set(ids.filter((c) => [HER, OTHER, THIRD].includes(c))),
      items: async (ids: readonly string[]) => {
        reads.push(ids.map((x) => String(num(x))));
        return ids.filter((x) => urls[x]).map((x) => ({ id: x, url: urls[x], kind: "outfit" }));
      },
      linksOf: async (ids: readonly string[]) => new Map(ids.map((x) => [x, [...(links.get(x) ?? new Map()).entries()].map(([character, path]) => ({ character, path }))])),
      pairs: async () => pairs,
      link: async (ids: readonly string[], c: string, path: string) => {
        writes.push(`${who(c)} ${path} ${ids.map(num).join(",")}`);
        for (const x of ids) links.set(x, new Map([...(links.get(x) ?? new Map()), [c, path]]));
        return { items: [] };
      },
      revert: async (groups: { character: string; to: string; from: string | null; ids: string[] }[]) => {
        const done = new Set<string>();
        for (const g of groups)
          for (const x of g.ids) {
            const l = links.get(x);
            if (l?.get(g.character) !== g.to) continue;
            if (g.from === null) l.delete(g.character);
            else l.set(g.character, g.from);
            done.add(`${x}|${g.character}`);
          }
        return done;
      },
    };
    const snap = () => [...links.entries()].filter(([x]) => [1, 11, 4, 14].includes(num(x))).map(([x, l]) => `${num(x)}: ${[...l.entries()].map(([c, p]) => `${who(c)}=${p}`).sort().join(" ")}`).sort();
    const before = snap();
    const r = await AS.assignOnServer(deps, { picks: [id(1), id(4)], targets: [{ character: HER, cleanPath: "clean/gym" }] });
    check("R 10 the server's Assign: the Done pick's clean outfit is read and linked to her Clean folder; the unassigned Done one too; the toast's numbers", [
      writes.slice().sort(),
      "n" in r ? r.n : r,
      "changes" in r ? r.changes.map((c) => `${num(c.id)} ${c.from} → ${c.to}`).sort() : r,
      "items" in r ? r.items.map((it) => num(it.id)).sort((a, b) => a - b) : r,
    ], [
      ["her clean/gym 11,14", "her raw/done 1,4"],
      { clean: 0, raw: 0, done: 2, toDone: 0, toClean: 2, assigned: 2, already: 0 },
      ["1 null → raw/done", "11 null → clean/gym", "14 null → clean/gym", "4 null → raw/done"],
      [1, 4, 11, 14],
    ]);
    const u = "changes" in r ? await AS.undoAssignOnServer(deps, r.changes) : null;
    check("R 11 its Undo takes the clean links back too (every link as before the assign)", [u && { reverted: u.reverted, skipped: u.skipped }, snap()], [{ reverted: 4, skipped: 0 }, before]);
    // a plain link write put 1 in HER Done (Add to / Move to / a drag onto her Done / Mark as done) → the follow
    links.get(id(1))!.set(HER, "raw/done");
    writes.length = 0;
    const f = await AS.followCleansOnServer(deps, [id(1).toUpperCase()], HER);
    const again = await AS.followCleansOnServer(deps, [id(1)], HER);
    check("R 12 followCleansOnServer: only the clean outfit is written (her \"clean\"; the Done picture not touched again); a second time → nothing", [
      writes,
      f.added,
      f.changes.map((c) => `${num(c.id)} ${who(c.character)} ${c.from} → ${c.to}`),
      f.items.map((it) => num(it.id)),
      again,
    ], [["her clean 11"], 1, ["11 her null → clean"], [11], { changes: [], items: [], added: 0 }]);
    writes.length = 0;
    const none = await AS.followCleansOnServer(deps, [id(3)], OTHER);
    check("R 13 a Done picture with no pair → nothing written", [writes, none.added], [[], 0]);
  }

  // the wiring: the links route asks for the follow only on a write to her Done with `with_clean`; the client sends it on
  // a write to her Done, never on an Undo's restore nor an upload; the Library's link writes and Mark as done show the count,
  // Mark as done's Undo reverts the clean links; the toast words
  {
    const route = src("src/app/api/wardrobe/links/route.ts");
    const wd = src("src/lib/wardrobe.ts");
    const body = src("src/components/library/LibraryBody.tsx");
    const M2 = await import("@/components/library/libraryModel");
    check("R 14 the links route: with_clean read, only for a link (on) at her Done, the follow through followCleansOnServer, the answer's clean_added / clean_changes / clean_failed", [
      /read\.ok\.on && isRawDonePath\(read\.ok\.path\)[^;]*with_clean === true/.test(route),
      /followCleansOnServer\(assignDeps\(/.test(route),
      /clean_added: follow\.added, clean_changes: follow\.changes/.test(route) && /clean_failed: true/.test(route),
    ], [true, true, true]);
    check("R 15 the client: with_clean only for a link at her Done and not `noClean`; restoreLinkPaths (an Undo) and the upload pass noClean", [
      /const withClean = on && !!path && isRawDonePath\(path\) && !opts\.noClean;/.test(wd),
      /linkWardrobeItems\(g\.ids, g\.character, true, g\.path, \{ noClean: true \}\)/.test(wd),
      /into\.path \?\? undefined,\s*\{ noClean: true \}/.test(body),
    ], [true, true, true]);
    check("R 16 the Library's writes: linkIds and Mark as done use linkWardrobeItemsFull (the count in the toast), Mark as done's Undo reverts the clean links", [
      (body.match(/await linkWardrobeItemsFull\(/g) ?? []).length,
      /if \(r\.cleanAdded\.length\) lib\.patchLinks\(\(await undoAssignedOutfits\(r\.cleanAdded\)\)\.items\);/.test(body),
      (body.match(/LIB_COPY\.cleanAdded\(r\.cleanN, c\.name\)/g) ?? []).length,
    ], [2, true, 2]);
    check("R 17 the words (English): the Assign toast's detail counts the clean outfits; the link toasts' detail", [
      M2.LIB_COPY.assignedDetail({ clean: 0, raw: 0, done: 1, toDone: 0, toClean: 1 }),
      M2.LIB_COPY.assignedDetail({ clean: 0, raw: 0, done: 2, toDone: 0, toClean: 3 }),
      M2.LIB_COPY.cleanAdded(1, "Anna"),
      M2.LIB_COPY.cleanAdded(2, "Anna"),
    ], ["1 done · its clean outfit added to Clean", "2 done · 3 clean outfits added to Clean", "Its clean outfit also added to Anna's Clean", "2 clean outfits also added to Anna's Clean"]);
  }
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
