// Originals golden (OG1, 2026-12-03 — src/lib/originals.ts): which Trending originals a run names, and the tiles'
// counts; AM2 (2026-12-14): how many outputs they made, what is saved, what a tile says (the reads, and the agreement with
// AM1's line: already-made-golden.mts). Offline, pure.                                                   npm run originals:golden   (exit 0 = all passed)
import { MAX_ORIGINALS, agencyFilesOf, storagePathOf, runsFor, segId, originKey, originOfUrl, originalsOf, readOriginKey, runsOf, usedOriginals, usesOf, doneTip, usedTip, idsWithoutPost } from "@/lib/originals";
import { postKeyOfId, postKeyOfItem } from "@/lib/trending/postKey";
import { readFileSync } from "node:fs";
import { MAX_SHOWN, outputsOfRow, readCountBody, savedForHer, tallyOf, type FolderLite } from "@/lib/madeOutputs";
import { engineLabel } from "@/lib/studio/engineLabel";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};

// the keys
eq("key", originKey({ id: "DUGb_lpjdil", n: 2 }), "DUGb_lpjdil#2");
eq("key read", readOriginKey("DUGb_lpjdil#2"), { id: "DUGb_lpjdil", n: 2 });
eq("key read: bad", [readOriginKey("x"), readOriginKey("#1"), readOriginKey("a#-1"), readOriginKey(3)], [null, null, null, null]);

// a copy's key on our storage — the store's, a user's; anything else is not one
eq("shared key", originOfUrl("https://storage.ascensuslab.com/trending/instagram/DZkylbgNoOS/0.mp4"), { id: "DZkylbgNoOS", n: 0 });
eq("user key", originOfUrl("https://storage.ascensuslab.com/uploads/0c1e/trending/DaBYlRapjHl/3.jpg"), { id: "DaBYlRapjHl", n: 3 });
eq("legacy host", originOfUrl("https://storage.realstagram.ai/trending/tiktok/7412/1.webp"), { id: "7412", n: 1 });
eq("not a copy", [
  originOfUrl("https://storage.ascensuslab.com/uploads/0c1e/frame-1-ab.png"),
  originOfUrl("https://cdn.example.com/trending/instagram/X/0.mp4"),
  originOfUrl("https://storage.ascensuslab.com/characters/a/b/face.png"),
], [null, null, null]);

// a run's values: inputs by key, the Studio page's pictures by origin (a frame of a reel), each once
const studio = {
  v: 1,
  pictures: [
    { url: "https://storage.ascensuslab.com/uploads/u/frame-9.png", kind: "image", label: "Frame 0:02.00", from: "@a", origin: { id: "REEL1", n: 0 } },
    { url: "https://storage.ascensuslab.com/trending/instagram/POST1/2.jpg", kind: "image", label: "Slide 3/7", from: "@b", origin: { id: "POST1", n: 2 } },
    { url: "https://storage.ascensuslab.com/characters/x/y/face.png", kind: "image", label: "Face", from: "Her photos" },
  ],
};
const inputs = { picture: "https://storage.ascensuslab.com/trending/instagram/POST1/2.jpg", reel: "https://storage.ascensuslab.com/uploads/u/trending/REEL2/0.mp4", prompt: "a girl" };
eq("a run's originals", originalsOf(inputs, [], studio), ["POST1#2", "REEL2#0", "REEL1#0"]);
eq("none", originalsOf({ prompt: "x" }, [], undefined), []);
eq("bad origin ignored", originalsOf({ origin: { id: "", n: 0 } }, { origin: { id: "A", n: 1.5 } }), []);
const many = Array.from({ length: 60 }, (_, i) => `https://storage.ascensuslab.com/trending/instagram/R${i}/0.mp4`);
eq("capped", originalsOf(many).length, MAX_ORIGINALS);
const loop: Record<string, unknown> = { a: "https://storage.ascensuslab.com/trending/instagram/L/0.mp4" };
loop.self = loop;
eq("a cycle is walked once", originalsOf(loop), ["L#0"]);

