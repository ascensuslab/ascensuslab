// Media ids golden (MI1, 2026-12-14 — Bartolic: "everytime theres a thing in lightbox it must have a unique id" · "this
// all goes back to where its stored in database … same img must not have multiple ids"): offline, pure + a fake database.
//   A  the rules (lib/mediaIds.ts): a generation's file (#n = its place in image_urls), a Trending post / picture, a step's
//      file, a file no row stores (its key), the Trending places a key names, the body read back
//   B  the reads (lib/mediaIdsServer.ts resolveMediaIds) on a fake database: each table's file → its row's id, the account
//      scope, a step file by its run token, the fallback, and ONE id for one file whichever page hands it over
//   C  the Lightbox (source): the top bar and Copy id take the stored id, "Copied" only when the clipboard took it
//                                                                           npm run media-ids:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  fileUrlOf,
  generationMediaId,
  keyIdOf,
  mediaIndexOf,
  readMediaIdsBody,
  runTokensIn,
  segCandidates,
  stepMediaId,
  trendingMediaId,
  trendingPlaceOf,
  uuidsIn,
} from "@/lib/mediaIds";
import { resolveMediaIds } from "@/lib/mediaIdsServer";
import { lbItemOf } from "@/components/trending/trendingModel";
import { pageIdOf } from "@/components/lightbox/lightboxModel";

process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.ascensuslab.com";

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

const S = "https://storage.ascensuslab.com";
const ACC = "561c2781-1ac1-4914-8501-82ccb4669f37";
const OTHER = "99999999-1ac1-4914-8501-82ccb4669f37";
const CHAR = "22c3723c-eb50-47ec-9d88-a4d26c81e7aa";
const G1 = "6b1f5e21-86dc-8b0f-8b69-d0fac6e3f743";
const G4 = "8eeaf709-cef4-8c09-8096-1850f3b54dd9";
const RUN = "aa2a7fe7-eab4-4832-ab72-4c215b7d35d6";
const SPLIT = "f372002b-fd6f-81a6-9e03-818c6cc286a3";
const one = `${S}/characters/${ACC}/${CHAR}/videos/${G1}/output_0.mp4`;
const swap = (f: string) => `${S}/characters/${ACC}/${CHAR}/swaps/${G4}/${f}`;
const swapFiles = [swap("output_0.png"), swap("raw_0.png"), swap("output_1.png"), swap("raw_1.png")];

// ── A the rules ──
check("A1 a one-file row: its id", generationMediaId(G1, [one], one), G1);
check("A2 a swap row's second take: '#3' (its place in image_urls: output_0, raw_0, output_1)", generationMediaId(G4, swapFiles, swap("output_1.png")), `${G4}#3`);
check("A3 …its first: '#1' (a row with several files always says which)", generationMediaId(G4, swapFiles, swap("output_0.png")), `${G4}#1`);
check("A4 the old host and a cache buster name the same file", generationMediaId(G4, swapFiles, swap("raw_1.png").replace("storage.ascensuslab.com", "storage.realstagram.ai") + "?v=2"), `${G4}#4`);
check("A5 trendingMediaId: a reel, a one-picture post → the post; a carousel's picture → '<id>#<n>' (1-based)",
  [trendingMediaId("-100428:77", 0, 1), trendingMediaId("profile:instagram:P1", 2, 5), trendingMediaId("profile:instagram:P1", 0, 5), trendingMediaId("profile:instagram:P1#3", 0, 1)],
  ["-100428:77", "profile:instagram:P1#3", "profile:instagram:P1#1", "profile:instagram:P1#3"]);
check("A6 a step: its id; '#n' among several urls", [stepMediaId("s1", { url: "u" }, "u"), stepMediaId("s2", { urls: ["a", "b", "c"] }, "b")], ["s1", "s2#2"]);
check("A7 no row: the key without the root and the account", [keyIdOf(`${S}/uploads/${ACC}/1790457200795-e3b258df.png?x=1`), keyIdOf(`${S}/characters/${ACC}/${CHAR}/imports/a/C-F4/cutout.png`), keyIdOf(`${S}/trending/x/y/0.jpg`)],
  ["1790457200795-e3b258df.png", `${CHAR}/imports/a/C-F4/cutout.png`, "trending/x/y/0.jpg"]);
