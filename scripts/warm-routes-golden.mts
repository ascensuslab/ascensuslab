// SP-W5 1 golden (2026-12-12, wave 4 part B 1 — the Library got slower in walk 5: its Clean outfits read took 1.0–1.35 s).
// Vercel builds ONE function per route config (maxDuration, runtime, region, memory): a route that sets its own config
// sits in a function only the routes with the same config warm, and pays a cold start after a few quiet minutes. Measured
// on www (12-12): GET /api/wardrobe/clean-batch/active, then the only Library GET with maxDuration 60, answered in
// 1.33 s after 4 quiet minutes and 1.74 s after 7, against 0.3–0.4 s warm; its database part is ≈ 4 ms. What it pins:
//   A  the GETs the Library makes on arrival set no route config of their own (they share the project's default function
//      with the shell's reads): its list (GET /api/wardrobe), its Clean outfits in progress, the characters, the running
//      runs, All outfits' pairs
//   B  the Library's panel reads that route, and the route's after-answer save keeps its own 50 s budget (under the default
//      300 s limit)
//                                                              npx tsx scripts/warm-routes-golden.mts   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}\n    got  ${g}\n    want ${w}`);
  }
}

/** a route file's own config exports (Next's route segment config that changes the function) */
const configOf = (file: string): string[] => [...readFileSync(file, "utf8").matchAll(/^export const (maxDuration|runtime|preferredRegion|memory)\b[^;\n]*/gm)].map((m) => m[0]);

// ── A ──
const ARRIVAL = [
  "src/app/api/wardrobe/route.ts",
  "src/app/api/wardrobe/clean-batch/active/route.ts",
  "src/app/api/characters/route.ts",
  "src/app/api/workflows/runs/route.ts",
  "src/app/api/wardrobe/extracted-from/route.ts",
];
check("A the Library's arrival GETs set no route config of their own (one shared, warm function)", ARRIVAL.map((f) => [f, configOf(f)]), ARRIVAL.map((f) => [f, []]));

// ── B ──
{
  const panel = readFileSync("src/components/library/cleanBatch.tsx", "utf8");
  const route = readFileSync("src/app/api/wardrobe/clean-batch/active/route.ts", "utf8");
  check("B the panel reads GET /api/wardrobe/clean-batch/active; the save after the answer keeps its 50 s budget", [
    /const CLEAN_URL = "\/api\/wardrobe\/clean-batch";/.test(panel) && /fetch\(`\$\{CLEAN_URL\}\/active`, \{ cache: "no-store" \}\)/.test(panel),
    /after\(\(\) => saveDueCleanRuns\(admin, \{ accountId: user\.id, minAgeMs: 0, limit: 8, budgetMs: 50_000 \}\)/.test(route),
  ], [true, true]);
}

console.log(`${pass}/${pass + fail} OK${fail ? ` — ${fail} failed` : ""}`);
process.exit(fail ? 1 : 0);
