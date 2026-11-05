// Upscale golden (docs/UPSCALE.md, 2026-09-30) — offline, free, NO network: every fetch is answered
// by a stub below (a call nobody stubbed fails the test), the database is an in-memory fake, and no
// Atlas call is ever made (the "submit" is the stub capturing what WOULD be sent).
//   A  the request body: upscaleRequestBody() deep-equal (key order included) with the shell recipe's
//      own jq output (SCRIPTS/video_upscale.sh, byteplus branch, its defaults) for 720p and 1080p —
//      the checked-in fixtures (scripts/fixtures/upscale/), and, when the recipe and jq are on this
//      machine, the recipe's filter run live; + webhook_url last when set.
//   B  the wire: submitUpscale()'s request as sent (URL, method, headers, body bytes); submitWan()'s
//      body byte-identical to the pre-refactor expression (the shared transport).
//   C  the poll: getPrediction() on Atlas's answers — incl. the FAILED task Atlas answers with HTTP
//      400/500 (the body seen 2026-09-30, SCRIPTS/aria-test/upscaled/tests/run.log).
//   D  pure helpers: the body reader, the own-storage path check, the estimate, the size, the mirror
//      key, isWanRow, the claim (liveIdentical / upscaleWinner), the feed model (rowToJob, isVideoJob,
//      mergeRows), lengthOf / clipOf.
//   E  settle (wanSettle, fake DB): webhook + poll racing, an expired Atlas URL, a dead key, the
//      failed-task poll, a revoked key, the orphan rule on an upscale row that never reached Atlas.
//   F  start (startUpscaleJob, fake DB, real ffmpeg on generated clips): the happy paths (url and
//      sourceId), every refusal, two identical clicks racing, a replayed id, a key Atlas refuses at
//      the submit, a stamp that cannot be written.
//   npx tsx scripts/upscale-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

// the settle reads keys through atlasKeyStore: a throwaway secret for the stub key rows (set before
// anything reads it; nothing here touches a real key)
process.env.ATLAS_KEY_SECRET = "upscale-golden-throwaway-secret";
delete process.env.ATLAS_WEBHOOK_BASE_URL; // local: no webhook_url (B checks the prod shape separately)

const { UPSCALE_MODEL, getPrediction, submitUpscale, submitWan, upscaleRequestBody } = await import("@/lib/atlas");
const { estUpscaleUsd, UPSCALE_USD_PER_SECOND } = await import("@/lib/pricing");
const { atlasMirrorKey, isWanRow, settleWanGeneration } = await import("@/lib/wanSettle");
const { isVideoJob, mergeRows, readUpscaleParams, rowToJob } = await import("@/lib/jobs");
const { lengthOf, clipOf } = await import("@/components/feed/jobsView");
const up = await import("@/lib/upscaleStart");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── the fetch stub ────────────────────────────────────────────────────────────
type Stub = (url: string, init: RequestInit | undefined) => Response | Promise<Response> | undefined;
let stub: Stub = () => undefined;
const calls: { url: string; method: string; headers: Record<string, string>; body: string | null }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
  calls.push({ url, method: init?.method ?? "GET", headers, body: typeof init?.body === "string" ? init.body : null });
  const r = await stub(url, init);
  if (!r) throw new Error(`unstubbed fetch: ${init?.method ?? "GET"} ${url}`);
  return r;
}) as typeof fetch;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const GEN_URL = "https://api.atlascloud.ai/api/v1/model/generateVideo";
const PRED_URL = "https://api.atlascloud.ai/api/v1/model/prediction/";

// ── A. the request body vs the recipe ─────────────────────────────────────────
const FIX = fileURLToPath(new URL("./fixtures/upscale/", import.meta.url));
const RECIPE = "/Users/daniel/Projects/SCRIPTS/video_upscale.sh";
const FIX_URL =
  "https://storage.realstagram.ai/characters/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/videos/33333333-3333-4333-8333-333333333333/output_0.mp4";
const recipeFilter = (() => {
  if (!existsSync(RECIPE)) return null;
  const m = /--arg fps "\$\{FPS\}" \\\s*'(\{model: \$model, video_url: \$video_url, tool_version[\s\S]*?)'\)/.exec(readFileSync(RECIPE, "utf8"));
  return m ? m[1] : null;
})();
let jqOk = false;
try {
  execFileSync("jq", ["--version"], { stdio: "ignore" });
  jqOk = true;
} catch {
  /* no jq: the fixtures only */
}
for (const res of ["720p", "1080p"] as const) {
  const built = upscaleRequestBody(FIX_URL, res);
  const fixture = JSON.parse(readFileSync(`${FIX}byteplus_${res}.json`, "utf8")) as Obj;
  check(`A body ${res} = fixture (values + key order)`, eq(built, fixture), `${JSON.stringify(built)} vs ${JSON.stringify(fixture)}`);
  if (recipeFilter && jqOk) {
    // the recipe's defaults: MODEL_ID byteplus/video/upscaler, TOOL_VERSION standard, SCENE common, BITRATE high, FPS 60
    const live = JSON.parse(
      execFileSync("jq", [
        "-n", "--arg", "model", "byteplus/video/upscaler", "--arg", "video_url", FIX_URL, "--arg", "tool_version", "standard",
        "--arg", "scene", "common", "--arg", "resolution", res, "--arg", "bitrate", "high", "--arg", "fps", "60", recipeFilter,
      ]).toString(),
    ) as Obj;
    check(`A body ${res} = the recipe's jq, run live`, eq(built, live), `${JSON.stringify(built)} vs ${JSON.stringify(live)}`);
  } else console.log(`SKIP  A body ${res} live jq (${recipeFilter ? "no jq" : "recipe not on this machine"}) — the fixture stands`);
  const hooked = upscaleRequestBody(FIX_URL, res, "https://www.realstagram.ai/api/webhooks/atlas");
  check(`A body ${res} + webhook_url last`, eq(hooked, { ...fixture, webhook_url: "https://www.realstagram.ai/api/webhooks/atlas" }) &&
    Object.keys(hooked).at(-1) === "webhook_url");
}
check("A model id", UPSCALE_MODEL === "byteplus/video/upscaler");

