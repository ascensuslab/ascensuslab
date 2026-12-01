// Character swap golden (CSW1, 2026-12-01) — offline, free, pure: the Image Studio's Character swap.
//   O  the outline validates against the REAL registry (src/lib/workflows/system.ts), { id: null, slug, version 1 } maps to
//      its recipe, every llm and paid step retries once, only the swaps are left out on failure, the models are the
//      reel's (Neon, Depth Anything V2, Seedream 5.5 Edit)
//   W  the words are the reel's: the swap prompt with the carousel test's paragraph = the tutorial's prompt, byte for
//      byte; a paragraph given is used as given; a prompt written by hand replaces the whole prompt; one take per try
//   R  the recipe on a fake runtime: a press runs depth → describe → paragraph → swapPrompt → swaps (one per try) →
//      swapCheck with [depth, face, bust, body]; Swap again with the depth map and the paragraph skips depth and Neon
//   B  the request a press sends (swapBody): inputs, her two body pictures, the size, the stamp (model, settings, tries)
//   V  a run read back as a try: the four steps, their lines and prices, running / failed / reused, the progress
//   C  a changed step: the Next row's words and price, what Swap again reuses, the marked words
//   P  prices and sizes: ≈ $0.11 · ≈ $0.16 · ≈ $0.27; Seedream's size per quality and shape
//   S  the page's seams: a swap try opens again as Character swap with its picture, her and settings (openedDraft); the
//      route opens with the session gate and has its Activity words; the Studio drops the numbered headings and the
//      line under the prompt
//   npm run character-swap:golden        exit 0 = all passed; otherwise the failures, exit 1
import { definition, SWAP_DEPTH, SWAP_MODEL, SWAP_NEON } from "@/lib/characterSwap/definition";
import { systemWorkflow } from "@/lib/workflows/system";
import { registry } from "@/lib/workflows/nodes";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { characterSwap, paragraphOf, promptOf, swapCheck } from "@/lib/recipes/characterSwap";
import { ARIA_LOOK, neonDescribe, swapPrompt } from "@/lib/reels/prompts";
import { CAROUSEL_SWAP } from "@/lib/tutorials/carouselSwap";
import {
  CHARACTER_SWAP, herThree, markedRuns, readSwapSettings, readSwapStamp, swapBlocked, swapBody, swapChange, swapPressUsd, swapReuse,
  swapSettingsLine, swapSize, swapTryOf, usd,
} from "@/lib/studio/characterSwap";
import type { RunView, StepView } from "@/lib/workflows/types";
import { newDraft, openedDraft } from "@/lib/studio/play";
import { APP_WORDS } from "@/lib/activityWords";
import { readFileSync } from "node:fs";

let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));
const throws = (fn: () => unknown, re: RegExp, what: string) => {
  try {
    fn();
    fails.push(`${what}: did not throw`);
  } catch (e) {
    ok(re.test(e instanceof Error ? e.message : String(e)), `${what}: ${e instanceof Error ? e.message : e}`);
  }
};

// ── O ──
const wf = systemWorkflow(definition);
const keys = wf.definition.steps.map((s) => s.key);
ok(JSON.stringify(keys) === JSON.stringify(["depth", "describe", "paragraph", "swapPrompt", "swaps", "swapCheck"]), `O the steps: ${keys.join(", ")}`);
ok(wf.id === null && wf.slug === "character-swap" && wf.version === 1, "O { id: null, slug: character-swap, version 1 }");
ok(recipeForNewRun(wf) === RECIPES["character-swap"] && RECIPES["character-swap"] === characterSwap, "O recipeForNewRun maps the outline to its recipe");
for (const s of wf.definition.steps) {
  const node = registry[s.kind];
  ok(!!node, `O ${s.key}: a known kind (${s.kind})`);
  if (s.kind === "llm" || node?.paid) ok(s.retry?.on === "transient" && s.retry?.times === 1, `O ${s.key}: retry once`);
  ok((s.onError === "skip") === (s.key === "swaps"), `O ${s.key}: onError ${s.onError ?? "fail"}`);
}
const modelOf = (k: string) => wf.definition.steps.find((s) => s.key === k)?.with.model;
ok(modelOf("describe") === SWAP_NEON && modelOf("depth") === SWAP_DEPTH && modelOf("swaps") === SWAP_MODEL, "O Neon, Depth Anything V2, Seedream 5.5 Edit");
ok(SWAP_NEON === "google/gemini-4-neon" && SWAP_MODEL === "bytedance/seedream-v5.5/edit", "O the reel's models");

