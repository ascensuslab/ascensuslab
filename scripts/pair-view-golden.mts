// RD5b (2026-12-07) — the Library detail's raw ↔ clean pair block, « View larger » (the site Lightbox over the grid shown)
// and the right-click menu's keyboard anchor. Offline, free, pure + the wiring read from the source. Pins:
//   A  pairSideOf / pairBlockOf / pairTitleOf: a Clean outfit shows its raw(s), a Raw / Done photo its clean outfit(s);
//      undefined = loading (a placeholder), none → no block, ≤ 3 thumbnails then « +n »
//   B  the pictures: All outfits from the pair index (its order, one gone since left out, ids either case), a model's folder
//      from the extracted-from answer (the Library's row when it holds it, else the answer's model / path); where it lives
//   C  viewerItemsOf: the grid's order, each picture once, the display variant, a pair carried as its original (Side by
//      side) with « Compare with raw photo / clean outfit »; a video keeps the video stage; extractedLbItems for an
//      unassigned outfit (Open in Library → All outfits)
//   D  menuPointOf: the pointer on the tile kept; the keyboard's menu key (0, 0 or off the tile) → the tile's rect
//   F  RD5c: every Library side by side = the raw photo LEFT, the clean outfit RIGHT, tagged « Raw photo » / « Clean
//      outfit », from either picture (View larger on a raw or a clean, the pair thumbnail, See raw photo / See extracted
//      outfit); ⇄ Swap sides still turns it over; other sections keep « Original » left / « Output » right
//   E  the wiring: the panel's picture is a « View larger » button (tip), the pair block in the detail, the page's ONE
//      Lightbox (portal, ← → over the grid shown, the panel follows on close), the menu's row, the Lightbox's label, Esc
//                                                                     npm run pair-view:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as V from "@/components/library/pairViewModel";
import { pairIndexOf } from "@/lib/wardrobeAllOutfits";
import { storageBase } from "@/lib/brand";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
const strip = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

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
    console.log(`FAIL  ${name}\n   got:  ${g}\n   want: ${w}`);
  }
}
const section = (s: string) => console.log(`\n── ${s}`);

const S = storageBase();
const ACC = "11111111-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const url = (n: number, ext = "png") => `${S}/wardrobe/${ACC}/outfit/pic-${n}.${ext}`;
const ISA = { id: "aaaaaaaa-0000-4000-8000-000000000001", name: "Isa" };
const ELENA = { id: "aaaaaaaa-0000-4000-8000-000000000002", name: "Elena" };
const roster = [ISA, ELENA];
type It = { id: string; url: string; name: string | null; description?: string | null; characters: string[]; paths: Record<string, string>; width?: number | null; height?: number | null };
const it = (n: number, o: Partial<It> = {}): It => ({ id: id(n), url: url(n), name: null, description: `pic ${n}`, characters: [], paths: {}, ...o });
const pp = (n: number, o: Partial<V.PairPic> = {}): V.PairPic => ({ id: id(n), url: url(n), name: `pic ${n}`, where: "Unassigned", character: null, path: null, ...o });

section("A the block's rules");
{
  check("A 1 pairSideOf: Clean → its raw; Raw, Done → its clean outfit; none → none", [V.pairSideOf("clean"), V.pairSideOf("raw"), V.pairSideOf("done"), V.pairSideOf(null)], ["raw", "clean", "clean", null]);
  check("A 2 pairBlockOf: undefined = loading (the placeholder); [] = no block; 2 → both, no more; 5 → 3 then +2", [
    V.pairBlockOf(undefined),
    V.pairBlockOf([]),
    V.pairBlockOf([pp(1), pp(2)]),
    (() => {
      const b = V.pairBlockOf([1, 2, 3, 4, 5].map((n) => pp(n)));
      return b.state === "shown" ? [b.shown.map((p) => p.id.slice(-1)), b.more] : b;
    })(),
  ], [{ state: "loading" }, { state: "none" }, { state: "shown", shown: [pp(1), pp(2)], more: 0 }, [["1", "2", "3"], 2]]);
  check("A 3 the titles and the words", [V.pairTitleOf("raw", 1), V.pairTitleOf("raw", 2), V.pairTitleOf("clean", 1), V.pairTitleOf("clean", 3), V.PAIR_WORDS.more(2), V.PAIR_SHOWN], ["Raw photo", "Raw photos (2)", "Clean outfit", "Clean outfits (3)", "+2", 3]);
}

