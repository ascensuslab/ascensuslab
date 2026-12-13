// Client-cache golden (2026-10-06, docs/INSTANT.md §1 rule 5 + §3 "Client cache", slice D) — offline: no network
// (fetch is stubbed and counted), a fake window (blur + sessionStorage), a fake clock (Date.now), no React.
//   (1) clientCache: concurrent calls share one read; fresh answers at once; stale answers at once AND reads again
//       behind (subscribe hears it); invalidate by key and by prefix, also of a read in flight; a failure keeps
//       nothing (an older value stays); focusFresh: after a blur the next call waits for a fresh read; no window =
//       straight to the fetcher
//   (2) fetchCharacters / fetchWardrobe through it: two calls = one GET; a copy; EVERY writer drops the list before
//       it resolves (a failed write too); the wardrobe writers that change an embedded outfit drop the characters
//   (3) the user: peekUser / subscribeUser over the "auth:user" key
//   (4) the feed snapshot (useJobsFeed): the round trip through sessionStorage → mergeRows([], rows); the DB wins
//       (a snapshot `processing` + the DB's `completed` → completed, both merged and shown beside); why the snapshot
//       is shown beside the state and not merged into it (a retried row; a row gone since); ≤ 100 newest; the 24 h
//       rule; another user's snapshot; garbage; a refusing storage; the getSnapshot memo; afterReads; RB1 (2026-10-07):
//       a feed run (a model run about a character) round-trips the snapshot and stays a feed run; the kind backfill's
//       filters (FEED_BACKFILL) ask for the feed's runs of that kind; LT1 (2026-10-25): a swap card's raw decodes
//       (rawImages — the lightbox's "Raw") come back from the stored snapshot, paired with its pictures
//   (5) LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §A §B): mergeRows' identity rule — a read that
//       brings nothing new to settled cards answers the very same array (fresh copies of the rows, a Realtime payload
//       without params, a stale in-flight copy, an empty read); one changed row / a fresh row → a new array with every
//       other card the same object; an in-flight card read again unchanged → the same array too (Fable's review,
//       repinned), its start's stamp / a new progress / its settle → a new array; a job note on a done row still lands. The poll's
//       rules: activeRowIds (the active cards' row ids, newest first, ≤ 40), RECONCILE_MS (60 s here — production;
//       development's 12 s by the source), reconcileDue (the 5th tick in production, every tick in development); the
//       hook's wiring by its source (the tick reads the active rows, never `reread`; the focus read; the snapshot
//       written on a change of `jobs` only)
//   npm run cache:golden        exit 0 = N/N OK; otherwise the failures, exit 1
import type { User } from "@supabase/supabase-js";
import { cachedFetch, invalidate, peek, subscribe } from "@/lib/clientCache";
import {
  CHARACTERS_KEY,
  addCharacterAsset,
  createCharacter,
  deleteCharacter,
  fetchCharacters,
  removeAsset,
  setDefaultAsset,
  updateCharacter,
  type CharacterWithAssets,
} from "@/lib/characters";
import {
  addWardrobeItem,
  fetchWardrobe,
  moveWardrobeItem,
  removeWardrobeItem,
  renameWardrobeFolder,
  wardrobeCacheKey,
  type WardrobeItem,
} from "@/lib/wardrobe";
import { USER_KEY, peekUser, subscribeUser } from "@/lib/useUser";
import { ACTIVE_READ_MAX, FALLBACK_MS, RECONCILE_MS, activeRowIds, isFeedRun, mergeRows, reconcileDue, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { readFileSync } from "node:fs";
import { createDeferredRefresh, createReadMark, nextReadMark, readFromMark, sweepMoved } from "@/components/feed/feedReads";
import {
  FEED_BACKFILL,
  SNAPSHOT_MAX_AGE_MS,
  afterReads,
  feedSnapshotKey,
  jobToRow,
  parseFeedSnapshot,
  saveFeedSnapshot,
  snapshotRowsOf,
  storedSnapshot,
  withSnapshot,
  type SnapshotStore,
} from "@/components/feed/useJobsFeed";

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
const ok = (name: string, cond: boolean, detail?: unknown) => check(name, cond ? true : detail ?? false, true);
/** let every queued promise callback run */
const settle = () => new Promise((r) => setTimeout(r, 0));
/** a promise resolved / rejected by hand */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// ── the fakes ────────────────────────────────────────────────────────────────
let clock = 1_800_000_000_000;
Date.now = () => clock;

class FakeStorage implements SnapshotStore {
  map = new Map<string, string>();
  refuse = false;
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    if (this.refuse) throw new Error("QuotaExceededError");
    this.map.set(k, String(v));
  }
}
const session = new FakeStorage();
const winListeners = new Map<string, (() => void)[]>();
const fakeWindow = {
  addEventListener: (type: string, fn: () => void) => winListeners.set(type, [...(winListeners.get(type) ?? []), fn]),
  removeEventListener: () => {},
  sessionStorage: session,
};
const blur = () => (winListeners.get("blur") ?? []).forEach((fn) => fn());
(globalThis as { window?: unknown }).window = fakeWindow;

// the app's own routes, stubbed and counted: "<METHOD> <url>"
const calls: string[] = [];
let failWrites = false;
let charactersSeen = 1;
const count = (prefix: string) => calls.filter((c) => c.startsWith(prefix)).length;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  calls.push(`${method} ${url}`);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  if (!url.startsWith("/api/")) throw new Error(`the golden tried the network: ${url}`);
  if (method !== "GET" && failWrites) return json({ error: "nope" }, 500);
  if (url === "/api/characters" && method === "GET")
    return json({ characters: Array.from({ length: charactersSeen }, (_, i) => ({ id: `c${i}`, name: `C${i}` })) });
  if (url.startsWith("/api/characters/assets")) return json(method === "DELETE" ? { ok: true } : { asset: { id: "a1" } });
  if (url.startsWith("/api/characters")) return json(method === "DELETE" ? { ok: true } : { character: { id: "c9" } });
  if (url.startsWith("/api/wardrobe") && method === "GET") return json({ items: [{ id: `w-${url}` }] });
  if (url.startsWith("/api/wardrobe")) {
    const body = JSON.parse(String(init?.body ?? "{}")) as { renameFolder?: unknown };
    return json(method === "DELETE" ? { ok: true } : body.renameFolder ? { moved: 2 } : { item: { id: "w9" } });
  }
  return json({ error: "unknown route" }, 404);
}) as typeof fetch;