// ── W ──
const tut = CAROUSEL_SWAP.steps as unknown as { key: string; prompt?: string; outputs: { kind: string; text?: string }[] }[];
const tutNeon = tut.find((s) => s.key === "describe")!;
const tutPara = (tutNeon.outputs.find((o) => o.kind === "text") as { text?: string } | undefined)?.text ?? "";
const tutSwap = tut.find((s) => s.key === "swap")!;
ok(tutPara.length > 200, "W the tutorial's paragraph is there");
ok(promptOf({ look: undefined, paragraph: tutPara, takes: 1 }).prompt === (tutSwap as { prompt?: string }).prompt, "W the swap prompt = the carousel tutorial's, byte for byte");
ok(promptOf({ look: undefined, paragraph: tutPara, takes: 1 }).prompt === swapPrompt(ARIA_LOOK, tutPara), "W it is the reel's swapPrompt");
ok(JSON.stringify(promptOf({ paragraph: "x", takes: 4 }).takes) === "[1,2,3,4]" && JSON.stringify(promptOf({ paragraph: "x", takes: 9 }).takes) === "[1,2,3,4]", "W one take per try, at most 4");
ok(promptOf({ paragraph: "x", prompt: "  My own prompt. " }).prompt === "My own prompt.", "W a prompt written by hand replaces the whole prompt");
ok(paragraphOf({ given: " Kept words. ", text: "" }).paragraph === "Kept words." && paragraphOf({ given: "k" }).from === "given", "W a paragraph given is used as given");
ok(paragraphOf({ prompt: "p" }).from === "prompt", "W a whole prompt needs no paragraph");
ok(paragraphOf({ text: tutPara }).paragraph === tutPara.trim(), "W Neon's paragraph passes the reel's check");
throws(() => paragraphOf({ text: "too short" }), /too short/, "W a short paragraph");
ok(swapCheck({ urls: [null, "u"] }).count === 1, "W a refused try is left out");
throws(() => swapCheck({ urls: [null] }), /swap failed/, "W no try came back");
throws(() => swapCheck({ urls: [null, null] }), /Every try/, "W no try of two came back");

// ── R: the recipe on a fake runtime ──
type Call = { kind: string; key: string; fields?: Record<string, unknown>; items?: unknown };
async function press(inputs: Record<string, unknown>): Promise<{ calls: Call[]; out: Record<string, unknown> }> {
  const calls: Call[] = [];
  const out = await characterSwap.run({
    runId: "r",
    outline: wf.definition,
    input: (k) => inputs[k],
    node: async (key, fields) => {
      calls.push({ kind: "node", key, fields });
      return key === "depth" ? { url: "https://storage.ascensuslab.com/d.png" } : { text: tutPara };
    },
    code: async (key, fn, fields) => {
      calls.push({ kind: "code", key, fields });
      return fn(fields);
    },
    map: async (key, items, fieldsOf) => {
      const list = items as number[];
      const f = list.map((x, i) => (fieldsOf as (x: number, i: number) => Record<string, unknown>)(x, i));
      calls.push({ kind: "map", key, items: list, fields: f[0] });
      return { url: list.map((n) => `https://storage.ascensuslab.com/s${n}.png`) };
    },
    skip: async (key) => {
      calls.push({ kind: "skip", key });
    },
  });
  return { calls, out };
}
const base = { place: "https://storage.ascensuslab.com/p.jpg", face: "F", bodyRefs: ["B1", "B2"], size: "1776*2368", takes: 2, characterId: "c" };
{
  const { calls, out } = await press(base);
  ok(calls.map((c) => `${c.kind}:${c.key}`).join(" ") === "node:depth node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R a press: ${calls.map((c) => `${c.kind}:${c.key}`).join(" ")}`);
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.items) === "[1,2]", "R one swap per try");
  ok(JSON.stringify(m.fields?.reference_images) === JSON.stringify(["https://storage.ascensuslab.com/d.png", "F", "B1", "B2"]), "R Seedream gets [depth, face, bust, body]");
  ok(m.fields?.size === "1776*2368" && m.fields?.model === SWAP_MODEL && m.fields?.characterId === "c", "R the size, the model, her");
  ok(m.fields?.prompt === swapPrompt(ARIA_LOOK, tutPara), "R the swap prompt with Neon's paragraph");
  const d = calls.find((c) => c.key === "describe")!;
  ok(JSON.stringify(d.fields?.parts) === JSON.stringify([{ text: neonDescribe(ARIA_LOOK) }, { file: base.place, kind: "image" }]), "R Neon is asked the reel's words, with the picture");
  ok(Array.isArray(out.swaps) && (out.swaps as unknown[]).length === 2 && out.depth === "https://storage.ascensuslab.com/d.png", "R the outputs");
}
{
  const { calls } = await press({ ...base, takes: 1, depth: "https://storage.ascensuslab.com/old.png", paragraph: "Changed words." });
  ok(calls.map((c) => `${c.kind}:${c.key}`).join(" ") === "skip:depth skip:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", "R Swap again: depth and Neon skipped");
  const m = calls.find((c) => c.key === "swaps")!;
  ok((m.fields?.reference_images as string[])[0] === "https://storage.ascensuslab.com/old.png" && String(m.fields?.prompt).includes("The photo: Changed words."), "R the reused depth map, the changed paragraph");
}

