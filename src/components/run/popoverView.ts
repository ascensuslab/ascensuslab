// The Run popover — its PURE parts (slice U3a, 2026-10-12; design/handoff-agent-2026-10-12/CHANGES.md §8.9 "Run popover
// and Change inputs", the prototypes H-Workflows-Run.dc.html / WF-Inputs.dc.html). No React, no network:
// the Studio, Trending's Recreate and copy, and the golden (scripts/run-sheet-ui-golden.mts §P) read these.
//   the words — POP_WORDS (§8.9's copy table, verbatim), subtitle ("Preset · Elena · red tee · 720p · edited" / "No
//     preset"), lengthWords ("4 min 9 s"), tileClock ("0:12", "1:05" from 60 s — open point 18), tileTip ("12 s ·
//     ≈ $0.74"), pickMeta ("21 of 36 picked · 4 min 9 s"), subLine ("28 clips · 5 min 38 s of video"; "1 clip"),
//     clipsValue ("28 from Trending");
//   the estimate — estimateLines: the dry run's per-step estimate (src/lib/workflows/estimate.ts on the server, through
//     the run route — the paid steps of THIS workflow, a step whose `when` reads a switched-off input already dropped
//     by it) folded per model; a step billed per second of video is re-priced on the seconds the graph sends (each
//     clip's own length, capped by the Measure step's max — the route can only assume its stand-in), every other step
//     at the route's unit × its calls; each line rounded on its own and the total the sum of the rounded lines (open
//     point 3: they add up); nothing picked → no lines, no total (a zero price is never displayed);
//   the balance — the key's part against the Atlas key's balance; firstThatFit ("Run the first N": walk the picks in
//     grid order while the running sum of the key's part stays within the balance).

export const POP_WORDS = {
  clips: "Clips",
  pictures: "Pictures",
  character: "Character",
  notes: "Notes",
  change: "Change",
  trending: "Trending",
  saved: "Saved",
  allSaved: "All saved",
  history: "History",
  upload: "Upload",
  all: "All",
  none: "None",
  changeInLibrary: "Change in the Library",
  changeInputs: "Change inputs",
  done: "Done",
  saveAsPreset: "Save as preset",
  noPreset: "No preset",
  runWaits: "Run waits until it’s wired",
  close: "Close",
} as const;

export type Source = "Trending" | "Saved" | "History" | "Upload";
/** SV1 (2026-10-19): Saved sits beside Trending (its reels are trending reels in the user's own folders) */
export const SOURCES: readonly Source[] = ["Trending", "Saved", "History", "Upload"];

/** the header's title: "Run Wan 3.0 · one call" */
export const popTitle = (workflow: string) => `Run ${workflow}`;
/** the header's subtitle: "Preset · {preset}" (+ " · edited"), or "No preset" */
export const subtitle = (preset: string | null, edited: boolean) => (preset ? `Preset · ${preset}${edited ? " · edited" : ""}` : POP_WORDS.noPreset);

