// Poster backfill (docs/INSTANT.md §3 "Backfill", 2026-10-06 — Daniel: "everything needs to be instant"): every
// video already in the bucket gets its still, <video key>.poster.jpg, so the grids never open an mp4 again.
//   npx tsx scripts/backfill-posters.mts --dry-run | --go [--concurrency 4] [--prefix characters/]
// Lists every key (ListObjectsV2, paginated; --prefix narrows it), takes the .mp4 / .webm / .mov ones, and knows
// which already have their still from the SAME listing (no HEAD per key). --dry-run prints what it would make and
// stops: it only reads. --go makes the missing ones through src/lib/posterServer.ts ensurePoster (which HEADs the
// poster key once more and lets ffmpeg read the video by its public URL), N at a time, and prints made / already
// there / failed (+ the failed keys) and the elapsed time. It only ever PUTs `<key>.poster.jpg`: a video is never
// deleted, overwritten or re-encoded (originals are sacred).
// Settings: reads .env.local itself and takes ONLY the R2 names (R2_ENDPOINT, CLOUDFLARE_R2_ACCESS_KEY_ID,
// CLOUDFLARE_R2_SECRET_ACCESS_KEY, R2_BUCKET, CLOUDFLARE_R2_PUBLIC_URL); a name already in the environment wins.
// Values are never printed. Fable runs --go before the deploy; scripts/poster-golden.mts drives the exported parts
// (the listing, the plan, the make step) against a fake bucket.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { parallel } from "@/lib/parallel";
import { POSTER_SUFFIX, posterKeyOf } from "@/lib/poster";
import { ensurePoster, ownVideoKey } from "@/lib/posterServer";
import { R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";

export const VIDEO_KEY_RE = /\.(mp4|webm|mov)$/i;
export const R2_NAMES = ["R2_ENDPOINT", "CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_SECRET_ACCESS_KEY", "R2_BUCKET", "CLOUDFLARE_R2_PUBLIC_URL"];

type Sender = { send(command: ListObjectsV2Command): Promise<{ Contents?: { Key?: string }[]; IsTruncated?: boolean; NextContinuationToken?: string }> };

/** Every key in the bucket under `prefix`, page by page (ListObjectsV2's continuation token). */
export async function listAllKeys(client: Sender, bucket: string, prefix?: string, pageSize?: number): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  for (let page = 0; page < 100_000; page++) {
    const out = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix || undefined, ContinuationToken: token, MaxKeys: pageSize }),
    );
    for (const o of out.Contents ?? []) if (o.Key) keys.push(o.Key);
    if (!out.IsTruncated || !out.NextContinuationToken) return keys;
    token = out.NextContinuationToken;
  }
  throw new Error("the listing never ended");
}

export type BackfillPlan = {
  /** every .mp4 / .webm / .mov key */
  videos: string[];
  /** videos whose <key>.poster.jpg is in the listing */
  have: string[];
  /** videos to make a still for */
  missing: string[];
  /** videos ensurePoster refuses (a key we would never write: odd characters, an empty or dot segment) */
  unsafe: string[];
};

/** The listing → which videos have their still, which miss it, which no still can be made for. Pure (reads only
 *  CLOUDFLARE_R2_PUBLIC_URL, as ownVideoKey does). */
export function planBackfill(keys: string[]): BackfillPlan {
  const posters = new Set(keys.filter((k) => k.endsWith(POSTER_SUFFIX)));
  const plan: BackfillPlan = { videos: [], have: [], missing: [], unsafe: [] };
  for (const k of keys) {
    if (!VIDEO_KEY_RE.test(k)) continue;
    plan.videos.push(k);
    if (posters.has(posterKeyOf(k))) plan.have.push(k);
    else if (ownVideoKey(`${R2_PUBLIC()}/${k}`) === null) plan.unsafe.push(k);
    else plan.missing.push(k);
  }
  return plan;
}

export type BackfillResult = { made: string[]; had: string[]; failed: string[] };

/** Make the missing stills, `concurrency` at a time (ensurePoster never throws: null = failed, logged). */
export async function makeMissing(missing: string[], concurrency: number, onProgress?: (done: number) => void): Promise<BackfillResult> {
  const r: BackfillResult = { made: [], had: [], failed: [] };
  let done = 0;
  await parallel(missing, concurrency, async (key) => {
    const p = await ensurePoster(`${R2_PUBLIC()}/${key}`);
    if (!p) r.failed.push(key);
    else (p.made ? r.made : r.had).push(key);
    onProgress?.(++done);
  });
  for (const list of [r.made, r.had, r.failed]) list.sort();
  return r;
}

