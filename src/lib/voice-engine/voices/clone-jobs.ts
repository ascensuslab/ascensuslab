// One voice-creation request (Instant Voice Clone) = one voice, even replayed (a reload right after "Save voice" must
// never create a second voice). The caller sends a stable `requestId`; the request is noted in the store BEFORE
// calling ElevenLabs:
//   • no trace (or a failure, or a "running" request too old to be alive) → claimed;
//   • already done → the created voice is returned, no other voice is created;
//   • running → "pending": the caller polls with cloneStatus.
// Pure logic, tested by test/voices.test.ts.

export interface CloneJob {
  state: "running" | "done" | "failed";
  startedAt: number;
  updatedAt: number;
  voiceId?: string;
  error?: string;
}

/** Beyond this, a "running" request is dead (a creation call lasts 120 s at most). */
export const CLONE_JOB_STALE_MS = 180_000;

/** Valid request id, or null: without one, no idempotency. */
export function cloneRequestId(raw: unknown): string | null {
  return typeof raw === "string" && /^[a-z0-9][a-z0-9-]{7,63}$/.test(raw) ? raw : null;
}

export function cloneJobKey(requestId: string): string {
  return `voices/clone-jobs/${requestId}.json`;
}

export type ClaimOutcome = { outcome: "claimed" } | { outcome: "running" } | { outcome: "done"; voiceId: string };

/** What to do with the request (pure): `write` = the record to write (undefined = write nothing). */
export function claimDecision(cur: CloneJob | null, now: number): { write: CloneJob | undefined; result: ClaimOutcome } {
  if (cur?.state === "done" && cur.voiceId) return { write: undefined, result: { outcome: "done", voiceId: cur.voiceId } };
  if (cur?.state === "running" && now - cur.startedAt < CLONE_JOB_STALE_MS) return { write: undefined, result: { outcome: "running" } };
  return { write: { state: "running", startedAt: now, updatedAt: now }, result: { outcome: "claimed" } };
}

export type CloneStatus = { state: "none" } | { state: "running" } | { state: "done"; voiceId: string } | { state: "failed"; error: string };

export const INTERRUPTED = "The voice was not created: the creation was interrupted. Your samples are still here — press Save voice again.";

/** State returned to the caller (pure). */
export function jobStatus(cur: CloneJob | null, now: number): CloneStatus {
  if (!cur) return { state: "none" };
  if (cur.state === "done" && cur.voiceId) return { state: "done", voiceId: cur.voiceId };
  if (cur.state === "running") return now - cur.startedAt < CLONE_JOB_STALE_MS ? { state: "running" } : { state: "failed", error: INTERRUPTED };
  return { state: "failed", error: cur.error || INTERRUPTED };
}
