// Saved · the Trending Hub's sorts fast (SV3, 2026-12-14; docs/SAVED.md): offline. The real store (dbSaved, listSaved,
// savedPage, lib/trending/libraryHistory.ts) over a fake PostgREST that counts every read, row, byte and value unpacked
// out of `raw`, and takes its time.
//   (a) the server's order = the model's own (sortEntries / sortOutputs over filterEntries / filterOutputs, what the browser
//       does with the whole list): ties, missing numbers, pictures, outputs; the four sorts × Type / Character / search ×
//       All saved / a folder / its subfolders; whole, and cut in pages read by ids
//   (b) the first ranked view = the light read + ONE page; no library read for Most viewed / Most liked; a library read by
//       one instance serves the next; the next page reads no library; before / after counted and timed on a list like the real one
//   (c) the view: nothing but the skeleton until the order is in, then the server's order as it came; the pure rules
//       (savedRank.ts) and the page's wiring. The walk in a browser: scripts/saved-filters-walk.mts (15)
//                                                                       npm run saved-rank:golden
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;
process.env.TRENDING_FEED_URL = "";

const { readFileSync } = await import("node:fs");
const M = await import("@/lib/saved/model");
const S = await import("@/lib/saved/store");
const H = await import("@/lib/trending/libraryHistory");
const R = await import("@/components/saved/savedRank");
const { memItem } = await import("./saved-memdb");
type Row = Record<string, unknown>;
type Entry = import("@/lib/saved/model").SavedEntry;
type Sort = import("@/lib/saved/model").SavedRankSort;
type Answer = import("@/components/saved/useSaved").ListAnswer;
type Admin = Parameters<typeof S.dbSaved>[0];

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) return void pass++;
  fail++;
  console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)?.slice(0, 600)}\n  want ${JSON.stringify(want)?.slice(0, 600)}`);
};

const U = "11111111-1111-4111-8111-111111111111";
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const stats = (o: Row) => ({ views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null, ...o });
const uid = (n: number, p = "0") => `${p.repeat(8)}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** PostgREST as these reads use it. `unpacked` = the `raw` values the database opens (each `raw->…` of a select, each row) */
const fake = (tables: Record<string, Row[]>, cost: { trip: number; unpack: number } | null = null) => {
  const n = { reads: 0, rows: 0, bytes: 0, unpacked: 0, asks: [] as string[] };
  const at = (r: Row, path: string) => path.split("->").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Row)[k] : undefined), r) ?? null;
  const answer = async (ask: string, rows: Row[], raws: number) => {
    n.reads++;
    n.rows += rows.length;
    n.bytes += JSON.stringify(rows).length;
    n.unpacked += raws * rows.length;
    n.asks.push(ask);
    if (cost) await new Promise((go) => setTimeout(go, cost.trip + raws * rows.length * cost.unpack));
    return { data: rows, error: null };
  };
  const from = (table: string) => {
    const keep: ((r: Row) => boolean)[] = [];
    const told: string[] = [];
    const orders: [string, boolean][] = [];
    let cols = "*", a = 0, z = 999;
    const q = {
      select: (c: string) => ((cols = c), q),
      eq: (c: string, v: unknown) => (told.push(`${c}=${String(v)}`), keep.push((r) => r[c] === v), q),
      is: (c: string) => (keep.push((r) => r[c] == null), q),
      gt: (c: string, v: number) => (keep.push((r) => (r[c] as number) > v), q),
      or: () => q,
      in: (c: string, v: readonly unknown[]) => (told.push(`${c} in ${v.length}`), keep.push((r) => v.includes(r[c])), q),
      order: (c: string, o: { ascending: boolean }) => (orders.push([c, o.ascending]), q),
      limit: (x: number) => ((z = x - 1), q),
      range: (x: number, y: number) => ((a = x), (z = y), q),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => {
        const rows = (tables[table] ?? []).filter((r) => keep.every((f) => f(r)));
        rows.sort((x, y) => orders.reduce((d, [c, up]) => d || String(x[c]).localeCompare(String(y[c])) * (up ? 1 : -1), 0));
        const list = cols.split(",").map((c) => c.trim());
        const out = rows.slice(a, Math.min(z + 1, a + 1000)).map((r) => Object.fromEntries(list.map((c) => [c.split(":")[0], at(r, c.split(":")[1] ?? c)])));
        return answer(`${table} ${told.filter((t) => !t.startsWith("user_id")).join(" ")}`, out, list.filter((c) => /(^|:)raw\b/.test(c)).length).then(ok, no);
      },
    };
    return q;
  };
  /** supabase saved_shown_targets: the newest pointer of each target a folder holds, an output in Trash left out */
  const rpc = (fn: string, o: { p_folders: string[] | null }) => {
    const by = new Map<string, Row>();
    for (const s of tables.saved_items) {
      if (o.p_folders && !o.p_folders.includes(String(s.folder_id))) continue;
      if (s.generation_id && tables.generations.find((g) => g.id === s.generation_id)?.trashed_at) continue;
      const k = `${s.folder_id}|${s.item_id}|${s.generation_id}|${s.media_index}`;
      if (!by.has(k) || String(by.get(k)!.created_at) < String(s.created_at)) by.set(k, { folder_id: s.folder_id, item_id: s.item_id, generation_id: s.generation_id, media_index: s.media_index, created_at: s.created_at });
    }
    const out: Record<string, unknown[]> = {};
    for (const t of by.values()) (out[String(t.folder_id)] ??= []).push([t.item_id, t.generation_id, t.media_index, t.created_at]);
    return answer(`rpc ${fn}`, [...by.values()], 0).then(() => ({ data: out, error: null }));
  };
  return { admin: { from, rpc } as unknown as Admin, n, reset: () => Object.assign(n, { reads: 0, rows: 0, bytes: 0, unpacked: 0, asks: [] }) };
};
const itemRow = (id: string, o: { handle?: string; type?: "reel" | "carousel"; stats?: Row | null; media?: number; caption?: string; author?: string; added?: number }): Row => {
  const one = memItem(id).media[0];
  const raw = {
    ...memItem(id, { type: o.type ?? "reel", source: o.handle ? "profile" : "telegram", caption: o.caption ?? "a walk", author_handle: o.author ?? `@${o.handle ?? "someone"}` } as never),
    ...(o.stats === null ? {} : { stats: stats(o.stats ?? {}) }),
    media: Array.from({ length: o.media ?? 1 }, () => one),
    created_at: ago(o.added ?? 1),
  };
  return { id, raw, author_handle: raw.author_handle, caption: raw.caption, files: null, status: "todo", models_done: [], source: raw.source, network: "instagram", type: raw.type, media_count: raw.media.length, profile_handle: o.handle ?? null, profile_models: null, agency_created_at: raw.created_at, copy_status: "done", copy_attempts: 0, deleted_at: null };
};
let made = 0;
const saveRow = (folder: string, target: string, at: string, o: Row = {}): Row => {
  const out = target.startsWith("gen:");
  return { id: uid(++made, "5"), user_id: U, folder_id: folder, item_id: out ? null : target, generation_id: out ? target.slice(4) : null, media_index: -1, character_id: null, note: null, sort: 0, created_at: at, file: null, saved_by: null, ...o };
};
const folderRow = (id: string, name: string, parent: string | null = null): Row => ({ id, user_id: U, parent_id: parent, name, sort: 0, created_at: ago(400), updated_at: ago(400), character_id: null, system: null });
const profile = (handle: string): Row => ({ handle, network: "instagram", raw: { handle }, removed_at: null });
const P = (h: string, n: number) => `profile:instagram:${h}${n}`;
const idsOf = (a: { entries: readonly Entry[]; outputs?: readonly { row: { id: string } }[] }) => [a.entries.map(M.entryIdOf), (a.outputs ?? []).map((o) => o.row.id)];
const SORTS: Sort[] = ["trending_now", "trending", "views", "likes"];

