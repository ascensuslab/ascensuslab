// Video mirror golden (NE-5, OP5a 2026-12-07) — offline, free: no provider, no R2, no Supabase. A finished provider video
// is SAVED even when the buffered (faststart) copy cannot be made. The settle is driven exactly as the Atlas webhook
// drives it (settleWanGeneration with the finished prediction in hand); the bucket is a fake (r2Client().send
// replaced, models-run-golden's), a local http server plays the provider's output URLs, the database is a stub that
// records the terminal write. The buffered copy's time limit is shortened (videoMirrorLimits) when the helper exists,
// so the stall case runs in milliseconds; on a tree without it (main before NE-5) the stall costs its 45 s.
//   H  healthy small file with Content-Length: completed, stored faststart (the remux — unchanged from before NE-5)
//   N  no Content-Length: completed, the provider's bytes stored as they are (streamed, never buffered whole)
//   S  the body stalls mid-download: completed in the SAME attempt with the provider's bytes, not left in flight
//   P  the buffered put throws: completed in the same attempt with the provider's bytes
//   F  the provider answers 404 / 500: in flight as before, nothing stored, no database write
//   R  a model run (settleRun) whose body stalls: completed, output_0.mp4 = the provider's bytes, params.run.outputs
//   B  the provider stalls on EVERY request: the copy stops at the call's budget (mirrorBudgetMs) and throws into the
//      settle's catch — the row stays in flight (nothing stored); a row past 2 h fails with the words; the streamed
//      copy's own stall (no Content-Length) is cut by the budget too
//   W  the worker's poll (tick.ts serviceRun) gives a copy its own time (pollMirrorBudget: ≥ 25 s, ≤ 105 s): a slow
//      download that the smallest default cuts is saved with the poll's budget (scaled: 1 s default vs 4 s)
//   npx tsx scripts/video-mirror-golden.mts     exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
process.env.R2_BUCKET = "golden-bucket";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}

// ── a real mp4 whose moov sits at the END (what the remux changes), made once with ffmpeg ──
const tmp = mkdtempSync(join(tmpdir(), "video-mirror-golden-"));
const late = join(tmp, "late.mp4");
execFileSync(ffmpegPath as string, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=180x320:rate=10", "-t", "2",
  "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", late]);
const LATE = readFileSync(late);
rmSync(tmp, { recursive: true, force: true });

// ── the fake bucket ──
type Stored = { body: Buffer; type?: string };
const bucket = new Map<string, Stored>();
const failPutOnce = new Set<string>(); // keys whose next PutObject throws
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
const { r2Client } = await import("@/lib/r2");
(r2Client() as Any).send = async (command: Any) => {
  const cmd: string = command.constructor.name;
  const input = command.input as Record<string, unknown>;
  const key = typeof input.Key === "string" ? input.Key : "";
  if (cmd === "HeadObjectCommand") {
    const o = bucket.get(key);
    if (!o) throw Object.assign(new Error("NotFound"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });
    return { ContentLength: o.body.length, ContentType: o.type, $metadata: { httpStatusCode: 200 } };
  }
  if (cmd === "PutObjectCommand") {
    const body = await toBuffer(input.Body);
    if (failPutOnce.delete(key)) throw new Error("the storage refused the put (golden)");
    bucket.set(key, { body, type: input.ContentType as string });
    return { ETag: '"golden"', $metadata: { httpStatusCode: 200 } };
  }
  throw new Error(`fake bucket: unexpected ${cmd}`);
};

