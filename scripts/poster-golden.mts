// Poster golden (docs/INSTANT.md §4, 2026-10-06 — Daniel: "everything needs to be instant") — offline, free: no
// Cloudflare, no R2, no Atlas; only the real local ffmpeg (ffmpeg-static) runs. The bucket is a FAKE: the send of
// r2Client()'s lazy singleton (the one client every server writer shares) is replaced, before anything uses it, by
// an in-memory map that answers HeadObject / PutObject / ListObjectsV2 and records every command — no production
// hook needed. A local http server plays the public storage URL (CLOUDFLARE_R2_PUBLIC_URL → http://127.0.0.1:<port>)
// and serves that map with range requests, so ffmpeg reads "our storage" by URL exactly as it does in prod
// ("Atlas's" and the feed's files are served there under /__src/). Clips are generated with ffmpeg (as
// upscale-golden does).
//   A  the key rules: posterKeyOf / posterUrlOf / videoOfPoster / isPosterUrl (src/lib/poster.ts) on ours / theirs /
//      blob: / data: / a picture / a fragment / a query / dot-dot; posterServer's ownVideoKey / keyOwner
//   B  ensurePoster on generated clips: a JPEG (FFD8) ≤ 720 px wide under the sibling key, image/jpeg, immutable; a
//      second call makes nothing; portrait; webm; a clip shorter than 0.5 s; a local file; the refusals; a broken
//      video; a missing one; a HEAD that fails; no R2_ENDPOINT (null, fast, no request)
//   C  GET /api/media/poster's core (posterRouteAnswer: 401 / 400 / 403 / 502 / 302 …poster.jpg?v=<digits>) + the
//      route file's shape (requireUser → unauthorized, the redirect, maxDuration)
//   D  POST /api/upload/presign { posterFor, size } (readPosterFor's refusals and key) + the route file's shape
//   E  the immutable Cache-Control on every server writer — streamUrlToR2, trimClip (+ its still from the temp
//      file), the trending copy (+ its still; a picture gets none) — and the settle: a Wan row's mirror and still
//      land BEFORE the flip; a carousel slide's mirror gets no still; a still that cannot be made never holds it
//   F  the backfill (scripts/backfill-posters.mts): the paginated listing, the skip rule (from the listing), the
//      make step (made / failed), no video ever written; .env.local → the R2 names only
//   npx tsx scripts/poster-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import * as dns from "node:dns";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

// throwaway settings, set before the lazy client is first made (it is never used for a request: send is replaced)
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
process.env.R2_BUCKET = "golden-bucket";
process.env.ATLAS_KEY_SECRET = "poster-golden-throwaway-secret";
delete process.env.CLOUDFLARE_R2_PUBLIC_URL; // A runs on the default, https://storage.realstagram.ai

const poster = await import("@/lib/poster");
const ps = await import("@/lib/posterServer");
const { IMMUTABLE_CACHE, r2Client, streamUrlToR2 } = await import("@/lib/r2");
const { trimClip } = await import("@/lib/trimServer");
const { copyItemMedia } = await import("@/lib/trending/copy");
const { settleWanGeneration } = await import("@/lib/wanSettle");
const bf = await import(new URL("./backfill-posters.mts", import.meta.url).href);

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const IMMUTABLE = "public, max-age=31536000, immutable";

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const G = "22222222-2222-4222-8222-222222222222";

