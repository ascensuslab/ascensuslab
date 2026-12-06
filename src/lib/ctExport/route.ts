// CT1 (2026-12-05) — every /api/ct-export/* route's gate. SERVER-ONLY. A signed-in active person (requireActiveUser:
// the owner and the managers alike — the data is the ACCOUNT's, `user.id`) AND the agency gate (server.ts ctAccountGate:
// the agency's API configured on this deploy, as the Trending Hub's agency feed; never a person on a client domain) →
// else 403 { error: "not_connected" }. CT7c: when CT_EXPORT_ACCOUNT_IDS is set, the ACCOUNT (`user.id`) must be on it too
// (the owner-e-mail check is gone); no lookup, the same on every route.
// CT7: POST /api/ct-export (the send) and POST /api/ct-export/check (the dry check, not logged) share exportRoute.
import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser, type SessionUser } from "@/lib/apiRoute";
import { BRAND } from "@/lib/brand";
import { createAdminClient } from "@/lib/supabase/server";
import { readExportBody } from "@/lib/ctExport/model";
import { ctCaller } from "@/lib/ctExport/crm";
import { enqueueCtNativeExport } from "@/lib/ctExport/nativeDispatch";
import { byOfPerson, ctAccountGate, dbCt, exportOutputs } from "@/lib/ctExport/server";

export const notConnected = (): NextResponse => NextResponse.json({ error: "not_connected" }, { status: 403 });
export const badBody = (error: string): NextResponse => NextResponse.json({ error }, { status: 400 });

export async function requireCtUser(): Promise<{ user: SessionUser; refusal: null } | { user: null; refusal: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { user: null, refusal };
  if (!ctAccountGate(user, process.env, BRAND.clientEmailDomain)) return { user: null, refusal: notConnected() };
  return { user, refusal: null };
}

/** the send (`dry` false: the body's own `dry` is honoured, for an older page) or the dry check (`dry` true, always) */
export async function exportRoute(req: NextRequest, dry: boolean): Promise<NextResponse> {
  const { user, refusal } = await requireCtUser();
  if (!user) return refusal;
  const b = readExportBody(await req.json().catch(() => null));
  if ("error" in b) return badBody(b.error);
  try {
    const items = await exportOutputs(dbCt(createAdminClient()), ctCaller(), user.id, b.ok.items, {
      characterId: b.ok.character_id,
      by: byOfPerson(user.actorName, user.email),
      dry: dry || !!b.ok.dry,
      nativeExport: b.ok.native_export,
      enqueueNativeExport: enqueueCtNativeExport,
      ...(b.ok.replace ? { replace: true } : {}),
    });
    return NextResponse.json({ items });
  } catch (err) {
    return failed(err);
  }
}
