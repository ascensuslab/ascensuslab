// CX1 — the right-click menu on content (2026-12-17, Bartolic: « a very good right-click feature on the whole Ascensus app
// … save everything … add to Candid Photo … copy that file … paste that video in the studio … copy ID … open lightbox …
// in the app theme … only when clicking on content … content everywhere »; « also edit »). The pure rules of
// src/components/contentMenu/contentModel.ts and the wiring that makes it everywhere:
//   A  fileKeyOf / shownKeysOf — a tile's preview, a still and a hover preview name the same file as the original
//   B  itemKeysOf — a Lightbox item is found by any file it is shown by
//   C  originalOfShown / isUserFile / picBarOf — a file no page names; whose files Candid and Edit take; what the bar takes
//   D  the clip — clipOf (each once, at most CLIP_MAX), readClip (checked field by field, forgotten after CLIP_DAYS), words
//   E  contentOfItem / contentOfFile — Trending posts, our outputs, references, a file alone
//   F  menuPlanOf — the rows per case, the separators
//   G  the wiring: every Lightbox registers, AppShell mounts the menu, the layout loads its CSS, the Studio pastes,
//      Trending / Saved / All generations hand their picks, no native menu suppressed outside content; VC1 Cut video on
//      the Studio bar's videos
//                                                                     npm run content-menu:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as M from "@/components/contentMenu/contentModel";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { storageBase } from "@/lib/brand";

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
    console.log(`FAIL  ${name}\n   got:  ${g}\n   want: ${w}`);
  }
}
const section = (s: string) => console.log(`\n── ${s}`);

const S = storageBase();
const ACC = "561c2781-0000-4000-8000-000000000001";
const GEN = `${S}/generations/${ACC}/run1/output_0.png`;
const GEN_VID = `${S}/generations/${ACC}/run1/output_0.mp4`;
const TRENDS_VID = `${S}/trends/media/abc123.mp4`;
const TRENDS_PIC = `${S}/trends/profiles/instagram_ann/posts/p1_2.jpg`;

section("A  fileKeyOf / shownKeysOf");
check("A1 original", M.fileKeyOf(GEN), `generations/${ACC}/run1/output_0.png`);
check("A2 a grid preview names the original", M.fileKeyOf(`${S}/cdn-cgi/image/width=400,quality=78,format=auto/generations/${ACC}/run1/output_0.png`), M.fileKeyOf(GEN));
check("A3 query and fragment dropped", M.fileKeyOf(`${GEN}?v=3#t=1`), M.fileKeyOf(GEN));
check("A4 the other host names the same file", M.fileKeyOf(`https://storage.realstagram.ai/generations/${ACC}/run1/output_0.png`), M.fileKeyOf(GEN));
check("A5 blob / data / empty → null", [M.fileKeyOf("blob:https://x/1"), M.fileKeyOf("data:image/png;base64,AA"), M.fileKeyOf(""), M.fileKeyOf(null)], [null, null, null, null]);
check("A6 our still → the video too", M.shownKeysOf("generations/a/b/output_0.mp4.poster.jpg"), ["generations/a/b/output_0.mp4.poster.jpg", "generations/a/b/output_0.mp4"]);
check("A7 the store's hover preview → its original too", M.shownKeysOf("trends/media/abc123_p.mp4"), ["trends/media/abc123_p.mp4", "trends/media/abc123.mp4"]);
check("A8 a plain file → itself", M.shownKeysOf("x/y.png"), ["x/y.png"]);

section("B  itemKeysOf");
const vidItem = { url: TRENDS_VID, video: true, thumb: TRENDS_VID, poster: `${S}/trends/media/abc123.jpg` } as LbItem;
check("B1 a store reel: the file, its still, our still name (each once)", M.itemKeysOf(vidItem), ["trends/media/abc123.mp4", "trends/media/abc123.jpg", "trends/media/abc123.mp4.poster.jpg"]);
const genVid = { url: GEN_VID, video: true } as LbItem;
check("B2 our video: the file and our still", M.itemKeysOf(genVid), [`generations/${ACC}/run1/output_0.mp4`, `generations/${ACC}/run1/output_0.mp4.poster.jpg`]);
const picItem = { url: GEN, video: false, light: `${S}/cdn-cgi/image/width=400,quality=78,format=auto/generations/${ACC}/run1/output_0.png`, display: `${S}/cdn-cgi/image/width=1200,quality=85,format=webp/generations/${ACC}/run1/output_0.png` } as LbItem;
check("B3 a picture: its variants are the same key", M.itemKeysOf(picItem), [`generations/${ACC}/run1/output_0.png`]);
check("B4 a tile's preview of the store reel's still finds it", M.itemKeysOf(vidItem).includes(M.shownKeysOf(M.fileKeyOf(`${S}/cdn-cgi/image/width=400/trends/media/abc123.jpg`)!)[0]), true);