// ── A. the key rules (the default public URL) ─────────────────────────────────
{
  const S = "https://storage.realstagram.ai";
  const v = `${S}/generations/${U}/${G}/output_0.mp4`;
  const p = `${v}.poster.jpg`;
  check("A posterKeyOf: the key + .poster.jpg", poster.posterKeyOf(`generations/${U}/${G}/output_0.mp4`) === `generations/${U}/${G}/output_0.mp4.poster.jpg`);
  check("A posterUrlOf: an own mp4", poster.posterUrlOf(v) === p, poster.posterUrlOf(v));
  check("A posterUrlOf: an own webm", poster.posterUrlOf(`${S}/uploads/${U}/1-ab.webm`) === `${S}/uploads/${U}/1-ab.webm.poster.jpg`);
  check("A posterUrlOf: an own mov", poster.posterUrlOf(`${S}/uploads/${U}/1-ab.mov`) === `${S}/uploads/${U}/1-ab.mov.poster.jpg`);
  check("A posterUrlOf: #t=0.5 dropped", poster.posterUrlOf(`${v}#t=0.5`) === p);
  check("A posterUrlOf: ?x=1 dropped", poster.posterUrlOf(`${v}?x=1`) === p);
  const nulls: [string, string | null | undefined][] = [
    ["a picture", `${S}/uploads/${U}/a.png`],
    ["a blob: preview", "blob:https://www.realstagram.ai/0b8e2f4c-1111-4111-8111-111111111111"],
    ["a data: URL", "data:video/mp4;base64,AAAAIGZ0eXBpc29t"],
    ["another host's mp4", "https://cdn.example.com/reels/a.mp4"],
    ["a lookalike host", `https://storage.realstagram.ai.evil.example/uploads/${U}/a.mp4`],
    ["a path with ..", `${S}/uploads/${U}/../${OTHER}/a.mp4`],
    ["a backslash", `${S}/uploads/${U}\\a.mp4`],
    ["null", null],
    ["empty", ""],
  ];
  for (const [name, u] of nulls) check(`A posterUrlOf: ${name} → null`, poster.posterUrlOf(u) === null, poster.posterUrlOf(u));
  check("A isPosterUrl: the poster yes, the video no", poster.isPosterUrl(p) && !poster.isPosterUrl(v));
  check("A videoOfPoster: the inverse (URL and key); a non-poster unchanged",
    poster.videoOfPoster(p) === v && poster.videoOfPoster(`generations/${U}/${G}/output_0.mp4.poster.jpg`) === `generations/${U}/${G}/output_0.mp4` && poster.videoOfPoster(v) === v);
  check("A posterEnsureUrl: the route, src encoded", poster.posterEnsureUrl(v) === `/api/media/poster?src=${encodeURIComponent(v)}`);

  // posterServer's key rules
  check("A ownVideoKey: own mp4 → its key", ps.ownVideoKey(v) === `generations/${U}/${G}/output_0.mp4`);
  check("A ownVideoKey: fragment / query dropped", ps.ownVideoKey(`${v}#t=0.5`) === `generations/${U}/${G}/output_0.mp4` && ps.ownVideoKey(`${v}?x=1`) === `generations/${U}/${G}/output_0.mp4`);
  const keyNulls: [string, string][] = [
    ["foreign", "https://cdn.example.com/a.mp4"],
    ["a picture", `${S}/uploads/${U}/a.jpg`],
    ["percent-encoded dots", `${S}/uploads/${U}/%2e%2e/${OTHER}/a.mp4`],
    ["an encoded slash", `${S}/uploads/${U}%2F${OTHER}/a.mp4`],
    ["an empty segment", `${S}/uploads/${U}//a.mp4`],
    ["a dot segment", `${S}/uploads/${U}/./a.mp4`],
    ["a space", `${S}/uploads/${U}/a b.mp4`],
    ["a quote", `${S}/uploads/${U}/a'b.mp4`],
  ];
  for (const [name, u] of keyNulls) check(`A ownVideoKey: ${name} → null`, ps.ownVideoKey(u) === null, ps.ownVideoKey(u));
  const owners: [string, string | null][] = [
    [`uploads/${U}/1-ab.mp4`, U],
    [`characters/${U}/${G}/videos/${OTHER}/output_0.mp4`, U],
    [`generations/${U}/${G}/output_0.mp4`, U],
    [`wardrobe/${U}/misc/a.mp4`, U],
    [`uploads/${U}/trending/C1/0.mp4`, U],
    [`test-bench/${U}/a.mp4`, null],
    [`uploads/a.mp4`, null],
  ];
  for (const [k, want] of owners) check(`A keyOwner: ${k.split("/").slice(0, 2).join("/")}… → ${want ? "the user" : "null"}`, ps.keyOwner(k) === want, ps.keyOwner(k));
  // SB2b: the still asks the route only where the route can answer — the client's inUserFolder is keyOwner's rule
  check("A USER_ROOTS: one list (poster.ts; posterServer re-exports it)", poster.USER_ROOTS === ps.USER_ROOTS);
  const trending: [string, string | null][] = [[`trends/media/-1004285810078_7760.mp4`, null], [`trending/instagram/profile_instagram_C1/0.mp4`, null]];
  for (const [k, want] of [...owners, ...trending]) {
    const got = poster.inUserFolder(`${S}/${k}`);
    check(`A inUserFolder agrees with keyOwner: ${k.split("/").slice(0, 2).join("/")}… → ${want !== null}`, got === (want !== null), got);
  }
  const outside = [poster.inUserFolder(`https://cdn.example.com/uploads/${U}/a.mp4`), poster.inUserFolder(`${S}/uploads/${U}/a.jpg`), poster.inUserFolder(null), poster.inUserFolder(`${S}/uploads/${U}/a.mp4?x=1#t=0.5`)];
  check("A inUserFolder: foreign / a picture / none → false; a query / fragment on hers → true", JSON.stringify(outside) === "[false,false,false,true]", outside);
}

// ── the fake bucket + the local storage server ───────────────────────────────
type Stored = { body: Buffer; type?: string; cache?: string; meta?: Record<string, string> };
const bucket = new Map<string, Stored>();
const sources = new Map<string, { body: Buffer; type: string }>(); // /__src/<name>: Atlas's outputs, the feed's files
const s3log: { cmd: string; key?: string; input: Obj }[] = [];
const events: string[] = []; // puts and database writes, in order
const gets = new Map<string, number>(); // GETs the storage server answered, by path
let headFails: ((key: string) => unknown) | null = null;

async function toBuffer(body: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body === "string") return Buffer.from(body);
  if (body && typeof (body as ReadableStream).getReader === "function") return Buffer.from(await new Response(body as ReadableStream).arrayBuffer());
  if (body && typeof (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === "function") {
    const parts: Buffer[] = [];
    for await (const c of body as AsyncIterable<Uint8Array>) parts.push(Buffer.from(c));
    return Buffer.concat(parts);
  }
  throw new Error(`fake bucket: a body it cannot read (${typeof body})`);
}
const notFoundErr = () => Object.assign(new Error("NotFound"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });
(r2Client() as Any).send = async (command: Any) => {
  const cmd: string = command.constructor.name;
  const input = command.input as Obj;
  const key = typeof input.Key === "string" ? input.Key : undefined;
  const { Body: _body, ...rest } = input;
  void _body;
  s3log.push({ cmd, key, input: rest });
  if (cmd === "HeadObjectCommand") {
    const fail = headFails?.(key!);
    if (fail) throw fail;
    const o = bucket.get(key!);
    if (!o) throw notFoundErr();
    return { ContentLength: o.body.length, ContentType: o.type, CacheControl: o.cache, Metadata: o.meta, $metadata: { httpStatusCode: 200 } };
  }
  if (cmd === "PutObjectCommand") {
    bucket.set(key!, { body: await toBuffer(input.Body), type: input.ContentType as string, cache: input.CacheControl as string | undefined, meta: input.Metadata as Record<string, string> | undefined });
    events.push(`put ${key}`);
    return { ETag: '"golden"', $metadata: { httpStatusCode: 200 } };
  }
  if (cmd === "ListObjectsV2Command") {
    const all = [...bucket.keys()].filter((k) => k.startsWith((input.Prefix as string) ?? "")).sort();
    const from = typeof input.ContinuationToken === "string" ? all.findIndex((k) => k > (input.ContinuationToken as string)) : 0;
    const max = (input.MaxKeys as number) ?? 1000;
    const page = from < 0 ? [] : all.slice(from, from + max);
    const more = from >= 0 && from + max < all.length;
    return { Contents: page.map((k) => ({ Key: k, Size: bucket.get(k)!.body.length })), IsTruncated: more, NextContinuationToken: more ? page[page.length - 1] : undefined };
  }
  throw new Error(`fake bucket: unexpected ${cmd}`);
};

