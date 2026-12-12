// RV1a (2026-12-05, docs/VOICE.md): every /api/voice/* route's gate — SERVER ONLY. A signed-in active user
// (requireActiveUser) AND the RV gate (ownerGate.ts: RV_PREVIEW_EMAILS or an agency owner, never a client account). Off the gate → the same 404
// `{ error: "not_found" }` a missing route would answer, so nothing tells the feature exists.
import { NextResponse } from "next/server";
import { requireActiveUser, type SessionUser } from "@/lib/apiRoute";
import { rvAllowedFor } from "@/lib/voice/ownerGate";

export const notFound = (): NextResponse => NextResponse.json({ error: "not_found" }, { status: 404 });

export async function requireVoiceUser(): Promise<{ user: SessionUser; refusal: null } | { user: null; refusal: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { user: null, refusal };
  if (!(await rvAllowedFor(user.email, user.actorId))) return { user: null, refusal: notFound() };
  return { user, refusal: null };
}
