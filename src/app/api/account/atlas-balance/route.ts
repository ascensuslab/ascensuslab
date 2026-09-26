import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { getAtlasBalance } from "@/lib/atlas";
import { AtlasKeyConfigError, listAtlasKeySecrets } from "@/lib/atlasKeyStore";
import type { KeyBalance } from "@/lib/atlasKeys";

// Each of the caller's Atlas keys' remaining balance (Costs › Keys, 2026-09-26 — Daniel: "just
// convenient"; docs/ATLAS_KEYS.md "As built").
//
//   GET → { balances: [{ id, ok: true, balance, cash?, bonus?, frozen?, currency? }
//                      | { id, ok: false, error }] }
//
// Own keys only (user_id), undeleted, decrypted here and sent to Atlas's GET /public/v1/balance
// (free) in parallel. The answer carries ids and numbers only — never a key. Nothing is cached:
// the client decides when to re-read (on mount, on ↻).

export async function GET() {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const keys = await listAtlasKeySecrets(createAdminClient(), user.id);
    const settled = await Promise.allSettled(
      keys.map(({ key }) =>
        key ? getAtlasBalance(key) : Promise.resolve({ ok: false as const, error: "key unreadable on this server — paste it again", status: 0 }),
      ),
    );
    const balances: KeyBalance[] = settled.map((s, i): KeyBalance => {
      const id = keys[i].id;
      if (s.status === "rejected") return { id, ok: false, error: "balance check failed" };
      const b = s.value;
      if (!b.ok) return { id, ok: false, error: b.error };
      return { id, ok: true, balance: b.balance, cash: b.cash, bonus: b.bonus, frozen: b.frozen, currency: b.currency };
    });
    return NextResponse.json({ balances }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // a missing ATLAS_KEY_SECRET is a half-configured deploy (503); a store read error is a 500
    return failed(err, err instanceof AtlasKeyConfigError ? 503 : 500);
  }
}
