// The ElevenLabs voice list when ElevenLabs is unwell (seen in production: GET /v2/voices answering 502 in 0.4 s
// while /v1/voices answered 200; the voices screen stayed on "Loading…"). Pure logic, tested by
// test/voice-list.test.ts.
//
//   1. /v2/voices, paginated (the COMPLETE list);
//   2. on a failure that is NOT a refused key (5xx, 429, timeout, network cut, route changed): /v1/voices (not
//      paginated, show_legacy=false → may be narrower than /v2: never a proof);
//   3. both failing: the last complete list known (a copy kept after each successful /v2), marked "stale";
//   4. key refused (401/403): no fallback that would hide it — the owner must see the key is refused.
//
// SAFETY RULE: only a fresh and complete /v2 list may drive a write that depends on the list (removing "dead"
// voices, voices offered in menus). /v1, an old copy or no list → those writes do not run (trustedVoiceIds).
import { withTimeout } from "../util/timeout";

export type VoiceListSource = "v2" | "v1" | "stale" | "none";
export type VoiceListFailure = "down" | "key";

export interface VoiceListResult<V> {
  voices: V[];
  source: VoiceListSource;
  /** True only for a fresh /v2: the only list that proves an absent voice no longer exists. */
  complete: boolean;
  /** Date of the list (now for v2/v1, date of the copy for stale), null without a list. */
  asOf: string | null;
  /** Why the fresh list is missing: ElevenLabs down, or key refused. null if v2/v1 answered. */
  failure: VoiceListFailure | null;
  /** Technical message (logs); never a secret. */
  error: string | null;
}

export interface LastKnownVoices<V> { v: 1; asOf: string; voices: V[] }

export interface VoiceListDeps<V> {
  v2: () => Promise<V[]>;
  v1: () => Promise<V[]>;
  readLastKnown: () => Promise<LastKnownVoices<V> | null>;
  /** Copy of the last complete list; called off the response path (defer). */
  saveLastKnown: (snap: LastKnownVoices<V>) => Promise<void>;
  /** Runs work after the answer; must never throw. */
  defer: (work: () => Promise<void>) => void;
  now?: () => Date;
  /** Total time given to the list (v2 + v1 + copy), so callers answer fast even if ElevenLabs is silent. */
  budgetMs: number;
}

const TIMED_OUT = Symbol("timed-out");

/** HTTP status of an ElevenLabs error ("ElevenLabs 502: …" from src/elevenlabs/client.ts, or `status`). */
export function upstreamStatus(err: unknown): number | null {
  const s = (err as { status?: unknown } | null)?.status;
  if (typeof s === "number") return s;
  const m = /^ElevenLabs (\d{3})\b/.exec(String((err as Error | null)?.message ?? ""));
  return m ? Number(m[1]) : null;
}

/** Key refused (401, 403): never hidden by a fallback. */
export const isAuthFailure = (err: unknown) => { const s = upstreamStatus(err); return s === 401 || s === 403; };

const short = (err: unknown) => String((err as Error | null)?.message ?? err ?? "").slice(0, 200);

async function bounded<T>(work: () => Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let p: Promise<T>;
  try { p = work(); } catch (e) { return Promise.reject(e); }
  return withTimeout(p, Math.max(1, ms), TIMED_OUT);
}

function validSnapshot<V>(s: LastKnownVoices<V> | null): s is LastKnownVoices<V> {
  return Boolean(s && s.v === 1 && typeof s.asOf === "string" && Array.isArray(s.voices) && s.voices.length > 0);
}

export async function resolveVoiceList<V>(deps: VoiceListDeps<V>): Promise<VoiceListResult<V>> {
  const now = deps.now ?? (() => new Date());
  const started = Date.now();
  const left = () => deps.budgetMs - (Date.now() - started);
  const fresh = (voices: V[], source: "v2" | "v1"): VoiceListResult<V> =>
    ({ voices, source, complete: source === "v2", asOf: now().toISOString(), failure: null, error: null });

  // 1. /v2: at most ~60 % of the budget, the rest for /v1 and the copy.
  let v2Error: unknown;
  try {
    const r = await bounded(deps.v2, Math.round(deps.budgetMs * 0.6));
    if (r === TIMED_OUT) throw new Error("ElevenLabs /v2/voices did not answer in time");
    const voices = r;
    // An empty list proves nothing (emptied account or truncated answer): never written as the copy.
    if (voices.length) {
      const snap: LastKnownVoices<V> = { v: 1, asOf: now().toISOString(), voices };
      try { deps.defer(() => deps.saveLastKnown(snap).catch(() => undefined)); } catch { /* never blocking */ }
    }
    return fresh(voices, "v2");
  } catch (e) { v2Error = e; }

  if (isAuthFailure(v2Error)) return { voices: [], source: "none", complete: false, asOf: null, failure: "key", error: short(v2Error) };

  // 2. /v1: maybe narrower, but fresh.
  let v1Error: unknown;
  try {
    const r = await bounded(deps.v1, Math.max(3_000, left() - 1_000));
    if (r === TIMED_OUT) throw new Error("ElevenLabs /v1/voices did not answer in time");
    return fresh(r, "v1");
  } catch (e) { v1Error = e; }
  if (isAuthFailure(v1Error)) return { voices: [], source: "none", complete: false, asOf: null, failure: "key", error: short(v1Error) };

  // 3. The last complete list known.
  const error = `v2: ${short(v2Error)} · v1: ${short(v1Error)}`;
  let snap: LastKnownVoices<V> | null = null;
  try {
    const r = await bounded(deps.readLastKnown, Math.max(1_500, Math.min(5_000, left())));
    snap = r === TIMED_OUT ? null : r;
  } catch { snap = null; }
  if (validSnapshot(snap)) return { voices: snap.voices, source: "stale", complete: false, asOf: snap.asOf, failure: "down", error };
  return { voices: [], source: "none", complete: false, asOf: null, failure: "down", error };
}

/** The ids that may JUDGE a voice dead (deadAssigned, resolveCreatorVoice): fresh /v2 list only. */
export function trustedVoiceIds(list: Pick<VoiceListResult<{ voice_id: string }>, "voices" | "complete" | "source">): Set<string> | null {
  if (!list.complete || list.source !== "v2" || !list.voices.length) return null;
  return new Set(list.voices.map((v) => v.voice_id));
}

