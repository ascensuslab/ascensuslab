// System runs golden (2026-12-01, the owner's "Not done. The workflow is not valid — 5 problems; nothing was run." on
// Blueprints, and the Image Studio's Character swap tries that waited as "generating" with no run) — offline, free.
// A system workflow's outline (src/lib/workflows/system.ts) names each model step's model and nothing else: its recipe
// fills the rest when the run reaches the step. The run route checked it against the models' exact ports (resolveShapes)
// and refused every press (Seedream's prompt and reference_images, Wan's prompt, the depth / SAM 3 / Bria images "required").
//   R  the run route's order (runSystemRoute → startRun) with the REAL validator and registry on each system outline
//      (Character swap, Character swap of a reel, the reel): checked as written (no resolveShapes), valid, so the press
//      goes on to the values (the golden stops it there); BK1: Blueprints' batch route is gone
//   X  the same outlines through the exact-ports check DO fail (why the route must not use it on them)
//   W  the refusal says the problems: the first three as "<step title> (<field>): <message>", then "and N more"
//   C  a refused Character swap press drops its try (no run has that id) and stops a multi-try video press
//   npm run system-runs:golden        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { problemWhere, runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { definition as swapDef } from "@/lib/characterSwap/definition";
import { definition as videoDef } from "@/lib/characterSwap/videoDefinition";
import { definition as reelDef } from "@/lib/reels/definition";
import { registry } from "@/lib/workflows/nodes";
import { systemWorkflow } from "@/lib/workflows/system";
import { WORKFLOW_WORDS, type ValidationResult, type WorkflowDefinition } from "@/lib/workflows/types";
import { validateDefinition } from "@/lib/workflows/validate";

let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));

const USER = { id: "00000000-0000-4000-8000-0000000000aa", email: "walk@example.com" };
const STOP = "golden: stopped after the check";