const server = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0].slice(1);
  if (req.method === "GET") gets.set(path, (gets.get(path) ?? 0) + 1);
  const src = path.startsWith("__src/") ? sources.get(path.slice("__src/".length)) : undefined;
  const obj = src ?? bucket.get(path);
  if (!obj) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  const type = ("type" in obj && obj.type) || "application/octet-stream";
  const body = obj.body;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    if (start >= body.length) {
      res.writeHead(416, { "content-range": `bytes */${body.length}` });
      res.end();
      return;
    }
    res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${body.length}` });
    res.end(req.method === "HEAD" ? undefined : body.subarray(start, end + 1));
    return;
  }
  res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const LOCAL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.CLOUDFLARE_R2_PUBLIC_URL = LOCAL; // B–F: "our storage" is the local server

// the clips (ffmpeg, as upscale-golden makes them)
const tmp = mkdtempSync(join(tmpdir(), "poster-golden-"));
const ff = (args: string[]) => execFileSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
ff(["-f", "lavfi", "-i", "testsrc=size=1280x720:rate=10", "-t", "2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(tmp, "land.mp4")]); // moov at the end
ff(["-f", "lavfi", "-i", "testsrc=size=540x960:rate=10", "-t", "2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(tmp, "port.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc=size=320x240:rate=10", "-t", "1", "-c:v", "libvpx", "-b:v", "200k", join(tmp, "clip.webm")]);
ff(["-f", "lavfi", "-i", "testsrc=size=320x240:rate=10", "-t", "0.3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(tmp, "short.mp4")]);
ff(["-f", "lavfi", "-i", "testsrc=size=64x64:rate=1", "-frames:v", "1", join(tmp, "pic.jpg")]);
const LAND = readFileSync(join(tmp, "land.mp4"));
const PORT = readFileSync(join(tmp, "port.mp4"));
const WEBM = readFileSync(join(tmp, "clip.webm"));
const SHORT = readFileSync(join(tmp, "short.mp4"));
const PIC = readFileSync(join(tmp, "pic.jpg"));
const GARBAGE = Buffer.from("this is not a video, only some bytes dressed up as one ".repeat(40));

/** a JPEG's size from its SOF marker */
function jpegSize(b: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
const isJpeg = (b: Buffer | undefined) => !!b && b[0] === 0xff && b[1] === 0xd8;
const puts = (key: string) => s3log.filter((c) => c.cmd === "PutObjectCommand" && c.key === key);
const putVideo = (key: string, body: Buffer, type = "video/mp4") => bucket.set(key, { body, type });

// ── B. ensurePoster ───────────────────────────────────────────────────────────
{
  const k = `uploads/${U}/100-aaaaaaaa.mp4`;
  putVideo(k, LAND);
  const t0 = Date.now();
  const r = await ps.ensurePoster(`${LOCAL}/${k}`);
  const ms = Date.now() - t0;
  const pk = `${k}.poster.jpg`;
  const o = bucket.get(pk);
  const size = o ? jpegSize(o.body) : null;
  check(`B landscape 1280×720 (moov at the end, read by URL with ranges): made in ${ms} ms`, eq(r, { url: `${LOCAL}/${pk}`, made: true }), r);
  check("B the still: a JPEG (FFD8), 720 px wide, an even height", isJpeg(o?.body) && size?.width === 720 && !!size && size.height % 2 === 0 && size.height >= 400 && size.height <= 410, size);
  check("B its put: the sibling key, image/jpeg, the immutable Cache-Control (= posterCacheControl = IMMUTABLE_CACHE)",
    puts(pk).length === 1 && puts(pk)[0].input.ContentType === "image/jpeg" && puts(pk)[0].input.CacheControl === IMMUTABLE &&
    ps.posterCacheControl === IMMUTABLE && IMMUTABLE_CACHE === IMMUTABLE, puts(pk));
  check("B the video itself was never written", puts(k).length === 0 && bucket.get(k)!.body.equals(LAND));
  const before = s3log.length;
  const videoGets = gets.get(k) ?? 0;
  const again = await ps.ensurePoster(`${LOCAL}/${k}`);
  check("B a second call: made false, ONE HEAD, no put, the video not read", eq(again, { url: `${LOCAL}/${pk}`, made: false }) &&
    s3log.length === before + 1 && s3log[before].cmd === "HeadObjectCommand" && (gets.get(k) ?? 0) === videoGets, { again, cmds: s3log.slice(before) });
  const frag = await ps.ensurePoster(`${LOCAL}/${k}#t=0.5`);
  check("B a fragment URL: the same still (made false)", eq(frag, { url: `${LOCAL}/${pk}`, made: false }), frag);

  const kp = `characters/${U}/${G}/videos/${OTHER}/output_0.mp4`;
  putVideo(kp, PORT);
  const rp = await ps.ensurePoster(`${LOCAL}/${kp}`);
  const sp = jpegSize(bucket.get(`${kp}.poster.jpg`)?.body ?? Buffer.alloc(0));
  check("B portrait 540×960: longest edge 720 → 406×720 (never wider than the source)", rp?.made === true && sp?.width === 406 && sp?.height === 720, { rp, sp });

  const kw = `uploads/${U}/101-bbbbbbbb.webm`;
  putVideo(kw, WEBM, "video/webm");
  const rw = await ps.ensurePoster(`${LOCAL}/${kw}`);
  check("B webm (the matroska demuxer forced): a JPEG", rw?.made === true && isJpeg(bucket.get(`${kw}.poster.jpg`)?.body), rw);

  const ks = `uploads/${U}/102-cccccccc.mp4`;
  putVideo(ks, SHORT);
  const rs = await ps.ensurePoster(`${LOCAL}/${ks}`);
  check("B a 0.3 s clip (no frame at 0.5 s): its first frame instead", rs?.made === true && isJpeg(bucket.get(`${ks}.poster.jpg`)?.body), rs);

  const kl = `uploads/${U}/trim-103-dddddddd.mp4`;
  const rl = await ps.ensurePoster(`${LOCAL}/${kl}`, { localFile: join(tmp, "land.mp4") });
  check("B localFile: the still from the file, the storage never read (the video is not even there)", rl?.made === true &&
    isJpeg(bucket.get(`${kl}.poster.jpg`)?.body) && !gets.has(kl), { rl, gets: gets.get(kl) });

  const kg = `uploads/${U}/104-eeeeeeee.mp4`;
  putVideo(kg, GARBAGE);
  const rg = await ps.ensurePoster(`${LOCAL}/${kg}`);
  check("B not a video under an .mp4 key: null, nothing put", rg === null && puts(`${kg}.poster.jpg`).length === 0, rg);
  const rm = await ps.ensurePoster(`${LOCAL}/uploads/${U}/105-missing.mp4`);
  check("B a video that is not there (404): null, nothing put", rm === null && puts(`uploads/${U}/105-missing.mp4.poster.jpg`).length === 0, rm);

  const n0 = s3log.length;
  const refused = await Promise.all([
    ps.ensurePoster(`${LOCAL}/uploads/${U}/a.png`),
    ps.ensurePoster("https://cdn.example.com/a.mp4"),
    ps.ensurePoster("blob:https://www.realstagram.ai/x"),
    ps.ensurePoster(`${LOCAL}/uploads/${U}/a b.mp4`),
  ]);
  check("B a picture / another host / blob: / an odd key: null, no request at all", refused.every((x) => x === null) && s3log.length === n0, refused);

  headFails = () => Object.assign(new Error("AccessDenied"), { name: "AccessDenied", $metadata: { httpStatusCode: 403 } });
  const kh = `uploads/${U}/106-ffffffff.mp4`;
  putVideo(kh, LAND);
  const rh = await ps.ensurePoster(`${LOCAL}/${kh}`);
  headFails = null;
  check("B a HEAD that fails (403, not a 404): null, ffmpeg never ran, nothing put", rh === null && !gets.has(kh) && puts(`${kh}.poster.jpg`).length === 0, rh);

  const endpoint = process.env.R2_ENDPOINT;
  delete process.env.R2_ENDPOINT;
  const n1 = s3log.length;
  const t1 = Date.now();
  const rn = await ps.ensurePoster(`${LOCAL}/${kh}`);
  const msn = Date.now() - t1;
  process.env.R2_ENDPOINT = endpoint;
  check(`B no R2_ENDPOINT (a golden, a script): null in ${msn} ms, no request`, rn === null && msn < 200 && s3log.length === n1, { rn, msn });
}

