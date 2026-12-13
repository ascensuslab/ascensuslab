// The right side's sources golden (CSW2, 2026-12-01) — offline, free, pure: what lands where in the Studio's bar.
//   K  an item's shape: a picture, a reel (any video), a carousel (a slide of a post with more than one)
//   P  the places: the first that takes it (by order), why the first refuses when none does; Character swap's picture
//      takes a picture as it is and a reel or a carousel as the picture its tile shows; the video swap's reel refuses a
//      picture with the handoff's sentence; a plain model as today (a reel whole when it takes a video, else its frame;
//      nothing when it takes no files)
//   W  the words: Frame 0:04.00 / Frame, Slide 1 of 7, the tag read back, a reel's length on its tile; Trending opens on
//      Carousels in the Image Studio and Reels in the Video Studio
//   S  the page's seams: the switch's group name and its five words in order, "Drop it here", + named "Put it in the bar",
//      the feed's hint; the old "Add pictures" tabs are gone from the bar; Generate brings Output back
//   SO Her photos / Templates in her character page's order (SO1, 2026-12-13): 360° videos first (the full-body one
//      first), then her sheet as the page draws it (slotsModel.SHEET_ROWS_DESKTOP), Extras, Other pictures (CA1 REPIN: was
//      "References"); Templates as the page draws them, then her sheets; nothing Her photos offered before is lost
//   CA Her photos' tabs (CA1, 2026-12-13): References · Templates · Candid photos — Templates no longer a source of its own
//      (a kept "templates" reads as Her photos); her candid photos in her page's order, ref candid:<id>
//   npm run studio:source-golden        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import {
  AS_PICTURE, HER_TABS, SOURCES, SWAP_VIDEO_REFUSAL, isHerTab, sourceKeyOf, TAKES, defaultTrendingKind, firstPlace, frameTag, modelAccepts, pictureAccepts, placeTag, reelAccepts,
  reelLength, shapeOf, slideTag, type BarItem, type BarPlace, type TrendingDrop,
} from "@/lib/studio/source";
import type { StudioPic } from "@/lib/studio/play";
import { SHEET_DRAWN_ORDER, herCandidGroups, herSheetGroups, herTemplateGroups } from "@/components/studio/play/source/herSheetOrder";
import { SHEET_ROWS_DESKTOP } from "@/components/characters/slotsModel";
import { characterPictureGroups } from "@/lib/blueprints/model";

let pass = 0;
const fails: string[] = [];
const eq = (name: string, got: unknown, want: unknown) => {
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a === b) pass++;
  else fails.push(`${name}\n    got  ${a}\n    want ${b}`);
};

const pic = (kind: "image" | "video"): StudioPic => ({ url: `https://storage.ascensuslab.com/x.${kind === "video" ? "mp4" : "png"}`, kind, label: "x", from: "" });
const tr = (kind: "image" | "video", slides: number | null, slide = 0): TrendingDrop => ({ id: "t1", slide, kind, handle: "h", poster: null, seconds: kind === "video" ? 10 : null, slides });
const items: Record<string, BarItem> = {
  picture: { from: "pic", pic: pic("image") },
  video: { from: "pic", pic: pic("video") },
  reel: { from: "trending", t: tr("video", null) },
  carousel: { from: "trending", t: tr("image", 7) },
  slideAlone: { from: "trending", t: tr("image", 1) },
};

// K
eq("K picture", shapeOf(items.picture), "picture");
eq("K a video of ours is a reel", shapeOf(items.video), "reel");
eq("K a trending reel", shapeOf(items.reel), "reel");
eq("K a carousel", shapeOf(items.carousel), "carousel");
eq("K a one-picture post", shapeOf(items.slideAlone), "picture");

