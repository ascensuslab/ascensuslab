// CL1 golden (2026-12-31): old trend files get small — offline, free. The bucket and the database are fakes; sharp is real.
//   A  the date in a post's id · the posts a text names
//   B  the plan: old / young / kept / undated / no small version; ids that end in "_p"; covers, highlights, trends/media,
//      a carousel's videos never planned; a small picture is done
//   C  the run: a dry run changes nothing; the reel answers its small version, then the _p goes; the _p stays when the
//      address reads back wrong; pictures land under the limit; the second run has nothing left; the cap
//   D  the keep list: saves, uses, picks, the tutorial; an unreadable or empty list stops everything
//   npx tsx scripts/trending-shrink-golden.mts
import sharp from "sharp";

process.env.R2_ENDPOINT = "https://r2.invalid";
process.env.R2_BUCKET = "test-bucket";
process.env.NEXT_PUBLIC_STORAGE_URL = "https://storage.example.com";

let failed = 0;
let n = 0;
const ok = (name: string, pass: boolean, got?: unknown) => {
  n++;
  if (pass) return;
  failed++;
  console.error(`FAIL ${name}`, got ?? "");
};
const same = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), got);

const S = await import("../src/lib/trending/shrink");
const R = await import("../src/lib/trending/shrinkRun");
const { r2Client } = await import("../src/lib/r2");

const NOW = Date.UTC(2026, 11, 31);
const day = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString().slice(0, 10));
const OLD = "DUthprsDMne"; // 2026-02-13
const YOUNG = "DhkBxPgCME8"; // 2026-12-30
const P = "trends/profiles/instagram_a.b_c/";

// ── A ──
same("A dates: Instagram, TikTok, not a date", [day(S.postedAt("instagram", OLD)), day(S.postedAt("instagram", YOUNG)), day(S.postedAt("tiktok", "7400000000000000000")), S.postedAt("instagram", "abc"), S.postedAt("tiktok", OLD), S.postedAt("youtube", OLD)],
  ["2026-02-13", "2026-12-30", "2024-08-06", null, null, null]);
ok("A the posts a text names", ["post:instagram:DgVo0cCiHSY", "post:tiktok:7400000000000000000"].every((k) =>
  S.postsNamedIn(`{"url":"https://storage.example.com/trends/profiles/instagram_x/posts/DgVo0cCiHSY_1.jpg"} trends/profiles/tiktok_y/7400000000000000000_p.mp4`).includes(k)));

// ── B ──
const obj = (key: string, size: number) => ({ key, size, etag: `e${size}` });
const files = [
  obj(`${P}${OLD}.mp4`, 5_000_000), obj(`${P}${OLD}_p.mp4`, 400_000), obj(`${P}${OLD}.jpg`, 90_000),
  obj(`${P}${YOUNG}.mp4`, 5_000_000), obj(`${P}${YOUNG}_p.mp4`, 400_000),
  obj(`${P}DUthprsDM_p.mp4`, 3_000_000), obj(`${P}DUthprsDM_p_p.mp4`, 300_000), // a real id ending in _p, with its small version
  obj(`${P}DUthprsDMnf.mp4`, 2_000_000), // no small version
  obj(`${P}DUthprsDMng.mp4`, 200_000), obj(`${P}DUthprsDMng_p.mp4`, 300_000), // the small one is bigger
  obj(`${P}holiday.mp4`, 2_000_000), obj(`${P}holiday_p.mp4`, 200_000), // no date
  obj(`${P}posts/${OLD}_1.jpg`, 400_000), obj(`${P}posts/${OLD}_2.jpg`, 60_000), obj(`${P}posts/${OLD}_3.mp4`, 4_000_000), obj(`${P}posts/${OLD}_cover.jpg`, 300_000),
  obj(`${P}posts/${YOUNG}_1.jpg`, 400_000),
  obj(`${P}highlights/18000000000000000/1.mp4`, 9_000_000), obj(`trends/media/-100_5.mp4`, 9_000_000), obj(`uploads/u/${OLD}.mp4`, 9_000_000),
];
const plan = S.planShrink(files, { now: NOW, keep: new Set() });
same("B the reels", plan.reels.map((r) => [r.key, r.from, r.smallBytes]), [[`${P}${OLD}.mp4`, `${P}${OLD}_p.mp4`, 400_000], [`${P}DUthprsDM_p.mp4`, `${P}DUthprsDM_p_p.mp4`, 300_000]]);
same("B the pictures: over the limit only, never the cover", plan.slides.map((s) => s.key), [`${P}posts/${OLD}_1.jpg`]);
same("B why the others stay", [plan.young, plan.kept, plan.undated, plan.noSmall], [2, 0, 1, 2]);
const kept = S.planShrink(files, { now: NOW, keep: new Set([`post:instagram:${OLD}`]) });
same("B a kept post: its reel and its pictures stay", [kept.reels.map((r) => r.key), kept.slides.length, kept.kept], [[`${P}DUthprsDM_p.mp4`], 0, 2]);
same("B exactly 30 days is not older than 30 days", [0, 1].map((ms) => S.planShrink(files.slice(0, 2), { now: S.postedAt("instagram", OLD)! + 30 * 86_400_000 + ms, keep: new Set() }).reels.length), [0, 1]);
ok("B what may be deleted", S.isSmallVersionKey(`${P}${OLD}_p.mp4`) && [`${P}${OLD}.mp4`, `${P}posts/${OLD}_p.mp4`, `uploads/u/x_p.mp4`, `trends/media/x_p.mp4`, `${P}${OLD}_p.jpg`].every((k) => !S.isSmallVersionKey(k)));

