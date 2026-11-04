import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { ProviderKeyConfigError } from "@/lib/secretBox";
import { deleteConnection, getConnectionState } from "@/lib/trending/hubConnections";

// POST /api/agency/oauth/disconnect — Costs' "Disconnect" (TH2, 2026-11-01 — docs/TRENDING.md "Trend Hub both ways (TH2)").
// Session auth; the middleware's cross-site rule applies (a write). The CRM is asked to forget the refresh token (best
// effort), the row goes → { ok: true, removed, connection } (the box's new state). Edits go as the app again. TM1: the
// PERSON's connection (user.actorId).
export async function POST() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const admin = createAdminClient();
    const removed = await deleteConnection(admin, user.actorId);
    if (removed) console.info(`trend hub: ${user.actorId} disconnected`);
    return NextResponse.json({ ok: true, removed, connection: await getConnectionState(admin, user.actorId) });
  } catch (err) {
    return failed(err, err instanceof ProviderKeyConfigError ? 503 : 500);
  }
}
