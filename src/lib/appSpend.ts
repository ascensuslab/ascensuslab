// The app's daily spend cap per user (hardening H2, 2026-10-24 — opus5-changes/2026-10-24-hardening/BRIEFS.md; the
// security audit's S1 / the scaling audit's P8; Daniel's default, accepted with "go": "curated models only, plus one
// per-user daily cap on app-paid spend"). SERVER ONLY. docs/WORKFLOWS.md "Spend caps (H2)".
//
// WHAT IT CAPS: what the APP's own keys spend for one user per UTC day — the LLM calls (workflow `llm` steps, the MCP's
// prompt writer), the GPU worker (workflow `gpu` steps, the MCP's swaps) and the prompt writers' Gemini on a row. Never
// the user's own key (params.atlasUsd — Wan, models, upscales — is theirs). Session runs and MCP tokens alike. The token
// caps (api_tokens.daily_usd_cap, max_in_flight — src/lib/mcp/guard.ts) stay as they are, above this one.
// THE CAP: profiles.app_daily_cap_usd (supabase/phase-bo-app-spend-cap.sql, default $25; raised per user by hand). Read
// softly: before the migration (no column), with no profile row or on a read error it is DEFAULT_APP_CAP_USD.
// SPENT TODAY (since 00:00 UTC) =
//   Σ over the user's generations rows created today of appRowUsd — a swap's GPU (gpuSeconds once settled, estSwapUsd
//     while in flight, 0 once failed without them) + its writer's promptMeta.usd; any other row's analysisUsd + its GPU
//     seconds; an upscale 0. The writer / analysis money on a row a WORKFLOW made (params.workflow.runId) is left out:
//     the llm step that made it counts it (below);
//   + Σ over the user's workflow steps finished today without a row (llm ones, or any with usd > 0) of appStepUsd — the
//     step's usd + an llm step's outputs.usd: usdOnRow only moves the cost between the two (where it is SHOWN), the sum
//     is the call's cost either way;
//   + the claims SETTLED today (a call no row carries: write_video_prompt).
// OPEN = the claims made and not yet released, settled or expired (APP_CLAIM_TTL_MS): app-paid starts in progress.
// THE CHECKS:
//   1. a run is made (the run route, run_workflow / run_preset): its worst case (estimate.ts estimateAppWorstUsd) must fit
//      in what is left (cap − spent − open) — appRoomRefusal. Not a claim (the steps claim); FAILS OPEN when the budget
//      cannot be read (logged — each step's claim still decides);
//   2. every app-paid step START (runner.ts — llm, gpu) claims its worst case (NodeEstimate.worstUsd) — claimStepAppSpend:
//      refused → the step fails with the words (`refused`: never retried); refused only because of other starts' open
//      claims → `defer` (the step waits for them); the budget unreadable → `defer` (nothing sent). Once the start is
//      written the runner RELEASES the claim: the step's row carries the cost now (an llm step's usd / outputs.usd, the
//      GPU job's generations row) — the worst case gives way to the real cost;
//   3. write_video_prompt (MCP, src/lib/mcp/tools/prompt.ts): claims PROMPT_EST_USD, then SETTLES the claim at the
//      call's real cost (no row carries it).
// ATOMIC once the migration is applied: claim_app_spend locks the user, recounts with the SAME rules in SQL (app_row_usd
// ⇔ appRowUsd, app_spend_today ⇔ the sums here — scripts/spend-cap-golden.mts pins the TS) and records the claim. Before
// it (the function missing): the best-effort read below, no claim, logged once. A client without rpc (a golden's fake) is
// not checked (guard.ts claimSpend's convention).
// THE WORDS (appCapRefusal): what was asked, what is left today, when it resets (00:00 UTC) — the run route's error (the
// Run popover / run sheet), a step's error (the run view), the MCP's refusal. The provider is never named.

import type { SupabaseClient } from "@supabase/supabase-js";
import { estSwapUsd, fmtUsd, gpuUsd } from "@/lib/pricing";
import type { NodeDef, NodeEstimate } from "@/lib/workflows/types";

/** profiles.app_daily_cap_usd's default (the migration's) — and the cap while the column is not there */
export const DEFAULT_APP_CAP_USD = 25;
/** an open claim stops counting after this (the SQL's p_ttl_seconds): a start whose function died never holds the
 *  budget for long (an llm step's call ≤ 2 × 110 s + its media; a GPU start seconds) */
