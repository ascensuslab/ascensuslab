// CV1 (2026-12-20, docs/changes/2026-12-20-crm-shared-voices.md): Lab's server-to-server calls to the CRM's Lab Voices
// API (the shared marketing voice database). SERVER ONLY — the key never reaches a browser.
//   env CRM_LAB_VOICES_KEY       the bearer (the CRM calls the same value LAB_VOICES_API_KEY; that name is read as a
//                                fallback). Unset → every call answers 503 { code: "not_connected" } without a fetch.
//   env CRM_LAB_VOICES_URL       the CRM's origin, default https://ascensusagency.com (https only; http only for a
//                                localhost mock — the dev walk's).
// Every call has a timeout. The CRM's own errors pass through ({ error } and its status), except: 401 (our key refused)
// → 502 { code: "key_refused" } (a 401 in the browser would read as Lab's own session gone), 503 not_configured →
// 503 { code: "crm_not_configured" }, a timeout → 504 { code: "timeout" }, unreachable / not JSON → 502.

export const CRM_VOICES_DEFAULT_URL = "https://ascensusagency.com";

/** per call kind: the lists 15 s, a trash action 20 s, a transcription 60 s, a generation 120 s (RealVoice included) */
export const CRM_TIMEOUTS = { read: 15_000, write: 20_000, transcribe: 60_000, generate: 120_000 } as const;

type Env = Record<string, string | undefined>;

export function crmVoicesKey(env: Env = process.env): string | null {
  const k = (env.CRM_LAB_VOICES_KEY ?? env.LAB_VOICES_API_KEY ?? "").trim();
  return k || null;
}

/** The CRM's origin, or null when the env names one that is not allowed (anything but https, or http on localhost). */
export function crmVoicesBase(env: Env = process.env): string | null {
  const raw = (env.CRM_LAB_VOICES_URL ?? "").trim() || CRM_VOICES_DEFAULT_URL;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
    return u.origin;
  } catch {
    return null;
  }
}

export type CrmAnswer = { status: number; body: Record<string, unknown> };

const NOT_CONNECTED: CrmAnswer = {
  status: 503,
  body: { error: "The voice studio is not connected to the CRM yet.", code: "not_connected" },
};

/** One call to `/api/v1/voices/marketing{path}`. Never throws. */
export async function crmVoicesCall(
  opts: { method: "GET" | "POST"; path: string; query?: URLSearchParams; body?: unknown; timeoutMs: number },
  deps: { env?: Env; fetchImpl?: typeof fetch } = {},
): Promise<CrmAnswer> {
  const env = deps.env ?? process.env;
  const key = crmVoicesKey(env);
  const base = crmVoicesBase(env);
  if (!key || !base) return NOT_CONNECTED;
  const qs = opts.query && [...opts.query.keys()].length ? `?${opts.query.toString()}` : "";
  const url = `${base}/api/v1/voices/marketing${opts.path}${qs}`;
  let res: Response;
  try {
    res = await (deps.fetchImpl ?? fetch)(url, {
      method: opts.method,
      cache: "no-store",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(opts.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      return { status: 504, body: { error: "The CRM did not answer in time. Try again.", code: "timeout" } };
    }
    return { status: 502, body: { error: "The CRM could not be reached. Try again in a moment.", code: "unreachable" } };
  }
  const json = (await res.json().catch(() => null)) as unknown;
  const body = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  if (res.status === 401) {
    return { status: 502, body: { error: "The CRM refused Lab's key.", code: "key_refused" } };
  }
  if (res.status === 503 && body?.code === "not_configured") {
    return { status: 503, body: { error: "The CRM side of the voice studio is not switched on yet.", code: "crm_not_configured" } };
  }
  if (!body) {
    return { status: 502, body: { error: `The CRM answered something unreadable (HTTP ${res.status}).`, code: "bad_answer" } };
  }
  if (!res.ok) {
    const error = typeof body.error === "string" && body.error.trim() ? body.error.slice(0, 400) : `The CRM refused (HTTP ${res.status}).`;
    return { status: res.status, body: { ...body, error } };
  }
  return { status: res.status, body };
}

// ── what the Lab route lets through ──

/** GET paths (after /api/crm-voices) → the CRM path, its allowed query params and timeout */
export const GET_ROUTES: Record<string, { path: string; params: readonly string[] }> = {
  "": { path: "", params: [] },
  options: { path: "/options", params: [] },
  line: { path: "/line", params: ["voice_id", "text", "language"] },
  history: { path: "/history", params: ["model", "trash", "limit", "cursor"] },
};
/** POST paths → the CRM path and timeout. The import is NOT here: it runs only from scripts/crm-voices-import.mts. */
export const POST_ROUTES: Record<string, { path: string; timeoutMs: number }> = {
  transcribe: { path: "/transcribe", timeoutMs: CRM_TIMEOUTS.transcribe },
  "voice-note": { path: "/voice-note", timeoutMs: CRM_TIMEOUTS.generate },
  tts: { path: "/tts", timeoutMs: CRM_TIMEOUTS.generate },
  history: { path: "/history", timeoutMs: CRM_TIMEOUTS.write },
};
export const HISTORY_ACTIONS = ["trash", "restore", "delete_forever", "empty_trash"] as const;

/** The query passed on: only the allowed params, each capped (a line's text at 1 000 characters). */
export function forwardQuery(src: URLSearchParams, allowed: readonly string[]): URLSearchParams {
  const out = new URLSearchParams();
  for (const k of allowed) {
    const v = src.get(k);
    if (v !== null && v !== "") out.set(k, v.slice(0, k === "text" ? 1000 : 200));
  }
  return out;
}

/** A POST body as the CRM gets it: the browser's fields, with `member` ALWAYS the signed-in person's (never the
 *  browser's). Null = refused (not an object; a history action that is not one of the four). */
export function forwardBody(route: string, raw: unknown, member: { email: string; name: string }): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = { ...(raw as Record<string, unknown>) };
  delete body.member;
  if (route === "history" && !(HISTORY_ACTIONS as readonly string[]).includes(String(body.action))) return null;
  return { ...body, member };
}
