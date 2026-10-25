// The MCP guard (opus5-changes/2026-10-02-mcp/PLAN.md "Build contract"): every act tool calls
// assertSlot() + assertCanSpend(estimate, what) BEFORE anything is written, and stamps the rows it
// creates with stamp() (params.via = { token, tokenName, at }).
//
// Spent today = Σ over this user's generations rows created since 00:00 UTC whose params.via.token is
// this token, of what the row costs or has committed — the Costs page's rules (src/lib/useSpend.ts,
// "use client", so re-stated here on src/lib/pricing.ts):
//   Wan video   params.atlasUsd (the user's Atlas key; 0 once failed — Atlas bills no failed video)
//               + params.analysisUsd (Gemini, the app's key — spent even when the video failed)
//   upscale     params.atlasUsd (0 once failed)
//   swap        gpuUsd(params.gpuSeconds) once the settle captured it (RunPod bills a failed run's GPU
//               time too), else estSwapUsd(steps, batch) while in flight (0 once failed without one)
//               + params.promptMeta.usd (the one-click Gemini prompt)
// In flight = this user's rows (ANY origin: the Studio's count too) with status pending / processing,
// created in the last 24 h (a ghost row never blocks forever; no Atlas or RunPod job lives that long) —
// except carousel slides (mode "carousel", 2026-10-05, Fable): every slide row sharing one params.carousel.id
// is ONE job, so a carousel of 8 slides takes one slot (the Claude connector box's Status count on Costs reads the same helper).
// ATOMIC since Hairline E3 (2026-10-12, supabase/phase-aw-spend-guard.sql; docs/MCP.md "The atomic guard"): the
// decision is ONE call of the database function claim_spend(user, token, usd, in-flight delta) — it locks the user +
// the token row, recounts spent today / in flight with the SAME rules as below (guard_row_usd = rowSpendUsd, ported;
// scripts/guard-golden.mts pins the prices) plus the OPEN claims, refuses or records a claim. assertSlot() only marks
// that the next claim takes a slot (its early read stays, for the words); assertCanSpend() makes the claim. The claim
// id rides on stamp() (params.via.claim): the row / run the tool writes next COVERS it (the DB stops counting the
// claim the moment that row exists); releaseClaims(guard) closes the claims of a call that wrote nothing; 6 min after
// it was made a claim stops counting by itself (a request is ≤ 300 s). Two racing calls: the second waits on the
// lock and sees the first's claim. Before the migration (the function missing) — or a client without rpc (the
// goldens' fakes) — the old best-effort check runs, logged once per process.
// The workflow engine's paid starts claim too (claimForWorkflowStep: src/lib/models/run.ts, runpodStart.ts): a step
// of a run a token made takes a slot and its estimate when it STARTS; no slot → the node defers (the step waits).
// write_video_prompt's ≈ $0.01 (no row carries it): until H2 an accepted gap (its claim expired after 6 min, so the cap
// refilled every 6 min — security audit F6); since H2 (2026-10-24, supabase/phase-bo-app-spend-cap.sql) chargeClaims SETTLES
// the claim at the call's real cost: a settled claim counts for the rest of the UTC day (guard_spent_today). Before that
// migration the claim is left to expire as before.
// H2 also: the app's daily cap (src/lib/appSpend.ts — what the app's own keys spend per user, under these token caps)
// reaches MCP tools through guardSpendCtx(guard): the guard's client + user — a guard createGuard did not make (a golden's
// fake) has none, and nothing is checked.
// Workflows (2026-10-07, docs/WORKFLOWS.md §4 ED): a workflow step's OWN spend counts too — workflow_steps.usd, what an
// `llm` step's call cost on the app's key (a paid step keeps 0 there: its generations row, stamped like any other,
// carries the money). readSpendRows adds this user's steps with via_token = this token, created since 00:00 UTC,
// generation_id null, usd > 0 — read as rows holding only analysisUsd (the app's LLM money, like a Wan row's analysis),
// so SpendRow, rowSpendUsd and sumSpend are unchanged and the connector box's per-token figure (Costs) includes them. A head count
// first (most days no such step exists: one cheap read), the rows only when there are some. BEST-EFFORT, unlike the
// generations read: a failed read there (the table before phase-ao is applied, a hiccup) counts 0 — the cents of an LLM
// step never switch the agent off — and is logged once per process. countInFlight is unchanged: a workflow run is not a
// job (a batch parent neither); the generations rows its paid steps make are.
import type { SupabaseClient } from "@supabase/supabase-js";
import { estSwapUsd, fmtUsd, gpuUsd } from "@/lib/pricing";
import { McpRefusal, type Guard } from "@/lib/mcp/types";

