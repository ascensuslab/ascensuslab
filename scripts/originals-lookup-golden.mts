// OL1 (2026-12-14, docs/changes/2026-12-14-originals-lookup-ol1.md): the agency files' originals and the stored ids'
// items, read by the primary key.
//   (a) the pure rules on the live table's real shapes: lib/originals.ts candidateIdsOfPath / idCandidatesOfStored /
//       pathShapeOf / chunksOf
//   (b) lib/originalsServer.ts originalsOfFiles BY BEHAVIOUR on a fake service client that records every read: a run with
//       no agency file reads nothing; the files' candidates in ONE in("id") read (no media scan, no LIKE), each id once;
//       OG1c's check kept (the item's media on the file's path, any host; another path, Adam's workers.dev copy → none);
//       the hits in the files' order; a layout the rule does not know → OG1c's media look-up for that path alone + one
//       warning naming the layout (no account, no id); a failed read never throws
//   (c) realIdsOfStored (GET /api/originals) BY BEHAVIOUR: the candidates in in("id") reads of ID_CHUNK, no LIKE, the
//       segId check, null where none, a failed read → null, the answer in the asked order
//   (d) the wiring: the route uses it (no LIKE; the answer's shape as before), the run route still awaits the look-up
//       before the run is written
//                                                                  npm run originals-lookup:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const O = await import("@/lib/originals");
const S = await import("@/lib/originalsServer");
const { candidateIdsOfPath, idCandidatesOfStored, pathShapeOf, chunksOf, segId, MAX_ORIGINALS } = O;

// ── (a) the pure rules (the shapes are the live table's, 2026-12-14) ──
{
  const cases: Array<[string, string[] | null]> = [
    ["trends/media/-1004285810078_7817.mp4", ["-1004285810078:7817"]], // a Telegram reel
    ["trends/media/-1004285810078_7817_s2.jpg", ["-1004285810078:7817"]], // a Telegram album's second file (k = n + 1)
    ["trends/profiles/instagram_iam_fanny__/posts/DUvhfwADFtu_2.jpg", ["profile:instagram:DUvhfwADFtu_2", "profile:instagram:DUvhfwADFtu"]], // a handle with underscores; a post's picture
    ["trends/profiles/instagram_lourivefr/Dd4MpbYgM9I.mp4", ["profile:instagram:Dd4MpbYgM9I"]], // a profile's reel
    ["trends/profiles/instagram_x/Df6v-g3_hy9m.mp4", ["profile:instagram:Df6v-g3_hy9m"]], // a shortcode with - and _
    ["trends/profiles/instagram_x/posts/Ab_12_3.jpg", ["profile:instagram:Ab_12_3", "profile:instagram:Ab_12"]], // a post id ending in _<digits>
    ["trends/profiles/tiktok_more.alisaa/7706070901078478102.mp4", ["profile:tiktok:7706070901078478102"]], // TikTok digits, a dotted handle
    ["trends/other/a/b.jpg", null],
    ["trends/media/a/b.jpg", null],
    ["trends/profiles/instagram/x.jpg", null],
    ["o/trends/profiles/instagram_x/y.mp4", null],
  ];
  for (const [path, want] of cases) check(`(a) candidateIdsOfPath ${path}`, candidateIdsOfPath(path), want);
  check("(a) pathShapeOf keeps the layout's first folders, no name", [pathShapeOf("trends/newlayout/acct_123/abc.jpg"), pathShapeOf("trends/x.mp4")], ["trends/newlayout/*/*.jpg", "trends/*.mp4"]);
  const stored: Array<[string, string[]]> = [
    ["-1004285810078_3930", ["-1004285810078:3930"]],
    ["profile_instagram_DbJNVeiEaW-", ["profile:instagram:DbJNVeiEaW-", "profile_instagram:DbJNVeiEaW-"]],
    ["profile_instagram_Ab_cd", ["profile:instagram:Ab:cd", "profile:instagram:Ab_cd", "profile_instagram_Ab:cd"]],
    ["profile_tiktok_7702473825102974240", ["profile:tiktok:7702473825102974240", "profile_tiktok:7702473825102974240"]],
  ];
  for (const [s, want] of stored) check(`(a) idCandidatesOfStored ${s}`, idCandidatesOfStored(s), want);
  check("(a) every stored id's candidates write back to it (segId)", stored.every(([s]) => idCandidatesOfStored(s).every((c) => segId(c) === s)), true);
  check("(a) chunksOf", [chunksOf([1, 2, 3, 4, 5], 2), chunksOf([], 3), chunksOf([1], 100)], [[[1, 2], [3, 4], [5]], [], [[1]]]);
  check("(a) the chunk size", S.ID_CHUNK, 100);
}

