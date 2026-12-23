import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/apiRoute";
import { API_TOKENS_MIGRATION, checkToken, type TokenCheck, type TokenRefusal } from "@/lib/mcp/auth";
import { COSTS_TOKEN_NAME, isCostsTokenName } from "@/lib/mcp/machineKey";
import { OWNER_IDS_UNREAD, OwnerIdsUnread } from "@/lib/storageOwners";
import { COSTS_TZ, characterCostsOf, readCostsRange } from "@/lib/costs/characterCosts";

// CC1 (2026-12-23, Adam): what each character's generations cost, by month — a MACHINE route (no session), READ ONLY, for the
// agency's CRM. What counts and how: src/lib/costs/characterCosts.ts; the doc: docs/changes/2026-12-23-character-costs-cc1.md.
//   GET ?from=YYYY-MM&to=YYYY-MM (both included, ≤ 24 months)
//       Authorization: Bearer rs_<32> — the api_tokens row named EXACTLY machineKey.COSTS_TOKEN_NAME, an owner's, switched on.
//       Any other token is refused here, and that one is refused by the MCP and the raw-outfit intake.
//     → 200 { ok: true, currency: "USD", timezone, from, to, at,
//             months: { "YYYY-MM": { total_usd, characters: [{ id, name, usd, generations }], unassigned: { usd, generations }, unpriced } } }
//   Errors: { ok: false, error, code } — 401 bad_token · 403 account_inactive / wrong_key / key_off / owners_only ·
//   400 bad_range · 503 not_set_up · 500 server_error (never a partial total).
// It never stamps api_tokens.last_used_at (the "Claude connected" badge reads it), as the raw-outfit intake.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const no = (status: number, code: string, error: string) => NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });

const BAD_TOKEN = { status: 401, code: "bad_token", error: "unknown or revoked token" };
const REFUSED: Record<TokenRefusal, { status: number; code: string; error: string }> = {
  malformed: BAD_TOKEN,
  unknown: BAD_TOKEN,
  revoked: BAD_TOKEN,
  inactive: { status: 403, code: "account_inactive", error: "account deactivated" },
  "not-set-up": { status: 503, code: "not_set_up", error: API_TOKENS_MIGRATION },
};

const bearerOf = (req: NextRequest): string => /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";

export async function GET(req: NextRequest) {
  const db = createAdminClient();
  let check: TokenCheck;
  try {
    check = await checkToken(bearerOf(req), db);
  } catch (err) {
    if (err instanceof OwnerIdsUnread) return no(503, "not_set_up", OWNER_IDS_UNREAD);
    console.error(`character-costs: the token could not be checked: ${errorMessage(err)}`);
    return no(500, "server_error", "the token could not be checked — try again");
  }
  if (!check.ok) {
    const r = REFUSED[check.reason];
    return no(r.status, r.code, r.error);
  }
  const t = check.token;
  if (!isCostsTokenName(t.tokenName)) return no(403, "wrong_key", `this key cannot read the costs — the one named "${COSTS_TOKEN_NAME}" does`);
  if (t.role !== "owner") return no(403, "owners_only", "only an owner's key reads the costs");
  if (t.paused) return no(403, "key_off", "this key is switched off");

  const range = readCostsRange(req.nextUrl.searchParams);
  if ("error" in range) return no(400, "bad_range", range.error);
  try {
    const months = await characterCostsOf(db, t.userId, range.months);
    return NextResponse.json({ ok: true, currency: "USD", timezone: COSTS_TZ, from: range.months[0], to: range.months[range.months.length - 1], at: new Date().toISOString(), months }, { headers: NO_STORE });
  } catch (err) {
    console.error(`character-costs: the read failed (token ${t.tokenId}): ${errorMessage(err)}`);
    return no(500, "server_error", "the costs could not be read — try again");
  }
}
