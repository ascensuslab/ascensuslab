// The Carousel templates golden (CB5b, 2026-12-02 — docs/changes/2026-12-02-carousel-templates-cb5b.md) — offline, free,
// NO network, no paid call: his carousel prompts as editable templates, held to the code byte for byte.
//   A  the built-ins: the five (Now, Big, Moment, Pro, Grid) in the bar's order, their texts DERIVED from the code's
//      constants (the asks ARE ANALYSE / GEMINI_STYLES / GRID_READER; the picture prompts start with BASE_FACE /
//      BASE_HIDDEN / GRID_BASE; the slots each holds; the optional parts in [ ])
//   B  the fill = the code: the built-in picture prompts filled = buildSlidePrompt on many readings (face full / partial
//      / hidden, holding nothing / none / "", keep empty, trailing dots, an empty shot), the grid prompt = gridPrompt;
//      fillSlots' rules (a [ ] without a slot, a value with a slot in it, a slot of the other kind)
//   C  the default templates = no templates: the press sends none (templatesInputOf → null, the run body as CB4's); the
//      run's four scripts given the built-in texts explicitly build the same reading text, schema, parts and slide /
//      grid prompts as with none
//   D  a custom position: "Pool" (its key, its plan, its count), an edited Big — the press's `templates`, the reading
//      (its ask joins the one reading, its key in the schema), the slides (its prompt filled), the estimate's count,
//      the run read back ("Pool 1") and put back (Again); the input's refusals (a key, a reserved one, three texts, the
//      sizes); the json input's size cap at the door
//   E  the store's rules: a copy replaces its built-in, a hidden one leaves (and comes back), the own after the
//      built-ins, a duplicate / incomplete own left out; the store on a fake workflow_presets (save a built-in's copy,
//      a new own with its key, rename keeps the key, Back to the original, hide / bring back, delete); the keys
//   F  the bar: its rows from the templates (an edited dot, the own after Pro, a deleted built-in gone, the Grid last),
//      the plan from them, the page's stored state with an own position
//   G  CM1 (2026-12-12, the models): a default press = today's body byte for byte; a press with picks carries only the
//      differing inputs, in order; the refusals in plain words (pictures, reading, no pictures, sizes, no 4K → 2K); the
//      picks kept in the page and read back from a run (Use again), the run's model words (steps, slides, lightbox, the
//      templates' parts); the price with a picked model; the remakes with the bar's model (the default = today's call;
//      the grid's keeps its cut, its finals the cut); the manager's list with its Shown ticks; the store's own hide
//   H  CM1b (2026-12-12, "the price doesn't automatically update once we change parameters"): the estimate prices the
//      picked models at their sizes (a default press as before, the same object), the estimate follows quality, model
//      and reader; the bar's dry-run key (no counts) and each call's rate
//   I  CT1 (2026-12-18, each position its own model): the run's slideModels read leniently, each slide's call, the recipe
//      (stubbed steps) sending Pro on its model and the rest on Nano Banana 2, the estimate's edit / edit_<key> split,
//      the press's slideModels, a run read back (words, picks), a template's model (stored, default, refused), the bar's
//      pick over it, the store keeping it, the bar's row picker and the manager's Model row
//   npx tsx scripts/carousel-templates-golden.mts      exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const T = await import("@/lib/carousel/templates");
const P = await import("@/lib/carousel/prompts");
const G = await import("@/lib/carousel/grid");
const TY = await import("@/lib/carousel/types");
const CT = await import("@/lib/studio/carouselTemplates");
const STORE = await import("@/lib/studio/carouselTemplatesStore");
const E = await import("@/lib/studio/carouselEngine");
const readingJs = (await import("@/lib/workflows/builtins/scripts/carousel/reading.js")).default as (i: Obj) => Any;
const planJs = (await import("@/lib/workflows/builtins/scripts/carousel/plan.js")).default as (i: Obj) => Any;
const gridReadingJs = (await import("@/lib/workflows/builtins/scripts/carousel/grid-reading.js")).default as (i: Obj) => Any;
const gridPromptJs = (await import("@/lib/workflows/builtins/scripts/carousel/grid-prompt.js")).default as (i: Obj) => Any;
const { SCRIPTS } = await import("@/lib/workflows/builtins/scripts.generated");
const { runScriptCode, BUILTINS } = await import("@/lib/workflows/builtins");
const { expectCount } = await import("@/lib/workflows/estimate");
const { presetValuesFor: validatePresetValues } = await import("@/lib/workflows/presets");
const { SWAP_BUST_LABEL } = await import("@/lib/characterSwap/herBody");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 600)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 600)}` : ""}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sample = JSON.parse(readFileSync(join(ROOT, "scripts", "fixtures", "workflows", "parity", "carousel-026-1.reading.json"), "utf8")) as { analysis: Obj; poses: Obj };
const slotsIn = (s: string) => [...new Set([...s.matchAll(T.SLOT_RE)].map((m) => m[1]))].sort();

// ── A. the built-ins, derived from the code ──────────────────────────────────────────────────────────────────────────
const B = CT.CAROUSEL_BUILTINS;
check("A five built-ins in the bar's order: Now, Big, Moment, Pro, Grid (ids builtin:<key>; Grid the grid kind)",
  same(B.map((t) => [t.id, t.key, t.name, t.kind]), [["builtin:now", "now", "Now", "pose"], ["builtin:big", "big", "Big", "pose"], ["builtin:moment", "moment", "Moment", "pose"], ["builtin:pro", "pro", "Pro", "pose"], ["builtin:grid", "grid", "Grid", "grid"]]),
  B.map((t) => [t.id, t.name]));
check("A the asks ARE the code's: Now = ANALYSE (the reading's start), big · moment · pro = GEMINI_STYLES, Grid = GRID_READER",
  B[0].ask === P.ANALYSE && B[1].ask === P.GEMINI_STYLES.big && B[2].ask === P.GEMINI_STYLES.moment && B[3].ask === P.GEMINI_STYLES.pro && B[4].ask === G.GRID_READER);
check("A the lines are the bar's words (STYLE_COPY / GRID_COPY meaning)", B.every((t) => t.line === (t.kind === "grid" ? E.GRID_COPY.meaning : E.STYLE_COPY[t.key as "now"].meaning)));
check("A the pose picture prompts start with BASE_FACE / BASE_HIDDEN and a blank line; the grid's with GRID_BASE",
  T.POSE_PROMPT.startsWith(P.BASE_FACE + "\n\n") && T.POSE_PROMPT_NO_FACE.startsWith(P.BASE_HIDDEN + "\n\n") && T.GRID_PROMPT.startsWith(G.GRID_BASE + "\n\n"));
check("A every pose position shares the code's two picture prompts (one copy each, derived); the Grid has no face-hidden one",
  B.slice(0, 4).every((t) => t.prompt === T.POSE_PROMPT && t.promptNoFace === T.POSE_PROMPT_NO_FACE) && B[4].prompt === T.GRID_PROMPT && B[4].promptNoFace === "");
check("A the slots: a pose prompt {face} {framing} {holding} {keep} {pose} {shot}; the grid's {framing} {keep} {place} {shot} {shot 1–4}",
  same(slotsIn(T.POSE_PROMPT), ["face", "framing", "holding", "keep", "pose", "shot"]) && same(slotsIn(T.POSE_PROMPT_NO_FACE), ["face", "framing", "holding", "keep", "pose", "shot"]) &&
  same(slotsIn(T.GRID_PROMPT), ["framing", "keep", "place", "shot", "shot 1", "shot 2", "shot 3", "shot 4"]), [slotsIn(T.POSE_PROMPT), slotsIn(T.GRID_PROMPT)]);
check("A the optional parts in [ ]: she holds … / Keep these details … (pose); Keep these details … in every panel (grid)",
  T.POSE_PROMPT.endsWith("This photo: {shot}, {framing}. [In image 1 she holds: {holding}; she keeps holding it the same way. ][Keep these details from image 1: {keep}. ]Her face in image 1: {face}; show her face only as much as image 1 does. The change in this photo: {pose}.") &&
  T.POSE_PROMPT_NO_FACE.endsWith("[Keep these details from image 1: {keep}. ]Her face is not visible in image 1 ({face}) and stays hidden: she does not turn toward the camera and no face is shown or invented. The change in this photo: {pose}.") &&
  T.GRID_PROMPT.endsWith("Image 1: {shot}, {place}, {framing}.[ Keep these details from image 1 in every panel: {keep}.]\n\nTop-left panel: {shot 1}\nTop-right panel: {shot 2}\nBottom-left panel: {shot 3}\nBottom-right panel: {shot 4}"),
  [T.POSE_PROMPT.slice(-300), T.GRID_PROMPT.slice(-260)]);
check("A the code's wording is untouched: mergedPrompt = mergedPromptWith with no texts (every plan shape)",
  [[["big", "moment", "pro"], 2], [[], 2], [["pro"], 6], [["big", "angle", "spot"], 3], [["angle"], 1]].every(([s, n]) => P.mergedPrompt(s as Any, n as number) === P.mergedPromptWith(s as string[], n as number)));

// ── B. the fill = the code ───────────────────────────────────────────────────────────────────────────────────────────
const A0 = sample.analysis as Any;
const readings: Any[] = [
  A0,
  { ...A0, face_visible: "partial" },
  { ...A0, face_visible: "hidden", face_notes: "not visible, she faces the mirror away." },
  { ...A0, holding: "phone in right hand..." },
  { ...A0, holding: "  None " },
  { ...A0, holding: "" },
  { ...A0, holding: "..." },
  { ...A0, keep: [] },
  { ...A0, keep: ["", "hair over the left shoulder", ""] },
  { ...A0, framing: "close arm's-length selfie, head to chest..", shot: "" },
  { ...A0, face_notes: "", framing: "" },
  { ...A0, keep: ["a {pose} in a value", "[sic]"], holding: "a glass of {shot}" },
];
const sentences = ["her free hand moves to her hair.", "she laughs and looks down", "", "hand on hip... chin down"];
let poseOk = 0;
let poseAll = 0;
const poseBad: unknown[] = [];
for (const a of readings) {
  for (const s of sentences) {
    poseAll++;
    const want = P.buildSlidePrompt(a, s);
    const got = T.slidePromptWith(a, s, "big", { v: 1, poses: { big: { prompt: T.POSE_PROMPT, promptNoFace: T.POSE_PROMPT_NO_FACE } } });
    if (got.prompt === want.prompt && got.useRef === want.useRef) poseOk++;
    else poseBad.push({ a: { fv: a.face_visible, holding: a.holding, keep: a.keep }, s, want: want.prompt.slice(-260), got: got.prompt.slice(-260) });
  }
}
check(`B the built-in picture prompts filled = buildSlidePrompt, byte for byte (${poseAll} readings × sentences: face full / partial / hidden, holding, keep, dots, empties)`, poseOk === poseAll, poseBad.slice(0, 2));
const gr = (o: Partial<Any> = {}): Any => ({ shot: " photo taken by someone else ", place: "beach at sunset", framing: "waist-up, eye level...", keep: [" white bikini ", "", "the pier."], shots: ["A one.", " B two ", "C three", "D four."], ...o });
const grids = [gr(), gr({ keep: [] }), gr({ keep: ["  "] }), gr({ framing: "" }), gr({ shots: ["{place} in a shot", "b", "c", "d"] })];
check("B the grid prompt filled = gridPrompt, byte for byte (keep, an empty keep, dots, spaces, a slot in a value)",
  grids.every((r) => T.gridPromptWith(r, { v: 1, grid: { prompt: T.GRID_PROMPT } }) === G.gridPrompt(r)), grids.map((r) => [T.gridPromptWith(r, { v: 1, grid: { prompt: T.GRID_PROMPT } }).slice(-200), G.gridPrompt(r).slice(-200)]).filter(([x, y]) => x !== y));
check("B fillSlots: a [ ] without a slot is plain text; a [ ] whose slot has nothing goes; a slot of the other kind stays; values are never read again",
  T.fillSlots("A [b] {pose}[ c {keep}.] {place} {shot}", { pose: "P {shot}", keep: null, shot: "S" }) === "A [b] P {shot} {place} S" &&
  T.fillSlots("[x {holding}]", { holding: "" }) === "x " && T.fillSlots("{shot 2}/{shot}", { shot: "a", "shot 2": "b" }) === "b/a");

// ── C. the default templates = no templates ──────────────────────────────────────────────────────────────────────────
const LIST0 = CT.mergeCarouselTemplates([]);
const PLAN = TY.DEFAULT_PLAN;
check("C the press with the built-ins sends no templates (templatesInputOf → null; every plan, with and without grids)",
  [PLAN, { styles: ["pro"], perStyle: 6 }, null].every((pl) => [0, 1, 3].every((g) => CT.templatesInputOf(LIST0, pl as Any, g) === null)));
const press = { picture: { url: "https://storage.example/p.jpg", kind: "image" as const, label: "x", from: "y" }, characterId: "c1", faceAssetId: "f1", plan: E.planOf(E.DEFAULT_PLAN_STATE), grids: 1, bust: "b1" };
check("C the run body with no templates is CB4's (no `templates` key); with them, one more key",
  !("templates" in E.carouselRunBody(press, "r1").body.inputs) && same(Object.keys(E.carouselRunBody({ ...press, templates: { v: 1, reading: "x" } }, "r1").body.inputs), ["photo", "characterId", "faceAssetId", "plan", "grid", "bust", "templates"]));
/** the built-in texts sent explicitly (what a press would send if it sent everything) */
const FULL: Any = {
  v: 1, reading: P.ANALYSE,
  poses: Object.fromEntries((["now", "big", "moment", "pro"] as const).map((s) => [s, { ...(s === "now" ? {} : { ask: P.GEMINI_STYLES[s] }), prompt: T.POSE_PROMPT, promptNoFace: T.POSE_PROMPT_NO_FACE }])),
  grid: { ask: G.GRID_READER, prompt: T.GRID_PROMPT },
};
const PHOTO = "https://storage.example/photo.jpg";
const FACE = "https://storage.example/face.png";
for (const [code, tag] of [[readingJs, "module"], [(i: Obj) => runScriptCode(SCRIPTS["carousel/reading"], i), "the bundle"]] as const) {
  const r0 = code({ plan: PLAN, photo: PHOTO });
  const r1 = code({ plan: PLAN, photo: PHOTO, templates: FULL });
  check(`C reading (${tag}): the built-in texts explicitly = none — text, parts, response_format, styles, slides`,
    r0.text === r1.text && same(r0.parts, r1.parts) && same(r0.response_format, r1.response_format) && same(r0.styles, r1.styles) && same(r0.slides, r1.slides) && r0.templates === null && r1.templates !== null,
    { t0: r0.text.length, t1: r1.text.length });
  check(`C reading (${tag}): with none = prompts.ts (mergedPrompt + analysisJsonSchema)`, r0.text === P.mergedPrompt(["big", "moment", "pro"], 2) && same(r0.response_format.json_schema.schema, P.analysisJsonSchema(["big", "moment", "pro"], 2)));
}
const answer = (fv: string) => ({ ...sample.analysis, face_visible: fv, poses: sample.poses });
for (const fv of ["full", "partial", "hidden"]) {
  const reading = readingJs({ plan: PLAN, photo: PHOTO, templates: FULL });
  const p0 = planJs({ answer: answer(fv), styles: reading.styles, slides: reading.slides, photo: PHOTO, face: FACE, usd: 0.004 });
  const p1 = planJs({ answer: answer(fv), styles: reading.styles, slides: reading.slides, photo: PHOTO, face: FACE, usd: 0.004, templates: reading.templates });
  const p2 = runScriptCode(SCRIPTS["carousel/plan"], { answer: answer(fv), styles: reading.styles, slides: reading.slides, photo: PHOTO, face: FACE, usd: 0.004, templates: reading.templates }) as Any;
  check(`C plan (face ${fv}): the built-in texts explicitly = none — every slide's prompt and pictures, byte for byte (module and bundle)`,
    same(p0.slides, p1.slides) && same(p0.slides, p2.slides) && p0.slides.length === 8 && p0.slides.every((s: Any) => s.prompt === P.buildSlidePrompt(answer(fv) as Any, s.sentence).prompt),
    p0.slides.map((s: Any, i: number) => s.prompt === p1.slides[i].prompt));
}
{
  const extras = [{ url: "https://storage.example/bust.png", label: SWAP_BUST_LABEL, assetId: "b" }];
  const g0 = gridReadingJs({ photo: PHOTO, face: FACE, extras });
  const g1 = gridReadingJs({ photo: PHOTO, face: FACE, extras, templates: FULL });
  const ans = { shot: "mirror selfie", place: "bathroom", framing: "thigh-up.", keep: ["white towel"], shots: ["a", "b", "c", "d"] };
  const q0 = gridPromptJs({ answer: ans, grid: 2, images: g0.images, usd: 0.004 });
  const q1 = gridPromptJs({ answer: ans, grid: 2, images: g1.images, usd: 0.004, template: g1.template });
  check("C the grid's scripts: the built-in texts explicitly = none — the reading's parts and format, the grid prompt (= gridPrompt), the items",
    same(g0.parts, g1.parts) && same(g0.response_format, g1.response_format) && g0.template === null && g1.template === T.GRID_PROMPT && same(q0, q1) && q0.prompt === G.gridPrompt((G.checkGridReading(ans) as Any).reading) && g0.text === G.GRID_READER,
    [q0.prompt.slice(-120), q1.prompt.slice(-120)]);
}

