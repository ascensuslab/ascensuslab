// The one-time backfill of src/lib/models/added.json (PG1, 2026-11-29 — scripts/models-added-lib.mts says how a model is
// dated). Every snapshot id the store lacks: the earliest Last-Modified of its cover / schema / readme (HEAD only, ≈ 8
// models at a time); with no header, the day of the first commit whose catalog.snapshot.json lists it (git history) —
// except an id already in the very first snapshot (c65e044, 2026-10-06): its real day is unknown, so it gets none.
// A stored date is never changed. Read-only on the network, free, no key.
//   npm run models:added           fill the missing ids, print the counts
//   npm run models:added -- --dry  print only
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readAdded, stampNew, writeAdded } from "./models-added-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SNAP_PATH = "src/lib/models/catalog.snapshot.json";
const DRY = process.argv.includes("--dry");
const git = (...args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const idsOf = (json: string): string[] => (JSON.parse(json) as { models: { id: string }[] }).models.map((m) => m.id);

const models = (JSON.parse(git("show", `HEAD:${SNAP_PATH}`)) as { models: { id: string; coverUrl?: string | null; schemaUrl?: string | null; readmeUrl?: string | null }[] }).models;

// git first-seen, read only when a model has no header
let firstSeen: Map<string, string | null> | null = null;
function gitDay(id: string): string | null {
  if (!firstSeen) {
    firstSeen = new Map();
    const commits = git("log", "--reverse", "--format=%h %cs", "--", SNAP_PATH).trim().split("\n").map((l) => l.split(" "));
    commits.forEach(([sha, day], i) => {
      for (const x of idsOf(git("show", `${sha}:${SNAP_PATH}`))) if (!firstSeen!.has(x)) firstSeen!.set(x, i === 0 ? null : day);
    });
  }
  return firstSeen.get(id) ?? null;
}

const before = readAdded();
const { store, header, fallback, none } = await stampNew(models, before, { fallback: gitDay });
console.log(`models ${models.length} · already dated ${Object.keys(before).length} · by header ${header.length} · by git first-seen ${fallback.length} · no date ${none.length}`);
if (fallback.length) console.log(`git first-seen: ${fallback.map((id) => `${id} ${store[id]}`).join(", ")}`);
if (none.length) console.log(`no date: ${none.join(", ")}`);
if (!DRY) {
  writeAdded(store);
  console.log("→ src/lib/models/added.json");
}
