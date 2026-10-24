// Swap (Qwen 2.1 BFS full-body swap, docs/SWAP_QWEN21.md) — the ComfyUI graph the RunPod worker
// runs, built from the worker's own template (src/lib/swap/qwen21_bfs.json = a byte-identical copy
// of qwen21-bfs-worker/workflow/qwen21_bfs.json). PURE: no I/O, no env, client-safe.
//
// buildSwapGraph() patches a deep clone of the template exactly as the worker's reference client
// (qwen21-bfs-worker/client/run_golden.py build_workflow) does — `npm run swap:golden` proves it
// against two graphs that client wrote (scripts/fixtures/swap/):
//   · the base refs into the LoadImages behind 496's images.image_N (470 canvas <image1>, 475 head
//     <image2>, 601 body, 615 expressions — <image3>, <image4> when both go);
//   · the optional extra refs on the next free <imageN> (no gaps): per ref a LoadImage (900, 902, …)
//     + a ResizeImageMaskNode copied from the head ref's resize (901, 903, …; 1.0 MP lanczos), wired
//     to 496.inputs["images.image_N"]. The first one is the clothing when there is one (the caller
//     orders them);
// AR1 (2026-10-24 — Daniel: "they are engraved in there … multiple choices … maybe for some model it's better to have
// just one, just front view"): the refs are an ORDERED LIST — swapRefsOf(): canvas, head, body?, expressions?, solo?,
// full?, clothing?, extras — the fixed order kept for what is present, nothing sent for an absent role, 496's
// images.image_N numbered 1..N with no gaps. An absent body / expressions takes its template pair OUT (601+621 /
// 615+622 and its 496 link; the keys after it renumbered in place); a solo / full sheet rides as an added pair before
// the clothing (the extras mechanism, generalised). The FULL set (body + expressions, no sheets) builds the graph it
// built before AR1, byte for byte (`npm run swap:graph` holds it to scripts/fixtures/swap-graph/full-*). Qwen 2.1
// needs the head: the BFS head LoRA is a head swap — no head = SWAP_NO_FACE. The worker is unchanged: it fetches
// whatever LoadImage URLs the graph holds.
//   · the finished prompt into 496, the seed into 665 (one seed for all three samplers), the batch
//     into 613, optionally the megapixels into 613 AND 619 (canvas and output stay equal, or the
//     result zooms);
//   · the steps: one shared schedule over the three ClownsharK samplers 610 → 664 → 663. All three
//     get `steps` = N; stages 1 and 2 keep the TEMPLATE's proportions (read from its steps_to_run,
//     28/80 and 42/80 today, never hardcoded here), stage 3 (-1) runs the rest;
//   · the LUT strength into every JHPixelProLUTImport (682).
// The template is checked once (the client's "template mismatch" checks); a wrong template throws
// at the first build — a programming error, not a user's.

import graph from "./swap/qwen21_bfs.json";

type GraphNode = { inputs: Record<string, unknown>; class_type: string; _meta?: { title?: string } };
type Graph = Record<string, GraphNode>;

/** One ComfyUI API-format graph, ready to POST as input.workflow. */
export type SwapGraph = Record<string, unknown>;

export type SwapGraphInput = {
  /** <image1>: the photo being edited (also the LUT's colour reference) */
  canvasUrl: string;
  /** <image2>: the character's face picture (face + hair) — REQUIRED (the BFS head LoRA is a head swap) */
  headUrl: string;
  /** the character's body picture (proportions) — <image3> when given; absent / null / "" = not sent (AR1) */
  bodyUrl?: string | null;
  /** the character's expression sheet — next after the body; absent / null / "" = not sent (AR1) */
  expressionsUrl?: string | null;
  /** AR1: the character's solo sheet (one front picture), after the expressions; absent = not sent */
  soloUrl?: string | null;
  /** AR1: the character's full sheet (face + expressions + body in one picture), after the solo; absent = not sent */
  fullUrl?: string | null;
  /** the next <imageN> in this order: the clothing first when there is one, then the extras;
   *  at most SWAP_LIMITS.extraRefs. The prompt must say what each <imageN> is. */
  extraUrls?: string[];
  /** the role word in each extra LoadImage's _meta title ("image_5 clothing"), parallel to
   *  extraUrls; default "ref{N}". ComfyUI ignores titles; the golden compares them. */
  extraLabels?: string[];
  /** the FINISHED prompt (realism append + camera anchor + head_swap: trigger + Gemini's text) */
  prompt: string;
  /** a non-negative integer (safe integer range) */
  seed: number;
  /** 1–3 images from one prompt + seed; default 1 (SWAP_LIMITS.batch) */
  batch?: number;
  /** 4–200, default the template's (80) */
  steps?: number;
  /** 0–1, default the template's (0.3); 0 = no visible grade (the node stays) */
  lutStrength?: number;
  /** output + canvas size in MP (613 and 619 together); absent = the template's (1.4) */
  megapixels?: number;
};