// ── (a) the order ──
{
  const TOP = uid(1, "a"), SUB = uid(2, "a"), OTHER = uid(3, "a"), ANNA = uid(1, "c"), BEA = uid(2, "c");
  const items: Row[] = [];
  const saves: Row[] = [];
  const put = (folder: string, row: Row, day: number, o: Row = {}) => (items.some((r) => r.id === row.id) || items.push(row), saves.push(saveRow(folder, String(row.id), ago(day), o)));
  // two libraries: each reel's number comes from its own profile's other reels
  for (const h of ["ana", "bea"]) for (let i = 0; i < 24; i++) items.push(itemRow(P(h, i), { handle: h, stats: { views: 100 + ((i * 53) % 700), likes: (i * 31) % 90, comments: 3, posted_at: ago(2 + i * 2) } }));
  const lib = (h: string, i: number) => items.find((r) => r.id === P(h, i))!;
  [0, 3, 5, 8, 13, 21].forEach((i, k) => put([TOP, SUB, OTHER][k % 3], lib("ana", i), 10 + k, { character_id: k % 2 ? ANNA : BEA }));
  [1, 2, 7, 11, 19].forEach((i, k) => put([SUB, TOP][k % 2], lib("bea", i), 10 + k)); // saved at the same time as ana's
  // the mirror's own numbers, three of them equal and saved at the same moment: the id decides
  for (const id of ["-100:3", "-100:1", "-100:2"]) put(TOP, itemRow(id, { stats: { views: 500, likes: 50, viral_multiplier: 3, posted_at: ago(5) } }), 4);
  put(SUB, itemRow("-100:4", { stats: { views: 500, likes: 50, viral_multiplier: 3, posted_at: ago(5) }, caption: "dancing in the RAIN" }), 6);
  // no number at all, hidden likes, no stats
  put(TOP, itemRow("-100:5", { stats: { views: 9_000, posted_at: ago(1) } }), 2);
  put(TOP, itemRow("-100:6", { stats: null }), 3);
  put(OTHER, itemRow("-100:7", { stats: { views: null, likes: 700 } }), 3);
  // a post, one of its pictures, the same post in two folders
  const post = itemRow("-100:8", { type: "carousel", media: 3, stats: { views: null, likes: 60, posted_at: ago(9) }, author: "@rain.girl" });
  put(TOP, post, 7);
  put(SUB, post, 1);
  put(TOP, post, 5, { media_index: 1 });
  put(TOP, post, 5, { media_index: 9 }); // a picture the post has no more: shown by nothing
  put(OTHER, lib("ana", 0), 1, { note: "for the rain set" }); // a second folder, later
  saves.push(saveRow(TOP, "gone:1", ago(1))); // a reel the store lost
  const gens: Row[] = [1, 2, 3, 4].map((i) => ({ id: uid(i, "9"), user_id: U, prompt: i === 2 ? "rain on glass" : "a room", status: "done", model: "seedream", image_urls: [`https://x.test/${i}.jpg`], created_at: ago(i), archived_at: null, trashed_at: i === 4 ? ago(0) : null, settings: i === 3 ? { character_id: ANNA } : {}, character_id: i === 3 ? ANNA : null }));
  [1, 2, 3, 4].forEach((i) => saves.push(saveRow(i === 2 ? SUB : TOP, `gen:${uid(i, "9")}`, ago(i % 2 ? 5 : 2), i === 3 ? { character_id: ANNA } : {})));
  const tables = {
    saved_folders: [folderRow(TOP, "Top"), folderRow(SUB, "Sub", TOP), folderRow(OTHER, "Other")], saved_items: saves, trending_items: items, generations: gens,
    characters: [{ id: ANNA, user_id: U, name: "Anna" }, { id: BEA, user_id: U, name: "Bea" }], trending_profiles: [profile("ana"), profile("bea")], trending_copies: [],
  };
  const db = S.dbSaved(fake(tables).admin);
  const names = new Map([[ANNA, "Anna"], [BEA, "Bea"]]);
  const views: { folder: string | null; recursive: boolean }[] = [{ folder: null, recursive: false }, { folder: TOP, recursive: false }, { folder: TOP, recursive: true }, { folder: OTHER, recursive: false }];
  const filters: Partial<import("@/lib/saved/model").SavedFilters>[] = [{}, { type: "reel" }, { type: "carousel" }, { type: "output" }, { character: ANNA }, { q: "rain" }, { q: "anna" }, { type: "reel", q: "walk" }, { character: BEA, type: "reel" }];
  const wrong: string[] = [];
  let sizes = 0, compared = 0;
  for (const v of views) {
    const whole = await S.listSaved(db, U, v.folder, { recursive: v.recursive }); // the list the browser held whole before SV3
    for (const f of filters)
      for (const sort of SORTS) {
        const what = `${v.folder?.slice(-1) ?? "all"}${v.recursive ? "+" : ""} ${sort} ${JSON.stringify(f)}`;
        const url = { type: null, character: null, q: "", ...f };
        const want = [M.sortEntries(M.filterEntries(whole.entries, url), sort, NOW).map(M.entryIdOf), M.sortOutputs(M.filterOutputs(whole.outputs ?? [], url, names), sort).map((o) => o.row.id)];
        // at once, and as the page reads it: 3 at a time, the next ones by their ids
        const all = await S.listSaved(db, U, v.folder, { recursive: v.recursive, filters: { ...f, sort }, now: NOW, order: true });
        let got = (await S.listSaved(db, U, v.folder, { recursive: v.recursive, filters: { ...f, sort }, now: NOW, order: true, limit: 3 })) as Answer;
        const first = [got.entries.length, got.outputs?.length];
        for (let ids = R.nextIdsOf(got, 3); ids; ids = R.nextIdsOf(got, 3)) got = R.joinNext(got, await S.savedPage(db, U, v.folder, { recursive: v.recursive, ids: ids.ids, generationIds: ids.generationIds }), 3)!;
        // (the old path, its whole items ranked on the server)
        const old = await S.listSaved({ ...db, rankRows: undefined }, U, v.folder, { recursive: v.recursive, filters: { ...f, sort }, now: NOW });
        compared++;
        sizes += want[0].length;
        if (JSON.stringify([idsOf(all), [all.order!.entries, all.order!.outputs], idsOf(got), idsOf(old)]) !== JSON.stringify([want, want, want, want])) wrong.push(what);
        if (JSON.stringify(first) !== JSON.stringify(want.map((x) => Math.min(3, x.length)))) wrong.push(`${what} (its first page)`);
        if (got.has_more || got.entry_total !== want[0].length || got.output_total !== want[1].length) wrong.push(`${what} (the counts)`);
        // the two Trending sorts: each tile with the number the whole list had
        const num = new Map(whole.entries.map((e) => [M.entryIdOf(e), e.item.stats?.viral_multiplier ?? null]));
        if (sort.startsWith("trending") && got.entries.some((e) => (e.item.stats?.viral_multiplier ?? null) !== num.get(M.entryIdOf(e)))) wrong.push(`${what} (a multiplier)`);
      }
  }
  check(`(a) the server's order = the model's, ${compared} views`, [compared, wrong], [144, []]);
  check("(a) … on lists with something in them", sizes > 600, true);
  const top = (await S.listSaved(db, U, TOP, { filters: { sort: "trending" }, now: NOW, order: true })).entries;
  check("(a) equal numbers saved at the same moment: by id; nothing known about a reel: last", [top.map(M.entryIdOf).filter((x) => /^-100:[123]$/.test(x)), M.entryIdOf(top.at(-1)!)], [["-100:1", "-100:2", "-100:3"], "-100:8"]);
  const late = await S.listSaved(db, U, null, { filters: { sort: "views" }, order: true, limit: 60 });
  const bare = R.bareReels(late.entries, new Set());
  const nums = await S.viralNumbers(db, bare);
  const whole = await S.listSaved(db, U, null, {});
  check("(a) Most viewed: the multipliers asked after the tiles are the list's own", [
    late.order!.viral === undefined, bare.length > 5, Object.entries(nums).filter(([id, n]) => whole.entries.find((e) => e.item.id === id)?.item.stats?.viral_multiplier !== n), Object.keys(nums).length > 5,
  ], [true, true, [], true]);
}

