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
// is ONE job, so a carousel of 8 slides takes one slot (the Agent page's Status count reads the same helper).
// BEST-EFFORT: a read, then the act — two calls racing can both pass at max − 1 slots or just under the
// cap. Fine for one agent calling tools one at a time; a hard limit needs a locking DB function.
// Not counted: write_video_prompt's ≈ $0.01 when no video follows (no row carries it) — accepted gap.
// Workflows (2026-10-07, docs/WORKFLOWS.md §4 ED): a workflow step's OWN spend counts too — workflow_steps.usd, what an
// `llm` step's call cost on the app's key (a paid step keeps 0 there: its generations row, stamped like any other,
// carries the money). readSpendRows adds this user's steps with via_token = this token, created since 00:00 UTC,
// generation_id null, usd > 0 — read as rows holding only analysisUsd (the app's LLM money, like a Wan row's analysis),
// so SpendRow, rowSpendUsd and sumSpend are unchanged and the Agent page's per-token figure includes them. A head count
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

const PAUSED = "The agent is switched off (Agent page › Safety) — nothing is started until it is on again. Nothing was sent.";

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

/** Spent today per token id (the Agent page's figure). */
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

/** The Guard over one resolved token (its caps as read at the start of this request). */
export function createGuard(db: SupabaseClient, t: GuardToken, now: () => Date = () => new Date()): Guard {
  const spentToday = async () => sumSpend(await readSpendRows(db, t.userId, utcDayStart(now()), t.tokenId));
  const inFlight = () => countInFlight(db, t.userId, now());
  return {
    async assertCanSpend(estUsd, what) {
      // paused, a bad estimate or no cap: decided without a read
      const early = spendRefusal({ capUsd: null, spentTodayUsd: 0, paused: t.paused }, estUsd, what);
      if (early) throw new McpRefusal(early);
      if (t.capUsd === null) return;
      const no = spendRefusal({ capUsd: t.capUsd, spentTodayUsd: await spentToday(), paused: false }, estUsd, what);
      if (no) throw new McpRefusal(no);
    },
    async assertSlot() {
      if (t.paused) throw new McpRefusal(PAUSED);
      if (t.maxInFlight === null) return;
      const no = slotRefusal({ maxInFlight: t.maxInFlight, inFlight: await inFlight(), paused: false });
      if (no) throw new McpRefusal(no);
    },
    stamp() {
      return { via: { token: t.tokenId, tokenName: t.tokenName, at: now().toISOString() } };
    },
    async budget() {
      const [spentTodayUsd, flying] = await Promise.all([spentToday(), inFlight()]);
      return { capUsd: t.capUsd, spentTodayUsd, inFlight: flying, maxInFlight: t.maxInFlight, paused: t.paused };
    },
  };
}