/** A refused input (the routes answer it as a 400). */
export class SwapGraphError extends Error {}

const PROMPT_NODE = "496";
const SEED_NODE = "665";
const LATENT_NODE = "613";
const CANVAS_RESIZE_NODE = "619";
const SAMPLERS = ["610", "664", "663"] as const; // stage 1, stage 2, stage 3 = the rest (-1)
const EXTRA_ID_BASE = 900; // added pair k: LoadImage 900+2k, ResizeImageMaskNode 901+2k
const BASE_SLOTS = 4; // canvas, head, body, expressions

export const SWAP_LIMITS = {
  /** 1–3 (Daniel, 2026-09-29: was 1–4 — ×4 at 1.4 MP thrashes the 5090's VRAM and runs past the
   *  worker's 900 s execution limit: the row failed at sampling) */
  batch: { min: 1, max: 3 },
  steps: { min: 4, max: 200 },
  lutStrength: { min: 0, max: 1 },
  megapixels: { min: 0.25, max: 2.5 },
  /** extra refs on <image5>… (clothing + up to 5 extras); the client stops at --ref10 */
  extraRefs: 6,
  /** AR1: every picture of one swap, the photo included (the writer's MAX_IMAGES; the client stops at --ref10) */
  pictures: 10,
} as const;

/** AR1: Qwen 2.1's refusal when no face picture goes (the BFS head LoRA swaps the HEAD from <image2>) */
export const SWAP_NO_FACE = "Qwen 2.1 needs a face picture: its head swap is built on it.";

/** AR1: what each picture of one swap is, in <imageN> order (the writer's slot lines read the same list) */
export type SwapRefRoleName = "canvas" | "head" | "body" | "expressions" | "solo" | "full" | "clothing" | "extra";
export type SwapRefSlot = { n: number; role: SwapRefRoleName; url: string };
const given = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
/** AR1: the pictures of one swap as an ordered list — canvas, head, body?, expressions?, solo?, full?, then the extra
 *  refs (the clothing first when `extraLabels[0]` is "clothing", the rest "extra") — numbered 1..N with no gaps. Pure;
 *  checks nothing (buildSwapGraph does). */
export function swapRefsOf(input: Pick<SwapGraphInput, "canvasUrl" | "headUrl" | "bodyUrl" | "expressionsUrl" | "soloUrl" | "fullUrl" | "extraUrls" | "extraLabels">): SwapRefSlot[] {
  const out: SwapRefSlot[] = [];
  const add = (role: SwapRefRoleName, url: string) => out.push({ n: out.length + 1, role, url });
  add("canvas", input.canvasUrl);
  add("head", input.headUrl);
  if (given(input.bodyUrl)) add("body", input.bodyUrl);
  if (given(input.expressionsUrl)) add("expressions", input.expressionsUrl);
  if (given(input.soloUrl)) add("solo", input.soloUrl);
  if (given(input.fullUrl)) add("full", input.fullUrl);
  (input.extraUrls ?? []).forEach((u, k) => add(input.extraLabels?.[k] === "clothing" ? "clothing" : "extra", u));
  return out;
}

const TEMPLATE = graph as Graph;

/** The batch a swap may ask for, in the words the user reads (the routes answer it as a 400 before
 *  anything is read or written — startSwapJob (the workflows' Image step, the MCP), Bulk's batch-swap route until U8, and
 *  a Bulk › Photos photo whose batch was made at ×4 before the cap): null = fine (a whole number
 *  1–3); absent is the caller's default (1). buildSwapGraph checks the same range as its backstop. */