// ── D. a custom position ─────────────────────────────────────────────────────────────────────────────────────────────
const now0 = "2026-12-02T01:00:00.000Z";
const POOL_ASK = "she moves to the pool's edge and sits with her feet in the water (say how she sits, her arms and her head)";
const POOL_PROMPT = "A single photo by the pool, the same woman as image 1. This photo: {shot}, {framing}. [Keep: {keep}. ]Her face: {face}. The new pose: {pose}.";
const pool: Any = { id: randomUUID(), builtin: null, key: "pool", kind: "pose", name: "Pool", line: "She sits at the pool's edge.", ask: POOL_ASK, prompt: POOL_PROMPT, promptNoFace: POOL_PROMPT.replace("Her face: {face}.", "Her face stays hidden ({face})."), updatedAt: now0 };
const bigCopy: Any = { ...B[1], id: randomUUID(), ask: "a much bigger pose change — she turns fully toward the window", updatedAt: now0 };
const LIST = CT.mergeCarouselTemplates([pool, bigCopy]);
const defs = CT.positionDefsOf(LIST);
let st = E.copyPlanState(E.DEFAULT_PLAN_STATE);
st = E.togglePlan(st, "pool");
st = E.stepPlan(st, "pool", 1);
const plan = E.planOf(st, defs)!;
check("D the plan: Pool on (× 3) after the four, its count written (2 = none); the Grid's grids beside it",
  same(plan, { styles: ["now", "big", "moment", "pro", "pool"], perStyle: 2, counts: { pool: 3 } }) && E.gridsOf(st, defs) === 1, plan);
const tin = CT.templatesInputOf(LIST, plan, 1)!;
check("D the press's templates: Big's ask (only what differs), Pool's name and three texts; no reading (Now unedited), no grid",
  same(tin, { v: 1, poses: { big: { ask: bigCopy.ask }, pool: { name: "Pool", ask: POOL_ASK, prompt: pool.prompt, promptNoFace: pool.promptNoFace } } }), tin);
