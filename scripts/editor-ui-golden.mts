// The workflow editor's golden (slice U4, 2026-10-07 — the designer's handoff design/handoff-workflows-2026-10-07/CHANGES.md
// "Editor · turn 4"; RAW, slice S4a 2026-10-07 — docs/WORKFLOWS_RAW.md). Offline, no network, no browser: the editor's PURE
// core (src/components/workflows/editor/graph.ts + layout.ts + meta.ts, src/components/runs/callView.ts) on the four
// SYSTEM workflows (src/lib/workflows/builtins — RAW, version 3, validated against the real node registry at import) and
// small boards.
//   §A the graph ↔ the definition: definition → graph → definition is the identity on the four system workflows (every
//      reference re-derived from its wire), the wire counts, deep references keep their tail, $map / $when ports; each
//      system workflow DRAWS: every step a node, every wire resolves, no "gone" port, the editor's own check finds nothing
//      (with the nodes' real shapes — the LLM's for its model, the GPU worker's, the script's own declaration)
//   §B edits: connect (whole, append into a list port, a new output), disconnect (a list entry, a whole port, an output,
//      map / when), removeNode (every wire from it, its board entry), placeNode, freeKey; a SCRIPT's ports: read from
//      `with.ports` client-side = the node's own shape (every type, required / optional, the outputs, the refusals), a
//      removed input drops its wire, a renamed input keeps it, a renamed output re-points its readers
//   §C the port type table: fieldTakes = the validator's own rule 9 (validateDefinition on a probe registry, every carry ×
//      every field), wireTakes ⊆ fieldTakes ("a wire only takes the same type"), the words; a script's declared port
//      takes an output of its own type
//   §D the layout: Tidy is deterministic (same board twice, the columns of the Video workflow), boxOf's rows (the
//      prototype's numbers), resize minimums, fitView, wirePath; Tidy fits every system workflow (no two nodes overlap)
//   §E the banner: a ValidationResult → the words ("1 problem · …", "No problems · 11 steps · every wire matches its
//      type"), the server paths → nodes, the editor's own problems (a model switch drops a wired port → "the clip’s wire
//      has nowhere to go — Claude Sonnet 5.5 doesn’t read video" + "Back to Gemini 3.8 Flash" · "Remove the wire"; a
//      video port nothing gives → "step 3 needs a video — nothing gives one" · "step 2 gives an image"; a type mismatch)
//   §F motion: each step status → queued / running / done / failed, the wires' look, a Workflow step from its inlined steps
//   §G the node's words: kind · model, the sub line, the rate, the selector, the step's own title leading; an LLM's
//      ports (user / parts / pictures / video / audio by the model; system, response_format, the sampling fields in the
//      inspector only); "runs when · Analyze the clip with Gemini is on"
//   §H the system workflow in the editor: the meta (editable, no lock), the header's words, the save-as-copy answer
//   §I what went in / what came out: callView on an LLM step's `request` / `response`, a script's inputs → outputs
//   §J the words: no "Prompt enhance" / "recipe" / "renderer" anywhere in the editor or the run view
//        npm run editor:ui-golden   (exit 0 = N/N OK)

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { searchRows } from "@/components/workflows/editor/AddNodePalette";

// throwaway settings, set before the registry reads them (the nodes golden's own; no value here is real)
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
process.env.R2_BUCKET = "golden-bucket";
process.env.ATLAS_KEY_SECRET = "editor-ui-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "golden-stub-not-a-key";
process.env.RUNPOD_API_KEY = "golden-stub-runpod-key";
process.env.RUNPOD_SWAP_ENDPOINT = "goldenendpoint";
process.env.ATLAS_WEBHOOK_BASE_URL = "https://www.realstagram.ai";
process.env.RUNPOD_WEBHOOK_TOKEN = "golden-hook-token";

import type { NodeDef, NodeRegistry, NodeShape, OutputType, InputType, RunView, StepSpec, WorkflowDefinition, StepStatus } from "@/lib/workflows/types";
import { OUTPUT_TYPES, WORKFLOW_WORDS } from "@/lib/workflows/types";
import {
  INSPECTOR_ONLY,
  OUT_ID,
  SCRIPT_PORT_FIELD,
  SELECTORS,
  bannerFromValidation,
  bannerOf,
  boardMotion,
  boardPorts,
  carryType,
  connect,
  definitionToGraph,
  disconnect,
  boardKeyOf,
  editScriptPorts,
  entryTakes,
  fieldCarry,
  fieldTakes,
  fieldTypeWord,
  freeKey,
  graphToDefinition,
  headWords,
  inId,
  inputCarry,
  inputTypeWord,
  localProblems,
  motionOf,
  nodeHead,
  noChoice,
  nodeIdOfBoardKey,
  okBanner,
  outputCarry,
  placeNode,
  readScriptPorts,
  removeNode,
  scriptShape,
  serverProblems,
  stId,
  stepPorts,
  whenWords,
  wireMotion,
  wireTakes,
  type Carry,
  type FieldLike,
  type ShapeLike,
} from "@/components/workflows/editor/graph";
import { BOARD, NODE, boxOf, columnsOf, fitView, resized, tidy, tidyBoard, wirePath } from "@/components/workflows/editor/layout";
import { SYSTEM_STATUS, copiedWords, draftKeyOf, isCopy, metaOf, saveTargetOf, savedMeta, statusWords } from "@/components/workflows/editor/meta";
import { bytesWords, callView, jsonBox, scriptIo, userParts } from "@/components/runs/callView";

const { registry, llmShapeFor, gpuShapeFor, modelShapeFor, scriptShapeFor, readPorts } = await import("@/lib/workflows/nodes/index");
const { validateDefinition } = await import("@/lib/workflows/validate");
const B = await import("@/lib/workflows/builtins");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const ok = (name: string, cond: boolean) => check(name, cond, true);

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BUILTINS = { video: B.BUILTINS.video, image: B.BUILTINS.image, upscale: B.BUILTINS.upscale, carousel: B.BUILTINS.carousel } as Record<"video" | "image" | "upscale" | "carousel", WorkflowDefinition>;
const step = (def: WorkflowDefinition, key: string) => def.steps.find((s) => s.key === key)!;

/** a node's shape as the canvas gets it: the route's (portView drops the hidden fields; an adaptive kind is read for its
 *  selector only — the editor adds an LLM's {{key}} values itself), a script's from its own declaration (client-side) */
const toShape = (s: NodeShape, exact: boolean): ShapeLike => ({
  exact: exact && !s.problems?.length,
  inputs: s.inputs.filter((f) => !f.hidden) as FieldLike[],
  outputs: s.outputs,
  model: s.model ?? null,
  ...(s.problems?.length ? { problems: s.problems } : {}),
});
async function realShape(st: StepSpec): Promise<ShapeLike | null> {
  const w = st.with ?? {};
  switch (st.kind) {
    case "llm":
      return toShape(llmShapeFor(typeof w.model === "string" ? { model: w.model } : {}), true);
    case "script":
      return scriptShape(w);
    case "gpu":
      return toShape(gpuShapeFor(typeof w.worker === "string" ? { worker: w.worker } : {}), true);
    case "model":
      // the model's schema is a network read: the base (open) — the validator judged the fields at import
      return toShape(await modelShapeFor({ model: w.model }, async () => null), false);
    default: {
      const n = (registry as NodeRegistry)[st.kind];
      return n ? { exact: true, inputs: n.inputs.filter((f) => !f.hidden && f.name !== "*") as FieldLike[], outputs: n.outputs.filter((o) => o.key !== "*") } : null;
    }
  }
}
const shapesOf = async (def: WorkflowDefinition) => {
  const out: Record<string, ShapeLike | null> = {};
  for (const s of def.steps) out[s.key] = await realShape(s);
  return out;
};
const SHAPES = {
  video: await shapesOf(BUILTINS.video),
  image: await shapesOf(BUILTINS.image),
  upscale: await shapesOf(BUILTINS.upscale),
  carousel: await shapesOf(BUILTINS.carousel),
};