// ── (1) clientCache ──────────────────────────────────────────────────────────
{
  invalidate("");
  let runs = 0;
  const d = deferred<string>();
  const f = () => {
    runs++;
    return d.promise;
  };
  const a = cachedFetch("k1", f);
  const b = cachedFetch("k1", f);
  d.resolve("v1");
  check("(1) concurrent calls share one read", [await a, await b, runs], ["v1", "v1", 1]);
  check("(1) peek after it landed", peek("k1"), "v1");

  clock += 10_000;
  check("(1) younger than the TTL: answered at once, no read", [await cachedFetch("k1", f), runs], ["v1", 1]);

  // stale: answered at once AND read again behind
  clock += 6_000; // 16 s old
  const heard: string[] = [];
  const off = subscribe("k1", (k) => heard.push(k));
  const d2 = deferred<string>();
  let got: string | undefined;
  void cachedFetch("k1", () => {
    runs++;
    return d2.promise;
  }).then((v) => (got = v));
  await settle();
  check("(1) stale: the old value answers before the re-read lands", [got, runs, peek("k1")], ["v1", 2, "v1"]);
  d2.resolve("v2");
  await settle();
  check("(1) stale: the re-read lands, subscribe hears it, the next call gets it", [peek("k1"), heard, await cachedFetch("k1", f), runs], ["v2", ["k1"], "v2", 2]);
  off();

  // invalidate — exact
  invalidate("k1");
  check("(1) invalidate(key): peek is gone", peek("k1"), undefined);
  const d3 = deferred<string>();
  const again = cachedFetch("k1", () => {
    runs++;
    return d3.promise;
  });
  d3.resolve("v3");
  check("(1) invalidate(key): the next call reads again", [await again, runs], ["v3", 3]);

  // invalidate — prefix
  await cachedFetch("wardrobe:all", async () => "A");
  await cachedFetch("wardrobe:outfit", async () => "O");
  await cachedFetch("characters", async () => "C");
  invalidate("wardrobe:");
  check("(1) invalidate(prefix) drops every key under it, no other", [peek("wardrobe:all"), peek("wardrobe:outfit"), peek("characters")], [undefined, undefined, "C"]);

  // invalidate a read in flight: it lands nowhere, its waiters still get it, nobody hears it
  const heard2: string[] = [];
  const off2 = subscribe("k2", (k) => heard2.push(k));
  const d4 = deferred<string>();
  const inFlight = cachedFetch("k2", () => d4.promise);
  invalidate("k2");
  d4.resolve("old");
  check("(1) a read invalidated in flight: its waiter gets it, the cache keeps nothing, no notify", [await inFlight, peek("k2"), heard2], ["old", undefined, []]);
  let runs2 = 0;
  await cachedFetch("k2", async () => (runs2++, "new"));
  check("(1) … and the next call reads again", [peek("k2"), runs2, heard2], ["new", 1, ["k2"]]);
  off2();

  // a failure: every waiter gets it, nothing is kept; an older value survives a failed re-read
  const d5 = deferred<string>();
  const e1 = cachedFetch("k3", () => d5.promise).catch((e: Error) => `err:${e.message}`);
  const e2 = cachedFetch("k3", () => d5.promise).catch((e: Error) => `err:${e.message}`);
  d5.reject(new Error("down"));
  check("(1) a failed read: both waiters get the error, nothing kept", [await e1, await e2, peek("k3")], ["err:down", "err:down", undefined]);
  check("(1) … the next call reads again", await cachedFetch("k3", async () => "up"), "up");
  clock += 20_000;
  check("(1) stale + the re-read fails: the old value answers", await cachedFetch("k3", async () => Promise.reject(new Error("down"))), "up");
  await settle();
  check("(1) … and stays", peek("k3"), "up");

  // subscribe by prefix; unsubscribe
  const heard3: string[] = [];
  const off3 = subscribe("wardrobe:", (k) => heard3.push(k));
  await cachedFetch("wardrobe:misc", async () => "M");
  off3();
  await cachedFetch("wardrobe:background", async () => "B");
  check("(1) subscribe(prefix) hears each key under it; unsubscribe stops it", heard3, ["wardrobe:misc"]);

  // focusFresh: after a blur the next call waits for a fresh read; without it the value answers
  let fr = 0;
  await cachedFetch("ff", async () => `f${++fr}`, { focusFresh: true });
  await cachedFetch("plain", async () => "p1");
  check("(1) focusFresh: no blur → the value answers at once", [await cachedFetch("ff", async () => `f${++fr}`, { focusFresh: true }), fr], ["f1", 1]);
  blur();
  const d6 = deferred<string>();
  let got6: string | undefined;
  const p6 = cachedFetch("ff", () => (fr++, d6.promise), { focusFresh: true }).then((v) => (got6 = v));
  await settle();
  check("(1) focusFresh: after a blur the call WAITS (the old value is not answered)", [got6, fr], [undefined, 2]);
  d6.resolve("f2");
  await p6;
  check("(1) … and gets the fresh read", got6, "f2");
  check("(1) … a key without focusFresh still answers at once after the blur", await cachedFetch("plain", async () => "p2"), "p1");
  check("(1) … a value landed after the blur answers at once", [await cachedFetch("ff", async () => `f${++fr}`, { focusFresh: true }), fr], ["f2", 2]);

  // no window: straight to the fetcher (never a cache shared by requests on a server)
  delete (globalThis as { window?: unknown }).window;
  let srv = 0;
  await cachedFetch("srv", async () => ++srv);
  await cachedFetch("srv", async () => ++srv);
  (globalThis as { window?: unknown }).window = fakeWindow;
  check("(1) no window: every call runs its fetcher, nothing kept", [srv, peek("srv")], [2, undefined]);
}