// ── C ──
const big = await sharp({ create: { width: 1440, height: 1800, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 40 } } }).jpeg({ quality: 90 }).toBuffer();
const store = new Map<string, Buffer>();
const seed = () => {
  store.clear();
  store.set(`${P}${OLD}.mp4`, Buffer.alloc(5000, 1));
  store.set(`${P}${OLD}_p.mp4`, Buffer.alloc(400, 2));
  store.set(`${P}${YOUNG}.mp4`, Buffer.alloc(5000, 1));
  store.set(`${P}${YOUNG}_p.mp4`, Buffer.alloc(400, 2));
  store.set(`${P}posts/${OLD}_1.jpg`, big);
  store.set(`trends/profiles/tiktok_z/7400000000000000000.mp4`, Buffer.alloc(3000, 3));
  store.set(`trends/profiles/tiktok_z/7400000000000000000_p.mp4`, Buffer.alloc(300, 4));
};
let copyWrong = false;
let writes: string[] = [];
type Cmd = { constructor: { name: string }; input: Record<string, string> & { Body?: Buffer } };
(r2Client() as unknown as { send: unknown }).send = async (cmd: Cmd) => {
  const { Key, Prefix, Delimiter } = cmd.input;
  switch (cmd.constructor.name) {
    case "ListObjectsV2Command": {
      const keys = [...store.keys()].filter((k) => k.startsWith(Prefix));
      if (Delimiter) return { CommonPrefixes: [...new Set(keys.map((k) => Prefix + k.slice(Prefix.length).split("/")[0] + "/"))].map((p) => ({ Prefix: p })) };
      return { Contents: keys.map((k) => ({ Key: k, Size: store.get(k)!.length, ETag: '"e"' })) };
    }
    case "CopyObjectCommand": {
      writes.push(`copy ${Key}`);
      const from = decodeURIComponent(cmd.input.CopySource).slice("test-bucket/".length);
      if (!copyWrong) store.set(Key, store.get(from)!);
      return {};
    }
    case "HeadObjectCommand":
      return { ContentLength: store.get(Key)?.length };
    case "DeleteObjectCommand":
      writes.push(`delete ${Key}`);
      store.delete(Key);
      return {};
    case "GetObjectCommand":
      return { Body: { transformToByteArray: async () => store.get(Key)! } };
    case "PutObjectCommand":
      writes.push(`put ${Key}`);
      store.set(Key, cmd.input.Body!);
      return {};
  }
  throw new Error(cmd.constructor.name);
};
type Tables = { saved_items: unknown[]; workflow_runs: unknown[]; trending_items: unknown[] };
const db = (t: Tables, broken?: keyof Tables) => ({
  from: (table: keyof Tables) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "not", "neq", "order"]) q[m] = () => q;
    q.range = async (a: number, b: number) => (broken === table ? { data: null, error: { message: "timeout" } } : { data: t[table].slice(a, b + 1), error: null });
    return q;
  },
}) as never;
const T: Tables = {
  saved_items: [{ item_id: "profile:instagram:Csaved12345" }, { item_id: "-100:7" }],
  workflow_runs: [{ originals: ["profile_instagram_Cused_12345#0", "nonsense"] }],
  trending_items: [{ id: "-100:7", original_url: "https://www.instagram.com/reel/Cpick123456/" }],
};
seed();
const dry = await R.shrinkOldTrends(db(T), { now: NOW });
same("C a dry run by default: counted, nothing written", [dry.dryRun, dry.planned.reels, dry.planned.slides, dry.done.reels, writes.length], [true, 2, 1, 0, 0]);
copyWrong = true;
const bad = await R.shrinkOldTrends(db(T), { now: NOW, dryRun: false, profiles: ["instagram_a.b_c"] });
ok("C an address that reads back wrong: said, its small version kept", bad.errors.length === 1 && store.has(`${P}${OLD}_p.mp4`) && !writes.some((w) => w.startsWith("delete")), bad.errors);
copyWrong = false;
seed();
writes = [];
const real = await R.shrinkOldTrends(db(T), { now: NOW, dryRun: false });
same("C done", [real.done.reels, real.done.slides, real.left, real.errors], [2, 1, 0, []]);
ok("C the reel's own address answers its small version, the _p is gone", store.get(`${P}${OLD}.mp4`)!.length === 400 && !store.has(`${P}${OLD}_p.mp4`));
ok("C the young reel is untouched", store.get(`${P}${YOUNG}.mp4`)!.length === 5000 && store.has(`${P}${YOUNG}_p.mp4`));
const slide = store.get(`${P}posts/${OLD}_1.jpg`)!;
ok("C the picture is a JPEG under the limit, the same shape", slide.length < S.SLIDE_MAX_BYTES && Math.abs((await sharp(slide).metadata()).width! / (await sharp(slide).metadata()).height! - 0.8) < 0.01, slide.length);
same("C only _p files are deleted", writes.filter((w) => w.startsWith("delete")).every((w) => w.endsWith("_p.mp4")), true);
writes = [];
const again = await R.shrinkOldTrends(db(T), { now: NOW, dryRun: false });
same("C the second run finds nothing", [again.planned.reels, again.planned.slides, writes.length], [0, 0, 0]);
seed();
const capped = await R.shrinkOldTrends(db(T), { now: NOW, dryRun: false, maxFiles: 1 });
same("C the cap", [capped.done.reels + capped.done.slides, capped.left], [1, 2]);
seed();
const extra = await R.shrinkOldTrends(db(T), { now: NOW, keep: [`post:instagram:${OLD}`, "x trends/profiles/tiktok_z/7400000000000000000.mp4"] });
same("C more posts to keep", [extra.planned.reels, extra.planned.slides], [0, 0]);

// ── D ──
const keep = await R.keepPosts(db(T));
ok("D saves, uses, picks, the tutorial", ["Csaved12345", "Cused_12345", "Cpick123456", "DgVo0cCiHSY"].every((c) => keep.has(`post:instagram:${c}`)), [...keep]);
const stops = async (d: never) => R.shrinkOldTrends(d, { now: NOW, dryRun: false }).then(() => false, () => true);
seed();
writes = [];
ok("D an unreadable or empty list stops everything", (await stops(db(T, "saved_items"))) && (await stops(db(T, "workflow_runs"))) && (await stops(db({ ...T, saved_items: [] }))) && (await stops(db({ ...T, trending_items: [] }))) && writes.length === 0);
const many = { ...T, saved_items: Array.from({ length: 2300 }, (_, i) => ({ item_id: `profile:instagram:S${i}` })) };
ok("D past the first page", (await R.keepPosts(db(many))).has("post:instagram:S2299"));

console.log(failed ? `${failed} of ${n} FAILED` : `trending-shrink golden: ${n} passed`);
process.exit(failed ? 1 : 0);