export function swapBatchRefusal(batch: unknown): string | null {
  const { min, max } = SWAP_LIMITS.batch;
  if (typeof batch !== "number" || !Number.isInteger(batch) || batch < min) {
    return `Batch must be a whole number from ${min} to ${max}.`;
  }
  if (batch > max) return `Batch takes ${min} to ${max} images — ×${batch} runs past the worker's 900 s limit and fails.`;
  return null;
}

type Slot = { first: string; load: string }; // the node wired to 496 images.image_N, its LoadImage
type TemplateInfo = {
  slots: Map<number, Slot>;
  total: number; // the template's steps
  run1: number; // stage 1 steps_to_run
  run2: number; // stage 2 steps_to_run
  lutNodes: string[];
  lutStrength: number;
  megapixels: number;
};

function fail(what: string): never {
  throw new Error(`swap template mismatch: ${what}`);
}

function nodeOf(g: Graph, id: string, cls: string): GraphNode {
  const n = g[id];
  if (!n || n.class_type !== cls) fail(`node ${id} is not a ${cls}`);
  return n;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

/** {N: slot} for 496's images.image_N links, each followed back to its LoadImage (client encoder_slots). */
function encoderSlots(g: Graph): Map<number, Slot> {
  const slots = new Map<number, Slot>();
  for (const [key, link] of Object.entries(nodeOf(g, PROMPT_NODE, "TextEncodeQwenImage21").inputs)) {
    const m = /^images\.image_(\d+)$/.exec(key);
    if (!m || !Array.isArray(link)) continue;
    const first = String(link[0]);
    let load: string | null = first;
    for (let hop = 0; hop < 4 && load; hop++) {
      const n: GraphNode | undefined = g[load];
      if (!n || n.class_type === "LoadImage") break;
      const src: unknown = n.inputs.input ?? n.inputs.image;
      load = Array.isArray(src) ? String(src[0]) : null;
    }
    if (!load || g[load]?.class_type !== "LoadImage") fail(`496 images.image_${m[1]} does not lead to a LoadImage`);
    slots.set(Number(m[1]), { first, load });
  }
  const ns = [...slots.keys()].sort((a, b) => a - b);
  if (ns.length < BASE_SLOTS || ns.some((n, i) => n !== i + 1)) fail(`496 image slots [${ns}] are not 1..N with N >= 4`);
  return slots;
}

let info: TemplateInfo | null = null;
/** The template, checked once: 4+ encoder slots, the head ref's resize 1.0 MP lanczos, the three
 *  samplers one schedule N1/N2/-1, a LUT stage, 613 and 619 at the same megapixels. */
function templateInfo(): TemplateInfo {
  if (info) return info;
  const g = TEMPLATE;
  const slots = encoderSlots(g);
  const resize = nodeOf(g, (slots.get(2) as Slot).first, "ResizeImageMaskNode");
  if (resize.inputs["resize_type.megapixels"] !== 1 || resize.inputs.scale_method !== "lanczos") {
    fail(`ref resize ${(slots.get(2) as Slot).first} is not 1.0 MP lanczos`);
  }
  const s = SAMPLERS.map((k) => nodeOf(g, k, "ClownsharKSampler_Beta").inputs);
  const total = num(s[0].steps);
  const run1 = num(s[0].steps_to_run);
  const run2 = num(s[1].steps_to_run);
  if (!(num(s[1].steps) === total && num(s[2].steps) === total && s[2].steps_to_run === -1 && run1 > 0 && run2 > 0 && run1 + run2 < total)) {
    fail("samplers 610/664/663 are not one schedule split N1/N2/-1");
  }
  const lutNodes = Object.keys(g).filter((k) => g[k].class_type === "JHPixelProLUTImport");
  if (!lutNodes.length) fail("no JHPixelProLUTImport node (the LUT stage)");
  const lutStrength = num(g[lutNodes[0]].inputs.strength);
  const megapixels = num(nodeOf(g, LATENT_NODE, "Qwen21ResolutionMP").inputs.megapixels);
  if (!(megapixels > 0) || nodeOf(g, CANVAS_RESIZE_NODE, "ResizeImageMaskNode").inputs["resize_type.megapixels"] !== megapixels) {
    fail("613 megapixels and 619 resize_type.megapixels differ");
  }
  info = { slots, total, run1, run2, lutNodes, lutStrength, megapixels };
  return info;
}

/** The defaults, read from the template (steps 80, LUT 0.3, 1.4 MP today) + batch 1. */
export const SWAP_DEFAULTS: { batch: number; steps: number; lutStrength: number; megapixels: number } = (() => {
  const t = templateInfo();
  return { batch: 1, steps: t.total, lutStrength: t.lutStrength, megapixels: t.megapixels };
})();

/** Python's round-half-up as the client uses it (floor(x + 0.5)), not banker's rounding. */
const halfUp = (x: number): number => Math.floor(x + 0.5);

/** N total steps → the three stages, in the template's proportions (client build_workflow):
 *  stage 1 = round(N·run1/total) (≥ 1, leaving 2), stage 2 = round(N·run2/total) (≥ 1, leaving 1),
 *  stage 3 = the rest. 80 → 28/42/10, 40 → 14/21/5. `steps` must be an integer ≥ 4. */
export function swapStepSplit(steps: number): { steps: number; stage1: number; stage2: number; stage3: number } {
  if (!Number.isInteger(steps) || steps < SWAP_LIMITS.steps.min) {
    throw new SwapGraphError(`steps must be a whole number of at least ${SWAP_LIMITS.steps.min}`);
  }
  const { total, run1, run2 } = templateInfo();
  const stage1 = Math.min(Math.max(1, halfUp((steps * run1) / total)), steps - 2);
  const stage2 = Math.max(1, Math.min(halfUp((steps * run2) / total), steps - 1 - stage1));
  return { steps, stage1, stage2, stage3: steps - stage1 - stage2 };
}

function readInt(v: unknown, name: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new SwapGraphError(`${name} must be a whole number from ${min} to ${max}`);
  }
  return v;
}
function readNum(v: unknown, name: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
    throw new SwapGraphError(`${name} must be a number from ${min} to ${max}`);
  }
  return v;
}
function readUrl(v: unknown, name: string): string {
  if (typeof v !== "string" || !v.trim()) throw new SwapGraphError(`${name} is missing`);
  return v;
}