// the counts — per picture, per item, newest first; bad rows skipped
const u = usesOf([
  { id: "r1", at: "2026-12-01T10:00:00Z", originals: ["POST1#2", "REEL1#0"] },
  { id: "r2", at: "2026-12-02T10:00:00Z", originals: ["POST1#0", "POST1#2"] },
  { id: "r3", at: "2026-12-03T10:00:00Z", originals: "nope" },
  { id: "r4", at: "2026-12-02T12:00:00Z", originals: ["junk", "REEL1#0"] },
]);
eq("a picture's runs", runsOf(u, "POST1", 2), ["r2", "r1"]);
eq("a post's runs (any picture, once)", runsOf(u, "POST1", null), ["r2", "r1"]);
eq("a reel's runs", runsOf(u, "REEL1", 0), ["r4", "r1"]);
eq("never used", runsOf(u, "NOPE", 0), []);
eq("used originals, newest use first", usedOriginals(u).map((x) => [x.key, x.runs]), [["REEL1#0", 2], ["POST1#0", 1], ["POST1#2", 2]]);

// a Telegram id ("-100…:7712") — storage keys write it "-100…_7712": the copy's key and the picture's origin meet
const tg = "-1004285810078:7712";
eq("segId", segId(tg), "-1004285810078_7712");
const tgRun = originalsOf({ reel: "https://storage.ascensuslab.com/trending/telegram/-1004285810078_7712/0.mp4" }, [], { pictures: [{ url: "x", origin: { id: tg, n: 0 } }] });
const tu = usesOf([{ id: "t1", at: "2026-12-03T01:00:00Z", originals: tgRun }, { id: "t2", at: "2026-12-03T02:00:00Z", originals: ["-1004285810078_7712#0"] }]);
eq("a Telegram reel's tile counts both runs, once each", [runsOf(tu, tg, 0), runsOf(tu, tg, null)], [["t2", "t1"], ["t2", "t1"]]);

// UB1: the same reel under its two ids — the Trending tab's Telegram push and the creator's library item — counts the
// runs made from either, once each, newest first; a carousel's picture by its index; no post known = its own runs only
const lib = "profile:instagram:Df2TTRvMe-y";
const push = "-1004285810078:7638";
const pushUrl = "https://www.instagram.com/reel/Df2TTRvMe-y/?bqrl=x";
eq("UB1 a post's key: a library id (as it is, as storage writes it), a push's URL; a push's id says none", [postKeyOfId(lib), postKeyOfId(segId(lib)), postKeyOfId("profile:tiktok:7704842604734713118"), postKeyOfId(push), postKeyOfItem({ id: push, original_url: pushUrl })], ["post:instagram:Df2TTRvMe-y", "post:instagram:Df2TTRvMe-y", "post:tiktok:7704842604734713118", null, "post:instagram:Df2TTRvMe-y"]);
const twinRows = [
  { id: "p1", at: "2026-12-17T17:20:00Z", originals: [`${push}#0`] },
  { id: "p2", at: "2026-12-17T18:00:00Z", originals: [`${segId(push)}#0`] },
  { id: "l1", at: "2026-12-17T19:00:00Z", originals: [`${segId(lib)}#0`] },
  { id: "x1", at: "2026-12-17T20:00:00Z", originals: ["-1004285810078:9999#0", "-1004285810078:9999#2"] },
];
eq("UB1 the ids whose post is not known yet: the pushes, each once, as stamped", idsWithoutPost(twinRows, new Map()), [push, "-1004285810078:9999"]);
eq("UB1 … none once looked up (found, or gone)", idsWithoutPost(twinRows, new Map([[segId(push), "post:instagram:Df2TTRvMe-y"], ["-1004285810078_9999", null]])), []);
const twins = usesOf(twinRows, new Map([[segId(push), "post:instagram:Df2TTRvMe-y"], ["-1004285810078_9999", null]]));
const libPost = postKeyOfItem({ id: lib, original_url: "https://www.instagram.com/reel/Df2TTRvMe-y/" });
eq("UB1 the library tile counts the push's runs, the push's tile the library's; the whole post too", [runsOf(twins, lib, 0, libPost), runsOf(twins, push, 0, postKeyOfItem({ id: push, original_url: pushUrl })), runsOf(twins, lib, null, libPost)], [["l1", "p2", "p1"], ["l1", "p2", "p1"], ["l1", "p2", "p1"]]);
eq("UB1 a library id finds its post without being told; a push without its URL: its own runs only", [runsOf(twins, lib, 0), runsOf(twins, push, 0)], [["l1", "p2", "p1"], ["p2", "p1"]]);
eq("UB1 posts not read yet: each tile its own runs (as before UB1)", [runsOf(usesOf(twinRows), lib, 0, libPost), runsOf(usesOf(twinRows), push, 0, postKeyOfItem({ id: push, original_url: pushUrl }))], [["l1"], ["l1", "p2", "p1"]]);
eq("UB1 a picture of a post counts by its index only", [runsOf(twins, "-1004285810078:9999", 2), runsOf(twins, "-1004285810078:9999", 1)], [["x1"], []]);
eq("UB1 a list that holds the other is the same list", runsOf(twins, push, 0) === twins.byKey.get(`${segId(push)}#0`), true);