// ── §A the graph ↔ the definition ─────────────────────────────────────────────────────────────────────────────────
for (const [slug, def] of Object.entries(BUILTINS) as [keyof typeof BUILTINS, WorkflowDefinition][]) {
  const g = definitionToGraph(def);
  check(`A ${slug}: round trip is the identity`, graphToDefinition(g), def);
  check(`A ${slug}: nodes = inputs + steps + outputs node`, g.nodes.length, def.inputs.length + def.steps.length + 1);
  ok(`A ${slug}: every step is a node`, def.steps.every((s) => g.nodes.some((n) => n.id === stId(s.key))));
  // every wire's reference re-derived equals the one written
  ok(`A ${slug}: every wire's reference is its own`, g.wires.every((w) => w.ref === (w.to.node === OUT_ID ? def.outputs.find((o) => o.key === w.to.port)?.from : w.ref)));
  ok(`A ${slug}: every wire resolves (its source is a node)`, g.wires.every((w) => g.nodes.some((n) => n.id === w.from.node)));
  const sh = SHAPES[slug];
  const gone = def.steps.flatMap((s) => stepPorts(s, sh[s.key], g.wires).ins.filter((p) => p.state === "gone").map((p) => `${s.key}.${p.name}`));
  check(`A ${slug}: no "gone" port`, gone, []);
  check(`A ${slug}: the editor's own check finds nothing`, localProblems(def, { shape: (k) => sh[k] ?? null }).map((p) => p.text), []);
  // every wire into a step lands on a port the step draws (a field, map or when)
  const drawn = def.steps.flatMap((s) => {
    const ins = stepPorts(s, sh[s.key], g.wires).ins;
    return g.wires.filter((w) => w.to.node === stId(s.key) && !ins.some((p) => p.name === w.to.port)).map((w) => `${s.key}.${w.to.port}`);
  });
  check(`A ${slug}: every wire lands on a drawn port`, drawn, []);
}
{
  const v = BUILTINS.video;
  check("A video: the RAW steps, kinds and titles", v.steps.map((s) => `${s.key}:${s.kind}:${s.title}`), [
    "measure:measure:Measure the clip", "who:character:Characters", "whoMessage:script:Build the who-message", "analysis:llm:Who is who",
    "checkWho:script:Check the answer", "bodyMessage:script:Build the body message", "bodies:llm:Body sizes", "merge:script:Merge the analysis",
    "prompt:script:Assemble the Wan prompt", "settings:script:Video settings", "video:model:Wan 3.0",
  ]);
  const g = definitionToGraph(v);
  check("A video: wires (1 + 7 + 3 + 2 + 3 + 2 + 2 + 10 + 2 + 6 + 11 + the 3 outputs)", g.wires.length, 52);
  check("A video: the model step's wires", g.wires.filter((w) => w.to.node === stId("video")).length, 11);
  const when = g.wires.find((w) => w.to.node === stId("analysis") && w.to.port === "$when");
  check("A video: when → a wire from the analyze input", when?.from, { node: inId("analyze"), port: "analyze", tail: "" });
  const parts = g.wires.find((w) => w.to.node === stId("analysis") && w.to.port === "parts");
  check("A video: the LLM's message is a script's parts", parts?.from, { node: stId("whoMessage"), port: "parts", tail: "" });
  const bodiesWhen = g.wires.find((w) => w.to.node === stId("bodies") && w.to.port === "$when");
  check("A video: a step gated by a script's output", bodiesWhen?.from, { node: stId("bodyMessage"), port: "any", tail: "" });
  const deep = g.wires.find((w) => w.to.node === stId("video") && w.to.port === "resolution");
  check("A video: a reference past the port keeps its tail", deep?.from, { node: stId("settings"), port: "settings", tail: ".resolution" });
  const req = g.wires.find((w) => w.to.node === stId("merge") && w.to.port === "model");
  check("A video: a wire from the LLM's request", req?.from, { node: stId("analysis"), port: "request", tail: ".model" });
  const budget = g.wires.find((w) => w.to.node === stId("video") && w.to.port === "budget");
  check("A video: a reference inside an object", budget?.to.at, ["resolution"]);
  check("A video: the outputs node's wires", g.wires.filter((w) => w.to.node === OUT_ID).map((w) => w.to.port), ["video", "prompt", "analysis"]);
  ok("A video: a script's code is never a wire", !g.wires.some((w) => w.to.port === "code" || w.to.port === "ports"));
}
{
  const g = definitionToGraph(BUILTINS.image);
  const face = g.wires.find((w) => w.to.node === stId("message") && w.to.port === "face");
  check("A image: the face picture = the job port + its tail", [face?.from.port, face?.from.tail], ["job", ".characters[0].face.url"]);
  const chars = g.wires.filter((w) => w.to.node === stId("who"));
  check("A image: references inside a list of objects", chars.map((w) => w.to.at), [[0, "characterId"], [0, "outfitId"], [0, "refAssets"]]);
  check("A image: the writer is skipped by the message's switch", g.wires.find((w) => w.to.node === stId("write") && w.to.port === "$when")?.from, { node: stId("message"), port: "needWriter", tail: "" });
}
{
  const g = definitionToGraph(BUILTINS.carousel);
  const map = g.wires.find((w) => w.to.node === stId("edit") && w.to.port === "$map");
  check("A carousel: map → a wire into $map", map?.from, { node: stId("plan"), port: "slides", tail: "" });
  ok("A carousel: $item is never a wire", !g.wires.some((w) => w.ref.startsWith("$item")));
  check("A carousel: the reading's format is a wire into response_format", g.wires.find((w) => w.to.node === stId("read") && w.to.port === "response_format")?.from, { node: stId("reading"), port: "response_format", tail: "" });
  check("A carousel: an output straight from an input", g.wires.find((w) => w.to.node === OUT_ID && w.to.port === "original")?.from.node, inId("photo"));
  // a definition whose wires were moved: the round trip writes the moved reference
  const moved = { ...g, wires: g.wires.map((w) => (w.to.node === OUT_ID && w.to.port === "original" ? { ...w, from: { node: stId("edit"), port: "image", tail: "" } } : w)) };
  check("A carousel: a moved wire rewrites its reference", graphToDefinition(moved).outputs.find((o) => o.key === "original")?.from, "$steps.edit.outputs.image");
}
check("A upscale: the model step's title", step(BUILTINS.upscale, "upscale").title, "BytePlus Video Upscaler");

