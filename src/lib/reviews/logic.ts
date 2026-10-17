// Reviews — the pure core (Hairline A1, 2026-10-12): every string the reviews board (/reviews) and the opened reviews show (round 7
// CHANGES §4–§6 verbatim; the phone package §2–§3), the board's columns, the decision moves (mark · move · press again =
// undo), the estimate, the primary's label (never a zero), the card lines, the state machine. Client-safe and
// side-effect free: the UI, the routes, the MCP tool and the goldens (reviews-golden, reviews-ui-golden) all read it.
import { fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { isDeclinedReason } from "@/lib/carousel/types";
import type {
  CompareItem,
  CustomItem,
  Decisions,
  MarkWord,
  ItemDecision,
  PlanItem,
  ResultOutput,
  ResultsItem,
  ReviewItem,
  ReviewKind,
  ReviewRow,
  ReviewStatus,
  SettingField,
  SourcesItem,
} from "@/lib/reviews/types";

// ── the copy (CHANGES §4 "Copy", §5 "Copy (frame)" / Plan / Sources, §6 Results / Compare / Custom) ─────────────────
export const REVIEW_COPY = {
  // R2 (2026-10-17): the Agent tab went — its title ("Agent"), the Thread | Reviews switch and the Connect button's words
  // (Claude · Connected · Off · N tools) with it; the board's title is "Reviews" (/reviews), the connector's words live
  // with its box on Costs (src/components/costs/ConnectPanel.tsx)
  reviews: "Reviews",
  /** the empty board's link to the Claude connector box on Costs (the brief's "Connect") */
  connect: "Connect",
  yesterday: "Yesterday",
  today: "Today",
  waiting: "Waiting for you",
  open: "Open",
  copied: "Copied",
  copyReviewId: "Copy the review id",
  copyId: "Copy the id",
  openThePlan: "Open the plan",
  moreClips: "more clips",
  legend: "Clip on the left, what goes with it on the right",
  toolLine: "Show what went in and out",
  // the empty board at /reviews (first use). R1 (2026-10-15): the in-app chat is retired — the reviews are what Claude
  // presents over MCP ("Ask the agent anything" was the chat's line); R2 (2026-10-17): the board is /reviews
  empty: "No reviews yet",
  emptySub: "Connect Claude, then ask in your chat. What it wants you to look at lands here as a review.",
  // the board
  anyKind: "Any kind",
  anyCharacter: "Any character",
  failed: "Failed",
  // the frame
  back: "Back",
  backTitle: "Back (esc)",
  crumb: "Reviews",
  sent: "Sent to the agent",
  queued: "Queued",
  done: "Done",
  cancelled: "Cancelled",
  more: "More settings",
  noteToAgent: "Note to the agent",
  openBig: (id: string) => `Open ${id} big`,
  decisionGroup: "Decision",
  keepsFailing: "This photo will keep failing.",
  overCap: (cap: string) => `Over the ${cap} cap for this plan.`,
  flagAll: "Approve all",
} as const;

/** The board's columns (CHANGES §4 "Reviews board": label · hint), in their fixed order. */
export const BOARD_COLUMNS: { key: "waiting" | "queued" | "marked" | "done"; label: string; hint: string | null }[] = [
  { key: "waiting", label: "Waiting for you", hint: "the agent is blocked" },
  { key: "queued", label: "Queued", hint: "runs going" },
  { key: "marked", label: "Marked", hint: "the agent has your picks" },
  { key: "done", label: "Done", hint: null },
];
/** a status → its board column (cancelled sits with done) */
export const columnOfStatus = (s: ReviewStatus): (typeof BOARD_COLUMNS)[number]["key"] => (s === "cancelled" ? "done" : s);

/** The kind's label ("Plan", "Results" — the cards' kind label, the title "Plan 3"). */
export const KIND_LABEL: Record<ReviewKind, string> = { plan: "Plan", sources: "Sources", results: "Results", compare: "Compare", custom: "Custom" };

/** The decision columns per template (CHANGES §5 / §6): to-do · yes · no, with their empty lines and bulk button. */
export type DecisionColumnKey = "todo" | "yes" | "no";
export const DECISION_COLUMNS: Record<Exclude<ReviewKind, "custom">, { key: DecisionColumnKey; label: string; empty: string }[]> = {
  plan: [
    { key: "todo", label: "To mark", empty: "All marked." },
    { key: "yes", label: "Approved", empty: "Nothing approved yet." },
    { key: "no", label: "Rejected", empty: "Nothing rejected." },
  ],
  sources: [
    { key: "todo", label: "To look at", empty: "All looked at." },
    { key: "yes", label: "Use", empty: "Nothing picked yet." },
    { key: "no", label: "Skip", empty: "Nothing skipped." },
  ],
  results: [
    { key: "todo", label: "To look at", empty: "All looked at." },
    { key: "yes", label: "Picked", empty: "Nothing picked yet." },
    { key: "no", label: "Not picked", empty: "Everything not picked ends up here." },
  ],
  compare: [
    { key: "todo", label: "To compare", empty: "All compared." },
    { key: "yes", label: "Picked", empty: "Nothing picked yet." },
    { key: "no", label: "Neither", empty: "Nothing here." },
  ],
};
/** the first column's bulk button (Plan "Approve all", Sources "Use all", Compare "After for all"; Results has none) */
export const BULK_LABEL: Partial<Record<ReviewKind, string>> = { plan: "Approve all", sources: "Pick all", compare: "After for all" };
/** U10 (2026-10-14, Daniel's Sources review): ONE grid of every reel at full width — no columns; this filter above it
 *  ("All 30 · Picked 3 · Skipped 1") filters the same grid (the phone: the same three as its segments). The keys are the
 *  decision columns' (todo = All). */
export const SOURCES_FILTERS: { key: DecisionColumnKey; label: string; empty: string }[] = [
  { key: "todo", label: "All", empty: "No reels." },
  { key: "yes", label: "Picked", empty: "Nothing picked yet." },
  { key: "no", label: "Skipped", empty: "Nothing skipped." },
];
/** the tile's footer word for its mark (U10: "Picked" / "Skipped"; nothing while undecided) */
export const SOURCES_STATE: Record<DecisionColumnKey, string> = { todo: "", yes: "Picked", no: "Skipped" };
/** the Sources count beside the primary: "3 picked · 27 not" (U10); nothing until one is picked — never a zero */
export const sourcesCountLine = (picked: number, total: number): string => (picked > 0 ? `${picked} picked · ${total - picked} not` : "");
/** the yes / no words per template: the decision stored, the button's title */
export const YES_NO: Record<"plan" | "sources" | "results", { yes: "approved" | "use" | "yes"; no: "rejected" | "skip" | "no"; yesTitle: string; noTitle: string }> = {
  plan: { yes: "approved", no: "rejected", yesTitle: "Approve", noTitle: "Reject" },
  sources: { yes: "use", no: "skip", yesTitle: "Pick", noTitle: "Skip" },
  results: { yes: "yes", no: "no", yesTitle: "Pick", noTitle: "No" },
};
export const yesAria = (kind: "plan" | "sources" | "results", what: string) =>
  kind === "results" ? `Pick ${what}` : `${YES_NO[kind].yesTitle} ${what}`;
export const noAria = (kind: "plan" | "sources" | "results", what: string) =>
  kind === "results" ? `No to ${what}` : `${YES_NO[kind].noTitle} ${what}`;

export const RANK_INSTRUCTION = "Click in order: first click is 1, the best. Click again to clear.";
export const CLEAR_RANKING = "Clear ranking";
export const RESULTS_ACTIONS = ["Download", "Make carousels", "Upscale", "Redo the rest"] as const;

// ── small words ──────────────────────────────────────────────────────────────────────────────────────────────────
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "≈ $6.86" — an estimate, rounded once at the end (CHANGES §5 "Pricing maths"); a sub-cent figure keeps its tail */
export const approx = (usd: number) => `≈ ${usd >= 0.01 ? fmtUsdFlat(usd) : fmtUsd(usd)}`;
/** "$19.84" — a spent figure carries no ≈ */
export const spent = (usd: number) => (usd >= 0.01 ? fmtUsdFlat(usd) : fmtUsd(usd));
/** a length in m:ss ("0:15" for 14.5 s; "1:05" past a minute — the prototype's "0:NN" broke at 60 s) */
export function clock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "";
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
/** "069f · street" → { id: "069f", place: "street" } (a plan / results label: the id · place line) */
export function splitLabel(label: string): { id: string; place: string } {
  const i = label.indexOf(" · ");
  return i > 0 ? { id: label.slice(0, i).trim(), place: label.slice(i + 3).trim() } : { id: label.trim(), place: "" };
}
/** the place with a capital first letter, as the cards draw it ("Street"); the id when there is no place */
export function placeOf(label: string): string {
  const { id, place } = splitLabel(label);
  const p = place || id;
  return p ? p.charAt(0).toUpperCase() + p.slice(1) : p;
}
/** "2.1M" · "860K" · "940" (a reel's views) */
export function viewsWord(v: number | string | null | undefined): string {
  if (v == null || v === "") return "";
  if (typeof v === "string") return v;
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (v >= 1e3) return `${Math.round(v / 1e3)}K`;
  return String(Math.round(v));
}
/** the short id ("fde5") of a run uuid */
export const shortRun = (id: string) => id.replace(/[^0-9a-f]/gi, "").slice(0, 4).toLowerCase();
/** the first name of a character name ("Elena/Valentine" → "Elena" — the strip's "For whom" shortens it) */
export const firstName = (name: string | null | undefined) => (name ?? "").split(/[/·]/)[0].trim();

/** Words in text that are ids, to set them in mono (CHANGES §4 Open: "ids are mono — the app needs to detect ids"):
 *  4-hex run ids, run/output ids (fde5/c-005), review ids (rv_3c1a). Returns the text cut into plain / id parts. */
const ID_RE = /\b(rv_[0-9a-f]{4}|[0-9a-f]{4}\/[cp]-\d{3}|[0-9a-f]{4}(?=\b)(?![-\w]))\b/g;
export function idParts(text: string): { t: string; id: boolean }[] {
  const out: { t: string; id: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(ID_RE)) {
    const tok = m[0];
    // a 4-hex word must hold a digit and a letter (so "cafe", "beef", "2026" stay words)
    if (/^[0-9a-f]{4}$/.test(tok) && !(/[0-9]/.test(tok) && /[a-f]/.test(tok))) continue;
    if (m.index! > last) out.push({ t: text.slice(last, m.index), id: false });
    out.push({ t: tok, id: true });
    last = m.index! + tok.length;
  }
  if (last < text.length) out.push({ t: text.slice(last), id: false });
  return out;
}

// ── marks ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const isLocked = (r: Pick<ReviewRow, "status" | "locked_at">) => r.status !== "waiting" || !!r.locked_at;
const dec = (d: Decisions, k: string): ItemDecision => d.items?.[k] ?? {};

/** the yes / no column of one item (plan · sources) or one output (results) */
export function columnOf(kind: ReviewKind, d: ItemDecision | undefined): DecisionColumnKey {
  const w = d?.decision;
  if (kind === "compare") return d?.pick === "before" || d?.pick === "after" ? "yes" : d?.pick === "neither" ? "no" : "todo";
  if (w === "approved" || w === "use" || w === "yes") return "yes";
  if (w === "rejected" || w === "skip" || w === "no") return "no";
  return "todo";
}

/** Press yes or no on an item (CHANGES §5 "Behaviour (frame)"): pressing the pressed one clears it (undo, back to the
 *  first column); pressing the other moves it straight over. Returns the item's next decision (other fields kept). */
export function pressYesNo(kind: "plan" | "sources" | "results", current: ItemDecision | undefined, which: "yes" | "no"): ItemDecision {
  const words = YES_NO[kind];
  const want = which === "yes" ? words.yes : words.no;
  const next: ItemDecision = { ...(current ?? {}) };
  if (current?.decision === want) delete next.decision;
  else next.decision = want;
  return next;
}
/** Compare: a side (pick it; the other side switches; the picked side again clears) or Neither (toggles; a side replaces it). */
export function pressSide(current: ItemDecision | undefined, which: "before" | "after" | "neither"): ItemDecision {
  const next: ItemDecision = { ...(current ?? {}) };
  if (current?.pick === which) delete next.pick;
  else next.pick = which;
  return next;
}
/** Custom rank / multi: an unranked option is appended (the next number); a ranked one removed, the later ranks move up. */
export function pressRank(current: ItemDecision | undefined, optionId: string): ItemDecision {
  const order = [...(current?.rank ?? [])];
  const i = order.indexOf(optionId);
  if (i >= 0) order.splice(i, 1);
  else order.push(optionId);
  const next: ItemDecision = { ...(current ?? {}) };
  if (order.length) next.rank = order;
  else delete next.rank;
  return next;
}
// ── R1 (2026-10-15): the mark item — Good · Needs fix · Skip + a note (docs/MCP_CHEATSHEET.md "A media list with marks") ──
export const MARK_WORDS: Record<MarkWord, string> = { good: "Good", fix: "Needs fix", skip: "Skip" };
/** the mark filter above a list of mark items (All · To mark · Good · Needs fix · Skip) */
export const MARK_FILTERS: { key: "all" | "todo" | MarkWord; label: string; empty: string }[] = [
  { key: "all", label: "All", empty: "Nothing here." },
  { key: "todo", label: "To mark", empty: "All marked." },
  { key: "good", label: "Good", empty: "Nothing marked good yet." },
  { key: "fix", label: "Needs fix", empty: "Nothing needs a fix." },
  { key: "skip", label: "Skip", empty: "Nothing skipped." },
];
export const markOf = (d: ItemDecision | undefined): MarkWord | null =>
  d?.decision === "good" || d?.decision === "fix" || d?.decision === "skip" ? d.decision : null;
/** a mark → the counts' column: Good = yes, Needs fix / Skip = no, none = to do */
export const markColumn = (d: ItemDecision | undefined): DecisionColumnKey => {
  const m = markOf(d);
  return m === "good" ? "yes" : m ? "no" : "todo";
};
/** press a mark (again = clear it; the note stays) */
export function pressMark(d: ItemDecision | undefined, w: MarkWord): ItemDecision {
  const { decision: _old, ...rest } = d ?? {};
  void _old;
  return markOf(d) === w ? rest : { ...rest, decision: w };
}
/** "3 good · 2 need a fix · 1 skipped" — the zeros left out; "" when nothing is marked */
export function markLine(r: Pick<ReviewRow, "items" | "decisions">): string {
  const n = { good: 0, fix: 0, skip: 0 };
  for (const it of r.items as CustomItem[]) {
    const m = it.choice === "mark" ? markOf(r.decisions?.items?.[it.key]) : null;
    if (m) n[m]++;
  }
  return [n.good ? `${n.good} good` : "", n.fix ? `${n.fix} ${n.fix === 1 ? "needs" : "need"} a fix` : "", n.skip ? `${n.skip} skipped` : ""].filter(Boolean).join(" · ");
}

/** Custom pick one: the option (again = clear). */
export function pressPick(current: ItemDecision | undefined, optionId: string): ItemDecision {
  const next: ItemDecision = { ...(current ?? {}) };
  if (current?.pick === optionId) delete next.pick;
  else next.pick = optionId;
  return next;
}

/** The marks keys of a review: an item key, or (results) each output's id. */
export function markKeys(kind: ReviewKind, items: readonly ReviewItem[]): string[] {
  if (kind === "results") return (items as ResultsItem[]).flatMap((it) => it.outputs.map((o) => o.id));
  return items.map((it) => it.key);
}

/** The bulk button: every undecided item → yes (Plan Approve all, Sources Use all, Compare After for all). Failed outputs
 *  are not markable. Returns only the changed marks. */
export function bulkYes(kind: ReviewKind, items: readonly ReviewItem[], d: Decisions): Record<string, ItemDecision> {
  const out: Record<string, ItemDecision> = {};
  for (const it of items) {
    if (kind === "compare") {
      if (columnOf(kind, dec(d, it.key)) === "todo") out[it.key] = { ...dec(d, it.key), pick: "after" };
    } else if (kind === "plan" || kind === "sources") {
      if (columnOf(kind, dec(d, it.key)) === "todo") out[it.key] = { ...dec(d, it.key), decision: YES_NO[kind].yes };
    }
  }
  return out;
}

/** One results output's column: a failed output is always "no" and cannot be marked (CHANGES §6 Results "States"). */
export const outputColumn = (o: ResultOutput, d: ItemDecision | undefined): DecisionColumnKey =>
  o.status === "failed" ? "no" : columnOf("results", d);

/** The cards of each decision column, in the agent's order (plan · sources · compare: one card per item). */
export function columnsOf(kind: "plan" | "sources" | "compare", items: readonly ReviewItem[], d: Decisions): Record<DecisionColumnKey, ReviewItem[]> {
  const out: Record<DecisionColumnKey, ReviewItem[]> = { todo: [], yes: [], no: [] };
  for (const it of items) out[columnOf(kind, dec(d, it.key))].push(it);
  return out;
}
/** Results: per column, the source groups in the data's order, each with its outputs in that column. */
export function resultsColumns(items: readonly ResultsItem[], d: Decisions): Record<DecisionColumnKey, { item: ResultsItem; outputs: ResultOutput[] }[]> {
  const out: Record<DecisionColumnKey, { item: ResultsItem; outputs: ResultOutput[] }[]> = { todo: [], yes: [], no: [] };
  for (const it of items) {
    const by: Record<DecisionColumnKey, ResultOutput[]> = { todo: [], yes: [], no: [] };
    for (const o of it.outputs) by[outputColumn(o, dec(d, o.id))].push(o);
    for (const c of ["todo", "yes", "no"] as const) if (by[c].length) out[c].push({ item: it, outputs: by[c] });
  }
  return out;
}
/** Results: a declined output that will keep failing — the provider's content filter said no twice on this source
 *  (two of its outputs failed declined; the engine already sends a declined one again once). */
export function keepsFailing(item: ResultsItem, o: ResultOutput): boolean {
  if (o.status !== "failed" || !isDeclinedReason(o.error)) return false;
  return item.outputs.filter((x) => x.status === "failed" && isDeclinedReason(x.error)).length >= 2;
}

// ── the plan: outfits and the estimate ─────────────────────────────────────────────────────────────────────────────
/** The outfit a plan item goes with now: the user's pick over the agent's proposal; null = own clothes. A pick sets
 *  { outfit: id, keep_own_clothes: false }; "Own clothes" sets { outfit: null, keep_own_clothes: true }. An id the
 *  agent did not offer (a Library pick) comes back with an empty url — the UI looks the picture up in the wardrobe. */
export function effectiveOutfit(it: PlanItem, d: ItemDecision | undefined): { id: string; name: string; url: string } | null {
  if (d?.keep_own_clothes === true) return null;
  if (typeof d?.outfit === "string" && d.outfit) {
    return outfitOptions(it).find((o) => o.id === d.outfit) ?? { id: d.outfit, name: d.outfit, url: "" };
  }
  return it.keep_own_clothes ? null : (it.outfit ?? null);
}
/** the outfit tiles: the proposal first, then the alternatives (CHANGES §5 Plan "Outfit row") */
export const outfitOptions = (it: PlanItem) => [...(it.outfit ? [it.outfit] : []), ...(it.outfit_alternatives ?? [])];
/** The plan's estimate: Σ estimate_usd over the APPROVED items (or `keys` when given — "Queue the first N"), × the
 *  re-price factor. null = the engine could not price the changed settings (no price shown, never a wrong one). */
export function planEstimate(items: readonly PlanItem[], d: Decisions, keys?: readonly string[]): number | null {
  const factor = d.estimate_factor === undefined ? 1 : d.estimate_factor;
  if (factor === null) return null;
  const pick = keys ? new Set(keys) : null;
  let sum = 0;
  for (const it of items) {
    const ok = pick ? pick.has(it.key) : columnOf("plan", dec(d, it.key)) === "yes";
    if (ok) sum += it.estimate_usd ?? 0;
  }
  return Math.round(sum * factor * 1e6) / 1e6;
}
/** The budget cap's rule (the Workflows popover's "Run the first N"): the approved items in order while the running sum
 *  stays within the cap. `over` = the approved total is over the cap. */
export function capFit(items: readonly PlanItem[], d: Decisions, capUsd: number | undefined): { over: boolean; keys: string[]; usd: number } {
  const approved = items.filter((it) => columnOf("plan", dec(d, it.key)) === "yes");
  const factor = d.estimate_factor ?? 1;
  const total = approved.reduce((s, it) => s + (it.estimate_usd ?? 0) * factor, 0);
  if (capUsd == null || !(total > capUsd + 1e-9)) return { over: false, keys: approved.map((it) => it.key), usd: total };
  const keys: string[] = [];
  let sum = 0;
  for (const it of approved) {
    const c = (it.estimate_usd ?? 0) * factor;
    if (sum + c > capUsd + 1e-9) break;
    sum += c;
    keys.push(it.key);
  }
  return { over: true, keys, usd: sum };
}

/** the settings strip's fields with the user's changes over the agent's values */
export function fieldsNow(fields: readonly SettingField[] | undefined, d: Decisions): SettingField[] {
  return (fields ?? []).map((f) => (d.settings_changes && f.key in d.settings_changes ? { ...f, value: d.settings_changes[f.key] } : f));
}

// ── counts ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Counts = { todo: number; yes: number; no: number; failed: number; total: number };
export function countsOf(r: Pick<ReviewRow, "kind" | "items" | "decisions">): Counts {
  const d = r.decisions ?? { items: {}, settings_changes: {} };
  const c: Counts = { todo: 0, yes: 0, no: 0, failed: 0, total: 0 };
  if (r.kind === "results") {
    for (const it of r.items as ResultsItem[]) {
      for (const o of it.outputs) {
        c.total++;
        if (o.status === "failed") c.failed++;
        c[outputColumn(o, dec(d, o.id))]++;
      }
    }
    return c;
  }
  if (r.kind === "custom") {
    for (const it of r.items as CustomItem[]) {
      c.total++;
      // R1: a mark item — Good = yes, Needs fix / Skip = no
      if (it.choice === "mark") c[markColumn(dec(d, it.key))]++;
      else if (customDone(it, dec(d, it.key))) c.yes++;
      else c.todo++;
    }
    return c;
  }
  for (const it of r.items) {
    c.total++;
    c[columnOf(r.kind, dec(d, it.key))]++;
  }
  return c;
}
/** a custom row counts as answered: rank = fully ranked; pick one = a pick; yes / no = a decision; multi = ≥ 1 pick */
export function customDone(it: CustomItem, d: ItemDecision | undefined): boolean {
  if (it.choice === "mark") return markOf(d) !== null;
  if (it.choice === "rank") return (d?.rank?.length ?? 0) === it.options.length;
  if (it.choice === "pick_one") return !!d?.pick;
  if (it.choice === "yes_no") return d?.decision === "yes" || d?.decision === "no";
  return (d?.rank?.length ?? 0) > 0;
}

// ── the primary (the one filled button: count + price, never a zero) ──────────────────────────────────────────────
export type Primary = { label: string; live: boolean; count: number; usd: number | null };
/** The primary's label and whether it can act (CHANGES §5 / §6; the brief: "never a zero" — nothing to act on reads the
 *  verb alone, a zero price is never shown). After the click: Plan "Queued", the others "Sent". */
export function primaryOf(r: Pick<ReviewRow, "kind" | "items" | "decisions" | "status" | "locked_at" | "settings">): Primary {
  const c = countsOf(r);
  const locked = isLocked(r);
  if (r.kind === "plan") {
    if (locked) return { label: REVIEW_COPY.queued, live: false, count: c.yes, usd: null };
    const fit = capFit(r.items as PlanItem[], r.decisions, r.settings?.budget_cap_usd);
    const n = fit.over ? fit.keys.length : c.yes;
    const usd = fit.over ? (r.decisions.estimate_factor === null ? null : fit.usd) : planEstimate(r.items as PlanItem[], r.decisions);
    if (n === 0) return { label: "Queue", live: false, count: 0, usd: null };
    const head = fit.over ? `Queue the first ${n}` : `Queue ${n}`;
    return { label: usd != null && usd > 0 ? `${head} · ${approx(usd)}` : head, live: true, count: n, usd: usd != null && usd > 0 ? usd : null };
  }
  if (locked) return { label: "Sent", live: false, count: c.yes, usd: null };
  if (r.kind === "custom") {
    const rank = (r.items as CustomItem[]).every((it) => it.choice === "rank");
    // R1: a list of mark items sends every mark (Good, Needs fix and Skip alike)
    if ((r.items as CustomItem[]).every((it) => it.choice === "mark")) {
      const n = c.yes + c.no;
      return n ? { label: `Send ${plural(n, "mark")}`, live: true, count: n, usd: null } : { label: "Send marks", live: false, count: 0, usd: null };
    }
    if (rank) return c.yes ? { label: `Send rankings · ${c.yes} of ${c.total}`, live: true, count: c.yes, usd: null } : { label: "Send rankings", live: false, count: 0, usd: null };
  }
  return c.yes ? { label: `Send ${plural(c.yes, "pick")}`, live: true, count: c.yes, usd: null } : { label: "Send picks", live: false, count: 0, usd: null };
}

/** The review bar's state word (CHANGES "Review cards → opened reviews"): Plan "Waiting for you" → "Queued"; the others
 *  → "Sent to the agent"; a settled plan "Done"; "Cancelled". */
export function stateWord(r: Pick<ReviewRow, "kind" | "status">): string {
  if (r.status === "waiting") return REVIEW_COPY.waiting;
  if (r.status === "queued") return REVIEW_COPY.queued;
  if (r.status === "cancelled") return REVIEW_COPY.cancelled;
  if (r.status === "done") return r.kind === "plan" ? REVIEW_COPY.done : REVIEW_COPY.sent;
  return REVIEW_COPY.sent;
}

// ── the state machine (the contract: waiting → marked | queued → done | cancelled) ─────────────────────────────────
const MOVES: Record<ReviewStatus, ReviewStatus[]> = {
  waiting: ["marked", "queued", "cancelled", "done"],
  marked: ["done", "cancelled"],
  queued: ["done", "cancelled"],
  done: [],
  cancelled: [],
};
export const canMove = (from: ReviewStatus, to: ReviewStatus) => MOVES[from].includes(to);
/** who may make which move: Send (the user, non-plan kinds) → marked; Queue (the user, a plan) → queued; the settle hook
 *  → done; close_review (the agent) → done / cancelled from any open state */
export function sendRefusal(r: Pick<ReviewRow, "kind" | "status">, how: "send" | "queue"): string | null {
  if (how === "queue" && r.kind !== "plan") return "Only a plan is queued; the other reviews are sent.";
  if (how === "send" && r.kind === "plan") return "A plan is queued, not sent.";
  if (r.status !== "waiting") return `This review is ${r.status} — it was already acted on.`;
  return null;
}

// ── the card lines (thread + board) ───────────────────────────────────────────────────────────────────────────────
export type ReviewNames = { character?: string | null; avatar?: string | null; workflow?: string | null };
/** "Plan 3 · 16 clips for Elena" is the agent's title; the board's sub-line "Elena/Valentine · {workflow}" */
export function subLine(r: Pick<ReviewRow, "model" | "workflow_id">, names: ReviewNames): string {
  return [names.character, r.model ?? names.workflow ?? null].filter(Boolean).join(" · ");
}
/** the thread's waiting-card sub-line: "Elena/Valentine · Wan 3.0 · one call · 480p · 8 at a time" (the settings' values) */
export function settingsLine(r: Pick<ReviewRow, "model" | "workflow_id" | "settings" | "decisions">, names: ReviewNames): string {
  const vals = fieldsNow(r.settings?.fields, r.decisions)
    .filter((f) => f.kind !== "text" && typeof f.value !== "boolean")
    .map((f) => String(f.value));
  return [names.character, r.model ?? names.workflow ?? null, ...vals].filter(Boolean).join(" · ");
}
/** the spent figure a results review carries (settings field `spent_usd`) */
export function spentOf(r: Pick<ReviewRow, "settings">): number | null {
  const f = r.settings?.fields?.find((x) => x.key === "spent_usd");
  const n = f ? Number(f.value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}
/** a results review's "28 clips · 26 finished · 2 failed · $19.84" (the thread card; "2 failed" in red is the UI's) */
export function resultsMeta(r: Pick<ReviewRow, "items" | "settings">): { total: number; finished: number; failed: number; spent: number | null; video: boolean } {
  const outs = (r.items as ResultsItem[]).flatMap((it) => it.outputs);
  const video = outs.some((o) => !!o.url && /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(o.url));
  return { total: outs.length, finished: outs.filter((o) => o.status === "done").length, failed: outs.filter((o) => o.status === "failed").length, spent: spentOf(r), video };
}

export type RunLite = { id: string; status: string; itemsDone?: number; items?: number; paidUsd?: number; estimatedUsd?: number };
/** The board card's foot: the status line + the cost (CHANGES §4 "Reviews board" table). A free review has no cost. */
export function boardFoot(r: ReviewRow, run: RunLite | null): { status: string; cost: string } {
  const c = countsOf(r);
  const runId = r.run_ids[0] ? shortRun(r.run_ids[0]) : null;
  const est = r.kind === "plan" ? planEstimate(r.items as PlanItem[], r.decisions) : null;
  if (r.status === "cancelled") return { status: REVIEW_COPY.cancelled, cost: "" };
  if (r.status === "queued") {
    const of = run && run.items ? `${run.itemsDone ?? 0} of ${run.items} finished` : `${c.yes} queued`;
    const so = run && (run.paidUsd ?? 0) > 0 ? `${spent(run.paidUsd!)} so far` : "";
    return { status: [runId ? `run ${runId}` : null, of].filter(Boolean).join(" · "), cost: so };
  }
  if (r.kind === "plan") {
    if (r.status === "done") {
      const fin = run && run.items ? `${run.itemsDone ?? 0} finished` : `${c.yes} approved`;
      return { status: [runId ? `run ${runId}` : null, fin].filter(Boolean).join(" · "), cost: est ? approx(est) : "" };
    }
    return { status: `${c.yes} approved · ${c.no} rejected · ${c.todo} to mark`, cost: est ? approx(est) : "" };
  }
  if (r.kind === "results") {
    const m = resultsMeta(r);
    const parts = [`${c.yes} yes`, ...(c.no - c.failed > 0 ? [`${c.no - c.failed} no`] : []), ...(c.failed ? [`${c.failed} failed`] : [])];
    return { status: parts.join(" · "), cost: m.spent ? spent(m.spent) : "" };
  }
  if (r.kind === "sources") {
    return { status: r.status === "waiting" ? `${c.yes} to use · ${c.no} skipped · ${c.todo} to look at` : `${c.yes} of ${c.total} used`, cost: "" };
  }
  if (r.kind === "compare") return { status: `${c.yes} picked`, cost: "" };
  return { status: `${c.yes} of ${c.total} answered`, cost: "" };
}
/** The thread card's state word on the right (compact cards): "Marked · 24 yes", "Done · run fde5", "Queued · run c1e4". */
export function cardState(r: ReviewRow): { word: string; run: string | null } {
  const runId = r.run_ids[0] ? shortRun(r.run_ids[0]) : null;
  const c = countsOf(r);
  if (r.status === "waiting") return { word: REVIEW_COPY.waiting, run: null };
  if (r.status === "queued") return { word: "Queued · run", run: runId };
  if (r.status === "cancelled") return { word: REVIEW_COPY.cancelled, run: null };
  if (r.status === "done" && runId && r.kind === "plan") return { word: "Done · run", run: runId };
  if (r.status === "marked") return { word: r.kind === "results" ? `Marked · ${c.yes} yes` : `Marked · ${plural(c.yes, "pick")}`, run: null };
  return { word: REVIEW_COPY.done, run: null };
}
/** the board's waiting-card bar ("Open the plan" is the spec's fixed copy; the other kinds by their own noun) */
export const openWord = (kind: ReviewKind) =>
  kind === "plan" ? REVIEW_COPY.openThePlan : kind === "custom" ? "Open the review" : `Open the ${kind}`;

/** "13:54" today · "Yesterday" · "Tue" this week · "12 Oct" (the board card's "when") */
export function whenWord(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(now) - day(t)) / 86_400_000);
  if (diff <= 0) return hhmm(iso);
  if (diff === 1) return REVIEW_COPY.yesterday;
  if (diff < 7) return t.toLocaleDateString("en-GB", { weekday: "short" });
  return t.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
export const hhmm = (iso: string) => {
  const t = new Date(iso);
  return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
};
/** the thread's day divider ("Yesterday", "Today", else "Monday 5 October") */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(now) - day(t)) / 86_400_000);
  if (diff <= 0) return REVIEW_COPY.today;
  if (diff === 1) return REVIEW_COPY.yesterday;
  return t.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