check("D the input passes its check; its own keys = [pool]", !("error" in T.checkTemplatesInput(tin)) && same(T.ownKeysOf(tin), ["pool"]));
const rd = readingJs({ plan, photo: PHOTO, templates: tin });
check("D the ONE reading: Big's line is the edit, Pool's joins as a pose style (3 per style), its key in the strict schema",
  rd.text.includes(`- "big": ${bigCopy.ask}\n`) && rd.text.includes(`- "pool": ${POOL_ASK}\n`) && rd.text.includes("in 4 styles, 3 per style") && rd.text.startsWith(P.ANALYSE) &&
  rd.text === P.mergedPromptWith(["big", "moment", "pro", "pool"], 3, { asks: { big: bigCopy.ask, pool: POOL_ASK } }) &&
  same(rd.response_format.json_schema.schema.properties.poses.required, ["big", "moment", "pro", "pool"]) && same(rd.slides.slice(-3).map((s: Any) => [s.style, s.n]), [["pool", 1], ["pool", 2], ["pool", 3]]) && rd.slides.length === 11,
  rd.text.slice(-700));
const poolAnswer = (fv: string) => ({ ...sample.analysis, face_visible: fv, poses: { ...(sample.poses as Obj), pool: ["sits on the edge, feet in the water.", "leans back on her hands", "kicks the water"] } });
const pl = planJs({ answer: poolAnswer("full"), styles: rd.styles, slides: rd.slides, photo: PHOTO, face: FACE, usd: 0.004, templates: rd.templates });
const poolSlide = pl.slides.find((s: Any) => s.style === "pool" && s.n === 1);
const a1 = poolAnswer("full") as Any;
check("D Pool's slide: its own prompt filled (the facts, keep, its sentence without the dot), her face with it; Big's slide unchanged (its prompt is the code's)",
  poolSlide.prompt === `A single photo by the pool, the same woman as image 1. This photo: ${a1.shot}, ${a1.framing}. Keep: ${a1.keep.join("; ")}. Her face: ${a1.face_notes}. The new pose: sits on the edge, feet in the water.` &&
  same(poolSlide.images, [PHOTO, FACE]) && pl.slides.find((s: Any) => s.style === "big").prompt === P.buildSlidePrompt(a1, (sample.poses as Any).big[0]).prompt, poolSlide.prompt);
const plh = planJs({ answer: poolAnswer("hidden"), styles: rd.styles, slides: rd.slides, photo: PHOTO, face: FACE, usd: 0.004, templates: rd.templates });
check("D her face hidden: Pool's face-hidden prompt, her picture only",
  plh.slides.find((s: Any) => s.style === "pool").prompt.includes("Her face stays hidden (") && same(plh.slides.find((s: Any) => s.style === "pool").images, [PHOTO]));
check("D the bundle = the module on the custom plan (reading and plan)",
  same(runScriptCode(SCRIPTS["carousel/reading"], { plan, photo: PHOTO, templates: tin }), rd) &&
  same(runScriptCode(SCRIPTS["carousel/plan"], { answer: poolAnswer("full"), styles: rd.styles, slides: rd.slides, photo: PHOTO, face: FACE, usd: 0.004, templates: rd.templates }), pl));
check("D without the templates the plan is refused in words (pool is no style the run knows)", (() => {
  try { readingJs({ plan, photo: PHOTO }); return false; } catch (e) { return String((e as Error).message).startsWith("Pick 1–7 different styles"); }
})());
const planSpec = BUILTINS.carousel.inputs.find((x) => x.key === "plan");
check("D the estimate counts Pool's slides (expect: the plan with the run's templates) — 11; without them unknown",
  expectCount(planSpec, plan, { plan, templates: tin }) === 11 && expectCount(planSpec, plan, { plan }) === null);
const body = E.carouselRunBody({ ...press, plan, templates: tin }, "r2").body;
const back = E.carouselOfRun({ inputs: body.inputs, studio: body.studio })!;
check("D Again: the run back in the bar with Pool on × 3", same(back.state.plan.own, { pool: { on: true, n: 3 } }) && back.state.plan.on.now && back.state.plan.grids === 1, back.state.plan);
const view = E.carouselRunOf({ status: "running", inputs: body.inputs, steps: [] } as Any);
check("D the run read back: Pool's slides named by the run's templates (“Pool 1” … “Pool 3”), after Pro's",
  same(view.slides.filter((s) => s.style === "pool").map((s) => s.tag), ["Pool 1", "Pool 2", "Pool 3"]) && view.slides.length === 11 + 4, view.slides.map((s) => s.tag));
const refused = (v: unknown) => { const c = T.checkTemplatesInput(v); return "error" in c ? c.error : null; };
const own13 = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`own${String.fromCharCode(97 + i)}`, { ask: "a", prompt: "p", promptNoFace: "q" }]));
check("D the input's refusals, in words: a key that is no word, a reserved one, an own without its three texts, a text too long, too many own, too big; none / {} = null",
  refused({ v: 1, poses: { "Pool!": { ask: "a", prompt: "p", promptNoFace: "q" } } })!.includes("not a position") &&
  refused({ v: 1, poses: { grid: { ask: "a" } } })!.includes("not a position") &&
  refused({ v: 1, poses: { pool: { ask: "a", prompt: "p" } } }) === "The position “pool” needs its three texts." &&
  refused({ v: 1, reading: "x".repeat(8001) })!.includes("at most 8000") &&
  refused({ v: 1, poses: own13 }) === "At most 12 positions of your own." &&
  refused({ v: 1, grid: { prompt: "x".repeat(8000) }, reading: "y".repeat(8000), poses: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`p${String.fromCharCode(97 + i)}`, { ask: "a".repeat(8000), prompt: "b".repeat(8000), promptNoFace: "c" }])) })!.includes("characters together") &&
  same(T.checkTemplatesInput(null), { input: null }) && same(T.checkTemplatesInput({ v: 1 }), { input: null }));
check("D the reading script refuses the same, in the same words (a port of checkTemplatesInput)", (() => {
  try { readingJs({ plan: PLAN, photo: PHOTO, templates: { v: 1, poses: { pool: { ask: "a" } } } }); return false; } catch (e) { return (e as Error).message === "The position “pool” needs its three texts."; }
})());
const tplSpec = BUILTINS.carousel.inputs.find((x) => x.key === "templates");
check("D the outline's `templates` input: json, optional, maxLength = TEMPLATE_LIMITS.input (the door refuses a bigger one)",
  !!tplSpec && tplSpec.type === "json" && !tplSpec.required && tplSpec.maxLength === T.TEMPLATE_LIMITS.input);
if (validatePresetValues) {
  const big = { v: 1, reading: "x".repeat(130000) };
  const r = (validatePresetValues as Any)(BUILTINS.carousel, { photo: PHOTO, characterId: randomUUID(), plan: PLAN, templates: big }, { mode: "run" });
  check("D the door: a json input over its maxLength is refused with the size (presets checkValue)", JSON.stringify(r).includes("it takes at most 120,000"), JSON.stringify(r).slice(0, 300));
}

// ── E. the store's rules ─────────────────────────────────────────────────────────────────────────────────────────────
const hiddenPro: Any = { ...B[3], id: randomUUID(), hidden: true, updatedAt: now0 };
const dupe: Any = { ...pool, id: randomUUID(), name: "Pool again", updatedAt: "2026-12-02T02:00:00.000Z" };
const broken: Any = { ...pool, id: randomUUID(), key: "half", promptNoFace: "", updatedAt: now0 };
const M = CT.mergeCarouselTemplates([bigCopy, hiddenPro, pool, dupe, broken]);
check("E merge: the copy replaces Big (its key and kind kept), Pro hidden leaves, the own after the pose built-ins and before the Grid, as in the bar (first of a key; an incomplete one out)",
  same(M.map((t) => [t.key, t.id === bigCopy.id ? "copy" : t.builtin ? "builtin" : "own"]), [["now", "builtin"], ["big", "copy"], ["moment", "builtin"], ["pool", "own"], ["grid", "builtin"]]) && M[3].id === pool.id,
  M.map((t) => [t.key, t.name]));
check("E the deleted defaults: Pro (as the built-in)", same(CT.hiddenCarouselBuiltins([bigCopy, hiddenPro, pool]).map((t) => t.id), ["builtin:pro"]));
// CM1 REPIN (2026-12-12): an own row's hidden flag is kept too (the bar's manager: "Shown" — kept out of the bar, not gone)
check("E read a stored row: a built-in's copy takes its key and kind; an own one its stored key; a Grid copy has no face-hidden prompt; a hidden flag kept (CM1: an own one's too)",
  (() => {
    const g = CT.readCarouselTemplate("x", "My grid", { builtin: "grid", ask: "a", prompt: "p", promptNoFace: "q", line: "l" }, now0);
    const o = CT.readCarouselTemplate("y", "Pool", { key: "pool", ask: "a", prompt: "p", promptNoFace: "q", hidden: true }, now0);
    return g.key === "grid" && g.kind === "grid" && g.promptNoFace === "" && o.key === "pool" && o.kind === "pose" && o.hidden === true && o.builtin === null;
  })());
check("E a new position's key from its name: Pool → pool; taken → pool2; a style's name → big2; digits only → position; accents dropped",
  CT.ownKeyFor("Pool", []) === "pool" && CT.ownKeyFor("Pool", ["pool"]) === "pool2" && CT.ownKeyFor("Big", []) === "big2" && CT.ownKeyFor("Grid", []) === "grid2" &&
  CT.ownKeyFor("123", []) === "position" && CT.ownKeyFor("Café night", []) === "cafenight" && T.OWN_KEY_RE.test(CT.ownKeyFor("A very long name for a position here", [])));
check("E the refusals: a name, each text, the Grid needs no face-hidden prompt",
  CT.carouselTemplateRefusal({ name: "", ask: "a", prompt: "p", promptNoFace: "q" }) === "Give it a name." &&
  CT.carouselTemplateRefusal({ name: "X", ask: "a", prompt: "p", promptNoFace: "" }) === "Write “The picture prompt with her face hidden”." &&
  CT.carouselTemplateRefusal({ name: "X", kind: "grid", ask: "a", prompt: "p" }) === null &&
  CT.carouselTemplateRefusal({ name: "X", ask: "a".repeat(8001), prompt: "p", promptNoFace: "q" })!.includes("at most 8000"));

