// What one agent call costs (Hairline A3, brief §3 "the usage → cost"): Haiku 5.5's prices in ONE table, $ / MTok —
// input · output · cache read · cache write (5 min / 1 h) — and the daily cap's words. PURE (scripts/agent-core-golden
// pins it). Prices: platform.claude.com/docs/en/about-claude/pricing, read 2026-10-13: Haiku 5.5 has two rate cards,
// chosen per REQUEST by its prompt length (input + cache reads + cache writes); over 100 000 tokens pays the second.
// A compaction iteration is billed like any other (usage.iterations — its tokens are NOT in the top-level fields).

export type Rates = { input: number; output: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number };

/** $ per million tokens. */
export const HAIKU_55_PRICES: { upTo100k: Rates; over100k: Rates; tierTokens: number } = {
  upTo100k: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite5m: 0.125, cacheWrite1h: 0.2 },
  over100k: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite5m: 0.625, cacheWrite1h: 1 },
  tierTokens: 100_000,
};

/** The usage fields we read (the API's BetaUsage / an iteration entry; null-tolerant). */
export type UsageLike = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null } | null;
  iterations?: UsageLike[] | null;
  type?: string;
};

const n = (v: number | null | undefined): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** One request (or one iteration) in USD. */
export function requestCostUsd(u: UsageLike, prices = HAIKU_55_PRICES): number {
  const input = n(u.input_tokens);
  const read = n(u.cache_read_input_tokens);
  const write = n(u.cache_creation_input_tokens);
  const r = input + read + write > prices.tierTokens ? prices.over100k : prices.upTo100k;
  const w1h = Math.min(write, n(u.cache_creation?.ephemeral_1h_input_tokens));
  const w5m = write - w1h; // everything not marked 1 h is the 5-minute default
  return (input * r.input + n(u.output_tokens) * r.output + read * r.cacheRead + w5m * r.cacheWrite5m + w1h * r.cacheWrite1h) / 1e6;
}

/** A whole response: the sum of its iterations when the API lists them (compaction included), else the top level. */
export function usageCostUsd(u: UsageLike | null | undefined, prices = HAIKU_55_PRICES): number {
  if (!u) return 0;
  const its = Array.isArray(u.iterations) ? u.iterations : [];
  const usd = its.length ? its.reduce((s, it) => s + requestCostUsd(it, prices), 0) : requestCostUsd(u, prices);
  return Math.round(usd * 1e8) / 1e8;
}

/** The usage we keep on agent_messages.usage (small, the four counts + the iterations' types). */
export function usageRecord(u: UsageLike | null | undefined): Record<string, unknown> | null {
  if (!u) return null;
  return {
    input_tokens: n(u.input_tokens),
    output_tokens: n(u.output_tokens),
    cache_read_input_tokens: n(u.cache_read_input_tokens),
    cache_creation_input_tokens: n(u.cache_creation_input_tokens),
    ...(Array.isArray(u.iterations) && u.iterations.length
      ? {
          iterations: u.iterations.map((it) => ({
            type: it.type ?? "message",
            input_tokens: n(it.input_tokens),
            output_tokens: n(it.output_tokens),
            cache_read_input_tokens: n(it.cache_read_input_tokens),
            cache_creation_input_tokens: n(it.cache_creation_input_tokens),
          })),
        }
      : {}),
  };
}

/** "$2.00" — the cap in the words (two decimals, as the brief writes it). */
export const fmtCap = (usd: number): string => `$${(Math.round(usd * 100) / 100).toFixed(2)}`;

/** The daily cap's sentence (brief §3, verbatim with the cap filled in). */
export const capWords = (capUsd: number): string =>
  `Today's agent budget (${fmtCap(capUsd)}) is used up; it resets at midnight UTC.`;

/** Whether a new call may start: today's agent spend is under the cap. */
export const underCap = (spentTodayUsd: number, capUsd: number): boolean => spentTodayUsd < capUsd - 1e-9;

/** The cost under a turn (brief §5): only when > $0 — "≈ $0.02"; under a cent "≈ $0.004"; nothing for 0. */
export function turnCostLabel(usd: number): string | null {
  if (!(usd > 0)) return null;
  if (usd >= 0.01) return `≈ $${usd.toFixed(2)}`;
  const s = usd.toPrecision(1);
  return `≈ $${Number(s) >= 0.01 ? "0.01" : Number(s).toFixed(Math.max(3, -Math.floor(Math.log10(usd))))}`;
}