// ── (2) the fetchers and their writers ───────────────────────────────────────
{
  invalidate("");
  calls.length = 0;
  const [a, b] = await Promise.all([fetchCharacters(), fetchCharacters()]);
  await fetchCharacters();
  check("(2) fetchCharacters ×3 (two at once, one after) = one GET /api/characters", [count("GET /api/characters"), a.length, b.length], [1, 1, 1]);
  a.push({ id: "junk" } as CharacterWithAssets);
  check("(2) fetchCharacters answers a copy: a caller's push never reaches the cache", (await fetchCharacters()).length, 1);
  check("(2) the key", CHARACTERS_KEY, "characters");

  const writers: [string, () => Promise<unknown>][] = [
    ["createCharacter", () => createCharacter({ name: "N", gender: "woman" })],
    ["updateCharacter", () => updateCharacter("c0", { name: "M" })],
    ["deleteCharacter", () => deleteCharacter("c0")],
    ["addCharacterAsset", () => addCharacterAsset({ characterId: "c0", role: "face", url: "https://storage.realstagram.ai/x.png" })],
    ["setDefaultAsset", () => setDefaultAsset("a1")],
    ["removeAsset", () => removeAsset("a1")],
  ];
  for (const [name, w] of writers) {
    await fetchCharacters(); // cached now
    const before = count("GET /api/characters");
    let seenInside: unknown = "unset";
    await w().then(() => (seenInside = peek(CHARACTERS_KEY)));
    charactersSeen++;
    const list = await fetchCharacters();
    check(`(2) ${name}: dropped before it resolved; the next read is fresh`, [seenInside, count("GET /api/characters") - before, list.length], [undefined, 1, charactersSeen]);
  }
  failWrites = true;
  await fetchCharacters();
  const before = count("GET /api/characters");
  const err = await updateCharacter("c0", { name: "x" }).catch((e: Error) => e.message);
  failWrites = false;
  await fetchCharacters();
  check("(2) a failed write drops the list too (it may have landed)", [err, count("GET /api/characters") - before], ["nope", 1]);

  // wardrobe
  invalidate("");
  calls.length = 0;
  await Promise.all([fetchWardrobe("outfit"), fetchWardrobe("outfit"), fetchWardrobe(), fetchWardrobe()]);
  await fetchWardrobe("outfit");
  check("(2) fetchWardrobe: one GET per kind for every caller", [count("GET /api/wardrobe?kind=outfit"), count("GET /api/wardrobe")], [1, 2]);
  check("(2) wardrobeCacheKey", [wardrobeCacheKey("outfit"), wardrobeCacheKey("misc"), wardrobeCacheKey()], ["wardrobe:outfit", "wardrobe:misc", "wardrobe:all"]);
  const wardrobeWriters: [string, () => Promise<unknown>, boolean][] = [
    ["addWardrobeItem", () => addWardrobeItem({ kind: "outfit", url: "https://storage.realstagram.ai/w.png" }), false],
    ["moveWardrobeItem", () => moveWardrobeItem("w1", { folder: "anna" }), true],
    ["renameWardrobeFolder", () => renameWardrobeFolder("outfit", "anna", "bella"), true],
    ["removeWardrobeItem", () => removeWardrobeItem("w1"), true],
  ];
  for (const [name, w, dropsCharacters] of wardrobeWriters) {
    await Promise.all([fetchWardrobe("outfit"), fetchWardrobe(), fetchCharacters()]);
    let inside: unknown[] = [];
    await w().then(() => (inside = [peek(wardrobeCacheKey("outfit")), peek(wardrobeCacheKey()), peek(CHARACTERS_KEY) === undefined]));
    check(`(2) ${name}: every wardrobe list dropped before it resolved; the characters ${dropsCharacters ? "too (embedded outfit)" : "kept"}`, inside, [undefined, undefined, dropsCharacters]);
  }
  const n0 = count("GET /api/wardrobe?kind=outfit");
  await fetchWardrobe("outfit");
  check("(2) … and the next wardrobe read is fresh", count("GET /api/wardrobe?kind=outfit") - n0, 1);
  const w = await fetchWardrobe("outfit");
  (w as WardrobeItem[]).length = 0;
  check("(2) fetchWardrobe answers a copy", (await fetchWardrobe("outfit")).length, 1);
}

// ── (3) the user ─────────────────────────────────────────────────────────────
const asUser = async (id: string | null) => {
  invalidate(USER_KEY);
  if (id) await cachedFetch(USER_KEY, async () => ({ id }) as User);
};
{
  invalidate("");
  let heard = 0;
  const off = subscribeUser(() => heard++);
  check("(3) peekUser before any answer", peekUser(), null);
  await asUser("u1");
  check("(3) peekUser after cachedUser's answer landed; subscribeUser heard it", [peekUser()?.id, heard], ["u1", 1]);
  off();
}