/** The title row's meta: "8 reviews · 1 waiting for you · 1 running" (a zero part is left out). */
export function tabMeta(rows: readonly Pick<ReviewRow, "status">[]): { total: string; waiting: string | null; running: string | null } {
  const w = rows.filter((r) => r.status === "waiting").length;
  const q = rows.filter((r) => r.status === "queued").length;
  return { total: plural(rows.length, "review"), waiting: w ? `${w} waiting for you` : null, running: q ? `${q} running` : null };
}

/** The media a card strip shows for a review (thread + board): tiles with their group and status. */
export type Tile = { url: string; poster?: string; video: boolean; failed?: boolean; running?: boolean; groupEnd?: boolean; seconds?: number; title?: string };
const isVideoUrl = (u: string) => /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(u);
export function tilesOf(r: ReviewRow, max = 6): { tiles: Tile[]; more: number } {
  const all: Tile[] = [];
  const d = r.decisions;
  if (r.kind === "plan") {
    for (const it of r.items as PlanItem[]) {
      const of = effectiveOutfit(it, dec(d, it.key));
      all.push({ url: it.source.url, poster: it.source.poster, video: it.source.kind === "clip" && isVideoUrl(it.source.url), seconds: it.source.seconds, running: r.status === "queued" });
      const second = of?.url || it.companion?.url;
      if (second) all.push({ url: second, video: false, groupEnd: true, running: r.status === "queued" });
      else all[all.length - 1].groupEnd = true;
    }
  } else if (r.kind === "sources") {
    for (const it of r.items as SourcesItem[]) all.push({ url: it.source.url, poster: it.source.poster, video: isVideoUrl(it.source.url), seconds: it.source.seconds });
  } else if (r.kind === "results") {
    for (const it of r.items as ResultsItem[]) for (const o of it.outputs) {
      const u = o.url ?? it.source.poster;
      all.push({ url: u, poster: o.poster, video: !!o.url && isVideoUrl(o.url), failed: o.status === "failed" });
    }
  } else if (r.kind === "compare") {
    for (const it of r.items as CompareItem[]) {
      all.push({ url: it.before.url, poster: it.before.poster, video: isVideoUrl(it.before.url) });
      all.push({ url: it.after.url, poster: it.after.poster, video: isVideoUrl(it.after.url), groupEnd: true });
    }
  } else {
    for (const it of r.items as CustomItem[]) {
      if (it.pair) all.push({ url: it.pair.url, poster: it.pair.poster, video: isVideoUrl(it.pair.url) });
      if (it.media) all.push({ url: it.media.url, poster: it.media.poster, video: isVideoUrl(it.media.url), ...(it.options.length ? {} : { groupEnd: true }) });
      for (const o of it.options.slice(0, 1)) all.push({ url: o.url, video: isVideoUrl(o.url), groupEnd: true });
    }
  }
  return { tiles: all.slice(0, max), more: Math.max(0, all.length - max) };
}
/** the plan card's "+N more clips": items past the pairs shown */
export const morePairs = (r: Pick<ReviewRow, "items">, shown: number) => Math.max(0, r.items.length - shown);
