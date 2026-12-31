// CL1 (2026-12-31) — the shell's way to run src/lib/trending/shrinkRun.ts: the key list before the first run, and the
// first run itself (the daily one is the task trending-shrink). Counts only without --apply.
//   npm run trending:shrink -- --list keys.csv             every file it would make lighter: key, bytes now, bytes after
//   npm run trending:shrink -- --apply [--max 5000]        … done
//   … --keep-file more.txt    more posts to keep, one a line: post:instagram:<code>, or any address of one of their files
//   … --profile instagram_x   one profile only
// Settings: .env.local or the environment (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, the R2 names). Never printed.
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const envFile = resolve(fileURLToPath(new URL(".", import.meta.url)), "..", ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY");
const { shrinkOldTrends } = await import("@/lib/trending/shrinkRun");

const list = arg("--list");
const out = list ? createWriteStream(list) : null;
out?.write("key,bytes,small_bytes\n");
const keepFile = arg("--keep-file");
const profile = arg("--profile");
const max = Number(arg("--max"));
const res = await shrinkOldTrends(createClient(url, key, { auth: { persistSession: false } }), {
  dryRun: !process.argv.includes("--apply"),
  budgetMs: Infinity,
  ...(Number.isInteger(max) && max > 0 ? { maxFiles: max } : { maxFiles: Infinity }),
  ...(keepFile ? { keep: readFileSync(keepFile, "utf8").split("\n").map((l) => l.trim()).filter(Boolean) } : {}),
  ...(profile ? { profiles: [profile] } : {}),
  log: (line) => console.log(line),
  each: (j) => void out?.write(`${j.key},${j.bytes},${j.small ?? ""}\n`),
});
out?.end();
console.log(JSON.stringify({ ...res, errors: res.errors.slice(0, 20), errorCount: res.errors.length }, null, 1));
process.exit(res.errors.length ? 1 : 0);