// ── §B edits ──────────────────────────────────────────────────────────────────────────────────────────────────────
const small: WorkflowDefinition = {
  name: "Small",
  version: 1,
  inputs: [
    { key: "clip", type: "video", label: "Clip", required: true },
    { key: "photo", type: "image", label: "Photo" },
    { key: "notes", type: "text", label: "Notes" },
  ],
  steps: [
    { key: "read", kind: "llm", with: { model: "google/gemini-3.8-flash", user: "Describe {{notes}}", notes: "$inputs.notes", images: ["$inputs.photo"] } },
    { key: "gen", kind: "model", with: { model: "x/y", prompt: "$steps.read.outputs.text", image: "$inputs.photo" } },
  ],
  outputs: [{ key: "video", from: "$steps.gen.outputs.video" }],
};
{
  let d = connect(small, { node: inId("clip"), port: "clip" }, { node: stId("read"), port: "video" });
  check("B connect: whole", d.steps[0].with.video, "$inputs.clip");
  d = connect(d, { node: inId("clip"), port: "clip" }, { node: stId("read"), port: "images" }, "append");
  check("B connect: append into a list port", d.steps[0].with.images, ["$inputs.photo", "$inputs.clip"]);
  d = connect(d, { node: inId("clip"), port: "clip" }, { node: stId("read"), port: "images" }, "append");
  check("B connect: append is idempotent", d.steps[0].with.images, ["$inputs.photo", "$inputs.clip"]);
  const g = definitionToGraph(d);
  const entry = g.wires.find((w) => w.to.node === stId("read") && w.to.port === "images" && w.to.at[0] === 0)!;
  d = disconnect(d, entry);
  check("B disconnect: a list entry", d.steps[0].with.images, ["$inputs.clip"]);
  const last = definitionToGraph(d).wires.find((w) => w.to.node === stId("read") && w.to.port === "images")!;
  d = disconnect(d, last);
  check("B disconnect: an emptied list port goes", "images" in d.steps[0].with, false);
  d = connect(d, { node: stId("read"), port: "text" }, { node: OUT_ID, port: "" });
  check("B connect: a new output named after the port", d.outputs.map((o) => [o.key, o.from]), [["video", "$steps.gen.outputs.video"], ["text", "$steps.read.outputs.text"]]);
  d = connect(d, { node: stId("read"), port: "text" }, { node: OUT_ID, port: "" });
  check("B connect: a second one gets a free key", d.outputs.map((o) => o.key), ["video", "text", "text2"]);
  d = disconnect(d, { to: { node: OUT_ID, port: "text2", at: [] } });
  check("B disconnect: an output", d.outputs.map((o) => o.key), ["video", "text"]);
  const w = connect(small, { node: inId("photo"), port: "photo" }, { node: stId("gen"), port: "$map" });
  check("B connect: map", w.steps[1].map, "$inputs.photo");
  check("B disconnect: map (and its expect)", "map" in disconnect({ ...w, steps: [w.steps[0], { ...w.steps[1], expect: 3 }] }, { to: { node: stId("gen"), port: "$map", at: [] } }).steps[1], false);
  const r = removeNode(placeNode(small, inId("photo"), { x: 10.4, y: 20.6 }), inId("photo"));
  check("B removeNode: the input goes", r.inputs.map((i) => i.key), ["clip", "notes"]);
  check("B removeNode: every wire from it goes", [r.steps[0].with.images, r.steps[1].with.image], [undefined, undefined]);
  check("B removeNode: its board entry goes", r.board, { nodes: {} });
  check("B placeNode rounds", placeNode(small, stId("gen"), { x: 10.4, y: 20.6, w: 240.2 }).board, { nodes: { gen: { x: 10, y: 21, w: 240 } } });
  const rs = removeNode(small, stId("read"));
  check("B removeNode: a step and the wires it fed", [rs.steps.map((s) => s.key), rs.steps[0].with.prompt], [["gen"], undefined]);
  check("B freeKey", [freeKey(small, "clip"), freeKey(small, "llm"), freeKey(small, "2x")], ["clip2", "llm", "x"]);
}
// a script's ports, client-side = the node's own shape
{
  const all = { inputs: OUTPUT_TYPES.map((t) => ({ key: `i_${t}`, type: t, ...(t === "json" ? { optional: true } : {}) })), outputs: OUTPUT_TYPES.map((t) => ({ key: `o_${t}`, type: t })) };
  const w = { code: "(inputs) => ({})", ports: all };
  const client = scriptShape(w);
  const server = scriptShapeFor(w);
  const fieldBits = (f: FieldLike) => [f.name, f.kind, f.accept ?? null, f.widget ?? null, !!f.required];
  check("B script: the declared inputs = the node's (name · kind · accept · widget · required), every type", client.inputs.map(fieldBits), server.inputs.filter((f) => !f.hidden).map((f) => fieldBits(f as FieldLike)));
  check("B script: the declared outputs = the node's", client.outputs.map((o) => [o.key, o.type]), server.outputs.map((o) => [o.key, o.type]));
  check("B script: exact, and optional = not required", [client.exact, client.inputs.find((f) => f.name === "i_json")?.required, client.inputs.find((f) => f.name === "i_text")?.required], [true, false, true]);
  check("B script: the kind table (the node's PORT_FIELD restated)", OUTPUT_TYPES.map((t) => SCRIPT_PORT_FIELD[t].kind), ["textarea", "json", "number", "boolean", "upload", "uploads", "upload", "uploads", "upload", "upload", "uploads", "json", "json"]);
  // the ten scripts of the system workflows: the client reads every declaration as the node does
  const scripts = Object.values(BUILTINS).flatMap((d) => d.steps.filter((s) => s.kind === "script"));
  check("B script: the system workflows' ten scripts", scripts.length, 10);
  check(
    "B script: … each one's ports = the node's",
    scripts.map((s) => [s.key, scriptShape(s.with).inputs.map((f) => `${f.name}:${f.kind}:${f.required}`), scriptShape(s.with).outputs.map((o) => `${o.key}:${o.type}`)]),
    scripts.map((s) => {
      const n = scriptShapeFor(s.with);
      return [s.key, n.inputs.filter((f) => !f.hidden).map((f) => `${f.name}:${f.kind}:${f.required}`), n.outputs.map((o) => `${o.key}:${o.type}`)];
    }),
  );
  // the refusals agree with the node's readPorts (ok or not)
  const bad: unknown[] = [
    { inputs: [{ key: "1x", type: "text" }], outputs: [] },
    { inputs: [{ key: "code", type: "text" }], outputs: [] },
    { inputs: [{ key: "a", type: "text" }, { key: "a", type: "json" }], outputs: [] },
    { inputs: [{ key: "a", type: "picture" }], outputs: [] },
    { inputs: "a", outputs: [] },
    { inputs: Array.from({ length: 21 }, (_, i) => ({ key: `k${i}`, type: "text" })), outputs: [] },
    { inputs: [], outputs: [{ key: "code", type: "text" }] },
    { inputs: [{ key: "a", type: "text", optional: true }], outputs: [{ key: "b", type: "images" }] },
  ];
  check("B script: the refusals = the node's", bad.map((p) => readScriptPorts(p)?.ok), bad.map((p) => readPorts(p).ok));
  check("B script: a refusal in words", (readScriptPorts({ inputs: [{ key: "a", type: "picture" }], outputs: [] }) as { error: string }).error.startsWith("“a” has no type"), true);
  check("B script: no ports / a reference = the base (open)", [scriptShape({}).exact, scriptShape({ ports: "$steps.x.outputs.p" }).exact, scriptShape({}).inputs.map((f) => f.name)], [false, false, ["code", "ports"]]);
  check("B script: unreadable ports = code + ports and the problem", [scriptShape({ ports: { inputs: 3 } }).exact, scriptShape({ ports: { inputs: 3 } }).outputs, !!scriptShape({ ports: { inputs: 3 } }).problem], [true, [], true]);
  // the edits
  const sd: WorkflowDefinition = {
    name: "S",
    version: 1,
    inputs: [{ key: "notes", type: "text", label: "Notes" }, { key: "photo", type: "image", label: "Photo" }],
    steps: [
      { key: "build", kind: "script", with: { code: "(i) => ({ msg: i.notes })", ports: { inputs: [{ key: "notes", type: "text" }, { key: "photo", type: "image", optional: true }], outputs: [{ key: "msg", type: "text" }] }, notes: "$inputs.notes", photo: "$inputs.photo" } },
      { key: "ask", kind: "llm", with: { model: "google/gemini-3.8-flash", user: "$steps.build.outputs.msg" } },
    ],
    outputs: [{ key: "msg", from: "$steps.build.outputs.msg" }],
  };
  const ports0 = (readScriptPorts(sd.steps[0].with.ports) as { ports: { inputs: { key: string; type: OutputType; optional?: boolean }[]; outputs: { key: string; type: OutputType }[] } }).ports;
  const removed = editScriptPorts(sd, "build", { inputs: ports0.inputs.filter((p) => p.key !== "photo"), outputs: ports0.outputs });
  check("B script: a removed input drops its wire", ["photo" in removed.steps[0].with, (removed.steps[0].with.ports as { inputs: unknown[] }).inputs.length, definitionToGraph(removed).wires.filter((w) => w.to.node === stId("build")).map((w) => w.to.port)], [false, 1, ["notes"]]);
  const renamedIn = editScriptPorts(sd, "build", { inputs: ports0.inputs.map((p) => (p.key === "notes" ? { ...p, key: "text" } : p)), outputs: ports0.outputs }, { side: "inputs", from: "notes", to: "text" });
  check("B script: a renamed input keeps its wire", [renamedIn.steps[0].with.text, "notes" in renamedIn.steps[0].with], ["$inputs.notes", false]);
  const renamedOut = editScriptPorts(sd, "build", { inputs: ports0.inputs, outputs: [{ key: "message", type: "text" }] }, { side: "outputs", from: "msg", to: "message" });
  check("B script: a renamed output re-points its readers (a step, the outputs node)", [renamedOut.steps[1].with.user, renamedOut.outputs[0].from], ["$steps.build.outputs.message", "$steps.build.outputs.message"]);
  const sh = scriptShape(sd.steps[0].with);
  const p = stepPorts(sd.steps[0], sh, definitionToGraph(sd).wires);
  check("B script: its rows (code and ports are the inspector's)", p.ins.filter((x) => x.shown).map((x) => [x.label, x.type, x.state, x.required]), [["notes", "text", "wired", true], ["photo", "image", "wired", false]]);
  check("B script: no wire ever lands on code / ports", p.ins.filter((x) => x.name === "code" || x.name === "ports").map((x) => x.shown), [false, false]);
  check("B script: the LLM reading it — its message from the script, nothing else asked", localProblems(sd, { shape: (k) => (k === "build" ? sh : k === "ask" ? toShape(llmShapeFor({ model: "google/gemini-3.8-flash" }), true) : null) }), []);
  check("B script: a carry's declared type (a script made from a dragged wire)", (["image", "images", "video", "text", "number", "boolean", "job", "json"] as const).map((t) => carryType(outputCarry(t))), ["image", "images", "video", "text", "number", "boolean", "job", "any"]);
  check("B script: … from a field it must feed", carryType(fieldCarry({ name: "f", kind: "upload", accept: "video" })), "video");
}

