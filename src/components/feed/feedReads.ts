// Which of the Feed's re-reads are worth running (OP2, audit PF-11, 2026-12-07) — pure, used by useJobsFeed.ts.

import type { Job } from "@/lib/jobs";

/** POST /api/reconcile's answer settled a row (`generations.completed + failed > 0`, src/lib/generations.ts
 *  reconcileUserGenerations). Any other answer — nothing settled, a failed call, a shape we do not know — is false. */
export function sweepSettled(answer: unknown): boolean {
  const g = (answer as { generations?: { completed?: unknown; failed?: unknown } } | null)?.generations;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return !!g && n(g.completed) + n(g.failed) > 0;
}

/** The newest created_at among the cards that came from a row (ISO, ms precision), or null when there is none. Cards
 *  still being sent (no row id yet) carry the browser's clock and are left out. */
export function newestCreatedAt(jobs: readonly Pick<Job, "dbId" | "startedAt">[]): string | null {
  let newest = -Infinity;
  for (const j of jobs) if (j.dbId && j.startedAt > newest) newest = j.startedAt;
  return Number.isFinite(newest) ? new Date(newest).toISOString() : null;
}