section("C  a file no page names");
check("C1 a preview → the original, a picture", M.originalOfShown(`${S}/cdn-cgi/image/width=400/generations/${ACC}/run1/output_0.png`, false), { url: GEN, kind: "image" });
check("C2 our still → its video", M.originalOfShown(`${GEN_VID}.poster.jpg`, false), { url: GEN_VID, kind: "video" });
check("C3 a <video> on the store's hover preview → the reel", M.originalOfShown(`${S}/trends/media/abc123_p.mp4`, true), { url: TRENDS_VID, kind: "video" });
check("C4 isUserFile: ours yes, Trending's no, another host no", [M.isUserFile(GEN), M.isUserFile(`${S}/uploads/${ACC}/a.png`), M.isUserFile(TRENDS_PIC), M.isUserFile(`${S}/trending/instagram/x/0.jpg`), M.isUserFile("https://example.com/generations/a/b.png")], [true, true, false, false, false]);
check("C5 picBarOf: ours → a picture", M.picBarOf(GEN, "image", "Try 4", "Saved"), { from: "pic", pic: { url: GEN, kind: "image", label: "Try 4", from: "Saved" } });
check("C6 picBarOf: Trending's file or another host → none (a post is brought over by its page)", [M.picBarOf(TRENDS_PIC, "image", "x", "Trending"), M.picBarOf("https://example.com/a.png", "image", "x", "x")], [null, null]);
check("C7 picBarOf: an empty label → its kind", M.picBarOf(GEN_VID, "video", "  ", "x")?.from === "pic" ? (M.picBarOf(GEN_VID, "video", "  ", "x") as { pic: { label: string } }).pic.label : null, "Video");
check("C8 fromOfPath", ["/trending?type=reels", "/saved", "/feed", "/characters/abc", "/studio", "/tutorials"].map(M.fromOfPath), ["Trending", "Saved", "All generations", "Her photos", "Studio", "Copied"]);

section("D  the clip");
const picClip: M.ClipItem = { bar: M.picBarOf(GEN, "image", "Try 4", "Saved")!, still: GEN, label: "Try 4" };
const reelClip: M.ClipItem = { bar: { from: "trending", t: { id: "post1", slide: 0, kind: "video", handle: "ann", poster: `${S}/trends/media/abc123.jpg`, seconds: 12, slides: null } }, still: null, label: "@ann" };
const c1 = M.clipOf([picClip, reelClip, picClip], 1000);
check("D1 each once, in order", c1.items.map((x) => x.label), ["Try 4", "@ann"]);
check("D2 at most CLIP_MAX", M.clipOf(Array.from({ length: 50 }, (_, i) => ({ ...picClip, bar: M.picBarOf(`${S}/generations/${ACC}/r/${i}.png`, "image", "p", "x")! })), 1).items.length, M.CLIP_MAX);
check("D3 read back the same", M.readClip(JSON.stringify(c1), 2000), c1);
check("D4 too old → forgotten", M.readClip(JSON.stringify(c1), 1000 + M.CLIP_DAYS * 86_400_000 + 1), null);
check("D5 unreadable / wrong shape → null", [M.readClip("{", 1), M.readClip(JSON.stringify({ v: 2, at: 1, items: [] }), 1), M.readClip(null, 1)], [null, null, null]);
const bad = { v: 1, at: 1, items: [{ bar: { from: "pic", pic: { url: "https://evil.example/a.png", kind: "image" } } }, { bar: { from: "trending", t: { id: "", slide: 0, kind: "image" } } }, { bar: { from: "trending", t: { id: "p", slide: -1, kind: "image" } } }, picClip] };
check("D6 an item not on our storage, or a broken drop, is left out", M.readClip(JSON.stringify(bad), 2)?.items.map((x) => x.label), ["Try 4"]);
const withFile = { v: 1, at: 1, items: [{ bar: { from: "trending", t: { id: "p", slide: 2, kind: "image", handle: "h", poster: null, seconds: 0, slides: 5, file: { url: `${S}/uploads/${ACC}/pin.jpg`, kind: "image", poster: null } } }, still: null, label: "" }] };
check("D7 a Saved picture's own file is kept; a zero length is none", M.readClip(JSON.stringify(withFile), 2)?.items[0].bar, { from: "trending", t: { id: "p", slide: 2, kind: "image", handle: "h", poster: null, seconds: null, slides: 5, file: { url: `${S}/uploads/${ACC}/pin.jpg`, kind: "image", poster: null } } });
check("D8 clipWords", [M.clipWords([picClip]), M.clipWords([reelClip, reelClip]), M.clipWords([picClip, picClip, reelClip]), M.clipWords([])], ["1 picture", "2 videos", "2 pictures · 1 video", "Nothing"]);