export const APP_CLAIM_TTL_MS = 10 * 60_000;
const PAGE = 1000; // PostgREST's max-rows clamp
const EPS = 1e-9;

type Obj = Record<string, unknown>;
const pos = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const numOr = (v: unknown, d: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : d;
};
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** 00:00 UTC of `now`'s UTC day, ISO (= guard.ts utcDayStart — restated: this module stays clear of the MCP's) */
export const utcDayStart = (now: Date): string => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e));

// ── the arithmetic (pure) ──────────────────────────────────────────────────────────────────────────────────────
/** the JSON paths the rows' sum reads — never the whole params */
export const APP_SPEND_SELECT =
  "status, mode, upscale:params->upscale, analysisUsd:params->analysisUsd, gpuSeconds:params->gpuSeconds, " +
  "swapSteps:params->swap->steps, swapBatch:params->swap->batch, promptUsd:params->promptMeta->usd, wfRun:params->workflow->>runId";
export type AppSpendRow = {
  status: string | null;
  mode: string | null;
  upscale?: unknown;
  analysisUsd?: unknown;
  gpuSeconds?: unknown;
  swapSteps?: unknown;
  swapBatch?: unknown;
  promptUsd?: unknown;
  /** params.workflow.runId: a row a workflow step made */
  wfRun?: string | null;
};

/** What one generations row costs the APP (the header's rule; the SQL's app_row_usd mirrors it). */
export function appRowUsd(r: AppSpendRow): number {
  const failed = r.status === "failed";
  const byWorkflow = typeof r.wfRun === "string" && r.wfRun.length > 0;
  const sec = pos(r.gpuSeconds);
  if (r.mode === "swap" || (r.swapSteps !== undefined && r.swapSteps !== null)) {
    const steps = r.swapSteps === undefined || r.swapSteps === null ? 80 : numOr(r.swapSteps, NaN);
    const batch = r.swapBatch === undefined || r.swapBatch === null ? 1 : numOr(r.swapBatch, NaN);
    const run = sec > 0 ? gpuUsd(sec) : failed || !Number.isFinite(steps) || !Number.isFinite(batch) || batch <= 0 ? 0 : estSwapUsd(steps, batch);
    return round6(run + (byWorkflow ? 0 : pos(r.promptUsd)));
  }
  if (r.mode === "upscale" || (r.upscale !== undefined && r.upscale !== null)) return 0;
  return round6((byWorkflow ? 0 : pos(r.analysisUsd)) + (sec > 0 ? gpuUsd(sec) : 0));
}

/** the workflow steps' columns the sum reads (outputs.usd only — never the whole outputs) */
export const APP_STEP_SELECT = "usd, kind, outUsd:outputs->usd";
export type AppStepRow = { usd?: unknown; kind?: string | null; outUsd?: unknown };
/** What one workflow step without a row cost the APP: its usd + an llm step's outputs.usd (usdOnRow: the cost is there) */
export function appStepUsd(s: AppStepRow): number {
  return round6(pos(s.usd) + (s.kind === "llm" ? pos(s.outUsd) : 0));
}

export type AppSpendStatus = { capUsd: number; spentUsd: number; openUsd: number };
/** what is left today (never below 0) */
export const appLeftUsd = (s: AppSpendStatus): number => Math.max(0, round6(s.capUsd - s.spentUsd - s.openUsd));
/** `askUsd` fits: spent + open + ask ≤ cap (exactly up to the cap is allowed) */
export const appCapFits = (s: AppSpendStatus, askUsd: number): boolean => s.spentUsd + s.openUsd + askUsd <= s.capUsd + EPS;
/** it does not fit, but only because of starts still in progress (their open claims): waiting may let it through */
export const appCapWaits = (s: AppSpendStatus, askUsd: number): boolean => !appCapFits(s, askUsd) && s.openUsd > 0 && s.spentUsd + askUsd <= s.capUsd + EPS;