// ── B ──
const place = { url: "https://storage.ascensuslab.com/p.jpg", kind: "image" as const, label: "Frame 0:04.00", from: "Trending" };
const her = { face: "F", bust: "B1", body: "B2" };
const body = swapBody({ id: "11111111-1111-4111-8111-111111111111", place, characterId: "c", her, size: "1776*2368", tries: 4, settings: { quality: "2K", shape: "picture" } });
ok(JSON.stringify(body.inputs) === JSON.stringify({ place: place.url, characterId: "c", face: "F", bodyRefs: ["B1", "B2"], size: "1776*2368", takes: 4 }), "B the inputs");
ok(body.studio.model === CHARACTER_SWAP && body.studio.pictures[0].url === place.url && body.studio.settings.quality === "2K" && body.studio.swap.tries === 4, "B the stamp");
ok(body.note === "Studio · Character swap", "B the note");
const again = swapBody({ id: "1", place, characterId: "c", her, size: "s", tries: 1, settings: { quality: "2K", shape: "9:16" }, reuse: { depth: "D", paragraph: "P" }, from: { runId: "r0", take: 2, no: 6 } });
ok(again.inputs.depth === "D" && again.inputs.paragraph === "P" && again.inputs.prompt === undefined, "B Swap again: what it reuses");
ok(JSON.stringify(readSwapStamp(again.studio)) === JSON.stringify({ tries: 1, from: { runId: "r0", take: 2, no: 6 }, reused: ["depth", "paragraph"] }), "B the stamp read back");
ok(again.note === "Studio · Character swap · again from try 6", "B Swap again's note");
ok(readSwapStamp({ model: "x" }) === null, "B a plain try has no swap stamp");
ok(swapBlocked(null, "c", her, "Aria") === "Add the picture to reproduce" && swapBlocked(place, null, her, "Aria") === "Pick her", "B Generate off: no picture, no her");
ok(swapBlocked(place, "c", { ...her, body: null }, "Aria") === "Aria has no body picture yet (Characters)" && swapBlocked(place, "c", her, "Aria") === null, "B her pictures");
const asset = (url: string, d: boolean, sort: number) => ({ url, is_default: d, sort }) as never;
ok(JSON.stringify(herThree({ assets: { face: [asset("f", true, 0)], body: [asset("b2", false, 1), asset("b1", true, 2)], expressions: [] } as never })) === JSON.stringify({ face: "f", bust: "b1", body: "b2" }), "B her three: face ★, then her body pictures ★ first");

