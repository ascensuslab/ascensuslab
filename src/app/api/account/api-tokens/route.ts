import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage, failed, requireActiveUser } from "@/lib/apiRoute";
import {
  ApiTokenInputError,
  ApiTokensNotSetUp,
  createToken,
  listTokens,
  revokeToken,
  rotateToken,
  updateToken,
  type TokenView,
} from "@/lib/mcp/auth";
import { countInFlight, spendTodayByToken } from "@/lib/mcp/guard";

// The user's MCP API tokens — the Claude connector box on Costs (/credits#connect —
// src/components/costs/ConnectPanel.tsx since R2, 2026-10-17; before, the Agent tab's Connect panel; 2026-10-02,
// opus5-changes/2026-10-02-mcp/PLAN.md; table supabase/phase-ak-api-tokens.sql). The raw token comes OUT
// exactly once — in a POST answer — and is never stored (sha256 + a hint "rs_8f3k…q2Lw") or logged.
//
//   GET                                                  → { tokens, inFlight }
//   POST   { name?, daily_usd_cap?, max_in_flight? }     → { token: "rs_…" (once), id, tokens, inFlight }
//          defaults: "Agent", $2 a day, 1 in flight, on
//   POST   { replace: id }                               → "New token": the same, with the old one's name /
//          cap / in flight / switch, then the old one revoked (+ oldRevoked: false if that failed)
//   PATCH  { id, name?, daily_usd_cap?, max_in_flight?, paused? } → { tokens, inFlight }
//   DELETE { id }                                        → revoke (revoked_at = now) → { tokens, inFlight }
// tokens = the live ones, oldest first: { id, name, hint, createdAt, lastUsedAt, dailyUsdCap, maxInFlight,
//   paused, spentTodayUsd } (spent = the guard's sum for that token since 00:00 UTC); inFlight = the account's
//   pending / processing rows of the last 24 h (what the guard counts).
// The table missing → the writes 503 "… run supabase/phase-ak-api-tokens.sql first" (GET: 200 + notSetUp, the
// same words — the page reads it on every visit); a bad body → 400 with the words why; not a live token → 404.

function refusal(err: unknown): NextResponse {
  if (err instanceof ApiTokenInputError) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof ApiTokensNotSetUp) return NextResponse.json({ error: err.message }, { status: 503 });
  return failed(errorMessage(err));
}

type Obj = Record<string, unknown>;
const readBody = async (req: NextRequest): Promise<Obj> => {
  const raw: unknown = await req.json().catch(() => null);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Obj) : {};
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a token id from the body, or "" (a malformed one would be a Postgres cast error, not a 400) */
const idOf = (v: unknown) => (typeof v === "string" && UUID_RE.test(v) ? v : "");

// TM1 (2026-11-04 — docs/TEAM.md): a token is a PERSON's (api_tokens.user_id = user.actorId — each person's own connector);
// what its jobs spent and the jobs in flight are the ACCOUNT's rows (user.id — every row's user_id).
async function state(db: SupabaseClient, user: { id: string; actorId: string }): Promise<{ tokens: TokenView[]; inFlight: number }> {
  const [tokens, spent, inFlight] = await Promise.all([listTokens(user.actorId, db), spendTodayByToken(db, user.id), countInFlight(db, user.id)]);
  return { tokens: tokens.map((t) => ({ ...t, spentTodayUsd: spent.get(t.id) ?? 0 })), inFlight };
}

export async function GET() {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    return NextResponse.json(await state(createAdminClient(), user));
  } catch (err) {
    // the read the connector box makes on every visit to Costs: the table missing is a state, not a failure — 200 with
    // the words (no console error on the page until the SQL is run); the writes answer 503
    if (err instanceof ApiTokensNotSetUp) return NextResponse.json({ tokens: [], inFlight: 0, notSetUp: err.message });
    return refusal(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    const body = await readBody(req);
    const db = createAdminClient();
    let raw: string;
    let id: string;
    let extra: Obj = {};
    if (body.replace !== undefined) {
      const oldId = idOf(body.replace);
      if (!oldId) return NextResponse.json({ error: "which token to replace? (replace: id)" }, { status: 400 });
      const r = await rotateToken(user.actorId, oldId, db);
      ({ raw } = r);
      id = r.token.id;
      if (!r.oldRevoked) extra = { oldRevoked: false };
    } else {
      const r = await createToken(user.actorId, body.name, { dailyUsdCap: body.daily_usd_cap, maxInFlight: body.max_in_flight }, db);
      ({ raw } = r);
      id = r.token.id;
    }
    const res = NextResponse.json({ token: raw, id, ...extra, ...(await state(db, user)) });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    return refusal(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    const body = await readBody(req);
    const id = idOf(body.id);
    if (!id) return NextResponse.json({ error: "which token? (id)" }, { status: 400 });
    const db = createAdminClient();
    await updateToken(
      user.actorId,
      id,
      { name: body.name, dailyUsdCap: body.daily_usd_cap, maxInFlight: body.max_in_flight, paused: body.paused },
      db,
    );
    return NextResponse.json(await state(db, user));
  } catch (err) {
    return refusal(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    const body = await readBody(req);
    const id = idOf(body.id);
    if (!id) return NextResponse.json({ error: "which token? (id)" }, { status: 400 });
    const db = createAdminClient();
    if (!(await revokeToken(user.actorId, id, db))) return NextResponse.json({ error: "no such live token" }, { status: 404 });
    return NextResponse.json(await state(db, user));
  } catch (err) {
    return refusal(err);
  }
}
