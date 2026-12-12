// Workflows — deterministic ids (docs/WORKFLOWS.md §4 EB, 2026-10-07). NODE ONLY (node:crypto). A step's row, the
// generations row(s) a step makes and a batch's child runs all get ids derived from what they are, never random: a
// double start (two advances racing, a replayed settle, the tick and the MCP at once) loses at a primary key —
// `generations` 23505 → the cores' 409 (the runner links the row that won), `workflow_steps` / `workflow_runs`
// `on conflict do nothing`. Daniel, 2026-10-07: "nothing sent twice" (the Wan claim rule, unchanged).
//
// uuidFrom(...parts) = sha256("wf" ␀ part1 ␀ part2 …) (numbers as their decimal text, ␀ = U+0000), the first 16 bytes
// shaped as an RFC 9562 UUID: the version nibble 8 ("v8", custom), the variant bits 10. The golden pins fixed vectors
// (scripts/workflows-golden.mts §C) — they never change: a run's step ids are written into rows that outlive deploys.

import { createHash } from "node:crypto";

/** sha256("wf" + "\u0000" + the parts joined by "\u0000"), the first 16 bytes as a v8 UUID */
export function uuidFrom(...parts: (string | number)[]): string {
  const material = ["wf", ...parts.map((p) => (typeof p === "number" ? String(p) : p))].join("\u0000");
  const b = createHash("sha256").update(material, "utf8").digest().subarray(0, 16);
  const bytes = Buffer.from(b);
  bytes[6] = (bytes[6] & 0x0f) | 0x80; // version 8
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
  const h = bytes.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** a step's row: one per (run, key) for a plain step / a map PARENT, one per (run, key, n) for a map child */
export const stepId = (runId: string, key: string, mapIndex?: number | null): string =>
  uuidFrom("wf-step", runId, key, mapIndex ?? "");

/** the generations row a step makes on attempt `attempt` (a carousel: one per slide, `i` = the slide) */
export const generationIdFor = (stepId: string, attempt: number, i = 0): string => uuidFrom("wf-gen", stepId, attempt, i);

/** CM1: the row of a cut slide (the Carousel's split, nodes/media.ts) — per (step, grid, panel), NOT per attempt: a
 *  retried split rewrites the same rows (upsert by id), never a second set */
export const cutGenerationId = (stepId: string, grid: number, panel: number): string => uuidFrom("wf-cut", stepId, grid, panel);

/** a batch's child run for item `itemIndex` */
export const childRunId = (parentRunId: string, itemIndex: number): string => uuidFrom("wf-child", parentRunId, itemIndex);
