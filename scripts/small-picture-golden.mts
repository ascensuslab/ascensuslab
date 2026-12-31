// CF1 golden (2026-12-30): our own small pictures — offline, free. The bucket is a fake (r2Client()'s send is replaced, as
// poster-golden does); sharp is real; the Worker runs here with a fake edge cache, bucket and app.
//   A  the URL: off = Cloudflare's, byte for byte; on = /small/<64|200|400>/…, 1200 stays Cloudflare's; the way back
//   B  makeSmallPicture: a WebP of the asked width, upright, never enlarged, alpha kept, stored immutable, the original
//      never written; the refusals; a store that fails still answers
//   C  the route file's shape: the bearer first, no secret = 401
//   D  the Worker: stored → served and kept; missing → made by the app once; the app down → the original for 5 minutes;
//      no such picture → 404; the query makes no second entry; other methods and paths refused
//   npx tsx scripts/small-picture-golden.mts
import { readFileSync } from "node:fs";
import sharp from "sharp";

process.env.R2_ENDPOINT = "https://r2.invalid";
process.env.R2_ACCESS_KEY_ID = "x";
process.env.R2_SECRET_ACCESS_KEY = "x";
process.env.R2_BUCKET = "test-bucket";
process.env.NEXT_PUBLIC_STORAGE_URL = "https://storage.example.com";
process.env.NEXT_PUBLIC_SMALL_PICTURES = "on";

const S = "https://storage.example.com";
let failed = 0;
let n = 0;
const ok = (name: string, pass: boolean, got?: unknown) => {
  n++;
  if (pass) return;
  failed++;
  console.error(`FAIL ${name}`, got ?? "");
};

const { thumbUrl, displayUrl } = await import("../src/lib/thumb");
const P = await import("../src/lib/smallPicture");
const { makeSmallPicture } = await import("../src/lib/smallPictureServer");
const { r2Client } = await import("../src/lib/r2");
const { fileKeyOf } = await import("../src/components/contentMenu/contentModel");

// ── A ──
const FILE = `${S}/trends/profiles/x/A.jpg`;
ok("A on: the three grid widths are ours", ([64, 200, 400] as const).every((w) => thumbUrl(FILE, w) === `${S}/small/${w}/trends/profiles/x/A.jpg`));
ok("A on: 1200 and the display variant stay Cloudflare's", thumbUrl(FILE, 1200).includes("/cdn-cgi/image/width=1200,") && displayUrl(FILE).includes("/cdn-cgi/image/width=1200,"));
ok("A a video, another host, a data: URI pass through", [`${S}/a.mp4`, "https://else.example/a.jpg", "data:image/png;base64,xx"].every((u) => thumbUrl(u, 400) === u));
ok("A the way back: ours, Cloudflare's, a path; anything else unchanged",
  P.originalOfResized(thumbUrl(FILE, 400)) === FILE && P.originalOfResized(displayUrl(FILE)) === FILE && P.originalOfResized("/small/64/a/b.png") === "/a/b.png" &&
  [FILE, `${S}/uploads/u/small/400/b.png`, `${S}/small/300/b.png`].every((u) => P.originalOfResized(u) === u && !P.isResizedUrl(u)));
ok("A the content menu's key is the original's", fileKeyOf(thumbUrl(FILE, 200)) === "trends/profiles/x/A.jpg" && fileKeyOf(FILE) === "trends/profiles/x/A.jpg" && fileKeyOf(`${S}/`) === null);
ok("A keys: a picture's yes; a video's, a small copy's, a dot segment's no",
  P.isPictureKey("uploads/u/a b.PNG") && ["a/b.mp4", "small/400/a.jpg.webp", "a/../b.jpg", "a//b.jpg", "", "a/b"].every((k) => !P.isPictureKey(k)));