// ── (b) what is read: 1,800 saves of 87 followed profiles with 300 reels each ──
{
  const F = uid(1, "a");
  const items: Row[] = [];
  for (let p = 0; p < 87; p++) for (let i = 0; i < 300; i++) items.push(itemRow(P(`w${p}x`, i), { handle: `w${p}x`, stats: { views: 100 + ((i * 37 + p) % 900), likes: i, posted_at: ago(2 + i) } }));
  const saves = Array.from({ length: 1800 }, (_, i) => saveRow(F, P(`w${i % 87}x`, Math.floor(i / 87)), ago(1 + i / 100)));
  const tables = { saved_folders: [folderRow(F, "All")], saved_items: saves, trending_items: items, generations: [], characters: [], trending_profiles: Array.from({ length: 87 }, (_, p) => profile(`w${p}x`)), trending_copies: [] };
  const libs = (f: ReturnType<typeof fake>) => f.n.asks.filter((a) => a.includes("profile_handle=")).length;
  const reelsRead = (f: ReturnType<typeof fake>) => f.n.asks.filter((a) => a.startsWith("trending_items id in")).length;
  const first = (sort: Sort, db: import("@/lib/saved/store").SavedDb) => S.listSaved(db, U, null, { filters: { sort }, limit: 60, order: true });

  const views = fake(tables);
  const a = await first("views", S.dbSaved(views.admin));
  check("(b) Most viewed, first view: no library read; 12 light reads (150 reels each) + the page's one; the first 60 tiles", [libs(views), reelsRead(views), a.entries.length, a.order!.entries.length, views.n.unpacked < 1800 + 61], [0, 13, 60, 1800, true]);

  // one store for two instances (the platform's data cache)
  const store = new Map<string, Promise<import("@/lib/trending/libraryHistory").KeptLibrary>>();
  const shared: import("@/lib/trending/libraryHistory").SharedStore = (k, read) => (store.has(k) || store.set(k, read()), store.get(k)!);
  const instance = (f: ReturnType<typeof fake>): import("@/lib/saved/store").SavedDb => ({ ...S.dbSaved(f.admin), viral: (ids, rows) => H.libraryViralOf(f.admin, ids, { rows, shared }) });
  H.resetLibraryHistory();
  const cold = fake(tables);
  const b = (await first("trending", instance(cold))) as Answer;
  check("(b) Trending, nothing kept anywhere: 87 libraries once, one value out of `raw` a row; the saved reels' rows read once", [libs(cold), reelsRead(cold), cold.n.unpacked], [87, 13, 1800 + 87 * 300 + 87 /* the profiles' shared ids */ + 60]);
  H.resetLibraryHistory(); // another instance: its own memory empty, the shared store full
  const warm = fake(tables);
  const db = instance(warm);
  const c = await first("trending", db);
  check("(b) Trending on another instance: no library read, the same order", [libs(warm), reelsRead(warm), JSON.stringify(c.order) === JSON.stringify(b.order)], [0, 13, true]);
  await new Promise((go) => setTimeout(go, 30)); // (the first page's own errand after its answer: askCopies)
  warm.reset();
  const ids = R.nextIdsOf(b, 60)!;
  const two = R.joinNext(b, await S.savedPage(db, U, null, { ids: ids.ids, generationIds: ids.generationIds }), 60)!;
  check("(b) the next page: its 60 reels alone, the order's numbers on them", [libs(warm), reelsRead(warm), warm.n.reads, two.entries.length, two.entries.every((e, i) => M.entryIdOf(e) === b.order!.entries[i] && (e.item.stats?.viral_multiplier ?? null) === b.order!.viral![i])], [0, 1, 4, 120, true]);

  // before / after, with the database's time: a trip 10 ms, 0.02 ms a value out of `raw` (both a tenth or less of www's)
  const cost = { trip: 10, unpack: 0.02 };
  const timed = async (f: ReturnType<typeof fake>, work: () => Promise<unknown>) => {
    const t = performance.now();
    await work();
    return { ms: Math.round(performance.now() - t), ...f.n, asks: undefined };
  };
  H.resetLibraryHistory();
  const was = fake(tables, cost);
  const old: import("@/lib/saved/store").SavedDb = { ...S.dbSaved(was.admin), viral: (x) => H.libraryViralOf(was.admin, x) };
  const before = await timed(was, async () => {
    const one = await S.listSaved(old, U, null, { limit: 60 });
    let next = one;
    while (next.has_more) next = await S.listSaved(old, U, null, { offset: next.offset + next.limit, limit: 1000 });
  });
  const after: Record<string, Awaited<ReturnType<typeof timed>>> = {};
  for (const [name, sort, clean] of [["Most viewed", "views", true], ["Trending, warm", "trending", false], ["Trending, nothing kept", "trending", true]] as const) {
    H.resetLibraryHistory();
    if (clean) store.clear();
    const f = fake(tables, cost);
    if (!clean) {
      await first("trending", instance(f));
      H.resetLibraryHistory();
      f.reset();
    }
    after[name] = await timed(f, () => first(sort, instance(f)));
  }
  const line = (x: { ms: number; reads: number; rows: number; bytes: number; unpacked: number }) => `${x.ms} ms · ${x.reads} reads · ${x.rows} rows · ${(x.bytes / 1e6).toFixed(1)} MB from the database · ${x.unpacked} values out of raw`;
  console.log(`     before (every page, then the browser orders): ${line(before)}`);
  for (const [k, v] of Object.entries(after)) console.log(`     ${k}: ${line(v)}`);
  check("(b) timed: Most viewed and a warm Trending under half of before; nothing kept: fewer bytes and reads than before", [
    after["Most viewed"].ms < before.ms / 2, after["Trending, warm"].ms < before.ms / 2, after["Trending, nothing kept"].bytes < before.bytes && after["Trending, nothing kept"].reads < before.reads,
  ], [true, true, true]);
  H.resetLibraryHistory();
}