// OG2: done by the character picked — only her runs
const cu = usesOf([
  { id: "c1", at: "2026-12-03T01:00:00Z", originals: ["R#0"], character: "val" },
  { id: "c2", at: "2026-12-03T02:00:00Z", originals: ["R#0"], character: "aria" },
  { id: "c3", at: "2026-12-03T03:00:00Z", originals: ["R#0"], character: null },
]);
eq("done by her: her runs only; none picked = none", [runsFor(cu, runsOf(cu, "R", 0), "val"), runsFor(cu, runsOf(cu, "R", 0), "elena"), runsFor(cu, runsOf(cu, "R", 0), null)], [["c1"], [], []]);

// OG1c: the agency's own files (trends/…) are found for the server's look-up, by path
eq("agency files", agencyFilesOf({ refers: [{ url: "https://storage.ascensuslab.com/trends/media/-1004285810078_7779.mp4" }, { url: "https://storage.ascensuslab.com/characters/a/b.png" }] }, [], { pictures: [{ url: "https://storage.ascensuslab.com/trends/profiles/ig_x/posts/D_1.jpg" }] }), ["https://storage.ascensuslab.com/trends/media/-1004285810078_7779.mp4", "https://storage.ascensuslab.com/trends/profiles/ig_x/posts/D_1.jpg"]);
eq("a path without its host", storagePathOf("https://storage.realstagram.ai/trends/media/x.mp4"), "trends/media/x.mp4");

// ── AM2 ── what the badge says
const row = (x: Partial<Parameters<typeof outputsOfRow>[0]> = {}) => outputsOfRow({ mode: "model", image_urls: ["https://s/a.png"], workflow: null, kind: "image", swap: null, swapOutputs: null, ...x });
eq("AM2 a row's outputs: a picture, a video, a step, a sound, a 3D file, no file", [row(), row({ kind: "video", image_urls: ["https://s/a.mp4"] }), row({ workflow: { runId: "r", stepId: "s", key: "k", final: false } }), row({ kind: "audio" }), row({ image_urls: ["https://s/a.glb"] }), row({ image_urls: null })], [1, 1, 0, 0, 0, 0]);
eq("AM2 the tally: a child's go to its batch, a row once, a run with none is 0, another run's is left out", [...tallyOf(["b", "r", "z"], [{ id: "1", run: "k1", n: 1 }, { id: "2", run: "k2", n: 2 }, { id: "2", run: "k2", n: 2 }, { id: "3", run: "r", n: 1 }, { id: "4", run: "x", n: 9 }], new Map([["k1", "b"], ["k2", "b"]]))], [["b", 3], ["r", 1], ["z", 0]]);
const { countOf } = await import("@/components/originals/outputCounts");
const known = new Map<string, { n: number | null }>([["a", { n: 2 }], ["b", { n: 0 }], ["bad", { n: null }], ["lots", { n: 5000 }]]);
eq("AM2 the badge's number: the runs' sum; 0; not all read yet = none; a failed read is said apart; never more than the page shows", [countOf(known, ["a", "b"]), countOf(known, ["b"]), countOf(known, ["a", "new"]), countOf(known, ["a", "bad"]), countOf(known, ["lots"])], [2, 0, null, "failed", MAX_SHOWN]);
eq("AM2 its words", [usedTip(1), usedTip(3), usedTip(null), doneTip("Aria", 1), doneTip("Aria", 2)], ["1 generation made from it · show it", "3 generations made from it · show them", "Show what was made from it", "Done by Aria · 1 generation · show it", "Done by Aria · 2 generations · show them"]);
const ID = "AAAAAAAA-0000-4000-8000-000000000001";
eq("AM2 the count's body", [readCountBody({ runs: [ID, ID.toLowerCase()] }), readCountBody({ runs: [] }), readCountBody({ runs: ["x"] }), readCountBody(null), readCountBody({ runs: Array(1001).fill(ID) })], [[ID.toLowerCase()], null, null, null, null]);