// ── (4) the feed snapshot ────────────────────────────────────────────────────
const T = (s: number) => new Date(clock - s * 1000).toISOString();
const row = (id: string, over: Partial<GenRow> = {}): GenRow => ({
  id,
  provider_job_id: `atlas:${id}`,
  status: "completed",
  prompt: `[video] ${id}`,
  mode: "video",
  model: "wan-3.0",
  params: { seed: 7, width: 720, height: 1280 },
  image_urls: [`https://storage.realstagram.ai/generations/u1/${id}.mp4`],
  error: null,
  created_at: T(100),
  completed_at: T(50),
  character_id: "c1",
  ...over,
});
const ROWS: GenRow[] = [
  row("v1", { created_at: T(10) }),
  row("s1", {
    mode: "swap",
    created_at: T(20),
    prompt: "swap",
    params: { swap: { seed: 42, batch: 2 }, swapOutputs: [{ prefix: "output", url: "https://s/o0.png" }, { prefix: "output", url: "https://s/o1.png" }, { prefix: "raw", url: "https://s/raw_0.png" }, { prefix: "raw", url: "https://s/raw_1.png" }] },
    image_urls: ["https://s/o0.png", "https://s/o1.png", "https://s/raw_0.png", "https://s/raw_1.png"],
    character_id: null,
  }),
  row("u1x", {
    mode: "upscale",
    status: "processing",
    created_at: T(30),
    completed_at: null,
    image_urls: null,
    params: { upscale: { engine: "byteplus", resolution: "1080p", sourceUrl: "https://storage.realstagram.ai/a.mp4", sourceSeconds: 8, usdPerSecond: 0.02 } },
  }),
  row("k1", {
    mode: "carousel",
    status: "failed",
    error: "blocked",
    created_at: T(40),
    image_urls: null,
    params: { carousel: { id: "car1", idx: 2, of: 3, style: "moment", n: 1 } },
  }),
  row("p1", { status: "pending", created_at: T(5), completed_at: null, image_urls: null, params: null }),
];
const dbCards = mergeRows([], ROWS);
{
  invalidate("");
  session.map.clear();
  // the round trip of each row: row → card → row → card gives the same card
  for (const r of ROWS) {
    const j = rowToJob(r) as Job & { dbId: string };
    check(`(4) jobToRow round trip: ${r.id} (${r.mode}, ${r.status})`, rowToJob(jobToRow(j)), rowToJob(r));
  }
  // RB1: a feed run (a Wan video a workflow made about a character) round-trips and stays one
  const feedRun = row("fr1", {
    mode: "model",
    model: "alibaba/wan-3.0-prime/reference-to-video",
    character_id: "c1",
    params: {
      run: { model: "alibaba/wan-3.0-prime/reference-to-video", name: "Wan", kind: "video", endpoint: "generateVideo", inputs: { duration: 5 }, estimate: { usd: 0.31 }, characterId: "c1" },
      workflow: { runId: "r1", stepId: "s1", key: "video", attempt: 1 },
    },
  });
  const fj = rowToJob(feedRun) as Job & { dbId: string };
  check("(4) RB1 a feed run: jobToRow round trip, still a feed run (kind, character)", [rowToJob(jobToRow(fj)), isFeedRun(rowToJob(jobToRow(fj)))], [rowToJob(feedRun), true]);
  check("(4) RB1 the kind backfill asks for the feed's runs of that kind (every model run of the kind, 2026-11-29); LE5 + the lightbox's edits of that kind", FEED_BACKFILL, {
    video: "mode.in.(video,upscale),and(mode.eq.model,params->run->>kind.eq.video),and(mode.eq.edit,params->edit->>kind.eq.video)",
    swap: "mode.eq.swap,and(mode.eq.model,params->run->>kind.eq.image),and(mode.eq.edit,params->edit->>kind.eq.image)",
  });
  // optimistic cards stay out
  const optimistic: Job = { id: "local-1", seed: 0, prompt: "[video] new", width: 0, height: 0, status: "submitting", startedAt: clock };
  const sending: Job = { ...rowToJob(row("x1", { created_at: T(1) })), status: "submitting" };
  const state = [optimistic, sending, ...dbCards];
  await asUser("u1");
  ok("(4) saveFeedSnapshot writes", saveFeedSnapshot(session, "u1", state, clock));
  const stored = JSON.parse(session.getItem(feedSnapshotKey("u1"))!) as { at: number; userId: string; rows: GenRow[] };
  check("(4) the stored shape: { at, userId, rows } — the optimistic / sending cards left out, newest first", [stored.at, stored.userId, stored.rows.map((r) => r.id)], [clock, "u1", ["p1", "v1", "s1", "u1x", "k1"]]);
  const seeded = storedSnapshot();
  check("(4) storedSnapshot → the very cards mergeRows([], rows) gives the DB rows", seeded, mergeRows([], ROWS));
  // LT1: the swap card's raw decodes ride in the stored row (graded then raw — the worker's order) and come back paired
  const s1Stored = stored.rows.find((r) => r.id === "s1");
  const s1Seed = seeded?.find((j) => j.dbId === "s1");
  check("(4) LT1 the snapshot keeps a swap's raw decodes: stored graded then raw; the card's images + rawImages back", [s1Stored?.image_urls, s1Seed?.images, s1Seed?.rawImages], [
    ["https://s/o0.png", "https://s/o1.png", "https://s/raw_0.png", "https://s/raw_1.png"], ["https://s/o0.png", "https://s/o1.png"], ["https://s/raw_0.png", "https://s/raw_1.png"],
  ]);
  ok("(4) storedSnapshot answers the same array until a write (useSyncExternalStore)", storedSnapshot() === seeded);
  saveFeedSnapshot(session, "u1", dbCards, clock);
  ok("(4) … and a new one after a write", storedSnapshot() !== seeded && storedSnapshot() !== null);

  // ≤ 100, the newest
  const many = mergeRows([], Array.from({ length: 150 }, (_, i) => row(`m${i}`, { created_at: T(1000 - i) })));
  const kept = snapshotRowsOf(many);
  check("(4) ≤ 100 rows, the newest first", [kept.length, kept[0].id, kept[99].id], [100, "m149", "m50"]);

  // the DB wins — the brief's case: a snapshot row `processing`, the DB row `completed`
  const snapRow = row("d1", { status: "processing", completed_at: null, image_urls: null });
  const dbRow = row("d1", { status: "completed" });
  const merged = mergeRows(mergeRows([], [snapRow]), [dbRow]);
  check("(4) DB wins (merged): snapshot processing + DB completed → completed", [merged.length, merged[0].status, merged[0].images], [1, "done", dbRow.image_urls]);
  const beside = withSnapshot(mergeRows([], [dbRow]), mergeRows([], [snapRow]));
  check("(4) DB wins (beside — the hook): the state's card shows, the snapshot's never", [beside.length, beside[0].status], [1, "done"]);

  // why beside and not merged: a retried slide (failed → processing, the same row) …
  const failedSnap = row("r1", { mode: "carousel", status: "failed", error: "blocked", completed_at: T(60), params: { carousel: { id: "car2", idx: 1, of: 2, style: "big", n: 1 } } });
  const retried = row("r1", { mode: "carousel", status: "processing", error: null, completed_at: null, image_urls: null, params: failedSnap.params });
  check("(4) merged INTO the state, a snapshot `failed` card would shadow its retried row (isStaleRow) — so it is not", mergeRows(mergeRows([], [failedSnap]), [retried])[0].status, "error");
  check("(4) beside the state, the retried row shows", withSnapshot(mergeRows([], [retried]), mergeRows([], [failedSnap]))[0].status, "generating");
  // … and a row gone since (archived / cleared / deleted): shown only until the reads finished
  const stateAfterHydrate = mergeRows([], [row("v1", { created_at: T(10) })]);
  const seedWithGhost = mergeRows([], [row("v1", { created_at: T(10) }), row("gone", { created_at: T(11) })]);
  check("(4) a snapshot card the state lacks stands in until live …", withSnapshot(stateAfterHydrate, seedWithGhost).map((j) => j.id), ["gone", "v1"]);
  ok("(4) … then the state alone, the very array (live: no snapshot)", withSnapshot(stateAfterHydrate, null) === stateAfterHydrate);
  const optimisticRef: Job = { id: "local-2", jobRef: "atlas:j1", seed: 0, prompt: "x", width: 0, height: 0, status: "queued", startedAt: clock };
  check("(4) a snapshot card the state has by job ref (an optimistic card) is not shown twice", withSnapshot([optimisticRef], mergeRows([], [row("j1")])).map((j) => j.id), ["local-2"]);

  // 24 h
  saveFeedSnapshot(session, "u1", dbCards, clock - SNAPSHOT_MAX_AGE_MS - 1);
  check("(4) older than 24 h: ignored", storedSnapshot(), null);
  saveFeedSnapshot(session, "u1", dbCards, clock - 23 * 3600_000);
  check("(4) 23 h old: shown", storedSnapshot()?.length, dbCards.length);
  saveFeedSnapshot(session, "u1", dbCards, clock);
  clock += SNAPSHOT_MAX_AGE_MS + 1;
  check("(4) … a snapshot read once ages out in memory too", storedSnapshot(), null);
  clock -= SNAPSHOT_MAX_AGE_MS + 1;

  // another account
  await asUser("u2");
  check("(4) another user: u1's snapshot is never read for u2", storedSnapshot(), null);
  session.setItem(feedSnapshotKey("u2"), session.getItem(feedSnapshotKey("u1"))!);
  check("(4) u1's snapshot under u2's key: its userId says no", [parseFeedSnapshot(session.getItem(feedSnapshotKey("u2")), "u2"), storedSnapshot()], [null, null]);
  await asUser(null);
  check("(4) no user known: nothing", storedSnapshot(), null);
  await asUser("u1");

  // garbage
  const good = { id: "g1", provider_job_id: null, status: "completed", prompt: "p", params: null, image_urls: null, error: null, created_at: T(1) };
  check("(4) garbage: not JSON / not a snapshot / rows not a list → null", [parseFeedSnapshot("{oops", "u1"), parseFeedSnapshot("{}", "u1"), parseFeedSnapshot(JSON.stringify({ at: clock, userId: "u1", rows: "x" }), "u1"), parseFeedSnapshot(JSON.stringify({ at: "now", userId: "u1", rows: [] }), "u1"), parseFeedSnapshot(null, "u1")], [null, null, null, null, null]);
  const mixed = parseFeedSnapshot(JSON.stringify({ at: clock, userId: "u1", rows: [good, null, 5, { ...good, id: "" }, { ...good, id: "g2", prompt: 5 }, { ...good, id: "g3", image_urls: [1] }, { ...good, id: "g4", params: [] }, { ...good, id: "g5", status: undefined }, { ...good, id: "g6", mode: "video" }] }), "u1");
  check("(4) garbage rows dropped, good ones kept", mixed?.rows.map((r) => r.id), ["g1", "g6"]);
  session.setItem(feedSnapshotKey("u3"), "not json at all");
  await asUser("u3");
  check("(4) a stored snapshot that cannot parse: ignored", storedSnapshot(), null);
  await asUser("u1");

  // the storage refuses
  session.refuse = true;
  check("(4) a refusing storage (quota): saveFeedSnapshot says false — the hook stops writing", saveFeedSnapshot(session, "u1", dbCards, clock), false);
  session.refuse = false;
  check("(4) no storage: false", saveFeedSnapshot(null, "u1", dbCards, clock), false);

  // afterReads: done once the reads finished, not when cancelled, also after a throw
  const seen: string[] = [];
  const reads = afterReads(() => seen.push("done"), async () => {
    seen.push("reads");
  });
  await reads({ supabase: null as never, cancelled: () => false });
  await afterReads(() => seen.push("done-cancelled"), async () => {})({ supabase: null as never, cancelled: () => true });
  await Promise.resolve(
    afterReads(() => seen.push("done-after-throw"), async () => {
      throw new Error("x");
    })({ supabase: null as never, cancelled: () => false }),
  ).catch(() => seen.push("threw"));
  check("(4) afterReads: done after the reads; never when cancelled; after a throw too", seen, ["reads", "done", "done-after-throw", "threw"]);
}