section("E  contentOfItem / contentOfFile");
const facts = (variant: "feed" | "trending", barOf?: (it: LbItem) => import("@/lib/studio/source").BarItem | null): M.SourceFacts => ({ variant, characterHint: "her1", from: "Trending", ...(barOf ? { barOf } : {}) });
const post: LbItem = { key: "post1#2", url: TRENDS_PIC, video: false, ar: 0.8, ratio: "4:5", id: "post1", dbId: "post1#3", name: "@ann", seconds: 0, sources: [], info: [], file: { type: "JPG" }, thumb: TRENDS_PIC, post: { id: "post1", index: 2, of: 5 }, link: { href: "https://instagram.com/p/x", external: true } };
const tBar = { from: "trending" as const, t: { id: "post1", slide: 2, kind: "image" as const, handle: "ann", poster: null, seconds: null, slides: 5 } };
const cPost = M.contentOfItem(post, facts("trending", () => tBar), () => {}, false);
// UN1 REPIN (2026-12-17): the post's save carries how many pictures it has (its Unsave takes every one out)
check("E1 a Trending picture: its post's drop, saved as the post's picture (UN1: its 5 pictures), no candid, no Edit", [cPost.bar, cPost.save, cPost.candid, cPost.edit, cPost.link], [tBar, { kind: "post", post: "post1", index: 2, slides: 5 }, false, false, { href: "https://instagram.com/p/x", external: true }]);
check("E2 a Trending item without the page's drop → nothing for the bar (never the agency file itself)", M.contentOfItem(post, facts("trending"), null, false).bar, null);
const reel: LbItem = { ...post, key: "post2", url: TRENDS_VID, video: true, post: undefined, dbId: "post2", id: "post2", poster: `${S}/trends/media/abc123.jpg` };
const cReel = M.contentOfItem(reel, facts("trending", () => null), null, false);
check("E3 a Trending reel: saved as the post, its still the poster", [cReel.save, cReel.still, cReel.kind], [{ kind: "post", post: "post2", index: null }, `${S}/trends/media/abc123.jpg`, "video"]);
const out: LbItem = { key: "row1#1", url: GEN, video: false, ar: 1, ratio: "1:1", id: "fde5/c-008", name: "Seedream 5.5", seconds: 0, sources: [], info: [], file: { type: "PNG" }, generated: true, studio: { href: "/studio?open=row1", hint: "" }, link: { href: "/history/run1", external: false } };
const cOut = M.contentOfItem(out, { ...facts("feed"), from: "All generations" }, () => {}, true);
check("E4 our output: the file as a picture, saved by its file, candid, Edit, its run, the Studio", [cOut.bar, cOut.save, cOut.candid, cOut.edit, cOut.shown, cOut.link?.external, cOut.studio?.href], [{ from: "pic", pic: { url: GEN, kind: "image", label: "Seedream 5.5", from: "All generations" } }, { kind: "file" }, true, true, true, false, "/studio?open=row1"]);
const ref: LbItem = { ...out, key: "ref1", url: `${S}/characters/${ACC}/her1/slot-01.png`, generated: undefined, reference: { cut: null } as unknown as NonNullable<LbItem["reference"]> };
const cRef = M.contentOfItem(ref, facts("feed"), () => {}, false);
check("E5 her reference: copied and opened, but never saved, candid or edited", [!!cRef.bar, cRef.save, cRef.candid, cRef.edit, !!cRef.idItem.reference], [true, null, false, false, true]);
const vOut = M.contentOfItem({ ...out, url: GEN_VID, video: true, poster: undefined, thumb: GEN_VID }, facts("feed"), null, false);
check("E6 our video: no candid (photos only), its still ours", [vOut.candid, vOut.still], [false, `${GEN_VID}.poster.jpg`]);
const f1 = M.contentOfFile(GEN, "image", GEN, "Studio", () => {});
check("E7 a file alone (ours, clickable): bar, save by file, candid, Edit", [f1?.bar?.from, f1?.save, f1?.candid, f1?.edit, f1?.label], ["pic", { kind: "file" }, true, true, "output_0.png"]);
const f2 = M.contentOfFile(GEN, "image", GEN, "Studio", null);
check("E8 a file alone that takes no click: no Edit, no Open", [f2?.edit, f2?.open], [false, null]);
check("E9 a file alone of Trending's: no bar, no save, no candid", (() => {
  const f = M.contentOfFile(TRENDS_PIC, "image", null, "Trending", () => {});
  return [f?.bar, f?.save, f?.candid, f?.edit];
})(), [null, null, false, false]);
check("E10 a file not on our storage → not content", M.contentOfFile("https://example.com/a.png", "image", null, "x", null), null);
check("E11 clipItemOf", [M.clipItemOf(cOut)?.label, M.clipItemOf({ bar: null, still: null, label: "x" })], ["Seedream 5.5", null]);

