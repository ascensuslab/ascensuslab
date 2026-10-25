import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { AtlasKeyConfigError, getAtlasKeyBalances } from "@/lib/atlasKeyStore";

// Each of the caller's Atlas keys' remaining balance (Costs › Keys, 2026-09-26 — Daniel: "just
// convenient"; docs/ATLAS_KEYS.md "As built").
//
//   GET → { balances: [{ id, ok: true, balance, cash?, bonus?, frozen?, currency? }
//                      | { id, ok: false, error }] }
//
// Own keys only (user_id), undeleted, decrypted here and sent to Atlas's GET /public/v1/balance
// (free) in parallel. The answer carries ids and numbers only — never a key. Nothing is cached:
// the client decides when to re-read (on mount, on ↻). The core is getAtlasKeyBalances
// (atlasKeyStore.ts, extracted 2026-10-03 — the MCP's list_atlas_keys reads the same figures).

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const balances = await getAtlasKeyBalances(createAdminClient(), user.id);
    return NextResponse.json({ balances }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // a missing ATLAS_KEY_SECRET is a half-configured deploy (503); a store read error is a 500
    return failed(err, err instanceof AtlasKeyConfigError ? 503 : 500);
  }
}