// the store on a fake workflow_presets
type Row = Record<string, Any>;
const at = (r: Row, c: string): unknown => (c.startsWith("values->>") ? r.values?.[c.slice(9)] ?? null : r[c]);
class Q implements PromiseLike<{ data: unknown; error: unknown }> {
  private op = "select";
  private f: ((r: Row) => boolean)[] = [];
  private payload: Any = null;
  private one = false;
  private lim = Infinity;
  private ord: { c: string; asc: boolean } | null = null;
  constructor(private db: Fake, private table: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.f.push((r) => at(r, c) === v); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.ord = { c, asc: o?.ascending !== false }; return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.one = true; return this; }
  insert(r: Row) { this.op = "insert"; this.payload = r; return this; }
  update(p: Row) { this.op = "update"; this.payload = p; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, Bx>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => Bx | PromiseLike<Bx>) | null) {
    return Promise.resolve(this.run()).then(ok, no);
  }
  private run() {
    const t = (this.db.rows[this.table] ??= []);
    const c = <X,>(x: X): X => JSON.parse(JSON.stringify(x));
    if (this.op === "insert") {
      t.push(c(this.payload));
      return { data: this.one ? c(this.payload) : [c(this.payload)], error: null };
    }
    const hit = t.filter((r) => this.f.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, c(this.payload));
      return { data: hit.map(c), error: null };
    }
    if (this.op === "delete") {
      this.db.rows[this.table] = t.filter((r) => !hit.includes(r));
      return { data: hit.map(c), error: null };
    }
    let out = hit.map(c);
    if (this.ord) out.sort((a, b) => (String(a[this.ord!.c]) < String(b[this.ord!.c]) ? -1 : 1) * (this.ord!.asc ? 1 : -1));
    out = out.slice(0, this.lim);
    return { data: this.one ? out[0] ?? null : out, error: null };
  }
}
class Fake {
  rows: Record<string, Row[]> = { workflow_presets: [] };
  from(t: string) { return new Q(this, t); }
  rpc() { return Promise.resolve({ data: null, error: { code: "PGRST202", message: "no trash here" } }); }
}
{
  const db = new Fake();
  const admin = db as Any;
  const U = "acc-1";
  const OTHER = "acc-2";
  db.rows.workflow_presets.push({ id: randomUUID(), user_id: OTHER, workflow_slug: "studio:carousel", name: "Theirs", values: { key: "theirs", ask: "a", prompt: "p", promptNoFace: "q" }, updated_at: now0 });
  db.rows.workflow_presets.push({ id: randomUUID(), user_id: U, workflow_slug: "studio:helper", name: "A helper one", values: { text: "x" }, updated_at: now0 });
  const big1 = await STORE.saveCarouselTemplate(admin, U, { builtin: "big", name: "Big", line: "", ask: "edited big", prompt: T.POSE_PROMPT, promptNoFace: T.POSE_PROMPT_NO_FACE });
  const big2 = await STORE.saveCarouselTemplate(admin, U, { builtin: "big", name: "Big", line: "", ask: "edited again", prompt: T.POSE_PROMPT, promptNoFace: T.POSE_PROMPT_NO_FACE });
  const p1 = await STORE.saveCarouselTemplate(admin, U, { name: "Pool", line: "x", ask: POOL_ASK, prompt: POOL_PROMPT, promptNoFace: POOL_PROMPT });
  const p2 = await STORE.saveCarouselTemplate(admin, U, { name: "Pool", line: "", ask: POOL_ASK, prompt: POOL_PROMPT, promptNoFace: POOL_PROMPT });
  const p1r = await STORE.saveCarouselTemplate(admin, U, { id: p1.id, name: "By the pool", line: "x", ask: POOL_ASK, prompt: POOL_PROMPT, promptNoFace: POOL_PROMPT });
  const mine = () => db.rows.workflow_presets.filter((r) => r.user_id === U && r.workflow_slug === "studio:carousel");
  check("E store: a built-in's edit = ONE copy row (made, then updated); a new own position gets its key (pool, then pool2); a rename keeps the key",
    big1.id === big2.id && big2.ask === "edited again" && big2.builtin === "big" && p1.key === "pool" && p2.key === "pool2" && p1r.key === "pool" && p1r.name === "By the pool" && mine().length === 3,
    mine().map((r) => [r.name, r.values]));
  const listed = await STORE.listCarouselTemplates(admin, U);
  check("E store: the list is the account's own rows only (not another account's, not the helper's)", listed.length === 3 && listed.every((t) => t.key !== "theirs"));
  let refusal = "";
  try { await STORE.saveCarouselTemplate(admin, U, { builtin: "angle", name: "Angle", ask: "a", prompt: "p", promptNoFace: "q" }); } catch (e) { refusal = (e as Error).message; }
  check("E store: no built-in Angle (the engine's five only)", refusal === "No such built-in template.");
  await STORE.hideCarouselBuiltin(admin, U, "big");
  await STORE.hideCarouselBuiltin(admin, U, "builtin:moment");
  const afterHide = await STORE.listCarouselTemplates(admin, U);
  check("E store: hide Big (its copy flagged, edits kept) and Moment (a marker row) → both leave the list, both in Deleted defaults",
    same(CT.mergeCarouselTemplates(afterHide).map((t) => t.key), ["now", "pro", "pool", "pool2", "grid"]) && same(CT.hiddenCarouselBuiltins(afterHide).map((t) => t.key), ["big", "moment"]),
    [CT.mergeCarouselTemplates(afterHide).map((t) => [t.key, t.createdAt, t.updatedAt]), CT.hiddenCarouselBuiltins(afterHide).map((t) => t.key)]);
  await STORE.restoreCarouselBuiltin(admin, U, "big");
  await STORE.restoreCarouselBuiltin(admin, U, "moment");
  const afterBack = CT.mergeCarouselTemplates(await STORE.listCarouselTemplates(admin, U));
  check("E store: Bring back — Big comes back as the account's copy (its edit), Moment as the built-in (the marker row gone)",
    afterBack.find((t) => t.key === "big")!.ask === "edited again" && afterBack.find((t) => t.key === "moment")!.id === "builtin:moment" && mine().length === 3);
  const gone = await STORE.deleteCarouselTemplate(admin, U, big1.id);
  const gone2 = await STORE.deleteCarouselTemplate(admin, U, p2.id);
  const theirs = db.rows.workflow_presets.find((r) => r.user_id === OTHER)!;
  const notMine = await STORE.deleteCarouselTemplate(admin, U, theirs.id);
  const final = CT.mergeCarouselTemplates(await STORE.listCarouselTemplates(admin, U));
  check("E store: Back to the original (the copy deleted → the built-in Big), an own one deleted; another account's row is not ours to delete",
    gone && gone2 && !notMine && final.find((t) => t.key === "big")!.id === "builtin:big" && same(final.map((t) => t.key), ["now", "big", "moment", "pro", "pool", "grid"]));
}

// ── F. the bar ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const L = CT.mergeCarouselTemplates([bigCopy, hiddenPro, pool]);
  const d = CT.positionDefsOf(L);
  const rows = E.positionsOf(st, true, d);
  check("F the rows: Now, Big (edited), Moment, Pool (yours, × 3, on), then the Grid last; Pro deleted → not offered",
    same(rows.map((r) => [r.style, r.name, r.edited, r.own, r.grid, r.on, r.count]), [
      ["now", "Now", false, false, false, true, "2"], ["big", "Big", true, false, false, true, "2"], ["moment", "Moment", false, false, false, true, "2"],
      ["pool", "Pool", false, true, false, true, "3"], ["grid", "Grid", false, false, true, true, "× 1"],
    ]), rows.map((r) => [r.style, r.name, r.edited, r.own, r.count]));
  check("F the built-in rows keep the bar's short line; Pool's is its own line", rows[0].phone === E.STYLE_COPY.now.phone && rows[3].phone === pool.line && rows[4].phone === E.GRID_COPY.phone);
  check("F the plan follows the rows: Pro on in the state but deleted → not sent; Pool's count; the slides (2+2+2+3) + 4",
    same(E.planOf(st, d), { styles: ["now", "big", "moment", "pool"], perStyle: 2, counts: { pool: 3 } }) && E.slideCountOf(st, d) === 13);
  check("F with no templates the rows are CB4's five (BUILTIN_POSITIONS = the merged built-ins' defs, the same words)",
    same(E.positionsOf(E.DEFAULT_PLAN_STATE).map((r) => [r.style, r.name, r.phone, r.meaning]), E.positionsOf(E.DEFAULT_PLAN_STATE, true, CT.positionDefsOf(LIST0)).map((r) => [r.style, r.name, r.phone, r.meaning])) &&
    same(E.planOf(E.DEFAULT_PLAN_STATE), E.planOf(E.DEFAULT_PLAN_STATE, CT.positionDefsOf(LIST0))));
  const stored = E.carouselSettingsOf({ pictures: [], face: null, plan: st });
  const again = E.carouselStateOf(stored);
  check("F the page keeps an own position (own: \"pool:1:3\") and reads it back; a page without one is as before; a bad key is dropped",
    stored.own === "pool:1:3" && same(again.plan.own, { pool: { on: true, n: 3 } }) && !("own" in E.carouselSettingsOf({ pictures: [], face: null, plan: E.DEFAULT_PLAN_STATE })) &&
    same(E.carouselStateOf({ own: "Big!:1:2,grid:1:2,big:1:2,pool:0:9" }).plan.own, { pool: { on: false, n: 6 } }));
  check("F Default resets the own positions off; an own position off is still the default; one on whose template is gone is too",
    E.isDefaultPlan(E.togglePlan(E.togglePlan(E.DEFAULT_PLAN_STATE, "pool"), "pool")) && !E.isDefaultPlan(st) &&
    !E.isDefaultPlan(E.togglePlan(E.DEFAULT_PLAN_STATE, "pool"), CT.positionDefsOf(L)) && E.isDefaultPlan(E.togglePlan(E.DEFAULT_PLAN_STATE, "pool"), CT.positionDefsOf(LIST0)));
}