check("A8 segCandidates: every '_' either way (the store wrote ':' as '_')", segCandidates("profile_instagram_DU_b"), [
  "profile:instagram:DU:b", "profile:instagram:DU_b", "profile:instagram_DU:b", "profile:instagram_DU_b", "profile_instagram:DU:b", "profile_instagram:DU_b", "profile_instagram_DU:b", "profile_instagram_DU_b",
]);
check("A9 trendingPlaceOf: our copy (shared, a user's) gives the picture; the agency's own files are found by path; a highlight; not Trending → null", [
  trendingPlaceOf(`${S}/trending/instagram/profile_instagram_P1/2.jpg`),
  trendingPlaceOf(`${S}/uploads/${ACC}/trending/-100428_77/0.mp4`)?.n,
  trendingPlaceOf(`${S}/trends/media/-100428_8541_s3.jpg`),
  trendingPlaceOf(`https://ascensus-storage.example.dev/o/trends/profiles/instagram_clara.hedda/posts/Db1S_x_2.jpg`),
  trendingPlaceOf(`${S}/trends/profiles/instagram_coral.sharon/highlights/1796/2647.mp4`),
  trendingPlaceOf(one),
], [
  { table: "trending_items", ids: ["profile:instagram:P1", "profile:instagram_P1", "profile_instagram:P1", "profile_instagram_P1"], n: 2 },
  0,
  { table: "trending_items", ids: ["-100428:8541", "-100428_8541"], n: null },
  { table: "trending_items", ids: ["profile:instagram:Db1S_x", "profile:instagram:Db1S_x_2"], n: null },
  { table: "trending_highlights", ids: ["highlight:instagram:1796"], n: null },
  null,
]);
check("A10 mediaIndexOf: by path, our host or the agency's /o/", [mediaIndexOf([{ url: "https://a.dev/o/trends/m/x_s1.jpg" }, { url: "https://a.dev/o/trends/m/x_s2.jpg" }], `${S}/trends/m/x_s2.jpg`), mediaIndexOf([], "x")], [1, -1]);
check("A11 the run a worker file names: its 8-hex token; a full run id is a UUID", [runTokensIn(`${S}/uploads/${ACC}/reel-aa2a7fe7-frame-1.png`), runTokensIn(`${S}/uploads/${ACC}/grid-${RUN}-1-3.png`), uuidsIn(`${S}/uploads/${ACC}/grid-${RUN}-1-3.png`)],
  [["aa2a7fe7"], [], [ACC, RUN]]);
check("A12 the body: https URLs, 1–100, each file once (no query)", [
  readMediaIdsBody({ urls: [one, `${one}?v=1`] }), readMediaIdsBody({ urls: [] }), readMediaIdsBody({ urls: ["blob:x"] }), readMediaIdsBody({ urls: Array(101).fill(one) }), readMediaIdsBody(null),
], [[one], null, null, null, null]);
check("A13 fileUrlOf drops the query and the fragment", fileUrlOf(`${one}?v=3#t=2`), one);