// ── B. the wire ───────────────────────────────────────────────────────────────
{
  calls.length = 0;
  stub = (url) => (url === GEN_URL ? json(200, { code: 200, data: { id: "pred-b1" } }) : undefined);
  const r = await submitUpscale("stub-key-0000", { videoUrl: FIX_URL, resolution: "1080p", timeoutMs: 5_000 });
  const c = calls[0];
  const fixture = readFileSync(`${FIX}byteplus_1080p.json`, "utf8");
  check("B submitUpscale answers the id", r.ok && r.id === "pred-b1", JSON.stringify(r));
  check("B one POST to generateVideo", calls.length === 1 && c.url === GEN_URL && c.method === "POST");
  check("B body bytes = JSON of the fixture", c.body === JSON.stringify(JSON.parse(fixture)), c.body ?? "");
  check("B headers: bearer key, JSON, the browser-like UA",
    c.headers.authorization === "Bearer stub-key-0000" && c.headers["content-type"] === "application/json" && /Realstagram\/1\.0/.test(c.headers["user-agent"] ?? ""));
  stub = (url) => (url === GEN_URL ? json(401, { code: 401, message: "unauthorized" }) : undefined);
  const r401 = await submitUpscale("stub-key-dead", { videoUrl: FIX_URL, resolution: "720p", timeoutMs: 5_000 });
  check("B a refused key → ok:false, httpStatus 401, no retry", !r401.ok && r401.httpStatus === 401 && calls.length === 2, JSON.stringify(r401));

  // submitWan through the shared transport: the same bytes the pre-refactor expression built
  calls.length = 0;
  stub = (url) => (url === GEN_URL ? json(200, { data: { id: "wan-1" } }) : undefined);
  const settings = { resolution: "720p", duration: 5, ratio: "adaptive", audio: true, enable_thinking: false } as Any;
  const refers = [{ url: "https://atlas.example/a.jpg", type: "image" as const }, { url: "https://atlas.example/c.mp4", type: "video" as const }];
  const w = await submitWan("stub-key", { prompt: "P", refers, settings, webhookUrl: "https://www.realstagram.ai/api/webhooks/atlas" });
  const old = JSON.stringify({
    model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "P", refers, ...settings,
    webhook_url: "https://www.realstagram.ai/api/webhooks/atlas",
  });
  check("B submitWan body unchanged by the shared transport", w.ok && calls[0]?.body === old, calls[0]?.body ?? "");
}

// ── C. the poll ───────────────────────────────────────────────────────────────
{
  // the exact failed task Atlas answered on 2026-09-30 (run.log line 14; its GET url elided)
  const failedBody = {
    code: 400, message: "SourceFileError: task error",
    data: {
      id: "7609aed08c634e3cbf0600a063b04f0d", model: "tencent/video/upscaler", outputs: null, urls: { get: "<elided>" },
      has_nsfw_contents: null, status: "failed", created_at: "2026-09-30T08:42:24.011Z", error: "SourceFileError: task error",
      executionTime: 0, timings: { inference: 0 }, latency_ms: 9363, completed_at: "2026-09-30T08:42:33.374Z",
    },
  };
  const cases: { name: string; res: () => Response; want: Obj }[] = [
    { name: "HTTP 400 + a failed task → failed, Atlas's reason", res: () => json(400, failedBody), want: { state: "failed", error: "SourceFileError: task error" } },
    { name: "HTTP 500 + the same task (a later read) → failed", res: () => json(500, { ...failedBody, code: 500 }), want: { state: "failed", error: "SourceFileError: task error" } },
    { name: "HTTP 400 + a timed-out task → failed", res: () => json(400, { data: { status: "timeout" } }), want: { state: "failed", error: "timeout at Atlas" } },
    { name: "200 completed, outputs [url] → done", res: () => json(200, { data: { status: "completed", outputs: ["https://atlas-media.example/o.mp4"] } }), want: { state: "done", url: "https://atlas-media.example/o.mp4", nsfw: false } },
    { name: "200 succeeded, outputs [{url}] → done", res: () => json(200, { data: { status: "succeeded", outputs: [{ url: "https://atlas-media.example/o2.mp4" }] } }), want: { state: "done", url: "https://atlas-media.example/o2.mp4", nsfw: false } },
    { name: "200 completed, no output → failed", res: () => json(200, { data: { status: "completed", outputs: [] } }), want: { state: "failed", error: "completed with no output" } },
    { name: "200 processing → processing", res: () => json(200, { data: { status: "processing" } }), want: { state: "processing" } },
    { name: "HTTP 404 without a task → error (transient)", res: () => json(404, { code: 404, message: "not found" }), want: { state: "error", error: "atlas /prediction 404" } },
    { name: "HTTP 401 → error (transient)", res: () => json(401, { code: 401, message: "unauthorized" }), want: { state: "error", error: "atlas /prediction 401" } },
    { name: "HTTP 500 + processing task → error (transient)", res: () => json(500, { data: { status: "processing" } }), want: { state: "error", error: "atlas /prediction 500" } },
    { name: "HTTP 502 not JSON → error", res: () => new Response("<html>bad gateway</html>", { status: 502 }), want: { state: "error", error: "atlas /prediction 502" } },
    { name: "200 not JSON → error", res: () => new Response("nope", { status: 200 }), want: { state: "error", error: "atlas returned non-JSON prediction" } },
  ];
  for (const c of cases) {
    stub = (url) => (url === PRED_URL + "p1" ? c.res() : undefined);
    const got = await getPrediction("stub-key", "p1");
    check(`C ${c.name}`, eq(got, c.want), JSON.stringify(got));
  }
}