// ── (5) LG1: mergeRows' identity rule + the poll's cadence ───────────────────
{
  const copy = <V,>(v: V): V => JSON.parse(JSON.stringify(v)) as V;
  const settledRows = ROWS.filter((r) => r.status === "completed" || r.status === "failed");
  const state = mergeRows([], settledRows);
  check("(5) the settled cards (v1 · s1 swap · k1 failed slide)", state.map((j) => `${j.dbId}:${j.status}`).sort(), ["k1:error", "s1:done", "v1:done"]);
  ok("(5) the same rows read again (fresh copies — a poll, a refetch): the very same array", mergeRows(state, copy(settledRows)) === state);
  ok("(5) an empty read: the very same array; nothing into nothing: the very same []", mergeRows(state, []) === state && (() => { const e: Job[] = []; return mergeRows(e, []) === e; })());
  // a Realtime UPDATE of a settled row carries no params (TOAST): the same status / files → nothing new
  ok("(5) a Realtime payload without params for a done card, the same status / completed_at / files: the same array", mergeRows(state, [{ ...copy(settledRows[0]), params: null }]) === state);
  // stuck-done: an in-flight copy of a done row is older news — dropped, no copy made (before LG1: a new array anyway)
  ok("(5) a stale in-flight copy of a done row (isStaleRow): the same array", mergeRows(state, [{ ...copy(row("v1", { created_at: T(10) })), status: "processing", completed_at: null, image_urls: null }]) === state);
  // one changed row → a new array; the other cards are the very same objects
  const v1Done = settledRows.find((r) => r.id === "v1")!;
  const moved = mergeRows(state, [{ ...copy(v1Done), image_urls: ["https://storage.realstagram.ai/generations/u1/v1-b.mp4"] }]);
  const same = (id: string) => moved.find((j) => j.dbId === id) === state.find((j) => j.dbId === id);
  check("(5) one changed row (its files): a new array, that card a new object with the new file, every other card the same object", [moved !== state, moved.length, same("v1"), moved.find((j) => j.dbId === "v1")?.images, same("s1"), same("k1")], [
    true, 3, false, ["https://storage.realstagram.ai/generations/u1/v1-b.mp4"], true, true,
  ]);
  const failedLater = mergeRows(state, [{ ...copy(v1Done), completed_at: T(1) }]);
  check("(5) a later completed_at, another error: each a new array", [failedLater !== state, mergeRows(state, [{ ...copy(settledRows.find((r) => r.id === "k1")!), error: "another" }]) !== state], [true, true]);
  // a job note written on a done row (jobNotesServer — params only): it still lands
  const noted = mergeRows(state, [{ ...copy(v1Done), params: { ...v1Done.params, note: { text: "keep", by: { by: "user", name: "d", at: T(1) } } } }]);
  check("(5) a job note on a done row (params only): a new array, the note on the card", [noted !== state, (noted.find((j) => j.dbId === "v1")?.params as { note?: { text: string } } | null)?.note?.text], [true, "keep"]);
  // a fresh row → a new array, in front; the others the same objects
  const withFresh = mergeRows(state, [row("n1", { created_at: T(0) })]);
  check("(5) a fresh row: a new array, the new card in front, the others the same objects", [withFresh !== state, withFresh[0].dbId, withFresh.slice(1).every((j, i) => j === state[i])], [true, "n1", true]);
  // an in-flight card read again unchanged: a no-op too (repinned 2026-10-28 on Fable's review of LG1 — before: "merged
  // as before (a new array)"); a changed one merges as before — the others stay the same objects
  const upParams = { upscale: { engine: "byteplus", resolution: "1080p", sourceUrl: "https://storage.realstagram.ai/a.mp4", sourceSeconds: 8, usdPerSecond: 0.02 } };
  const pendingRow = row("u1x", { mode: "upscale", status: "pending", provider_job_id: null, created_at: T(30), completed_at: null, image_urls: null, params: upParams });
  const queuedUp = mergeRows(state, [pendingRow]);
  const runningRow = row("u1x", { mode: "upscale", status: "processing", created_at: T(30), completed_at: null, image_urls: null, params: upParams });
  const running = mergeRows(queuedUp, [runningRow]);
  check("(5) an in-flight card: its start's stamp (pending → processing with its job ref) → a new array, the ref on the card, the others the same objects", [running !== queuedUp, running.find((j) => j.dbId === "u1x")?.jobRef, running.filter((j) => j.dbId !== "u1x").every((j) => queuedUp.includes(j))], [true, "atlas:u1x", true]);
  const again = mergeRows(running, [copy(runningRow)]);
  check("(5) an in-flight card read again unchanged (a fresh copy — the poll's tick): the very same array", [again === running, again.find((j) => j.dbId === "u1x")?.status], [true, "generating"]);
  const moving = mergeRows(running, [{ ...copy(runningRow), params: { ...upParams, progress: { pct: 40, phase: "sampling" } } }]);
  check("(5) … the same row with a new progress in its params → a new array, the progress on the card, the others the same objects", [moving !== running, (moving.find((j) => j.dbId === "u1x")?.params as { progress?: { pct: number } } | null)?.progress?.pct, moving.filter((j) => j.dbId !== "u1x").every((j) => running.includes(j))], [true, 40, true]);
  ok("(5) … and that progress read again → the same array", mergeRows(moving, [{ ...copy(runningRow), params: { ...upParams, progress: { pct: 40, phase: "sampling" } } }]) === moving);
  // the settle of that in-flight card lands
  const settled = mergeRows(again, [row("u1x", { mode: "upscale", status: "completed", created_at: T(30), completed_at: T(2), image_urls: ["https://storage.realstagram.ai/up.mp4"], params: { upscale: { engine: "byteplus", resolution: "1080p", sourceUrl: "https://storage.realstagram.ai/a.mp4", sourceSeconds: 8, usdPerSecond: 0.02 } } })]);
  check("(5) … and its settle lands (done, the file), then a re-read of it is a no-op", [settled.find((j) => j.dbId === "u1x")?.status, settled.find((j) => j.dbId === "u1x")?.videoUrl, mergeRows(settled, copy([row("u1x", { mode: "upscale", status: "completed", created_at: T(30), completed_at: T(2), image_urls: ["https://storage.realstagram.ai/up.mp4"], params: { upscale: { engine: "byteplus", resolution: "1080p", sourceUrl: "https://storage.realstagram.ai/a.mp4", sourceSeconds: 8, usdPerSecond: 0.02 } } })])) === settled], [
    "done", "https://storage.realstagram.ai/up.mp4", true,
  ]);
  // a swap card done: its graded + raw files compared as the card holds them
  const s1 = settledRows.find((r) => r.id === "s1")!;
  ok("(5) a done swap read again (graded + raw): the same array; one raw file changed: a new array", mergeRows(state, [copy(s1)]) === state && mergeRows(state, [{ ...copy(s1), image_urls: ["https://s/o0.png", "https://s/o1.png", "https://s/raw_0.png", "https://s/raw_9.png"], params: { ...(s1.params as object), swapOutputs: [] } }]) !== state);

  // the poll's rows: the active cards' row ids, newest first, ≤ 40; a card without a row id skipped
  const card = (id: string, status: Job["status"], at: number, dbId: string | null = id): Job => ({ id, dbId: dbId ?? undefined, seed: 0, prompt: "", width: 0, height: 0, status, startedAt: at });
  const mix = [card("a", "done", 5), card("b", "generating", 1), card("c", "queued", 9), card("local", "submitting", 99, null), card("d", "error", 7), card("e", "submitting", 3), card("b", "generating", 1)];
  check("(5) activeRowIds: generating / queued / submitting with a row id, newest first, once each; done / error out", activeRowIds(mix), ["c", "e", "b"]);
  const many = Array.from({ length: 60 }, (_, i) => card(`g${i}`, "generating", i));
  check("(5) activeRowIds: ≤ 40 (ACTIVE_READ_MAX), the newest", [ACTIVE_READ_MAX, activeRowIds(many).length, activeRowIds(many)[0], activeRowIds(many)[39]], [40, 40, "g59", "g20"]);
  check("(5) nothing active → no ids (the tick reads nothing)", activeRowIds(state), []);

  // the cadence: 60 s in production (this process is not "development"), every tick in development
  check("(5) RECONCILE_MS = 60 s here (production), FALLBACK_MS 12 s", [process.env.NODE_ENV === "development", RECONCILE_MS, FALLBACK_MS], [false, 60_000, 12_000]);
  const ticks = [12_000, 24_000, 36_000, 48_000, 59_990, 72_000];
  check("(5) reconcileDue in production: the 5th tick (a timer a few ms early counts), not before", ticks.map((t) => reconcileDue(0, t)), [false, false, false, false, true, true]);
  check("(5) reconcileDue in development (every = 12 s): every tick, early or late", [11_990, 12_000, 12_500].map((t) => reconcileDue(0, t, FALLBACK_MS)), [true, true, true]);
  const jobsSrc = readFileSync("src/lib/jobs.ts", "utf8");
  check("(5) jobs.ts: RECONCILE_MS is FALLBACK_MS in development, 60 s otherwise (Next inlines NODE_ENV)", /export const RECONCILE_MS = process\.env\.NODE_ENV === "development" \? FALLBACK_MS : 60_000;/.test(jobsSrc), true);

  // the hook's wiring (the source)
  const hook = readFileSync("src/components/feed/useJobsFeed.ts", "utf8");
  const tick = hook.slice(hook.indexOf("// Slow fallback while anything is active"), hook.indexOf("// FQ1: the hydrate's select once more"));
  check("(5) the tick: active only, one at a time; the reconcile under reconcileDue; the active rows by id (readRows), the hidden ones out, the rest merged; never reread / the 100-row select", [
    /if \(busy \|\| !jobsRef\.current\.some\(isActiveJob\)\) return;/.test(tick), /if \(reconcileDue\(reconciled, Date\.now\(\)\)\) \{\s*reconciled = Date\.now\(\);\s*await fetch\("\/api\/reconcile", \{ method: "POST" \}\)/.test(tick),
    /const ids = activeRowIds\(jobsRef\.current\);[\s\S]*const \{ data \} = await readRows\(ids\);/.test(tick), /!feedShowsRow\(r\)/.test(tick), /setJobs\(\(prev\) => mergeRows\(prev, kept\)\)/.test(tick),
    /reread|HYDRATE_LIMIT|\.limit\(/.test(tick), /\}, FALLBACK_MS\);/.test(tick),
  ], [true, true, true, true, true, false, true]);
  // OP2 (2026-12-07, PF-11): the focus reads only the rows newer than the server read mark (reread({ newer: true }))
  check("(5) the focus read: the rows newer than the server read mark (reread), ≤ once per FALLBACK_MS, the mount counting as the last", /lastFocusRead\.current = Date\.now\(\);\s*const onFocus = \(\) => \{\s*const now = Date\.now\(\);\s*if \(now - lastFocusRead\.current < FALLBACK_MS\) return;\s*lastFocusRead\.current = now;\s*void reread\(\{ newer: true \}\)/.test(hook), true);
  check("(5) the snapshot is written on a change of `jobs` (no counter): a no-op read writes nothing", /pendingWrite\.current = \{ uid: liveAs, jobs \};[\s\S]{0,200}\}, \[jobs, liveAs, flushSnapshot\]\);/.test(hook), true);
  check("(5) the swap poll and the self-heal untouched (their cadences)", [/setInterval\(tick, SWAP_POLL_MS\)/.test(hook), /\}, SWAP_HEAL_TICK_MS\);/.test(hook)], [true, true]);
}

