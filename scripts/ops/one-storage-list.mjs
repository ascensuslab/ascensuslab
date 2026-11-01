// One storage (2026-11-01, docs/changes/2026-11-01-one-storage-review.md) — list an R2 prefix by sub-prefix: count + bytes.
// Read-only (ListObjectsV2). Fable's ops script; values come from the shell env, never printed.
//   node scripts/ops/one-storage-list.mjs --source [--prefix trends/] [--out file.json]
//       the agency bucket: AGENCY_R2_ENDPOINT (the account's jurisdiction S3 endpoint, no bucket), AGENCY_R2_ACCESS_KEY_ID,
//       AGENCY_R2_SECRET_ACCESS_KEY, bucket AGENCY_R2_BUCKET (default ascensus-storage)
//   node scripts/ops/one-storage-list.mjs --dest   [--prefix trends/] [--out file.json]
//       our bucket: R2_ENDPOINT, CLOUDFLARE_R2_ACCESS_KEY_ID, CLOUDFLARE_R2_SECRET_ACCESS_KEY, bucket R2_BUCKET (default ascensuslab)
//   node scripts/ops/one-storage-list.mjs --compare a.json b.json      (per sub-prefix: equal / differs)
// A sub-prefix = the first two segments under the prefix for trends/profiles/<slug>/, else the first (trends/media/).
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const prefix = flag("--prefix") ?? "trends/";
const out = flag("--out");

const sub = (key) => {
  const rest = key.slice(prefix.length).split("/");
  if (rest[0] === "profiles" && rest.length > 2) return `${prefix}profiles/${rest[1]}/`;
  return `${prefix}${rest[0]}/`;
};

async function list(kind) {
  const src = kind === "source";
  const endpoint = src ? process.env.AGENCY_R2_ENDPOINT : process.env.R2_ENDPOINT;
  const accessKeyId = src ? process.env.AGENCY_R2_ACCESS_KEY_ID : process.env.CLOUDFLARE_R2_ACCESS_KEY_ID;
  const secretAccessKey = src ? process.env.AGENCY_R2_SECRET_ACCESS_KEY : process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
  const Bucket = (src ? process.env.AGENCY_R2_BUCKET : process.env.R2_BUCKET) ?? (src ? "ascensus-storage" : "ascensuslab");
  for (const [n, v] of Object.entries({ endpoint, accessKeyId, secretAccessKey })) if (!v) { console.error(`missing ${src ? "AGENCY_" : ""}${n} in the env`); process.exit(2); }
  const s3 = new S3Client({ region: "auto", endpoint: endpoint.replace(/\/+$/, ""), credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true });
  const by = new Map();
  let token, pages = 0, count = 0, bytes = 0;
  const t0 = Date.now();
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token, MaxKeys: 1000 }));
    pages++;
    for (const o of r.Contents ?? []) {
      const k = sub(o.Key); const e = by.get(k) ?? { count: 0, bytes: 0 };
      e.count++; e.bytes += o.Size ?? 0; by.set(k, e); count++; bytes += o.Size ?? 0;
    }
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
    if (pages % 50 === 0) console.error(`… ${pages} pages, ${count} objects`);
  } while (token);
  const report = { kind, bucket: Bucket, prefix, at: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), pages, count, bytes, by: Object.fromEntries([...by.entries()].sort((a, b) => b[1].bytes - a[1].bytes)) };
  console.log(`${kind} ${Bucket}/${prefix}: ${count} objects, ${(bytes / 1e9).toFixed(2)} GB, ${Object.keys(report.by).length} sub-prefixes, ${pages} pages, ${report.seconds}s`);
  const top = Object.entries(report.by).slice(0, 8);
  for (const [k, v] of top) console.log(`  ${k}  ${v.count}  ${(v.bytes / 1e9).toFixed(3)} GB`);
  if (out) { writeFileSync(out, JSON.stringify(report, null, 1)); console.log(`report → ${out}`); }
}

function compare(a, b) {
  const A = JSON.parse(readFileSync(a, "utf8")), B = JSON.parse(readFileSync(b, "utf8"));
  const keys = new Set([...Object.keys(A.by), ...Object.keys(B.by)]);
  let equal = 0, differs = [];
  for (const k of keys) {
    const x = A.by[k] ?? { count: 0, bytes: 0 }, y = B.by[k] ?? { count: 0, bytes: 0 };
    if (x.count === y.count && x.bytes === y.bytes) equal++; else differs.push([k, x, y]);
  }
  console.log(`${A.kind} ${A.count} / ${(A.bytes / 1e9).toFixed(2)} GB  vs  ${B.kind} ${B.count} / ${(B.bytes / 1e9).toFixed(2)} GB — ${equal} sub-prefixes equal, ${differs.length} differ`);
  for (const [k, x, y] of differs.slice(0, 40)) console.log(`  ${k}  ${x.count}/${x.bytes}  vs  ${y.count}/${y.bytes}`);
  process.exit(differs.length ? 1 : 0);
}

if (args.includes("--compare")) compare(args[args.indexOf("--compare") + 1], args[args.indexOf("--compare") + 2]);
else if (args.includes("--source")) await list("source");
else if (args.includes("--dest")) await list("dest");
else { console.error("usage: --source | --dest [--prefix p] [--out f] | --compare a b"); process.exit(2); }