export const IN_FLIGHT_STATUSES = ["pending", "processing"] as const;
export const IN_FLIGHT_WINDOW_MS = 24 * 3600 * 1000;
const PAGE = 1000; // PostgREST's max-rows clamp

/** Only the JSON paths the sum reads — never the whole params (a Wan row's job + prompt run to KBs). */
export const SPEND_SELECT =
  "status, mode, wan:params->wan, upscale:params->upscale, atlasUsd:params->atlasUsd, analysisUsd:params->analysisUsd, " +
  "gpuSeconds:params->gpuSeconds, swapSteps:params->swap->steps, swapBatch:params->swap->batch, " +
  "promptUsd:params->promptMeta->usd, token:params->via->>token";

/** One generations row as SPEND_SELECT reads it. */
export type SpendRow = {
  status: string | null;
  mode: string | null;
  wan?: unknown;
  upscale?: unknown;
  atlasUsd?: unknown;
  analysisUsd?: unknown;
  gpuSeconds?: unknown;
  swapSteps?: unknown;
  swapBatch?: unknown;
  promptUsd?: unknown;
  token?: string | null;
};

const pos = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** 00:00 UTC of `now`'s UTC day, ISO. */
export function utcDayStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

/** What one row costs or has committed, in USD (the header's rules). */
export function rowSpendUsd(r: SpendRow): number {
  const failed = r.status === "failed";
  if (r.mode === "swap" || (r.swapSteps !== undefined && r.swapSteps !== null)) {
    const sec = pos(r.gpuSeconds);
    const steps = r.swapSteps === undefined || r.swapSteps === null ? 80 : Number(r.swapSteps);
    const batch = r.swapBatch === undefined || r.swapBatch === null ? 1 : Number(r.swapBatch);
    const run = sec > 0 ? gpuUsd(sec) : failed ? 0 : estSwapUsd(steps, batch);
    return run + pos(r.promptUsd);
  }
  if (r.mode === "upscale" || (r.upscale !== undefined && r.upscale !== null)) {
    return failed ? 0 : pos(r.atlasUsd);
  }
  // a Wan video (params.wan) — and anything else a token made: the same fields, read the same way. A model run (mode
  // "model", RB1 2026-10-07: a workflow's raw `model` step) is one: params.atlasUsd on the key (0 once failed) + the
  // params.analysisUsd its llm step put on the row (usdOnRow — that step's own usd stays 0, so it is counted once here)
  return (failed ? 0 : pos(r.atlasUsd)) + pos(r.analysisUsd) + (pos(r.gpuSeconds) > 0 ? gpuUsd(pos(r.gpuSeconds)) : 0);
}

export function sumSpend(rows: readonly SpendRow[]): number {
  return round6(rows.reduce((s, r) => s + rowSpendUsd(r), 0));
}

const PAUSED = "The agent is switched off (Costs › Claude connector › Safety) — nothing is started until it is on again. Nothing was sent.";

/** The words refusing a spend of `estUsd`, or null = allowed. Paused refuses; no cap allows; spending
 *  exactly up to the cap is allowed. */
