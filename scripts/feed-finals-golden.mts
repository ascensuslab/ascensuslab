// FG1 (2026-12-03) golden — only final generations in the Feed: which steps make a run's final outputs
// (src/lib/workflows/finalSteps.ts, Recipe.finals), the stamp's `final` read back (jobsView feedRunOf / isStepRow), and the
// Feed's cards (feedItems feedJobsOf: no step on the way, nothing below the floor). `npm run feed:finals-golden`.

import { RECIPES } from "@/lib/recipes";
import { getBuiltin } from "@/lib/workflows/builtins";
import { definition as reelDef } from "@/lib/reels/definition";
import { definition as swapDef } from "@/lib/characterSwap/definition";
import { definition as swapVideoDef } from "@/lib/characterSwap/videoDefinition";
import { definition as describeDef } from "@/lib/describeGenerate/definition";
import { definition as outfitCleanDef } from "@/lib/outfitClean/definition";
import { definition as rawSortDef } from "@/lib/rawSort/definition";
import { definition as krea2Def } from "@/lib/krea2/definition"; // K2 REPIN (2026-12-06 → 12-12): its outline beside its recipe
import { definition as qwen21Def } from "@/lib/qwen21/definition"; // Q21 (2026-12-14): the Qwen 2.1 engine's outline beside its recipe
// ET2 (2026-12-13): the Studio engines' outlines kept beside their recipes too (Voice, Motion control, Seedance creative)
import { voiceDefinition } from "@/lib/voiceEngine/model";
import { hwDefinition } from "@/lib/happywan/model";
import { scDefinition, scVideoDefinition } from "@/lib/seedanceCreative/model";
import { finalStepKeys, isFinalStep, isToolRun, makesRows } from "@/lib/workflows/finalSteps";
import { readWorkflowParams, type WorkflowDefinition } from "@/lib/workflows/types";
import { feedRunOf, isStepRow } from "@/components/feed/jobsView";
import { feedJobsOf } from "@/components/feed/feedItems";
import type { Job } from "@/lib/jobs";

let fail = 0;
let n = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  n++;
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};
const sorted = (s: Iterable<string>) => [...s].sort();

// ── the recipes' own lists: each names row-making steps of its outline, and every row-making recipe names one ──
for (const [slug, r] of Object.entries(RECIPES)) {
  if (slug === "one") {
    eq("one: no list (its one step, read from the definition)", r.finals, undefined);
    continue;
  }
  // the outlines kept beside their recipes (not in the built-ins' library)
  const own: Record<string, WorkflowDefinition> = {
    reel: reelDef, "character-swap": swapDef, "character-swap-video": swapVideoDef, "describe-generate": describeDef, "outfit-clean": outfitCleanDef, "raw-sort": rawSortDef, "krea2-i2i": krea2Def, "qwen21-swap": qwen21Def,
    "voice-engine": voiceDefinition, "happywan-swap": hwDefinition, "seedance-creative": scDefinition, "seedance-creative-video": scVideoDefinition,
  };
  const outline = own[slug] ?? getBuiltin(r.outline.slug);
  const makers = (outline?.steps ?? []).filter(makesRows).map((s) => s.key); // CM1: the media split writes rows too
  eq(`${slug}: a list`, Array.isArray(r.finals), true);
  eq(`${slug}: its finals are row-making steps of its outline`, (r.finals ?? []).filter((k) => !makers.includes(k)), []);
}
eq("the swaps: Seedream's takes only (not the depth map, not the mask)", RECIPES["character-swap"].finals, ["swaps"]);
eq("the video swap: the video only (not the picture swap, not the cut-out)", RECIPES["character-swap-video"].finals, ["video"]);
eq("the reel: the video only", RECIPES.reel.finals, ["video"]);
eq("SAM 3 cut-out on its own: a tool, never a generation", RECIPES["sam-cutout"].finals, []);
eq("Clean outfit (OC1): its two tries (the readers and the verdict make no row)", RECIPES["outfit-clean"].finals, ["first", "retry"]);
// CM1 (2026-12-12): the Carousel's outputs are the slides and the cut slides (one row per panel); the 4K grid is on the way
eq("the carousel: the slides and the cut slides (not the 4K grid)", RECIPES.carousel.finals, ["edit", "split"]);
eq("the carousel's outline read by the rule: the same two", sorted(finalStepKeys(getBuiltin("carousel")!)), ["edit", "split"]);
eq("makesRows: model · gpu · the media split — not another media op, not a script", [
  makesRows({ kind: "model" }), makesRows({ kind: "gpu" }), makesRows({ kind: "media", with: { op: "split" } }),
  makesRows({ kind: "media", with: { op: "frame" } }), makesRows({ kind: "media" }), makesRows({ kind: "script", with: { op: "split" } }),
], [true, true, true, false, false, false]);

