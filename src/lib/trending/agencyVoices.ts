// The agency's model voices (VO1, 2026-11-01 — opus5-changes/2026-11-01-agency-voices/BRIEF.md; the agency's contract
// docs/changes/2026-11-02-agency-voices.md; docs/TRENDING.md "Agency voices (VO1)"). The voices cloned for each model stay
// in the agency CRM's own account; it serves a listing, server to server with the trending bearer:
//   GET /api/v1/voices → { voices: [{ model, market, voice_id, voice_name, tags, note, sample_url, updated_at }], tones,
//   max_chars } — ONE row per voice (a model may have several; `tags` / `note` say when to use each), `sample_url` a clean
//   ~5 s MP3 on the agency's media host (public, stable). `voice_id` names the voice; it is not a key.
//   readVoices(raw)              PURE — every row checked (strings; `tags` an array of strings; `note` a string or null;
//                                `sample_url` an https file on the agency's media host or our own storage); a row that
//                                fails is skipped, never shown half-read — ONE summary line per read ("agency voices:
//                                skipped 2 of 5 (…)"), not one per row.
//   voicesForNames(voices, names) PURE — the voices whose `model` is one of a character's agency_names (case aside,
//                                trimmed), in the listing's order.
//   agencyVoices(now?)           SERVER — the listing, read at most once an hour per server instance (the contract asks for
//                                an hour: the agency makes each sample lazily, one call to its voice provider per voice the
//                                first time); callers that arrive while a read is out wait for that read; a failed read is
//                                never kept (the next caller asks again). The agency not configured → no voices, source
//                                "mock", no call.
// The bearer (TRENDING_API_KEY) is read inside the call only — never logged, never echoed, never sent to the browser. This
// module imports nothing of the trending client (agency.ts): the Characters page imports its pure parts, so the 15 s
// timeout, the error words and agencyConfigured()'s rule are agency.ts's, restated here. Nothing here fetches a sample
// (display only — mediaHosts.ts: the browser plays it). POST /api/v1/voices/speak is VO2 (parked, docs/TO_IMPLEMENT.md).
import { isOwnStorageUrl } from "@/lib/media";
import { TrendingSourceError } from "@/lib/trending/errors";
import { isAgencyMediaUrl } from "@/lib/trending/mediaHosts";

/** how long one read of the listing is reused (the contract: an hour) */
export const AGENCY_VOICES_TTL_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 15_000;

export type AgencyVoice = {
  /** the agency's model name (matched against characters.agency_names) */
  model: string;
  market: string;
  /** names the voice on the agency side (VO2 passes it back to /speak); not a key */
  voice_id: string;
  voice_name: string;
  /** when to use this voice ("Chatting", "Marketing"…; [] when none) */
  tags: string[];
  /** the tags joined with " · ", null when none */
  note: string | null;
  /** the ~5 s sample: an https file on the agency's media host (or our storage) */
  sample_url: string;
  updated_at: string;
};

export type AgencyVoices = { voices: AgencyVoice[]; as_of: string; cached: boolean; source: "agency" | "mock" };

/** a sample the browser may play: an https file on the agency's media host, or our own storage (a copy) */
export const isPlayableSample = (url: unknown): url is string => isAgencyMediaUrl(url) || isOwnStorageUrl(url);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** One row → a voice, or the reason it can't be shown. */
function readVoice(v: unknown): AgencyVoice | string {
  const r = obj(v);
  const model = text(r.model);
  const voice_id = text(r.voice_id);
  const voice_name = text(r.voice_name);
  if (!model || !voice_id || !voice_name) return "no model / voice";
  if (r.market !== undefined && r.market !== null && typeof r.market !== "string") return "a bad market";
  if (!Array.isArray(r.tags) || !r.tags.every((t) => typeof t === "string")) return "bad tags";
  if (r.note !== null && r.note !== undefined && typeof r.note !== "string") return "a bad note";
  if (typeof r.sample_url !== "string" || !r.sample_url) return "no sample_url";
  if (!isPlayableSample(r.sample_url)) return "a sample off the agency's host";
  return {
    model,
    market: typeof r.market === "string" ? r.market.trim() : "",
    voice_id,
    voice_name,
    tags: (r.tags as string[]).map((t) => t.trim()).filter(Boolean),
    note: text(r.note),
    sample_url: r.sample_url,
    updated_at: typeof r.updated_at === "string" ? r.updated_at : "",
  };
}

/** The listing's voices (the answer `{ voices }`, or the rows themselves), every row checked; the rows skipped go into ONE
 *  line through `log` (none → no line). A repeat (the same model + voice_id) is skipped too. Pure but for `log`. */