// what is saved: her tree
const tree: FolderLite[] = [
  { id: "aria", parent_id: null, character_id: "A" }, { id: "aria-gens", parent_id: "aria", character_id: null }, { id: "aria-deep", parent_id: "aria-gens", character_id: null },
  { id: "val", parent_id: null, character_id: "V" }, { id: "fails", parent_id: null, character_id: null }, { id: "in-fails", parent_id: "fails", character_id: null },
];
const savedIn = (character: string | null, ...f: string[]) => savedForHer([{ id: "g", character }], new Map([["g", f]]), tree).has("g");
eq("AM2 saved: her folder, a folder in it, deep in it", [savedIn("A", "aria"), savedIn("A", "aria-gens"), savedIn("a", "aria-deep")], [true, true, true]);
eq("AM2 not saved: no folder, a free folder (Fails) and in it, another model's, a folder that is gone", [savedIn("A"), savedIn("A", "fails"), savedIn("A", "in-fails"), savedIn("A", "val"), savedIn("A", "gone")], [false, false, false, false, false]);
eq("AM2 a free folder and hers: saved; no character: any model's tree, never a free one", [savedIn("A", "fails", "aria"), savedIn(null, "val"), savedIn(null, "fails")], [true, true, false]);

// the page
const { default: OriginalFamily, MF_COPY } = await import("@/components/originals/OriginalFamily");
const { outputItemsOf } = await import("@/components/originals/OriginalBox");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
eq("AM2 its header", [MF_COPY.made(null), MF_COPY.made(0), MF_COPY.made(4), MF_COPY.made(4, 1)], ["Made from it", "Made from it · 0", "Made from it · 4", "Made from it · 4 · 1 saved"]);
eq("AM2 the Studio's names", [engineLabel("custom:krea2"), engineLabel("custom:character-swap")], ["Krea 2", "Pose control"]); // PC1 repin: the engine's new name
const [made] = outputItemsOf([{ id: ID, mode: "model", status: "completed", created_at: "2026-12-12T10:00:00Z", image_urls: ["https://storage.ascensuslab.com/g/a.png"], params: { run: { kind: "image" } } } as unknown as Parameters<typeof outputItemsOf>[0][number]]);
const html = (x: object) => renderToStaticMarkup(createElement(OriginalFamily, { original: [{ key: "o", url: "https://storage.ascensuslab.com/o.png" }] as never, outs: [{ ...made, ...x }] as never, where: "@a", onClose: () => {} }));
eq("AM2 a tile: who and the day on one line, the engine whole on its own; the Studio's engine before the model's name", /<span class="cap"><span class="a">Aria<\/span><span class="d">12 Dec<\/span><span class="e">Krea 2<\/span><\/span>/.test(html({ names: ["Aria"], name: "Image · Qwen Image Edit Plus", engine: "Krea 2" })), true);
eq("AM2 … without a Studio stamp its own name; nobody named: the engine takes the line", /<span class="cap anon"><span class="d">12 Dec<\/span><span class="e">Reel remix<\/span><\/span>/.test(html({ names: [], name: "Reel remix" })), true);
const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const css = src("components/originals/originals.css");
eq("AM2 the engine wraps to two lines, the day stays on a phone", [/\.mf-tile \.cap \.e\{[^}]*-webkit-line-clamp:2/.test(css), css.includes(".cap .d{display:none}")], [true, false]);
eq("RS2 the made grid's rows keep their tiles' height (it scrolls, never squeezes them over each other), the skeleton's too", [
  /\.mf-grid\{[^}]*overflow:auto;[^}]*grid-auto-rows:max-content/.test(css), /\.mf-tile\{[^}]*aspect-ratio:9\/16/.test(css), /\.mf-tile\.sk\{[^}]*(?:height|aspect-ratio)/.test(css),
  (src("components/originals/OriginalFamily.tsx").match(/className="mf-grid"/g) ?? []).length,
], [true, true, false, 2]);
eq("AM2 a badge never paints over the rows its grid scrolls under: each tile that holds one (Hub, Studio Trending, Saved; By original; the Studio's Saved) is its own layer", [
  /^\.og-wrap,\.og-tile,\.src-tile\{isolation:isolate\}$/m.test(css), ...["components/trending/TrendingPage.tsx", "components/saved/SavedPage.tsx"].map((p) => src(p).includes('<div className="og-wrap">')),
  src("components/originals/OriginalsView.tsx").includes("className={`og-tile"), src("components/studio/play/source/SourcePane.tsx").includes("`src-tile"),
], [true, true, true, true, true]);
eq("AM2 one rule: the page, the badge's route and AM1 read madeOutputs.ts; no host counts runs", [
  src("components/originals/OriginalBox.tsx").includes("outputsOfGeneration(r) > 0"), src("lib/madeOutputsServer.ts").includes("n: outputsOfRow(r)"), src("lib/studio/alreadyMadeServer.ts").includes("readOutputs("), src("app/api/originals/route.ts").includes("countOutputs("),
  ["components/trending/TrendingPage.tsx", "components/studio/play/source/SourcePane.tsx", "components/saved/SavedPage.tsx", "components/originals/OriginalsView.tsx"].some((p) => /<(UsesBadge|DoneTag)[^>]* n=/.test(src(p))),
], [true, true, true, true, false]);

