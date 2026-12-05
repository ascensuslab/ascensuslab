// CT1 (2026-12-05) — every /api/ct-export/* route's gate. SERVER-ONLY. A signed-in active person (requireActiveUser:
// the owner and the managers alike — the data is the ACCOUNT's, `user.id`) AND ctAllowed (server.ts: the agency's API
// configured on this deploy, as the Trending Hub's agency feed; never a client account) → else 403 { error: "not_connected" }.
import { NextResponse } from "next/server";
import { requireActiveUser, type SessionUser } from "@/lib/apiRoute";
import { BRAND } from "@/lib/brand";
import { ctAllowed } from "@/lib/ctExport/server";

export const notConnected = (): NextResponse => NextResponse.json({ error: "not_connected" }, { status: 403 });
export const badBody = (error: string): NextResponse => NextResponse.json({ error }, { status: 400 });

export async function requireCtUser(): Promise<{ user: SessionUser; refusal: null } | { user: null; refusal: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { user: null, refusal };
  if (!ctAllowed(user.email, process.env, BRAND.clientEmailDomain)) return { user: null, refusal: notConnected() };
  return { user, refusal: null };
}
