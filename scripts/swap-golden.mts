// Swap golden (docs/SWAP_QWEN21.md): buildSwapGraph() must patch the worker's template EXACTLY as
// the worker's reference client does (qwen21-bfs-worker/client/run_golden.py). The two fixtures
// are the client's own --dry-run graphs (request.json → input.workflow), written once on 2026-09-29:
//   a  python3 client/run_golden.py --dry-run                  the final LUT golden run: the four
//      golden inputs, HANDOFF/golden/final_prompt_to_qwen.txt (stripped), seed 23, batch 1, 80 steps
//   b  … --dry-run --steps 40 --clothing <"_ (90).jpeg">       the same at 40 steps (14/21/5) with a
//      clothing ref on <image5> (LoadImage 900 → ResizeImageMaskNode 901 → 496 images.image_5)
// A deep compare that ignores nothing (types, keys, values, the added nodes' titles). Offline, free.
//   npm run swap:golden        exit 0 = 2/2 identical; otherwise the first differences, exit 1
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildSwapGraph, type SwapGraphInput } from "@/lib/swapGraph";

const FIX = fileURLToPath(new URL("./fixtures/swap/", import.meta.url));
const PROMPT_FILE = "/Users/daniel/Projects/instances/qwen21/HANDOFF/golden/final_prompt_to_qwen.txt";

// The golden inputs on R2, exactly as the client builds them (urllib.parse.quote of the
// HANDOFF/workflow/inputs/ file names under test-bench/qwen21-lut/inputs/).
const INPUTS = "https://storage.realstagram.ai/test-bench/qwen21-lut/inputs/";
const CANVAS = INPUTS + "paris-scorts-vlada-812064-2.webp";
const HEAD = INPUTS + "ChatGPT%20Image%2023.%20sep.%202026%2C%2017_58_31%201-Photoroom%201.png";
const BODY = INPUTS + "Frame%2045%20%281%29.png";
const EXPRESSIONS = INPUTS + "ChatGPT%20Image%2028.%20sep.%202026%2C%2021_59_14.png";
const CLOTHING = INPUTS + "_%20%2890%29.jpeg";

// rstrip, as the client does: the prompt Qwen read in the golden runs had no final newline
const prompt = readFileSync(PROMPT_FILE, "utf8").trimEnd();
const base: SwapGraphInput = {
  canvasUrl: CANVAS, headUrl: HEAD, bodyUrl: BODY, expressionsUrl: EXPRESSIONS, prompt, seed: 23, batch: 1,
};
const cases: { name: string; about: string; input: SwapGraphInput }[] = [
  { name: "a", about: "final LUT golden: seed 23, batch 1, 80 steps", input: { ...base, steps: 80 } },
  {
    name: "b",
    about: "40 steps + clothing on <image5>",
    input: { ...base, steps: 40, extraUrls: [CLOTHING], extraLabels: ["clothing"] },
  },
];

/** Every difference between two JSON values (path → what), strict: a number is not a string,
 *  an array is not an object, a missing key is a difference. */
function diff(a: unknown, b: unknown, path: string, out: string[]): void {
  const kind = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
  if (kind(a) !== kind(b)) {
    out.push(`${path}: ${kind(a)} ${JSON.stringify(a)?.slice(0, 80)} vs ${kind(b)} ${JSON.stringify(b)?.slice(0, 80)}`);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: length ${a.length} vs ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${path}[${i}]`, out);
    return;
  }
  if (a && typeof a === "object" && b && typeof b === "object") {
    const ao = a as Record<string, unknown>, bo = b as Record<string, unknown>;
    for (const k of new Set([...Object.keys(ao), ...Object.keys(bo)])) {
      if (!(k in ao)) out.push(`${path}.${k}: missing in the built graph`);
      else if (!(k in bo)) out.push(`${path}.${k}: not in the fixture`);
      else diff(ao[k], bo[k], `${path}.${k}`, out);
    }
    return;
  }
  if (!Object.is(a, b)) out.push(`${path}: ${JSON.stringify(a)?.slice(0, 80)} vs ${JSON.stringify(b)?.slice(0, 80)}`);
}

let ok = 0;
console.log(`swap golden · scripts/fixtures/swap · ${cases.length} cases`);
for (const c of cases) {
  const want = JSON.parse(readFileSync(`${FIX}${c.name}.workflow.json`, "utf8")) as unknown;
  let got: unknown;
  try {
    got = buildSwapGraph(c.input);
  } catch (e) {
    console.log(`  FAIL  ${c.name}: buildSwapGraph threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
    continue;
  }
  const out: string[] = [];
  diff(got, want, "workflow", out);
  if (out.length) {
    console.log(`  FAIL  ${c.name} (${c.about}): ${out.length} difference(s)`);
    for (const line of out.slice(0, 20)) console.log(`        ${line}`);
    continue;
  }
  ok++;
  console.log(`  ok    ${c.name}  ${c.about}  (${Object.keys(want as object).length} nodes)`);
}
console.log(ok === cases.length ? `${ok}/${cases.length} identical` : `${ok}/${cases.length} identical — FAILED`);
process.exit(ok === cases.length ? 0 : 1);