section("F  menuPlanOf");
const base: M.MenuFacts = { open: false, shown: false, edit: false, bar: false, studio: false, picked: 0, save: false, candid: false, link: null, openInStudio: false };
check("F1 the least: the file's own rows", M.menuPlanOf(base), ["download", "copy-id", "copy-link", "new-tab"]);
check("F2 our output on All generations", M.menuPlanOf(M.factsOf(cOut, false, 0)), ["edit", "sep", "copy", "save", "candid", "sep", "download", "copy-id", "copy-link", "new-tab", "run", "studio"]);
check("F2u UN1: our output, saved → Unsave right after Save to…", M.menuPlanOf(M.factsOf(cOut, false, 0, true)), ["edit", "sep", "copy", "save", "unsave", "candid", "sep", "download", "copy-id", "copy-link", "new-tab", "run", "studio"]);
check("F2w SN1: saved content → its note right after Unsave; a selection of saved items → with the Copy group only", [M.menuPlanOf({ ...M.factsOf(cOut, false, 0, true), note: true }).slice(2, 7), M.menuPlanOf({ ...M.factsOf(cOut, false, 3, false), open: false, edit: false, note: true }).slice(0, 5)], [["copy", "save", "unsave", "note", "candid"], ["copy-picked", "sep", "copy", "save", "note"]]);
check("F2v UN1: nothing Save to… takes (her reference) → no Unsave, even when told it is saved", M.menuPlanOf(M.factsOf(cRef, false, 0, true)).includes("unsave"), false);
check("F3 the same, its Lightbox closed: Open first", M.menuPlanOf({ ...M.factsOf(cOut, false, 0), shown: false }), ["open", "edit", "sep", "copy", "save", "candid", "sep", "download", "copy-id", "copy-link", "new-tab", "run", "studio"]);
check("F4 a Trending post in the Studio: Put in the bar before Copy, the post's link", M.menuPlanOf(M.factsOf(cPost, true, 0)), ["open", "sep", "put", "copy", "save", "sep", "download", "copy-id", "copy-link", "new-tab", "post"]);
check("F5 Select mode on the Trending page: the selection first", M.menuPlanOf({ ...M.factsOf(cPost, false, 0), picked: 4 }).slice(0, 2), ["copy-picked", "sep"]);
check("F6 Select mode in the Studio: Put N and Copy N", M.menuPlanOf({ ...M.factsOf(cPost, true, 0), picked: 4 }).slice(0, 3), ["put-picked", "copy-picked", "sep"]);
check("F7 no empty group, no separator at the ends", M.menuPlanOf({ ...base, edit: true }), ["edit", "sep", "download", "copy-id", "copy-link", "new-tab"]);
check("F8 VC1: a video in the Studio's bar: Cut video right after Edit, in its group", M.menuPlanOf({ ...M.factsOf(cOut, true, 0), cut: true }).slice(0, 3), ["edit", "cut", "sep"]);
check("F9 VC1: no cut fact → no Cut video", M.menuPlanOf(M.factsOf(cOut, true, 0)).includes("cut"), false);
// UA1 (12-21): an uploaded file — the two categories it is not, in their own group under Save to…
check("F10 UA1: an Imported upload, saved → Count as Generated · Count as Original after the Save group", M.menuPlanOf({ ...M.factsOf(cOut, false, 0, true), countAs: "imported" }), ["edit", "sep", "copy", "save", "unsave", "candid", "sep", "count-generated", "count-original", "sep", "download", "copy-id", "copy-link", "new-tab", "run", "studio"]);
check("F11 UA1: counted as Generated → Original and Back to Imported; as Original → Generated and Back", [M.menuPlanOf({ ...base, countAs: "generated" }).slice(0, 3), M.menuPlanOf({ ...base, countAs: "original" }).slice(0, 3)], [["count-original", "count-imported", "sep"], ["count-generated", "count-imported", "sep"]]);
check("F12 UA1: not an upload (null) → no Count rows", M.menuPlanOf({ ...M.factsOf(cOut, false, 0), countAs: null }).some((k) => k.startsWith("count-")), false);