// ── (c) the view ──
{
  const src = (f: string) => readFileSync(f, "utf8");
  const data = { entries: [] } as unknown as Answer;
  check("(c) the grid's list: the saved list without a ranked sort; under one the server's order, the whole saved list ranked at once, else WAIT", [
    R.savedSourceOf({ ranked: false, view: undefined, listWhole: false }), R.savedSourceOf({ ranked: true, view: { data }, listWhole: true }), R.savedSourceOf({ ranked: true, view: undefined, listWhole: true }),
    R.savedSourceOf({ ranked: true, view: undefined, listWhole: false }), R.savedSourceOf({ ranked: true, view: { data: null }, listWhole: false }),
  ], ["list", "rank", "list", "wait", "wait"]);
  const u = { sort: "trending", type: null, character: null, q: "" } as const;
  check("(c) a view's key: the folder, the sort, Type, Character, the search (its ends trimmed)", new Set([R.rankKeyOf("a|0", u), R.rankKeyOf("b|0", u), R.rankKeyOf("a|0", { ...u, sort: "views" }), R.rankKeyOf("a|0", { ...u, type: "reel" }), R.rankKeyOf("a|0", { ...u, character: U }), R.rankKeyOf("a|0", { ...u, q: " rain " }), R.rankKeyOf("a|0", { ...u, q: "rain" })]).size, 6);
  check("(c) one list of several: the first holder's version", R.unionOf((x: { id: number; v: string }) => String(x.id), [{ id: 1, v: "a" }], null, [{ id: 1, v: "b" }, { id: 2, v: "c" }]), [{ id: 1, v: "a" }, { id: 2, v: "c" }]);
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const Wait = (await import("@/components/saved/SavedWait")).default;
  const html = renderToStaticMarkup(h(Wait, { cols: 6, square: false, phone: false }));
  check("(c) the wait: the site's sheen in the grid's own columns, said to a screen reader, no reel tile", [(html.match(/class="rs-skel"/g) ?? []).length, /repeat\(6, minmax\(0, 1fr\)\)/.test(html), /role="status" aria-busy="true" aria-label="Loading"/.test(html), /tr-tile/.test(html)], [18, true, true, false]);
  const page = src("src/components/saved/SavedPage.tsx");
  const hook = src("src/components/saved/useSavedRank.ts");
  check("(c) the page: the wait whenever a sort has nothing to show, before any other body; the count says it; the server's order never ordered again; no fallback to Saved newest", [
    page.includes("const waiting = !trashView && !data && !listError && (ranked || rank.seen.length > 0);"), /\) : waiting \? \(\n\s*<SavedWait /.test(page), page.includes("const countText = waiting ? SAVED_COPY.loading"),
    page.includes("const list = !entries ? [] : fromList ? sortEntries(filterEntries(entries, url), url.sort, now) : entries;"), /gridSort|pageFailed/.test(page),
  ], [true, true, true, true, false]);
  check("(c) the hook: the next pages by ids; a page joins only the order it was asked for", [/readSavedPage\(folder, recursive, ids\)/.test(hook), hook.includes("v.key === key && v.data?.order === d.order")], [true, true]);
  check("(c) Saved › Trash: what was read before it is read again on the way out (a restored output shows)", /if \(trashView\) queueMicrotask\(reload\);/.test(page), true);
}