// ── C. GET /api/media/poster ──────────────────────────────────────────────────
{
  const own = `${LOCAL}/uploads/${U}/200-aaaaaaaa.mp4`;
  putVideo(`uploads/${U}/200-aaaaaaaa.mp4`, LAND);
  const n0 = s3log.length;
  const cases: [string, string | null, unknown, number, string?][] = [
    ["no user → 401", null, own, 401, "not signed in"],
    ["no src → 400", U, null, 400],
    ["a picture → 400", U, `${LOCAL}/uploads/${U}/a.png`, 400],
    ["another host → 400", U, `https://cdn.example.com/uploads/${U}/a.mp4`, 400],
    ["the old default host (not ours here) → 400", U, `https://storage.realstagram.ai/uploads/${U}/a.mp4`, 400],
    ["dot-dot → 400", U, `${LOCAL}/uploads/${U}/../${OTHER}/a.mp4`, 400],
    ["another user's folder → 403", U, `${LOCAL}/uploads/${OTHER}/1-ab.mp4`, 403],
    ["another user's character → 403", U, `${LOCAL}/characters/${OTHER}/${G}/videos/${G}/output_0.mp4`, 403],
    ["a folder that is no user's → 403", U, `${LOCAL}/test-bench/${U}/a.mp4`, 403],
  ];
  for (const [name, user, src, status, words] of cases) {
    const a = await ps.posterRouteAnswer(user, src);
    check(`C ${name}`, a.status === status && "error" in a && typeof a.error === "string" && (!words || a.error === words), a);
  }
  check("C the refusals sent nothing to the bucket", s3log.length === n0, s3log.slice(n0));
  const now = Date.parse("2026-10-06T12:00:00Z");
  const ok = await ps.posterRouteAnswer(U, own, now);
  check("C own → 302 to <video>.poster.jpg?v=<unix seconds>, the still made", ok.status === 302 && "location" in ok &&
    ok.location === `${own}.poster.jpg?v=${now / 1000}` && /\.poster\.jpg\?v=\d+$/.test(ok.location) && isJpeg(bucket.get(`uploads/${U}/200-aaaaaaaa.mp4.poster.jpg`)?.body), ok);
  const upper = await ps.posterRouteAnswer(U.toUpperCase(), `${own}#t=0.5`, now);
  check("C the user id compared case-blind; a fragment dropped; made false → still 302", upper.status === 302, upper);
  putVideo(`uploads/${U}/201-broken.mp4`, GARBAGE);
  const bad = await ps.posterRouteAnswer(U, `${LOCAL}/uploads/${U}/201-broken.mp4`);
  check("C ffmpeg could not → 502 { error: \"the still could not be made\" }", bad.status === 502 && "error" in bad && bad.error === "the still could not be made", bad);
  // OF1 (2026-11-05): the owner may be the account's owner-id SET (a generation moved into the team keeps its former
  // account's id in its key) — the still is made NEXT TO the video, under that id
  putVideo(`generations/${OTHER}/${G}/output_0.mp4`, LAND);
  const moved = await ps.posterRouteAnswer([U, OTHER], `${LOCAL}/generations/${OTHER}/${G}/output_0.mp4`, now);
  check("C OF1 a set member's video → 302, the still next to it (under the former id)", moved.status === 302 && "location" in moved &&
    moved.location === `${LOCAL}/generations/${OTHER}/${G}/output_0.mp4.poster.jpg?v=${now / 1000}` && isJpeg(bucket.get(`generations/${OTHER}/${G}/output_0.mp4.poster.jpg`)?.body), moved);
  const n1 = s3log.length;
  const notInSet = await ps.posterRouteAnswer([U], `${LOCAL}/uploads/${OTHER}/1-ab.mp4`);
  const emptySet = await ps.posterRouteAnswer([], own);
  check("C OF1 a set without the key's owner → 403; an EMPTY set → 403 (refuses — never 'not signed in'); nothing sent to the bucket",
    notInSet.status === 403 && emptySet.status === 403 && s3log.length === n1, { notInSet, emptySet });

  const route = readFileSync(join(ROOT, "src/app/api/media/poster/route.ts"), "utf8");
  // H1 (2026-10-24, S5): the gate is requireActiveUser (401 · 403 deactivated · 503), its refusal answered as is
  check("C the route: requireActiveUser → its refusal, the core, the 302, the JSON refusal, maxDuration 60, GET only",
    /const \{ user, refusal \} = await requireActiveUser\(\);\s*if \(!user\) return refusal;/.test(route) &&
    /posterRouteAnswer\(user\.ownerIds, req\.nextUrl\.searchParams\.get\("src"\)\)/.test(route) && // OF1 REPIN: the account's owner-id set
    /NextResponse\.redirect\(answer\.location, 302\)/.test(route) && /NextResponse\.json\(\{ error: answer\.error \}, \{ status: answer\.status \}\)/.test(route) &&
    /export const maxDuration = 60;/.test(route) && /export async function GET\(/.test(route) && !/export async function (POST|PUT|DELETE)/.test(route));
}

// ── D. POST /api/upload/presign { posterFor, size } ───────────────────────────
{
  const own = `${LOCAL}/uploads/${U}/300-aaaaaaaa.mp4`;
  const refusals: [string, unknown, unknown][] = [
    ["no posterFor value (null)", null, 1000],
    ["not text", 42, 1000],
    ["another host", "https://cdn.example.com/a.mp4", 1000],
    ["a picture", `${LOCAL}/uploads/${U}/a.png`, 1000],
    ["another user's video", `${LOCAL}/uploads/${OTHER}/1-ab.mp4`, 1000],
    ["a folder that is no user's", `${LOCAL}/test-bench/${U}/a.mp4`, 1000],
    ["no size", own, undefined],
    ["size 0", own, 0],
    ["size over 2 MB", own, 2 * 1024 * 1024 + 1],
    ["a fractional size", own, 1000.5],
    ["a size that is not a number", own, "big"],
  ];
  for (const [name, pf, size] of refusals) {
    const r = ps.readPosterFor(pf, size, U);
    check(`D posterFor refuses: ${name}`, !r.ok && typeof r.error === "string" && r.error.length > 0, r);
  }
  const ok = ps.readPosterFor(` ${own} `, 30_000, U);
  check("D posterFor: own video → its poster key, the size", eq(ok, { ok: true, key: `uploads/${U}/300-aaaaaaaa.mp4.poster.jpg`, bytes: 30_000 }), ok);
  const max = ps.readPosterFor(`${LOCAL}/characters/${U}/${G}/videos/${OTHER}/output_0.mp4#t=0.5`, 2 * 1024 * 1024, U);
  check("D posterFor: a character's clip, a fragment, exactly 2 MB", max.ok && max.key === `characters/${U}/${G}/videos/${OTHER}/output_0.mp4.poster.jpg`, max);
  // OF1: the account's owner-id set — a moved video's still is signed next to it; a set without the owner, or an empty set, refused
  const setOk = ps.readPosterFor(`${LOCAL}/uploads/${OTHER}/1-ab.mp4`, 1000, [U, OTHER]);
  const setNo = ps.readPosterFor(`${LOCAL}/uploads/${OTHER}/1-ab.mp4`, 1000, [U]);
  const setEmpty = ps.readPosterFor(own, 1000, []);
  check("D OF1 posterFor with the set: a set member's video → its poster key next to it; a set without the owner / an empty set → refused in the same words",
    eq(setOk, { ok: true, key: `uploads/${OTHER}/1-ab.mp4.poster.jpg`, bytes: 1000 }) && !setNo.ok && !setEmpty.ok &&
      !setNo.ok && setNo.error === "posterFor must be one of your own videos" && !setEmpty.ok && setEmpty.error === "posterFor must be one of your own videos", { setOk, setNo, setEmpty });

  const route = readFileSync(join(ROOT, "src/app/api/upload/presign/route.ts"), "utf8");
  const auth = route.indexOf("if (!user) return refusal;"); // H1 (S5): requireActiveUser's gate
  const branch = route.indexOf("if (posterFor !== undefined)");
  check("D the presign route: posterFor read after the auth, refused 400 with the words, signed as image/jpeg with the size",
    auth > 0 && branch > auth && /readPosterFor\(posterFor, size, user\.ownerIds\)/.test(route) && // OF1 REPIN: the account's owner-id set
    /if \(!p\.ok\) return NextResponse\.json\(\{ error: p\.error \}, \{ status: 400 \}\);/.test(route) &&
    /signedPut\(p\.key, "image\/jpeg", p\.bytes\)/.test(route) && /expiresIn: 600/.test(route));
  check("D the presign route: no Cache-Control on a presigned PUT (it would become a signed header)", !/CacheControl/.test(route));
}

// ── E. the immutable Cache-Control on every writer; the settle ────────────────
{
  sources.set("atlas-out.mp4", { body: LAND, type: "video/mp4" });
  sources.set("atlas-broken.mp4", { body: GARBAGE, type: "application/octet-stream" });
  sources.set("slide.jpg", { body: PIC, type: "application/octet-stream" });
  sources.set("reel.mp4", { body: PORT, type: "video/mp4" });

  // streamUrlToR2
  const km = `generations/${U}/${G}/output_0.mp4`;
  const r = await streamUrlToR2(`${LOCAL}/__src/atlas-out.mp4`, km, "video/mp4");
  check("E streamUrlToR2: byte for byte, video/mp4, immutable", r.url === `${LOCAL}/${km}` && bucket.get(km)?.body.equals(LAND) === true &&
    puts(km).length === 1 && puts(km)[0].input.ContentType === "video/mp4" && puts(km)[0].input.CacheControl === IMMUTABLE, puts(km));

  // trimClip
  const src = `uploads/${U}/400-aaaaaaaa.mp4`;
  putVideo(src, LAND);
  const t = await trimClip({ userId: U, url: `${LOCAL}/${src}`, start: 0, seconds: 1 });
  const tk = t.url.slice(LOCAL.length + 1);
  check("E trimClip: the cut put as video/mp4, immutable", /^uploads\/[\w-]+\/trim-[0-9a-f]{24}\.mp4$/.test(tk) /* TR1 REPIN: the cut's own key */ && puts(tk).length === 1 &&
    puts(tk)[0].input.ContentType === "video/mp4" && puts(tk)[0].input.CacheControl === IMMUTABLE, { tk, put: puts(tk) });
  check("E trimClip: its still right after (image/jpeg, immutable), from the temp file — the cut never read back",
    isJpeg(bucket.get(`${tk}.poster.jpg`)?.body) && bucket.get(`${tk}.poster.jpg`)?.cache === IMMUTABLE && !gets.has(tk) &&
    events.indexOf(`put ${tk}`) < events.indexOf(`put ${tk}.poster.jpg`), { gets: gets.get(tk) });
  check("E trimClip: the source untouched", bucket.get(src)!.body.equals(LAND) && puts(src).length === 0);
  // TR1: the same cut asked again = its stored copy (no second encode, no second put), the measures kept
  const t2 = await trimClip({ userId: U, url: `${LOCAL}/${src}`, start: 0, seconds: 1 });
  check("E trimClip (TR1): the same cut again is the stored one — same url, same measures, nothing put",
    t2.url === t.url && t2.seconds === t.seconds && t2.width === t.width && t2.height === t.height && puts(tk).length === 1, { t, t2 });

  // the trending copy: dns + the feed's host stubbed; ffmpeg reads the copy from the local "storage"
  const realLookup = dns.promises.lookup;
  (dns.promises as Any).lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  const realFetch = globalThis.fetch;
  let feedGets = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://media.example/reel.mp4" || url === "https://media.example/pic.jpg") {
      feedGets++;
      const body = url.endsWith(".mp4") ? PORT : PIC;
      return new Response(new Uint8Array(body), { status: 200, headers: { "content-type": url.endsWith(".mp4") ? "video/mp4" : "image/jpeg", "content-length": String(body.length) } });
    }
    if (url.startsWith(LOCAL)) return realFetch(input, init);
    throw new Error(`unstubbed fetch: ${url}`);
  }) as typeof fetch;
  const media = (kind: "video" | "image", url: string, type: string) =>
    ({ kind, url, poster_url: null, width: 540, height: 960, duration_seconds: kind === "video" ? 2 : null, bytes: null, content_type: type });
  const item = { id: "C1", author_handle: "@anna", media: [media("video", "https://media.example/reel.mp4", "video/mp4"), media("image", "https://media.example/pic.jpg", "image/jpeg")] } as Any;
  try {
    const files = await copyItemMedia(U, item, "all");
    const kv = `uploads/${U}/trending/C1/0.mp4`;
    const ki = `uploads/${U}/trending/C1/1.jpg`;
    check("E copy: both files land, immutable, their types", files.length === 2 && files[0].url === `${LOCAL}/${kv}` && files[1].url === `${LOCAL}/${ki}` &&
      bucket.get(kv)?.body.equals(PORT) === true && bucket.get(kv)?.cache === IMMUTABLE && bucket.get(kv)?.type === "video/mp4" &&
      bucket.get(ki)?.cache === IMMUTABLE && bucket.get(ki)?.type === "image/jpeg", files);
    check("E copy: the video's still next to it (immutable); the picture gets none", isJpeg(bucket.get(`${kv}.poster.jpg`)?.body) &&
      bucket.get(`${kv}.poster.jpg`)?.cache === IMMUTABLE && !bucket.has(`${ki}.poster.jpg`) && puts(`${ki}.poster.jpg`).length === 0);
    const n0 = s3log.length;
    const fg = feedGets;
    const again = await copyItemMedia(U, item, "all");
    const cmds = s3log.slice(n0);
    check("E copy again: reused (no feed fetch, no put); the video's still found by one HEAD", again.length === 2 && feedGets === fg &&
      cmds.every((c) => c.cmd === "HeadObjectCommand") && cmds.filter((c) => c.key === `${kv}.poster.jpg`).length === 1, cmds);
  } catch (e) {
    check("E copy ran", false, e instanceof Error ? e.message : String(e));
  } finally {
    (dns.promises as Any).lookup = realLookup;
    globalThis.fetch = realFetch;
  }

  // the settle (wanSettle, a fake database: the parts of supabase-js's builder the terminal write uses)
  type Row = Obj;
  class FakeDb {
    rows: Row[] = [];
    from() {
      return new FakeUpdate(this);
    }
  }
  class FakeUpdate implements PromiseLike<{ data: unknown; error: unknown }> {
    private filters: ((r: Row) => boolean)[] = [];
    private patch: Obj = {};
    constructor(private db: FakeDb) {}
    update(p: Obj) { this.patch = p; return this; }
    eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
    in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
    is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
    then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
      const hit = this.db.rows.filter((r) => this.filters.every((f) => f(r)));
      for (const r of hit) Object.assign(r, JSON.parse(JSON.stringify(this.patch)));
      events.push(`db ${String(this.patch.status)} ${hit.length}`);
      return Promise.resolve({ data: hit, error: null }).then(ok, no);
    }
  }
  const settle = async (row: Row, url: string) => {
    const db = new FakeDb();
    db.rows.push({ ...row });
    const out = await settleWanGeneration(db as Any, row as Any, { state: "done", url, nsfw: false }, { source: "webhook" });
    return { out, db: db.rows[0] };
  };
  const ago = new Date(Date.now() - 60_000).toISOString();
  const W = "33333333-3333-4333-8333-333333333333";
  const wanRow = { id: W, user_id: U, provider_job_id: "atlas:pW", status: "processing", r2_prefix: `characters/${U}/${G}/videos/${W}`, created_at: ago, params: { wan: true } };
  const wk = `characters/${U}/${G}/videos/${W}/output_0.mp4`;
  const e0 = events.length;
  const sw = await settle(wanRow, `${LOCAL}/__src/atlas-out.mp4`);
  const order = events.slice(e0);
  check("E settle (Wan): completed on the mirror, mirror + still immutable", sw.out === "completed" && sw.db.status === "completed" &&
    eq(sw.db.image_urls, [`${LOCAL}/${wk}`]) && bucket.get(wk)?.cache === IMMUTABLE && isJpeg(bucket.get(`${wk}.poster.jpg`)?.body) &&
    bucket.get(`${wk}.poster.jpg`)?.cache === IMMUTABLE, { sw, order });
  check("E settle (Wan): mirror → still → the flip, in that order", eq(order, [`put ${wk}`, `put ${wk}.poster.jpg`, "db completed 1"]), order);

  const UP = "44444444-4444-4444-8444-444444444444";
  const upRow = { ...wanRow, id: UP, provider_job_id: "atlas:pU", r2_prefix: `generations/${U}/${UP}`, params: { upscale: { resolution: "720p", fps: 60, sourceUrl: `${LOCAL}/${src}` } } };
  const su = await settle(upRow, `${LOCAL}/__src/reel.mp4`);
  const uk = `generations/${U}/${UP}/upscaled_720p_60fps.mp4`;
  check("E settle (upscale): its upscaled_….mp4 gets its still", su.out === "completed" && isJpeg(bucket.get(`${uk}.poster.jpg`)?.body), su);

  const SL = "55555555-5555-4555-8555-555555555555";
  const slideRow = { ...wanRow, id: SL, provider_job_id: "atlas:pS", r2_prefix: `characters/${U}/${G}/carousels/c9`,
    params: { carousel: { id: "c9", idx: 1, of: 8, style: "moment", n: 1, retried: 0 } } };
  const e1 = events.length;
  const ss = await settle(slideRow, `${LOCAL}/__src/slide.jpg`);
  const sk = `characters/${U}/${G}/carousels/c9/moment_1.jpg`;
  check("E settle (carousel slide): the .jpg mirrored as image/jpeg, immutable — NO still, then the flip", ss.out === "completed" &&
    bucket.get(sk)?.type === "image/jpeg" && bucket.get(sk)?.cache === IMMUTABLE && !bucket.has(`${sk}.poster.jpg`) &&
    eq(events.slice(e1), [`put ${sk}`, "db completed 1"]), events.slice(e1));

  const BR = "66666666-6666-4666-8666-666666666666";
  const brokenRow = { ...wanRow, id: BR, provider_job_id: "atlas:pB", r2_prefix: `generations/${U}/${BR}` };
  const sb = await settle(brokenRow, `${LOCAL}/__src/atlas-broken.mp4`);
  const bk = `generations/${U}/${BR}/output_0.mp4`;
  check("E settle: a still that cannot be made never holds the flip (completed, the mirror there, no still)", sb.out === "completed" &&
    sb.db.status === "completed" && eq(sb.db.image_urls, [`${LOCAL}/${bk}`]) && bucket.has(bk) && !bucket.has(`${bk}.poster.jpg`), sb);
}