// ── B the reads, on a fake database ──
type Row = Record<string, unknown>;
const DB: Record<string, Row[]> = {
  generations: [
    { id: G1, user_id: ACC, image_urls: [one] },
    { id: G4, user_id: ACC, image_urls: swapFiles },
    { id: "c0000000-0000-4000-8000-000000000001", user_id: ACC, image_urls: [`${S}/characters/${ACC}/${CHAR}/carousels/k1/pro_2.jpg`] },
    { id: "d0000000-0000-4000-8000-000000000001", user_id: OTHER, image_urls: [`${S}/uploads/${OTHER}/theirs.png`] },
  ],
  character_assets: [{ id: "a1", user_id: ACC, url: `${S}/characters/${ACC}/${CHAR}/refs/face.png`, nobg_url: `${S}/characters/${ACC}/${CHAR}/refs/face.nobg.png` }],
  wardrobe_items: [{ id: "w1", user_id: ACC, url: `${S}/uploads/${ACC}/wardrobe/dress.jpg` }],
  workflow_steps: [
    { id: "s-frame", user_id: ACC, run_id: RUN, created_at: "2026-12-14T01:00:00Z", outputs: { url: `${S}/uploads/${ACC}/reel-aa2a7fe7-frame-1.png` } },
    { id: "s-later", user_id: ACC, run_id: RUN, created_at: "2026-12-14T02:00:00Z", outputs: { url: `${S}/uploads/${ACC}/reel-aa2a7fe7-frame-1.png` } },
    // a grid's cuts are named by the STEP's id (checked on the live data 2026-12-14), not the run's
    { id: SPLIT, user_id: ACC, run_id: "f4757de1-3002-4fe5-ae0c-0583e7cbb085", created_at: "2026-12-14T01:30:00Z", outputs: { urls: [1, 2, 3, 4].map((k) => `${S}/uploads/${ACC}/grid-${SPLIT}-1-${k}.png`) } },
    { id: "s-swap", user_id: ACC, run_id: RUN, created_at: "2026-12-14T03:00:00Z", outputs: { url: swap("output_1.png") } },
  ],
  trending_items: [
    { id: "profile:instagram:P1", media_count: 3, media: [1, 2, 3].map((k) => ({ url: `https://a.dev/o/trends/profiles/instagram_h/posts/P1_${k}.jpg` })) },
    { id: "-100428:77", media_count: 1, media: [{ url: `${S}/trends/media/-100428_77.mp4` }] },
    // a reel whose post id itself ends in "_<digits>" (the live data has one: DYXXQJKsE_5)
    { id: "profile:instagram:R_5", media_count: 1, media: [{ url: `${S}/trends/profiles/instagram_h/R_5.mp4` }] },
  ],
  trending_highlights: [],
};
const asked: string[] = [];
function fakeAdmin() {
  const from = (table: string) => {
    const preds: ((r: Row) => boolean)[] = [];
    let order: string | null = null;
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => (preds.push((r) => r[c] === v), b),
      in: (c: string, vs: unknown[]) => (preds.push((r) => vs.includes(r[c])), b),
      overlaps: (c: string, vs: unknown[]) => (preds.push((r) => Array.isArray(r[c]) && (r[c] as unknown[]).some((x) => vs.includes(x))), b),
      or: (expr: string) => {
        const ins = /run_id\.in\.\(([^)]*)\)/.exec(expr)?.[1].split(",") ?? [];
        const own = /(?:^|,)id\.in\.\(([^)]*)\)/.exec(expr)?.[1].split(",") ?? [];
        const ranges = [...expr.matchAll(/and\(run_id\.gte\.([^,]+),run_id\.lte\.([^)]+)\)/g)].map((m) => [m[1], m[2]]);
        preds.push((r) => ins.includes(r.run_id as string) || own.includes(r.id as string) || ranges.some(([a, z]) => (r.run_id as string) >= a && (r.run_id as string) <= z));
        return b;
      },
      order: (c: string) => ((order = c), b),
      limit: () => b,
      then: (ok: (v: { data: Row[]; error: null }) => unknown) => {
        asked.push(table);
        const rows = (DB[table] ?? []).filter((r) => preds.every((p) => p(r)));
        if (order) rows.sort((x, y) => String(x[order!]).localeCompare(String(y[order!])));
        return Promise.resolve({ data: rows, error: null }).then(ok);
      },
    };
    return b;
  };
  return { from } as never;
}

