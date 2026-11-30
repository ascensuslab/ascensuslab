// Recipe · one step — an unsaved one-step run (the Playground's model and LLM pages: src/lib/workflows/oneStep.ts; the
// connector's run of a definition): its one step's fields resolved from the run's inputs, the node run, the run's
// outputs read from it. The definition is the run's own (what the page sent), so this recipe has no settings of its own.
// CS1 (2026-11-30): a bundle of steps side by side (recipes/index.ts isOneStep — each reads the run's inputs only, e.g.
// Image Studio's depth map + Neon's answer): each step the same way, one after the other in the definition's order.
import { resolveValue, resolveWith, type ResolveScope } from "@/lib/workflows/resolve";
import type { Recipe } from "./runtime";

export const one: Recipe = {
  slug: "one",
  name: "One step",
  outline: { slug: "one", version: 0 },
  settings: {},
  async run({ input, node, outline, runId }) {
    const inputs = Object.fromEntries(outline.inputs.map((i) => [i.key, input(i.key)]).filter(([, v]) => v !== undefined));
    const before: ResolveScope = { inputs, steps: {}, run: { id: runId } };
    const done: ResolveScope["steps"] = {};
    for (const step of outline.steps) {
      const fields = resolveWith(step.with && typeof step.with === "object" ? (step.with as Record<string, unknown>) : {}, before).values;
      done[step.key] = { outputs: await node(step.key, fields) };
    }
    const after: ResolveScope = { ...before, steps: done };
    const out: Record<string, unknown> = {};
    for (const o of outline.outputs) {
      const v = resolveValue(o.from, after);
      out[o.key] = v === undefined ? null : v;
    }
    return out;
  },
};