// ── V ──
const sv = (o: Partial<StepView> & Pick<StepView, "key" | "status">): StepView => ({ kind: "model", title: "", attempt: 1, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: null, finishedAt: null, outputs: null, ...o });
const run = (status: RunView["status"], steps: StepView[], inputs: Record<string, unknown> = body.inputs): Pick<RunView, "status" | "steps" | "inputs" | "error"> => ({ status, steps, inputs, error: null });
const doneSteps = [
  sv({ key: "depth", status: "done", usd: 0.002, outputs: { url: "D" } }),
  sv({ key: "describe", kind: "llm", status: "done", usd: 0.0626, outputs: { text: tutPara }, inputs: { parts: [{ text: "ASKED" }] } }),
  sv({ key: "paragraph", kind: "script", status: "done", outputs: { paragraph: tutPara } }),
  sv({ key: "swapPrompt", kind: "script", status: "done", outputs: { prompt: "PROMPT" } }),
  sv({ key: "swaps", status: "done" }),
  sv({ key: "swaps", status: "done", mapIndex: 0, usd: 0.0536, outputs: { url: "S1" }, inputs: { reference_images: ["D", "F", "B1", "B2"], prompt: "PROMPT" } }),
  sv({ key: "swaps", status: "failed", mapIndex: 1, error: "The provider declined the picture." }),
];
const t1 = swapTryOf(run("done", doneSteps), 1, place);
ok(t1.status === "done" && t1.result === "S1" && t1.progress === 1, "V a finished try");
ok(t1.steps.map((x) => x.name).join(" · ") === "To reproduce · Depth map · Neon's paragraph · Swap", "V the four steps");
ok(t1.steps[0].line === "A frame from Trending" && t1.steps[1].line === "Depth Anything V2 · $0.002" && t1.steps[3].line === "Seedream 5.5 Edit · $0.054", `V the lines: ${t1.steps.map((x) => x.line).join(" | ")}`);
ok(/^Gemini 4 Neon · ≈ \$0\.063 · \d+ words$/.test(t1.steps[2].line), `V Neon's line: ${t1.steps[2].line}`);
ok(Math.abs(t1.total - (0.002 + 0.0626 + 0.0536)) < 1e-9 && usd(t1.total) === "$0.12", "V the total");
ok(JSON.stringify(t1.sent) === JSON.stringify(["D", "F", "B1", "B2"]) && t1.prompt === "PROMPT" && t1.asked === "ASKED", "V what was sent and asked");
const t2 = swapTryOf(run("done", doneSteps), 2, place);
ok(t2.status === "failed" && t2.failed?.step.key === "swap" && t2.failed.reason === "The provider declined the picture.", "V the other try failed, with its reason");
const running = swapTryOf(run("running", [sv({ key: "depth", status: "done", outputs: { url: "D" } }), sv({ key: "describe", kind: "llm", status: "running" })]), 1, place);
ok(running.status === "running" && running.steps[2].state === "running" && running.steps[3].state === "waiting" && Math.abs(running.progress - 1 / 3) < 1e-9, "V running: Neon's amber dot, the swap waits, a third done");
const reused = swapTryOf(run("running", [sv({ key: "depth", status: "skipped" }), sv({ key: "describe", status: "skipped" })], { ...again.inputs }), 1, place);
ok(reused.steps[1].state === "reused" && reused.steps[1].url === "D" && reused.steps[2].state === "reused" && reused.paragraph === "P", "V Swap again's reused steps");
const dead = swapTryOf({ ...run("failed", [sv({ key: "depth", status: "failed", error: "No Atlas key." })]), error: "No Atlas key." }, 1, place);
ok(dead.status === "failed" && dead.failed?.step.key === "depth" && dead.steps[2].state === "failed", "V a run that failed early");
ok(swapTryOf(run("running", []), 1, { label: "Try 4", from: "Seedream" }).steps[0].line === "Try 4", "V To reproduce: a try");