// ── R ──
for (const [name, def] of [["Character swap", swapDef], ["Character swap of a reel", videoDef], ["the reel", reelDef]] as [string, WorkflowDefinition][]) {
  const wf = systemWorkflow(def);
  const seen: { opts: Record<string, unknown> | undefined; result: ValidationResult }[] = [];
  const res = await runSystemRoute(
    new Request("http://golden.test/api/studio/swap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ inputs: {} }) }),
    wf,
    "golden",
    {
      requireUser: async () => USER as never,
      admin: () => ({}) as SupabaseClient,
      registry: () => registry,
      builtins: () => ({}) as never,
      loadWorkflowResolver: (async () => () => null) as never,
      validateDefinition: (async (d: unknown, r: never, o?: Record<string, unknown>) => {
        const result = await validateDefinition(d, r, o as never);
        seen.push({ opts: o, result });
        return result;
      }) as never,
      // the values come next: the golden stops the press here (nothing past the check is this golden's)
      presetValuesFor: (async () => {
        throw new Error(STOP);
      }) as never,
    },
  );
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  ok(seen.length === 1, `R ${name}: the route checked the outline once (${seen.length})`);
  ok(seen[0] && seen[0].opts?.resolveShapes !== true, `R ${name}: checked as written, not against the models' exact ports`);
  ok(seen[0]?.result.ok === true, `R ${name}: the outline is valid on the run route: ${seen[0] && !seen[0].result.ok ? JSON.stringify(seen[0].result.errors) : ""}`);
  ok(res.status !== 400 && !/not valid/.test(body?.error ?? ""), `R ${name}: the press is not refused as not valid (${res.status} ${body?.error ?? ""})`);
}
const handlers = readFileSync("src/app/api/workflows/_lib/handlers.ts", "utf8");
// BK1 (2026-12-01): Blueprints' batch route is gone with its page (its check went with it)
ok(!/startBatchRoute/.test(handlers), "R the batch route is gone (BK1: Blueprints removed; a bulk press is one run per item through the Studio's two swap routes)");
ok(/checkDefinition\(d, admin, user\.id, found\.definition, registry, builtins, !found\.system\)/.test(handlers), "R startRun: the exact-ports check for everything but a system outline");

// ── X ── the exact ports read from the saved schemas (Seedream 5.5 Edit's and Wan's are in the repo's fixtures)
for (const [name, def] of [["Character swap", swapDef], ["the reel", reelDef]] as [string, WorkflowDefinition][]) {
  const shaped = await validateDefinition(def, registry, { resolveWorkflow: () => null, userId: USER.id, resolveShapes: true });
  ok(!shaped.ok && shaped.errors.some((e) => /"prompt" is required/.test(e.message)), `X ${name}: the exact-ports check refuses the outline (the bug this golden keeps out)`);
}

// ── W ──
const wf = systemWorkflow(swapDef);
const swapsAt = wf.definition.steps.findIndex((s) => s.key === "swaps");
ok(problemWhere(wf.definition, `steps[${swapsAt}].with.prompt`) === "Seedream 5.5 Edit (prompt)", `W a step's field in words: ${problemWhere(wf.definition, `steps[${swapsAt}].with.prompt`)}`);
ok(problemWhere(wf.definition, `steps[${swapsAt}]`) === "Seedream 5.5 Edit" && problemWhere(wf.definition, "inputs[2].key") === "inputs[2].key" && problemWhere(wf.definition, "steps[99].with.x") === "steps[99].with.x",
  "W a whole step by its title; any other path as it is");
const five = [1, 2, 3, 4, 5].map((n) => ({ where: `Step ${n} (prompt)`, message: `"prompt" is required` }));
ok(WORKFLOW_WORDS.notValidSaid(five) === `The workflow is not valid, so nothing was run. Step 1 (prompt): "prompt" is required · Step 2 (prompt): "prompt" is required · Step 3 (prompt): "prompt" is required · and 2 more`,
  `W five problems: the first three said, then how many more: ${WORKFLOW_WORDS.notValidSaid(five)}`);
ok(WORKFLOW_WORDS.notValidSaid([{ where: "", message: "No steps." }]) === "The workflow is not valid, so nothing was run. No steps.", "W a problem with no place: its words alone");
ok(/WORKFLOW_WORDS\.notValidSaid\(errors\.map\(\(e\) => \(\{ where: problemWhere\(found\.definition, e\.path\), message: e\.message \}\)\)\), \{ errors \}\)/.test(handlers), "W the run route refuses with the problems said (and their paths in errors)");

// ── C ──
const press = readFileSync("src/components/studio/play/swap/useSwapPress.ts", "utf8");
const video = readFileSync("src/components/studio/play/swapVideo/useSwapVideo.ts", "utf8");
const views = readFileSync("src/components/studio/play/swap/useSwapViews.ts", "utf8");
const refusedRe = /const refused = e instanceof WorkflowsApiError && e\.status >= 400 && e\.status < 500;\n\s*return \{ why: e instanceof Error \? e\.message : String\(e\), made: !refused \};/;
ok(refusedRe.test(views) && refusedRe.test(video), "C a 4xx answer = refused, no run made (both presses)");
ok(/if \(!no\.made\) drop\(body\.id\);/.test(press) && /if \(!no\.made\) drop\(body\.id\);/.test(video), "C a refused press drops its try (it would wait as generating, its id no run's)");
ok(/if \(!\(await send\(body\)\)\) break;/.test(video) && /return no\.made;/.test(video) && /if \(!\(await send\(body, tries\)\)\) break;/.test(press) && /return no\.made;/.test(press), "C a refused press stops the rest (BK1: a bulk press in both Studios — the next run would be refused the same)");
ok(/drop: runs\.drop/.test(readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8")), "C the Studio hands both presses the runs' drop");

if (fails.length) {
  console.error(`system-runs golden: ${fails.length} failed, ${pass} passed`);
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`system-runs golden: ${pass}/${pass} passed`);
