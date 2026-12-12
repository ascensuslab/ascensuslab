// Workflows — the node registry: one NodeDef per kind (types.ts is the contract), the provider calls the recipes make
// (src/lib/recipes/runtime.ts node()) — llm (ONE chat call whose fields are the request as sent), model (any model of
// the catalog), gpu (a self-hosted worker of runpod.json) — and the helpers: template (plain text with {{blanks}}),
// measure (ffmpeg), character (a read of saved assets), script (a step of logic its recipe runs in-process; never
// started as a node). SERVER ONLY (the paid nodes call the run cores; the client reads node shapes from the API).
// validate.ts, estimate.ts, the recipes and the MCP take `registry` as a parameter; `getNode(kind)` answers null for a
// kind it does not hold. Open nodes (a `with` key beyond the declared fields) declare validate.ts's ANY_FIELD ("*"): the
// llm (its {{key}} values), model (the model's own fields; its outputs too) and script (its declared ports). ADAPTIVE
// nodes — llm, model, gpu and script — also declare `shape(with)` + `shapeBy` (types.ts NodeShape): their exact ports
// given the step's model / worker / ports; the static inputs stay the kind's base. validate.ts asks for the shape with
// `resolveShapes: true` (the MCP and the routes); the node listings answer it for `model=` / `worker=`.

import type { NodeDef, NodeRegistry } from "@/lib/workflows/types";
import { characterNode } from "./character";
import { llmNode } from "./llm";
import { measureNode } from "./measure";
import { mediaNode } from "./media";
import { modelNode } from "./model";
import { runpodNode } from "./runpod";
import { scriptNode } from "./script";
import { templateNode } from "./template";
import { depthNode, lipsyncNode, voiceNode } from "./voice";

const NODES: readonly NodeDef[] = [llmNode, templateNode, scriptNode, measureNode, mediaNode, characterNode, modelNode, runpodNode, voiceNode, lipsyncNode, depthNode];

export const registry: NodeRegistry = Object.freeze(Object.fromEntries(NODES.map((n) => [n.kind, n])));

export function getNode(kind: string): NodeDef | null {
  return typeof kind === "string" && Object.prototype.hasOwnProperty.call(registry, kind) ? registry[kind] : null;
}

export { llmFieldProblems, llmShapeFor } from "./llm";
export { modelShapeFor, modelOutputsFor } from "./model";
export { gpuShapeFor } from "./runpod";
export { scriptShapeFor } from "./script";
export { readPorts } from "@/lib/workflows/ports";