section("B the pictures");
{
  check("B 1 pairWhereOf: unassigned; her path in words; several models → the first +n", [
    V.pairWhereOf({ characters: [], paths: {} }, roster),
    V.pairWhereOf({ characters: [ISA.id], paths: { [ISA.id]: "raw/done" } }, roster),
    V.pairWhereOf({ characters: [ELENA.id, ISA.id], paths: { [ELENA.id]: "clean/gym girl", [ISA.id]: "clean" } }, roster),
  ], ["Unassigned", "Isa › Raw › Done", "Elena › Clean › gym girl +1"]);
  const idx = pairIndexOf([{ clean: id(10), raw: id(1) }, { clean: id(11), raw: id(1) }, { clean: id(12), raw: id(1) }, { clean: id(10), raw: id(2) }, { clean: id(13), raw: id(1) }]);
  const lib = [it(1), it(2, { characters: [ISA.id], paths: { [ISA.id]: "raw/done" } }), it(10, { characters: [ISA.id], paths: { [ISA.id]: "clean" } }), it(11), it(12)];
  const byId = new Map(lib.map((x) => [x.id, x]));
  check("B 2 All outfits · a Clean outfit → its raws (the index's order), each where it lives", V.pairPicsOfIndex(it(10), "clean", idx, byId, roster).map((p) => [p.id.slice(-2), p.where, p.character, p.path]), [
    ["01", "Unassigned", null, null],
    ["02", "Isa › Raw › Done", ISA.id, "raw/done"],
  ]);
  check("B 3 All outfits · a Raw photo → its outfits; one gone since (13) left out; the id's case does not matter", V.pairPicsOfIndex({ id: id(1).toUpperCase() }, "raw", idx, byId, roster).map((p) => p.id.slice(-2)), ["10", "11", "12"]);
  check("B 4 no pair, or a status with no side → []", [V.pairPicsOfIndex(it(2), "clean", idx, byId, roster), V.pairPicsOfIndex(it(1), null, idx, byId, roster)], [[], []]);
  check("B 5 a model's folder: the read running → undefined; the Library's own row when it holds it, else the answer's model and path", [
    V.pairPicsOfExtracted(undefined, "raw", byId, roster),
    V.pairPicsOfExtracted([{ id: id(2), url: url(2), character: ISA.id, path: "raw/done" }, { id: id(30), url: url(30), character: ELENA.id, path: "raw" }], "raw", byId, roster)?.map((p) => [p.id.slice(-2), p.name, p.where]),
  ], [undefined, [["02", "pic 2", "Isa › Raw › Done"], ["30", "Raw photo", "Elena › Raw"]]]);
  check("B 6 asExtracted: an unassigned picture → character \"\" and Clean", [V.asExtracted(pp(4)), V.asExtracted(pp(5, { character: ISA.id, path: "clean/x" }))], [
    { id: id(4), url: url(4), character: "", path: "clean" },
    { id: id(5), url: url(5), character: ISA.id, path: "clean/x" },
  ]);
}

section("C View larger: the Lightbox's items");
{
  const grid = [it(1, { width: 900, height: 1600 }), it(2), it(1), it(3, { url: url(3, "mp4") })];
  const items = V.viewerItemsOf(grid, (x) => (x.id === id(1) ? { side: "clean", pics: [pp(10), pp(11)] } : x.id === id(2) ? { side: "raw", pics: [] } : null));
  check("C 1 the grid's order, each picture once; the display variant for a picture, none for a video", [items.map((x) => x.key.slice(-1)), items.map((x) => !!x.display), items.map((x) => x.video), items[0].ar], [["1", "2", "3"], [true, true, false], [false, false, true], 900 / 1600]);
  check("C 2 a pair → its pictures as « Made from », the first the original (Side by side), the button's words; an empty pair → none", [
    items[0].sources.map((s) => [s.url, s.original ?? false, s.label]),
    items[0].compareLabel,
    items[1].sources.length,
    items[1].compareLabel ?? null,
  ], [[[url(10), true, "Clean outfit"], [url(11), false, "Clean outfit"]], "Compare with clean outfit", 0, null]);
  check("C 3 a Clean outfit's raw → « Compare with raw photo »", V.viewerItemsOf([it(5)], () => ({ side: "raw", pics: [pp(6)] }))[0].compareLabel, "Compare with raw photo");
  const M = await import("@/components/library/libraryModel");
  const lb = M.extractedLbItems(it(1) as never, [{ id: id(9), url: url(9), character: "", path: "clean" }], roster);
  check("C 4 extractedLbItems: an unassigned outfit — « Unassigned », Open in Library → All outfits with its detail", [lb[0].sub, lb[0].studio?.href], ["Unassigned", `/library?folder=all-outfits&open=${id(9)}`]);
}

