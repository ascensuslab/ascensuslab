// The per-member daily cap (docs/TEAM.md "The cap"; docs/CREDITS.md): paid runs use the team's (the owner's) keys, and
// the owner sets a per-member daily cap. SERVER-ONLY. ONE place:
//   memberSpendToday(admin, accountId, actorId)   what the person started since 00:00 UTC, in USD, by the guard's own money
//       rules (src/lib/mcp/guard.ts rowSpendUsd — the Costs page's): the account's generations rows of today that are
//       theirs — started_by = them (a session start), made by one of their MCP tokens (params.via.token — a token is a
//       person's), or made by a step of one of their runs (params.workflow.runId ∈ the runs they started since
//       yesterday's 00:00, workflow_runs.started_by) — each row once; + the workflow steps' own spend (an LLM step:
//       workflow_steps.usd, generation_id null) of those runs or tokens. A read error THROWS (the check fails closed).
//   memberCapRefusal({ capUsd, spentUsd }, estUsd) the words, or null: spent ≥ cap → "used up"; spent + the run's
//       estimate > cap → "would pass" (exactly up to the cap is allowed — the guard's rule)
//   checkMemberCap(admin, who, estUsd)            the one call every paid start makes: an OWNER (or a user without a role
//       — a golden's fake) → null, never a read; a MEMBER → their account_members.daily_cap_usd against memberSpendToday →
//       null | { status 402, error, code "member_cap" } (503 in words when the spend cannot be read)
//   capToday(admin, who)                          a manager seat's { usd, spentUsd } (Settings › Account) — null for an owner
//   capGuard(guard, check)                        the MCP's: every paid tool already calls guard.assertCanSpend(est, what)
//       first — the member's cap is checked there too (the route wraps the request's guard; the claim's WeakMap key is the
//       same object, so releasing / charging the claims still find it)
// Owners are never capped. The cap is checked where a run (or a direct job) is CREATED — a run's later steps are not
// re-checked.
import type { SupabaseClient } from "@supabase/supabase-js";
import { SPEND_SELECT, rowSpendUsd, utcDayStart, workflowStepSpendRow, type SpendRow } from "@/lib/mcp/guard";
import { McpRefusal, type Guard } from "@/lib/mcp/types";
import { fmtUsd } from "@/lib/pricing";
import { MEMBER_CAP_CODE, TEAM_COPY, type TeamRole } from "@/lib/team";

const PAGE = 1000;
const CHUNK = 100;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const chunks = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
type PgErr = { message?: string | null } | null;
const fail = (what: string, e: PgErr): never => {
  throw new Error(`member spend: ${what}: ${e?.message ?? "no answer"}`);
};

/** What the person started since 00:00 UTC of `now` (the header's rule), USD. Throws on a read error. */
export async function memberSpendToday(admin: SupabaseClient, accountId: string, actorId: string, now: Date = new Date()): Promise<number> {
  const dayStart = utcDayStart(now);
  // a run started late yesterday still spending today counts (its rows of today)
  const runsSince = new Date(Date.parse(dayStart) - 24 * 3600 * 1000).toISOString();
  const [toks, runs] = await Promise.all([
    (async () => {
      // every token of the person, a revoked one too (its spend of today still counts)
      const { data, error } = await admin.from("api_tokens").select("id").eq("user_id", actorId);
      if (error) fail("tokens", error);
      return ((data ?? []) as { id: string }[]).map((t) => t.id);
    })(),
    (async () => {
      const out: string[] = [];
      for (let page = 0; page < 20; page++) {
        const { data, error } = await admin
          .from("workflow_runs")
          .select("id")
          .eq("user_id", accountId)
          .eq("started_by", actorId)
          .gte("created_at", runsSince)
          .order("created_at")
          .range(out.length, out.length + PAGE - 1);
        if (error) fail("runs", error);
        const rows = (data ?? []) as { id: string }[];
        out.push(...rows.map((r) => r.id));
        if (rows.length < PAGE) break;
      }
      return out;
    })(),
  ]);

  // the generations rows of today that are the person's — each once (a row may match two ways)
  const rows = new Map<string, SpendRow>();
  const gens = async (filter: (q: GenQuery) => GenQuery) => {
    for (let page = 0, n = 0; page < 50; page++) {
      const q = admin.from("generations").select(`id, ${SPEND_SELECT}`).eq("user_id", accountId).gte("created_at", dayStart) as unknown as GenQuery;
      const { data, error } = await filter(q).order("created_at").range(n, n + PAGE - 1);
      if (error) fail("rows", error);
      const got = (data ?? []) as unknown as (SpendRow & { id: string })[];
      for (const r of got) rows.set(r.id, r);
      n += got.length;
      if (got.length < PAGE) break;
    }
  };
  await gens((q) => q.eq("started_by", actorId));
  for (const part of chunks(toks, CHUNK)) await gens((q) => q.in("params->via->>token", part));
  for (const part of chunks(runs, CHUNK)) await gens((q) => q.in("params->workflow->>runId", part));

  // the steps' own spend (an LLM step's — a paid step's money is on its row above)
  const steps = new Map<string, SpendRow>();
  const stepsOf = async (col: "run_id" | "via_token", part: readonly string[]) => {
    const { data, error } = await admin
      .from("workflow_steps")
      .select("id, usd, token:via_token")
      .eq("user_id", accountId)
      .gte("created_at", dayStart)
      .is("generation_id", null)
      .gt("usd", 0)
      .in(col, part as string[])
      .limit(PAGE);
    if (error) fail("steps", error);
    for (const s of (data ?? []) as { id: string; usd?: unknown; token?: string | null }[]) steps.set(s.id, workflowStepSpendRow(s));
  };
  for (const part of chunks(runs, CHUNK)) await stepsOf("run_id", part);
  for (const part of chunks(toks, CHUNK)) await stepsOf("via_token", part);

  let sum = 0;
  for (const r of rows.values()) sum += rowSpendUsd(r);
  for (const r of steps.values()) sum += rowSpendUsd(r);
  return round6(sum);
}
/** the slice of the query builder the filters above use */
type GenQuery = {
  eq(col: string, v: unknown): GenQuery;
  in(col: string, v: readonly unknown[]): GenQuery;
  order(col: string): GenQuery;
  range(from: number, to: number): PromiseLike<{ data: unknown; error: PgErr }>;
};

