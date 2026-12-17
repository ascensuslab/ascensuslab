// VE7 (2026-12-14, docs/changes/2026-12-14-dub-bulk-ve7.md): waiting for a turn at ElevenLabs / WaveSpeed. Several reels
// sent at once pass a provider's own limit (ElevenLabs: 3 dubs at once on every self-serve plan, 10 on Enterprise —
// https://elevenlabs.io/docs/overview/capabilities/dubbing; WaveSpeed: by account level —
// https://wavespeed.ai/docs/account-levels). Such a refusal started nothing, so the step waits and asks again. ONLY such
// a refusal: a timeout, a cut or a 5xx on a paid start may have started it (a second one would pay twice), and credits
// used up are not a queue — both fail at once, as before. PURE.

/** the providers' own codes for "too many at once" / "too fast": nothing was started */
const WAIT_CODES: ReadonlySet<string> = new Set(["too_many_concurrent_requests", "concurrent_limit_exceeded", "rate_limit_exceeded", "too_many_requests", "system_busy"]);
/** codes that also come as a 429 (or beside one) and no waiting clears: credits or a day's allowance used up (1407 = WaveSpeed's) */
const SPENT_CODES: ReadonlySet<string> = new Set(["quota_exceeded", "insufficient_credits", "daily_generation_limit_reached", "payment_required", "1407"]);
const SPENT_RE = /quota|credit|insufficient|balance|top[ -]?up|daily|per day/i;

/** does this refusal only mean "not now"? The code decides first (a "limit reached" in the words is either), then the
 *  words of a bare 429. Anything that is not a 4xx answer is never one. */
export function isBusyRefusal(o: { http: number; codes?: readonly (string | null | undefined)[]; text?: string }): boolean {
  if (o.http < 400 || o.http >= 500) return false;
  const codes = (o.codes ?? []).flatMap((c) => (c ? [c.toLowerCase()] : []));
  if (codes.some((c) => SPENT_CODES.has(c))) return false;
  if (codes.some((c) => WAIT_CODES.has(c))) return true;
  if (o.http !== 429) return false;
  const text = o.text ?? "";
  return /concurren/i.test(text) || !SPENT_RE.test(text);
}

/** the step route's `code` for it (with HTTP 429): the worker waits on this one only, never on a bare 429 (the voice's
 *  daily cap is one too) */
export const BUSY_CODE = "busy";
/** a paid start the provider refused for now. `projectId`: the ElevenLabs project that exists already (its language was
 *  refused) — the next ask adds the language to it, never a second project (billed when created) */
export class BusyError extends Error {
  constructor(message: string, readonly projectId: string | null = null) {
    super(message);
  }
}

/** how long a start waits for its turn in all: 20 reels through 3 dubbing slots are 7 rounds of a few minutes */
export const TURN_MAX_MS = 2 * 3600_000;
/** the waits grow to two minutes: past 60 s Trigger.dev sets the task aside and its place goes to another run */
const TURN_STEPS_MS = [24_000, 45_000, 80_000, 120_000];
/** the nth wait (0 = the first), ± 25 % so runs sent together do not all ask at the same second */
export const turnDelayMs = (n: number, rand: () => number = Math.random): number => Math.round(TURN_STEPS_MS[Math.min(Math.max(0, n), TURN_STEPS_MS.length - 1)] * (0.75 + rand() * 0.5));
/** a language asked on a kept project whose answer was lost: that request is over after this (dubV2.ts gives up at 110 s),
 *  so the project then lists the language or it never will */
export const SETTLED_MS = 120_000;

/** what a start keeps on its step's row while it has no job yet (outputs.job): `waiting` = refused for now, nothing
 *  started; `asking` = a paid start is being asked — a task that stopped there may have started it. `again` (DF1) = the
 *  dub's second sending after a failure ElevenLabs called retryable (none = the first) */
export type Turn = { state: "waiting" | "asking"; since: number; n: number; projectId: string | null; again?: number };
export const turnValue = (t: Turn): Record<string, unknown> => ({ turn: t.state, since: t.since, n: t.n, ...(t.projectId ? { projectId: t.projectId } : {}), ...(t.again ? { again: t.again } : {}) });
export function turnOf(v: Record<string, unknown>): Turn | null {
  if ((v.turn !== "waiting" && v.turn !== "asking") || typeof v.since !== "number") return null;
  return { state: v.turn, since: v.since, n: typeof v.n === "number" ? v.n : 0, projectId: typeof v.projectId === "string" && v.projectId ? v.projectId : null, ...(againOf(v.again) ? { again: againOf(v.again) } : {}) };
}
/** DF1: how many times a dub was sent again, as kept on a row (anything else = 0) */
export const againOf = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0);