// ── F. the backfill ───────────────────────────────────────────────────────────
{
  const P = `characters/${OTHER}/`;
  const at = (s: string) => `${P}${G}/videos/${s}`;
  const OLD = Buffer.from("a still made earlier");
  bucket.set(at("g1/output_0.mp4"), { body: LAND, type: "video/mp4" });
  bucket.set(at("g1/output_0.mp4.poster.jpg"), { body: OLD, type: "image/jpeg" });
  bucket.set(at("g2/output_0.mp4"), { body: LAND, type: "video/mp4" });
  bucket.set(at("g3/upscaled_720p_60fps.mp4"), { body: PORT, type: "video/mp4" });
  bucket.set(at("g4/output_0.webm"), { body: WEBM, type: "video/webm" });
  bucket.set(at("g5/clip.mov"), { body: PORT, type: "video/quicktime" });
  bucket.set(at("g6/bad name.mp4"), { body: LAND, type: "video/mp4" });
  bucket.set(at("g7/broken.mp4"), { body: GARBAGE, type: "video/mp4" });
  bucket.set(at("g9/output_0.mp4.poster.jpg"), { body: OLD, type: "image/jpeg" }); // an orphan still
  bucket.set(`${P}${G}/refs/a.png`, { body: PIC, type: "image/png" });
  const want = [...bucket.keys()].filter((k) => k.startsWith(P)).sort();
  const n0 = s3log.length;
  const keys: string[] = await bf.listAllKeys(r2Client(), "golden-bucket", P, 3);
  const lists = s3log.slice(n0).filter((c) => c.cmd === "ListObjectsV2Command");
  check(`F listing: every key under the prefix, in ${lists.length} pages of 3`, eq(keys, want) && lists.length === Math.ceil(want.length / 3) &&
    lists.every((c) => c.input.Prefix === P && c.input.Bucket === "golden-bucket"), { keys, pages: lists.length });
  const plan = bf.planBackfill(keys);
  check("F plan: 7 videos; g1 has its still (from the listing — no HEAD); g6's key refused; 5 to make", eq(plan, {
    videos: [at("g1/output_0.mp4"), at("g2/output_0.mp4"), at("g3/upscaled_720p_60fps.mp4"), at("g4/output_0.webm"), at("g5/clip.mov"), at("g6/bad name.mp4"), at("g7/broken.mp4")],
    have: [at("g1/output_0.mp4")],
    missing: [at("g2/output_0.mp4"), at("g3/upscaled_720p_60fps.mp4"), at("g4/output_0.webm"), at("g5/clip.mov"), at("g7/broken.mp4")],
    unsafe: [at("g6/bad name.mp4")],
  }) && s3log.slice(n0).every((c) => c.cmd === "ListObjectsV2Command"), plan);

  const videosBefore = new Map<string, Buffer>(plan.videos.map((k: string) => [k, Buffer.from(bucket.get(k)!.body)]));
  const n1 = s3log.length;
  const res = await bf.makeMissing(plan.missing, 2);
  check("F make: g2–g5 made, g7 failed, nothing 'there already'", eq(res, {
    made: [at("g2/output_0.mp4"), at("g3/upscaled_720p_60fps.mp4"), at("g4/output_0.webm"), at("g5/clip.mov")], had: [], failed: [at("g7/broken.mp4")],
  }), res);
  const wrote = s3log.slice(n1).filter((c) => c.cmd === "PutObjectCommand").map((c) => c.key!);
  check("F make: only .poster.jpg keys written, each immutable; every video byte-identical; the old still untouched",
    wrote.length === 4 && wrote.every((k) => k.endsWith(".poster.jpg") && bucket.get(k)?.cache === IMMUTABLE) &&
    [...videosBefore].every(([k, b]) => bucket.get(k)!.body.equals(b)) && bucket.get(at("g1/output_0.mp4.poster.jpg"))!.body.equals(OLD), wrote);
  const plan2 = bf.planBackfill(await bf.listAllKeys(r2Client(), "golden-bucket", P));
  check("F a second plan: 5 have their still, g7 still missing", plan2.have.length === 5 && eq(plan2.missing, [at("g7/broken.mp4")]), plan2);

  const env: Record<string, string | undefined> = { R2_BUCKET: "already-set" };
  const loaded = bf.loadR2Env([
    "# a comment", "NEXT_PUBLIC_SUPABASE_URL=https://x.supabase.co", "SUPABASE_SERVICE_ROLE_KEY=never-taken",
    'R2_ENDPOINT="https://acct.r2.cloudflarestorage.com"', "export CLOUDFLARE_R2_ACCESS_KEY_ID=ak", "CLOUDFLARE_R2_SECRET_ACCESS_KEY='sk'",
    "R2_BUCKET=from-file", "CLOUDFLARE_R2_PUBLIC_URL=https://storage.realstagram.ai", "",
  ].join("\n"), env);
  check("F .env.local: only the R2 names, quotes stripped, `export` read, a name already set wins", eq(loaded.sort(), ["CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_PUBLIC_URL", "CLOUDFLARE_R2_SECRET_ACCESS_KEY", "R2_ENDPOINT"]) &&
    env.R2_ENDPOINT === "https://acct.r2.cloudflarestorage.com" && env.CLOUDFLARE_R2_ACCESS_KEY_ID === "ak" && env.CLOUDFLARE_R2_SECRET_ACCESS_KEY === "sk" &&
    env.R2_BUCKET === "already-set" && !("SUPABASE_SERVICE_ROLE_KEY" in env) && !("NEXT_PUBLIC_SUPABASE_URL" in env), env);
  const script = readFileSync(join(ROOT, "scripts/backfill-posters.mts"), "utf8");
  check("F the script never deletes, copies over or re-encodes (no Delete / Copy command, no Put of its own)",
    !/Delete(Object|Objects)Command|CopyObjectCommand|PutObjectCommand|libx264|-c:v/.test(script));
}

server.close();
rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log(`\n${fails.length} FAILED:\n${fails.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
process.exit(0);
