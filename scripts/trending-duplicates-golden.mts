// TD1 golden: the second copies under trending/ (src/lib/trending/agencyFile.ts, duplicates.ts, the copier's pass-through).
// Pure + fakes: no network, no database. npm run trending:duplicates-golden
process.env.CLOUDFLARE_R2_PUBLIC_URL ??= "https://storage.ascensuslab.com";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Objects } from "../src/lib/trending/duplicates";

const { ownAddressOf, ownFileOf, keyOfOwn } = await import("../src/lib/trending/agencyFile");
const { copiesNamedIn, findDuplicates, isCopyKey, sameFile, twinOf, TABLES_WITH_FILES } = await import("../src/lib/trending/duplicates");
const { copyStored } = await import("../src/lib/trending/storeCopy");

let n = 0;
let bad = 0;
const check = (name: string, got: unknown, want: unknown) => {
  n++;
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g !== w) {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
};
const S = process.env.CLOUDFLARE_R2_PUBLIC_URL!.replace(/\/+$/, "");
const WK = "https://ascensus-storage.adam-mgmt-pro.workers.dev";

// ── the address ──
check("the Worker's /o/trends/… → ours", ownAddressOf(`${WK}/o/trends/profiles/instagram_a.b/X1.mp4`), `${S}/trends/profiles/instagram_a.b/X1.mp4`);
check("another path, host, a climb → null", [`${WK}/o/media/x.mp4`, `${WK}/trends/x.mp4`, "https://evil.example/o/trends/x.mp4", `${WK}/o/trends/../x.mp4`, `${WK}/o/trends/%2e%2e%2fx.mp4`, null].map(ownAddressOf), [null, null, null, null, null, null]);
check("its key", keyOfOwn(`${S}/trends/profiles/instagram_a.b/X1.mp4`), "trends/profiles/instagram_a.b/X1.mp4");
const head = (size: number | null) => async () => (size === null ? null : { etag: "e", size, lastModified: 1, contentType: "video/mp4" });
const U = `${WK}/o/trends/profiles/instagram_a/X1.mp4`;
check("there, the feed's size", await ownFileOf(U, 10, head(10)), { url: `${S}/trends/profiles/instagram_a/X1.mp4`, bytes: 10 });
check("there, no size in the feed", (await ownFileOf(U, null, head(10)))?.bytes, 10);
check("another size, missing, empty → copied as before", [await ownFileOf(U, 11, head(10)), await ownFileOf(U, null, head(null)), await ownFileOf(U, null, head(0))], [null, null, null]);
const warn = console.warn;
console.warn = () => {};
check("a failed look-up → copied as before", await ownFileOf(U, 10, async () => { throw new Error("down"); }), null);
console.warn = warn;

// ── names ──
check("a copy's key", ["trending/instagram/profile_instagram_X1/0.mp4", "trending/instagram/a/0.mp4.poster.jpg", "trending/profiles/instagram/a/avatar-1.jpg", "trending/highlights/a/b/0.mp4", "trends/profiles/a/X1.mp4"].map(isCopyKey), [true, false, false, false, false]);
check("named in a text: plain, in another address, encoded, by its poster, once", copiesNamedIn(`{"a":"${S}/trending/instagram/i1/0.mp4","b":"${S}/cdn-cgi/image/width=4/${S}/trending/instagram/i2/3.jpg","c":"x?u=trending%2Ftiktok%2Fi3%2F0.mp4","d":"${S}/trending/instagram/i1/0.mp4.poster.jpg"}`), ["trending/instagram/i1/0.mp4", "trending/instagram/i2/3.jpg", "trending/tiktok/i3/0.mp4"]);
const md5 = (m: Record<string, string>) => async (k: string) => m[k] ?? "?";
const st = (size: number, etag: string | null) => ({ size, etag });
check("same file: MD5, size, parts", [
  await sameFile(["a", st(5, "x")], ["b", st(5, "x")], md5({})),
  await sameFile(["a", st(5, "x")], ["b", st(6, "x")], md5({})),
  await sameFile(["a", st(5, "x")], ["b", st(5, "y")], md5({})),
  await sameFile(["a", st(5, "p-2")], ["b", st(5, "y")], md5({ a: "y" })),
  await sameFile(["a", st(5, "p-2")], ["b", st(5, "y")], md5({ a: "z" })),
  await sameFile(["a", st(0, "x")], ["b", st(0, "x")], md5({})),
  await sameFile(["a", st(5, null)], ["b", st(5, null)], md5({})),
], [true, false, false, true, false, false, false]);