/** KEY=VALUE lines → the R2 names only (quotes stripped; `export ` allowed; a name already set wins). → names loaded */
export function loadR2Env(text: string, env: Record<string, string | undefined> = process.env): string[] {
  const loaded: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !R2_NAMES.includes(m[1]) || env[m[1]]) continue;
    let v = m[2];
    if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) v = v.slice(1, -1);
    if (!v) continue;
    env[m[1]] = v;
    loaded.push(m[1]);
  }
  return loaded;
}

type Args = { mode: "dry-run" | "go"; concurrency: number; prefix: string };
function readArgs(argv: string[]): Args | string {
  let mode: Args["mode"] | null = null;
  let concurrency = 4;
  let prefix = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run" || a === "--go") {
      if (mode) return "give --dry-run OR --go, once";
      mode = a === "--go" ? "go" : "dry-run";
    } else if (a === "--concurrency") {
      concurrency = Number(argv[++i]);
      if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) return "--concurrency takes 1–16";
    } else if (a === "--prefix") {
      prefix = argv[++i] ?? "";
      if (!prefix || prefix.startsWith("/")) return "--prefix takes a key prefix (e.g. characters/)";
    } else return `unknown argument: ${a}`;
  }
  return mode ? { mode, concurrency, prefix } : "give --dry-run (list only) or --go (make the missing stills)";
}

const rootOf = (k: string): string => k.split("/")[0] ?? "";
function byRoot(keys: string[]): string {
  const n = new Map<string, number>();
  for (const k of keys) n.set(rootOf(k), (n.get(rootOf(k)) ?? 0) + 1);
  return [...n].sort().map(([r, c]) => `${r}/ ${c}`).join(" · ") || "—";
}
const row = (label: string, value: string | number) => console.log(`  ${label.padEnd(22)} ${value}`);

async function main(): Promise<number> {
  const args = readArgs(process.argv.slice(2));
  if (typeof args === "string") {
    console.error(`backfill-posters: ${args}\n  npx tsx scripts/backfill-posters.mts --dry-run | --go [--concurrency 4] [--prefix <key prefix>]`);
    return 2;
  }
  const envFile = resolve(fileURLToPath(new URL("..", import.meta.url)), ".env.local");
  const loaded = existsSync(envFile) ? loadR2Env(readFileSync(envFile, "utf8")) : [];
  const absent = R2_NAMES.filter((n) => !process.env[n] && n !== "R2_BUCKET" && n !== "CLOUDFLARE_R2_PUBLIC_URL");
  if (absent.length) {
    console.error(`backfill-posters: missing ${absent.join(", ")} (not in the environment nor in .env.local)`);
    return 2;
  }
  // names only — never a value (CLAUDE.md)
  console.log(`backfill-posters ${args.mode} · prefix ${args.prefix || "(all)"} · R2 names from .env.local: ${loaded.join(", ") || "none (the environment's)"}`);

  const t0 = Date.now();
  const keys = await listAllKeys(r2Client(), R2_BUCKET(), args.prefix);
  const plan = planBackfill(keys);
  const listed = ((Date.now() - t0) / 1000).toFixed(1);

  if (args.mode === "dry-run") {
    for (const k of plan.missing) console.log(`would make  ${posterKeyOf(k)}`);
    for (const k of plan.unsafe) console.log(`would skip  ${k}  (a key ensurePoster refuses)`);
  }
  let result: BackfillResult | null = null;
  if (args.mode === "go" && plan.missing.length) {
    const every = Math.max(1, Math.round(plan.missing.length / 20));
    result = await makeMissing(plan.missing, args.concurrency, (done) => {
      if (done % every === 0 || done === plan.missing.length) console.log(`  … ${done} / ${plan.missing.length}`);
    });
    for (const k of result.failed) console.log(`FAILED  ${k}`);
  }

  console.log("");
  row("objects listed", `${keys.length} (in ${listed} s)`);
  row("videos", `${plan.videos.length}  (${byRoot(plan.videos)})`);
  row("have a poster", plan.have.length);
  row(args.mode === "go" ? "missing" : "to make", `${plan.missing.length}  (${byRoot(plan.missing)})`);
  if (plan.unsafe.length) row("refused keys", plan.unsafe.length);
  if (result) {
    row("made", result.made.length);
    if (result.had.length) row("there already", result.had.length);
    row("failed", result.failed.length);
  }
  row("elapsed", `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return result && result.failed.length ? 1 : 0;
}

// run only as the script (the golden imports the parts above)
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`backfill-posters: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    },
  );
}