// P
const swapPic = pictureAccepts();
eq("P swap takes a picture as it is", swapPic("picture"), TAKES);
eq("P swap takes a reel as its frame", swapPic("reel"), AS_PICTURE);
eq("P swap takes a carousel as its slide", swapPic("carousel"), AS_PICTURE);
const swapVideo = reelAccepts(SWAP_VIDEO_REFUSAL);
eq("P video swap takes a reel", swapVideo("reel"), TAKES);
eq("P video swap refuses a picture", swapVideo("picture"), { ok: false, why: "Character swap makes a video from a reel" });
const wan = modelAccepts({ name: "Wan 3.0 Prime", any: true, video: true });
eq("P a video model takes a reel whole", wan("reel"), TAKES);
eq("P a video model takes a carousel's slide", wan("carousel"), AS_PICTURE);
const seedream = modelAccepts({ name: "Seedream 5.5", any: true, video: false });
eq("P a picture model takes a reel's frame", seedream("reel"), AS_PICTURE);
eq("P a picture model takes a picture", seedream("picture"), TAKES);
eq("P a model with no files refuses", modelAccepts({ name: "Text", any: false, video: false })("picture"), { ok: false, why: "Text takes no pictures: the prompt only." });
const put = () => {};
const places: BarPlace[] = [
  { id: "later", order: 2, accepts: swapPic, put },
  { id: "first", order: 1, accepts: swapVideo, put },
];
const r1 = firstPlace(places, "reel");
eq("P the first place (by order) that takes it", r1.place?.id ?? null, "first");
const r2 = firstPlace(places, "picture");
eq("P a picture skips the reel place", [r2.place?.id ?? null, r2.place ? r2.as : null], ["later", "as-is"]);
const r3 = firstPlace([places[1]], "picture");
eq("P none takes it: the first refusal", r3.place ? null : r3.why, SWAP_VIDEO_REFUSAL);
const r4 = firstPlace([], "picture");
eq("P no place at all", r4.place ? null : r4.why, "Nothing in this bar takes it.");
// CSW8: her three in Character swap's bar are aimed places — only a drag let go on their tile lands there
const r5 = firstPlace([{ id: "swap-her-face", order: 0, aimed: true, accepts: swapPic, put }, places[0]], "picture");
eq("P an aimed place is never the first place", r5.place?.id ?? null, "later");

// W
eq("W frame tag", frameTag(4), "Frame 0:04.00");
eq("W frame at 0", frameTag(0), "Frame 0:00.00");
eq("W frame, time unknown", frameTag(null), "Frame");
eq("W frame past a minute", frameTag(63.5), "Frame 1:03.50");
eq("W slide tag (short, so it fits a 4-across bar: \"Slide 3 of 1…\" was cut)", slideTag(0, 7), "Slide 1/7");
eq("W slide, count unknown", slideTag(2, null), "Slide 3");
eq("W tag read back", [placeTag("Frame 0:04.00"), placeTag("Slide 1 of 7"), placeTag("Reel")], ["Frame 0:04.00", "Slide 1 of 7", null]);
eq("W reel length", [reelLength(10), reelLength(9.6), reelLength(75), reelLength(null), reelLength(0)], ["0:10", "0:10", "1:15", null, null]);
eq("W Trending opens per Studio", [defaultTrendingKind("image"), defaultTrendingKind("video")], ["carousel", "reel"]);
// SL1 REPIN (2026-12-02 → 2026-12-12): a Library tab beside Saved; CA1 REPIN (2026-12-13 — Bartolic: "when you go to her
// photos. There should be tabs here to show templates, references, and her candid photos"): Templates is a tab of Her photos
eq("W the switch's words", SOURCES.map((s) => s.label), ["Output", "Trending", "Saved", "Library", "Her photos"]);
eq("CA Her photos' tabs", HER_TABS.map((t) => `${t.key}:${t.label}`), ["references:References", "templates:Templates", "candids:Candid photos"]);
eq("CA a kept source read back: the switch's keys as they are, the old \"templates\" → Her photos, anything else none; a tab key", [
  sourceKeyOf("her"), sourceKeyOf("library"), sourceKeyOf("templates"), sourceKeyOf("candids"), sourceKeyOf(null), isHerTab("candids"), isHerTab("her"),
], ["her", "library", "her", null, null, true, false]);

