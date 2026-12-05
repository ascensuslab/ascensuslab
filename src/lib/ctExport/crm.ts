// CT1 (2026-12-05) — the CRM's Content Tracker endpoint, server to server. SERVER-ONLY.
// POST ${TRENDING_API_URL}/api/v1/content-tracker, `Authorization: Bearer <key>` (agency.ts's base; the key: see CT8 —
// never logged, never echoed), JSON `{ action, … }`; 20 s per call, no retries (a 4xx is an answer, not a failure). A call
// that got no answer at all (timeout, network) → `{ status: 0, data: null }` — the caller maps it to ct_unreachable. The
// error text logged names the action and the failure kind only.
// CT8: the relay's own key — CT_EXPORT_API_KEY when set (non-empty after trim), else TRENDING_API_KEY; the base stays
// TRENDING_API_URL (ctKeyOf). Never logged.
// `fetchImpl` is injectable (scripts/ct-export-golden.mts drives it with a fake).

export const CT_TIMEOUT_MS = 20_000;
export const CT_PATH = "/api/v1/content-tracker";

export type CtAnswer = { status: number; data: unknown };
export type CtFetch = (url: string, init: RequestInit) => Promise<Response>;
export type CtCaller = (body: Record<string, unknown>) => Promise<CtAnswer>;

/** CT8: the key the relay is called with — CT_EXPORT_API_KEY (trimmed) when set, else TRENDING_API_KEY ("" = none) */
export function ctKeyOf(env: Record<string, string | undefined> = process.env): string {
  const own = env.CT_EXPORT_API_KEY?.trim();
  return own ? own : (env.TRENDING_API_KEY ?? "");
}

/** the agency's API is configured here: the base (TRENDING_API_URL) and a key (ctKeyOf) */
export const ctConfigured = (env: Record<string, string | undefined> = process.env): boolean => !!env.TRENDING_API_URL && !!ctKeyOf(env);

/** a caller bound to the env's base + key (or the ones given) */
export function ctCaller(opts: { fetchImpl?: CtFetch; base?: string; key?: string; timeoutMs?: number } = {}): CtCaller {
  const doFetch: CtFetch = opts.fetchImpl ?? ((u, i) => fetch(u, i));
  return async (body) => {
    const base = (opts.base ?? process.env.TRENDING_API_URL ?? "").replace(/\/+$/, "");
    const key = opts.key ?? ctKeyOf(process.env);
    if (!base || !key) return { status: 0, data: null };
    let res: Response;
    try {
      res = await doFetch(`${base}${CT_PATH}`, {
        method: "POST",
        cache: "no-store",
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts.timeoutMs ?? CT_TIMEOUT_MS),
      });
    } catch (e) {
      const kind = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timed out" : "unreachable";
      console.warn(`ct-export: the CRM's ${String(body.action)} ${kind}`);
      return { status: 0, data: null };
    }
    const data = await res.json().catch(() => null);
    if (res.status >= 500 || res.status === 401 || res.status === 403) console.warn(`ct-export: the CRM's ${String(body.action)} answered HTTP ${res.status}`);
    return { status: res.status, data };
  };
}
