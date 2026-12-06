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
  check("E the answer: rawDone.moved with the path it had", ok?.rawDone, { moved: [{ id: id(1), from: "raw" }] });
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
check("G the core moves through the one link write (deps.link at RAW_DONE_PATH), no client of its own", [/deps\.link\(moves\.map\(\(m\) => m\.id\), characterId, RAW_DONE_PATH\)/.test(core), /@\/lib\/r2"|supabase/.test(strip(core))], [true, false]);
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

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