// BY1 (2026-12-18 — the owner: "we dont see who made the reel in lightbox"): an opened generation's last Info row says who
// made it (the Feed's "By | Simon · 17 Dec", team mode only: feed/rowMakers.ts useByOf) wherever the Lightbox of our
// outputs is built off the Feed's items; the original's Made from line says who posted it
const { originalFromOf } = await import("@/components/originals/OriginalBox");
const post = (handle: string, kind: string) => ({ author_handle: handle, media: [{ url: "https://storage.ascensuslab.com/trending/instagram/x/0.mp4", kind }] }) as never;
eq("BY1 the original's line: who posted it (a reel, a picture; the @ never doubled); no handle → as before", [
  originalFromOf(post("carolinezalog", "video"), 0)?.meta, originalFromOf(post("@carolinezalog", "image"), 0)?.meta, originalFromOf(post("", "video"), 0)?.meta, originalFromOf(post(" ", "image"), 0)?.meta,
], ["Reel by @carolinezalog", "Picture by @carolinezalog", "The reel it was made from", "The picture it was made from"]);
eq("BY1 the By row in every Lightbox of our outputs: Made from this (the badge, Already made), By original, her page's Made with, ⌘K's opened id", [
  /const byOf = useByOf\(outs \?\? NO_OUTS\);/.test(src("components/originals/OriginalFamily.tsx")) && /lightboxItemsOf\(outs, outs, byOf\)/.test(src("components/originals/OriginalFamily.tsx")),
  /const byOf = useByOf\(made \?\? NO_MADE\);/.test(src("components/originals/OriginalsView.tsx")),
  /const byOf = useByOf\(items\);/.test(src("components/characters/MadeWith.tsx")) && /, items, byOf\), \[items, byOf\]\)/.test(src("components/characters/MadeWith.tsx")),
  /const byOf = useByOf\(all\);/.test(src("components/mediaOpen/MediaOpener.tsx")) && /all,\s*byOf,\s*\)\.map/.test(src("components/mediaOpen/MediaOpener.tsx")),
], [true, true, true, true]);
{
  const { useByOf } = await import("@/components/feed/rowMakers");
  const { TeamProvider } = await import("@/lib/useTeam");
  const { soloSeed } = await import("@/lib/team");
  let got: unknown[] = [];
  const Probe = () => {
    const byOf = useByOf([made]);
    got = [typeof byOf, byOf ? byOf(made) : null];
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  const solo = got;
  const two = { ...soloSeed("acc", "Ascensus Lab"), mode: true, people: [{ id: "p1", name: "daniel" }, { id: "p2", name: "Simon" }] } as never;
  renderToStaticMarkup(createElement(TeamProvider, { team: two, children: createElement(Probe) }));
  eq("BY1 useByOf: an individual account → no row (undefined, nothing read); a team before its read → no row yet (null, never a wrong name)", [solo, got], [["undefined", null], ["function", null]]);
}

console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);