section("F RD5c: raw photo left, clean outfit right, in every Library side by side");
{
  const L = await import("@/components/lightbox/lightboxModel");
  const M = await import("@/components/library/libraryModel");
  /** what the eye sees: [left tag, right tag] and [left url, right url] for an item, swapped or not */
  const seen = (x: import("@/components/lightbox/lightboxModel").LbItem, swapped = false) => {
    const lay = L.compareLayoutOf(x, swapped);
    const src = L.compareSourceOf(x);
    const orig = [lay.originalTag, src?.url ?? null] as const;
    const outp = [lay.outputTag, x.url] as const;
    const [l, r] = lay.flip ? [outp, orig] : [orig, outp];
    return [[l[0], r[0]], [l[1], r[1]]];
  };
  const fromRaw = V.viewerItemsOf([it(1)], () => ({ side: "clean", pics: [pp(10)] }))[0]; // a Raw / Done photo, its clean outfit
  const fromClean = V.viewerItemsOf([it(10)], () => ({ side: "raw", pics: [pp(1)] }))[0]; // a Clean outfit, its raw photo
  const viaPair = M.extractedLbItems(it(1) as never, [{ id: id(10), url: url(10), character: ISA.id, path: "clean" }], roster)[0]; // thumbnail / See extracted outfit / See raw photo
  const want = [["Raw photo", "Clean outfit"], [url(1), url(10)]];
  check("F 1 View larger from a RAW photo → Compare with clean outfit: raw left « Raw photo », clean right « Clean outfit »", seen(fromRaw), want);
  check("F 2 View larger from a CLEAN outfit → Compare with raw photo: the same sides and tags", seen(fromClean), want);
  check("F 3 the pair thumbnail / See extracted outfit / See raw photo (ExtractedOutfits): the same sides and tags", seen(viaPair), want);
  check("F 4 ⇄ Swap sides still turns each over (clean left, raw right)", [seen(fromRaw, true), seen(fromClean, true), seen(viaPair, true)], Array(3).fill([["Clean outfit", "Raw photo"], [url(10), url(1)]]));
  check("F 5 libCompareSidesOf: a clean item (raw = its original) as is; a raw item (clean = its original) output first", [M.libCompareSidesOf("clean"), M.libCompareSidesOf("raw")], [
    { original: "Raw photo", output: "Clean outfit" },
    { original: "Clean outfit", output: "Raw photo", outputFirst: true },
  ]);
  check("F 6 other sections (no compareSides): « Original » left, « Output » right, Swap turns it over — unchanged", [
    L.compareLayoutOf({}, false),
    L.compareLayoutOf({}, true),
    [L.LB_COPY.original, L.LB_COPY.output],
  ], [{ flip: false, originalTag: "Original", outputTag: "Output" }, { flip: true, originalTag: "Original", outputTag: "Output" }, ["Original", "Output"]]);
  const cp = strip(src("src/components/lightbox/ComparePair.tsx"));
  check("F 7 ComparePair reads the layout: the tags and the flip from compareLayoutOf(item, flip), no fixed Original / Output tag", [
    /const layout = compareLayoutOf\(item, flip\);/.test(cp),
    /\{tag\(layout\.originalTag, shortNameOf\(url\)\)\}/.test(cp),
    /\{tag\(layout\.outputTag, outId\)\}/.test(cp) /* MI1 REPIN: the output's stored id (knownIdOf), was item.id */,
    /lb-two\$\{layout\.flip \? " flip" : ""\}/.test(cp),
    /tag\(LB_COPY\.(original|output)/.test(cp),
  ], [true, true, true, true, false]);
  const css = src("src/components/library/library.css");
  check("F 8 the bar's Delete: the app's danger button (white on --m-red, both themes), armed = a ring", [
    /\.lib-btn\.ctx-del,\.libp-aobtn\.ctx-del\{background:var\(--m-red\);color:#fff;/.test(css),
    /\.lib-btn\.ctx-del\.on,\.libp-aobtn\.ctx-del\.on\{box-shadow:0 0 0 2px/.test(css),
    /\.rs-btn\.danger,\.rs-btn\.danger:hover\{background:var\(--m-red\);color:#fff\}/.test(src("src/app/hairline.css")),
  ], [true, true, true]);
}

section("D the menu's anchor");
{
  const rect = { left: 100, top: 200, width: 150, height: 260 };
  check("D 1 the pointer on the tile → kept; the menu key (0, 0) or a point off the tile → the tile's top-left + 12", [
    V.menuPointOf({ clientX: 130, clientY: 300 }, rect),
    V.menuPointOf({ clientX: 0, clientY: 0 }, rect),
    V.menuPointOf({ clientX: 900, clientY: 40 }, rect),
    V.menuPointOf({ clientX: 0, clientY: 0 }, { left: 0, top: 0, width: 10, height: 10 }),
  ], [{ x: 130, y: 300 }, { x: 112, y: 212 }, { x: 112, y: 212 }, { x: 5, y: 5 }]);
}

section("E the wiring");
{
  const det = strip(src("src/components/library/LibraryDetail.tsx"));
  const page = strip(src("src/components/library/LibraryPage.tsx"));
  const lbx = strip(src("src/components/lightbox/Lightbox.tsx"));
  const plb = strip(src("src/components/lightbox/PhoneLightbox.tsx"));
  const body = strip(src("src/components/library/LibraryBody.tsx"));
  check("E 1 the panel's picture: a button (Enter / Space), zoom-in, the View larger tip, the page's view", [
    /<button\s+type="button"\s+className="pic libp-view"[\s\S]{0,260}\{\.\.\.tipAttrs\(\{ name: PAIR_WORDS\.viewLarger, say: PAIR_WORDS\.viewLargerTip \}\)\}\s*onClick=\{\(\) => pairs\.view\(it\)\}/.test(det),
    /\.libp-dbody button\.pic\{[^}]*cursor:zoom-in/.test(src("src/components/library/library.css")),
  ], [true, true]);
  check("E 2 the pair block: under the picture, keyed by it; each thumbnail tipped (name — where) → compare; the ↗ → select (tipped); « +n » tipped", [
    /\{pv && <PairBlock key=\{it\.id\} pv=\{pv\} \/>\}/.test(det),
    /tipAttrs\(\{ name: p\.name, say: PAIR_WORDS\.thumbTip\(p\.name, p\.where\) \}\)\}\s*onClick=\{\(\) => pv\.compare\(p\)\}/.test(det),
    /tipAttrs\(\{ name: PAIR_WORDS\.select, say: PAIR_WORDS\.selectTip\(p\.name\) \}\)\}\s*onClick=\{\(\) => pv\.select\(p\)\}/.test(det),
    /tipAttrs\(\{ name: PAIR_WORDS\.more\(b\.more\), say: PAIR_WORDS\.moreTip\(b\.more\) \}\)/.test(det),
    /data-pair-wait=""/.test(det),
  ], [true, true, true, true, true]);
  // REPIN (12-12, CH1): her folder's reads, the viewer and View larger moved unchanged from LibraryPage.tsx into
  // useDetailExtras.tsx (useDetailPairs) — her character page's Library section calls it too; All outfits' index stays the
  // page's (`pairOf`); the reads are counted in both files together (no new one)
  const extras = readFileSync("src/components/library/useDetailExtras.tsx", "utf8");
  check("E 3 the page: All outfits from its pair index (no request), her folder from the existing reads; ONE Lightbox over the grid shown; the panel follows on close", [
    /pairPicsOfIndex\(it, st, aoIdx, byId, lib\.roster\)/.test(page) && /pairOf: aoPairOf,/.test(page),
    /pairPicsOfExtracted\(madeFrom && madeFrom\.id === it\.id/.test(extras) && /pairPicsOfExtracted\(found && found\.id === it\.id/.test(extras),
    (page.match(/fetch[A-Z]\w*\(/g) ?? []).length + (extras.match(/fetch[A-Z]\w*\(/g) ?? []).length, // fetchOutfitTemplate's declaration + its call
    /allView \? aoShown\.map\(\(e\) => e\.item\) : body\.shown/.test(page) && /shown: gridPics,/.test(page),
    /createPortal\(<Lightbox items=\{viewItems\} openKey=\{viewKey\} onOpen=\{onView\} \/>, document\.body\)/.test(extras) && /viewer: viewerBox/.test(page),
    /if \(x && openId && x\.id !== openId\) open\(x\);/.test(extras) && /openId: detail\.openId,\s*open: detail\.open,/.test(page),
    /pairs: \{ of: \(it\) => extras\.pairs\.of\(it\), view: \(it\) => extras\.viewLarger\(it\) \}/.test(page) && /view: \(it\) => viewLarger\(it\),/.test(page),
  ], [true, true, 2, true, true, true, true]);
  check("E 4 the Lightbox: the item's compareLabel names Side by side (desktop + phone), default unchanged", [
    /\{item\.compareLabel \?\? LB_COPY\.sideBySide\}/.test(lbx) && /name: item\.compareLabel \?\? LB_COPY\.sideBySide/.test(lbx),
    /item\?\.compareLabel \?\? LB_COPY\.sideBySide/.test(plb),
  ], [true, true]);
  check("E 5 Esc: the Lightbox is a [data-lightbox] layer — the detail and the selections wait (layerAboveDetail, the body's selEsc)", [
    /const ESC_LAYERS_ABOVE = "\[data-lightbox\], \[data-library-host\] > \*";/.test(src("src/components/library/escLayers.ts")), // OP7 repin: the rule moved to escLayers.ts
    /!document\.querySelector\("\.lib-root, \[data-lightbox\]"\)/.test(body),
    /data-lightbox/.test(lbx),
  ], [true, true, true]);
  check("E 6 no native dialogs, no native <select> in the new parts", [det, page, src("src/components/library/pairViewModel.ts")].some((t) => /\b(?:window\.)?(?:alert|confirm|prompt)\(|<select\b/.test(strip(t))), false);
}

console.log(`\n${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
