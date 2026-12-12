import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { UPDATES_WORDS, checkModels, startSync } from "@/lib/models/updates";
import { agencyOwner } from "@/lib/voice/ownerGate";

// Models — new models from the providers (MU1, 2026-12-11; src/lib/models/updates.ts). Session auth.
//   GET  → ModelsCheck: the two public lists vs this deploy's catalogs + the last sync run (free, read-only; everyone)
//   POST → { ok: true } — starts the sync Action (the agency's owners only — a live owner seat on the agency's team
//           account, voice/ownerGate.ts agencyOwner; every solo account is its own "owner", so the session's role is not
//           the gate (wave 4 A2). 403 otherwise, 503 no GitHub key or the last run unreadable, 409 one is running)
// Never cached; nothing paid either way.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return NextResponse.json(await checkModels(), { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function POST() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    if (!(await agencyOwner(user.actorId, { fresh: true }))) return NextResponse.json({ ok: false, error: UPDATES_WORDS.ownerOnly }, { status: 403, headers: NO_STORE });
    const r = await startSync();
    return r.ok ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ ok: false, error: r.error }, { status: r.status, headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