// ── the fake service client: every read recorded ──
type Item = { id: string; media: { url: string }[] | null };
type Call = { table: string; cols: string; in?: [string, string[]]; or?: string; limit?: number; like?: unknown[]; eq?: unknown[] };
function fakeAdmin(items: Item[], opts: { failIn?: boolean; failOr?: boolean; order?: "reverse" } = {}) {
  const calls: Call[] = [];
  const admin = {
    from(table: string) {
      const c: Call = { table, cols: "" };
      calls.push(c);
      const pick = (i: Item) => (c.cols === "id" ? { id: i.id } : { id: i.id, media: i.media });
      const run = () => {
        if (c.like || c.eq) return { data: null, error: { message: "not this read" } };
        if (c.in) {
          if (opts.failIn) return { data: null, error: { message: "in failed" } };
          const want = new Set(c.in[1]);
          const rows = items.filter((i) => want.has(i.id)).map(pick);
          return { data: opts.order === "reverse" ? rows.reverse() : rows, error: null };
        }
        if (c.or) {
          if (opts.failOr) return { data: null, error: { message: "or failed" } };
          const urls = [...c.or.matchAll(/media\.cs\.(\[\{.*?\}\])/g)].map((m) => (JSON.parse(m[1]) as { url: string }[])[0].url);
          return { data: items.filter((i) => (i.media ?? []).some((m) => urls.includes(m.url))).slice(0, c.limit ?? 1e9).map(pick), error: null };
        }
        return { data: items.map(pick), error: null };
      };
      const b = {
        select(cols: string) { c.cols = cols; return b; },
        in(col: string, vals: string[]) { c.in = [col, [...vals]]; return b; },
        or(expr: string) { c.or = expr; return b; },
        limit(n: number) { c.limit = n; return b; },
        like(...a: unknown[]) { c.like = a; return b; },
        eq(...a: unknown[]) { c.eq = a; return b; },
        then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
          return Promise.resolve(run()).then(res, rej);
        },
      };
      return b;
    },
  };
  return { admin: admin as unknown as SupabaseClient, calls };
}
const H = "https://storage.ascensuslab.com/";
const OLD = "https://storage.realstagram.ai/";
const W = "https://ascensus-storage.adam-mgmt-pro.workers.dev/o/";
const ITEMS: Item[] = [
  { id: "-1004285810078:7817", media: [{ url: `${H}trends/media/-1004285810078_7817.mp4` }] },
  { id: "-1004285810078:7900", media: [{ url: `${H}trends/media/-1004285810078_7900_s1.jpg` }, { url: `${H}trends/media/-1004285810078_7900_s2.jpg` }] },
  { id: "profile:instagram:DUvhfwADFtu", media: [{ url: `${H}trends/profiles/instagram_iam_fanny__/posts/DUvhfwADFtu_1.jpg` }, { url: `${H}trends/profiles/instagram_iam_fanny__/posts/DUvhfwADFtu_2.jpg` }] },
  { id: "profile:instagram:Dd4MpbYgM9I", media: [{ url: `${OLD}trends/profiles/instagram_lourivefr/Dd4MpbYgM9I.mp4` }] }, // stored on the old host: the path decides
  { id: "profile:instagram:Moved", media: [{ url: `${H}trends/profiles/instagram_x/posts/Moved_9.jpg` }] }, // found by id, its media on another path
  { id: "profile:instagram:OnWorker", media: [{ url: `${W}trends/profiles/instagram_x/OnWorker.mp4` }] }, // Adam's workers.dev copy (o/…): not this path
  { id: "profile:tiktok:7702473825102974240", media: [{ url: `${H}trends/profiles/tiktok_x/7702473825102974240.mp4` }] },
  { id: "x:new", media: [{ url: `${H}trends/newlayout/acct_123/abc.jpg` }] }, // a layout the rule does not know
];
const warns: string[] = [];
const realWarn = console.warn;
console.warn = (...a: unknown[]) => void warns.push(a.map(String).join(" "));
const reads = (calls: Call[]) => ({ byId: calls.filter((c) => c.in).length, media: calls.filter((c) => c.or).length, like: calls.filter((c) => c.like).length, other: calls.filter((c) => !c.in && !c.or && !c.like).length });

