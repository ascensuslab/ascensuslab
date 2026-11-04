import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { getConnectionState } from "@/lib/trending/hubConnections";

// GET /api/agency/connection — the person's Trend Hub connection for Costs' box (TH2, 2026-11-01 — docs/TRENDING.md
// "Trend Hub both ways (TH2)"): { state: "none" | "connected" | "revoked", configured, connected_at?, last_used_at?, scope?,
// revoked_at?, last_error?, notSetUp? } — never a token or a ciphertext. Session auth. TM1: a connection is the PERSON's
// (user.actorId — each member connects their own CRM account), never the account's.
export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const st = await getConnectionState(createAdminClient(), user.actorId);
    return NextResponse.json(st, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return failed(err);
  }
}