// OP2 (2026-12-07, audit PF-11): the Feed's mount reads the newest 100 once, again only when its sweep moved something;
// the focus reads only rows newer than the server read mark (never a row heard through Realtime)
{
  check("(6) sweepMoved: a row settled or a run woken / ended; nothing moved, an error, a strange shape = false",
    [sweepMoved({ generations: { checked: 3, completed: 1, failed: 0 } }), sweepMoved({ generations: { completed: 0, failed: 2 } }),
     sweepMoved({ generations: { completed: 0, failed: 0 }, workflows: { runs: 2, woken: 1, ended: 0 } }), sweepMoved({ generations: { completed: 0, failed: 0 }, workflows: { runs: 1, woken: 0, ended: 1 } }),
     sweepMoved({ generations: { checked: 5, completed: 0, failed: 0, skipped: 1 }, workflows: { runs: 3, woken: 0, ended: 0 } }), sweepMoved(null), sweepMoved({ error: "x" }),
     sweepMoved({ generations: { completed: "1" } })],
    [true, true, true, true, false, false, false, false]);
  const A = "2026-12-07T10:00:00.123456+00:00", B = "2026-12-07T12:00:00.5+00:00", C = "2026-12-07T13:00:00+00:00";
  check("(6) nextReadMark: a complete read moves the mark to its newest row; a full newer-only page (incomplete) leaves it; none read = null",
    [nextReadMark(null, [{ created_at: A }, { created_at: B }], true), nextReadMark(A, [{ created_at: C }], false), nextReadMark(B, [], true), nextReadMark(C, [{ created_at: A }], true), nextReadMark(null, [], true)],
    [B, A, B, C, null]);
  const rm = createReadMark(); rm.note([{ created_at: A }], true); const m1 = rm.since(); rm.note([{ created_at: C }], false); const m2 = rm.since(); rm.note([{ created_at: C }], true);
  check("(6) readFromMark: 5 s under the mark (a row that committed late in a burst is read again); an unreadable mark as is",
    [readFromMark("2026-12-07T12:00:03.123456+00:00"), readFromMark("x")], ["2026-12-07T11:59:58.123Z", "x"]);
  // F2 REPIN: the focus read goes through feedList's one builder (feedNewestSelect's `after` → .gt("created_at", after))
  check("(6) the focus read starts 5 s under the mark", [
    /feedNewestSelect\(supabase, trash, cols, since \? readFromMark\(since\) : null\)/.test(readFileSync("src/components/feed/useJobsFeed.ts", "utf8")),
    /\(after \? q\.gt\("created_at", after\) : q\)/.test(readFileSync("src/components/feed/feedList.ts", "utf8")),
  ], [true, true]);
  check("(6) createReadMark keeps one mark: complete reads move it, incomplete ones do not", [m1, m2, rm.since()], [A, A, C]);
  const hookSrc = readFileSync("src/components/feed/useJobsFeed.ts", "utf8");
  check("(6) the mount's second select runs only when the sweep moved something", /const answer: unknown = await swept;\s*if \(cancelled\(\)\) return;[\s\S]{0,700}if \(sweepMoved\(answer\)\) await hydrate\(\);/.test(hookSrc), true);
  // F2 REPIN: + the document's early first screen, laid as the mount's select (complete, as it is that select)
  check("(6) the mark: the mount's select (or F2's early answer of it) moves it; a reread moves it only when complete; nothing else writes it (never Realtime)",
    [/readMark\.note\(rows as GenRow\[\], true\);/.test(hookSrc),
     /readMark\.note\(rows as GenRow\[\], !since \|\| rows\.length < HYDRATE_LIMIT\);/.test(hookSrc),
     /readMark\.note\(a\.rows, true\);/.test(hookSrc),
     (hookSrc.match(/readMark\.note\(/g) ?? []).length],
    [true, true, true, 3]);
  check("(6) the focus read starts at the mark; a newer-only read never moves the older cursors",
    [/const since = newer \? readMark\.since\(\) : null;/.test(hookSrc), /if \(!since\) noteRows\(olderKey\(\), rows as GenRow\[\]\);/.test(hookSrc)], [true, true]);
}

// OP2 (2026-12-07): the Feed's newest-100 refresh ≤ once per FALLBACK_MS — inside the window a call is deferred, not dropped
{
  let t = 1_000; const timers: { at: number; fn: () => void; id: number }[] = []; let id = 0; let reads = 0;
  const clock = { now: () => t, set: (fn: () => void, ms: number) => { timers.push({ at: t + ms, fn, id: ++id }); return id; }, clear: (x: unknown) => { const i = timers.findIndex((y) => y.id === x); if (i >= 0) timers.splice(i, 1); } };
  const run = (to: number) => { t = to; for (const x of timers.filter((y) => y.at <= to)) { timers.splice(timers.indexOf(x), 1); x.fn(); } };
  const d = createDeferredRefresh(12_000, clock); const read = () => void reads++;
  d.mounted();
  let missing = true;
  d.soon(() => missing, read); d.soon(() => false, read);
  const inWindow = reads; run(13_000); const atEnd = reads;
  missing = false; run(14_000); d.soon(() => missing, read); run(26_000); const noNeed = reads;
  run(40_000); d.soon(() => true, read); const outside = reads;
  d.soon(() => true, read); d.stop(); run(60_000); const stopped = reads;
  check("(7) a missing row inside the first 12 s is read once the window ends (one read for two calls); a row that arrived meanwhile is not; outside the window at once; stop() cancels",
    [inWindow, atEnd, noNeed, outside, stopped], [0, 1, 1, 2, 2]);
  const feedJobsSrc = readFileSync("src/components/feed/useFeedJobs.ts", "utf8");
  check("(7) useFeedJobs: the mount starts the window; the missing-row effect and the ended run defer with their own checks",
    [/deferredRefresh\.mounted\(\);/.test(feedJobsSrc), /if \(missing\) refreshSoon\(\(\) => missingRef\.current\);/.test(feedJobsSrc), /refreshSoon\(\(\) => !hasRowOf\(jobsRef\.current, e\.run\.id\)\)/.test(feedJobsSrc)],
    [true, true, true]);
}

const total = pass + fail;
console.log(fail ? `${pass}/${total} OK — ${fail} failed` : `${pass}/${total} OK`);
process.exit(fail ? 1 : 0);