// ── the run, over a fake database ──
type Row = Record<string, unknown>;
const fakeAdmin = (tables: Record<string, Row[]>, stale = new Set<string>()) => {
  const wrote: string[] = [];
  const from = (t: string) => {
    let after = "";
    let max = 1000;
    let patch: Row | null = null;
    const eqs: [string, unknown][] = [];
    const b = {
      select: () => b, order: () => b,
      limit: (x: number) => ((max = x), b),
      gt: (_c: string, v: string) => ((after = v), b),
      in: (c: string, v: unknown[]) => (eqs.push([c, v]), b),
      update: (p: Row) => ((patch = p), b),
      eq: (c: string, v: unknown) => (eqs.push([c, v]), b),
      then: (ok: (r: unknown) => unknown) => {
        const all = tables[t];
        if (!all) return Promise.resolve(ok({ data: null, error: { code: "PGRST205", message: "no such table" } }));
        let rows = all.filter((r) => String(r.id) > after && eqs.every(([c, v]) => (Array.isArray(v) ? v.includes(r[c]) : r[c] === v)));
        if (patch) {
          rows = rows.filter((r) => !stale.has(String(r.id)));
          for (const r of rows) {
            Object.assign(r, structuredClone(patch));
            wrote.push(String(r.id));
          }
        }
        rows = [...rows].sort((x, y) => (String(x.id) < String(y.id) ? -1 : 1)).slice(0, max);
        return Promise.resolve(ok({ data: structuredClone(rows), error: null }));
      },
    };
    return b;
  };
  return { admin: { from } as unknown as SupabaseClient, wrote };
};
const file = (id: string, k: number, ext: string, src: string) => ({ n: k, key: `trending/instagram/${id}/${k}.${ext}`, url: `${S}/trending/instagram/${id}/${k}.${ext}`, poster_url: ext === "mp4" ? `${S}/trending/instagram/${id}/${k}.${ext}.poster.jpg` : null, bytes: 5, content_type: "x", src });
const P = "trends/profiles/instagram_a";
const src = (f: string) => `${WK}/o/${P}/${f}`;
const world = () => {
  const items: Row[] = [
    { id: "a", agency_updated_at: "1", files: [file("a", 0, "mp4", src("a.mp4"))] }, // the same file
    { id: "b", agency_updated_at: "1", files: [file("b", 0, "jpg", src("posts/b_1.jpg")), file("b", 1, "jpg", src("posts/b_2.jpg"))] }, // the second differs
    { id: "c", agency_updated_at: "1", files: [file("c", 0, "mp4", src("c.mp4"))] }, // sent in parts, the same
    { id: "d", agency_updated_at: "1", files: [file("d", 0, "mp4", "https://cdn.example/d.mp4")] }, // from elsewhere
    { id: "e", agency_updated_at: "1", files: [file("e", 0, "mp4", src("e.mp4"))] }, // the same, used in a run
    { id: "f", agency_updated_at: "1", files: [file("f", 0, "mp4", src("f.mp4"))] }, // changed meanwhile
    { id: "g", agency_updated_at: "1", files: [{ ...file("g", 0, "mp4", `${S}/${P}/g.mp4`), key: `${P}/g.mp4`, url: `${S}/${P}/g.mp4` }] }, // already ours
    { id: "h", agency_updated_at: "1", files: null },
  ];
  for (let i = 0; i < 1200; i++) items.push({ id: `z${String(i).padStart(4, "0")}`, agency_updated_at: "1", files: null });
  const tables: Record<string, Row[]> = { trending_items: items };
  for (const t of TABLES_WITH_FILES) tables[t] = [{ id: "1" }];
  tables.reviews = [{ id: "1", items: [{ url: `${S}/trending/instagram/old/4.mp4` }] }]; // the other old tables are gone: skipped
  tables.workflow_runs = [{ id: "1", params: { video: `${S}/trending/instagram/e/0.mp4` } }];
  const copies: Objects = new Map([["a/0.mp4", st(5, "A")], ["b/0.jpg", st(5, "B1")], ["b/1.jpg", st(5, "B2")], ["c/0.mp4", st(5, "q-2")], ["d/0.mp4", st(5, "D")], ["e/0.mp4", st(5, "E")], ["f/0.mp4", st(5, "F")], ["old/3.mp4", st(5, "A")], ["old/4.mp4", st(5, "A")]].map(([k, o]) => [`trending/instagram/${k as string}`, o as { size: number; etag: string }]));
  const ours: Objects = new Map([["a.mp4", st(5, "A")], ["posts/b_1.jpg", st(5, "B1")], ["posts/b_2.jpg", st(5, "XX")], ["c.mp4", st(5, "C")], ["e.mp4", st(5, "E")], ["f.mp4", st(5, "F")], ["g.mp4", st(5, "G")]].map(([k, o]) => [`${P}/${k as string}`, o as { size: number; etag: string }]));
  const saved: [string, string][] = [];
  return { tables, saved, deps: { listAll: async () => ({ copies, ours }), md5: md5({ "trending/instagram/c/0.mp4": "C" }), save: async (k: string, t: string) => void saved.push([k, t]), log: () => {} } };
};
const names = (csv: string) => csv.trim().split("\n").slice(1).map((l) => l.split(",")[0].replace("trending/instagram/", ""));
{
  const w = world();
  const before = JSON.stringify(w.tables);
  const f = fakeAdmin(w.tables);
  const r = await findDuplicates(f.admin, { stamp: "t" }, w.deps);
  check("dry: nothing written", [f.wrote, JSON.stringify(w.tables) === before, r.applied], [[], true, false]);
  check("dry: the counts", [r.items, r.files, r.named, r.sources], [{ withCopies: 6, repointed: 5, changed: 0 }, { repointed: 5, noTwin: 1, differ: 1 }, { workflow_runs: 1, reviews: 1 }, { "ascensus-storage.adam-mgmt-pro.workers.dev": 6, "cdn.example": 1 }]);
  check("dry: the list — not the one that differs, came from elsewhere or is used in a run; an old one nobody names is there", names(w.saved[0][1]), ["a/0.mp4", "b/0.jpg", "c/0.mp4", "f/0.mp4", "old/3.mp4"]);
  check("the list's name and a line", [w.saved[0][0], w.saved[0][1].split("\n")[1]], ["cleanup/trending-duplicates-t.csv", `trending/instagram/a/0.mp4,5,${P}/a.mp4`]);
}
{
  const w = world();
  const f = fakeAdmin(w.tables, new Set(["f"]));
  const r = await findDuplicates(f.admin, { apply: true, stamp: "t" }, w.deps);
  check("apply: written, the changed one left", [f.wrote.sort(), r.items], [["a", "b", "c", "e"], { withCopies: 6, repointed: 4, changed: 1 }]);
  const b = (w.tables.trending_items[1].files as Row[]).map((x) => [x.key, x.url, x.src]);
  check("apply: the key and the address move, where it came from stays (the reader matches by it)", b[0], [`${P}/posts/b_1.jpg`, `${S}/${P}/posts/b_1.jpg`, src("posts/b_1.jpg")]);
  check("apply: a file that differs is untouched", b[1][0], "trending/instagram/b/1.jpg");
  check("apply: a video keeps its poster", (w.tables.trending_items[0].files as Row[])[0].poster_url, `${S}/trending/instagram/a/0.mp4.poster.jpg`);
  check("apply: the changed item's copy is not on the list", names(w.saved[0][1]), ["a/0.mp4", "b/0.jpg", "c/0.mp4", "old/3.mp4"]);
  const again = await findDuplicates(f.admin, { stamp: "t2" }, w.deps);
  check("again: only the changed one is left to move; the list still has the moved ones", [again.items.repointed, names(w.saved[1][1])], [1, ["a/0.mp4", "b/0.jpg", "c/0.mp4", "f/0.mp4", "old/3.mp4"]]);
}
for (const [what, spoil] of [["a table missing", (t: Record<string, Row[]>) => void delete t.copy_jobs], ["no runs at all", (t: Record<string, Row[]>) => void (t.workflow_runs = [])], ["no items", (t: Record<string, Row[]>) => void (t.trending_items = [])]] as const) {
  const w = world();
  spoil(w.tables);
  const r = await findDuplicates(fakeAdmin(w.tables).admin, {}, w.deps).then(() => "ran", () => "stopped");
  check(`${what}: stops, no list`, [r, w.saved.length], ["stopped", 0]);
}
check("a file from elsewhere has no twin", [twinOf(file("d", 0, "mp4", "https://cdn.example/d.mp4")), twinOf(file("a", 0, "mp4", src("a.mp4")))?.key], [null, `${P}/a.mp4`]);

