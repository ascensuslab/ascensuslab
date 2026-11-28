import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { ProviderKeyConfigError } from "@/lib/secretBox";
import { deleteConnection, getConnectionState } from "@/lib/trending/hubConnections";
import { hubAutoCookie } from "@/lib/trending/hubAuto";

// POST /api/agency/oauth/disconnect — Settings' "Disconnect" (docs/TRENDING.md "Trend Hub both ways"). Session auth; the
// cross-site rule applies. The CRM is asked to forget the refresh token (best effort), the row goes → { ok: true, removed,
// connection }. Edits go as the app again. The PERSON's connection (user.actorId).
// HA1 (2026-11-28): the answer sets rs_hub_auto=off for a year — the auto-link (src/lib/trending/hubAuto.ts) never relinks this
// browser on its own; Settings' "Connect my CRM account" still works and marks it connected again.
export async function POST() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const admin = createAdminClient();
    const removed = await deleteConnection(admin, user.actorId);
    if (removed) console.info(`trend hub: ${user.actorId} disconnected`);
    const res = NextResponse.json({ ok: true, removed, connection: await getConnectionState(admin, user.actorId) });
    res.cookies.set(hubAutoCookie("off"));
    return res;
  } catch (err) {
    return failed(err, err instanceof ProviderKeyConfigError ? 503 : 500);
  }
}
