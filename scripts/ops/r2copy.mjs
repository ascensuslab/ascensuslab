// Phase 2 — the streaming bucket copy (old account → new account), resumable, verified.
// node r2copy.mjs <sourceBucket> <destBucket> [--prefix p] [--concurrency 12] [--verify-only]
// Reads .env.fable: R2_SOURCE_ENDPOINT/KEY_ID/SECRET (old account, read-only), CLOUDFLARE_ACCOUNT_ID + .env.local's R2 keys (new account).
// Ops: VERIFY (and, if ever needed, top up) a bucket-to-bucket copy over the S3 API — written for the switch's Phase 2 (2026-10-30).
// The bulk copy itself is Cloudflare's Super Slurper (dashboard, server-side); this script's `--verify-only` lists both buckets and
// reports every object missing or differing in size, per prefix (metadata only — no object data moves through the machine running it).
// Env: SRC_ENDPOINT SRC_KEY_ID SRC_SECRET (read-only on the source) · DST_ENDPOINT DST_KEY_ID DST_SECRET. Exit 1 on any difference.
import { S3Client, ListObjectsV2Command, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { appendFileSync } from "node:fs";
const E = process.env;
const [,, SRC_BUCKET, DST_BUCKET, ...rest] = process.argv;
const opt = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
const PREFIX = opt("--prefix", ""), CONC = Number(opt("--concurrency", "12")), VERIFY_ONLY = rest.includes("--verify-only");
if (!SRC_BUCKET || !DST_BUCKET) { console.error("usage: node r2copy.mjs <src> <dst> [--prefix p] [--concurrency n] [--verify-only]"); process.exit(2); }
for (const k of ["SRC_ENDPOINT", "SRC_KEY_ID", "SRC_SECRET", "DST_ENDPOINT", "DST_KEY_ID", "DST_SECRET"]) if (!E[k]) { console.error(`missing env ${k}`); process.exit(2); }
const src = new S3Client({ region: "auto", endpoint: E.SRC_ENDPOINT, credentials: { accessKeyId: E.SRC_KEY_ID, secretAccessKey: E.SRC_SECRET }, maxAttempts: 6 });
const dst = new S3Client({ region: "auto", endpoint: E.DST_ENDPOINT, credentials: { accessKeyId: E.DST_KEY_ID, secretAccessKey: E.DST_SECRET }, maxAttempts: 6 });
const LOG = E.R2COPY_LOG || "";
const log = (s) => { const line = `${new Date().toISOString()} ${s}`; console.log(line); if (LOG) appendFileSync(LOG, line + "\n"); };
let listed = 0, copied = 0, skipped = 0, failed = 0, bytesCopied = 0, srcBytes = 0; const failures = [];
const byPrefix = {}; // prefix → {n, bytes} of the source
async function head(client, bucket, key) { try { return await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key })); } catch (e) { if (e.$metadata?.httpStatusCode === 404 || e.name === "NotFound") return null; throw e; } }
async function copyOne(obj) {
  const key = obj.Key, size = obj.Size ?? 0;
  const have = await head(dst, DST_BUCKET, key);
  if (have && Number(have.ContentLength) === Number(size)) { skipped++; return; }
  if (VERIFY_ONLY) { failed++; failures.push(key); return; }
  const got = await src.send(new GetObjectCommand({ Bucket: SRC_BUCKET, Key: key }));
  const up = new Upload({ client: dst, params: { Bucket: DST_BUCKET, Key: key, Body: got.Body, ContentType: got.ContentType, CacheControl: got.CacheControl, ContentDisposition: got.ContentDisposition, Metadata: got.Metadata }, queueSize: 4, partSize: 64 * 1024 * 1024, leavePartsOnError: false });
  await up.done();
  copied++; bytesCopied += size;
}
async function worker(queue) { while (queue.length) { const o = queue.shift(); try { await copyOne(o); } catch (e) { failed++; failures.push(o.Key); log(`FAIL ${o.Key} ${e.name}: ${String(e.message).slice(0, 160)}`); } } }
const t0 = Date.now(); let token; let page = 0;
log(`start ${SRC_BUCKET} → ${DST_BUCKET} prefix='${PREFIX}' concurrency=${CONC} verifyOnly=${VERIFY_ONLY}`);
do {
  const r = await src.send(new ListObjectsV2Command({ Bucket: SRC_BUCKET, Prefix: PREFIX || undefined, ContinuationToken: token, MaxKeys: 1000 }));
  const items = r.Contents ?? []; listed += items.length; page++;
  for (const o of items) { const p = o.Key.split("/")[0] + "/"; byPrefix[p] ??= { n: 0, bytes: 0 }; byPrefix[p].n++; byPrefix[p].bytes += o.Size ?? 0; srcBytes += o.Size ?? 0; }
  const queue = [...items]; await Promise.all(Array.from({ length: Math.min(CONC, queue.length) }, () => worker(queue)));
  if (page % 5 === 0 || !r.IsTruncated) log(`page ${page}: listed ${listed} copied ${copied} skipped ${skipped} failed ${failed} · ${(bytesCopied / 1e9).toFixed(2)} GB copied of ${(srcBytes / 1e9).toFixed(2)} GB listed · ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  token = r.IsTruncated ? r.NextContinuationToken : undefined;
} while (token);
log(`DONE listed=${listed} copied=${copied} skipped=${skipped} failed=${failed} srcBytes=${srcBytes} copiedBytes=${bytesCopied} in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
for (const [p, v] of Object.entries(byPrefix).sort()) log(`  source ${p} ${v.n} objects ${(v.bytes / 1e9).toFixed(2)} GB`);
if (failures.length) { log(`failures (${failures.length}), first 20:`); failures.slice(0, 20).forEach((k) => log(`  - ${k}`)); process.exit(1); }