// ── (b) originalsOfFiles ──
{
  const none = fakeAdmin(ITEMS);
  check("(b) no agency file: nothing read, nothing found", [await S.originalsOfFiles(none.admin, []), none.calls.length], [[], 0]);

  const files = [
    `${H}trends/media/-1004285810078_7817.mp4`,
    `${H}trends/media/-1004285810078_7900_s2.jpg`,
    `${OLD}trends/profiles/instagram_iam_fanny__/posts/DUvhfwADFtu_2.jpg`, // the file named on the old host: its path decides
    `${H}trends/profiles/instagram_lourivefr/Dd4MpbYgM9I.mp4`,
    `${H}trends/profiles/tiktok_x/7702473825102974240.mp4`,
  ];
  const f = fakeAdmin(ITEMS, { order: "reverse" });
  warns.length = 0;
  const got = await S.originalsOfFiles(f.admin, files);
  check("(b) the originals, in the files' order (whatever order the rows come in)", got, ["-1004285810078:7817#0", "-1004285810078:7900#1", "profile:instagram:DUvhfwADFtu#1", "profile:instagram:Dd4MpbYgM9I#0", "profile:tiktok:7702473825102974240#0"]);
  check("(b) ONE read by id (no media scan, no LIKE), of trending_items' id + media", [reads(f.calls), f.calls[0]?.table, f.calls[0]?.cols, f.calls[0]?.in?.[0]], [{ byId: 1, media: 0, like: 0, other: 0 }, "trending_items", "id, media", "id"]);
  check("(b) …its ids: every candidate once", f.calls[0]?.in?.[1], ["-1004285810078:7817", "-1004285810078:7900", "profile:instagram:DUvhfwADFtu_2", "profile:instagram:DUvhfwADFtu", "profile:instagram:Dd4MpbYgM9I", "profile:tiktok:7702473825102974240"]);
  check("(b) no warning for known layouts", warns, []);

  const dup = fakeAdmin(ITEMS);
  const both = await S.originalsOfFiles(dup.admin, [`${H}trends/profiles/instagram_iam_fanny__/posts/DUvhfwADFtu_1.jpg`, `${H}trends/profiles/instagram_iam_fanny__/posts/DUvhfwADFtu_2.jpg`, `${OLD}trends/profiles/instagram_iam_fanny__/posts/DUvhfwADFtu_1.jpg`]);
  check("(b) two pictures of one post (and one file on both hosts): the post read once, each picture once", [both, dup.calls.length, dup.calls[0]?.in?.[1]], [["profile:instagram:DUvhfwADFtu#0", "profile:instagram:DUvhfwADFtu#1"], 1, ["profile:instagram:DUvhfwADFtu_1", "profile:instagram:DUvhfwADFtu", "profile:instagram:DUvhfwADFtu_2"]]);

  const chk = fakeAdmin(ITEMS);
  check("(b) OG1c's check kept: an item found by id whose media is on another path → none; Adam's workers.dev copy (o/…) → none", [
    await S.originalsOfFiles(chk.admin, [`${H}trends/profiles/instagram_x/Moved.mp4`, `${H}trends/profiles/instagram_x/OnWorker.mp4`]), chk.calls.length,
  ], [[], 1]);

  const many = fakeAdmin(ITEMS);
  const forty = Array.from({ length: 45 }, (_, i) => `${H}trends/profiles/instagram_x/posts/P${i}_1.jpg`);
  await S.originalsOfFiles(many.admin, forty);
  check("(b) at most MAX_ORIGINALS files: 40 × 2 candidates = 80 → one read (it never reaches ID_CHUNK)", [MAX_ORIGINALS, many.calls.length, many.calls[0]?.in?.[1].length], [40, 1, 80]);

  const unk = fakeAdmin(ITEMS);
  warns.length = 0;
  const mixed = await S.originalsOfFiles(unk.admin, [`${H}trends/newlayout/acct_123/abc.jpg`, `${H}trends/media/-1004285810078_7817.mp4`]);
  const orCall = unk.calls.find((c) => c.or);
  check("(b) a layout the rule does not know: OG1c's media look-up for that path alone (both hosts, limit 5) beside the read by id", [
    reads(unk.calls), orCall?.or, orCall?.limit, unk.calls.find((c) => c.in)?.in?.[1], mixed,
  ], [{ byId: 1, media: 1, like: 0, other: 0 }, `media.cs.${JSON.stringify([{ url: `${H}trends/newlayout/acct_123/abc.jpg` }])},media.cs.${JSON.stringify([{ url: `${OLD}trends/newlayout/acct_123/abc.jpg` }])}`, 5, ["-1004285810078:7817"], ["x:new#0", "-1004285810078:7817#0"]]);
  check("(b) …and ONE warning naming the layout, not the account or the file", [warns.length, warns[0]?.includes("trends/newlayout/*/*.jpg"), /acct_123|abc|561c2781/.test(warns[0] ?? "")], [1, true, false]);

  const bad = fakeAdmin(ITEMS, { failIn: true });
  warns.length = 0;
  let threw = false;
  let res: string[] = [];
  try {
    res = await S.originalsOfFiles(bad.admin, [`${H}trends/media/-1004285810078_7817.mp4`]);
  } catch {
    threw = true;
  }
  check("(b) a failed read: never throws, nothing found, one warning", [threw, res, warns.length, warns[0]?.startsWith("originals: the agency files could not be looked up")], [false, [], 1, true]);
}