// ── the bodies and the address ──
{
  const sp = (q: string) => M.readListQuery(new URLSearchParams(q));
  check("the list's address: order=1, now=", [sp("sort=views&order=1&now=1700000000000").order, sp("now=1700000000000").now, sp("now=x").now, sp("order=yes").order], [true, 1700000000000, undefined, undefined]);
  const { NOT_LOGGED } = await import("@/lib/accountEvents");
  check("the two reads by POST are no person's act: not in the activity log", ["/api/saved/page", "/api/saved/viral"].map((p) => NOT_LOGGED.includes(p)), [true, true]);
  const F = uid(1, "a"), G = uid(1, "9");
  check("the page's body: ids, pictures, outputs; nothing asked, a bad folder, too many → refused", [
    M.readPageBody({ folder: F, recursive: true, ids: ["x:1", "x:2#3"], generation_ids: [G] }), ...[{}, { folder: "nope", ids: ["x:1"] }, { ids: Array.from({ length: M.LIST_MAX + 1 }, (_, i) => `x:${i}`) }, null].map((b) => "error" in M.readPageBody(b)),
  ], [{ ok: { folder: F, recursive: true, ids: ["x:1", "x:2#3"], generation_ids: [G] } }, true, true, true, true]);
}

console.log(`saved-rank golden: ${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
