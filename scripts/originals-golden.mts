// Originals golden (OG1, 2026-12-03 — src/lib/originals.ts): which Trending originals a run names, and the tiles'
// counts. Offline, pure.                                                   npm run originals:golden   (exit 0 = all passed)
import { MAX_ORIGINALS, agencyFilesOf, storagePathOf, runsFor, segId, originKey, originOfUrl, originalsOf, readOriginKey, runsOf, usedOriginals, usesOf } from "@/lib/originals";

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

console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);