// ── D. pure helpers ───────────────────────────────────────────────────────────
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const S = "https://storage.realstagram.ai";
{
  const rb = up.readUpscaleBody;
  const W = up.UPSCALE_WORDS;
  const refusals: [string, unknown, string][] = [
    ["not an object", null, W.body],
    ["an array", [], W.body],
    ["no resolution", { url: `${S}/uploads/${UID}/a.mp4` }, W.resolution],
    ["resolution 4k", { url: `${S}/uploads/${UID}/a.mp4`, resolution: "4k" }, W.resolution],
    ["resolution 720 (number)", { url: `${S}/uploads/${UID}/a.mp4`, resolution: 720 }, W.resolution],
    ["neither source", { resolution: "720p" }, W.oneSource],
    ["both sources", { resolution: "720p", sourceId: UID, url: `${S}/uploads/${UID}/a.mp4` }, W.oneSource],
    ["sourceId not a uuid", { resolution: "720p", sourceId: "abc" }, W.sourceId],
    ["url not text", { resolution: "720p", url: 42 }, W.notOwn],
  ];
  for (const [name, body, words] of refusals) {
    const r = rb(body);
    check(`D body refuses: ${name}`, !r.ok && r.error === words, JSON.stringify(r));
  }
  const ok1 = rb({ resolution: "1080p", sourceId: UID.toUpperCase(), id: "not-a-uuid" });
  check("D body: sourceId lower-cased, a bad id dropped", ok1.ok && eq(ok1.body, { resolution: "1080p", sourceId: UID }), JSON.stringify(ok1));
  const ok2 = rb({ resolution: "720p", url: ` ${S}/uploads/${UID}/a.mp4 `, id: OTHER, sourceId: null });
  check("D body: url trimmed, the card id kept, a null sourceId = absent", ok2.ok && eq(ok2.body, { resolution: "720p", id: OTHER, url: `${S}/uploads/${UID}/a.mp4` }), JSON.stringify(ok2));

  const pe = up.ownStoragePathError;
  const good = [`${S}/uploads/${UID}/1727-ab12cd34.mp4`, `${S}/generations/${UID}/${OTHER}/output_0.mp4`,
    `${S}/characters/${UID}/${OTHER}/videos/${OTHER}/output_0.mp4`, `${S}/characters/${UID}/${OTHER}/videos/${OTHER}/upscaled_720p_60fps.mp4`];
  for (const u of good) check(`D own path ok: ${u.slice(S.length)}`, pe(u, UID) === null);
  // the agency feed's shared copies (T1) are everyone's input; a bare trending/<x>/<y> (too short) is not
  check("D the shared trending copy is allowed for any user; a too-short trending key is not", pe(`${S}/trending/instagram/-1004285810078_3401/0.mp4`, UID) === null && pe(`${S}/trending/highlights/salarrea/h1.2026/0.mp4`, OTHER) === null && pe(`${S}/trending/instagram/x.mp4`, UID) !== null);
  const bad: [string, string][] = [
    ["another user's upload", `${S}/uploads/${OTHER}/a.mp4`],
    ["another host", `https://evil.example/uploads/${UID}/a.mp4`],
    ["a lookalike host", `https://storage.realstagram.ai.evil.example/uploads/${UID}/a.mp4`],
    ["http", `http://storage.realstagram.ai/uploads/${UID}/a.mp4`],
    ["a query", `${S}/uploads/${UID}/a.mp4?x=1`],
    ["a fragment", `${S}/uploads/${UID}/a.mp4#t=1`],
    ["dot-dot", `${S}/uploads/${UID}/../${OTHER}/a.mp4`],
    ["encoded slash", `${S}/uploads/${UID}%2F..%2F${OTHER}/a.mp4`],
    ["a folder not a user's", `${S}/test-bench/${UID}/a.mp4`],
    ["the user folder itself", `${S}/uploads/${UID}`],
    ["an empty segment", `${S}/uploads/${UID}//a.mp4`],
    ["credentials", `https://u:p@storage.realstagram.ai/uploads/${UID}/a.mp4`],
    ["backslash", `${S}/uploads/${UID}\\a.mp4`],
  ];
  for (const [name, u] of bad) check(`D own path refuses: ${name}`, pe(u, UID) === up.UPSCALE_WORDS.notOwn);
  // OF1 (2026-11-05): the owner may be the account's owner-id SET (a file moved into the team keeps its former account's id)
  check("D OF1 the owner-id set: a set member's file → null; the account alone → notOwn; an empty set refuses even the account's own",
    pe(`${S}/uploads/${OTHER}/a.mp4`, [UID, OTHER]) === null && pe(`${S}/uploads/${OTHER}/a.mp4`, [UID]) === up.UPSCALE_WORDS.notOwn &&
      pe(`${S}/uploads/${UID}/a.mp4`, []) === up.UPSCALE_WORDS.notOwn && pe(`${S}/uploads/${UID}/../${OTHER}/a.mp4`, [UID, OTHER]) === up.UPSCALE_WORDS.notOwn);

  check("D estUpscaleUsd 10 s = $0.03 at either resolution", Math.abs(estUpscaleUsd(10, "720p") - 0.03) < 1e-12 && estUpscaleUsd(10, "1080p") === estUpscaleUsd(10, "720p"));
  check("D estUpscaleUsd bad length → 0", estUpscaleUsd(NaN, "720p") === 0 && estUpscaleUsd(-3, "720p") === 0 && UPSCALE_USD_PER_SECOND === 0.003);
  check("D size 480×854 @720p = 720×1282 (portrait; BytePlus made 1278)", eq(up.upscaleSize("720p", 480, 854), { width: 720, height: 1282 }));
  check("D size 1920×1080 @1080p = 1920×1080", eq(up.upscaleSize("1080p", 1920, 1080), { width: 1920, height: 1080 }));
  check("D size unknown → {}", eq(up.upscaleSize("720p", null, 100), {}));

  const row = (params: unknown, r2: string | null = `characters/${UID}/${OTHER}/videos/abc`) => ({ id: "abc", user_id: UID, r2_prefix: r2, params });
  const upP = (resolution: unknown, fps: unknown = 60) => ({ upscale: { resolution, fps, sourceUrl: "x" } });
  check("D mirror key: a Wan row → output_0.mp4", atlasMirrorKey(row({ wan: true })) === `characters/${UID}/${OTHER}/videos/abc/output_0.mp4`);
  check("D mirror key: upscale 720p", atlasMirrorKey(row(upP("720p"))) === `characters/${UID}/${OTHER}/videos/abc/upscaled_720p_60fps.mp4`);
  check("D mirror key: upscale 1080p, no r2_prefix", atlasMirrorKey(row(upP("1080p"), null)) === `generations/${UID}/abc/upscaled_1080p_60fps.mp4`);
  check("D mirror key: a resolution that is not ours never reaches the key", atlasMirrorKey(row(upP("../../x"))) === `characters/${UID}/${OTHER}/videos/abc/upscaled_60fps.mp4`);
  check("D mirror key: fps out of range → 60", atlasMirrorKey(row(upP("720p", 9999))) === `characters/${UID}/${OTHER}/videos/abc/upscaled_720p_60fps.mp4`);

  check("D isWanRow: an upscale row before its prediction", isWanRow({ provider_job_id: null, params: { upscale: { resolution: "720p" } } }));
  check("D isWanRow: an upscale row with its prediction", isWanRow({ provider_job_id: "atlas:p1", params: {} }));
  check("D isWanRow: a swap row is not", !isWanRow({ provider_job_id: "runpod:x", params: { swap: {} } }));

  const now = Date.parse("2026-09-30T12:00:00Z");
  const at = (min: number) => new Date(now - min * 60_000).toISOString();
  const U1 = `${S}/uploads/${UID}/a.mp4`;
  const r = (id: string, min: number, res: string, url = U1, job: string | null = "atlas:p") =>
    ({ id, created_at: at(min), provider_job_id: job, params: { upscale: { sourceUrl: url, resolution: res } } });
  const rows = [
    r("c", 1, "720p"), r("b", 1, "720p"), r("a", 20, "720p", U1, null), r("d", 50, "720p"),
    r("e", 2, "1080p"), r("f", 0.5, "720p", `${S}/uploads/${UID}/other.mp4`),
  ];
  check("D claim: same created_at → the smaller id; a dead orphan (20 min, no prediction) and a 50-min row don't hold it",
    eq(up.liveIdentical(rows, U1, "720p", now).map((x) => x.id), ["b", "c"]) && up.upscaleWinner(rows, U1, "720p", now) === "b");
  check("D claim: the other resolution is its own upscale", up.upscaleWinner(rows, U1, "1080p", now) === "e");
  check("D claim: a young row still uploading holds it", up.upscaleWinner([r("g", 2, "720p", U1, null)], U1, "720p", now) === "g");
  check("D claim: nothing in flight → null", up.upscaleWinner([], U1, "720p", now) === null);

  // the feed model
  const upscaleParams = {
    upscale: { engine: "byteplus", toolVersion: "standard", resolution: "1080p", fps: 60, bitrate: "high", scene: "common",
      sourceId: OTHER, sourceUrl: U1, sourceSeconds: 7.04, usdPerSecond: 0.003 },
    atlasUsd: 0.02112, width: 1080, height: 1920,
  };
  const genRow = {
    id: "r1", provider_job_id: "atlas:p1", status: "processing", prompt: "", mode: "upscale", model: "byteplus/video/upscaler",
    params: upscaleParams, image_urls: null, error: null, created_at: at(1), completed_at: null, character_id: OTHER,
  };
  const j = rowToJob(genRow);
  check("D rowToJob: kind video, upscale read, no videoUrl yet, the nominal size", j.kind === "video" && j.upscale?.resolution === "1080p" &&
    j.upscale.sourceSeconds === 7.04 && j.videoUrl === undefined && j.width === 1080 && j.height === 1920 && j.status === "generating");
  check("D isVideoJob: a pending upscale (no output yet)", isVideoJob(j) && isVideoJob({ ...j, mode: undefined, kind: undefined }));
  check("D lengthOf / clipOf read the source", lengthOf(j) === 7.04 && clipOf(j) === U1);
  const done = { ...genRow, status: "completed", params: null, image_urls: [`${S}/characters/${UID}/${OTHER}/videos/r1/upscaled_1080p_60fps.mp4`], completed_at: at(0) };
  const merged = mergeRows([j], [done as Any]);
  check("D mergeRows: the completion heard WITHOUT params keeps upscale + params, gains videoUrl",
    merged.length === 1 && merged[0].status === "done" && merged[0].upscale?.resolution === "1080p" && merged[0].params === upscaleParams &&
    merged[0].videoUrl === done.image_urls[0] && merged[0].images?.[0] === done.image_urls[0], JSON.stringify(merged[0]));
  check("D readUpscaleParams: junk → defaults, never throws", eq(readUpscaleParams({ upscale: { fps: "60", sourceSeconds: -1, sourceId: 5 } }), {
    engine: "byteplus", toolVersion: "standard", resolution: "", fps: 60, bitrate: "high", scene: "common", sourceId: null, sourceUrl: "", sourceSeconds: null, usdPerSecond: 0,
  }) && readUpscaleParams(null) === null && readUpscaleParams({ upscale: [] }) === null);
  check("D a Wan row gets no upscale fields", (() => {
    const w = rowToJob({ ...genRow, mode: "video", params: { wan: true }, model: "wan3" });
    return !("upscale" in w) && !("kind" in w) && !("videoUrl" in w);
  })());
}