const upload = `${S}/uploads/${ACC}/1790457200795-e3b258df.png`;
const theirs = `${S}/uploads/${OTHER}/theirs.png`;
const ask = [
  one, swap("output_1.png"), `${S}/characters/${ACC}/${CHAR}/carousels/k1/pro_2.jpg`,
  `${S}/characters/${ACC}/${CHAR}/refs/face.png`, `${S}/characters/${ACC}/${CHAR}/refs/face.nobg.png`, `${S}/uploads/${ACC}/wardrobe/dress.jpg`,
  `${S}/uploads/${ACC}/reel-aa2a7fe7-frame-1.png`, `${S}/uploads/${ACC}/grid-${SPLIT}-1-3.png`,
  `${S}/trending/instagram/profile_instagram_P1/2.jpg`, "https://a.dev/o/trends/profiles/instagram_h/posts/P1_3.jpg", `${S}/trends/media/-100428_77.mp4`, `${S}/trends/profiles/instagram_h/R_5.mp4`,
  upload, theirs,
];
const ids = await resolveMediaIds(fakeAdmin(), ACC, ask);
check("B1 every file asked gets its row's id", ask.map((u) => ids[u]), [
  G1, `${G4}#3`, "c0000000-0000-4000-8000-000000000001",
  "a1", "a1", "w1",
  "s-frame", `${SPLIT}#3`,
  "profile:instagram:P1#3", "profile:instagram:P1#3", "-100428:77", "profile:instagram:R_5",
  "1790457200795-e3b258df.png", "theirs.png",
]);
check("B2 a file the swap STEP also names is the generation's (one id, the row that stores it)", ids[swap("output_1.png")], `${G4}#3`);
check("B3 a step file two steps name: the earlier step's", ids[`${S}/uploads/${ACC}/reel-aa2a7fe7-frame-1.png`], "s-frame");
check("B4 another account's row is never read: its file gets its key", ids[theirs], "theirs.png");
check("B5 each table asked once for the whole set (generations twice: by id, then by file)", asked.sort(), ["character_assets", "character_assets", "generations", "generations", "trending_items", "wardrobe_items", "workflow_steps"].sort());
// one file, one id: the Hub's own item for the carousel's third picture = our copy of it = the agency's file
const hub = lbItemOf({ item: { id: "profile:instagram:P1", type: "carousel", network: "instagram", author_handle: "h", media: DB.trending_items[0].media, tags: [], status: "todo" }, recreated: { done: false, run: null }, character: null, views: null } as never, (s) => s, 2);
check("B6 the Hub's picture 3 (dbId) = our copy's = the agency file's — ONE id", [pageIdOf(hub), ids[`${S}/trending/instagram/profile_instagram_P1/2.jpg`], ids["https://a.dev/o/trends/profiles/instagram_h/posts/P1_3.jpg"]], Array(3).fill("profile:instagram:P1#3"));

// ── C the Lightbox ──
const ROOT = process.cwd();
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
const lb = src("src/components/lightbox/Lightbox.tsx");
const plb = src("src/components/lightbox/PhoneLightbox.tsx");
const store = src("src/components/lightbox/mediaIdStore.ts");
check("C1 the top bar shows the stored id (desktop and phone), never the page's words", [
  /<span className="id" title=\{lid\.id \?\? undefined\} data-media-id=\{lid\.id \?\? ""\}>\{lid\.shown\}<\/span>/.test(lb), /<span className="id" title=\{lid\.id \?\? undefined\} data-media-id=\{lid\.id \?\? ""\}>\{lid\.shown\}<\/span>/.test(plb),
  /<span className="id">\{item\.id\}<\/span>/.test(lb + plb),
], [true, true, false]);
check("C2 Copy id copies it through writeClipboard and says Copied only when it got there; nothing writes the clipboard on its own", [
  /onClick=\{\(e\) => lid\.copy\(e\.currentTarget\)\}/.test(lb), /lid\.copy\(e\.currentTarget\)/.test(plb), /writeClipboard\(id \?\? mediaIdFor\(item\), near\)\.then\(\(ok\) =>/.test(store),
  /said\.ok \? LB_COPY\.copied : LB_COPY\.copyFailed/.test(store), /navigator\.clipboard/.test(lb + plb),
], [true, true, true, true, false]);

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