export function spendRefusal(
  s: { capUsd: number | null; spentTodayUsd: number; paused: boolean },
  estUsd: number,
  what: string,
): string | null {
  if (s.paused) return PAUSED;
  if (typeof estUsd !== "number" || !Number.isFinite(estUsd) || estUsd < 0) {
    return `Could not price this ${what}, so nothing was sent.`;
  }
  if (s.capUsd === null) return null;
  if (s.spentTodayUsd + estUsd <= s.capUsd + 1e-9) return null;
  const left = Math.max(0, s.capUsd - s.spentTodayUsd);
  return (
    `Today's cap for this token is ${fmtUsd(s.capUsd)}; ${fmtUsd(s.spentTodayUsd)} is spent or committed since ` +
    `00:00 UTC (${fmtUsd(left)} left) and this ${what} would add ≈ ${fmtUsd(estUsd)}. Nothing was sent.`
  );
}

/** The words refusing one more job in flight, or null = allowed. Paused refuses; no limit allows. */
export function slotRefusal(s: { maxInFlight: number | null; inFlight: number; paused: boolean }): string | null {
  if (s.paused) return PAUSED;
  if (s.maxInFlight === null || s.inFlight < s.maxInFlight) return null;
  if (s.maxInFlight === 0) return "This token allows no jobs in flight (max in flight 0). Nothing was sent.";
  return (
    `${s.inFlight} job${s.inFlight === 1 ? " is" : "s are"} in flight and this token allows ${s.maxInFlight} at a time. ` +
    `Wait for one to finish (reconcile, then get_job) before starting another. Nothing was sent.`
  );
}

/** Whether a refusal's words are slotRefusal's (no job slot free — wait and try again), not the cap or the switch. */
export function isSlotRefusal(words: string): boolean {
  return /in flight and this token allows \d+ at a time|allows no jobs in flight/.test(words);
}

/** Today's rows (since dayStart) of this user, every page; `tokenId` = only that token's, else every
 *  row any token made. A read error throws. Then the workflow steps' own spend (readWorkflowStepSpend,
 *  best-effort) as rows of the same shape. */