// ── (c) realIdsOfStored (GET /api/originals) ──
{
  const items: Item[] = [
    { id: "-1004285810078:3930", media: null },
    { id: "profile:instagram:DbJNVeiEaW-", media: null },
    { id: "profile:instagram:Ab_cd", media: null },
    { id: "profile:tiktok:7702473825102974240", media: null },
  ];
  const a = fakeAdmin(items);
  const asked = ["profile_instagram_Ab_cd", "-1004285810078_3930", "gone_1", "profile_instagram_DbJNVeiEaW-", "profile_tiktok_7702473825102974240"];
  check("(c) the real ids in the asked order, null for one with no item", await S.realIdsOfStored(a.admin, asked), ["profile:instagram:Ab_cd", "-1004285810078:3930", null, "profile:instagram:DbJNVeiEaW-", "profile:tiktok:7702473825102974240"]);
  check("(c) ONE read by id (no LIKE), of trending_items' id; every candidate once", [reads(a.calls), a.calls[0]?.table, a.calls[0]?.cols, a.calls[0]?.in?.[1].length, new Set(a.calls[0]?.in?.[1]).size], [{ byId: 1, media: 0, like: 0, other: 0 }, "trending_items", "id", 9, 9]);
  const lots = Array.from({ length: 120 }, (_, i) => `-1004285810078_${1000 + i}`);
  const b = fakeAdmin(lots.map((s) => ({ id: s.replace("_", ":"), media: null })));
  const got = await S.realIdsOfStored(b.admin, lots);
  check("(c) 120 ids → 120 candidates → reads of 100 + 20, every id found", [b.calls.map((c) => c.in?.[1].length), got.every((x, i) => x === lots[i].replace("_", ":"))], [[100, 20], true]);
  const max = Array.from({ length: 200 }, (_, i) => `profile_instagram_P${i}_x`);
  const m = fakeAdmin([]);
  await S.realIdsOfStored(m.admin, max);
  check("(c) the route's 200 ids (3 candidates each) → 6 reads of ≤ 100", [m.calls.length, m.calls.every((c) => (c.in?.[1].length ?? 0) <= 100)], [6, true]);
  const f = fakeAdmin(items, { failIn: true });
  let threw = false;
  let res: unknown = null;
  try {
    res = await S.realIdsOfStored(f.admin, ["-1004285810078_3930"]);
  } catch {
    threw = true;
  }
  check("(c) a failed read → null for its ids, no throw (as a failed LIKE)", [threw, res], [false, [null]]);
  const e = fakeAdmin(items);
  check("(c) nothing asked → nothing read", [await S.realIdsOfStored(e.admin, []), e.calls.length], [[], 0]);
}

// ── (d) the wiring ──
{
  const route = src("src/app/api/originals/route.ts");
  check("(d) GET /api/originals: realIdsOfStored for the ids not found as they are; no LIKE; the answer's shape as before", [
    /const missing = ids\.filter\(\(id\) => !got\.has\(id\) && id\.includes\("_"\) && !id\.includes\("%"\)\);\s*if \(missing\.length\) \{\s*const real = await realIdsOfStored\(createAdminClient\(\), missing\);\s*const more = await source\.getMany\(real\.filter\(\(x\): x is string => !!x\)\);\s*for \(const \[id, it\] of more\) got\.set\(id, it\);/.test(route),
    /\.like\(/.test(route), route.includes("NextResponse.json({ items: [...got.values()] }"),
  ], [true, false, true]);
  const server = src("src/lib/originalsServer.ts");
  check("(d) originalsServer: no LIKE; OG1c's host list as before (brand golden's allow line)", [/\.like\(/.test(server), /^const HOSTS = \["https:\/\/storage\.ascensuslab\.com\/", "https:\/\/storage\.realstagram\.ai\/"\];$/m.test(server)], [false, true]);
  const h = src("src/app/api/workflows/_lib/handlers.ts");
  check("(d) the run route still awaits the look-up before the run is written", /const originals = \[\.\.\.new Set\(\[\.\.\.originalsOf\(values, itemValues, usedPage\), \.\.\.\(await d\.originalsOfFiles\(admin, agencyFilesOf\(values, itemValues, usedPage\)\)\)\]\)\]\.slice\(0, MAX_ORIGINALS\);\s*const run = await d\.createRun\(/.test(h), true);
}

console.warn = realWarn;
console.log(`originals-lookup golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