/** the time to 00:00 UTC, in words: "3 h 12 min", "45 min", "1 min" */
export function untilReset(now: Date): string {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const min = Math.max(1, Math.ceil((next - now.getTime()) / 60_000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/** The words refusing `askUsd` of the app's budget, or null = it fits: what was asked, what is left today, when it resets.
 *  `what` = "LLM step" · "GPU job" · "prompt" · "run"; `tail` = what happened ("Nothing was sent."). */
export function appCapRefusal(s: AppSpendStatus, askUsd: number, what: string, now: Date, tail = "Nothing was sent."): string | null {
  if (typeof askUsd !== "number" || !Number.isFinite(askUsd) || askUsd < 0) return `Could not price this ${what} against today's app budget. ${tail}`;
  if (appCapFits(s, askUsd)) return null;
  const used = round6(s.spentUsd + s.openUsd);
  const running = s.openUsd > 0 ? ` (${fmtUsd(s.openUsd)} of it in steps still running)` : "";
  return (
    `This ${what} needs up to ${fmtUsd(askUsd)} of the app's LLM and GPU budget, and ${fmtUsd(appLeftUsd(s))} is left today: ` +
    `the budget is ${fmtUsd(s.capUsd)} a day and ${fmtUsd(used)} is spent or committed since 00:00 UTC${running}. ` +
    `It resets at 00:00 UTC (in ${untilReset(now)}). ${tail}`
  );
}
/** the run route's / run_workflow's tail */
export const RUN_REFUSED_TAIL = "Nothing was run — run fewer items, or after the reset.";

// ── the database ───────────────────────────────────────────────────────────────────────────────────────────────
type RpcAnswer = { data: unknown; error: { code?: string; message?: string } | null };
type Rpc = (fn: string, args: Obj) => PromiseLike<RpcAnswer>;
/** the client's rpc, or null (a golden's fake without one — reading a Proxy that throws counts as none) */
function rpcOf(db: SupabaseClient): Rpc | null {
  try {
    const f = (db as unknown as { rpc?: unknown }).rpc;
    return typeof f === "function" ? (f as Rpc).bind(db) : null;
  } catch {
    return null;
  }
}
/** the function is not there yet (the migration not applied) */
function fnMissing(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "PGRST202" || e.code === "42883" || /could not find the function|function .* does not exist/i.test(e.message ?? "");
}
const warned = new Set<string>();
function warnOnce(key: string, words: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`app spend cap: ${words}`);
}

/** profiles.app_daily_cap_usd — soft: no column (before the migration), no row, null, a read error → the default */
export async function readAppCap(db: SupabaseClient, userId: string): Promise<number> {
  try {
    const { data, error } = await db.from("profiles").select("app_daily_cap_usd").eq("id", userId).maybeSingle();
    if (error) {
      warnOnce("cap", `profiles.app_daily_cap_usd not read (${error.message}) — the default $${DEFAULT_APP_CAP_USD} applies (supabase/phase-bo-app-spend-cap.sql)`);
      return DEFAULT_APP_CAP_USD;
    }
    const v = (data as { app_daily_cap_usd?: unknown } | null)?.app_daily_cap_usd;
    const n = v === null || v === undefined ? NaN : numOr(v, NaN);
    return Number.isFinite(n) && n >= 0 ? n : DEFAULT_APP_CAP_USD;
  } catch (e) {
    warnOnce("cap", `profiles.app_daily_cap_usd not read (${errText(e)}) — the default applies`);
    return DEFAULT_APP_CAP_USD;
  }
}

/** The best-effort sum (no SQL function yet): today's rows + today's steps, every page. A read error throws. */
export async function readAppSpentToday(db: SupabaseClient, userId: string, now = new Date()): Promise<number> {
  const day = utcDayStart(now);
  let sum = 0;
  for (let n = 0, page = 0; page < 50; page++) {
    const { data, error } = await db
      .from("generations")
      .select(APP_SPEND_SELECT)
      .eq("user_id", userId)
      .gte("created_at", day)
      .order("created_at")
      .range(n, n + PAGE - 1);
    if (error) throw new Error(`today's app spend could not be read (${error.message})`);
    const rows = (data ?? []) as unknown as AppSpendRow[];
    for (const r of rows) sum += appRowUsd(r);
    n += rows.length;
    if (rows.length < PAGE) break;
  }
  for (let n = 0, page = 0; page < 50; page++) {
    const { data, error } = await db
      .from("workflow_steps")
      .select(APP_STEP_SELECT)
      .eq("user_id", userId)
      .gte("finished_at", day)
      .is("generation_id", null)
      .or("kind.eq.llm,usd.gt.0")
      .order("finished_at")
      .range(n, n + PAGE - 1);
    if (error) throw new Error(`today's app spend could not be read (${error.message})`);
    const rows = (data ?? []) as unknown as AppStepRow[];
    for (const r of rows) sum += appStepUsd(r);
    n += rows.length;
    if (rows.length < PAGE) break;
  }
  return round6(sum);
}

/** app_spend_status's / claim_app_spend's jsonb as numbers */
function statusOf(raw: unknown, capFallback = DEFAULT_APP_CAP_USD): AppSpendStatus {
  const o = (raw && typeof raw === "object" ? raw : {}) as Obj;
  return { capUsd: numOr(o.cap_usd, capFallback), spentUsd: pos(o.spent_usd), openUsd: pos(o.open_usd) };
}

/** Today's figures: the SQL function (one read), else the best-effort read (open = 0). null = this client has no rpc
 *  (not checked). A read error throws. */
export async function readAppSpendStatus(db: SupabaseClient, userId: string, now = new Date()): Promise<AppSpendStatus | null> {
  const rpc = rpcOf(db);
  if (!rpc) return null;
  const { data, error } = await rpc("app_spend_status", { p_user: userId });
  if (!error) return statusOf(data);
  if (!fnMissing(error)) throw new Error(`today's app budget could not be read (${error.message ?? "error"})`);
  warnOnce("fn", "app_spend_status / claim_app_spend missing — the best-effort read runs, no claims (supabase/phase-bo-app-spend-cap.sql)");
  const [capUsd, spentUsd] = await Promise.all([readAppCap(db, userId), readAppSpentToday(db, userId, now)]);
  return { capUsd, spentUsd, openUsd: 0 };
}

/** A start's claim: ok (claimId null = nothing recorded: $0, no rpc, the function missing), or refused — `defer` = wait
 *  and try again (others' claims in the way, or the budget unreadable), else the step fails with `error`. */
export type AppClaim = { ok: true; claimId: string | null } | { ok: false; defer: boolean; error: string };
const unreadable = (why: string) => `Today's app budget could not be checked (${why}), so nothing was sent — try again in a moment.`;

/** Claim `usd` of today's app budget for one start (the header's check 2 / 3). Never throws. */
export async function claimAppSpend(
  db: SupabaseClient,
  userId: string,
  usd: number,
  what: string,
  ref: string | null,
  now = new Date(),
): Promise<AppClaim> {
  if (typeof usd !== "number" || !Number.isFinite(usd) || usd < 0) return { ok: false, defer: false, error: `Could not price this ${what}, so nothing was sent.` };
  const ask = round6(usd);
  if (ask <= 0) return { ok: true, claimId: null };
  const rpc = rpcOf(db);
  if (!rpc) {
    warnOnce("rpc", "this client has no rpc — not checked");
    return { ok: true, claimId: null };
  }
  try {
    const { data, error } = await rpc("claim_app_spend", {
      p_user: userId,
      p_usd: ask,
      p_what: what.slice(0, 80),
      p_ref: ref ? ref.slice(0, 200) : null,
      p_ttl_seconds: Math.round(APP_CLAIM_TTL_MS / 1000),
    });
    if (!error) {
      const o = (data && typeof data === "object" ? data : {}) as Obj;
      if (o.ok === true) return { ok: true, claimId: typeof o.claim_id === "string" ? o.claim_id : null };
      if (o.reason !== "cap") return { ok: false, defer: false, error: `Could not price this ${what}, so nothing was sent.` };
      const s = statusOf(o);
      return { ok: false, defer: appCapWaits(s, ask), error: appCapRefusal(s, ask, what, now) ?? `Today's app budget is used up. Nothing was sent.` };
    }
    if (!fnMissing(error)) return { ok: false, defer: true, error: unreadable(error.message ?? "error") };
    warnOnce("fn", "claim_app_spend missing — the best-effort read runs, no claims (supabase/phase-bo-app-spend-cap.sql)");
    const [capUsd, spentUsd] = await Promise.all([readAppCap(db, userId), readAppSpentToday(db, userId, now)]);
    const no = appCapRefusal({ capUsd, spentUsd, openUsd: 0 }, ask, what, now);
    return no ? { ok: false, defer: false, error: no } : { ok: true, claimId: null };
  } catch (e) {
    return { ok: false, defer: true, error: unreadable(errText(e)) };
  }
}

/** Close a claim: the start is written (its row carries the cost now), failed, or sent nothing. Never throws (an open
 *  claim stops counting after APP_CLAIM_TTL_MS anyway). */
export async function releaseAppSpend(db: SupabaseClient, userId: string, claimId: string): Promise<boolean> {
  try {
    const rpc = rpcOf(db);
    if (!rpc) return false;
    const { data, error } = await rpc("release_app_spend", { p_user: userId, p_claim: claimId });
    return !error && !!data && typeof data === "object" && (data as Obj).released === true;
  } catch {
    return false;
  }
}

/** Charge a claim at the call's real cost: it counts for the rest of the UTC day (a call no row carries). Never throws:
 *  unsettled, the claim stops counting after APP_CLAIM_TTL_MS (the old gap). */
export async function settleAppSpend(db: SupabaseClient, userId: string, claimId: string, usd: number): Promise<boolean> {
  try {
    const rpc = rpcOf(db);
    if (!rpc) return false;
    const real = typeof usd === "number" && Number.isFinite(usd) && usd > 0 ? round6(usd) : 0;
    const { data, error } = await rpc("settle_app_spend", { p_user: userId, p_claim: claimId, p_usd: real });
    return !error && !!data && typeof data === "object" && (data as Obj).settled === true;
  } catch {
    return false;
  }
}

/** The run-creation check (the header's check 1): the run's worst case against what is left today — the words, or null
 *  = allowed. Not a claim. `worst` may be a function: asked only once the budget was read (a client without rpc never
 *  pays for the walk). FAILS OPEN when the budget cannot be read or the worst case not computed (logged): each step's
 *  own claim still decides. */
export async function appRoomRefusal(
  db: SupabaseClient,
  userId: string,
  worst: number | (() => number | Promise<number>),
  what = "run",
  now = new Date(),
  tail = RUN_REFUSED_TAIL,
): Promise<string | null> {
  let s: AppSpendStatus | null;
  let worstUsd: number;
  try {
    s = await readAppSpendStatus(db, userId, now);
    if (!s) return null;
    worstUsd = typeof worst === "function" ? await worst() : worst;
  } catch (e) {
    console.error(`app spend cap: the run's check could not read today's budget (${errText(e)}) — the steps' claims decide`);
    return null;
  }
  if (typeof worstUsd !== "number" || !Number.isFinite(worstUsd) || worstUsd <= 0) return null;
  return appCapRefusal(s, round6(worstUsd), what, now, tail);
}

// ── the runner's step claim (runner.ts) ────────────────────────────────────────────────────────────────────────────
/** what a claim is for, in the words ("This LLM step needs up to …") */
export function appWhatOf(kind: string): string {
  return kind === "llm" ? "LLM step" : kind === "gpu" ? "GPU job" : `${kind} step`;
}
/** The worst case of one app-paid step on its RESOLVED inputs: NodeEstimate.worstUsd (else usd) when the app pays,
 *  null when it does not (a key-paid model step, a free one) or the estimate throws. Pure. */
export function stepAppWorstUsd(node: Pick<NodeDef, "estimate">, inputs: Record<string, unknown>): number | null {
  let e: NodeEstimate;
  try {
    e = node.estimate(inputs);
  } catch {
    return null;
  }
  if (!e || e.paidBy !== "app") return null;
  const usd = pos(e.usd);
  const worst = pos(e.worstUsd);
  return Math.max(usd, worst);
}
/** The claim an app-paid step takes before it starts (runner.ts startNode): its worst case; a step the app does not pay
 *  for takes none. */
export async function claimStepAppSpend(
  db: SupabaseClient,
  userId: string,
  node: Pick<NodeDef, "estimate" | "kind">,
  inputs: Record<string, unknown>,
  stepId: string,
  now = new Date(),
): Promise<AppClaim> {
  const worst = stepAppWorstUsd(node, inputs);
  if (worst === null || worst <= 0) return { ok: true, claimId: null };
  return claimAppSpend(db, userId, worst, appWhatOf(node.kind), stepId, now);
}