// ── the backfill for the rows made before FG1 names the same lists (supabase/feed-2026-12/01-final-stamp.sql) ──
{
  const sql = (await import("node:fs")).readFileSync("supabase/feed-2026-12/01-final-stamp.sql", "utf8");
  // OC1 (2026-12-07): Clean outfit came after the backfill — its rows are stamped `final` when they are made, none to backfill
  // RS1 (2026-12-08): Raw sort likewise (a reader: no final rows)
  // K2 (2026-12-06): Krea 2 i2i likewise — its rows are stamped from Recipe.finals when they are made
  // ET2 (2026-12-13): the Studio engines of 12-12 / 12-13 likewise (Voice, Motion control, Seedance creative's two)
  // Q21 (2026-12-14): the Qwen 2.1 engine likewise
  const after = new Set(["outfit-clean", "raw-sort", "krea2-i2i", "qwen21-swap", "voice-engine", "happywan-swap", "seedance-creative", "seedance-creative-video"]);
  // CM1 (2026-12-12): the carousel's list changed after the backfill (its rows before CM1 keep the list of then: the
  // grid final; old runs are not backfilled) — the SQL names the list of then
  const then: Record<string, readonly string[]> = { carousel: ["edit", "grid"] };
  for (const [slug, r] of Object.entries(RECIPES)) {
    if (slug === "one" || after.has(slug)) continue;
    const fin = then[slug] ?? r.finals ?? [];
    const list = fin.length ? `array[${fin.map((k) => `'${k}'`).join(", ")}]` : "array[]::text[]";
    const line = `when '${slug}' then ${list}`;
    eq(`the backfill: ${line} (in both blocks)`, sql.split(line).length - 1, 2);
  }
}

// ── the definition's rule (runs no recipe names: the one-step runs) ──
const oneStep = { name: "t", version: 1, inputs: [], steps: [{ key: "slide", kind: "model", with: { model: "m", prompt: "p" } }], outputs: [{ key: "image", from: "$steps.slide.outputs.image" }] } as unknown as WorkflowDefinition;
eq("a one-step run: its one model step", sorted(finalStepKeys(oneStep)), ["slide"]);
const chain = {
  name: "t", version: 1, inputs: [],
  steps: [
    { key: "depth", kind: "model", with: { model: "d" } },
    { key: "room", kind: "media", with: { op: "room", depth: "$steps.depth.outputs.url" } },
    { key: "prompt", kind: "script", with: { code: "", room: "$steps.room.outputs.url" } },
    { key: "swap", kind: "model", with: { model: "s", images: ["$steps.room.outputs.url"], prompt: "$steps.prompt.outputs.text" } },
    { key: "cut", kind: "model", with: { model: "c", image: "$steps.swap.outputs.image" } },
    { key: "video", kind: "model", with: { model: "v", image: "$steps.cut.outputs.url" } },
  ],
  outputs: [{ key: "video", from: "$steps.video.outputs.video" }, { key: "cut", from: "$steps.cut.outputs.url" }, { key: "depth", from: "$steps.depth.outputs.url" }],
} as unknown as WorkflowDefinition;
eq("a chain: only the last maker — an output another maker is made from is a step on the way", sorted(finalStepKeys(chain)), ["video"]);
eq("through a script / a media op: still on the way", isFinalStep({ definition: chain }, "depth"), false);
eq("no outputs: every maker nothing reads", sorted(finalStepKeys({ ...chain, outputs: [] })), ["video"]);
eq("a key that is a prefix of another is its own ($steps.swap vs $steps.swaps)", sorted(finalStepKeys({
  name: "t", version: 1, inputs: [],
  steps: [{ key: "swap", kind: "model", with: {} }, { key: "swaps", kind: "model", with: { a: "$steps.swap.outputs.url" } }],
  outputs: [{ key: "o", from: "$steps.swaps.outputs.url" }],
} as unknown as WorkflowDefinition)), ["swaps"]);
const tool = { definition: oneStep, params: { studio: { v: 1, page: "helper", tool: "depth" } } };
eq("a Studio tool's try (Cut-out / Depth on its own): never final", [isToolRun(tool.params), isFinalStep(tool, "slide"), isFinalStep(tool, "slide", ["slide"])], [true, false, false]);
eq("a recipe's list wins over the definition", isFinalStep({ definition: chain }, "depth", ["depth"]), true);

// ── the stamp read back ──
const stamp = (final?: boolean) => ({ workflow: { runId: "R1", stepId: "s", key: "k", attempt: 1, ...(final === undefined ? {} : { final }) } });
eq("readWorkflowParams keeps final", [readWorkflowParams(stamp(false))?.final, readWorkflowParams(stamp(true))?.final, readWorkflowParams(stamp())?.final], [false, true, undefined]);
eq("feedRunOf: final / not / before FG1", [feedRunOf({ params: stamp(true) })?.final, feedRunOf({ params: stamp(false) })?.final, feedRunOf({ params: stamp() })?.final], [true, false, null]);
eq("isStepRow: only a row stamped final:false", [isStepRow({ params: stamp(false) }), isStepRow({ params: stamp(true) }), isStepRow({ params: stamp() }), isStepRow({ params: {} })], [true, false, false, false]);

// ── the Feed's cards ──
const job = (id: string, at: number, params: Record<string, unknown> = {}, status: Job["status"] = "done", db = true): Job =>
  ({ id, ...(db ? { dbId: id } : {}), seed: 0, prompt: "", width: 0, height: 0, status, startedAt: at, images: [`https://x/${id}.png`], params }) as Job;
const jobs = [job("new", 900), job("step", 800, stamp(false)), job("fin", 700, stamp(true)), job("old", 100), job("card", 50, {}, "queued", false), job("bad", 600, {}, "error")];
eq("feedJobsOf: no step on the way, no failed row", feedJobsOf(jobs).map((j) => j.id), ["new", "fin", "old", "card"]);
eq("feedJobsOf: nothing below the floor (a card with no row stays)", feedJobsOf(jobs, new Set(), 500).map((j) => j.id), ["new", "fin", "card"]);
eq("feedJobsOf: the floor's own time stays", feedJobsOf(jobs, new Set(), 700).map((j) => j.id), ["new", "fin", "card"]);

console.log(fail ? `${n - fail}/${n} — ${fail} failed` : `feed-finals golden: ${n}/${n} passed`);
if (fail) process.exit(1);