// ── §C the port type table ────────────────────────────────────────────────────────────────────────────────────────
const stubNode = (kind: string, inputs: FieldLike[], outputs: { key: string; type: OutputType }[]): NodeDef =>
  ({
    kind,
    title: kind,
    paid: false,
    timeoutS: 60,
    maxTimeoutS: 60,
    retryable: false,
    inputs,
    outputs,
    estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" as const }),
    start: async () => ({ ok: true as const, outputs: {} }),
  }) as unknown as NodeDef;
const FIELDS: FieldLike[] = [
  { name: "f", kind: "text" },
  { name: "f", kind: "textarea" },
  { name: "f", kind: "integer" },
  { name: "f", kind: "number" },
  { name: "f", kind: "slider" },
  { name: "f", kind: "boolean" },
  { name: "f", kind: "select", options: [{ value: "a", label: "a" }] },
  { name: "f", kind: "json" },
  { name: "f", kind: "upload", accept: "video" },
  { name: "f", kind: "upload", accept: "image" },
  { name: "f", kind: "upload", accept: "audio" },
  { name: "f", kind: "upload", accept: "any" },
  { name: "f", kind: "uploads", accept: "image" },
  { name: "f", kind: "uploads", accept: "video" },
  { name: "f", kind: "uploads", accept: "any" },
  { name: "f", kind: "text", widget: "character" },
];
const INPUT_SOURCES: { type: InputType; item?: InputType; options?: (string | number)[] }[] = [
  { type: "text" }, { type: "number" }, { type: "boolean" }, { type: "select", options: ["a", "b"] }, { type: "select", options: [1, 2] },
  { type: "select", options: ["auto", 2] }, { type: "image" }, { type: "video" }, { type: "audio" }, { type: "file" }, { type: "character" },
  { type: "outfit" }, { type: "json" }, { type: "list", item: "image" }, { type: "list", item: "character" },
];
const OUTPUT_SOURCES: OutputType[] = ["text", "json", "number", "boolean", "image", "images", "video", "videos", "audio", "file", "files", "job", "any"];
let tableRows = 0;
let wireRows = 0;
for (const f of FIELDS) {
  const reg: NodeRegistry = { probe: stubNode("probe", [f], []), giver: stubNode("giver", [], OUTPUT_SOURCES.map((t) => ({ key: `o_${t}`, type: t }))) };
  const label = `${f.kind}${f.accept ? `/${f.accept}` : ""}${f.widget ? `/${f.widget}` : ""}`;
  for (const src of INPUT_SOURCES) {
    const def = { name: "p", version: 1, inputs: [{ key: "src", ...src }], steps: [{ key: "s", kind: "probe", with: { f: "$inputs.src" } }], outputs: [] };
    const v = validateDefinition(def, reg);
    const serverOk = v.ok;
    const c: Carry = inputCarry({ type: src.type, item: src.item, options: src.options });
    check(`C fieldTakes = the validator: input ${src.type}${src.item ? `<${src.item}>` : ""}${src.options ? JSON.stringify(src.options) : ""} → ${label}`, fieldTakes(f, c), serverOk);
    const drawn = wireTakes(f, c);
    if (drawn === "whole") ok(`C wireTakes ⊆ fieldTakes: input ${src.type} → ${label}`, fieldTakes(f, c));
    if (drawn === "append") ok(`C an append is a valid list entry: input ${src.type} → ${label}`, entryTakes(f, c) && validateDefinition({ ...def, steps: [{ key: "s", kind: "probe", with: { f: ["$inputs.src"] } }] }, reg).ok);
    tableRows++;
    if (drawn) wireRows++;
  }
  for (const t of OUTPUT_SOURCES) {
    const def = { name: "p", version: 1, inputs: [], steps: [{ key: "a", kind: "giver", with: {} }, { key: "s", kind: "probe", with: { f: `$steps.a.outputs.o_${t}` } }], outputs: [] };
    const serverOk = validateDefinition(def, reg).ok;
    const c = outputCarry(t);
    check(`C fieldTakes = the validator: output ${t} → ${label}`, fieldTakes(f, c), serverOk);
    const drawn = wireTakes(f, c);
    if (drawn === "whole") ok(`C wireTakes ⊆ fieldTakes: output ${t} → ${label}`, fieldTakes(f, c));
    if (drawn === "append") ok(`C an append is a valid list entry: output ${t} → ${label}`, validateDefinition({ ...def, steps: [def.steps[0], { key: "s", kind: "probe", with: { f: [`$steps.a.outputs.o_${t}`] } }] }, reg).ok);
    tableRows++;
    if (drawn) wireRows++;
  }
}
check("C the table's size", tableRows, FIELDS.length * (INPUT_SOURCES.length + OUTPUT_SOURCES.length));
ok("C drawing allows fewer pairs than the validator", wireRows > 0 && wireRows < tableRows);
// "a wire only takes the same type" — the brief's pairs
const up = (accept: "image" | "video" | "audio" | "any"): FieldLike => ({ name: "f", kind: "upload", accept });
const ups = (accept: "image" | "video" | "any"): FieldLike => ({ name: "f", kind: "uploads", accept });
check("C draw: video ↔ video", wireTakes(up("video"), outputCarry("video")), "whole");
check("C draw: an image is not a video", wireTakes(up("video"), outputCarry("image")), null);
check("C draw: an image into an images port is appended", wireTakes(ups("image"), outputCarry("image")), "append");
check("C draw: images ↔ images", wireTakes(ups("image"), outputCarry("images")), "whole");
check("C draw: text ↔ text", wireTakes({ name: "f", kind: "textarea" }, outputCarry("text")), "whole");
check("C draw: a video is not text (the validator lets it through)", [wireTakes({ name: "f", kind: "text" }, outputCarry("video")), fieldTakes({ name: "f", kind: "text" }, outputCarry("video"))], [null, true]);
check("C draw: json takes anything", wireTakes({ name: "f", kind: "json" }, outputCarry("video")), "whole");
check("C draw: a json source only into json", [wireTakes({ name: "f", kind: "text" }, outputCarry("json")), wireTakes({ name: "f", kind: "json" }, outputCarry("json"))], [null, "whole"]);
check("C draw: character ↔ character", wireTakes({ name: "f", kind: "text", widget: "character" }, inputCarry({ type: "character" })), "whole");
check("C draw: a character is not plain text", wireTakes({ name: "f", kind: "text" }, inputCarry({ type: "character" })), null);
check("C words: input types", ["video", "boolean", "select", "list"].map((t) => inputTypeWord({ type: t as InputType, item: t === "list" ? "character" : undefined })), ["video", "switch", "choice", "character list"]);
check("C words: field types", FIELDS.map(fieldTypeWord), ["text", "text", "number", "number", "number", "switch", "choice", "json", "video", "image", "audio", "file", "images", "videos", "media list", "character"]);

// a script's declared port takes an output of its own type (the type words and carries are the tables above)
check(
  "C a declared port takes its own type: fieldTakes + wireTakes, every type",
  OUTPUT_TYPES.map((t) => {
    const f = { name: "f", ...SCRIPT_PORT_FIELD[t] } as FieldLike;
    return [t, fieldTakes(f, outputCarry(t)), wireTakes(f, outputCarry(t)) !== null];
  }),
  OUTPUT_TYPES.map((t) => [t, true, true]),
);
check("C a declared port's type word", OUTPUT_TYPES.map((t) => fieldTypeWord({ name: "f", ...SCRIPT_PORT_FIELD[t] } as FieldLike)), ["text", "json", "number", "switch", "image", "images", "video", "videos", "audio", "file", "media list", "json", "json"]);

