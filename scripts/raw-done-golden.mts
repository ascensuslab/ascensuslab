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
const route = src("src/app/api/wardrobe/from-outputs/route.ts");
check("G the route: the runs, the pictures and the links read for the account only", [
  /from\("generations"\)\.select\("id, params"\)\.eq\("user_id", user\.id\)/.test(route),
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
function xdeps(o: { raw?: { id: string; url: string } | null; uses?: string[]; runs: { id: string; parent_run_id: string | null; stamp: unknown }[]; gens: Record<string, string[]>; lib: { id: string; url: string; created_at?: string; paths: Record<string, string> }[] }) {
  const calls: string[] = [];
  const deps = {
    item: async (x: string) => (o.raw && o.raw.id === x ? o.raw : null),
    linksOf: async (xs: readonly string[]) => new Map(xs.map((x) => [x, Object.entries(o.lib.find((i) => i.id === x)?.paths ?? {}).map(([character, path]) => ({ character, path }))])),
    runsUsing: async () => o.uses ?? [],
    runs: async (xs: readonly string[]) => (calls.push(`runs ${xs.length}`), o.runs.filter((r) => xs.includes(r.id))),
    childRuns: async (xs: readonly string[]) => o.runs.filter((r) => r.parent_run_id && xs.includes(r.parent_run_id)).map((r) => r.id),
    outputsOf: async (xs: readonly string[]) => xs.flatMap((x) => o.gens[x] ?? []),
    itemsOfUrls: async (us: readonly string[]) => o.lib.filter((i) => us.includes(i.url)).map(({ id, url, created_at }) => ({ id, url, created_at })),
  };
  return { deps, calls };
}
{
  const copyOf = (u: string) => [...XF.outfitCopyUrlsOf([u], ME, [ME]).keys()][0];
  const o1 = `${B}/generations/${ME}/r1/output_0.png`;
  const o2 = `${B}/generations/${ME}/r2/output_0.png`;
  const oPlain = `${B}/generations/${ME}/r3/output_0.png`;
  const x = xdeps({
    raw: { id: id(40), url: RAW },
    // the uses list the parent batch only; its tries (children) are found by childRuns
    uses: [id(81), id(83)],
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
  });
  check(
    "I findExtractedOutfits: the batch's tries' outputs → their copies in her Clean, newest first; the plain try's → not",
    await XF.findExtractedOutfits(x.deps as never, ME, [ME], id(40)),
    [
      { id: id(97), url: copyOf(o2), character: HER, path: "clean/beach" },
      { id: id(96), url: copyOf(o1), character: HER, path: "clean" },
    ],
  );
  check("I findExtractedOutfits: not the account's picture → null; no run → []", [await XF.findExtractedOutfits(x.deps as never, ME, [ME], id(39)), await XF.findExtractedOutfits(xdeps({ raw: { id: id(40), url: RAW }, runs: [], gens: {}, lib: [{ id: id(40), url: RAW, paths: { [HER]: "raw/done" } }] }).deps as never, ME, [ME], id(40))], [null, []]);
  // another account's ids: the same outputs read under OTHER name other copies (wardrobe/OTHER/…) — never ME's pictures
  check("I scoped: under another account the copies are that account's urls (none of ME's found)", await XF.findExtractedOutfits(x.deps as never, OTHER, [OTHER], id(40)), []);
}
{
  // round trip: Save to Library (E's memory) files an output → findExtractedOutfits finds that very row back
  const m = memory([stamp(EXTRACT, [P(rawUrl(1))])], [{ id: id(1), url: rawUrl(1), paths: { [HER]: "raw" } }]);
  const filed = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  const row = "error" in filed ? null : filed.items[0];
  const x = xdeps({
    raw: { id: id(1), url: rawUrl(1) },
    uses: [id(88)],
    runs: [{ id: id(88), parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(1))]) }],
    gens: { [id(88)]: [out1] },
    lib: [
      { id: id(1), url: rawUrl(1), paths: { ...m.lib[0].paths } },
      { id: row?.id ?? "", url: row?.url ?? "", created_at: "2026-12-06T10:00:00Z", paths: { [HER]: "clean" } },
    ],
  });
  check("I round trip: what Save to Library filed (raw moved to Done) is found back from the raw", [m.lib[0].paths[HER], await XF.findExtractedOutfits(x.deps as never, ME, [ME], id(1))], ["raw/done", [{ id: row?.id, url: row?.url, character: HER, path: "clean" }]]);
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
    const rt = strip(src("src/app/api/wardrobe/from-outputs/route.ts"));
    check("I RD1h the route warms after the answer (next/server after), never awaited in the response path, with thumb.ts's helper", [
      /import \{ warmDisplayVariants \} from "@\/lib\/thumb";/.test(rt),
      /after\(\(\) => warmDisplayVariants\(/.test(rt),
      /await\s+warmDisplayVariants/.test(rt),
      rt.indexOf("after(() => warmDisplayVariants(") < rt.indexOf("return NextResponse.json(out);"),
    ], [true, true, false, true]);
    const cp = src("src/components/lightbox/ComparePair.tsx");
    const css = src("src/components/lightbox/lightbox.css");
    const lp = strip(src("src/components/library/LibraryPage.tsx"));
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
  check("I the route: every read scoped to the account, the stamp read by @> on params->studio->pictures, bounded, reads only", [
    reads.length,
    scoped.length,
    /\.filter\("params->studio->pictures", "cs", JSON\.stringify\(\[\{ url \}\]\)\)/.test(xr),
    /\.limit\(EXTRACTED_RUNS_MAX\)/.test(xr),
    /\.(insert|update|upsert|delete)\(/.test(strip(xr)),
  ], [9, 9, true, true, false]); // RD1j repin: + the reverse mode's generations read (7 → 8); RD1k: + the pairs mode's copies read (8 → 9)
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
  function rdeps(o: { clean: { id: string; url: string; created_at?: string | null } | null; outputs: { url: string; runId: string | null }[]; runs: { id: string; parent_run_id: string | null; stamp: unknown }[]; lib: { id: string; url: string; paths: Record<string, string> }[] }) {
    const seen: (string | null)[] = [];
    return {
      seen,
      deps: {
        item: async (x: string) => (o.clean && o.clean.id === x ? o.clean : null),
        linksOf: async (xs: readonly string[]) => new Map(xs.map((x) => [x, Object.entries(o.lib.find((i) => i.id === x)?.paths ?? {}).map(([character, path]) => ({ character, path }))])),
        runs: async (xs: readonly string[]) => o.runs.filter((r) => xs.includes(r.id)),
        itemsOfUrls: async (us: readonly string[]) => o.lib.filter((i) => us.includes(i.url)).map(({ id, url }) => ({ id, url })),
        outputsBefore: async (b: string | null) => (seen.push(b), o.outputs),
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
  check("J findRawOfOutfit: the copy → its output's run (a batch try: the parent's stamp) → the raw in her Raw › Done; generations read before the copy (+1 min)", [await XF.findRawOfOutfit(r.deps, ME, [ME], id(96)), r.seen], [[{ id: id(40), url: RAW, character: HER, path: "raw/done" }], ["2026-12-06T10:01:00.000Z"]]);
  check("J findRawOfOutfit: not the account's → null; not a copy (an upload) → [] without reading the generations; another account → []", [
    await XF.findRawOfOutfit(r.deps, ME, [ME], id(95)),
    await (async () => { const u = rdeps({ clean: { id: id(96), url: RAW }, outputs: [], runs: [], lib: [{ id: id(96), url: RAW, paths: { [HER]: "clean" } }] }); return [await XF.findRawOfOutfit(u.deps, ME, [ME], id(96)), u.seen.length]; })(),
    await XF.findRawOfOutfit(r.deps, OTHER, [OTHER], id(96)),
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
  check("J round trip: Save to Library's copy → the raw it was extracted from (now in Done)", await XF.findRawOfOutfit(rt.deps, ME, [ME], row?.id ?? ""), [{ id: id(1), url: rawUrl(1), character: HER, path: "raw/done" }]);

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
  const p3 = src("src/components/library/LibraryPage.tsx");
  const tr = src("src/app/api/studio/templates/outfit/route.ts");
  check("J the wiring: StudioPlay reads the hand-off first and applies the template by the ?template= path; the buttons carry their tips; reads only; no native dialogs", [
    /const hand = readLibraryHandoff\(window\.location\.search\);[\s\S]{0,200}handedDraft\(base, hand,[\s\S]{0,120}setWantTpl\(hand\.templateId\)[\s\S]{0,60}router\.replace\(BASE\);\s*return;/.test(sp),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.extract, say: extractTip \}\)/.test(d3),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.extractAgain, say: extractTip \}\)/.test(d3),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.useInStudio, say: HANDOFF_WORDS\.inStudioTip\(who\) \}\)/.test(d3),
    /tipAttrs\(\{ name: HANDOFF_WORDS\.seeRaw, say: HANDOFF_WORDS\.seeRawTip \}\)/.test(d3),
    /askExtracted\(rawAsks\.current, cleanId, cleanKey, fetchRawOfOutfit\)/.test(p3),
    /router\.push\(libraryStudioHref\(/.test(p3),
    /\.eq\("user_id", user\.id\)/.test(tr) && !/\.(insert|update|upsert|delete)\(/.test(strip(tr)),
    [d3, p3, tr].some((t) => /\b(?:window\.)?(?:alert|confirm|prompt)\(/.test(strip(t))),
    /\/runs|generate|runDefinition/i.test(strip(p3).replace(/Generate —|press Generate/g, "")),
  ], [true, true, true, true, true, true, true, true, false, false]);
}

// ── K ──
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
    k(6), // unassigned upload → Raw
    k(7, { kind: "background" }), // a background with no link → not an outfit
    k(8, { kind: "background", paths: { [OTHER]: "clean/gym" } }), // linked → an outfit (Clean)
    k(9, { kind: "misc", tags: ["Outfit"] }), // tagged outfit → in
    k(10, { paths: { [HER]: "raw", [OTHER]: "raw/gym" } }), // a raw two models hold, its outfit extracted (pair 5 ↔ 10)
  ];
  const pairs = [{ clean: id(1), raw: id(2) }, { clean: id(5), raw: id(10) }];
  const idx = A.pairIndexOf(pairs);
  const st = (n: number) => {
    const r = A.outfitStatusOf(lib.find((x) => x.id === id(n)) as never, idx);
    return `${r.status}${r.unassigned ? "/u" : ""}`;
  };
  check("K the status rule: Clean (a clean link) · Done (raw/done, or an outfit extracted) · Raw; unassigned: a studio copy Clean, else Raw", [1, 2, 3, 4, 5, 6, 8, 9, 10].map(st), ["clean", "done", "done", "raw", "clean/u", "raw/u", "clean", "raw/u", "done"]);
  const all = A.allOutfitsOf(lib as never, idx);
  check("K which pictures: every linked one + unassigned outfit-looking ones (kind outfit, a studio copy, an outfit tag); a lone background out; each once", all.map((e) => Number(e.item.id.slice(-2))), [1, 2, 3, 4, 5, 6, 8, 9, 10]);
  check("K the tab counts, and the filters (a model, several, Unassigned)", [
    A.tabCountsOf(all, A.NO_FILTER),
    A.tabCountsOf(all, { models: new Set([OTHER]), unassigned: false }),
    A.tabEntriesOf(all, "raw", { models: new Set(), unassigned: true }).map((e) => Number(e.item.id.slice(-2))),
    A.tabEntriesOf(all, "done", { models: new Set([HER, OTHER]), unassigned: false }).map((e) => Number(e.item.id.slice(-2))),
  ], [{ clean: 3, raw: 3, done: 3 }, { clean: 1, raw: 1, done: 1 }, [6, 9], [2, 3, 10]]);
  check("K isStudioCopyUrl: a Save to Library copy name only", [A.isStudioCopyUrl(C(1)), A.isStudioCopyUrl(rawUrl(1)), A.isStudioCopyUrl(`${C(1)}?w=200`)], [true, false, true]);

  // Assign
  const plan1 = A.assignPlanOf([id(1)], lib as never, pairs, OTHER, "clean/gym");
  check("K assign a Clean to another model: it → her clean/gym; its raw follows to HER raw/done (added) and moves to Done for every model holding it in Raw", plan1.writes, [
    { character: OTHER, path: "clean/gym", ids: [id(1)] },
    { character: OTHER, path: "raw/done", ids: [id(2)] },
    { character: HER, path: "raw/done", ids: [id(2)] },
  ]);
  check("K …and what each link was (Undo's input)", plan1.before, [
    { id: id(1), character: OTHER, path: null },
    { id: id(2), character: OTHER, path: null },
    { id: id(2), character: HER, path: "raw" },
  ]);
  check("K assign a Raw: → her raw; an unassigned upload → raw", [A.assignPlanOf([id(4)], lib as never, pairs, HER).writes, A.assignPlanOf([id(6)], lib as never, pairs, HER).writes], [
    [{ character: HER, path: "raw", ids: [id(4)] }],
    [{ character: HER, path: "raw", ids: [id(6)] }],
  ]);
  const third = "44444444-4444-4444-8444-444444444444";
  const plan2 = A.assignPlanOf([id(10)], lib as never, pairs, third);
  check("K assign a raw whose outfit is extracted: → raw/done for her, AND Done for every model that holds it in Raw (done-for-every-model)", plan2.writes, [
    { character: third, path: "raw/done", ids: [id(10)] },
    { character: HER, path: "raw/done", ids: [id(10)] },
    { character: OTHER, path: "raw/done", ids: [id(10)] },
  ]);
  check("K the toast's numbers (a raw moved for two models = 1 picture); a link already there is not written again", [plan2.n, A.assignPlanOf([id(3)], lib as never, pairs, HER).writes], [{ clean: 0, raw: 0, done: 1, toDone: 1 }, []]);
  check("K a raw that follows never pulls a Clean link of hers back to Raw", A.assignPlanOf([id(5)], [...lib.filter((x) => x.id !== id(10)), k(10, { paths: { [HER]: "clean" } })] as never, pairs, HER).writes, [{ character: HER, path: "clean", ids: [id(5)] }]);

  // Undo restores the previous links exactly
  const after = A.applyLinkSets(lib, plan1.writes);
  const u = A.undoPlanOf(plan1.before);
  const back = A.applyLinkSets(after, u.restore, u.unlink);
  const linksOfAll = (xs: readonly K[]) => xs.map((x) => [x.id, [...(x.characters ?? [])].sort(), x.paths ?? {}]);
  check("K Undo: the moved links back where they were, the new ones removed — the links as before", [u, linksOfAll(back.filter((x) => [id(1), id(2)].includes(x.id))).map((r) => JSON.stringify(r))], [
    { restore: [{ character: HER, path: "raw", ids: [id(2)] }], unlink: [{ character: OTHER, ids: [id(1), id(2)] }] },
    [JSON.stringify([id(1), [HER], { [HER]: "clean" }]), JSON.stringify([id(2), [HER], { [HER]: "raw" }])],
  ]);
  check("K applyLinkSets did the assign (the view after it)", [after.find((x) => x.id === id(2))?.paths, after.find((x) => x.id === id(1))?.paths], [{ [HER]: "raw/done", [OTHER]: "raw/done" }, { [HER]: "clean", [OTHER]: "clean/gym" }]);

  // the batch pairs: one pass for every copy, each output hashed once
  const copyOf = (u2: string) => [...XF.outfitCopyUrlsOf([u2], ME, [ME]).keys()][0];
  const o1 = `${B}/generations/${ME}/k1/output_0.png`;
  const o2 = `${B}/generations/${ME}/k2/output_0.png`;
  const reads: string[] = [];
  const pdeps = {
    copies: async () => (reads.push("copies"), [{ id: id(61), url: copyOf(o1) }, { id: id(62), url: copyOf(o2) }, { id: id(63), url: rawUrl(63) }]),
    outputsBefore: async (b: string | null) => (reads.push(`outputs ${b}`), [{ url: o1, runId: id(71) }, { url: o2, runId: id(72) }, { url: o1, runId: id(71) }]),
    runs: async (xs: readonly string[]) => (reads.push(`runs ${xs.length}`), [
      { id: id(71), parent_run_id: id(70), stamp: null },
      { id: id(72), parent_run_id: null, stamp: stamp("Anna at the beach", [P(rawUrl(42))]) },
      { id: id(70), parent_run_id: null, stamp: stamp(EXTRACT, [P(rawUrl(41))]) },
    ].filter((r) => xs.includes(r.id))),
    itemsOfUrls: async (us: readonly string[]) => (reads.push(`items ${us.length}`), [{ id: id(41), url: rawUrl(41) }].filter((x) => us.includes(x.url))),
  };
  check("K findOutfitPairs: every copy → its raw in one pass (a batch try's parent stamp; a plain try → none; not a copy → none); reads bounded: copies + outputs, runs (+ parents), the raws", [await XF.findOutfitPairs(pdeps, ME, [ME]), reads], [
    [{ clean: id(61), raw: id(41) }],
    ["copies", "outputs null", "runs 2", "runs 1", "items 1"],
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
    body.indexOf("RD1k: Library › All outfits") < body.indexOf("{tree.characters.length > 0 && <span className=\"lib-tgrp\">"),
    /\{page && \(\s*<button/.test(body),
    /fetchOutfitPairs\(\)/.test(ao) && !/fetchRawOfOutfit|fetchExtractedOutfits/.test(ao) && /invalidate\(OUTFIT_PAIRS_KEY\)/.test(ao),
    tipped > 0 && tips === tipped,
    /<select\b|\b(?:window\.)?(?:alert|confirm|prompt)\(/.test(strip(ao)),
    /from-outputs|saveOutputsToLibrary|copy\(/.test(strip(ao)),
    /useAllOutfits\(\{ lib, phone, active: allView, openId: detail\.openId, onOpen: detail\.open \}\)/.test(pg),
    /searchParams\.get\("pairs"\) === "1"/.test(xr) && /\.limit\(PAIRS_COPIES_MAX\)/.test(xr),
  ], [true, true, true, true, false, false, true, true]);
  check("K the URL: /library?folder=all-outfits opens the view; its crumb", [M.readLibraryUrl(new URLSearchParams("folder=all-outfits")).folder, M.pagePathLabels("all-outfits")], ["all-outfits", ["All outfits"]]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
