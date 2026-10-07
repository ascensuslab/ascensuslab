// Workflows — the node registry (docs/WORKFLOWS.md §0 + §4 NN, 2026-10-07 — Daniel: "nodes must be very adaptable";
// RB2, 2026-10-07 night: "in the end I want the workflows to be raw, and we should be able to design our current setups
// for Wan and Qwen and the carousel from raw building blocks"). One NodeDef per kind (types.ts is the contract): the
// raw calls — llm (ONE chat call whose fields are the request as sent — RAW, 2026-10-07 morning: "one call is one
// node", no recipes), model (any model of the catalog), gpu (a self-hosted worker of runpod.json) — and the pure
// helpers — script (JavaScript in the open, sandboxed: every piece of logic around a call), template (plain text with
// {{blanks}}), measure (ffmpeg), character (a read of saved assets). The four built-ins are assembled from them; the
// first build's wrappers of today's cores (core.wan / core.swap / core.upscale / core.carousel) are gone. `workflow` is
// not a node: validate.ts / expand.ts inline a sub-workflow before anything runs. SERVER ONLY (the paid nodes call the
// run cores; the client reads node shapes from the API). validate.ts, estimate.ts, the runner and the MCP take
// `registry` as a parameter; `getNode(kind)` answers null for a kind it does not hold. Open nodes (a `with` key beyond
// the declared fields) declare validate.ts's ANY_FIELD ("*"): the llm (its {{key}} values) and model (the model's own
// fields; its outputs too) — nowhere else. ADAPTIVE nodes (slice AD, 2026-10-08 — Daniel: "it can't even accept images if
// the model can't take images"): llm, model and gpu also declare `shape(with)` + `shapeBy` (types.ts NodeShape) — their
// exact ports given the step's model / worker; the static inputs stay the kind's base. validate.ts asks for the shape
// with `resolveShapes: true` (the MCP and the routes); the node listings answer it for `model=` / `worker=`.
// script — JavaScript in the open, sandboxed; S1 2026-10-07 (open "*" in and out; its exact ports = the `ports` it declares).

import type { NodeDef, NodeRegistry } from "@/lib/workflows/types";
import { characterNode } from "./character";
import { llmNode } from "./llm";
import { measureNode } from "./measure";
import { modelNode } from "./model";
import { runpodNode } from "./runpod";
import { scriptNode } from "./script";
import { templateNode } from "./template";

const NODES: readonly NodeDef[] = [llmNode, templateNode, scriptNode, measureNode, characterNode, modelNode, runpodNode];

export const registry: NodeRegistry = Object.freeze(Object.fromEntries(NODES.map((n) => [n.kind, n])));

export function getNode(kind: string): NodeDef | null {
  return typeof kind === "string" && Object.prototype.hasOwnProperty.call(registry, kind) ? registry[kind] : null;
}

export { llmFieldProblems, llmShapeFor } from "./llm";
export { modelShapeFor, modelOutputsFor } from "./model";
export { gpuShapeFor } from "./runpod";
export { scriptShapeFor, readPorts } from "./script";
