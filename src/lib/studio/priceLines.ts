// PB1 (2026-12-16, docs/changes/2026-12-16-price-breakdown-pb1.md — the owner: "does the prices accurately reflect on
// website? i feel like we should show the price breakdown of the generate button if u hover on it"): what one Generate
// press pays, step by step. Every engine (and a plain model) hands its foot a list of lines — the step, the model it
// calls, who bills it, what it costs for the whole press — and Generate's price IS their total, so the hover card
// (composer/PriceTip.tsx) and the button never disagree. Pure.

/** who a step bills: the account's own keys, the app's (WaveSpeed's depth map, LatentSync), the agency's (ElevenLabs) */
export type PricePayer = "atlas" | "openrouter" | "runpod" | "app" | "agency";

export const PAYER_WORDS: Record<PricePayer, string> = {
  atlas: "Atlas",
  openrouter: "OpenRouter",
  runpod: "RunPod",
  app: "The app's key",
  agency: "The agency's plan",
};

export type PriceLine = {
  /** what the step is: "Video", "Depth map", "Prompt" */
  name: string;
  /** the model it calls and how ("HappyWan · 480p · 10 s") */
  model?: string;
  /** what it costs for the whole press (every try, every picture); null = not read yet */
  usd: number | null;
  /** an estimate: an LLM billed by the token, a length still guessed */
  approx?: boolean;
  /** the most it can cost (a Smart length, quoted at the model's longest): "≤" */
  upTo?: boolean;
  /** how many calls the press makes of it (3 tries = 3) */
  times?: number;
  payer: PricePayer;
};

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** the press's total: every line's sum; null while any line is not read yet (no number is better than a wrong one) */
export function linesTotal(lines: readonly PriceLine[]): number | null {
  let sum = 0;
  for (const l of lines) {
    if (l.usd === null) return null;
    sum += l.usd;
  }
  return round4(sum);
}

/** an estimate somewhere in it: the total wears "≈" */
export const linesApprox = (lines: readonly PriceLine[]): boolean => lines.some((l) => l.approx);
/** a line priced at its most: the total wears "≤" */
export const linesUpTo = (lines: readonly PriceLine[]): boolean => lines.some((l) => l.upTo);
/** a price's mark in the card: "≤ " at its most, "≈ " an estimate, else none */
export const markOf = (o: { approx?: boolean; upTo?: boolean }): string => (o.upTo ? "≤ " : o.approx ? "≈ " : "");

/** one line × n (a step made once per try or per picture): its price × n, its count × n */
export function timesLine(l: PriceLine, n: number): PriceLine {
  const k = Math.max(1, Math.floor(n));
  return k === 1 ? l : { ...l, usd: l.usd === null ? null : round4(l.usd * k), times: (l.times ?? 1) * k };
}

/** lines of the same step and model joined (a bulk press: one line per step, not one per picture) */
export function joinLines(lines: readonly PriceLine[]): PriceLine[] {
  const out: PriceLine[] = [];
  for (const l of lines) {
    const at = out.findIndex((o) => o.name === l.name && o.model === l.model && o.payer === l.payer);
    if (at < 0) {
      out.push({ ...l });
      continue;
    }
    const o = out[at];
    out[at] = { ...o, usd: o.usd === null || l.usd === null ? null : round4(o.usd + l.usd), times: (o.times ?? 1) + (l.times ?? 1), approx: o.approx || l.approx };
  }
  return out;
}

/** a step's price in the card: under a cent to the hundredth of a cent ("$0.0055"), else cents ("$0.45", "$1.30") */
export function lineMoney(usd: number): string {
  if (usd >= 0.1) return `$${usd.toFixed(2)}`;
  if (usd > 0 && usd < 0.01) return `$${usd.toFixed(4).replace(/0+$/, "")}`;
  return `$${usd.toFixed(3).replace(/0$/, "")}`;
}