// ── B ──
const bucket = new Map<string, { body: Uint8Array; type: string; cache?: string }>();
let refusePut = false;
const puts: string[] = [];
(r2Client() as unknown as { send: (c: { constructor: { name: string }; input: Record<string, unknown> }) => Promise<unknown> }).send = async (c) => {
  const key = String(c.input.Key);
  if (c.constructor.name === "GetObjectCommand") {
    const o = bucket.get(key);
    if (!o) throw Object.assign(new Error("NoSuchKey"), { name: "NoSuchKey" });
    return { ContentLength: o.body.length, Body: { transformToByteArray: async () => o.body } };
  }
  if (c.constructor.name === "PutObjectCommand") {
    if (refusePut) throw new Error("refused");
    puts.push(key);
    bucket.set(key, { body: c.input.Body as Uint8Array, type: String(c.input.ContentType), cache: String(c.input.CacheControl) });
    return {};
  }
  throw new Error(`unexpected ${c.constructor.name}`);
};
const jpg = await sharp({ create: { width: 1000, height: 1500, channels: 3, background: "#a33" } }).jpeg().toBuffer();
const turned = await sharp({ create: { width: 1000, height: 500, channels: 3, background: "#3a3" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
const clear = await sharp({ create: { width: 90, height: 90, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
bucket.set("t/a.jpg", { body: jpg, type: "image/jpeg" });
bucket.set("t/turned.jpg", { body: turned, type: "image/jpeg" });
bucket.set("t/clear.png", { body: clear, type: "image/png" });
bucket.set("t/broken.jpg", { body: new Uint8Array([1, 2, 3]), type: "image/jpeg" });

const quiet = console.error;
const made = await makeSmallPicture("t/a.jpg", 400);
const m = made.ok ? await sharp(made.bytes).metadata() : null;
ok("B 1000×1500 → a 400×600 WebP", m?.format === "webp" && m.width === 400 && m.height === 600, m);
const put = bucket.get("small/400/t/a.jpg.webp");
ok("B stored under small/400/, image/webp, immutable", put?.type === "image/webp" && put.cache === "public, max-age=31536000, immutable", put?.cache);
const t = await makeSmallPicture("t/turned.jpg", 200);
const tm = t.ok ? await sharp(t.bytes).metadata() : null;
ok("B a turned phone picture stands upright", tm?.width === 200 && tm.height === 400, tm);
const c = await makeSmallPicture("t/clear.png", 400);
const cm = c.ok ? await sharp(c.bytes).metadata() : null;
ok("B never enlarged, alpha kept", cm?.width === 90 && cm.hasAlpha === true, cm);
console.error = () => {};
const status = async (k: string) => {
  const r = await makeSmallPicture(k, 64);
  return r.ok ? 200 : r.status;
};
ok("B the refusals: none 404, a video 400, a small copy 400, a broken file 502", (await status("t/none.jpg")) === 404 && (await status("t/a.mp4")) === 400 && (await status("small/400/t/a.jpg.webp")) === 400 && (await status("t/broken.jpg")) === 502);
refusePut = true;
ok("B a store that fails still answers the picture", (await makeSmallPicture("t/a.jpg", 200)).ok && !bucket.has("small/200/t/a.jpg.webp"));
refusePut = false;
console.error = quiet;
ok("B only small/ keys were ever written", puts.length === 3 && puts.every((k) => k.startsWith("small/")), puts);

// ── C ──
const route = readFileSync(new URL("../src/app/api/media/small/route.ts", import.meta.url), "utf8");
ok("C the bearer is checked before anything else; no secret → 401", /if \(!secret\) return false/.test(route) && route.indexOf("if (!authorized(req))") < route.indexOf("makeSmallPicture(req") && /timingSafeEqual\(a, b\)/.test(route));

// ── D ──
type Env = { BUCKET: { get: (k: string) => Promise<unknown> }; APP_URL: string; SMALL_PICTURES_SECRET: string };
type Ctx = { waitUntil: (p: Promise<unknown>) => void };
const workerUrl = new URL("../workers/small-pictures/worker.js", import.meta.url).href;
const { default: worker } = (await import(workerUrl)) as { default: { fetch: (r: Request, env: Env, ctx: Ctx) => Promise<Response> } };
const edge = new Map<string, Response>();
(globalThis as Record<string, unknown>).caches = {
  default: { match: async (r: Request) => edge.get(r.url)?.clone(), put: async (r: Request, res: Response) => void edge.set(r.url, res) },
};
const objects = new Map<string, { body: string; type: string }>([
  ["small/400/t/stored.jpg.webp", { body: "stored", type: "image/webp" }],
  ["t/new one.jpg", { body: "original", type: "image/jpeg" }],
  ["t/page.html", { body: "<p>", type: "text/html" }],
]);
const reads: string[] = [];
const env: Env = {
  BUCKET: {
    get: async (k) => {
      reads.push(k);
      const o = objects.get(k);
      return o ? { body: o.body, httpMetadata: { contentType: o.type } } : null;
    },
  },
  APP_URL: "https://app.example.com",
  SMALL_PICTURES_SECRET: "s3cret",
};
const asked: { url: string; auth: string | null }[] = [];
let app: () => Promise<Response> = async () => new Response("made");
globalThis.fetch = (async (u: string, init?: RequestInit) => {
  asked.push({ url: String(u), auth: new Headers(init?.headers).get("authorization") });
  return app();
}) as typeof fetch;
const waits: Promise<unknown>[] = [];
const get = async (path: string, method = "GET") => {
  const r = await worker.fetch(new Request(`${S}${path}`, { method }), env, { waitUntil: (p) => void waits.push(p) });
  await Promise.all(waits.splice(0));
  return { status: r.status, text: await r.text(), cache: r.headers.get("cache-control"), type: r.headers.get("content-type") };
};
const stored = await get("/small/400/t/stored.jpg");
ok("D a stored copy is served, a year, no ask", stored.status === 200 && stored.text === "stored" && stored.type === "image/webp" && /immutable/.test(stored.cache ?? "") && !asked.length, stored);
const before = reads.length;
ok("D …then from the edge, whatever the query", (await get("/small/400/t/stored.jpg?v=9")).text === "stored" && reads.length === before);
const fresh = await get("/small/200/t/new%20one.jpg");
ok("D a missing one is made by the app: the decoded key, the width, the bearer", fresh.text === "made" && asked.length === 1 && asked[0].url === "https://app.example.com/api/media/small?w=200&key=t%2Fnew%20one.jpg" && asked[0].auth === "Bearer s3cret", asked);
ok("D …and asked once", (await get("/small/200/t/new%20one.jpg")).text === "made" && asked.length === 1);
app = async () => new Response("no", { status: 502 });
const down = await get("/small/64/t/new%20one.jpg");
ok("D the app cannot → the original, for five minutes", down.text === "original" && down.type === "image/jpeg" && down.cache === "public, max-age=300", down);
app = async () => {
  throw new Error("down");
};
ok("D the app is down → the original too", (await get("/small/400/t/new%20one.jpg")).text === "original");
ok("D the original's fallback never serves a page", (await get("/small/400/t/page.html")).status === 404);
app = async () => new Response("no", { status: 404 });
const gone = await get("/small/400/t/none.jpg");
ok("D no such picture → 404, not kept", gone.status === 404 && gone.cache === "no-store");
ok("D another width, another path, a POST → refused", (await get("/small/300/t/stored.jpg")).status === 404 && (await get("/other")).status === 404 && (await get("/small/400/t/stored.jpg", "POST")).status === 405);

console.log(failed ? `${failed} of ${n} FAILED` : `small-picture golden: ${n} passed`);
process.exit(failed ? 1 : 0);