/** a length: under 60 s "{s} s", from 60 s "{m} min {s} s" */
export function lengthWords(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
/** a tile's duration: "0:12"; from 60 s "1:05" (m:ss) */
export function tileClock(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const money2 = (usd: number) => `$${(Math.round(usd * 100) / 100).toFixed(2)}`;
/** below a cent: as many decimals as the first digit needs ("$0.0049") — pricing.ts fmtUsdTiny's rule, inlined to keep
 *  this module free of the pricing tables */
const fmtUsdTiny = (usd: number) => `$${usd.toFixed(Math.min(8, Math.max(4, -Math.floor(Math.log10(usd)))))}`;
/** a tile's tooltip: "12 s · ≈ $0.74" (the length alone while nothing prices it) */
export const tileTip = (sec: number, usd: number | null) => (usd && usd > 0 ? `${Math.round(sec)} s · ≈ ${money2(usd)}` : `${Math.round(sec)} s`);
/** "21 of 36 picked · 4 min 9 s" */
export const pickMeta = (n: number, pool: number, seconds: number) => `${n} of ${pool} picked · ${lengthWords(seconds)}`;
/** "28 clips · 5 min 38 s of video" · "1 clip · 12 s of video" · pictures: "3 pictures" */
export function subLine(n: number, seconds: number, noun: "clip" | "picture" = "clip"): string {
  const count = `${n} ${noun}${n === 1 ? "" : "s"}`;
  return noun === "clip" ? `${count} · ${lengthWords(seconds)} of video` : count;
}
/** the compact Clips row: "28 from Trending"; picks from several sources: "20 from Trending · 8 from History" */
export function clipsValue(bySource: readonly { source: Source; n: number }[]): string {
  const parts = bySource.filter((x) => x.n > 0);
  return parts.map((x) => `${x.n} from ${x.source}`).join(" · ");
}
export const runLabel = (n: number | null) => (n === null ? "Run" : `Run ${n}`);
export const overWords = (balance: string) => `More than the ${balance} left on your Atlas key.`;
export const fitLabel = (n: number) => `Run the first ${n}`;
export const leftWords = (left: string) => `${left} left on your Atlas key after this run.`;

// ── the estimate ─────────────────────────────────────────────────────────────────────────────────────────────────
/** one step of the route's estimate (RunEstimate.steps) */
export type EstStep = { key: string; kind: string; usd: number; paidBy: string; text: string; quoted?: boolean };
/** a paid step as the lines name it; `bySeconds` = its length is the clip's (a model step whose duration comes from the
 *  graph — the route priced it on its stand-in), so it is re-priced on the seconds the picks send */
export type LineStep = { key: string; kind: string; name: string; bySeconds?: boolean };
export type EstLine = {
  /** "Wan 3.0 Prime · 338 s × $0.0612" · "Gemini 3.8 Flash · 28 × $0.007" · QP1: "… · quoted on your key" when every step
   *  of the line was quoted on the user's key */
  label: string;
  quoted?: boolean;
  /** the line's amount, rounded on its own */
  usd: number;
  amount: string;
  paidBy: "key" | "app";
  /** what one clip of the picks adds to this line (the tiles' tooltip, Run the first N) — by clip index */
  perClip: number[];
};
export type EstView = { lines: EstLine[]; total: number; totalText: string; keyTotal: number; perClip: number[]; perClipKey: number[] };

/** QP1 (2026-10-21): a line whose steps were quoted on the user's key says so */
export const QUOTED_WORDS = "quoted on your key";
/** the route's estimate words → the per-unit rate and its unit ("480P · $0.0612 /s × 14 s ≈ $0.86 · your key" → 0.0612, "/s") */
export function rateOf(text: string): { usd: number; unit: string } | null {
  const m = /\$([\d.,]+) ?(\/[^×≈]+?)(?: × |\s*≈)/.exec(text.trim());
  if (!m) return null;
  const usd = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(usd) && usd > 0 ? { usd, unit: m[2].trim() } : null;
}
/** how many calls the route counted for a step ("… × 28" at the end), else 1 */
export function callsOf(text: string): number {
  const m = /× (\d+)\s*$/.exec(text.trim());
  return m ? Math.max(1, Number(m[1])) : 1;
}
const isPerSecond = (unit: string) => /^\/\s*(s|sec|second)s?\b/i.test(unit.trim());
const fmtUnit = (usd: number) => {
  // "$0.0612" · "$0.007" · "$0.20": at least two decimals, else three significant digits (the prototype's)
  let s = usd >= 1 ? usd.toFixed(2) : String(Number(usd.toPrecision(3)));
  if (!s.includes(".")) s += ".00";
  else if (s.split(".")[1].length < 2) s += "0";
  return `$${s}`;
};

/** The breakdown (see the header). `steps` = the route's estimate of ONE run (a dry run with one clip — the picks
 *  differ only by their clip, so the rest scales by n); `seconds[i]` = the seconds clip i sends (its length, capped by the graph's Measure
 *  max); `n` = the picks (0 = nothing picked → no lines). Lines in the steps' order, one per model name. */
export function estimateLines(steps: readonly EstStep[], names: readonly LineStep[], n: number, seconds: readonly number[]): EstView {
  const empty: EstView = { lines: [], total: 0, totalText: "", keyTotal: 0, perClip: [], perClipKey: [] };
  if (n <= 0) return empty;
  const nameOf = new Map(names.map((s) => [s.key, s.name]));
  const bySec = new Set(names.filter((s) => s.bySeconds).map((s) => s.key));
  type Acc = { name: string; paidBy: "key" | "app"; perSec: number | null; secs: number; calls: number; usd: number; quoted: boolean };
  const acc: Acc[] = [];
  const secsSum = seconds.slice(0, n).reduce((a, b) => a + (Number.isFinite(b) && b > 0 ? b : 0), 0);
  for (const s of steps) {
    if (!(s.usd > 0)) continue;
    const name = nameOf.get(s.key) ?? s.kind;
    const paidBy = s.paidBy === "key" ? "key" : "app";
    const rate = rateOf(s.text);
    const perSec = rate && bySec.has(s.key) && isPerSecond(rate.unit) && secsSum > 0 ? rate.usd : null;
    let a = acc.find((x) => x.name === name && x.paidBy === paidBy && (x.perSec === null) === (perSec === null));
    if (!a) {
      a = { name, paidBy, perSec, secs: 0, calls: 0, usd: 0, quoted: s.quoted === true };
      acc.push(a);
    } else if (s.quoted !== true) a.quoted = false;
    if (perSec !== null) {
      a.secs += secsSum;
      a.usd += secsSum * perSec;
    } else {
      // the route priced ONE run (the picks differ only by their clip): its calls and money × the picks
      a.calls += callsOf(s.text) * n;
      a.usd += s.usd * n;
    }
  }
  const lines: EstLine[] = acc.map((a) => {
    const usd = Math.round(a.usd * 100) / 100;
    const base = a.perSec !== null ? `${a.name} · ${Math.round(a.secs)} s × ${fmtUnit(a.perSec)}` : `${a.name} · ${a.calls} × ${fmtUnit(a.calls ? a.usd / a.calls : a.usd)}`;
    const label = a.quoted ? `${base} · ${QUOTED_WORDS}` : base;
    const perClip = Array.from({ length: n }, (_, i) => (a.perSec !== null ? (seconds[i] > 0 ? seconds[i] : 0) * a.perSec : a.usd / n));
    // a line that costs but rounds to a zero says its real figure ("$0.0049" — V1's one Gemini call): a zero is never shown
    return { label, usd, amount: usd > 0 || !(a.usd > 0) ? money2(usd) : fmtUsdTiny(a.usd), paidBy: a.paidBy, perClip, ...(a.quoted ? { quoted: true } : {}) };
  });
  // the biggest line first (the prototype: the video model, then the LLM)
  lines.sort((a, b) => b.usd - a.usd);
  const total = Math.round(lines.reduce((x, l) => x + l.usd, 0) * 100) / 100;
  const keyTotal = Math.round(lines.filter((l) => l.paidBy === "key").reduce((x, l) => x + l.usd, 0) * 100) / 100;
  const perClip = Array.from({ length: n }, (_, i) => lines.reduce((x, l) => x + l.perClip[i], 0));
  const perClipKey = Array.from({ length: n }, (_, i) => lines.filter((l) => l.paidBy === "key").reduce((x, l) => x + l.perClip[i], 0));
  return { lines, total, totalText: total > 0 ? `≈ ${money2(total)}` : "", keyTotal, perClip, perClipKey };
}

/** what ONE clip of `seconds` costs (the tiles' tooltip): every paid step of the one-run estimate, a step billed by the
 *  clip's seconds re-priced on them */
export function clipCost(steps: readonly EstStep[], names: readonly LineStep[], seconds: number): number {
  const bySec = new Set(names.filter((s) => s.bySeconds).map((s) => s.key));
  let usd = 0;
  for (const s of steps) {
    if (!(s.usd > 0)) continue;
    const rate = rateOf(s.text);
    usd += rate && bySec.has(s.key) && isPerSecond(rate.unit) && seconds > 0 ? seconds * rate.usd : s.usd;
  }
  return usd;
}

/** "Run the first N": the picks in grid order, each clip's key cost added while the running sum stays ≤ the balance */
export function firstThatFit(costs: readonly number[], balance: number): number {
  let sum = 0;
  let n = 0;
  for (const c of costs) {
    if (sum + c > balance + 1e-9) break;
    sum += c;
    n++;
  }
  return n;
}
export const fmtMoney2 = money2;