// ── the copier: the agency's Worker address, the file in our bucket → recorded where it is ──
{
  const raw = { id: "profile:instagram:X1", type: "reel", network: "instagram", country: "US", status: "todo", source: "profile", profile: { handle: "a" }, author_handle: "a", original_url: "https://www.instagram.com/reel/X1/", caption: null, notes: [], tags: [], models: [], models_done: [], added_by: "x", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z", media: [] as unknown[] };
  const media = [{ kind: "video", url: src("X1.mp4"), poster_url: src("X1.jpg"), width: 1, height: 1, duration_seconds: 3, bytes: 5, content_type: "video/mp4" }];
  const rows: Row[] = [{ id: raw.id, network: "instagram", raw: { ...raw, media }, media, files: null, copy_status: "pending", copy_attempts: 0, agency_updated_at: "1", deleted_at: null }];
  const f = fakeAdmin({ trending_items: rows });
  let stills = 0;
  const deps = (has: boolean) => ({
    copy: async () => [{ id: raw.id, kind: "video", width: 1, height: 1, seconds: 3, name: "a", bytes: 5, url: has ? `${S}/${P}/X1.mp4` : `${S}/trending/instagram/profile_instagram_X1/0.mp4` }] as never,
    poster: async (u: string) => (stills++, `${u}.poster.jpg`),
    own: async (u: unknown) => (has ? { url: ownAddressOf(u)!, bytes: 1 } : null),
  });
  await copyStored(f.admin, { ids: [raw.id] }, () => {}, deps(true));
  const g = (rows[0].files as Row[])[0];
  check("recorded: our key, our address, the agency's poster, the feed's address as its source; no still made", [g.key, g.url, g.poster_url, g.src, stills], [`${P}/X1.mp4`, `${S}/${P}/X1.mp4`, `${S}/${P}/X1.jpg`, src("X1.mp4"), 0]);
  Object.assign(rows[0], { files: null, copy_status: "pending" });
  await copyStored(f.admin, { ids: [raw.id] }, () => {}, deps(false));
  const c = (rows[0].files as Row[])[0];
  check("not in our bucket: copied as before, its still made", [c.key, c.poster_url, stills], ["trending/instagram/profile_instagram_X1/0.mp4", `${S}/trending/instagram/profile_instagram_X1/0.mp4.poster.jpg`, 1]);
}

console.log(`${n - bad}/${n} OK`);
process.exit(bad ? 1 : 0);