// S
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const play = read("src/components/studio/play/StudioPlay.tsx");
const sw = read("src/components/studio/play/source/SourceSwitch.tsx");
const pane = read("src/components/studio/play/source/SourcePane.tsx");
const bar = read("src/components/studio/play/source/useBar.tsx");
eq("S the switch's group", sw.includes('aria-label="The right side shows"'), true);
// the owner, 12-01 14:23Z: Upload "useless" (a file dropped on the bar still lands); the switch "a lot more width"
eq("S no Upload in the title row; the switch spans the row", !play.includes("UploadButton") && !sw.includes("UploadButton") && /\.bp-next>\.src-switch\{flex:1 1 auto/.test(readFileSync("src/components/studio/play/source/source.css", "utf8")), true);
eq("S Drop it here", bar.includes("Drop it here"), true);
eq("S + is named", pane.includes('"Put it in the bar"'), true);
eq("S the feed's hint", pane.includes("Drag one into the bar, or press + on it"), true);
// ST1 REPIN (2026-12-01, Bartolic: "So I can basically browse the Trending hub there in full capabilities"): the old
// feed's Kind group went with it — Trending is the Hub itself (its Type control), embedded, its tiles into the bar
const hubSrc = read("src/components/studio/play/source/trending/TrendingSource.tsx");
const page = read("src/components/trending/TrendingPage.tsx");
eq("S Trending is the Hub, embedded", [pane.includes('<TrendingSource studio={studio} keep={keep} character={her} active={on === "trending"} />') /* OP3 REPIN: + her, active */, hubSrc.includes("<TrendingHub q={q} embed={embed} />"), !pane.includes('aria-label="Kind"')], [true, true, true]);
eq("S the Hub's query: the URL on /trending, the Studio's own state embedded", [/return <TrendingHub q=\{q\} \/>;/.test(page), /window\.history\.replaceState\(null, "", to\(n\)\)/.test(page), !/window\.history\.replaceState/.test(page.slice(page.indexOf("export function TrendingHub")))], [true, true, true]);
eq("S no page shell in the Studio", /\{!embed && <HubShell /.test(page), true);
eq("S a library's Posts a tile per slide in the Studio", /\(!!embed && view === "library" && libKind === "posts"\)/.test(page), true);
eq("S a tile, the lightbox's slide and Select's set go into the bar", [/useDragItem\(select \? null : drop, `trh:\$\{item\.id\}#\$\{slide\}`/.test(hubSrc) /* DS1 REPIN: no drag while selecting */, hubSrc.includes('"Put in the bar"'), /putAll: \(picks\) => void landAll\(/.test(hubSrc), /actions=\{lbActions\}/.test(page)], [true, true, true, true]);
eq("S no Add pictures tabs in the bar", ["st-addtabs", "st-addhd", "UploadTab", "PickSheet"].filter((w) => play.includes(w)), []);
eq("S Generate brings Output back", (play.match(/side\.showOutput\(\)/g) ?? []).length >= 2, true);
eq("S the places are registered", play.includes("id: SWAP_PLACE") && play.includes('id: "model-pictures"'), true);
// CSW8: a drag lands on the aimed tile under it; a reel where only pictures go opens the frame picker
eq("S an aimed drop", bar.includes("data-bar-place") && /const at = aimAt\(ev\.clientX, ev\.clientY\);/.test(bar) && /placeAt\(places\.current, at\)\?\.aimed\) land\(item, at\)/.test(bar) /* DG4 REPIN: an aimed place lands anywhere */, true);
eq("S a reel where only pictures go: the frame picker", /pick\.as === "picture" && shapeOf\(item\) === "reel"/.test(bar) && bar.includes("<FramePick"), true);
// HR1 (2026-12-12): several reels where only pictures go — the frame picker asks for one, so the first alone goes in, said
eq("S several reels where only pictures go: the first alone, then its frame", /const framed = "as" in first && first\.as === "picture" && shapeOf\(items\[0\]\) === "reel";/.test(bar) && /first\.place && \(!first\.place\.many \|\| framed\) \? items\.slice\(0, 1\)/.test(bar) && bar.includes("Only pictures go there: pick a frame of this reel."), true);
eq("S a Frame tag opens the picker in place (not the Keyframe engine)", play.includes("bar.pickFrame(") && !play.includes("anotherFrame"), true);

// ST1: the first query per Studio, the old kind read once; a slide as the bar takes it (its post's id, its index)
{
  const { firstTrq } = await import("@/components/studio/play/source/trending/model");
  eq("W the Hub's first query per Studio", [firstTrq("image", ""), firstTrq("video", ""), firstTrq("video", "", "carousel"), firstTrq("image", "", "reel"), firstTrq("image", "view=profiles")], ["type=carousels", "", "type=carousels", "", "view=profiles"]);
  const { dropOfItem, stillOf } = await import("@/components/studio/play/source/trending/model");
  const m = (n: number, kind: "image" | "video") => ({ kind, url: `https://storage.ascensuslab.com/trending/p/${n}.${kind === "video" ? "mp4" : "jpg"}`, poster_url: kind === "video" ? `https://storage.ascensuslab.com/trending/p/${n}.poster.jpg` : null, width: 1080, height: 1350, duration_seconds: kind === "video" ? 6 : null, bytes: null, content_type: null });
  const post = { id: "-100:42", type: "carousel", author_handle: "@nora", media: Array.from({ length: 10 }, (_, i) => m(i, i === 4 ? "video" : "image")) } as unknown as Parameters<typeof dropOfItem>[0];
  eq("W slide 3 of 10 as the bar takes it", dropOfItem(post, 2), { id: "-100:42", slide: 2, kind: "image", handle: "nora", poster: null, seconds: null, slides: 10 });
  eq("W a video slide: its poster lifts", [dropOfItem(post, 4)?.kind, stillOf(post, 4), stillOf(post, 2), dropOfItem(post, 10)], ["video", "https://storage.ascensuslab.com/trending/p/4.poster.jpg", "https://storage.ascensuslab.com/trending/p/2.jpg", null]);
}

// SL4 (Adam, 2026-12-06): the Library source's folder rail — the Library page's tree (libraryTree) read as it is; "All clean"
// (the SL3 view) first and by default; a folder shows the page's view of it, Raw included, one kind, the search inside it
{
  const { libraryTree, railFolders, railPick, folderPicks } = await import("@/components/library/libraryModel");
  const A = "aaaaaaaa-0000-4000-8000-000000000001";
  const B = "bbbbbbbb-0000-4000-8000-000000000002";
  const roster = [{ id: A, name: "Anna" }, { id: B, name: "Bea" }];
  const it = (id: string, kind: "outfit" | "background", paths: Record<string, string>, name: string, sort: number) =>
    ({ id, user_id: "u", kind, folder: kind === "outfit" ? "outfits" : "backgrounds", url: `https://storage.ascensuslab.com/w/${id}.png`, name, width: null, height: null, sort, created_at: "2026-12-01T00:00:00Z", characters: Object.keys(paths), paths }) as Parameters<typeof folderPicks>[0][number];
  const items = [
    it("raw1", "outfit", { [A]: "raw" }, "red dress", 1),
    it("raw2", "outfit", { [A]: "raw/beach" }, "blue bikini", 2),
    it("cln1", "outfit", { [A]: "clean" }, "red dress clean", 3),
    it("cln2", "outfit", { [A]: "clean/gym girl" }, "gym set", 4),
    it("bg1", "background", { [A]: "raw" }, "bedroom", 5),
    it("bea1", "outfit", { [B]: "clean" }, "black tee", 6),
    it("none", "outfit", {}, "loose outfit", 7),
  ];
  const rows = [{ path: `character:${B}/raw/empty one`, made_by: "user" as const }];
  const tree = libraryTree(items, rows as Parameters<typeof libraryTree>[1], roster);
  eq("SL4 the rail = the page's tree in its order (her row, Raw + hers, Clean + hers, …, then Pictures)", railFolders(tree).map((f) => `${f.depth}:${f.label}`), [
    "0:Anna", "1:Raw", "2:beach", "1:Clean", "2:gym girl", "0:Bea", "1:Raw", "2:empty one", "1:Clean", "0:Pictures",
  ]);
  eq("SL4 a pick: All clean (null) and Pictures (\"\") kept; a folder the tree has kept; one it lost → All clean; not read yet → kept", [
    railPick(null, tree), railPick("", tree), railPick(`character:${A}/raw`, tree), railPick(`character:${A}/raw/gone`, tree), railPick(`character:${A}/raw/gone`, null),
  ], [null, "", `character:${A}/raw`, null, `character:${A}/raw/gone`]);
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  eq("SL4 her Raw: the raw pictures (deep), outfits only under the Outfits kind", ids(folderPicks(items, `character:${A}/raw`, "outfit", roster, "")), ["raw1", "raw2"]);
  eq("SL4 her Raw under Backgrounds", ids(folderPicks(items, `character:${A}/raw`, "background", roster, "")), ["bg1"]);
  eq("SL4 her row = her Clean (deep), never her Raw", ids(folderPicks(items, `character:${A}`, "outfit", roster, "")), ["cln1", "cln2"]);
  eq("SL4 Pictures = every picture of the kind, linked or not", ids(folderPicks(items, "", "outfit", roster, "")), ["raw1", "raw2", "cln1", "cln2", "bea1", "none"]);
  eq("SL4 the search inside the folder; an empty folder → none", [ids(folderPicks(items, `character:${A}/raw`, "outfit", roster, "red")), ids(folderPicks(items, `character:${B}/raw/empty one`, "outfit", roster, ""))], [["raw1"], []]);
  eq("SL4 the feed: All clean first and by default, the page's rows (TreeRow), Whose hidden in a folder, the phone's folder Menu, the empty line", [
    /const \[picked, setPicked\] = useState<string \| null>\(null\);/.test(pane),
    /\{ value: ALL_CLEAN, label: ALL_CLEAN_LABEL \}, \.\.\.rows\.map/.test(pane),
    /<TreeRow key=\{f\.path \|\| "pictures"\} f=\{f\} on=\{pick === f\.path\}/.test(pane),
    /\{!inFolder && lib\.people\.length \? \(/.test(pane),
    pane.includes("LIB_COPY.emptyFolder"),
    pane.includes('const ALL_CLEAN_LABEL = "All clean";'),
  ], [true, true, true, true, true, true]);
}

// SO
{
  const U = (k: string) => `https://storage.ascensuslab.com/so/${k}`;
  const A = (id: string, role: string, slot: number | null, label: string | null, sort = 0) => ({ id, role, slot, label, name: `${id}.png`, url: U(`${id}.png`), sort, is_default: false });
  const slots = Array.from({ length: 18 }, (_, i) => A(`s${i + 1}`, i === 0 ? "face" : i === 7 ? "body" : "extra", i + 1, null));
  const her = {
    id: "C1", name: "Test",
    assets: {
      face: [slots[0], A("oldface", "face", null, null)], body: [slots[7]], expressions: [],
      extra: [...slots.filter((x) => x.slot !== 1 && x.slot !== 8), A("beach", "extra", null, "Beach", 1), A("bsheet", "extra", null, "Bodies sheet", 2)],
    },
    templates: { faces: U("t-faces.png"), bodies: U("t-bodies.png"), "face-front": U("t-face.png"), old: U("t-old.png") },
    turn: { base: U("turn"), frames: 60, width: 1, height: 1, videos: [{ url: U("face-360.mp4"), label: "Face 360°" }, { url: U("body-360.mov"), label: "Full body 360°", h264: U("body-360-h264.mp4"), poster: U("body.jpg") }] },
  } as unknown as Parameters<typeof herSheetGroups>[0];
  const g = herSheetGroups(her);
  const short = (u: string) => u.replace(U(""), "");
  eq("SO the sheet's drawn order comes from the page's rows", [SHEET_DRAWN_ORDER, SHEET_DRAWN_ORDER.length, new Set(SHEET_DRAWN_ORDER).size], [SHEET_ROWS_DESKTOP.flat(2), 18, 18]);
  eq("SO the drawn order", SHEET_DRAWN_ORDER, [3, 4, 1, 5, 2, 16, 17, 14, 18, 15, 6, 7, 10, 8, 9, 11, 12, 13]);
  // CA1 REPIN: the unslotted pictures' title "References" → "Other pictures" (the tab is References now)
  eq("SO the sections, 360° first", g.map((x) => x.title), ["360° videos", "Character sheet", "Extras", "Other pictures"]);
  eq("SO the 360° videos: full body first, its H.264 copy, its poster", g[0].pics.map((p) => [short(p.url), p.poster ? short(p.poster) : null]), [["body-360-h264.mp4", "body.jpg"], ["face-360.mp4", null]]);
  eq("SO the sheet as drawn, each a slot ref", g[1].pics.map((p) => p.ref), SHEET_DRAWN_ORDER.map((n) => `slot:${n}`));
  eq("SO Extras without the sheets, References = her unslotted pictures", [g[2].pics.map((p) => short(p.url)), g[3].pics.map((p) => short(p.url))], [["beach.png"], ["oldface.png"]]);
  eq("SO Templates as the page draws them, then her sheets; no unknown key", herTemplateGroups(her).flatMap((x) => x.pics.map((p) => p.ref.replace(U(""), ""))), ["template:bodies", "template:face-front", "template:faces", "url:bsheet.png"]);
  const before = characterPictureGroups(her);
  const now = new Set(g.flatMap((x) => x.pics.map((p) => p.url)));
  eq("SO nothing Her photos / Templates offered before is lost", [before.pictures.every((p) => now.has(p.url)), herTemplateGroups(her).flatMap((x) => x.pics).length === before.templates.length], [true, true]);
  eq("SO no character → nothing", [herSheetGroups(null), herTemplateGroups(null), herCandidGroups(null)], [[], [], []]);
  const withCandids = { ...her, candids: [A("cd2", "candid", null, null, 1), A("cd1", "candid", null, null, 0)] } as unknown as Parameters<typeof herCandidGroups>[0];
  eq("CA her candid photos: one group in her page's order (as read), ref candid:<id>, labelled Candid photo; none in References or Templates", [
    herCandidGroups(withCandids).map((x) => [x.title, x.pics.map((p) => [p.ref, short(p.url), p.label, p.slot])]),
    herSheetGroups(withCandids as never).flatMap((x) => x.pics).some((p) => p.url.includes("cd")), herTemplateGroups(withCandids as never).flatMap((x) => x.pics).some((p) => p.url.includes("cd")), herCandidGroups(her as never),
  ], [[["Candid photos", [["candid:cd2", "cd2.png", "Candid photo", null], ["candid:cd1", "cd1.png", "Candid photo", null]]]], false, false, []]);
  eq("CA the feed: the tabs in its row (a group, each pressed or not), no titles off References, the tab kept, a click on one of her three leaves Templates", [
    /<div className="bp-seg src-hertabs" role="group" aria-label="Her photos show">/.test(pane), /aria-pressed=\{t\.key === tab\}/.test(pane),
    /tab === "references" \? \(\s*<div key=\{`h:\$\{g\.key\}`\} className="src-sec"/.test(pane), pane.includes('const HER_TAB_KEY = "studio-src:v1:her-tab";'),
    pane.includes('if (herFor && tab === "templates") setTabState("references");'), !/which === "templates"/.test(pane),
  ], [true, true, true, true, true, true]);
  eq("SO the feed: section titles on Her photos, the slot number on a tile, no video while one of her three is picked", [
    /className="src-sec" role="heading"/.test(pane),
    /const tag = sheetTag\(p\);/.test(pane),
    /kindOfUrl\(p\.url\) !== "video"/.test(pane),
    !/sheetOrder/.test(pane),
  ], [true, true, true, true]);
  // the 360° videos play by themselves: muted (VideoStill `silent`), looped, only while the tile is on screen (an
  // IntersectionObserver), on the phone too; "reduce motion" → the hover, as any reel
  const vs = read("src/components/ui/VideoStill.tsx");
  const rm = read("src/lib/ui/useReducedMotion.ts");
  eq("SO the 360° tiles loop on screen, muted; reduce motion = hover", [
    /loop=\{p\.section === "videos"\}/.test(pane),
    /const auto = !!loop && !!video && !reduced;/.test(pane),
    /new IntersectionObserver\(\(\[e\]\) => setOnScreen\(!!e\?\.isIntersecting\)/.test(pane),
    /playing=\{\(hover \|\| looping\) && !d\.lifted\}/.test(pane),
    /\{\.\.\.\(auto \? \{ touchPlay: true, silent: true \} : \{\}\)\}/.test(pane),
    /if \(silent\) v\.muted = true;\s*const unfollow = silent \? \(\) => \{\} : followVolume\(v\);/.test(vs),
    /<video\s+key="hover"[^>]*?\bmuted\s+loop\s+playsInline/.test(vs),
    rm.includes('"(prefers-reduced-motion: reduce)"') && /useSyncExternalStore\(subscribe, read, \(\) => false\)/.test(rm),
  ], [true, true, true, true, true, true, true, true]);
}

console.log(`studio-source golden: ${pass}/${pass + fails.length}`);
for (const f of fails) console.log(`  FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