/** The words refusing a member's start, or null = allowed. Spent ≥ cap → "used up"; spent + estimate > cap → "would
 *  pass" (exactly up to the cap is allowed). A bad estimate counts as 0 (the price check is the guard's). */
export function memberCapRefusal(s: { capUsd: number; spentUsd: number }, estUsd = 0): string | null {
  const est = Number.isFinite(estUsd) && estUsd > 0 ? estUsd : 0;
  if (s.spentUsd >= s.capUsd - 1e-9) return TEAM_COPY.capUsedUp(fmtUsd(s.capUsd));
  if (s.spentUsd + est > s.capUsd + 1e-9) return TEAM_COPY.capWouldPass(fmtUsd(s.capUsd), fmtUsd(Math.max(0, s.capUsd - s.spentUsd)), fmtUsd(est));
  return null;
}

/** who is starting: the account (data) + the person + their role (absent role = an owner, e.g. a golden's fake) */
export type CapWho = { id: string; actorId?: string | null; role?: TeamRole | null };
export type CapRefusal = { status: 402 | 503; error: string; code?: typeof MEMBER_CAP_CODE };
export type CapDeps = {
  /** account_members.daily_cap_usd of a live member of the account (null = not one — no cap) */
  capOf: (admin: SupabaseClient, accountId: string, actorId: string) => Promise<number | null>;
  spentToday: (admin: SupabaseClient, accountId: string, actorId: string) => Promise<number>;
};
export const CAP_UNREAD = "Your spend today could not be checked, so nothing was run — try again.";

async function readCap(admin: SupabaseClient, accountId: string, actorId: string): Promise<number | null> {
  const { data, error } = await admin
    .from("account_members")
    .select("role, daily_cap_usd, removed_at")
    .eq("account_id", accountId)
    .eq("member_user_id", actorId)
    .maybeSingle();
  if (error) throw new Error(`member cap: ${error.message}`);
  const r = data as { role?: unknown; daily_cap_usd?: unknown; removed_at?: unknown } | null;
  if (!r || r.role === "owner") return null;
  const n = Number(r.daily_cap_usd);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const DEFAULT_CAP_DEPS: CapDeps = { capOf: readCap, spentToday: (a, acc, act) => memberSpendToday(a, acc, act) };

/** The one call a paid start makes (the header): null = go; else the refusal (402 the cap, 503 not checkable). */
export async function checkMemberCap(admin: SupabaseClient, who: CapWho, estUsd = 0, deps: CapDeps = DEFAULT_CAP_DEPS): Promise<CapRefusal | null> {
  if (who.role !== "manager" || !who.actorId || who.actorId === who.id) return null;
  let cap: number | null;
  let spent: number;
  try {
    cap = await deps.capOf(admin, who.id, who.actorId);
    if (cap === null) return null;
    spent = await deps.spentToday(admin, who.id, who.actorId);
  } catch (e) {
    console.error(`member cap: ${who.actorId} not checked (refused): ${e instanceof Error ? e.message : String(e)}`);
    return { status: 503, error: CAP_UNREAD };
  }
  const no = memberCapRefusal({ capUsd: cap, spentUsd: spent }, estUsd);
  return no ? { status: 402, error: no, code: MEMBER_CAP_CODE } : null;
}

/** The MCP's: the member's cap checked in the request's guard, before its own claim (the same object comes back). */
export function capGuard(guard: Guard, check: (estUsd: number) => Promise<CapRefusal | null>): Guard {
  const inner = guard.assertCanSpend.bind(guard);
  guard.assertCanSpend = async (estUsd, what) => {
    const no = await check(estUsd);
    if (no) throw new McpRefusal(`${no.error} Nothing was sent.`);
    return inner(estUsd, what);
  };
  return guard;
}

/** A manager seat's cap and what they started today (Settings › Account's Daily cap row — GET /api/account/profile):
 *  null for an owner, a personal account or a seat with no cap (nothing read for them). Throws on a read error. */
export async function capToday(admin: SupabaseClient, who: CapWho, deps: CapDeps = DEFAULT_CAP_DEPS): Promise<{ usd: number; spentUsd: number } | null> {
  if (who.role !== "manager" || !who.actorId || who.actorId === who.id) return null;
  const usd = await deps.capOf(admin, who.id, who.actorId);
  if (usd === null) return null;
  return { usd, spentUsd: await deps.spentToday(admin, who.id, who.actorId) };
}