// ── G. CM1: the models ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const MK = await import("@/lib/carousel/makers");
  const GEN = await import("@/lib/describeGenerate/generators");
  const CS = await import("@/lib/studio/carouselSteps");
  const UC = await import("@/components/studio/play/carousel/useCarousel");
  const { carouselItems } = await import("@/lib/studio/outputLightbox");
  const pic = { url: "https://storage.ascensuslab.com/u/her.jpg", kind: "image" as const, label: "Her", from: "Saved" };
  const plan = E.planOf(E.DEFAULT_PLAN_STATE)!;
  const RUN = "8d2a0000-0000-4000-8000-0000000000cc";
  const press = { picture: pic, characterId: "c-1", faceAssetId: "f-2", plan, grids: 1, bust: "x-2" };
  const nano = (q: string) => ({ pick: { maker: GEN.MAKERS.find((m) => m.id === MK.CAROUSEL_MAKER)!, tabled: true, state: "ok" as const, options: null, qualities: ["1K", "2K", "4K"] as Any }, q });
  const view = (pick: Any, asked: string, grid: boolean) => UC.callView(pick, asked as Any, grid, grid ? MK.CAROUSEL_GRID_SIZE : MK.CAROUSEL_SLIDE_SIZE);
  const dSlide = view(nano("1K").pick, "1K", false);
  const dGrid = view(nano("4K").pick, "4K", true);
  const dflt = E.carouselModelInputs({ reader: { id: MK.CAROUSEL_READER, name: E.CAROUSEL_READ_MODEL }, slide: dSlide.call, grid: dGrid.call });
  const today = E.carouselRunBody(press, RUN);
  const withNone = E.carouselRunBody({ ...press, models: dflt }, RUN);
  check("G a default press = today's body byte for byte: the defaults (Gemini 3.8 Flash, Nano Banana 2 at 1K and 4K) send no model input",
    same(dflt, {}) && dSlide.isDefault && dGrid.isDefault && dSlide.size === "3:4@1k" && dGrid.size === "3:4@4k" && JSON.stringify(withNone) === JSON.stringify(today) &&
    JSON.stringify(today.body.inputs) === JSON.stringify({ photo: pic.url, characterId: "c-1", faceAssetId: "f-2", plan, grid: 1, bust: "x-2" }),
    withNone.body.inputs);

  // a press with picks: Grok as reader, Seedream 5.0 Pro (wh) for the slides at 2K, a schema-read model for the grid; Nano at 2K = the size alone
  const seedPro = GEN.MAKERS.find((m) => m.id === "bytedance/seedream-v5.0-pro/edit")!;
  const sizes = [{ value: "1536*2048", label: "1536×2048" }, { value: "2048*2048", label: "2048×2048" }, { value: "3072*4096", label: "3072×4096" }];
  const sSeed = view({ maker: seedPro, tabled: true, state: "ok", options: sizes, qualities: ["1K", "2K", "4K"] }, "2K", false);
  const readMaker = { id: "vendor/some-image/edit", name: "Some Image Edit", images: "image_urls", max: 4, size: "ratio", ratios: ["3:4", "1:1"], resolutions: ["1k", "2k"], usd: { "1K": 0.03, "2K": 0.03, "4K": 0.03 }, fixed: {} } as Any;
  const gRead = view({ maker: readMaker, tabled: false, state: "ok", options: null, qualities: ["1K", "2K"] }, "4K", true);
  const picked = E.carouselModelInputs({ reader: { id: "x-ai/grok-4.7", name: "Grok 4.7" }, slide: sSeed.call, grid: gRead.call });
  const body = E.carouselRunBody({ ...press, models: picked }, RUN);
  check("G a press with picks: only the differing inputs, after the old ones, in order (reader · readerName · maker · makerName · size · gridMaker · gridMakerSpec · gridMakerName · gridSize)",
    JSON.stringify(Object.keys(body.body.inputs)) === JSON.stringify(["photo", "characterId", "faceAssetId", "plan", "grid", "bust", "reader", "readerName", "maker", "makerName", "size", "gridMaker", "gridMakerSpec", "gridMakerName", "gridSize"]) &&
    same(picked, { reader: "x-ai/grok-4.7", readerName: "Grok 4.7", maker: seedPro.id, makerName: "Seedream 5.0 Pro", size: "1536*2048", gridMaker: readMaker.id, gridMakerSpec: "image_urls|4|ratio", gridMakerName: "Some Image Edit", gridSize: "3:4@2k" }) &&
    JSON.stringify((body.body.studio as Obj).settings) === JSON.stringify((today.body.studio as Obj).settings),
    picked);
  const n2k = view(nano("2K").pick, "2K", false);
  check("G Nano Banana 2 at 2K sends the size alone (3:4@2k); its price is the table's 2K rate",
    same(E.carouselModelInputs({ slide: n2k.call }), { size: "3:4@2k" }) && !n2k.isDefault && n2k.usd === 0.042);

  // the refusals, in plain words
  const one = { ...readMaker, id: "vendor/one-pic/edit", name: "One Pic", max: 1, one: true };
  const r1 = view({ maker: one, tabled: false, state: "ok", options: null, qualities: ["1K", "2K"] }, "1K", false);
  const grok = GEN.MAKERS.find((m) => m.id.startsWith("xai/"))!;
  const gGrok = view({ maker: grok, tabled: true, state: "ok", options: null, qualities: ["1K", "2K"] }, "4K", true);
  const two = { ...readMaker, id: "vendor/two-pic/edit", name: "Two Pic", max: 2 };
  const gTwo = view({ maker: two, tabled: false, state: "ok", options: null, qualities: ["1K", "2K"] }, "4K", true);
  const reading = view({ maker: { ...readMaker, id: "vendor/x/edit" }, tabled: false, state: "reading", options: null, qualities: [] }, "1K", false);
  const none = view({ maker: { ...readMaker, name: "No Pics" }, tabled: false, state: "none", options: null, qualities: [] }, "1K", true);
  const whRead = view({ maker: seedPro, tabled: true, state: "ok", options: null, qualities: ["1K", "2K", "4K"] }, "1K", false);
  const noSize = view({ maker: seedPro, tabled: true, state: "ok", options: [{ value: "2048*2048", label: "x" }], qualities: ["2K"] }, "2K", false);
  check("G refusals: a slide model that takes 1 picture (a slide sends 2), a grid model that takes 2 (a grid sends 3), reading the model, no reference pictures, reading the sizes, no size at that quality in 3:4 — each in plain words, none sent",
    r1.why === "One Pic takes at most 1 picture; this sends 2 (her picture, her face) — pick another model" && r1.call === null &&
    gTwo.why === "Two Pic takes at most 2 pictures; this sends 3 (her picture, her face, her bust) — pick another model" &&
    reading.why === "Reading the model…" && none.why === "No Pics takes no reference pictures: pick another in Grid" &&
    whRead.why === "Reading the sizes…" && noSize.why === "Seedream 5.0 Pro has no 2K size in 3:4: pick another quality or model" && gGrok.why === null,
    [r1.why, gTwo.why, reading.why, none.why, whRead.why, noSize.why, gGrok.why]);
  check("G a grid model with no 4K goes at its highest, said in plain view (never a silent block): Grok → 2K",
    gGrok.quality === "2K" && gGrok.size === "3:4@2k" && gGrok.note === "Grok Image 2.0 Dev has no 4K: the grid goes at 2K" && dGrid.note === null &&
    E.qualityIn("2K", ["1K", "4K"]) === "1K" && E.qualityIn("1K", ["2K", "4K"]) === "2K" && E.qualityIn("4K", []) === null);

  // the page keeps the picks (only the differing ones) and a run gives them back. CT1 (repinned 12-18): the slides' and
  // the grid's models are each position's (picks.pos, the page's posModels); the reader as before; an old page's one
  // slides model is read into every pose position
  const st0 = E.carouselStateOf(undefined);
  const seedM = { id: seedPro.id, name: "Seedream 5.0 Pro", quality: "2K" as const };
  const nano1 = { id: MK.CAROUSEL_MAKER, name: "Nano Banana 2", quality: "1K" as const };
  const nano4 = { ...nano1, quality: "4K" as const };
  const withP = E.withPicks(E.withPositionModel(E.withPositionModel(st0, "big", seedM, nano1), "grid", { ...nano1, quality: "2K" }, nano4), { reader: MK.CAROUSEL_READER });
  const kept = E.carouselSettingsOf(withP);
  const oldPage = E.carouselStateOf({ maker: seedPro.id, quality: "2K", gridQuality: "2K" });
  check("G the page: picks kept as values only where they differ (reader at its default dropped); a default page has none of the keys; read back the same; CT1: each position's model in posModels, its template's = dropped; an old page's slides model → every pose position",
    same(withP.picks, { pos: { big: seedM, grid: { ...nano1, quality: "2K" } } }) && typeof kept.posModels === "string" && !("reader" in kept) && !("maker" in kept) &&
    same(E.carouselStateOf(kept).picks, withP.picks) && !["reader", "maker", "quality", "gridMaker", "gridQuality", "posModels"].some((k) => k in E.carouselSettingsOf(st0)) &&
    !("picks" in E.withPositionModel(E.withPositionModel(withP, "big", nano1, nano1), "grid", nano4, nano4)) &&
    same(oldPage.picks?.pos, { now: { ...seedM }, big: { ...seedM }, moment: { ...seedM }, pro: { ...seedM }, grid: { ...nano1, quality: "2K" } }),
    [withP.picks, oldPage.picks]);
  const back = E.carouselOfRun({ inputs: body.body.inputs, studio: body.body.studio });
  const backToday = E.carouselOfRun({ inputs: today.body.inputs, studio: today.body.studio });
  const draft = UC.carouselDraftOf({ model: "x", prompt: "", pictures: [], settings: {}, characterId: null, tries: 1 } as Any, { inputs: body.body.inputs, studio: body.body.studio });
  const seedOf = (k: string) => [k, { id: seedPro.id, name: "Seedream 5.0 Pro", quality: "2K" }];
  check("G a run read back (Use again · Open in Studio): its picks back in the bar — reader, the slides' model and quality from its size (CT1: on every position it made), the grid's; a default run has none",
    same(back?.state.picks, { reader: "x-ai/grok-4.7", pos: { ...Object.fromEntries(["now", "big", "moment", "pro"].map(seedOf)), grid: { id: readMaker.id, name: "Some Image Edit", quality: "2K" } } }) && !!backToday && !("picks" in backToday.state) &&
    same(UC.carouselIn(draft).picks, back?.state.picks), back?.state.picks);

  // the run's own words
  const names = E.carouselModelsOf(body.body.inputs);
  const RV = E.carouselRunOf({ status: "running", inputs: body.body.inputs, steps: [{ key: "read", status: "running", mapIndex: null }] });
  const gs = RV.slides.find((x) => x.grid)!;
  check("G the run's model words: its names and qualities (else the defaults'); the slides' words name them — no Nano Banana 2 / Gemini for a run that used others",
    same(names, { reader: "Grok 4.7", slides: "Seedream 5.0 Pro", grid: "Some Image Edit", slideQuality: "2K", gridQuality: "2K" }) &&
    same(E.carouselModelsOf(today.body.inputs), E.DEFAULT_MODEL_NAMES) &&
    E.slideWords(RV.slides[0], RV.read, RV.models) === "Grok 4.7 is reading the picture" &&
    E.slideWords({ ...gs, state: "making" }, RV.read, RV.models) === "Some Image Edit is making its 2K grid" &&
    E.slideWords({ state: "declined", error: null }, "done", RV.models) === "Declined by Seedream 5.0 Pro" &&
    E.slideWords({ state: "making", error: null, grid: { n: 1, panel: 1, reading: false } }, "done") === "Nano Banana 2 is making its 4K grid",
    names);
  const stepsView = {
    status: "done", inputs: body.body.inputs, steps: [
      { key: "read", status: "done", mapIndex: null, outputs: { usd: 0.006 } }, { key: "plan", status: "done", mapIndex: null, outputs: { slides: [{ style: "now", n: 1 }] } },
      { key: "edit", status: "done", mapIndex: 0, usd: 0.085, outputs: { image: "https://s/a.png" } }, { key: "edit", status: "done", mapIndex: null },
      { key: "gridRead", status: "done", mapIndex: null, outputs: { usd: 0.006 } }, { key: "gridPlan", status: "done", mapIndex: null, outputs: { prompt: "G" } },
      { key: "grid", status: "done", mapIndex: 0, usd: 0.03, outputs: { image: "https://s/g.png" } }, { key: "grid", status: "done", mapIndex: null },
      { key: "split", status: "done", mapIndex: null, outputs: { urls: ["https://s/1.png", "https://s/2.png", "https://s/3.png", "https://s/4.png"] } },
    ],
  };
  const sv = CS.carouselStepsOf(stepsView);
  const line = (k: string) => sv.steps.find((x) => x.key === k)?.line;
  check("G the steps' lines name the run's models: Meta prompt · Grok 4.7, Slides · Seedream 5.0 Pro · 2K, Grid · Some Image Edit · 2K",
    line("read") === "Grok 4.7 · $0.006" && line("slides") === "Seedream 5.0 Pro · 1 · 2K · $0.085" && line("gridRead") === "Grok 4.7 · $0.006" && line("grid") === "Some Image Edit · 2K · $0.03" && same(sv.models, names),
    sv.steps.map((x) => x.line));
  const lb = carouselItems(E.carouselRunOf(stepsView), { no: 1, engine: "Carousel", model: "Nano Banana 2" });
  const madeWith = (i: number) => lb[i]?.info?.find((r: Any) => r.label === "Made with")?.value;
  check("G the lightbox's Made with: the run's models (a grid's slide: its grid's model and quality)",
    madeWith(1) === "Seedream 5.0 Pro · 2K · 3:4" && madeWith(2) === "Some Image Edit · a 2K grid, cut in four", lb.map((x: Any) => x.info));
  const parts = CT.partsOf({ kind: "pose", key: "big" }, names);
  check("G the templates' parts name the bar's models (the defaults' words as before)",
    parts[0].title === "What Grok 4.7 is asked" && parts[1].model === "Seedream 5.0 Pro · 2K · her picture and her face" && CT.partsOf({ kind: "grid", key: "grid" }, names)[1].model === "Some Image Edit · 2K · her picture, her face, her bust" &&
    same(CT.partsOf({ kind: "pose", key: "big" }).map((x) => [x.title, x.model]), [["What Gemini is asked", "Gemini 3.8 Flash · with her picture"], ["The picture prompt · her face shows", "Nano Banana 2 · 1K · her picture and her face"], ["The picture prompt · her face hidden", "Nano Banana 2 · 1K · her picture only"]]),
    parts.map((x) => [x.title, x.model]));

  // the price with a picked model
  const p = E.carouselPriceOf({ n: 8, rate: sSeed.usd, grids: 1, gridRate: gRead.usd, readUsd: 0.006, names: { reader: "Grok 4.7", slides: "Seedream 5.0 Pro · 2K", grid: "Some Image Edit", gridQuality: "2K" } });
  check("G the price: slides × the picked model's rate (+ the grid's × its rate), the picked reader's readings; the tip names the models",
    Math.abs(p.usd - (8 * 0.085 + 0.006 + 0.03 + 0.006)) < 1e-9 &&
    p.tip === "8 slides × $0.085 (Seedream 5.0 Pro · 2K) on your Atlas key, plus the read ≈ $0.006 (Grok 4.7); 1 grid × $0.03 (Some Image Edit) at 2K (four slides each), plus its read ≈ $0.006" &&
    E.carouselPriceOf({ n: 8, grids: 1 }).tip === "8 slides × $0.028 on your Atlas key, plus the read ≈ $0.004 (Gemini 3.8 Flash); 1 grid × $0.056 at 4K (four slides each), plus its read ≈ $0.004",
    p.tip);

  const bar = readFileSync(join(ROOT, "src/components/studio/play/carousel/CarouselBar.tsx"), "utf8");
  const mgr = readFileSync(join(ROOT, "src/components/studio/play/carousel/TemplateManager.tsx"), "utf8");
  const page = readFileSync(join(ROOT, "src/components/studio/play/StudioPlay.tsx"), "utf8");
  // CB7 (2026-12-16, the shorter bar): each model one row, its Quality beside it (no Settings rows: PromptFoot's panel null)
  check("G the bar is built from the Studio's pieces: Describe & generate's rows (cs-sets dg-picks, LlmMenu, EnginePicker models only image-to-image), CB6 the plain model's foot (PromptFoot: why Generate can't go, the Inputs popup), CB7 each model's Quality beside it (no Settings rows), its MetaEditor's dialog for the manager (Shown ticks, + New template); CB6 the try's slide steps open as their model",
    /className="cs-sets dg-picks cb-picks" aria-label="The models" data-carousel-models/.test(bar) && /<LlmMenu llms=\{c\.llms\}/.test(bar) && (bar.match(/<EnginePicker compact kind="image" modelsOnly task="image-to-image"/g) ?? []).length === 1 &&
    /<PromptFoot\s/.test(bar) && /sent=\{c\.sent\}/.test(bar) && /settings=\{\{ panel: null,/.test(bar) &&
    // CT1 (repinned 12-18): one picker + Quality per position row (RowModel), none for the slides / grid in the foot
    /<Quality v=\{v\} label=\{t\.name\} onPick=\{\(q\) => c\.setRowModel\(t, \{ quality: q as SwapQuality \}\)\} \/>/.test(bar) && /<RowModel c=\{c\} t=\{t\} \/>/.test(bar) && !/setPick\("(maker|quality|gridMaker|gridQuality)"/.test(bar) && !/TemplatesDialog/.test(bar) &&
    /className="rs-dialog dg-editor"/.test(mgr) && /label="Shown"/.test(mgr) && /\+ New template/.test(mgr) && /<CarouselFoot c=\{carousel\} shared=\{foot\} \/>/.test(page) && /onOpenStep=\{\(key\) => carouselOpenStep\(shown\.id, key, shownNo\)\}/.test(page));

  // the manager's list: every template, its Shown tick
  const hiddenOwn: Any = { ...pool, id: randomUUID(), key: "beach", name: "Beach", hidden: true, createdAt: "2026-12-12T00:00:00Z" };
  const marker: Any = { id: randomUUID(), builtin: "moment", key: "moment", kind: "pose", name: "Moment", line: "", ask: "", prompt: "", promptNoFace: "", updatedAt: now0, hidden: true };
  const all = CT.managedCarouselTemplates([bigCopy, marker, pool, hiddenOwn]);
  check("G the manager: every template in the bar's order with its Shown tick — a deleted built-in (its texts the built-in's) and a kept-out own one listed, not shown; the bar leaves both out",
    same(all.map((t) => [t.key, t.shown]), [["now", true], ["big", true], ["moment", false], ["pro", true], ["pool", true], ["beach", false], ["grid", true]]) &&
    all[2].ask === CT.CAROUSEL_BUILTINS[2].ask && all[1].id === bigCopy.id &&
    same(CT.mergeCarouselTemplates([bigCopy, marker, pool, hiddenOwn]).map((t) => t.key), ["now", "big", "pro", "pool", "grid"]),
    all.map((t) => [t.key, t.shown]));
  const db = new Fake();
  const U = "acc-g";
  const own = await STORE.saveCarouselTemplate(db as Any, U, { name: "Beach", line: "", ask: "a", prompt: "p", promptNoFace: "q" });
  await STORE.setOwnCarouselHidden(db as Any, U, own.id, true);
  const hid = await STORE.listCarouselTemplates(db as Any, U);
  await STORE.setOwnCarouselHidden(db as Any, U, own.id, false);
  const shown = await STORE.listCarouselTemplates(db as Any, U);
  let refused = "";
  const copy = await STORE.saveCarouselTemplate(db as Any, U, { builtin: "big", name: "Big", line: "", ask: "a", prompt: "p", promptNoFace: "q" });
  try { await STORE.setOwnCarouselHidden(db as Any, U, copy.id, true); } catch (e) { refused = (e as Error).message; }
  check("G store: one of its own kept out of the bar (values.hidden, its texts kept) and back; a built-in's copy is not one of its own",
    hid.find((t) => t.id === own.id)?.hidden === true && hid.find((t) => t.id === own.id)?.ask === "a" && !shown.find((t) => t.id === own.id)?.hidden && refused === "No such template of your own.");
}

// ── H. CM1b: the price follows every change ──────────────────────────────────────────────────────────────────────────
{
  const MK = await import("@/lib/carousel/makers");
  const UC = await import("@/components/studio/play/carousel/useCarousel");
  const { BUILTINS } = await import("@/lib/workflows/builtins");
  const { registry } = await import("@/lib/workflows/nodes/index");
  const { estimateRun } = await import("@/lib/workflows/estimate");
  const { getLlmModel } = await import("@/lib/workflows/llmCatalog");
  const C = BUILTINS.carousel;
  const base = { photo: "https://storage.ascensuslab.com/uploads/u/her.jpg", characterId: "00000000-0000-4000-8000-000000000001", plan: { styles: ["now", "big", "moment", "pro"], perStyle: 2 }, grid: 1, bust: "00000000-0000-4000-8000-0000000000b0" };
  const priced = (v: Obj) => MK.carouselPricedDefinition(C, { ...base, ...v }, getLlmModel);
  const withOf = (d: Any, k: string) => d.steps.find((x: Any) => x.key === k).with;
  const est = (v: Obj): Any => estimateRun(priced(v), { ...base, ...v }, [], registry);
  const usdOf = (e: Any, k: string): number => e.steps.find((x: Any) => x.key === k).usd;
  check("H a default press is priced as before: no pick → the built-in itself (the same object), its estimate unchanged",
    priced({}) === C && priced({ reader: "", maker: " " }) === C && JSON.stringify(est({})) === JSON.stringify(estimateRun(C, base, [], registry)));
  const n2 = priced({ size: "3:4@2k" });
  check("H Nano Banana 2 at 2K: the slides' step = today's fields with resolution 2k; the grid's and the readings' as they were",
    JSON.stringify(withOf(n2, "edit")) === JSON.stringify({ ...withOf(C, "edit"), resolution: "2k" }) && JSON.stringify(withOf(n2, "grid")) === JSON.stringify(withOf(C, "grid")) && withOf(n2, "read") === withOf(C, "read"),
    [withOf(n2, "edit"), withOf(C, "edit")]);
  const SD = "bytedance/seedream-v5.5/edit";
  const sd = priced({ maker: SD, makerName: "Seedream 5.5 Edit", size: "1776*2368", gridMaker: SD, gridMakerName: "Seedream 5.5 Edit", gridSize: "2448*3264" });
  check("H a picked model: the step's fields = the recipe's call (Seedream 5.5 Edit: her pictures in its own field, still the step's reference; its size)",
    same(withOf(sd, "edit"), { model: SD, reference_images: "$item.images", prompt: "$item.prompt", size: "1776*2368", output_format: "png", characterId: "$inputs.characterId", analysisUsd: "$item.analysisUsd" }) &&
    withOf(sd, "grid").size === "2448*3264" && withOf(sd, "grid").model === SD && withOf(sd, "grid").reference_images === "$item.images",
    [withOf(sd, "edit"), withOf(sd, "grid")]);
  const rd = priced({ reader: "x-ai/grok-4.7" });
  check("H the reader: both readings priced on the picked one when it can read her picture in a schema; one the catalog lacks stays Gemini, as the run does",
    withOf(rd, "read").model === "x-ai/grok-4.7" && withOf(rd, "gridRead").model === "x-ai/grok-4.7" && withOf(priced({ reader: "nobody/blind" }), "read").model === withOf(C, "read").model);
  const e0 = est({}), e2 = est({ size: "3:4@2k" }), e4 = est({ size: "3:4@4k", gridSize: "3:4@1k" }), eSd = est({ maker: SD, size: "1776*2368" }), eRd = est({ reader: "x-ai/grok-4.7" });
  check("H the estimate follows the picks: slides at 2K / 4K cost more than at 1K, the grid at 1K less than at 4K, Seedream priced as Seedream, a picked reader's readings on it",
    usdOf(e2, "edit") > usdOf(e0, "edit") && usdOf(e4, "edit") > usdOf(e2, "edit") && usdOf(e4, "grid") < usdOf(e0, "grid") &&
    usdOf(eSd, "edit") > 0 && usdOf(eSd, "edit") !== usdOf(e0, "edit") && usdOf(eRd, "read") !== usdOf(e0, "read"),
    [usdOf(e0, "edit"), usdOf(e2, "edit"), usdOf(e4, "edit"), usdOf(e0, "grid"), usdOf(e4, "grid"), usdOf(eSd, "edit"), usdOf(e0, "read"), usdOf(eRd, "read")]);

  // the bar: the dry run's key and each call's rate
  const k = (o: Partial<{ characterId: string | null; models: Record<string, string>; slides: number; grids: number }>) => E.carouselRateKey({ characterId: "c-1", models: {}, slides: 8, grids: 1, ...o });
  check("H the bar's key: her, the models as sent, which calls — a count is not in it (it multiplies at once), a model / quality / reader is (asked again); none without her or with nothing to make",
    k({}) === k({ slides: 4, grids: 3 }) && k({}) !== k({ models: { size: "3:4@2k" } }) && k({ models: { size: "3:4@2k" } }) !== k({ models: { size: "3:4@4k" } }) &&
    k({}) !== k({ models: { reader: "x-ai/grok-4.7", readerName: "Grok 4.7" } }) && k({}) !== k({ grids: 0 }) && k({ characterId: null }) === "" && k({ slides: 0, grids: 0 }) === "");
  const v = (isDefault: boolean, call: unknown, usd = 0.042) => ({ isDefault, call, usd });
  check("H each call's rate: the dry run's when it priced that call (the default, or a picked model that goes), else the picked model's table rate, else the list's (null)",
    E.callRateOf(v(true, {}), 0.031) === 0.031 && E.callRateOf(v(true, {}), null) === null && E.callRateOf(v(false, { maker: "m" }), 0.0357) === 0.0357 &&
    E.callRateOf(v(false, { maker: "m" }), undefined) === 0.042 && E.callRateOf(v(false, null), 0.031) === 0.042);
  const src = readFileSync(join(ROOT, "src/components/studio/play/carousel/useCarousel.ts"), "utf8");
  check("H the bar asks the dry run with the press's models, keyed by carouselRateKey; its price takes callRateOf",
    /carouselRateKey\(\{ characterId: cid, models, slides: styleSlides, grids \}\)/.test(src) && /\.\.\.\(templates \? \{ templates \} : \{\}\), \.\.\.models \}/.test(src) &&
    /callRateOf\(v, k in ownCounts \? known\?\.pos\[k\] : known\?\.slide\)/.test(src) && /carouselPriceOf\(\{\s*n: styleSlides, rate: slideRate, grids, gridRate, readUsd,/.test(src) && typeof UC.callView === "function");
}

// ── I. CT1 (2026-12-18): each position its own model ─────────────────────────────────────────────────────────────────
{
  const MK = await import("@/lib/carousel/makers");
  const UC = await import("@/components/studio/play/carousel/useCarousel");
  const GEN = await import("@/lib/describeGenerate/generators");
  const { BUILTINS } = await import("@/lib/workflows/builtins");
  const { registry } = await import("@/lib/workflows/nodes/index");
  const { estimateRun } = await import("@/lib/workflows/estimate");
  const { getLlmModel } = await import("@/lib/workflows/llmCatalog");
  const { carousel: recipe } = await import("@/lib/recipes/carousel");
  const C = BUILTINS.carousel;
  const NB3 = "google/nano-banana-3/edit";
  const GPT = "openai/gpt-image-2.6/edit";
  const plan = { styles: ["now", "big", "moment", "pro"], perStyle: 2 };

  // the run's input, read leniently
  const sm = MK.slideModelsOf({ pro: { maker: NB3, makerName: "Nano Banana 3", size: "3:4@2k" }, big: { maker: GPT, makerSpec: "images|16|wh", makerName: "GPT Image 2.6" }, grid: { maker: NB3 }, "Bad!": { maker: NB3 }, now: { maker: "not a model" }, moment: "x" });
  check("I slideModels read leniently: a position key with a model id (its spec, name, size); the Grid, a bad key, a bad id, a non-object left out",
    same(sm, { pro: { maker: NB3, makerName: "Nano Banana 3", size: "3:4@2k" }, big: { maker: GPT, makerSpec: "images|16|wh", makerName: "GPT Image 2.6" } }) &&
    same(MK.slideModelsOf(null), {}) && same(MK.slideModelsOf([1]), {}), sm);
  const baseCall = { maker: undefined, makerSpec: undefined, size: undefined, characterId: "c-1" };
  check("I a slide's call: its position's model when slideModels names it (maker, spec, size), else the run's — the same object",
    same(MK.slideCallOf("pro", sm, baseCall), { ...baseCall, maker: NB3, makerSpec: undefined, size: "3:4@2k" }) && MK.slideCallOf("now", sm, baseCall) === baseCall && MK.slideCallOf(undefined, sm, baseCall) === baseCall);

  // the recipe: each slide on its position's model (stubbed steps — nothing runs, nothing is sent)
  const calls: Obj[] = [];
  const NBP = "google/nano-banana-pro/edit-developer";
  const inputs: Obj = { photo: "https://s/her.jpg", characterId: "c-1", faceAssetId: "f-1", plan, slideModels: { pro: { maker: NBP, makerName: "Nano Banana Pro Dev", size: "3:4@2k" } } };
  const slides = [{ style: "now", n: 1 }, { style: "pro", n: 1 }, { style: "big", n: 1 }].map((x, i) => ({ ...x, idx: i + 1, prompt: `P${i}`, images: ["https://s/her.jpg", "https://s/face.jpg"], analysisUsd: i === 0 ? 0.004 : null }));
  await recipe.run({
    input: (k: string) => inputs[k], outline: { steps: [{ key: "edit" }] },
    node: async () => ({ job: { characters: [{ face: { url: "https://s/face.jpg" } }] }, json: {}, usd: 0.004 }),
    code: async (k: string) => (k === "plan" ? { slides } : { parts: [1], response_format: {}, styles: plan.styles, slides: [], templates: null }),
    map: async (_k: string, items: Obj[], f: (x: Obj) => Obj) => { for (const it of items) calls.push(f(it)); return { image: [] }; },
    skip: async () => undefined,
  } as Any);
  check("I the recipe: Pro's slide goes on Nano Banana Pro at 2K, Now's and Big's on the run's Nano Banana 2 at 1K (today's fields)",
    calls.length === 3 && calls[1].model === NBP && calls[0].model === MK.CAROUSEL_MAKER && calls[0].resolution === "1k" && calls[2].model === MK.CAROUSEL_MAKER &&
    JSON.stringify(calls[0]) === JSON.stringify(MK.carouselCallFields("slide", { characterId: "c-1", prompt: "P0", images: slides[0].images, analysisUsd: 0.004 })),
    calls.map((c) => [c.model, c.resolution ?? c.size]));

  // the price: each such position its own map, counted by its slides
  const base = { photo: "https://storage.ascensuslab.com/uploads/u/her.jpg", characterId: "00000000-0000-4000-8000-000000000001", plan, grid: 1, bust: "00000000-0000-4000-8000-0000000000b0" };
  const vals = { ...base, slideModels: { pro: { maker: NBP, makerName: "Nano Banana Pro Dev", size: "3:4@2k" } } };
  const pd = MK.carouselPricedDefinition(C, vals, getLlmModel) as Any;
  const keys = pd.steps.map((x: Any) => x.key);
  const e = estimateRun(pd, vals, [], registry) as Any;
  const step = (k: string) => e.steps.find((x: Any) => x.key === k);
  const e0 = estimateRun(C, base, [], registry) as Any;
  const step0 = e0.steps.find((x: Any) => x.key === "edit");
  check("I the estimate: `edit` = the six slides left (Nano Banana 2), edit_pro = Pro's two on its model; the bar reads each one's rate; the rest of the press as before",
    keys.includes("edit") && keys.includes(MK.POSITION_STEP("pro")) && pd.steps.find((x: Any) => x.key === "edit").expect === 6 && pd.steps.find((x: Any) => x.key === "edit_pro").expect === 2 &&
    pd.steps.find((x: Any) => x.key === "edit_pro").with.model === NBP && Math.abs(step("edit").usd - (step0.usd / 8) * 6) < 1e-6 && step("edit_pro").usd > 0 &&
    Math.abs(E.positionRatesFromEstimate(e, { pro: 2 }).pro - step("edit_pro").usd / 2) < 1e-6 && Math.abs((E.slideRateFromEstimate(e, 6) ?? 0) - step0.usd / 8) < 1e-6 &&
    step("grid").usd === e0.steps.find((x: Any) => x.key === "grid").usd,
    [keys, step("edit")?.usd, step("edit_pro")?.usd, step0.usd]);

  // the bar's press: only the positions not on Nano Banana 2 at 1K
  const call = (maker: string, name: string, size: string, spec?: string) => ({ maker, name, size, ...(spec ? { spec } : {}) });
  const mi = E.carouselModelInputs({ positions: { now: call(MK.CAROUSEL_MAKER, "Nano Banana 2", "3:4@1k"), big: call(MK.CAROUSEL_MAKER, "Nano Banana 2", "3:4@2k"), pro: call(GPT, "GPT Image 2.6", "1536*2048", "images|16|wh") } });
  check("I the press: a position on Nano Banana 2 at 1K sends nothing; at 2K its size; another model its maker, spec, name and size — all in slideModels",
    same(mi, { slideModels: { big: { maker: MK.CAROUSEL_MAKER, makerName: "Nano Banana 2", size: "3:4@2k" }, pro: { maker: GPT, makerSpec: "images|16|wh", makerName: "GPT Image 2.6", size: "1536*2048" } } }) &&
    same(E.carouselModelInputs({ positions: { now: call(MK.CAROUSEL_MAKER, "Nano Banana 2", "3:4@1k") } }), {}), mi);

  // a run read back: its words and its picks
  const runInputs = { ...base, slideModels: mi.slideModels };
  const names = E.carouselModelsOf(runInputs);
  const back = E.carouselOfRun({ inputs: runInputs, studio: {} });
  check("I a run read back: the slides' words name every model it went on; Use again gives each position its model back",
    names.slides === "Nano Banana 2 · 1K, Nano Banana 2 · 2K, GPT Image 2.6 · 2K" && names.slideQuality === null && same(names.positions, { now: "Nano Banana 2 · 1K", big: "Nano Banana 2 · 2K", moment: "Nano Banana 2 · 1K", pro: "GPT Image 2.6 · 2K" }) &&
    same(back?.state.picks?.pos, { big: { id: MK.CAROUSEL_MAKER, name: "Nano Banana 2", quality: "2K" }, pro: { id: GPT, name: "GPT Image 2.6", quality: "2K" } }),
    [names, back?.state.picks]);

  // the templates: each has its model; the rows carry it; the bar's pick over it
  const nb3 = { id: NB3, name: "Nano Banana 3", quality: "2K" };
  const own = CT.readCarouselTemplate(randomUUID(), "Mirror", { key: "mirror", ask: "a", prompt: "p", promptNoFace: "q", model: nb3 }, now0);
  const bad = CT.readCarouselTemplate(randomUUID(), "Mirror", { key: "mirror", ask: "a", prompt: "p", promptNoFace: "q", model: { id: "nope" } }, now0);
  const list = CT.mergeCarouselTemplates([own]);
  const defs = CT.positionDefsOf(list);
  const rows = E.positionsOf(E.DEFAULT_PLAN_STATE, true, defs);
  const mirror = rows.find((r) => r.style === "mirror")!;
  check("I a template's model: stored (values.model) or the built-ins' Nano Banana 2 (1K, the Grid 4K); a bad one = the default; every row carries its template's",
    same(own.model, nb3) && same(bad.model, CT.defaultTemplateModel("pose")) && same(CT.CAROUSEL_BUILTINS.find((t) => t.key === "grid")!.model, { id: MK.CAROUSEL_MAKER, name: "Nano Banana 2", quality: "4K" }) &&
    same(mirror.model, nb3) && same(rows[0].model, { id: MK.CAROUSEL_MAKER, name: "Nano Banana 2", quality: "1K" }) && same(E.BUILTIN_POSITIONS.map((d) => d.model.quality), ["1K", "1K", "1K", "1K", "4K"]) &&
    CT.carouselTemplateRefusal({ name: "x", ask: "a", prompt: "p", promptNoFace: "q", model: { id: "nope" } }) !== null && CT.carouselTemplateRefusal({ name: "x", ask: "a", prompt: "p", promptNoFace: "q", model: nb3 }) === null,
    [own.model, bad.model, mirror.model]);
  const st = E.withPositionModel(E.carouselStateOf(undefined), "now", { id: GPT, name: "GPT Image 2.6", quality: "2K" }, rows[0].model);
  check("I the bar's pick on a row is over its template's model (only that row); back to the template's drops it",
    E.modelOfRow(rows[0], st.picks).id === GPT && E.modelOfRow(rows[1], st.picks).id === MK.CAROUSEL_MAKER && E.modelOfRow(mirror, st.picks) === mirror.model &&
    !("picks" in E.withPositionModel(st, "now", rows[0].model, rows[0].model)) && !("picks" in E.withTemplateModels(st)));

  // the store keeps a template's model (and keeps it on an edit that does not name one)
  const db = new Fake();
  const admin = db as Any;
  const saved = await STORE.saveCarouselTemplate(admin, "acc-ct1", { name: "Mirror", ask: "a", prompt: "p", promptNoFace: "q", model: nb3 });
  const edited = await STORE.saveCarouselTemplate(admin, "acc-ct1", { id: saved.id, name: "Mirror 2", ask: "a2", prompt: "p", promptNoFace: "q" });
  const moved = await STORE.saveCarouselTemplate(admin, "acc-ct1", { id: saved.id, name: "Mirror 2", ask: "a2", prompt: "p", promptNoFace: "q", model: { id: GPT, name: "GPT Image 2.6", quality: "1K" } });
  const bigCopy = await STORE.saveCarouselTemplate(admin, "acc-ct1", { builtin: "pro", name: "Pro", ask: T.builtinPoseTexts("pro").ask, prompt: T.POSE_PROMPT, promptNoFace: T.POSE_PROMPT_NO_FACE, model: nb3 });
  check("I the store: a new template keeps its model; an edit without one keeps it; one with another moves it; a built-in's copy may change only its model (its texts the built-in's: no templates sent)",
    same(saved.model, nb3) && same(edited.model, nb3) && moved.model.id === GPT && same(bigCopy.model, nb3) &&
    CT.templatesInputOf(CT.mergeCarouselTemplates([bigCopy]), TY.DEFAULT_PLAN, 0) === null,
    [saved.model, edited.model, moved.model]);

  // the bar's source: the row's picker, the manager's Model row
  const bar = readFileSync(join(ROOT, "src/components/studio/play/carousel/CarouselBar.tsx"), "utf8");
  const mgr = readFileSync(join(ROOT, "src/components/studio/play/carousel/TemplateManager.tsx"), "utf8");
  check("I the bar: each row's picker = the Studio's Engine picker (models only, image-to-image) with its Quality and Reset; the manager's Model row saves with the template",
    /function RowModel\(/.test(bar) && /onPick=\{\(id\) => c\.setRowModel\(t, \{ id \}\)\}/.test(bar) && /data-row-model-reset/.test(bar) &&
    /data-template-model=/.test(mgr) && /model: \{ \.\.\.form\.model, quality: quality \?\? form\.model\.quality \}/.test(mgr) && typeof UC.callView === "function" && !!GEN.MAKERS.length);
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("FAILED:\n  " + fails.join("\n  "));
  process.exit(1);
}
