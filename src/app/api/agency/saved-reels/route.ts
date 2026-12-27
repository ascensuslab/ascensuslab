import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/apiRoute";
import { API_TOKENS_MIGRATION, checkToken, type TokenCheck, type TokenRefusal } from "@/lib/mcp/auth";
import { SAVED_TOKEN_NAME, isSavedTokenName } from "@/lib/mcp/machineKey";
import { OWNER_IDS_UNREAD, OwnerIdsUnread } from "@/lib/storageOwners";
import { savedReelsOf } from "@/lib/saved/savedReels";
import { dbSaved } from "@/lib/saved/store";

// SR1 (2026-12-27, Adam): how many reels each character has left to remake in Saved — a MACHINE route (no session), READ
// ONLY, for the agency's CRM ("Daily videos"). What counts: src/lib/saved/savedReels.ts; the doc:
// docs/changes/2026-12-27-saved-reels-sr1.md. Its key, its refusals: agency/character-costs' (CC1), under its own name.
//   GET  Authorization: Bearer rs_<32> — the api_tokens row named EXACTLY machineKey.SAVED_TOKEN_NAME, an owner's, switched on.
//     → 200 { ok: true, at, characters: [{ id, name, total, left, added_7d, last_at, last_by }] }
//   Errors: { ok: false, error, code } — 401 bad_token · 403 account_inactive / wrong_key / key_off / owners_only ·
//   503 not_set_up · 500 server_error (never a partial count).
// It never stamps api_tokens.last_used_at (the "Claude connected" badge reads it).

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
    console.error(`saved-reels: the token could not be checked: ${errorMessage(err)}`);
    return no(500, "server_error", "the token could not be checked — try again");
  }
  if (!check.ok) {
    const r = REFUSED[check.reason];
    return no(r.status, r.code, r.error);
  }
  const t = check.token;
  if (!isSavedTokenName(t.tokenName)) return no(403, "wrong_key", `this key cannot read Saved — the one named "${SAVED_TOKEN_NAME}" does`);
  if (t.role !== "owner") return no(403, "owners_only", "only an owner's key reads Saved");
  if (t.paused) return no(403, "key_off", "this key is switched off");

  try {
    const characters = await savedReelsOf(db, t.userId, dbSaved(db, { columns: true }));
    return NextResponse.json({ ok: true, at: new Date().toISOString(), characters }, { headers: NO_STORE });
  } catch (err) {
    console.error(`saved-reels: the read failed (token ${t.tokenId}): ${errorMessage(err)}`);
    return no(500, "server_error", "Saved could not be read — try again");
  }
}