// ── §D the layout ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  const v = BUILTINS.video;
  const size = (id: string) => (id.startsWith("in:") ? { w: 170, h: 64 } : { w: 230, h: 120 });
  check("D Tidy is deterministic", tidy(v, size), tidy(structuredClone(v), size));
  const cols = columnsOf(v);
  check("D the Video workflow's columns", Object.fromEntries([...cols].filter(([k]) => !k.startsWith("in:"))), {
    "st:measure": 1, "st:who": 1, "st:whoMessage": 2, "st:analysis": 3, "st:checkWho": 4, "st:bodyMessage": 2, "st:bodies": 3,
    "st:merge": 5, "st:prompt": 6, "st:settings": 2, "st:video": 7, $outputs: 8,
  });
  const t = tidy(v, size);
  check("D the inputs stack in column 0", [t.clip.x, t.clip.y, t.characters.y], [BOARD.margin, BOARD.margin, BOARD.margin + 64 + BOARD.rowGap]);
  check("D a column after the widest of the one before", t.measure.x, BOARD.margin + 170 + BOARD.colGap);
  ok("D every node placed once", Object.keys(t).length === v.inputs.length + v.steps.length + 1);
  const tb = tidyBoard({ ...v, board: { nodes: { video: { x: 1, y: 1, w: 300, h: 200 } } } }, size);
  check("D Tidy keeps the sizes", tb.nodes.video, { x: t.video.x, y: t.video.y, w: 300, h: 200 });
  const loop: WorkflowDefinition = { name: "l", version: 1, inputs: [], steps: [{ key: "a", kind: "template", with: { x: "$steps.b.outputs.text" } }, { key: "b", kind: "template", with: { x: "$steps.a.outputs.text" } }], outputs: [] };
  check("D a loop falls back to list order", Object.fromEntries(columnsOf(loop)), { "st:a": 1, "st:b": 2, $outputs: 3 });
  const box = boxOf({ role: "step", w: 230, rate: true, selector: false, ins: 2, outs: 1, more: false, fold: null, mediaH: 100 });
  check("D boxOf: a step's rows (the prototype's numbers)", [box.headH, box.inY(0), box.inY(1), box.outY(0), box.mediaY, box.h], [60, 70, 90, 110, 128, 244]);
  const ib = boxOf({ role: "input", w: 170, rate: false, selector: false, ins: 0, outs: 1, more: false, fold: null, mediaH: 0 });
  check("D boxOf: an input", [ib.headH, ib.outY(0), ib.h], [44, 54, 74]);
  const sel = boxOf({ role: "step", w: 250, rate: true, selector: true, ins: 0, outs: 0, more: false, fold: null, mediaH: 0 });
  check("D boxOf: the selector before the pick", sel.headH, 60 + NODE.selector);
  check("D resize minimums: an input 150, a step 200, media 40", [resized("input", { w: 170, h: 100 }, -100, -100, true), resized("step", { w: 230, h: 100 }, -100, 20, false)], [{ w: 150, h: 40 }, { w: 200 }]);
  check("D fitView", fitView([{ x: 0, y: 0, w: 1000, h: 500 }], 1040, 580), { x: 40, y: 40, k: 0.96 });
  check("D fitView never zooms past 1", fitView([{ x: 100, y: 100, w: 200, h: 100 }], 1000, 800).k, 1);
  check("D wirePath", wirePath(0, 0, 100, 50), "M0 0 C50 0 50 50 100 50");
  check("D wirePath backwards keeps 40", wirePath(100, 0, 90, 10), "M100 0 C140 0 50 10 90 10");
  // Tidy fits every system workflow: each node at its real size (its rows as the board draws them), no two overlapping
  for (const [slug, def] of Object.entries(BUILTINS) as [keyof typeof BUILTINS, WorkflowDefinition][]) {
    const g = definitionToGraph(def);
    const real = (id: string) => {
      if (id.startsWith("in:")) return { w: NODE.inputW, h: boxOf({ role: "input", w: NODE.inputW, rate: false, selector: false, ins: 0, outs: 1, more: false, fold: null, mediaH: 0 }).h };
      if (id === OUT_ID) return { w: NODE.outputW, h: boxOf({ role: "output", w: NODE.outputW, rate: true, selector: false, ins: def.outputs.length, outs: 0, more: true, fold: null, mediaH: 0 }).h };
      const s = def.steps.find((x) => stId(x.key) === id)!;
      const p = boardPorts(s, SHAPES[slug][s.key], g);
      return { w: NODE.stepW, h: boxOf({ role: "step", w: NODE.stepW, rate: true, selector: false, ins: p.ins.filter((x) => x.shown).length, outs: p.outs.filter((x) => x.shown).length, more: p.more > 0, fold: null, mediaH: 0 }).h };
    };
    const pos = tidy(def, real);
    const rects = Object.entries(pos).map(([k, at]) => ({ k, x: at.x, y: at.y, ...real(nodeIdOfBoardKey(def, k)) }));
    const overlaps = rects.flatMap((a, i) => rects.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.k}×${b.k}`));
    check(`D Tidy fits ${slug}: every node placed, none overlapping`, [rects.length, overlaps], [def.inputs.length + def.steps.length + 1, []]);
  }
  // the Carousel's input `plan` and its step `plan` keep two places on the board
  const car = BUILTINS.carousel;
  check("D a step sharing an input's key: two board keys", [boardKeyOf(inId("plan"), car), boardKeyOf(stId("plan"), car), boardKeyOf(stId("edit"), car), nodeIdOfBoardKey(car, "$step:plan"), nodeIdOfBoardKey(car, "plan")], ["plan", "$step:plan", "edit", stId("plan"), inId("plan")]);
  const placed = placeNode(placeNode(car, inId("plan"), { x: 1, y: 2 }), stId("plan"), { x: 300, y: 2 });
  check("D … placed apart, removed apart", [placed.board?.nodes.plan, placed.board?.nodes["$step:plan"], Object.keys(removeNode(placed, stId("plan")).board?.nodes ?? {})], [{ x: 1, y: 2 }, { x: 300, y: 2 }, ["plan"]]);
}

// ── §E the banner ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  const v = BUILTINS.video;
  check("E ok → the all-clear", bannerFromValidation(v, { ok: true }), { tone: "ok", head: "No problems", text: "11 steps · every wire matches its type" });
  check("E okBanner: one step", okBanner({ steps: [v.steps[0]] }).text, "1 step · every wire matches its type");
  const b = bannerFromValidation(v, { ok: false, errors: [{ path: "steps[10].with.prompt", message: '"prompt" is required by model · Wan 3.0' }, { path: "outputs[0].from", message: "x" }] });
  check("E errors → the first, in the server's words", b.tone === "problem" ? [b.head, b.text, b.actions.map((a) => a.label)] : null, ["2 problems", 'step 11 · "prompt" is required by model · Wan 3.0', ["Go to step 11"]]);
  const sp = serverProblems(v, [{ path: "steps[2].when", message: "w" }, { path: "steps[2].with.code", message: "Script: Unexpected token (line 3)" }, { path: "inputs[0].options", message: "o" }, { path: "slug", message: "s" }]);
  check("E server paths → nodes and ports (a script's code)", sp.map((p) => [p.node, p.port]), [[stId("whoMessage"), "$when"], [stId("whoMessage"), "code"], [inId("clip"), null], [null, null]]);
  check("E a script's syntax problem, the validator's words", sp[1].text, "step 3 · Script: Unexpected token (line 3)");
  check("E no problems → no banner", bannerOf([]), null);

  // the model switch (4b): step 3 to Claude Sonnet 5.5 — the clip wired into `video` has nowhere to go
  const llmShape = (video: boolean): ShapeLike => ({
    exact: true,
    model: { id: video ? "google/gemini-3.8-flash" : "anthropic/claude-sonnet-5.5", name: video ? "Gemini 3.8 Flash" : "Claude Sonnet 5.5" },
    inputs: [
      { name: "model", kind: "text" },
      { name: "user", kind: "textarea", required: true },
      { name: "images", kind: "uploads", accept: "image" },
      ...(video ? [{ name: "video", kind: "upload" as const, accept: "video" as const }] : []),
    ],
    outputs: [{ key: "text", type: "text" }, { key: "json", type: "json" }],
  });
  const board: WorkflowDefinition = {
    name: "Story",
    version: 1,
    inputs: [{ key: "clip", type: "video", label: "Clip" }, { key: "notes", type: "text", label: "Notes" }],
    steps: [
      { key: "measure", kind: "measure", with: { video: "$inputs.clip" } },
      { key: "pics", kind: "giver", with: {} },
      { key: "read", kind: "llm", with: { model: "anthropic/claude-sonnet-5.5", user: "$inputs.notes", video: "$inputs.clip" } },
    ],
    outputs: [],
  };
  const shapes: Record<string, ShapeLike> = {
    measure: { exact: true, inputs: [{ name: "video", kind: "upload", accept: "video", required: true }], outputs: [{ key: "seconds", type: "number" }] },
    pics: { exact: true, inputs: [], outputs: [{ key: "image", type: "image" }] },
    read: llmShape(false),
  };
  const ctx = {
    shape: (k: string) => shapes[k] ?? null,
    modelName: (k: string) => (k === "read" ? "Claude Sonnet 5.5" : null),
    previousModel: (k: string) => (k === "read" ? { id: "google/gemini-3.8-flash", name: "Gemini 3.8 Flash" } : null),
  };
  const probs = localProblems(board, ctx);
  check("E 4b: the dropped port's banner", bannerOf(probs)?.tone === "problem" ? [bannerOf(probs)!.head, bannerOf(probs)!.text] : null, ["1 problem", "the clip’s wire has nowhere to go — Claude Sonnet 5.5 doesn’t read video"]);
  check("E 4b: its two ways out", probs[0].actions.map((a) => a.label), ["Back to Gemini 3.8 Flash", "Remove the wire"]);
  check("E 4b: the port's note", probs[0].portNote, "not read by this model");
  const ports = stepPorts(board.steps[2], shapes.read, definitionToGraph(board).wires);
  check("E 4b: the port stays as a gone row", ports.ins.map((p) => [p.name, p.state]), [["user", "wired"], ["images", "empty"], ["video", "gone"]]);
  check("E 4b: back to Gemini → no problem", localProblems(board, { ...ctx, shape: (k: string) => (k === "read" ? llmShape(true) : shapes[k] ?? null) }), []);
  // the real Claude shape: no video port either (the catalog's)
  check("E 4b: … the catalog's Claude Sonnet 5.5 takes no video", toShape(llmShapeFor({ model: "anthropic/claude-sonnet-5.5" }), true).inputs.some((f) => f.name === "video"), false);

  // 2g: step 3 needs a video — nothing gives one · step 2 gives an image
  const noVideo: WorkflowDefinition = { ...board, inputs: [{ key: "notes", type: "text", label: "Notes" }], steps: [board.steps[1], { key: "img", kind: "giver", with: {} }, { key: "wan", kind: "wf", with: { notes: "$inputs.notes" } }] };
  const nvShapes: Record<string, ShapeLike> = {
    pics: shapes.pics,
    img: { exact: true, inputs: [], outputs: [{ key: "image", type: "image" }] },
    wan: { exact: true, inputs: [{ name: "clip", kind: "upload", accept: "video", required: true }, { name: "notes", kind: "textarea" }], outputs: [{ key: "video", type: "video" }] },
  };
  const nv = localProblems(noVideo, { shape: (k: string) => nvShapes[k] ?? null });
  check("E 2g: the banner", nv.map((p) => [p.text, p.sub]), [["step 3 needs a video — nothing gives one", "step 2 gives an image"]]);
  check("E 2g: its actions", nv[0].actions.map((a) => a.label), ["Go to step 3", "Add an input · video"]);
  check("E 2g: the port and the card", [nv[0].portNote, nv[0].card], ["nothing gives one", "Nothing before it gives a video."]);
  const withClip = { ...noVideo, inputs: [...noVideo.inputs, { key: "clip", type: "video" as const, label: "Clip" }] };
  check("E an unwired port something could feed", localProblems(withClip, { shape: (k: string) => nvShapes[k] ?? null }).map((p) => p.text), ["step 3 needs a video — its clip is not wired"]);
  // a type mismatch on an existing wire (the validator's rule)
  const mismatch = { ...noVideo, steps: [noVideo.steps[0], noVideo.steps[1], { ...noVideo.steps[2], with: { notes: "$inputs.notes", clip: "$steps.img.outputs.image" } }] };
  check("E a wire of the wrong type", localProblems(mismatch, { shape: (k: string) => nvShapes[k] ?? null }).map((p) => [p.kind, p.text]), [["type", "step 3’s clip takes a video — step 2 gives an image"]]);
  // a model not picked yet
  check("E an LLM not picked", localProblems(board, { ...ctx, unpicked: (k: string) => k === "read" }).map((p) => p.text), ["step 3 has no model yet — pick one"]);
  check("E an empty board", localProblems({ ...board, steps: [] }, ctx).map((p) => p.text), ["a workflow needs at least one step — add a node to start"]);
  // a loop
  const loop: WorkflowDefinition = { name: "l", version: 1, inputs: [], steps: [{ key: "a", kind: "x", with: { v: "$steps.b.outputs.o" } }, { key: "b", kind: "x", with: { v: "$steps.a.outputs.o" } }], outputs: [] };
  check("E a loop", localProblems(loop, { shape: () => null }).map((p) => p.text), ["the steps wait for each other in a loop: step 1 → step 2 → step 1"]);
  // a script whose declared input nothing feeds
  const sb: WorkflowDefinition = { name: "s", version: 1, inputs: [], steps: [{ key: "s", kind: "script", with: { code: "(i) => ({})", ports: { inputs: [{ key: "clip", type: "video" }], outputs: [] } } }], outputs: [] };
  check("E a script's required input nothing gives", localProblems(sb, { shape: (k) => (k === "s" ? scriptShape(sb.steps[0].with) : null) }).map((p) => p.text), ["step 1 needs a video — nothing gives one"]);
}

// ── §F motion ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const statuses: StepStatus[] = ["pending", "ready", "running", "done", "failed", "skipped", "cancelled"];
  check("F each step status", statuses.map(motionOf), ["queued", "queued", "running", "done", "failed", "queued", "queued"]);
  check("F the wires", (["queued", "running", "done", "failed"] as const).map(wireMotion), ["wait", "pulse", "on", "wait"]);
  const view = (steps: [string, StepStatus, number | null, number?][], status: RunView["status"]) => ({
    status,
    steps: steps.map(([key, st, mapIndex, usd]) => ({ key, kind: "x", title: key, status: st, attempt: 1, mapIndex, generationId: null, generationIds: null, usd: usd ?? 0, error: st === "failed" ? "the key was refused" : null, startedAt: null, finishedAt: null, outputs: null })),
  });
  const def: WorkflowDefinition = { name: "w", version: 1, inputs: [{ key: "clip", type: "video" }], steps: [{ key: "a", kind: "measure", with: {} }, { key: "sub", kind: "workflow", with: { workflow: "builtin:upscale" } }, { key: "m", kind: "template", with: {}, map: "$steps.a.outputs.list" }], outputs: [] };
  const m = boardMotion(def, view([["a", "done", null], ["sub__measure", "done", null], ["sub__upscale", "running", null], ["m", "running", null], ["m", "done", 0], ["m", "running", 1]], "running"));
  check("F the board's motion", Object.fromEntries([...m].map(([k, v]) => [k, v.motion])), { "in:clip": "done", "st:a": "done", "st:sub": "running", "st:m": "running", $outputs: "queued" });
  check("F a map step's items", m.get(stId("m"))?.items, { done: 1, total: 2 });
  const f = boardMotion(def, view([["a", "done", null], ["sub__measure", "done", null], ["sub__upscale", "failed", null], ["m", "pending", null]], "failed"));
  check("F a failed inner step fails the Workflow node, with its reason", [f.get(stId("sub"))?.motion, f.get(stId("sub"))?.error, f.get(OUT_ID)?.motion], ["failed", "the key was refused", "failed"]);
}

// ── §G the node's words ───────────────────────────────────────────────────────────────────────────────────────────
{
  const llm = (id: string) =>
    id === "google/gemini-3.8-flash"
      ? { name: "Gemini 3.8 Flash", vision: true, video: true, modalities: { input: ["text", "image", "video", "audio"] }, pricing: { prompt: 0.75 } }
      : id === "deepseek/deepseek-v4.1-flash"
        ? { name: "DeepSeek V4.1 Flash", vision: false, video: false, modalities: { input: ["text"] }, pricing: { prompt: 0.03 } }
        : null;
  const model = (id: string) => (id === "alibaba/wan-3.0-prime/reference-to-video" ? { name: "Wan-3.0-Prime", task: "reference-to-video", price: "$0.0612 / s" } : null);
  const ctx = { llm, model, defaultLlm: "google/gemini-3.8-flash", modelCount: 413, worker: () => "Qwen 2.1 swap", usd: () => 0.064 };
  const v = BUILTINS.video;
  const w = (k: string) => headWords(step(v, k), ctx);
  check("G an LLM step: kind · model, what it reads, its own title", w("analysis"), { kind: "LLM", model: "Gemini 3.8 Flash", sub: "reads text · pictures · video · audio", rate: "$0.75 / M tokens · app", selector: null, search: false, title: "Who is who" });
  check("G … drawn title first, the kind opening the sub line", nodeHead(w("analysis")), { lead: "Who is who", model: "Gemini 3.8 Flash", sub: "LLM · reads text · pictures · video · audio" });
  check("G a script: Script · JavaScript · n in → m out, no rate (free — FR: never priced)", w("whoMessage"), { kind: "Script", model: null, sub: "JavaScript · 2 in → 1 out", rate: null, selector: null, search: false, title: "Build the who-message" });
  check("G … drawn", nodeHead(w("whoMessage")), { lead: "Build the who-message", model: null, sub: "Script · JavaScript · 2 in → 1 out" });
  check("G every script's sub line", v.steps.filter((s) => s.kind === "script").map((s) => headWords(s, ctx).sub), ["JavaScript · 2 in → 1 out", "JavaScript · 2 in → 3 out", "JavaScript · 1 in → 3 out", "JavaScript · 10 in → 4 out", "JavaScript · 2 in → 6 out", "JavaScript · 6 in → 1 out"]);
  check("G a script with no ports yet", headWords({ key: "s", kind: "script", with: { code: "(i) => ({})", ports: { inputs: [], outputs: [] } } }, ctx).sub, "JavaScript · no ports yet");
  check("G a model (its title is its model's short name: no lead)", [w("video"), nodeHead(w("video"))], [{ kind: "Model", model: "Wan-3.0-Prime", sub: "Reference-to-video", rate: "$0.0612 / s · your key", selector: null, search: false, title: null }, { lead: "Model", model: "Wan-3.0-Prime", sub: "Reference-to-video" }]);
  check("G helpers", [w("measure").sub, w("who").sub, [w("measure").title, w("who").title]], ["helper · the clip’s length and size", "helper · a saved character’s pictures", [null, null]]);
  check("G a template: text with {{blanks}}, no rate", headWords({ key: "t", kind: "template", with: { text: "Hi {{name}}" } }, ctx), { kind: "Template", model: null, sub: "helper · text with {{blanks}}", rate: null, selector: null, search: false, title: null });
  // FR (2026-10-07 — Daniel: "if it's free just don't display"): the board draws every node, a free one with NO rate line
  // (the node and the inspector print the rate only when there is one); the "+ Add a node" search prices no free node
  const FREE = ["measure", "character", "template", "script"];
  const allSteps = Object.values(BUILTINS).flatMap((d) => d.steps);
  check("G FR: every free node of the four system workflows has no rate (the board still draws it)", [allSteps.filter((s) => FREE.includes(s.kind)).length > 0, allSteps.filter((s) => FREE.includes(s.kind)).every((s) => headWords(s, ctx).rate === null)], [true, true]);
  check("G FR: … the paid ones keep theirs (LLM · GPU · Wan)", [w("analysis").rate, headWords(step(BUILTINS.image, "swap"), ctx).rate, w("video").rate], ["$0.75 / M tokens · app", "≈ $0.064 / picture · app", "$0.0612 / s · your key"]);
  check("G FR: measure and character have no rate", [w("measure").rate, w("who").rate], [null, null]);
  const palette = searchRows({ models: [], builtins: [], mine: [], defaultLlmName: "Gemini 3.8 Flash" });
  check("G FR: the node search — a free node (input, measure, script, template, character) carries no price; what costs keeps its own", palette.filter((r) => r.group === "Nodes").map((r) => [r.kind, r.price]), [
    ["llm", "≈ $0.01 · app"], ["measure", ""], ["script", ""], ["template", ""], ["character", ""], ["gpu", "≈ $0.064 / picture · app"], ["output", ""],
  ]);
  check("G FR: no node row says \"free\"", palette.some((r) => /\bfree\b/i.test(`${r.price} ${r.sub}`)), false);
  check("G a generic LLM", headWords({ key: "x", kind: "llm", with: { model: "deepseek/deepseek-v4.1-flash" } }, ctx), { kind: "LLM", model: "DeepSeek V4.1 Flash", sub: "reads text", rate: "$0.03 / M tokens · app", selector: null, search: false, title: null });
  check("G an old \"LLM · model\" title is not a title", headWords({ key: "x", kind: "llm", title: "LLM · Gemini 3.8 Flash", with: {} }, ctx).title, null);
  check("G an LLM before the pick", headWords({ key: "x", kind: "llm", with: {} }, { ...ctx, unpicked: true }), { kind: "LLM", model: null, sub: "no ports until a model is picked", rate: "no model yet", selector: "Pick a model", search: false, title: null });
  check("G a Model before the pick", headWords({ key: "x", kind: "model", with: {} }, ctx), { kind: "Model", model: null, sub: "its ports are the model’s own fields", rate: "no model yet", selector: "Search 413 models", search: true, title: null });
  check("G the GPU", headWords(step(BUILTINS.image, "swap"), ctx), { kind: "GPU", model: "Qwen 2.1", sub: "our GPU · fixed ports", rate: "≈ $0.064 / picture · app", selector: null, search: false, title: null });
  // the LLM node raw: the selector, the inspector-only fields, the ports
  check("G the selectors: the LLM's model only", [SELECTORS.llm, SELECTORS.template ?? null, SELECTORS.script ?? null], [["model"], null, null]);
  check("G the inspector-only fields", [INSPECTOR_ONLY.llm, INSPECTOR_ONLY.script], [["system", "vars", "response_format", "temperature", "seed", "max_tokens", "reasoning", "usdOnRow"], ["code", "ports"]]);
  const gem = toShape(llmShapeFor({ model: "google/gemini-3.8-flash" }), true);
  const photoWires = definitionToGraph({ name: "n", version: 1, inputs: [{ key: "photo", type: "image" }], steps: [{ key: "x", kind: "llm", with: { images: ["$inputs.photo"] } }], outputs: [] }).wires;
  const gen = boardPorts({ key: "x", kind: "llm", with: { model: "google/gemini-3.8-flash", system: "Be brief about {{angle}}", user: "Watch {{clip}} closely, then say who is in it", response_format: { type: "json_schema", json_schema: { name: "who", strict: true, schema: {} } }, images: ["$inputs.photo"] } }, gem, { wires: photoWires });
  check("G an LLM's rows: the user text set (one line), pictures, video, audio, its {{key}} values", gen.ins.filter((x) => x.shown).map((x) => [x.label, x.type, x.state, x.value]), [["user", "text", "set", "Watch {{clip}} cl…"], ["pictures", "images", "wired", null], ["video", "video", "empty", null], ["audio", "audio", "empty", null], ["clip", "json", "empty", null], ["angle", "json", "empty", null]]);
  check("G … system, response_format and the sampling fields are the inspector's (behind + n more)", gen.ins.filter((x) => !x.shown).map((x) => x.name).filter((n) => ["system", "response_format", "temperature", "reasoning"].includes(n)), ["system", "temperature", "reasoning", "response_format"]);
  check("G … a JSON answer gives json first", gen.outs.filter((x) => x.shown).map((x) => x.name), ["json"]);
  check("G … the outputs carry the call (request / response)", gem.outputs.map((o) => o.key), ["text", "json", "usd", "model", "tokens", "request", "response"]);
  const viaParts = boardPorts(step(v, "analysis"), gem, definitionToGraph(v));
  check("G a message built by a script: parts wired, user / the files not asked", viaParts.ins.filter((x) => x.shown).map((x) => [x.label, x.state, x.required]), [["parts", "wired", false], ["when", "wired", false]]);
  check("G … user is not required then", viaParts.ins.find((x) => x.name === "user")?.required, false);
  const plainText = boardPorts({ key: "x", kind: "llm", with: { model: "google/gemini-3.8-flash", user: "Hi" } }, gem, { wires: [] });
  check("G a plain answer gives text", plainText.outs.filter((x) => x.shown).map((x) => x.name), ["text"]);
  check("G a model that does not watch video: pictures only", toShape(llmShapeFor({ model: "anthropic/claude-sonnet-5.5" }), true).inputs.map((f) => f.name).filter((n) => ["images", "video", "audio"].includes(n)), ["images"]);
  check("G runs when · the gating input's label", whenWords(v, step(v, "analysis")), "Analyze the clip with Gemini is on");
  check("G runs when · a script's switch", whenWords(v, step(v, "bodies")), "step 6 · any is set");
  check("G a map item's reference prints as the item", stepPorts(step(BUILTINS.carousel, "edit"), { exact: true, inputs: [{ name: "prompt", kind: "textarea" }, { name: "images", kind: "uploads", accept: "image" }], outputs: [] }, definitionToGraph(BUILTINS.carousel).wires).ins.filter((x) => x.field).map((x) => [x.name, x.state, x.value]), [["prompt", "set", "item.prompt"], ["images", "set", "item.images"]]);
  // a template's leftover one-option field: never drawn, a definition that writes it still loads without a "gone" row
  const tpl = (registry as NodeRegistry).template;
  const tShape: ShapeLike = { exact: true, inputs: tpl.inputs.filter((f) => !f.hidden) as FieldLike[], outputs: tpl.outputs };
  const tRows = stepPorts({ key: "t", kind: "template", with: { [tpl.inputs.find(noChoice)!.name]: "text", text: "Hi" } }, tShape, []).ins;
  check("G a template: its one-option field is never drawn (nor gone)", [tRows.map((p) => p.name), tpl.inputs.filter(noChoice).length], [["text", "vars"], 1]);
}

// ── §H the system workflow in the editor ───────────────────────────────────────────────────────────────────────────
{
  const answer = { ref: "builtin:video", id: null, readOnly: true, version: 3 };
  const m = metaOf(answer);
  check("H a system workflow is editable: no lock, its slug kept", [m.readOnly, m.system, m.id], [false, "video", null]);
  check("H … a saved one is itself", metaOf({ ref: "u-1", id: "u-1", readOnly: false, version: 4, updatedAt: "2026-10-07T09:14:00Z" }).system, null);
  check("H the header's words (the contract's sentence)", [SYSTEM_STATUS, statusWords(m, false), statusWords(m, true)], ["system · your first edit saves a copy of your own", "system · your first edit saves a copy of your own", "Not saved · saves as a copy of your own"]);
  ok("H … from WORKFLOW_WORDS.builtinReadOnly", WORKFLOW_WORDS.builtinReadOnly.includes("your first edit saves a copy of your own"));
  check("H a saved workflow's words", [statusWords({ readOnly: false, id: "u-1", version: 4, savedAt: null }, false), statusWords({ readOnly: false, id: null, version: null, savedAt: null }, true)], ["Saved · v4", "Not saved"]);
  check("H the save goes to the system ref (PATCH = the copy); a saved one to its id; a new one POSTs", [saveTargetOf(m), saveTargetOf({ id: "u-1", system: null }), saveTargetOf({ id: null, system: null })], ["builtin:video", "u-1", undefined]);
  const copy = { id: "c-1", ref: "c-1", slug: "video", name: "Video · Wan 3.0", version: 1, saved: "copy", copiedFrom: "builtin:video", note: "Saved as a copy — Video · Wan 3.0 (yours)." };
  check("H the 201 answer is a copy; the toast is its note", [isCopy(m, copy), copiedWords(copy), copiedWords({ name: "Mine", note: undefined })], [true, "Saved as a copy — Video · Wan 3.0 (yours).", "Saved as a copy — Mine (yours)."]);
  check("H … a saved workflow's new version is not", isCopy({ system: null }, { saved: "new version" }), false);
  const after = savedMeta(m, copy, "2026-10-07T09:14:00Z");
  check("H after the copy: the user's own workflow (its id, version 1, no system)", [after.id, after.ref, after.system, after.readOnly, after.version, statusWords(after, false).startsWith("Saved")], ["c-1", "c-1", null, false, 1, true]);
  check("H the drafts: a system one by its ref, a saved one by its id, a new one none", [draftKeyOf(m), draftKeyOf({ id: "u-1", system: null }), draftKeyOf({ id: null, system: null })], ["builtin:video", "u-1", null]);
}

// ── §I what went in / what came out ────────────────────────────────────────────────────────────────────────────────
{
  const S = "https://storage.realstagram.ai/uploads/u1";
  // the llm node's own `request` / `response` (docs/WORKFLOWS_RAW.md "The contract"; S2's example)
  const request = {
    model: "google/gemini-3.8-flash",
    messages: [
      { role: "system", content: "You describe clips." },
      {
        role: "user",
        content: [
          { type: "text", text: "Who is in the clip?" },
          { type: "image_url", file: `${S}/face.png`, bytes: 293, mime: "image/jpeg", width: 64, height: 64 },
          { type: "video_url", file: `${S}/clip.mp4`, bytes: 17204, mime: "video/mp4", seconds: 2 },
          { type: "input_audio", file: `${S}/voice%20memo.mp3`, bytes: 1_572_864, mime: "audio/mpeg", format: "mp3" },
        ],
      },
    ],
    temperature: 0.2,
    usage: { include: true },
    response_format: { type: "json_schema", json_schema: { name: "who", strict: true, schema: { type: "object" } } },
    reasoning: { enabled: true },
  };
  const response = { content: '```json\n{"who": "a woman"}\n```', finish_reason: "stop", model: "google/gemini-3.8-flash", usage: { prompt_tokens: 1210, completion_tokens: 14, cost: 0.0042 } };
  const names = (id: string) => (id === "google/gemini-3.8-flash" ? "Gemini 3.8 Flash" : null);
  const cv = callView({ outputs: { text: response.content, json: { who: "a woman" }, usd: 0, request, response } }, names)!;
  check("I the facts line: the model by name, the request's own fields", cv.head, "Gemini 3.8 Flash · temperature 0.2 · reasoning on · response_format who");
  check("I the system text, whole", cv.system, "You describe clips.");
  check(
    "I the user message's parts in order: text as text, files as chips",
    cv.user.map((p) => (p.t === "text" ? `text: ${p.text}` : p.chip)),
    ["text: Who is in the clip?", "image · face.png · 293 B", "video · clip.mp4 · 17 KB · 2 s", "audio · voice memo.mp3 · 1.5 MB"],
  );
  check("I what came out: the raw answer and its line", cv.response, { content: '```json\n{"who": "a woman"}\n```', line: "finish stop · 1210 → 14 tokens · $0.0042" });
  check("I the user text to copy", cv.userText, "Who is in the clip?");
  const full = callView({ outputs: { request: { ...request, max_tokens: 8192, seed: 0, reasoning: undefined, response_format: undefined, temperature: 0.4 }, response: { ...response, model: "google/gemini-3.8-pro" } } }, (id) => (id === "google/gemini-3.8-pro" ? "Gemini 3.8 Pro" : names(id)))!;
  check("I max_tokens · seed when set; another model that answered is named", [full.head, full.response?.line], ["Gemini 3.8 Flash · temperature 0.4 · max_tokens 8192 · seed 0", "finish stop · 1210 → 14 tokens · $0.0042 · answered by Gemini 3.8 Pro"]);
  check("I a plain user string = one text part", userParts("Describe it."), [{ t: "text", text: "Describe it." }]);
  check("I an unknown model is never an id", callView({ outputs: { request: { model: "x/unknown", messages: [] } } })!.model, "LLM");
  check("I no request (not run yet, an old run) = nothing to show", callView({ outputs: { text: "x" } }), null);
  check("I bytes", [bytesWords(0), bytesWords(1023), bytesWords(17204), bytesWords(3_500_000)], ["0 B", "1023 B", "17 KB", "3.3 MB"]);
  // a script's inputs → outputs: code / ports never shown; a long string folded
  const long = "x".repeat(2500);
  const io = scriptIo({ outputs: { parts: [{ text: long }], any: true } }, { code: "(i) => …", ports: {}, job: { characters: [] }, seconds: 12.9 });
  check("I a script's inputs without its code", JSON.parse(io.inputs!.full), { job: { characters: [] }, seconds: 12.9 });
  check("I a string over 2 000 characters is folded (… show all = the whole)", [io.outputs!.folded, io.outputs!.text.length < io.outputs!.full.length, io.outputs!.text.includes(`${"x".repeat(2000)}…`), JSON.parse(io.outputs!.full).parts[0].text.length], [true, true, true, 2500]);
  check("I a short value is not folded", jsonBox({ a: 1 }), { text: '{\n  "a": 1\n}', full: '{\n  "a": 1\n}', folded: false });
  check("I the inputs not read yet: outputs only", scriptIo({ outputs: { a: 1 } }).inputs, null);
}

// ── §J the words ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  const GONE = /Prompt enhance|recipe|renderer/;
  const hits: string[] = [];
  for (const dir of ["src/components/workflows/editor", "src/components/runs"]) {
    for (const f of readdirSync(`${ROOT}${dir}`)) {
      readFileSync(`${ROOT}${dir}/${f}`, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (GONE.test(line)) hits.push(`${dir}/${f}:${i + 1}`);
        });
    }
  }
  check("J no \"Prompt enhance\" / \"recipe\" / \"renderer\" in the editor or the run view", hits, []);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