// ── the local server: the provider's output URLs (/__src/<mode>/<name>) and "our storage" (for the poster's read) ──
const gets = new Map<string, number>();
const open: ServerResponse[] = [];
const server = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0].slice(1);
  const n = (gets.get(path) ?? 0) + 1;
  gets.set(path, n);
  const [root, mode] = path.split("/");
  if (root === "__src") {
    if (mode === "e404") return void res.writeHead(404, { "content-type": "text/plain" }).end("gone");
    if (mode === "e500") return void res.writeHead(500, { "content-type": "text/plain" }).end("boom");
    if (mode === "nolen") {
      res.writeHead(200, { "content-type": "video/mp4" }); // chunked: no Content-Length
      res.write(LATE.subarray(0, 1000));
      res.end(LATE.subarray(1000));
      return;
    }
    if (mode === "stallall" || mode === "stallnolen") {
      res.writeHead(200, mode === "stallall" ? { "content-type": "video/mp4", "content-length": LATE.length } : { "content-type": "video/mp4" });
      res.write(LATE.subarray(0, 1000)); // …and never the rest, on every request
      open.push(res);
      return;
    }
    if (mode === "slow") {
      // the whole file in 8 pieces, 200 ms apart (≈ 1.6 s)
      res.writeHead(200, { "content-type": "video/mp4", "content-length": LATE.length });
      const step = Math.ceil(LATE.length / 8);
      let i = 0;
      const t = setInterval(() => {
        res.write(LATE.subarray(i * step, (i + 1) * step));
        if (++i >= 8) { clearInterval(t); res.end(); }
      }, 200);
      return;
    }
    if (mode === "stall" && n === 1) {
      res.writeHead(200, { "content-type": "video/mp4", "content-length": LATE.length });
      res.write(LATE.subarray(0, 1000)); // …and never the rest
      open.push(res);
      return;
    }
    res.writeHead(200, { "content-type": "video/mp4", "content-length": LATE.length });
    res.end(LATE);
    return;
  }
  const obj = bucket.get(path);
  if (!obj) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": obj.type ?? "application/octet-stream", "content-length": obj.body.length, "accept-ranges": "bytes" });
  res.end(req.method === "HEAD" ? undefined : obj.body);
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const LOCAL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.CLOUDFLARE_R2_PUBLIC_URL = LOCAL;

const faststart: Any = await import("@/lib/faststart");
const { hasFaststartMoov } = faststart;
if (faststart.videoMirrorLimits) faststart.videoMirrorLimits.bufferedMs = 400;
const { settleWanGeneration } = await import("@/lib/wanSettle");

// ── the database stub: records the terminal write ──
type Write = { values: Record<string, unknown> };
function adminStub(writes: Write[]): Any {
  const q = (values: Record<string, unknown>): Any => {
    const chain: Any = { eq: () => chain, in: () => chain, is: () => chain, then: (ok: Any, ko: Any) => { writes.push({ values }); return Promise.resolve({ error: null }).then(ok, ko); } };
    return chain;
  };
  return { from: () => ({ update: (v: Record<string, unknown>) => q(v) }) };
}

check("setup: the source mp4 has its moov at the end", hasFaststartMoov(LATE) === false);

async function settleWan(mode: string, id: string, o: { budgetMs?: number; ageMs?: number } = {}): Promise<{ out: string; writes: Write[]; key: string; ms: number }> {
  const writes: Write[] = [];
  const row = { id, user_id: "u1", provider_job_id: `atlas:${id}`, status: "processing", r2_prefix: `generations/u1/${id}`, created_at: new Date(Date.now() - (o.ageMs ?? 0)).toISOString(), params: { wan: true } };
  const t0 = Date.now();
  const out = await settleWanGeneration(adminStub(writes), row, { state: "done", url: `${LOCAL}/__src/${mode}/${id}.mp4`, nsfw: false }, { source: "webhook", ...(o.budgetMs ? { mirrorBudgetMs: o.budgetMs } : {}) } as Any);
  return { out, writes, key: `generations/u1/${id}/output_0.mp4`, ms: Date.now() - t0 };
}

