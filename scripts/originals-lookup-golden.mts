// OL1 (2026-12-14, docs/changes/2026-12-14-originals-lookup-ol1.md): the agency files' originals and the stored ids'
// items, read by the primary key.
//   (a) the pure rules on the live table's real shapes: lib/originals.ts candidateIdsOfPath / idCandidatesOfStored /
//       pathShapeOf / chunksOf
//   (b) lib/originalsServer.ts originalsOfFiles BY BEHAVIOUR on a fake service client that records every read: a run with
//       no agency file reads nothing; the files' candidates in ONE in("id") read (no media scan, no LIKE), each id once;
//       OG1c's check kept (the item's media on the file's path, any host; another path → none; TD1b: the same key at Adam's Worker → found);
//       the hits in the files' order; a layout the rule does not know → OG1c's media look-up for that path alone + one
//       warning naming the layout (no account, no id); a failed read never throws
//   (c) realIdsOfStored (GET /api/originals) BY BEHAVIOUR: the candidates in in("id") reads of ID_CHUNK, no LIKE, the
//       segId check, null where none, a failed read → null, the answer in the asked order
//   (d) the wiring: the route uses it (no LIKE; the answer's shape as before), the run route still awaits the look-up
//       before the run is written
// OL2 (2026-12-14, docs/changes/2026-12-14-originals-lookup-ol2.md):
//   (e) components/originals/readItems.ts readItems: the pages side by side (≤ ITEMS_LANES), merged in PAGE order when
//       they answer out of order; a failed page: its ids left out + its error (the first failed page's, by place)
//   (f) originalShownOf + the view's wiring: no tile says "Gone from Trending" before an answer that asked for its id
//   (g) lib/originalsServer.ts originalItems: the stored ids' candidates BESIDE the read of the ids as sent, only for ids
//       without a colon; OL1's route answer on every mix (in order); rounds; a failed items read throws as before
//   (h) lib/trending/stored.ts getMany: chunks side by side (≤ GET_MANY_LANES), the Map in chunk order when they answer
//       out of order, the same filters, the asks in chunk order, a failed chunk thrown where the old loop met it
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
  { id: "profile:instagram:OnWorker", media: [{ url: `${W}trends/profiles/instagram_x/OnWorker.mp4` }] }, // the feed names the Worker's address (o/…) of the same key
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
  check("(b) OG1c's check kept: an item found by id whose media is on another path → none; TD1b: the same key at Adam's Worker (o/…) → found", [
    await S.originalsOfFiles(chk.admin, [`${H}trends/profiles/instagram_x/Moved.mp4`, `${H}trends/profiles/instagram_x/OnWorker.mp4`]), chk.calls.length,
  ], [["profile:instagram:OnWorker#0"], 1]);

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
  // OL2 REPIN: the route's read moved into originalItems (section (g) pins it by behaviour); the body is the same JSON
  check("(d) GET /api/originals: originalItems, the same { items } body (now with a Server-Timing header); no LIKE", [
    /const items = await originalItems\(getSource\(user\.id\), createAdminClient\(\), ids, t\);/.test(route),
    /const body = JSON\.stringify\(\{ items \}\);/.test(route),
    /"Content-Type": "application\/json", "Cache-Control": "no-store", "Server-Timing": timingOf\(ORIGINALS_TIMING_PARTS, t\)/.test(route),
    /\.like\(/.test(route), /realIdsOfStored\(|\.getMany\(/.test(route),
  ], [true, true, true, false, false]);
  const server = src("src/lib/originalsServer.ts");
  check("(d) originalsServer: no LIKE; OG1c's host list as before (brand golden's allow line)", [/\.like\(/.test(server), /^const HOSTS = \["https:\/\/storage\.ascensuslab\.com\/", "https:\/\/storage\.realstagram\.ai\/"\];$/m.test(server)], [false, true]);
  const h = src("src/app/api/workflows/_lib/handlers.ts");
  check("(d) the run route still awaits the look-up before the run is written", /const originals = \[\.\.\.new Set\(\[\.\.\.originalsOf\(values, itemValues, usedPage\), \.\.\.\(await d\.originalsOfFiles\(admin, agencyFilesOf\(values, itemValues, usedPage\)\)\)\]\)\]\.slice\(0, MAX_ORIGINALS\);\s*const run = await d\.createRun\(/.test(h), true);
}

// ── helpers for the side-by-side reads: a promise answered when the test says so ──
type Gate<T> = { promise: Promise<T>; open: (v: T) => void; fail: (e: unknown) => void };
function gate<T>(): Gate<T> {
  let open!: (v: T) => void;
  let fail!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((open = a), (fail = b)));
  return { promise, open, fail };
}
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const R = await import("@/components/originals/readItems");
const itemFor = (id: string) => ({ id, author_handle: `h_${id}`, media: [] }) as unknown as import("@/lib/trending/types").TrendingItem;

// ── (e) readItems: the pages side by side, merged in page order ──
{
  check("(e) a page = 200 ids (the route's MAX_IDS), at most 4 pages at once", [R.ITEMS_PAGE, R.ITEMS_LANES], [200, 4]);
  const ids = Array.from({ length: 450 }, (_, i) => `-100_${i}`);
  const asked: { url: string; g: Gate<{ ok: boolean; status: number; json(): Promise<unknown> }> }[] = [];
  const fetcher = (url: string) => {
    const g = gate<{ ok: boolean; status: number; json(): Promise<unknown> }>();
    asked.push({ url, g });
    return g.promise;
  };
  const run = R.readItems(ids, fetcher);
  await tick();
  check("(e) 450 ids → 3 requests, all sent before any answers (side by side)", asked.length, 3);
  check("(e) each request: /api/originals?ids=<its 200 ids, comma separated, encoded>", asked.map((a) => a.url), [0, 1, 2].map((p) => `/api/originals?ids=${encodeURIComponent(ids.slice(p * 200, p * 200 + 200).join(","))}`));
  // each page answers its ids' items (the real id: "_" → ":"), some left out; they land 3rd, 1st, 2nd
  const answerOf = (p: number) => ({ ok: true, status: 200, json: async () => ({ items: ids.slice(p * 200, p * 200 + 200).filter((_, k) => k % 7 !== 3).map((s) => itemFor(s.replace("_", ":"))).reverse() }) });
  // (a read one page at a time: open them as they come, so the run ends and the count above stays the red one)
  for (const k of asked.length === 3 ? [2, 0, 1] : [0, 1, 2]) {
    for (let w = 0; asked.length <= k && w < 50; w++) await tick();
    asked[k]?.g.open(answerOf(k));
    await tick();
  }
  const got = await run;
  // the old loop: page 0's items in its answer's order, then page 1's, then page 2's
  const want = new Map<string, unknown>();
  for (const p of [0, 1, 2]) for (const it of (await answerOf(p).json()).items) want.set(segId(it.id), it);
  check("(e) answers out of order → the same Map, in the same order, as the old one-after-the-other loop", [[...got.items.keys()], got.error], [[...want.keys()], null]);

  const many = Array.from({ length: 1000 }, (_, i) => `-100_${i}`);
  let live = 0;
  let most = 0;
  const slow = async (url: string) => {
    live++;
    most = Math.max(most, live);
    await tick();
    await tick();
    live--;
    const part = decodeURIComponent(url.split("?ids=")[1]).split(",");
    return { ok: true, status: 200, json: async () => ({ items: part.map((s) => itemFor(s.replace("_", ":"))) }) };
  };
  const all = await R.readItems(many, slow);
  check("(e) 1000 ids → 5 pages, never more than 4 at once, every item kept", [most, all.items.size, [...all.items.keys()].every((k, i) => k === many[i])], [4, 1000, true]);

  // a failed page: its ids left out and its error; the other pages kept. Two fail, out of order: the FIRST by place is told
  const fails = await R.readItems(ids, async (url) => {
    const part = decodeURIComponent(url.split("?ids=")[1]).split(",");
    const p = ids.indexOf(part[0]) / 200;
    if (p === 1) return { ok: false, status: 500, json: async () => ({ error: "page 1 broke" }) };
    if (p === 2) throw new Error("page 2 network");
    return { ok: true, status: 200, json: async () => ({ items: part.map((s) => itemFor(s.replace("_", ":"))) }) };
  });
  check("(e) a failed page: its ids left out, the other pages' items kept, the first failed page's error (as the old loop threw it)", [fails.items.size, [...fails.items.keys()].every((k) => ids.indexOf(k) < 200), fails.error], [200, true, "page 1 broke"]);
  const noJson = await R.readItems(["-100_1"], async () => ({ ok: false, status: 502, json: async () => { throw new Error("not json"); } }));
  check("(e) a page with no JSON body → HTTP <status> (the old loop's words)", [noJson.items.size, noJson.error], [0, "HTTP 502"]);
  const rejects = await R.readItems(["-100_1"], async () => { throw new Error("Failed to fetch"); });
  check("(e) a request that rejects → its message", rejects.error, "Failed to fetch");
  const empty = await R.readItems([], async () => { throw new Error("never"); });
  check("(e) no ids → no request", [empty.items.size, empty.error], [0, null]);
}

// ── (f) what a tile shows ──
{
  const it = itemFor("-100:1");
  const read = { asked: new Set(["-100_1", "-100_2"]), items: new Map([["-100_1", it]]) };
  check("(f) originalShownOf: no answer yet → reading; the answer's item; asked and left out → gone; a use newer than the answer → reading", [
    R.originalShownOf(null, "-100_1"), R.originalShownOf(read, "-100_1") === it, R.originalShownOf(read, "-100_2"), R.originalShownOf(read, "-100_3"),
  ], ["reading", true, "gone", "reading"]);
  const view = src("src/components/originals/OriginalsView.tsx");
  check("(f) the view: every tile from originalShownOf; Gone only when it says gone (the tile, its title, the open original's head); no direct items lookup", [
    /<OriginalTile key=\{x\.key\} shown=\{originalShownOf\(items, x\.origin\.id\)\}/.test(view),
    /const oneShown = one \? originalShownOf\(items, one\.origin\.id\) : "reading";/.test(view),
    /const label = item \? null : shown === "gone" \? COPY\.gone : "";/.test(view),
    (view.match(/COPY\.gone/g) ?? []).length /* the tile's label + the open original's head */, /oneShown === "gone" \? <><b>\{COPY\.gone\}<\/b>/.test(view), /items\?\.get\(/.test(view),
  ], [true, true, true, 2, true, false]);
  check("(f) the view: the answer kept with the ids it asked for; a failed page toasts its error as before", [
    /setItems\(\{ asked: new Set\(asked\), items: m \}\);/.test(view),
    /if \(error\) toast\(\{ kind: "err", title: "The originals could not be read", detail: error \}\);/.test(view),
    /from "\.\/readItems"/.test(view), /for \(let i = 0; i < ids\.length; i \+= ITEMS_PAGE\)/.test(view),
  ], [true, true, true, false]);
  // the reading tile: no picture, no words (the CSS paints .og-tile's own background)
  check("(f) a reading tile draws no label span (only an item or gone does)", /\{item \? <span className="h">\{`\$\{item\.author_handle\}\$\{slides\}`\}<\/span> : label \? <span className="h">\{label\}<\/span> : null\}/.test(view), true);
}

// ── (g) originalItems ──
{
  check("(g) the Server-Timing parts", S.ORIGINALS_TIMING_PARTS, ["gate", "direct", "cands", "more", "json", "bytes", "n", "rounds"]);
  check("(g) storedFormOf: no colon, an underscore, no %", ["-100_1", "profile_instagram_x", "-100:1", "profile:instagram:a_b", "m-abc123", "a%_b"].map(S.storedFormOf), [true, true, false, false, false, false]);
  // the live table's shapes + the mock source's (m-<hash>, no colon) + a hypothetical colon-less real id with an underscore
  const live = ["-100:1", "-100:2", "profile:instagram:Ab_cd", "profile:tiktok:77", "m-abc123", "odd_one", "odd:one"];
  const deleted = new Set(["-100:2"]); // in trending_items (the candidate read sees it) but not answered (deleted / no media)
  type Src = { getMany(ids: string[]): Promise<Map<string, import("@/lib/trending/types").TrendingItem>> };
  const sourceOf = (log: string[][]): Src => ({
    async getMany(ids: string[]) {
      log.push([...ids]);
      return new Map([...new Set(ids)].filter((id) => live.includes(id) && !deleted.has(id)).map((id) => [id, itemFor(id)]));
    },
  });
  /** OL1's route, as it was */
  const before = async (source: Src, admin: SupabaseClient, ids: string[]) => {
    const got = await source.getMany(ids);
    const missing = ids.filter((id) => !got.has(id) && id.includes("_") && !id.includes("%"));
    if (missing.length) {
      const real = await S.realIdsOfStored(admin, missing);
      const more = await source.getMany(real.filter((x): x is string => !!x));
      for (const [id, it] of more) got.set(id, it);
    }
    return [...got.values()].map((i) => i.id);
  };
  const table = live.map((id) => ({ id, media: null }));
  const mixes: string[][] = [
    ["-100_1", "profile_instagram_Ab_cd", "-100:1", "gone_9", "m-abc123", "profile_tiktok_77", "-100_2"],
    ["odd_one", "odd:one", "-100:1", "-100_1"], // a colon-less real id found as it is: its candidate (odd:one) is not used for it
    ["profile:instagram:Ab_cd", "profile:instagram:Ab:cd", "x_y_z"], // a colon + underscore id: found as it is, no candidates
    ["odd_one", "-100:1"], // the same, its candidate not sent: OL1 never asked for it
    ["m-abc123"], ["gone_1", "gone_2"], [],
  ];
  for (const ids of mixes) {
    const a = fakeAdmin(table);
    const b = fakeAdmin(table);
    const want = await before(sourceOf([]), a.admin, ids);
    const got = (await S.originalItems(sourceOf([]), b.admin, ids)).map((i) => i.id);
    check(`(g) OL1's answer, in order: ${ids.join(",") || "(none)"}`, got, want);
  }
  // the rounds: the candidates go out BESIDE the read of the ids as sent (before it answers)
  const g1 = gate<Map<string, import("@/lib/trending/types").TrendingItem>>();
  const calls: string[][] = [];
  const src2 = { getMany: (ids: string[]) => (calls.push([...ids]), calls.length === 1 ? g1.promise : Promise.resolve(new Map(ids.map((id) => [id, itemFor(id)])))) };
  const a2 = fakeAdmin(table);
  const t: Partial<Record<string, number>> = {};
  const p2 = S.originalItems(src2, a2.admin, ["-100:1", "-100_1", "profile:instagram:Ab_cd", "profile_tiktok_77"], t);
  await tick();
  check("(g) the stored ids' candidates are read BEFORE the ids as sent answer (side by side), only theirs (no colon id's candidates)", [calls.length, a2.calls.length, a2.calls[0]?.in?.[1]], [1, 1, ["-100:1", "profile:tiktok:77", "profile_tiktok:77"]]);
  g1.open(new Map([["-100:1", itemFor("-100:1")], ["profile:instagram:Ab_cd", itemFor("profile:instagram:Ab_cd")]]));
  const got2 = (await p2).map((i) => i.id);
  check("(g) then ONE items read of the real ids behind the stored ids not found as they are (as OL1 asked them) → 2 rounds; the answer as OL1's", [calls, got2, t.rounds], [
    [["-100:1", "-100_1", "profile:instagram:Ab_cd", "profile_tiktok_77"], ["-100:1", "profile:tiktok:77"]], ["-100:1", "profile:instagram:Ab_cd", "profile:tiktok:77"], 2,
  ]);
  check("(g) the parts timed: direct, cands, more", ["direct", "cands", "more"].map((k) => typeof t[k] === "number"), [true, true, true]);
  const t1: Partial<Record<string, number>> = {};
  const a3 = fakeAdmin(table);
  const calls3: string[][] = [];
  await S.originalItems(sourceOf(calls3), a3.admin, ["-100:1", "profile:tiktok:77"], t1);
  check("(g) only real ids sent → no candidate read, one items read, 1 round", [a3.calls.length, calls3.length, t1.rounds, "cands" in t1], [0, 1, 1, false]);
  const t0: Partial<Record<string, number>> = {};
  const a4 = fakeAdmin(table);
  const calls4: string[][] = [];
  await S.originalItems(sourceOf(calls4), a4.admin, ["gone_1", "-100_1"].slice(0, 1), t0);
  check("(g) a stored id with no item → candidates read, no second items read, 1 round", [a4.calls.length, calls4.length, t0.rounds], [1, 1, 1]);
  let threw: unknown = null;
  try {
    await S.originalItems({ getMany: async () => { throw new Error("store down"); } }, fakeAdmin(table).admin, ["-100_1"]);
  } catch (e) {
    threw = e instanceof Error ? e.message : e;
  }
  check("(g) a failed items read throws as before (the route answers its status)", threw, "store down");
  check("(g) the candidate reads: ID_LANES = 4 at a time", S.ID_LANES, 4);
  const lanes = fakeAdmin([]);
  let inFlight = 0;
  let peak = 0;
  const slowAdmin = {
    from(table: string) {
      const b = lanes.admin.from(table) as unknown as { then: (a: (v: unknown) => unknown, b: (e: unknown) => unknown) => unknown } & Record<string, unknown>;
      const then = b.then.bind(b);
      b.then = (res, rej) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        return new Promise((r) => setTimeout(r, 0)).then(() => (inFlight--, then(res, rej)));
      };
      return b;
    },
  } as unknown as SupabaseClient;
  await S.realIdsOfStored(slowAdmin, Array.from({ length: 200 }, (_, i) => `profile_instagram_P${i}_x`));
  check("(g) realIdsOfStored: 200 stored ids (6 reads) never more than 4 at once", [lanes.calls.length, peak], [6, 4]);
  // OWED pin (audit 16:35Z): a read that THROWS (not an error answer) leaves its ids null; the call does not throw
  const throwing = {
    from() {
      const b = { select: () => b, in: () => b, then: (_res: unknown, rej: (e: unknown) => unknown) => Promise.reject(new Error("socket hang up")).then(null, rej) };
      return b;
    },
  } as unknown as SupabaseClient;
  let threw2 = false;
  let got4: unknown = null;
  try {
    got4 = await S.realIdsOfStored(throwing, ["-1004285810078_3930", "profile_tiktok_77"]);
  } catch {
    threw2 = true;
  }
  check("(g) realIdsOfStored: a read that throws → null for its ids, the call does not throw", [threw2, got4], [false, [null, null]]);
}

// ── (h) the store's getMany ──
{
  const ST = await import("@/lib/trending/stored");
  check("(h) getMany: 100 ids a read, at most 4 reads at once", [ST.GET_MANY_CHUNK, ST.GET_MANY_LANES], [100, 4]);
  const rawOf = (id: string) => ({
    id, type: "reel", network: "instagram", country: "FR", status: "todo", source: "profile", profile: { handle: "someone" }, author_handle: "someone",
    original_url: "https://www.instagram.com/reel/x/", caption: null, notes: [], tags: [], models: [], models_done: [], added_by: "profile-sync",
    created_at: "2026-10-01T08:00:00.000Z", updated_at: "2026-10-02T08:00:00.000Z",
    media: [{ kind: "video", url: `https://storage.ascensuslab.com/trending/instagram/${id}/0.mp4`, poster_url: null, duration_seconds: 12, content_type: "video/mp4" }],
  });
  type Read = { cols: string; in: string[]; is: unknown[][]; gt: unknown[][]; g: Gate<{ data: unknown[] | null; error: { message: string; code?: string } | null }> };
  function storeAdmin() {
    const reads: Read[] = [];
    const admin = {
      from(table: string) {
        if (table !== "trending_items") throw new Error(table);
        const r: Read = { cols: "", in: [], is: [], gt: [], g: gate() };
        reads.push(r);
        const b = {
          select(c: string) { r.cols = c; return b; },
          in(col: string, v: string[]) { if (col !== "id") throw new Error(col); r.in = [...v]; return b; },
          is(...a: unknown[]) { r.is.push(a); return b; },
          gt(...a: unknown[]) { r.gt.push(a); return b; },
          then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) { return r.g.promise.then(res, rej); },
        };
        return b;
      },
    };
    return { admin: admin as unknown as SupabaseClient, reads };
  }
  const rowsOf = (ids: string[]) => ids.map((id) => ({ id, raw: rawOf(id), files: null, status: "todo", models_done: [], source: "profile", profile_handle: "someone", profile_models: null, agency_created_at: null, copy_status: "lazy", copy_attempts: 0 }));
  const ids = Array.from({ length: 250 }, (_, i) => `profile:instagram:P${i}`);
  const fa = storeAdmin();
  const asks: string[][] = [];
  const src = ST.storedSource(fa.admin, { ask: (x) => asks.push(x) });
  const run = src.getMany([...ids, ids[0], ids[120]]);
  await tick();
  check("(h) 250 ids (+2 twice) → 3 reads of ≤ 100, all out before any answers, each id once", [fa.reads.length, fa.reads.map((r) => r.in.length), new Set(fa.reads.flatMap((r) => r.in)).size], [3, [100, 100, 50], 250]);
  check("(h) …each read as before: ITEM_READ_COLS, in id, deleted_at is null, media_count > 0", fa.reads.every((r) => r.cols === ST.ITEM_READ_COLS && JSON.stringify(r.is) === JSON.stringify([["deleted_at", null]]) && JSON.stringify(r.gt) === JSON.stringify([["media_count", 0]])), true);
  // answers out of order (3rd, 1st, 2nd), rows reversed inside each, one id per read left out
  const answer = (k: number) => ({ data: rowsOf(fa.reads[k].in.filter((_, j) => j !== 5)).reverse(), error: null });
  for (const k of fa.reads.length === 3 ? [2, 0, 1] : [0, 1, 2]) {
    for (let w = 0; fa.reads.length <= k && w < 50; w++) await tick();
    fa.reads[k]?.g.open(answer(k));
    await tick();
  }
  const got = await run;
  const want = [0, 1, 2].flatMap((k) => answer(k).data.map((r) => r.id));
  check("(h) chunks answering out of order → the Map in chunk order, each chunk's rows in its answer's order (the old loop's Map)", [[...got.keys()], got.size], [want, 247]);
  check("(h) the asks: one per chunk, in chunk order (as the old loop asked)", asks.map((a) => a.length > 0 && a.every((id) => fa.reads[asks.indexOf(a)].in.includes(id))), [true, true, true]);

  const fb = storeAdmin();
  const asks2: string[][] = [];
  const src2 = ST.storedSource(fb.admin, { ask: (x) => asks2.push(x) });
  const run2 = src2.getMany(ids).then(() => "answered", (e: unknown) => (e instanceof Error ? e.message : String(e)));
  await tick();
  for (const k of fb.reads.length === 3 ? [2, 1, 0] : [0, 1, 2]) {
    for (let w = 0; fb.reads.length <= k && w < 50; w++) await tick();
    fb.reads[k]?.g.open(k === 1 ? { data: null, error: { message: "boom", code: "XX000" } } : { data: rowsOf(fb.reads[k].in), error: null });
    await tick();
  }
  check("(h) a failed chunk (the 2nd) throws the store's error when the loop reaches it: the 1st chunk asked, the 3rd not", [await run2, asks2.length, asks2[0]?.every((id) => fb.reads[0].in.includes(id))], [
    "The trending store's items read failed (boom · code XX000).", 1, true,
  ]);

  // OWED pin (audit 16:35Z): a chunk whose read THROWS (not an error answer) still throws when the loop reaches it
  const fe = storeAdmin();
  const asks3: string[][] = [];
  const runT = ST.storedSource(fe.admin, { ask: (x) => asks3.push(x) }).getMany(ids).then(() => "answered", (e: unknown) => (e instanceof Error ? e.message : String(e)));
  for (const k of fe.reads.length === 3 ? [2, 1, 0] : [0, 1, 2]) {
    for (let w = 0; fe.reads.length <= k && w < 50; w++) await tick();
    if (k === 1) fe.reads[k]?.g.fail(new Error("fetch failed"));
    else fe.reads[k]?.g.open({ data: rowsOf(fe.reads[k].in), error: null });
    await tick();
  }
  check("(h) a chunk whose read throws (the 2nd) → getMany throws that error when the loop reaches it: the 1st chunk asked, the 3rd not", [await runT, asks3.length, asks3[0]?.every((id) => fe.reads[0].in.includes(id))], ["fetch failed", 1, true]);

  const many = Array.from({ length: 650 }, (_, i) => `profile:instagram:Q${i}`);
  const fc = storeAdmin();
  const src3 = ST.storedSource(fc.admin, { ask: () => {} });
  const run3 = src3.getMany(many);
  await tick();
  const first = fc.reads.length;
  for (let k = 0; k < 7; k++) {
    while (fc.reads.length <= k) await tick();
    fc.reads[k].g.open({ data: rowsOf(fc.reads[k].in), error: null });
    await tick();
  }
  const got3 = await run3;
  check("(h) 650 ids → 7 reads, 4 out at first (the lanes), every item in order", [first, fc.reads.length, [...got3.keys()].every((k, i) => k === many[i]), got3.size], [4, 7, true, 650]);
  const fd = storeAdmin();
  check("(h) no ids → no read", [(await ST.storedSource(fd.admin, { ask: () => {} }).getMany([])).size, fd.reads.length], [0, 0]);
}

console.warn = realWarn;
console.log(`originals-lookup golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