export async function readSpendRows(
  db: SupabaseClient,
  userId: string,
  dayStart: string,
  tokenId: string | null,
): Promise<SpendRow[]> {
  const out: SpendRow[] = [];
  for (let page = 0; page < 50; page++) {
    let q = db.from("generations").select(SPEND_SELECT).eq("user_id", userId).gte("created_at", dayStart);
    q = tokenId === null ? q.not("params->via->>token", "is", null) : q.eq("params->via->>token", tokenId);
    const { data, error } = await q.order("created_at").range(out.length, out.length + PAGE - 1);
    if (error) throw new McpRefusal(`Today's spend could not be read (${error.message}), so nothing was sent.`);
    const rows = (data ?? []) as unknown as SpendRow[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  out.push(...(await readWorkflowStepSpend(db, userId, dayStart, tokenId)));
  return out;
}

/** workflow_steps' columns the sum reads (via_token as `token`, like SPEND_SELECT's) */
export const WORKFLOW_SPEND_SELECT = "usd, token:via_token";
/** A workflow step's own spend as a SpendRow: only analysisUsd (the app's LLM money) and the token. */
export const workflowStepSpendRow = (r: { usd?: unknown; token?: string | null }): SpendRow => ({
  status: "completed",
  mode: "workflow-step",
  analysisUsd: r.usd,
  token: r.token ?? null,
});
let workflowSpendWarned = false;

/** Today's (since dayStart) workflow-step spend of this user as SpendRows (the header's rule): `tokenId` = only that
 *  token's, else every token's. Best-effort: a read error answers [] and is logged once per process. */
export async function readWorkflowStepSpend(
  db: SupabaseClient,
  userId: string,
  dayStart: string,
  tokenId: string | null,
): Promise<SpendRow[]> {
  const unread = (why: unknown): SpendRow[] => {
    if (!workflowSpendWarned) {
      workflowSpendWarned = true;
      const m = why instanceof Error ? why.message : typeof why === "object" && why && "message" in why ? String(why.message) : String(why);
      console.error(`mcp guard: the workflow steps' spend was not read (${m}); counted 0`);
    }
    return [];
  };
  try {
    let head = db
      .from("workflow_steps")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", dayStart)
      .is("generation_id", null)
      .gt("usd", 0);
    head = tokenId === null ? head.not("via_token", "is", null) : head.eq("via_token", tokenId);
    const { count, error } = await head;
    if (error) return unread(error);
    if (!count) return [];
    const out: SpendRow[] = [];
    for (let page = 0; page < 50; page++) {
      let q = db
        .from("workflow_steps")
        .select(WORKFLOW_SPEND_SELECT)
        .eq("user_id", userId)
        .gte("created_at", dayStart)
        .is("generation_id", null)
        .gt("usd", 0);
      q = tokenId === null ? q.not("via_token", "is", null) : q.eq("via_token", tokenId);
      const { data, error: e } = await q.order("created_at").range(out.length, out.length + PAGE - 1);
      if (e) return unread(e);
      const rows = (data ?? []) as unknown as { usd?: unknown; token?: string | null }[];
      out.push(...rows.map(workflowStepSpendRow));
      if (rows.length < PAGE) break;
    }
    return out;
  } catch (e) {
    return unread(e);
  }
}

/** Spent today per token id (the Claude connector box's figure, Costs). */
export async function spendTodayByToken(db: SupabaseClient, userId: string, now = new Date()): Promise<Map<string, number>> {
  const by = new Map<string, number>();
  for (const r of await readSpendRows(db, userId, utcDayStart(now), null)) {
    if (!r.token) continue;
    by.set(r.token, round6((by.get(r.token) ?? 0) + rowSpendUsd(r)));
  }
  return by;
}

/** Jobs in flight from the row count and the carousel ids of the in-flight carousel slide rows: every row
 *  is one job, except that the slide rows of one carousel (one params.carousel.id) are one job together. A
 *  slide row without an id stays one job. Pure. */
export function inFlightJobs(rows: number, carouselIds: readonly (string | null | undefined)[]): number {
  const ids = carouselIds.filter((x): x is string => typeof x === "string" && x.length > 0);
  return Math.max(0, rows - ids.length) + new Set(ids).size;
}

/** This user's jobs in flight: rows of ANY origin with status pending / processing, created in the last
 *  24 h (head count), a carousel's slide rows counted once (inFlightJobs). A read error throws (as a
 *  refusal: nothing is sent). */
export async function countInFlight(db: SupabaseClient, userId: string, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - IN_FLIGHT_WINDOW_MS).toISOString();
  const { count, error } = await db
    .from("generations")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("status", [...IN_FLIGHT_STATUSES])
    .gte("created_at", since);
  if (error) throw new McpRefusal(`The jobs in flight could not be counted (${error.message}), so nothing was sent.`);
  const rows = count ?? 0;
  if (!rows) return 0;
  // the in-flight carousel slides' ids (a carousel has ≤ 20 slides; 1000 rows = PostgREST's clamp)
  const { data, error: cErr } = await db
    .from("generations")
    .select("cid:params->carousel->>id")
    .eq("user_id", userId)
    .eq("mode", "carousel")
    .in("status", [...IN_FLIGHT_STATUSES])
    .gte("created_at", since)
    .range(0, PAGE - 1);
  if (cErr) throw new McpRefusal(`The jobs in flight could not be counted (${cErr.message}), so nothing was sent.`);
  return inFlightJobs(rows, ((data ?? []) as { cid?: string | null }[]).map((r) => r.cid));
}

export type GuardToken = {
  userId: string;
  tokenId: string;
  tokenName: string;
  capUsd: number | null;
  maxInFlight: number | null;
  paused: boolean;
};

// ── the atomic claim (phase-aw) ────────────────────────────────────────────────────────────────────────────────────
/** claim_spend's answer (supabase/phase-aw-spend-guard.sql): on ok the figures include the claim, on a refusal not. */
export type ClaimAnswer = {
  ok: boolean;
  reason: "no_token" | "paused" | "in_flight" | "cap" | "bad_estimate" | "bad_delta" | null;
  claim_id?: string;
  cap_usd: number | null;
  spent_usd: number;
  cap_left_usd: number | null;
  in_flight: number;
  max_in_flight: number | null;
};
/** A claim open for this long stops counting by itself (the SQL's `interval '6 minutes'`). */
export const CLAIM_TTL_MS = 6 * 60 * 1000;

const numOrNull = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
/** claim_spend's jsonb as typed numbers (PostgREST answers numeric as a number, a string once it is long). */
export function readClaimAnswer(raw: unknown): ClaimAnswer {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const reason = typeof o.reason === "string" ? (o.reason as ClaimAnswer["reason"]) : null;
  return {
    ok: o.ok === true,
    reason,
    ...(typeof o.claim_id === "string" ? { claim_id: o.claim_id } : {}),
    cap_usd: numOrNull(o.cap_usd),
    spent_usd: numOrNull(o.spent_usd) ?? 0,
    cap_left_usd: numOrNull(o.cap_left_usd),
    in_flight: numOrNull(o.in_flight) ?? 0,
    max_in_flight: numOrNull(o.max_in_flight),
  };
}

/** The function is not there (the migration not applied) — or the client cannot call one (a golden's fake). */
function claimUnavailable(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "PGRST202" || e.code === "42883" || /could not find the function|function .* does not exist/i.test(e.message ?? "");
}
let claimWarned = false;
const warnNoClaim = (why: string) => {
  if (claimWarned) return;
  claimWarned = true;
  console.warn(`mcp guard: claim_spend unavailable (${why}) — the best-effort check runs (supabase/phase-aw-spend-guard.sql)`);
};

/** One atomic claim: null = the function is unavailable (the caller falls back). A read error throws a refusal. */
export async function claimSpend(
  db: SupabaseClient,
  userId: string,
  tokenId: string,
  usd: number,
  inFlightDelta: number,
): Promise<ClaimAnswer | null> {
  if (typeof (db as { rpc?: unknown }).rpc !== "function") {
    warnNoClaim("this client has no rpc");
    return null;
  }
  const { data, error } = await db.rpc("claim_spend", {
    p_user: userId,
    p_token: tokenId,
    p_usd: Math.round(usd * 1e6) / 1e6,
    p_in_flight_delta: Math.max(0, Math.trunc(inFlightDelta)),
  });
  if (error) {
    if (claimUnavailable(error)) {
      warnNoClaim(error.message);
      return null;
    }
    throw new McpRefusal(`The budget could not be checked (${error.message}), so nothing was sent.`);
  }
  return readClaimAnswer(data);
}

/** Close one claim (its job is written, finished, failed or was never sent). Never throws: a claim left open stops
 *  counting after CLAIM_TTL_MS anyway. */
export async function releaseSpend(db: SupabaseClient, userId: string, claimId: string): Promise<boolean> {
  try {
    if (typeof (db as { rpc?: unknown }).rpc !== "function") return false;
    const { data, error } = await db.rpc("release_spend", { p_user: userId, p_claim: claimId });
    if (error) return false;
    return !!(data && typeof data === "object" && (data as { released?: unknown }).released === true);
  } catch {
    return false;
  }
}

const NO_TOKEN = "This token is no longer valid (revoked), so nothing was sent.";

/** The words for a refused claim — the same sentences as the best-effort check (spendRefusal / slotRefusal). */
export function claimRefusal(a: ClaimAnswer, estUsd: number, what: string): string | null {
  if (a.ok) return null;
  switch (a.reason) {
    case "paused":
      return PAUSED;
    case "no_token":
      return NO_TOKEN;
    case "in_flight":
      return slotRefusal({ maxInFlight: a.max_in_flight ?? 0, inFlight: a.in_flight, paused: false }) ?? "No job slot is free. Nothing was sent.";
    case "cap":
      return (
        spendRefusal({ capUsd: a.cap_usd ?? 0, spentTodayUsd: a.spent_usd, paused: false }, estUsd, what) ??
        `Today's cap for this token is reached. Nothing was sent.`
      );
    default:
      return `Could not price this ${what}, so nothing was sent.`;
  }
}

/** The claims each guard made (releaseClaims reaches them without widening the Guard type) — and, for H2, the guard's
 *  client and user (guardSpendCtx). */
const CLAIMS = new WeakMap<
  Guard,
  { open: string[]; release: () => Promise<void>; charge: (usd: number) => Promise<void>; db: SupabaseClient; userId: string; now: () => Date }
>();

/** H2: the client + user + clock of a guard createGuard made (an MCP tool reaches the app's daily cap through it —
 *  src/lib/appSpend.ts); null for any other guard (a golden's fake: nothing is checked). */
export function guardSpendCtx(guard: Guard): { db: SupabaseClient; userId: string; now: () => Date } | null {
  const c = CLAIMS.get(guard);
  return c ? { db: c.db, userId: c.userId, now: c.now } : null;
}

/** Charge one claim at the call's real cost (supabase/phase-bo-app-spend-cap.sql settle_spend): it stops being "open"
 *  and counts for the rest of the UTC day. false = not settled (the function missing, a read error) — never throws. */
export async function settleSpend(db: SupabaseClient, userId: string, claimId: string, usd: number): Promise<boolean> {
  try {
    if (typeof (db as { rpc?: unknown }).rpc !== "function") return false;
    const real = typeof usd === "number" && Number.isFinite(usd) && usd > 0 ? Math.round(usd * 1e6) / 1e6 : 0;
    const { data, error } = await db.rpc("settle_spend", { p_user: userId, p_claim: claimId, p_usd: real });
    if (error) return false;
    return !!(data && typeof data === "object" && (data as { settled?: unknown }).settled === true);
  } catch {
    return false;
  }
}
/** F6 (H2): a call no row carries (write_video_prompt) CHARGES the claim its guard made at the call's real cost: the
 *  first open claim is settled at `usd` (any other is released). A claim that cannot be settled (before phase-bo) is left
 *  open — it counts until it expires, as before. */
export async function chargeClaims(guard: Guard, usd: number): Promise<void> {
  await CLAIMS.get(guard)?.charge(usd);
}

/** Close every claim this guard made and has not closed yet — a tool calls it once its core returned: the rows it
 *  wrote carry the claim (they count now), and a call that wrote nothing must not hold a slot for 6 min. */
export async function releaseClaims(guard: Guard): Promise<void> {
  await CLAIMS.get(guard)?.release();
}
/** A tool's `answer` that closes the guard's claims when the call ends (resolved or refused): the rows its core wrote
 *  carry the claim and count now; a call that stopped before writing frees its slot at once, not after 6 min. */
export function releasing<R, O>(guard: Guard, answerFn: (tool: string, work: () => Promise<O>) => Promise<R>) {
  return (tool: string, work: () => Promise<O>): Promise<R> =>
    answerFn(tool, async () => {
      try {
        return await work();
      } finally {
        await releaseClaims(guard);
      }
    });
}
/** The claim ids this guard holds open (the goldens read them). */
export const openClaims = (guard: Guard): readonly string[] => CLAIMS.get(guard)?.open ?? [];

/** The Guard over one resolved token (its caps as read at the start of this request; the claim re-reads them). */
export function createGuard(db: SupabaseClient, t: GuardToken, now: () => Date = () => new Date()): Guard {
  const spentToday = async () => sumSpend(await readSpendRows(db, t.userId, utcDayStart(now()), t.tokenId));
  const inFlight = () => countInFlight(db, t.userId, now());
  let wantSlot = false; // assertSlot() ran since the last claim: the next claim takes one job
  let lastClaim: string | null = null;
  const open: string[] = [];
  const guard: Guard = {
    async assertCanSpend(estUsd, what) {
      const slot = wantSlot;
      wantSlot = false;
      // paused or a bad estimate: decided without a call
      const early = spendRefusal({ capUsd: null, spentTodayUsd: 0, paused: t.paused }, estUsd, what);
      if (early) throw new McpRefusal(early);
      const a = await claimSpend(db, t.userId, t.tokenId, estUsd, slot ? 1 : 0);
      if (a) {
        const no = claimRefusal(a, estUsd, what);
        if (no) throw new McpRefusal(no);
        if (a.claim_id) {
          lastClaim = a.claim_id;
          open.push(a.claim_id);
        }
        return;
      }
      // the best-effort fallback (no function): the old read-then-act
      if (t.capUsd === null) return;
      const no = spendRefusal({ capUsd: t.capUsd, spentTodayUsd: await spentToday(), paused: false }, estUsd, what);
      if (no) throw new McpRefusal(no);
    },
    async assertSlot() {
      if (t.paused) throw new McpRefusal(PAUSED);
      wantSlot = true;
      // the early read (the words before any claim; the claim decides atomically)
      if (t.maxInFlight === null) return;
      const no = slotRefusal({ maxInFlight: t.maxInFlight, inFlight: await inFlight(), paused: false });
      if (no) {
        wantSlot = false;
        throw new McpRefusal(no);
      }
    },
    stamp() {
      return { via: { token: t.tokenId, tokenName: t.tokenName, at: now().toISOString(), ...(lastClaim ? { claim: lastClaim } : {}) } };
    },
    async budget() {
      const [spentTodayUsd, flying] = await Promise.all([spentToday(), inFlight()]);
      return { capUsd: t.capUsd, spentTodayUsd, inFlight: flying, maxInFlight: t.maxInFlight, paused: t.paused };
    },
  };
  CLAIMS.set(guard, {
    open,
    async release() {
      const ids = open.splice(0, open.length);
      await Promise.all(ids.map((id) => releaseSpend(db, t.userId, id)));
    },
    async charge(usd) {
      const [first, ...rest] = open.splice(0, open.length);
      await Promise.all([...(first ? [settleSpend(db, t.userId, first, usd)] : []), ...rest.map((id) => releaseSpend(db, t.userId, id))]);
    },
    db,
    userId: t.userId,
    now,
  });
  return guard;
}

// ── the engine's paid starts (src/lib/models/run.ts, src/lib/workflows/runpodStart.ts) ─────────────────────────────
/** A refused workflow paid start: `defer` = no slot now (the node answers deferred: the step waits and starts again);
 *  else the step fails with the words. */
export type StepClaim = { ok: true; claimId: string | null } | { ok: false; defer: boolean; error: string };

/** The claim for one paid step of a workflow run a token made (params.via.token on the step's extraParams, the
 *  workflow stamp beside it): one slot + the step's estimate, decided atomically with the agent's own calls. No token
 *  (a run the app made), a revoked token (the run outlives a rotate — the switch is `paused`), or no function → no
 *  claim, the start goes on (as before). */
export async function claimForWorkflowStep(
  db: SupabaseClient,
  userId: string,
  extraParams: Record<string, unknown> | undefined,
  usd: number,
  what: string,
): Promise<StepClaim> {
  const via = extraParams && typeof extraParams.via === "object" && extraParams.via ? (extraParams.via as Record<string, unknown>) : null;
  const token = typeof via?.token === "string" ? via.token : null;
  if (!extraParams?.workflow || !token) return { ok: true, claimId: null };
  let a: ClaimAnswer | null;
  try {
    a = await claimSpend(db, userId, token, Number.isFinite(usd) && usd >= 0 ? usd : 0, 1);
  } catch (e) {
    // the budget unreadable: the step waits and tries again (nothing was sent)
    return { ok: false, defer: true, error: e instanceof Error ? e.message : String(e) };
  }
  if (!a) return { ok: true, claimId: null };
  if (a.ok) return { ok: true, claimId: a.claim_id ?? null };
  if (a.reason === "no_token") return { ok: true, claimId: null };
  const words = claimRefusal(a, usd, what) ?? "Refused by the token's limits. Nothing was sent.";
  return { ok: false, defer: a.reason === "in_flight", error: words };
}

/** extraParams with the step's claim on its via (the row then covers the claim). */
export function withClaim(extraParams: Record<string, unknown> | undefined, claimId: string | null): Record<string, unknown> | undefined {
  if (!claimId || !extraParams || typeof extraParams.via !== "object" || !extraParams.via) return extraParams;
  return { ...extraParams, via: { ...(extraParams.via as Record<string, unknown>), claim: claimId } };
}
