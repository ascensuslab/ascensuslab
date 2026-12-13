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
//   C  (SP-W5 1b) the other page reads that sat in the maxDuration 30 function, which only a few POSTs share: Trending's
//      All content and Account types, the swap progress poll (Feed, History), one run (the Studio's open from a run,
//      the run view, the Playground). Their 30 dates from the Hobby plan's 10 s default; the Pro project's default is
//      300 s, so each one's own bound (the agency's 15 s timeout, RunPod's 10-15 s calls, the run's 10 s look) still
//      fits. No after(), no stream in any of them.
//   D  (SP-W5 2) the Trending Lightbox's two reads per reel opened, the making part (GET ?id=) and the price (a dry-run
//      POST), leave copy-run's maxDuration 300 function (Vercel bundles routes WITH a config by config, apart from the
//      rest) for config-free siblings: GET /api/trending/copy-run/context and POST /api/trending/copy-run/price (dry runs
//      only). The Queue (POST /api/trending/copy-run) keeps its 300. The price is no person's act: not logged (it was
//      logged as "Started a copy" on every Lightbox open: 77 rows in 7 days, 0 copies)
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

// ── C ──
{
  const PAGE_READS = [
    "src/app/api/trending/profiles/feed/route.ts",
    "src/app/api/trending/account-types/route.ts",
    "src/app/api/swap/status/route.ts",
    "src/app/api/workflows/runs/[id]/route.ts",
  ];
  check("C the other page reads set no route config of their own", PAGE_READS.map((f) => [f, configOf(f)]), PAGE_READS.map((f) => [f, []]));
  const src = (f: string) => readFileSync(f, "utf8");
  check("C their own bounds stay under the default limit: the agency 15 s, RunPod's calls ≤ 30 s, the run's look 10 s", [
    /const TIMEOUT_MS = 15_000;/.test(src("src/lib/trending/agency.ts")),
    ((ms) => ms.length >= 3 && ms.every((m) => Number(m[1]) <= 30))([...src("src/lib/runpod.ts").matchAll(/AbortSignal\.timeout\((\d+)_000\)/g)]),
    /export const RUN_NUDGE_MS = 10_000;/.test(src("src/app/api/workflows/_lib/handlers.ts")),
    PAGE_READS.every((f) => !/\bafter\(|ReadableStream/.test(src(f))),
  ], [true, true, true, true]);
}

// ── D ──
{
  const src = (f: string) => readFileSync(f, "utf8");
  const SIB = ["src/app/api/trending/copy-run/context/route.ts", "src/app/api/trending/copy-run/price/route.ts"];
  const has = (f: string) => { try { return src(f).length > 0; } catch { return false; } };
  check("D the Lightbox's copy reads: config-free siblings; the Queue's route keeps maxDuration 300", [
    SIB.map((f) => [f, has(f) ? configOf(f) : "missing"]), configOf("src/app/api/trending/copy-run/route.ts"),
  ], [SIB.map((f) => [f, []]), ["export const maxDuration = 300"]]);
  const data = src("src/components/trending/copy/useCopyData.ts");
  // CR1 REPIN (2026-12-12, Bartolic: "Remove it from the Lightbox"): the Copy button and sheet are gone, so the client
  // asks no price and queues nothing; the making part's read stays (the routes themselves are unchanged)
  check("D the Lightbox asks the making part at …/context?id= only; no price POST, no Queue from the client (CR1)", [
    /copy-run\/price/.test(data),
    /call<ReelContext>\(`\/api\/trending\/copy-run\/context\?id=\$\{encodeURIComponent\(id\)\}`\)/.test(data),
    /"\/api\/trending\/copy-run"/.test(data),
  ], [false, true, false]);
  const price = has(SIB[1]) ? src(SIB[1]) : "";
  const post = has("src/app/api/trending/copy-run/_lib/post.ts") ? src("src/app/api/trending/copy-run/_lib/post.ts") : "";
  const ctx = has(SIB[0]) ? src(SIB[0]) : "";
  const main = src("src/app/api/trending/copy-run/route.ts");
  // SP-W5 2b REPIN (2026-12-12, the audit's read): each route hands the user its own gate read to the handler
  check("D one code path: the price route = copyRunPOST with dryOnly (a body without dryRun → 400 before any work); the Queue's POST = copyRunPOST; both GETs = makingGET", [
    /return copyRunPOST\(req, user, \{ dryOnly: true \}\);/.test(price), /return copyRunPOST\(req, user\);/.test(main),
    /if \(dryOnly && !read\.req\.dryRun\) return NextResponse\.json\(\{ error: PRICE_ONLY \}, \{ status: 400 \}\);\s*try \{\s*if \(read\.req\.dryRun\) return NextResponse\.json\(await copyPrice\(user\.id, read\.req\)\);/.test(post),
    /return makingGET\(req, user\);/.test(ctx), /return makingGET\(req, user\);/.test(main),
  ], [true, true, true, true, true]);
  // SP-W5 2b (the audit's read: hardening E lists a route whose gate sits in a helper): every copy-run route method opens
  // with its own requireActiveUser and hands the user on; the two handlers take the user and never read the session
  const making = has("src/app/api/trending/copy-run/_lib/making.ts") ? src("src/app/api/trending/copy-run/_lib/making.ts") : "";
  const GATE = /export async function (GET|POST)\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;\n  return (makingGET|copyRunPOST)\(req, user[,)]/g;
  check("D the gate: each copy-run route's method opens with requireActiveUser and hands the user on; the handlers take it (SessionUser) and never call requireActiveUser", [
    [...ctx.matchAll(GATE)].map((m) => m[1]), [...price.matchAll(GATE)].map((m) => m[1]), [...main.matchAll(GATE)].map((m) => m[1]),
    /\brequireActiveUser\(/.test(making), /\brequireActiveUser\(/.test(post),
    /export async function makingGET\(req: NextRequest, user: SessionUser\): Promise<NextResponse> \{/.test(making),
    /export async function copyRunPOST\(req: NextRequest, user: SessionUser, \{ dryOnly = false \}: \{ dryOnly\?: boolean \} = \{\}\): Promise<NextResponse> \{\n  const read = readCopyReq/.test(post),
  ], [["GET"], ["POST"], ["POST", "GET"], false, false, true, true]);
  const ev = await import("@/lib/accountEvents");
  const op = (path: string) => ev.appEventOf(`POST ${path}`, "00000000-0000-4000-8000-000000000001", null)?.action ?? null;
  check("D the price is not logged; the Queue still is", [op("/api/trending/copy-run/price"), op("/api/trending/copy-run")], [null, "POST /api/trending/copy-run"]);
}

console.log(`${pass}/${pass + fail} OK${fail ? ` — ${fail} failed` : ""}`);
process.exit(fail ? 1 : 0);
