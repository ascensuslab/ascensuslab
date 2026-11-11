// Put a character's turn into the app (reference slots — DECISIONS.md 7): the 60 no-background frames, cut by one common
// box, go up as WebP under her folder, and `characters.turn` records { base, frames, width, height }.
//   npx tsx scripts/references/import-turn.mts <App name> <folder with 00.png … 59.png> [--go]
// The frames are REAL frames of her spin video, evenly spaced in time (Daniel, 2026-11-11): never a mirrored or made one.
// Without --go it only lists. The frames are derived copies; the spin video and its cut-outs on disk are only read.
// Reads .env.local itself; values are never printed. Fable runs it.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const ROOT = resolve(import.meta.dirname, "../..");
const TEAM = "561c2781-1ac1-4914-8501-82ccb4669f37";
for (const line of readFileSync(resolve(ROOT, ".env.local"), "utf8").split("\n")) {
  const m = /^([A-Z0-9_]+)=([^#\n]*)/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "").split(/\s/)[0];
}
const [name, dir] = process.argv.slice(2);
const go = process.argv.includes("--go");
if (!name || !dir) { console.error("usage: import-turn.mts <App name> <frames folder> [--go]"); process.exit(2); }
const { putBytesToR2 } = await import("@/lib/r2");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: c } = await admin.from("characters").select("id, name, turn").eq("user_id", TEAM).ilike("name", name).maybeSingle();
if (!c) { console.error(`${name}: not found`); process.exit(1); }
const files = readdirSync(dir).filter((f) => /^\d\d\.png$/.test(f)).sort();
const frames = await Promise.all(files.map(async (f) => sharp(readFileSync(resolve(dir, f))).webp({ quality: 90, alphaQuality: 100, effort: 5 }).toBuffer()));
const meta = await sharp(readFileSync(resolve(dir, files[0]))).metadata();
const tag = createHash("sha256").update(Buffer.concat(frames)).digest("hex").slice(0, 10);
const prefix = `characters/${TEAM}/${c.id}/turn/${tag}`;
console.log(`${c.name} (${c.id.slice(0, 8)}): ${files.length} frames ${meta.width}×${meta.height}, ${(frames.reduce((n, b) => n + b.length, 0) / 1048576).toFixed(1)} MB → ${prefix}/NN.webp${go ? "" : "   (dry run)"}`);
if (!go) process.exit(0);
let base = "";
for (let i = 0; i < frames.length; i++) {
  const up = await putBytesToR2(`${prefix}/${String(i).padStart(2, "0")}.webp`, frames[i], "image/webp");
  base = up.url.replace(/\/\d\d\.webp$/, "");
}
const { error } = await admin.from("characters").update({ turn: { base, frames: frames.length, width: meta.width, height: meta.height } }).eq("id", c.id);
console.log(error ? "NOT saved: " + error.message : `turn saved: ${base}`);
process.exit(error ? 1 : 0);