// H
{
  const r = await settleWan("ok", "h1");
  const o = bucket.get(r.key);
  check("H healthy: completed", r.out === "completed", r.out);
  check("H healthy: stored faststart (the remux, as before)", !!o && hasFaststartMoov(o.body) && o.type === "video/mp4");
  check("H healthy: one provider GET", gets.get("__src/ok/h1.mp4") === 1, gets.get("__src/ok/h1.mp4"));
  check("H healthy: the row points at our copy", (r.writes[0]?.values.image_urls as string[] | undefined)?.[0] === `${LOCAL}/${r.key}`);
}
// N
{
  const r = await settleWan("nolen", "n1");
  const o = bucket.get(r.key);
  check("N no Content-Length: completed", r.out === "completed", r.out);
  check("N no Content-Length: the provider's bytes, as they are", !!o && o.body.equals(LATE));
}
// S
{
  const r = await settleWan("stall", "s1");
  const o = bucket.get(r.key);
  check("S stalled body: completed in the same attempt (not in flight)", r.out === "completed", r.out);
  check("S stalled body: the provider's bytes", !!o && o.body.equals(LATE));
  check("S stalled body: one retry GET (2 in all)", gets.get("__src/stall/s1.mp4") === 2, gets.get("__src/stall/s1.mp4"));
  check("S stalled body: within the shortened limit (< 5 s)", r.ms < 5000, r.ms);
}
// P
{
  failPutOnce.add("generations/u1/p1/output_0.mp4");
  const r = await settleWan("ok", "p1");
  const o = bucket.get(r.key);
  check("P the buffered put throws: completed in the same attempt", r.out === "completed", r.out);
  check("P the buffered put throws: the provider's bytes", !!o && o.body.equals(LATE));
}
// F
for (const mode of ["e404", "e500"]) {
  const r = await settleWan(mode, `f-${mode}`);
  check(`F provider ${mode}: in flight as before`, r.out === "inflight", r.out);
  check(`F provider ${mode}: nothing stored, no write`, !bucket.has(r.key) && r.writes.length === 0);
}
// R
{
  const writes: Write[] = [];
  const id = "r1";
  const row = {
    id, user_id: "u1", provider_job_id: `atlas:${id}`, status: "processing", r2_prefix: `generations/u1/${id}`, created_at: new Date().toISOString(),
    params: { run: { model: "golden/video-model", kind: "video", endpoint: "generateVideo", inputs: {}, estimate: { usd: 0.1 } } },
  };
  const out = await settleWanGeneration(adminStub(writes), row, { state: "done", url: `${LOCAL}/__src/stall/${id}.mp4`, nsfw: false }, { source: "webhook" });
  const o = bucket.get(`generations/u1/${id}/output_0.mp4`);
  check("R model run, stalled body: completed", out === "completed", out);
  check("R model run, stalled body: output_0.mp4 = the provider's bytes", !!o && o.body.equals(LATE));
  const outputs = ((writes[0]?.values.params as Any)?.run?.outputs ?? []) as Any[];
  check("R model run: params.run.outputs names the copy", outputs.length === 1 && outputs[0].url === `${LOCAL}/generations/u1/${id}/output_0.mp4` && outputs[0].contentType === "video/mp4");
}

// B
{
  const r = await settleWan("stallall", "b1", { budgetMs: 900 });
  check("B every request stalls: in flight, within the budget (< 3 s)", r.out === "inflight" && r.ms < 3000, { out: r.out, ms: r.ms });
  check("B every request stalls: nothing stored, no write", !bucket.has(r.key) && r.writes.length === 0);
  check("B every request stalls: the buffered try + one streamed try (2 GETs)", gets.get("__src/stallall/b1.mp4") === 2, gets.get("__src/stallall/b1.mp4"));
  const old = await settleWan("stallall", "b2", { budgetMs: 900, ageMs: 3 * 3600_000 });
  const err = String(old.writes[0]?.values.error ?? "");
  check("B … a row past 2 h: failed with the words (the settle's catch ran)", old.out === "failed" && /finished at Atlas but could not be saved/.test(err) && old.ms < 3000, { out: old.out, err, ms: old.ms });
  const nl = await settleWan("stallnolen", "b3", { budgetMs: 900 });
  check("B a streamed copy (no Content-Length) that stalls: cut by the budget, in flight, nothing stored", nl.out === "inflight" && nl.ms < 3000 && !bucket.has(nl.key), { out: nl.out, ms: nl.ms });
}

// W
{
  const { pollMirrorBudget } = await import("@/lib/workflows/tick");
  check("W pollMirrorBudget: the poll's time, ≥ 25 s, ≤ 105 s", [pollMirrorBudget(90_000), pollMirrorBudget(5_000), pollMirrorBudget(200_000)].join() === "90000,25000,105000");
  const tick = readFileSync("src/lib/workflows/tick.ts", "utf8");
  check("W serviceRun passes it to the Atlas settle", /d\.settleWan\(admin, own, \{ source: "reconcile", mirrorBudgetMs: pollMirrorBudget\(deadline - d\.now\(\)\) \}\)/.test(tick));
  const keep = faststart.videoMirrorLimits.budgetMs;
  faststart.videoMirrorLimits.budgetMs = 1000; // the smallest default, scaled
  const cut = await settleWan("slow", "w1");
  faststart.videoMirrorLimits.budgetMs = keep;
  const saved = await settleWan("slow", "w2", { budgetMs: 4000 }); // the poll's own budget, scaled
  check("W a slow download: the smallest default cuts it (in flight) — the poll's budget saves it, the provider's bytes", cut.out === "inflight" && saved.out === "completed" && bucket.get(saved.key)?.body.equals(LATE) === true, { cut: cut.out, saved: saved.out, ms: saved.ms });
}

for (const r of open) r.destroy();
server.close();
if (fails.length) {
  console.log(`video-mirror golden: ${pass} passed, ${fails.length} FAILED`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`video-mirror golden: all ${pass} checks passed`);
process.exit(0);