// ── C ──
ok(swapChange({}, t1) === null && swapChange({ paragraph: `${tutPara} ` }, t1) === null, "C nothing changed");
ok(swapChange({ paragraph: "New words." }, t1)?.line === "Neon's paragraph changed. Only the swap runs again." && swapChange({ paragraph: "x" }, t1)?.usd === 0.054, "C the paragraph");
ok(swapChange({ prompt: "Mine." }, t1)?.line === "The prompt changed. Only the swap runs again.", "C the prompt");
ok(Math.abs(swapChange({ depthAgain: true }, t1)!.usd - 0.056) < 1e-9, "C the depth map again");
ok(JSON.stringify(swapReuse({ paragraph: "New." }, t1)) === JSON.stringify({ depth: "D", paragraph: "New." }), "C Swap again reuses the depth map, sends the new words");
ok(JSON.stringify(swapReuse({ prompt: "Mine." }, t1)) === JSON.stringify({ depth: "D", prompt: "Mine." }), "C a prompt by hand");
ok(JSON.stringify(swapReuse({ depthAgain: true }, t1)) === JSON.stringify({ paragraph: tutPara.trim() }), "C the depth map made again");
ok(JSON.stringify(markedRuns("she wears a loose grey hoodie today", "she wears a loose black cotton hoodie today")) === JSON.stringify([{ text: "she wears a loose ", changed: false }, { text: "black cotton", changed: true }, { text: " hoodie today", changed: false }]), "C the marked words");

// ── P ──
ok(usd(swapPressUsd(1)) === "$0.11" && usd(swapPressUsd(2)) === "$0.16" && usd(swapPressUsd(4)) === "$0.27", "P ≈ $0.11 · $0.16 · $0.27");
ok(usd(0.054) === "$0.054" && usd(0.002) === "$0.002" && usd(0.05) === "$0.05", "P the step prices");
const opts = ["2048*2048", "1776*2368", "1584*2816", "1024*1024", "896*1184", "4096*4096", "3552*4736"].map((v) => ({ value: v, label: v }));
ok(swapSize(opts, { quality: "2K", shape: "3:4" }) === "1776*2368" && swapSize(opts, { quality: "2K", shape: "9:16" }) === "1584*2816" && swapSize(opts, { quality: "1K", shape: "1:1" }) === "1024*1024", "P the size per quality and shape", );
ok(swapSize(opts, { quality: "2K", shape: "picture" }, { w: 1080, h: 1920 }) === "1584*2816" && swapSize(opts, { quality: "2K", shape: "picture" }, null) === null, "P the picture's shape");
ok(swapSize(opts, { quality: "4K", shape: "9:16" }) === null, "P a shape the quality does not offer");
ok(swapSettingsLine(readSwapSettings(undefined)) === "2K · the picture's shape" && swapSettingsLine(readSwapSettings({ quality: "4K", shape: "1:1" })) === "4K · 1:1", "P the folded line");

// ── S ──
const opened = openedDraft({ studio: body.studio, inputs: body.inputs, model: null, characterId: null }, { ...newDraft(), prompt: "kept?" });
ok(opened?.model === CHARACTER_SWAP && opened.pictures.length === 1 && opened.pictures[0].url === place.url && opened.characterId === "c" &&
  readSwapSettings(opened.settings[CHARACTER_SWAP]).quality === "2K" && opened.prompt === "", "S a swap try opens again: Character swap, its picture, her, its settings");
const route = readFileSync("src/app/api/studio/swap/route.ts", "utf8");
ok(/export const maxDuration = 300;/.test(route) && /const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(route) &&
  /runSystemRoute\(req, systemWorkflow\(definition\), CHARACTER_SWAP, \{ requireUser: async \(\) => user \}\)/.test(route), "S the route: the session gate, then the run route's order on the system workflow");
ok(APP_WORDS["POST /api/studio/swap"] === "Started a Character swap", "S the route's Activity words");
const page = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
ok(!/className="st-no"/.test(page) && /aria-label="Engine and character"/.test(page) && /<TagPrompt[\s\S]{0,200}placeholder="Write the prompt\. Type @ to tag a picture\."/.test(page) /* CSW3 repin: the plain prompt is TagPrompt (chips, no hint line) */, "S the bar: no numbered headings, the blocks named, no line under the prompt, its placeholder");

if (fails.length) {
  console.error(`character-swap golden: ${fails.length} failed, ${pass} passed`);
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`character-swap golden: ${pass}/${pass} passed`);