// ── the fake database (supabase-js's builder, the parts these paths use) ─────
type Row = Obj;
type Write = { table: string; op: string; patch?: Obj; matched: number };
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], provider_keys: [] };
  writes: Write[] = [];
  clock = Date.now(); // the claim reads ages against the real clock
  failUpdate: (patch: Obj) => boolean = () => false;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Obj = {};
  private want: "many" | "single" | "maybe" = "many";
  private ord: { col: string; asc: boolean } | null = null;
  private lim = Infinity;
  constructor(private db: FakeDb, private table: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord = { col, asc: o?.ascending !== false }; return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Obj) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Obj) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = (r: Row) => JSON.parse(JSON.stringify(r)) as Row;
    if (this.op === "insert") {
      if (t.some((r) => r.id === this.payload.id)) return { data: null, error: { code: "23505", message: "duplicate key" } };
      this.db.clock += 1; // every insert a millisecond later: created_at orders them
      const row = { provider_job_id: null, image_urls: null, error: null, completed_at: null, archived_at: null, character_id: null,
        created_at: new Date(this.db.clock).toISOString(), ...this.payload };
      t.push(row);
      this.db.writes.push({ table: this.table, op: "insert", matched: 1 });
      return { data: this.want === "many" ? [clone(row)] : clone(row), error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      if (this.db.failUpdate(this.payload)) return { data: null, error: { message: "stub: the database said no" } };
      for (const r of hit) Object.assign(r, JSON.parse(JSON.stringify(this.payload)));
      this.db.writes.push({ table: this.table, op: "update", patch: this.payload, matched: hit.length });
      return { data: hit.map(clone), error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      this.db.writes.push({ table: this.table, op: "delete", matched: hit.length });
      return { data: hit.map(clone), error: null };
    }
    let out = hit.map(clone);
    if (this.ord) {
      const { col, asc } = this.ord;
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    out = out.slice(0, this.lim);
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}
/** a key row as atlasKeyStore stores it (v1:base64(iv|tag|ct), AES-256-GCM on sha256(ATLAS_KEY_SECRET)) */
function keyRow(userId: string, id: string, plain: string, active = true): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id, user_id: userId, provider: "atlas", name: "Test key", key_last4: plain.slice(-4), active, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const asAdmin = (db: FakeDb) => db as unknown as Parameters<typeof settleWanGeneration>[0];

// ── E. settle ─────────────────────────────────────────────────────────────────
{
  const mk = (over: Obj = {}) => ({
    id: "55555555-5555-4555-8555-555555555555", user_id: UID, provider_job_id: "atlas:pE", status: "processing",
    r2_prefix: `generations/${UID}/55555555-5555-4555-8555-555555555555`, created_at: new Date(Date.now() - 60_000).toISOString(),
    params: { upscale: { resolution: "720p", fps: 60, sourceUrl: `${S}/uploads/${UID}/a.mp4` }, atlasKey: { id: KEY_ID, name: "Test key", last4: "abcd" } },
    ...over,
  });

  // webhook + poll racing on a failed prediction: both settle, ONE write lands, one stamp
  {
    const db = new FakeDb();
    const row = mk();
    db.tables.generations.push({ ...row });
    stub = () => undefined;
    const pred = { state: "failed" as const, error: "SourceFileError: task error" };
    const [a, b] = await Promise.all([
      settleWanGeneration(asAdmin(db), row as Any, pred, { source: "webhook" }),
      settleWanGeneration(asAdmin(db), row as Any, pred, { source: "reconcile" }),
    ]);
    const upd = db.writes.filter((w) => w.op === "update");
    const g = db.tables.generations[0] as Any;
    check("E race: both answer failed, exactly one write matched, one stamp", a === "failed" && b === "failed" &&
      upd.length === 2 && upd.filter((w) => w.matched === 1).length === 1 && g.status === "failed" && g.params.settledBy === "webhook",
      JSON.stringify({ a, b, upd: upd.map((w) => w.matched), by: g.params?.settledBy }));
  }
  // Atlas's output URL expired (24 h) at mirror time: the fetch answers 403 — young row waits, old row fails with words
  {
    stub = (url) => (url === "https://atlas-media.example/expired.mp4" ? new Response("expired", { status: 403 }) : undefined);
    const pred = { state: "done" as const, url: "https://atlas-media.example/expired.mp4", nsfw: false };
    const db = new FakeDb();
    const young = mk();
    db.tables.generations.push({ ...young });
    const r1 = await settleWanGeneration(asAdmin(db), young as Any, pred, { source: "webhook" });
    check("E expired URL, young row → inflight, nothing written", r1 === "inflight" && db.writes.length === 0);
    const db2 = new FakeDb();
    const old = mk({ created_at: new Date(Date.now() - 3 * 3600_000).toISOString() });
    db2.tables.generations.push({ ...old });
    const r2 = await settleWanGeneration(asAdmin(db2), old as Any, pred, { source: "reconcile" });
    const g = db2.tables.generations[0] as Any;
    check("E expired URL, 3 h old → failed \"could not be saved\" (no retry forever)", r2 === "failed" &&
      /finished at Atlas but could not be saved \(fetch 403\); prediction pE/.test(g.error), g.error);
  }
  // a dead key mid-flight: the key it ran on deleted and no other key → the row waits, never fails for it
  {
    const db = new FakeDb();
    const row = mk();
    db.tables.generations.push({ ...row });
    calls.length = 0;
    stub = () => undefined;
    const r = await settleWanGeneration(asAdmin(db), row as Any, undefined, { source: "reconcile" });
    check("E no key left → inflight, no Atlas call, nothing written", r === "inflight" && calls.length === 0 && db.writes.length === 0);
  }
  // the key present, Atlas answers the failed task with HTTP 400 → the row fails NOW with Atlas's reason
  {
    const db = new FakeDb();
    const row = mk();
    db.tables.generations.push({ ...row });
    db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-live-abcd"));
    calls.length = 0;
    stub = (url) => (url === PRED_URL + "pE" ? json(400, { code: 400, message: "x", data: { status: "failed", error: "SourceFileError: task error" } }) : undefined);
    const r = await settleWanGeneration(asAdmin(db), row as Any, undefined, { source: "reconcile" });
    const g = db.tables.generations[0] as Any;
    check("E poll on the key it ran on; a 400 failed task → failed with Atlas's words", r === "failed" && g.error === "SourceFileError: task error" &&
      calls[0]?.headers.authorization === "Bearer stub-key-live-abcd", JSON.stringify({ r, e: g.error }));
  }
  // a key revoked at Atlas (401 on the poll): young → waits; past 2 h → fails with words
  {
    stub = (url) => (url === PRED_URL + "pE" ? json(401, { code: 401 }) : undefined);
    const db = new FakeDb();
    const row = mk();
    db.tables.generations.push({ ...row });
    db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-revoked"));
    const r1 = await settleWanGeneration(asAdmin(db), row as Any, undefined, { source: "reconcile" });
    const db2 = new FakeDb();
    const old = mk({ created_at: new Date(Date.now() - 3 * 3600_000).toISOString() });
    db2.tables.generations.push({ ...old });
    db2.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-revoked"));
    const r2 = await settleWanGeneration(asAdmin(db2), old as Any, undefined, { source: "reconcile" });
    check("E key revoked at Atlas: young → inflight; 3 h → failed \"could not report\"", r1 === "inflight" && r2 === "failed" &&
      /Atlas could not report on prediction pE: atlas \/prediction 401/.test((db2.tables.generations[0] as Any).error));
  }
  // an upscale row the function died on before Atlas (no prediction id), 20 min old → the orphan rule fails it
  {
    const db = new FakeDb();
    const row = mk({ provider_job_id: null, status: "pending", created_at: new Date(Date.now() - 20 * 60_000).toISOString() });
    db.tables.generations.push({ ...row });
    const r = await settleWanGeneration(asAdmin(db), row as Any, undefined, { source: "reconcile" });
    check("E orphan upscale (20 min, no prediction) → failed with the orphan words", r === "failed" &&
      /before the job reached Atlas/.test((db.tables.generations[0] as Any).error));
  }
}

// ── F. start ──────────────────────────────────────────────────────────────────
{
  const tmp = mkdtempSync(join(tmpdir(), "upscale-golden-"));
  const ff = (args: string[]) => execFileSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
  ff(["-f", "lavfi", "-i", "testsrc=size=64x114:rate=10", "-t", "2", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "clip.mp4")]);
  ff(["-f", "lavfi", "-i", "testsrc=size=32x58:rate=1", "-t", "61", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", join(tmp, "long.mp4")]);
  ff(["-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "aac", join(tmp, "audio.mp4")]);
  const files: Record<string, Buffer> = {
    [`${S}/uploads/${UID}/clip.mp4`]: readFileSync(join(tmp, "clip.mp4")),
    [`${S}/uploads/${UID}/long.mp4`]: readFileSync(join(tmp, "long.mp4")),
    [`${S}/uploads/${UID}/audio.mp4`]: readFileSync(join(tmp, "audio.mp4")),
    [`${S}/uploads/${UID}/picture.mp4`]: readFileSync(fileURLToPath(new URL("./fixtures/upscale/byteplus_720p.json", import.meta.url))),
    [`${S}/characters/${UID}/${OTHER}/videos/66666666-6666-4666-8666-666666666666/output_0.mp4`]: readFileSync(join(tmp, "clip.mp4")),
  };
  rmSync(tmp, { recursive: true, force: true });
  const SRC_ID = "66666666-6666-4666-8666-666666666666";
  let submits: Obj[] = [];
  let genAnswer: () => Response = () => json(200, { data: { id: `pred-${submits.length}` } });
  stub = (url, init) => {
    if (url === GEN_URL) {
      submits.push(JSON.parse(String(init?.body)));
      return genAnswer();
    }
    const f = files[url];
    if (f) return new Response(new Uint8Array(f), { status: 200, headers: { "content-type": "video/mp4", "content-length": String(f.length) } });
    if (url.startsWith(S + "/")) return new Response("missing", { status: 404 });
    return undefined;
  };
  const fresh = (withKey = true) => {
    const db = new FakeDb();
    if (withKey) db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-start-1234"));
    db.tables.generations.push(
      { id: SRC_ID, user_id: UID, status: "completed", mode: "video", image_urls: [`${S}/characters/${UID}/${OTHER}/videos/${SRC_ID}/output_0.mp4`],
        character_id: OTHER, archived_at: null, created_at: "2026-09-30T10:00:00Z", params: { wan: true } },
      { id: "77777777-7777-4777-8777-777777777777", user_id: UID, status: "completed", mode: "swap", image_urls: [`${S}/characters/${UID}/${OTHER}/swaps/x/output_0.png`], character_id: OTHER, archived_at: null, created_at: "2026-09-30T10:00:00Z", params: {} },
      { id: "88888888-8888-4888-8888-888888888888", user_id: UID, status: "failed", mode: "video", image_urls: null, character_id: null, archived_at: null, created_at: "2026-09-30T10:00:00Z", params: {} },
      { id: "88888888-8888-4888-8888-888888888889", user_id: UID, status: "processing", mode: "video", image_urls: null, character_id: null, archived_at: null, created_at: "2026-09-30T10:00:00Z", params: {} },
      { id: "88888888-8888-4888-8888-88888888888a", user_id: UID, status: "completed", mode: "video", image_urls: [`${S}/generations/${UID}/a/output_0.mp4`], character_id: null, archived_at: "2026-09-30T11:00:00Z", created_at: "2026-09-30T10:00:00Z", params: {} },
      { id: "88888888-8888-4888-8888-88888888888b", user_id: OTHER, status: "completed", mode: "video", image_urls: [`${S}/generations/${OTHER}/b/output_0.mp4`], character_id: null, archived_at: null, created_at: "2026-09-30T10:00:00Z", params: {} },
    );
    return db;
  };
  const start = (db: FakeDb, body: Obj) => {
    const read = up.readUpscaleBody(body);
    if (!read.ok) throw new Error(read.error);
    return up.startUpscaleJob(asAdmin(db), UID, { body: read.body });
  };
  const upscales = (db: FakeDb) => db.tables.generations.filter((r) => r.mode === "upscale") as Any[];

  // happy path — an uploaded clip
  {
    const db = fresh();
    submits = [];
    const CARD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const U = `${S}/uploads/${UID}/clip.mp4`;
    const r = await start(db, { id: CARD, url: U, resolution: "720p" });
    const g = upscales(db)[0];
    check("F url: ok, the card's id, the prediction stamped", r.ok && r.generationId === CARD && r.jobRef === "atlas:pred-1" &&
      g?.provider_job_id === "atlas:pred-1" && g.status === "processing", JSON.stringify(r));
    check("F url: the row as the contract says", g && g.mode === "upscale" && g.model === "byteplus/video/upscaler" && g.prompt === "" &&
      g.endpoint === "atlas" && g.atlas_key_id === KEY_ID && g.character_id === null && g.r2_prefix === `generations/${UID}/${CARD}` &&
      eq(g.params.upscale, { engine: "byteplus", toolVersion: "standard", resolution: "720p", fps: 60, bitrate: "high", scene: "common",
        sourceId: null, sourceUrl: U, sourceSeconds: 2, usdPerSecond: 0.003 }) &&
      g.params.atlasUsd === 0.006 && eq(g.params.atlasKey, { id: KEY_ID, name: "Test key", last4: "1234" }) && g.params.creditCost === 0 &&
      g.params.width === 720 && g.params.height === 1282, JSON.stringify(g));
    check("F url: ONE submit, exactly the golden body for this video", submits.length === 1 && eq(submits[0], upscaleRequestBody(U, "720p")), JSON.stringify(submits));
    check("F url: the answer's job is the feed's (kind video, upscale, generating)", r.ok && r.job.kind === "video" && r.job.upscale?.resolution === "720p" &&
      r.job.status === "generating" && r.job.dbId === CARD && r.job.jobRef === "atlas:pred-1" && r.usd === 0.006 && r.seconds === 2);
  }
  // happy path — a finished video of a character's
  {
    const db = fresh();
    submits = [];
    const r = await start(db, { sourceId: SRC_ID, resolution: "1080p" });
    const g = upscales(db)[0];
    const srcUrl = `${S}/characters/${UID}/${OTHER}/videos/${SRC_ID}/output_0.mp4`;
    check("F sourceId: the character carried, its videos folder, the source named", r.ok && g.character_id === OTHER &&
      g.r2_prefix === `characters/${UID}/${OTHER}/videos/${g.id}` && g.params.characterId === OTHER && g.params.upscale.sourceId === SRC_ID &&
      g.params.upscale.sourceUrl === srcUrl && eq(submits[0], upscaleRequestBody(srcUrl, "1080p")), JSON.stringify(g));
    check("F sourceId: the source row untouched", eq((db.tables.generations.find((x) => x.id === SRC_ID) as Any).params, { wan: true }));
  }
  // refusals — nothing written, nothing sent
  const refusal = async (name: string, body: Obj, status: number, words: RegExp, db = fresh()) => {
    submits = [];
    const before = JSON.stringify(db.tables.generations);
    const r = await start(db, body);
    check(`F refuses ${name} → ${status}`, !r.ok && r.status === status && words.test(r.error) && submits.length === 0 &&
      JSON.stringify(db.tables.generations) === before, JSON.stringify(r));
  };
  await refusal("an image result (a swap row)", { sourceId: "77777777-7777-4777-8777-777777777777", resolution: "720p" }, 400, /isn't a video/);
  await refusal("a failed row", { sourceId: "88888888-8888-4888-8888-888888888888", resolution: "720p" }, 400, /failed/);
  await refusal("a row still running", { sourceId: "88888888-8888-4888-8888-888888888889", resolution: "720p" }, 400, /hasn't finished/);
  await refusal("an archived row", { sourceId: "88888888-8888-4888-8888-88888888888a", resolution: "720p" }, 404, /not found/);
  await refusal("another user's row", { sourceId: "88888888-8888-4888-8888-88888888888b", resolution: "720p" }, 404, /not found/);
  await refusal("an unknown id", { sourceId: "12345678-1234-4234-8234-123456789012", resolution: "720p" }, 404, /not found/);
  await refusal("another user's upload", { url: `${S}/uploads/${OTHER}/clip.mp4`, resolution: "720p" }, 400, /your own files/);
  await refusal("a file that is not there", { url: `${S}/uploads/${UID}/gone.mp4`, resolution: "720p" }, 400, /could not be fetched \(HTTP 404\)/);
  await refusal("a file that is not a video", { url: `${S}/uploads/${UID}/picture.mp4`, resolution: "720p" }, 400, /MP4, MOV or WebM/);
  await refusal("sound only", { url: `${S}/uploads/${UID}/audio.mp4`, resolution: "720p" }, 400, /no picture track/);
  await refusal("61 s", { url: `${S}/uploads/${UID}/long.mp4`, resolution: "720p" }, 400, /61\.0 s\. Upscale takes at most 60 s/);
  await refusal("no Atlas key", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" }, 428, /^no_atlas_key$/, fresh(false));
  // OF1 (2026-11-05): a generation MOVED into the account keeps its former account's id in its output's key — the source check
  // takes the account's owner-id set (resolveUpscaleSource's 4th parameter; startUpscaleJob's input.ownerIds); the row read
  // stays the account's
  {
    const MOVED = "99999999-9999-4999-8999-999999999999";
    const movedUrl = `${S}/generations/${OTHER}/${MOVED}/output_0.mp4`;
    const db = fresh();
    db.tables.generations.push({ id: MOVED, user_id: UID, status: "completed", mode: "video", image_urls: [movedUrl], character_id: null, archived_at: null,
      created_at: "2026-09-30T10:00:00Z", params: {} });
    const body = { resolution: "720p" as const, sourceId: MOVED };
    const withSet = await up.resolveUpscaleSource(asAdmin(db), UID, body, [UID, OTHER]);
    const without = await up.resolveUpscaleSource(asAdmin(db), UID, body);
    const theirs = await up.resolveUpscaleSource(asAdmin(db), UID, { resolution: "720p", sourceId: "88888888-8888-4888-8888-88888888888b" }, [UID, OTHER]);
    check("F OF1 resolveUpscaleSource: a moved generation (its video under the former id) → ok with the set; without it → 400 notOwn; another account's ROW stays 404 whatever the set",
      withSet.ok && withSet.source.sourceUrl === movedUrl && withSet.source.sourceId === MOVED &&
        !without.ok && without.status === 400 && without.error === up.UPSCALE_WORDS.notOwn && !theirs.ok && theirs.status === 404, JSON.stringify({ withSet, without, theirs }));
    const byUrl = await up.resolveUpscaleSource(asAdmin(db), UID, { resolution: "720p", url: `${S}/uploads/${OTHER}/clip.mp4` }, [UID, OTHER]);
    check("F OF1 resolveUpscaleSource: a url under a set member's id → ok", byUrl.ok && byUrl.source.sourceUrl === `${S}/uploads/${OTHER}/clip.mp4`, JSON.stringify(byUrl));
    submits = [];
    const before = JSON.stringify(db.tables.generations);
    const narrow = await up.startUpscaleJob(asAdmin(db), UID, { body });
    const wide = await up.startUpscaleJob(asAdmin(db), UID, { body, ownerIds: [UID, OTHER] });
    check("F OF1 startUpscaleJob: input.ownerIds reaches the source check — without it the moved source is refused (400 notOwn, nothing written); with it the check passes (the fake storage then answers 404 for the file — never the own-file words)",
      !narrow.ok && narrow.status === 400 && narrow.error === up.UPSCALE_WORDS.notOwn && !wide.ok && wide.error !== up.UPSCALE_WORDS.notOwn &&
        /could not be fetched \(HTTP 404\)/.test(wide.error) && submits.length === 0 && JSON.stringify(db.tables.generations) === before, JSON.stringify({ narrow, wide }));
  }
  // the same upscale already in flight → 409 before the key, the download or any write
  {
    const db = fresh();
    const U = `${S}/uploads/${UID}/clip.mp4`;
    db.tables.generations.push({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", user_id: UID, status: "processing", mode: "upscale", provider_job_id: "atlas:x",
      created_at: new Date(Date.now() - 60_000).toISOString(), archived_at: "2026-09-30T11:59:00Z", params: { upscale: { sourceUrl: U, resolution: "720p" } } });
    calls.length = 0;
    await refusal("the same upscale in flight (even archived)", { url: U, resolution: "720p" }, 409, /already being upscaled to 720p/, db);
    check("F in flight: refused before the download", !calls.some((c) => c.url === U));
    submits = [];
    const other = await start(db, { url: U, resolution: "1080p" });
    check("F in flight at 720p does not block 1080p", other.ok && submits.length === 1);
  }
  // two identical clicks racing: both pass the pre-check, exactly one reaches Atlas, the other's row is gone
  {
    const db = fresh();
    submits = [];
    const U = `${S}/uploads/${UID}/clip.mp4`;
    const [a, b] = await Promise.all([
      start(db, { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", url: U, resolution: "720p" }),
      start(db, { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", url: U, resolution: "720p" }),
    ]);
    const winners = [a, b].filter((r) => r.ok);
    const losers = [a, b].filter((r) => !r.ok) as Extract<typeof a, { ok: false }>[];
    const rows = upscales(db);
    const won = winners[0] as Extract<typeof a, { ok: true }> | undefined;
    check("F race: one ok, one 409, ONE submit, one row left (the winner's)", winners.length === 1 && losers.length === 1 && losers[0].status === 409 &&
      /already being upscaled/.test(losers[0].error) && submits.length === 1 && rows.length === 1 && rows[0].id === won?.generationId &&
      db.writes.some((w) => w.op === "delete" && w.matched === 1), JSON.stringify({ a, b, rows: rows.map((r) => r.id), submits: submits.length }));
  }
  // a replayed POST (the same card id): the first owns the row
  {
    const db = fresh();
    submits = [];
    const CARD = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    await start(db, { id: CARD, url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" });
    const again = await start(db, { id: CARD, url: `${S}/uploads/${UID}/clip.mp4`, resolution: "1080p" });
    check("F replayed id → 409, nothing written, one submit", !again.ok && again.status === 409 && /already sent/.test(again.error) &&
      submits.length === 1 && upscales(db).length === 1 && upscales(db)[0].params.upscale.resolution === "720p");
  }
  // a key Atlas refuses at the submit: the row fails with words, 502 names it
  {
    const db = fresh();
    submits = [];
    genAnswer = () => json(401, { code: 401, message: "invalid api key" });
    const r = await start(db, { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" });
    genAnswer = () => json(200, { data: { id: `pred-${submits.length}` } });
    const g = upscales(db)[0];
    check("F dead key at the submit → 502, the row failed \"The key … was refused\"", !r.ok && r.status === 502 && r.generationId === g?.id &&
      g.status === "failed" && /^The key "Test key" was refused \(HTTP 401\)/.test(g.error) && submits.length === 1, JSON.stringify(r));
  }
  // the submit went through but the stamp cannot be written: the row is left alone, 500 names the prediction
  {
    const db = fresh();
    submits = [];
    db.failUpdate = (p) => "provider_job_id" in p;
    const r = await start(db, { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" });
    const g = upscales(db)[0];
    check("F stamp fails twice → 500 naming the prediction, row NOT failed", !r.ok && r.status === 500 && /prediction pred-1/.test(r.error) &&
      g.status === "pending" && db.writes.filter((w) => w.op === "update").length === 0, JSON.stringify(r));
  }
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("FAILED:\n  " + fails.join("\n  "));
  process.exit(1);
}