section("G  the wiring");
const lb = src("src/components/lightbox/Lightbox.tsx");
check("G1 every Lightbox registers its items (open or not), before its closed return", lb.indexOf("useContentSource({ items, openKey, onOpen, variant, characterHint, ...content })") > 0 && lb.indexOf("useContentSource(") < lb.indexOf("if (!item) return null"), true);
check("G2 the Lightbox takes Edit asks on the desktop and the phone", (lb.match(/\{editAsk\}/g) ?? []).length, 2);
const shell = src("src/components/shell/AppShell.tsx");
check("G3 AppShell mounts the menu once", (shell.match(/<ContentMenu \/>/g) ?? []).length, 1);
check("G4 the layout loads the menu's CSS (the menu opens on every page)", src("src/app/(app)/layout.tsx").includes('import "@/components/contentMenu/contentMenu.css"'), true);
const menu = src("src/components/contentMenu/ContentMenu.tsx");
check("G5 a page's own right-click, Shift and touch keep theirs", ["e.defaultPrevented", "e.shiftKey", "touch.current"].every((x) => menu.includes(x)), true);
check("G6 the browser's menu is only taken on content (preventDefault after a content was found)", menu.indexOf("e.preventDefault()") > menu.indexOf("if (!c) return;"), true);
check("G7 the folder picker's look is loaded before it opens", menu.includes('import("@/components/saved/saved.css")'), true);
check("G8 the Studio pastes the clip and is the menu's Put target", (() => {
  const s = src("src/components/studio/play/StudioPlay.tsx");
  const p = src("src/components/contentMenu/ClipPaste.tsx");
  return s.includes("<ClipPaste />") && p.includes("useClipTarget(landAll)") && p.includes("inField(e.target)");
})(), true);
check("G9 Trending, Saved and All generations hand their picks and drops", ["src/components/trending/TrendingPage.tsx", "src/components/saved/SavedPage.tsx", "src/components/feed/FeedNext.tsx"].map((f) => src(f).includes("content={lbContent}")), [true, true, true]);
check("G10 the Studio's sources and the pages share one bar item rule", ["src/components/studio/play/source/trending/TrendingSource.tsx", "src/components/studio/play/source/saved/SavedSource.tsx", "src/components/trending/TrendingPage.tsx", "src/components/saved/SavedPage.tsx"].map((f) => /barOf(Item|Entry)\(/.test(src(f))), [true, true, true, true]);
check("G11 no native dialog in the menu", /\b(alert|confirm|prompt)\(/.test(menu), false);
check("G13 UA1: the Count rows act on Saved's Select picks when there are some, else the clicked upload's row", [menu.includes("rows: pickedRowsNow()"), menu.includes("const rows = o.rows?.length ? o.rows : countsHere && savedOf?.row ? [savedOf.row] : [];"), src("src/components/saved/SavedPage.tsx").includes("pickedRows: () => (selOn && outSel.size ? [...outSel] : null),")], [true, true, true]);
check("G12 VC1: Cut video only on a video right-clicked inside the Studio's bar, which the Studio registers", (() => {
  const s = src("src/components/studio/play/StudioPlay.tsx");
  const h = src("src/components/studio/play/cut/useCutInputs.tsx");
  return menu.includes('c.kind === "video" && t.closest(STUDIO_INPUTS) ? inputCutOf(c.url) : null') && s.includes('aria-label="What to make" data-studio-inputs=""') && s.includes("useCutInputs(cutInputs)") && s.includes("{cutting}") && h.includes("useInputCut(");
})(), true);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