export function readVoices(raw: unknown, log: (line: string) => void = (l) => console.info(l)): AgencyVoice[] {
  const rows: unknown[] = Array.isArray(raw) ? raw : Array.isArray(obj(raw).voices) ? (obj(raw).voices as unknown[]) : [];
  const out: AgencyVoice[] = [];
  const seen = new Set<string>();
  const why = new Map<string, number>();
  for (const row of rows) {
    let v = readVoice(row);
    if (typeof v !== "string") {
      const key = `${v.model.toLowerCase()}|${v.voice_id}`;
      if (seen.has(key)) v = "a repeat";
      else seen.add(key);
    }
    if (typeof v === "string") why.set(v, (why.get(v) ?? 0) + 1);
    else out.push(v);
  }
  const skipped = rows.length - out.length;
  if (skipped) log(`agency voices: skipped ${skipped} of ${rows.length} (${[...why].map(([r, n]) => (why.size === 1 ? r : `${n} ${r}`)).join(", ")})`);
  return out;
}

/** The voices of a character: those whose `model` is one of her agency names (case aside, trimmed), in the listing's
 *  order — several when the agency has several for her model. */
export function voicesForNames(voices: readonly AgencyVoice[], names: readonly string[] | null | undefined): AgencyVoice[] {
  const want = new Set((names ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean));
  if (!want.size) return [];
  return voices.filter((v) => want.has(v.model.trim().toLowerCase()));
}

// ── the server side ──

/** agency.ts agencyConfigured()'s rule (TRENDING_API_URL + TRENDING_API_KEY), restated — see the header */
const configured = (): boolean => !!process.env.TRENDING_API_URL && !!process.env.TRENDING_API_KEY;

/** GET /api/v1/voices with the bearer, 15 s; the answer's JSON, or TrendingSourceError (agency.ts's words): 401 / 403 →
 *  502 "refused our key", another non-2xx → 502 with the agency's own `{ error }` (capped), timeout → 504, unreachable →
 *  502. A 404 is a failure too (the route not there): never kept as "no voices". */
async function getListing(): Promise<unknown> {
  const base = (process.env.TRENDING_API_URL ?? "").replace(/\/+$/, "");
  let res: Response;
  try {
    res = await fetch(`${base}/api/v1/voices`, {
      method: "GET",
      cache: "no-store",
      headers: { Authorization: `Bearer ${process.env.TRENDING_API_KEY ?? ""}`, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new TrendingSourceError(`The agency's voices didn't answer within ${TIMEOUT_MS / 1000} s.`, 504);
    }
    throw new TrendingSourceError(`Couldn't reach the agency's voices (${e instanceof Error ? e.message : String(e)}).`, 502);
  }
  const data: unknown = await res.json().catch(() => null);
  if (res.status === 200 && data) return data;
  const e = obj(data).error;
  const theirs = typeof e === "string" && e.trim() ? ` — “${e.trim().slice(0, 240)}”` : "";
  if (res.status === 401 || res.status === 403) throw new TrendingSourceError(`The agency refused our key for its voices (HTTP ${res.status})${theirs}.`, 502);
  if (res.status >= 200 && res.status < 300) throw new TrendingSourceError("The agency's voices answer wasn't readable JSON.", 502);
  throw new TrendingSourceError(`The agency's voices listing failed (HTTP ${res.status})${theirs}.`, 502);
}

type Held = { at: number; value: Omit<AgencyVoices, "cached"> };
const G = globalThis as typeof globalThis & { __rsAgencyVoices?: { held: Held | null; reading: Promise<Held> | null } };
const state = () => (G.__rsAgencyVoices ??= { held: null, reading: null });

/** The agency's voices (kept AGENCY_VOICES_TTL_MS per server instance; a failed read throws TrendingSourceError and is
 *  never kept). Not configured → `{ voices: [], source: "mock" }` with no call. */
export async function agencyVoices(now = Date.now()): Promise<AgencyVoices> {
  if (!configured()) return { voices: [], as_of: new Date(now).toISOString(), cached: false, source: "mock" };
  const s = state();
  if (s.held && now - s.held.at < AGENCY_VOICES_TTL_MS) return { ...s.held.value, cached: true };
  s.reading ??= (async () => {
    const voices = readVoices(await getListing());
    const held: Held = { at: now, value: { voices, as_of: new Date(now).toISOString(), source: "agency" } };
    s.held = held;
    return held;
  })().finally(() => {
    s.reading = null;
  });
  const held = await s.reading;
  return { ...held.value, cached: false };
}

/** Forget the held listing (the golden). */
export function forgetAgencyVoices(): void {
  const s = state();
  s.held = null;
  s.reading = null;
}
