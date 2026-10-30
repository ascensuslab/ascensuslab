import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { ProviderKeyConfigError, getProviderKeyBalances } from "@/lib/providerKeyStore";
import { PROVIDER_IDS, providerOf } from "@/lib/providers";

// Each of the caller's keys of one provider and what is left on it (Costs › Keys — PK1, 2026-10-30, docs/PROVIDER_KEYS.md).
//
//   GET ?provider=atlas      → { provider, balances: [{ id, ok: true, balance, cash?, bonus?, frozen?, currency? } | { id, ok: false, error }] }
//   GET ?provider=openrouter → { provider, balances: [{ id, ok: true, usage, limit, remaining } | { id, ok: false, error }] }
//                              (limit / remaining null = the key has no cap → "$y used")
//   GET ?provider=runpod     → { provider, balances: [] } (RunPod has no balance read)
//
// Own keys only, undeleted, decrypted here and sent to the provider's free read in parallel. The answer carries ids and
// numbers only — never a key. Nothing is cached: the client decides when to re-read. The Atlas-only alias
// /api/account/atlas-balance is gone (PK1 F, 2026-10-30).

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const provider = providerOf(req.nextUrl.searchParams.get("provider"));
    if (!provider) return NextResponse.json({ error: `which provider? (${PROVIDER_IDS.join(" · ")})` }, { status: 400 });
    const balances = await getProviderKeyBalances(createAdminClient(), user.id, provider);
    return NextResponse.json({ provider, balances }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // a missing ATLAS_KEY_SECRET is a half-configured deploy (503); a store read error is a 500
    return failed(err, err instanceof ProviderKeyConfigError ? 503 : 500);
  }
}