/** The template patched for one swap (see the header). Throws SwapGraphError on a bad input. */
export function buildSwapGraph(input: SwapGraphInput): SwapGraph {
  const t = templateInfo();
  const canvasUrl = readUrl(input.canvasUrl, "the canvas picture");
  if (typeof input.headUrl !== "string" || !input.headUrl.trim()) throw new SwapGraphError(SWAP_NO_FACE);
  const headUrl = input.headUrl;
  // the template's optional slots (3 body, 4 expressions): absent / null / "" = not sent (AR1)
  const opt = (v: unknown, name: string): string | null => {
    if (v === undefined || v === null || v === "") return null;
    return readUrl(v, name);
  };
  const bodyUrl = opt(input.bodyUrl, "the body picture");
  const expressionsUrl = opt(input.expressionsUrl, "the expressions picture");
  const sheets = [opt(input.soloUrl, "the solo sheet"), opt(input.fullUrl, "the full sheet")];
  const extras = input.extraUrls ?? [];
  if (!Array.isArray(extras) || extras.length > SWAP_LIMITS.extraRefs) {
    throw new SwapGraphError(`at most ${SWAP_LIMITS.extraRefs} extra reference pictures`);
  }
  extras.forEach((u, k) => readUrl(u, `extra reference picture ${k + 1}`));
  const total = 2 + [bodyUrl, expressionsUrl, ...sheets].filter((u) => u !== null).length + extras.length;
  if (total > SWAP_LIMITS.pictures) throw new SwapGraphError(`at most ${SWAP_LIMITS.pictures} pictures in all, the photo included (${total} given)`);
  if (typeof input.prompt !== "string" || !input.prompt.trim()) throw new SwapGraphError("the prompt is empty");
  const seed = readInt(input.seed, "seed", 0, Number.MAX_SAFE_INTEGER);
  const batch = readInt(input.batch ?? SWAP_DEFAULTS.batch, "batch", SWAP_LIMITS.batch.min, SWAP_LIMITS.batch.max);
  const split = swapStepSplit(readInt(input.steps ?? SWAP_DEFAULTS.steps, "steps", SWAP_LIMITS.steps.min, SWAP_LIMITS.steps.max));
  const lut = readNum(input.lutStrength ?? SWAP_DEFAULTS.lutStrength, "LUT strength", SWAP_LIMITS.lutStrength.min, SWAP_LIMITS.lutStrength.max);
  const mp = input.megapixels === undefined
    ? undefined
    : readNum(input.megapixels, "megapixels", SWAP_LIMITS.megapixels.min, SWAP_LIMITS.megapixels.max);

  const g = structuredClone(TEMPLATE);
  /** set an input the template already has (the client's put(): a missing key is a mismatch) */
  const put = (id: string, cls: string, key: string, value: unknown) => {
    const n = nodeOf(g, id, cls);
    if (!(key in n.inputs)) fail(`node ${id} (${cls}) has no input '${key}'`);
    n.inputs[key] = value;
  };

  // the base refs into the template's slots 1…4 (canvas, head, body, expressions); an absent one is taken out
  const base = [canvasUrl, headUrl, bodyUrl, expressionsUrl];
  if (t.slots.size !== BASE_SLOTS) fail(`496 has ${t.slots.size} image slots; the builder knows ${BASE_SLOTS}`);
  base.forEach((url, i) => {
    const slot = t.slots.get(i + 1) as Slot;
    if (url !== null) put(slot.load, "LoadImage", "image", url);
    else {
      // AR1: nothing sent for this role — its LoadImage and resize leave the graph (nothing else reads them)
      delete g[slot.load];
      delete g[slot.first];
    }
  });
  const resizeTpl = g[(t.slots.get(2) as Slot).first]; // the head ref's resize (620), before any change
  if (base.some((u) => u === null)) {
    // renumber 496's links in place, no gaps: the present base slots keep their order and their place among the keys
    const old = g[PROMPT_NODE].inputs;
    const next: Record<string, unknown> = {};
    let n = 0;
    for (const [k, v] of Object.entries(old)) {
      const m = /^images\.image_(\d+)$/.exec(k);
      if (!m) next[k] = v;
      else if (base[Number(m[1]) - 1] !== null) next[`images.image_${++n}`] = v;
    }
    g[PROMPT_NODE].inputs = next;
  }
  // the sheets (AR1), the clothing and the extras on the next free slots, no gaps
  const added = [
    ...sheets.flatMap((url, k) => (url === null ? [] : [{ url, label: k === 0 ? "solo" : "full" }])),
    ...extras.map((url, k) => ({ url, label: input.extraLabels?.[k] || "" })),
  ];
  let free = base.filter((u) => u !== null).length + 1;
  added.forEach(({ url, label: given }, k) => {
    const lid = String(EXTRA_ID_BASE + 2 * k);
    const rid = String(EXTRA_ID_BASE + 2 * k + 1);
    if (lid in g || rid in g) fail(`the template already uses node id ${lid} or ${rid}`);
    const label = given || `ref${free}`;
    g[lid] = { inputs: { image: url }, class_type: "LoadImage", _meta: { title: `image_${free} ${label}` } };
    const resize = structuredClone(resizeTpl);
    resize.inputs.input = [lid, 0];
    g[rid] = resize;
    g[PROMPT_NODE].inputs[`images.image_${free}`] = [rid, 0];
    free++;
  });

  put(PROMPT_NODE, "TextEncodeQwenImage21", "prompt", input.prompt);
  put(SEED_NODE, "SeedNode", "seed", seed);
  put(LATENT_NODE, "Qwen21ResolutionMP", "batch_size", batch);
  if (mp !== undefined) {
    put(LATENT_NODE, "Qwen21ResolutionMP", "megapixels", mp);
    put(CANVAS_RESIZE_NODE, "ResizeImageMaskNode", "resize_type.megapixels", mp);
  }
  // one shared schedule: stage 1 + stage 2 steps_to_run + stage 3's remainder (-1, unchanged) = steps
  for (const k of SAMPLERS) put(k, "ClownsharKSampler_Beta", "steps", split.steps);
  put(SAMPLERS[0], "ClownsharKSampler_Beta", "steps_to_run", split.stage1);
  put(SAMPLERS[1], "ClownsharKSampler_Beta", "steps_to_run", split.stage2);
  for (const k of t.lutNodes) put(k, "JHPixelProLUTImport", "strength", lut);
  return g;
}
