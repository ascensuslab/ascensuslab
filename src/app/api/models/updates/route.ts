import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { UPDATES_WORDS, checkModels, startSync } from "@/lib/models/updates";

// Models — new models from the providers (MU1, 2026-12-11; src/lib/models/updates.ts). Session auth.
//   GET  → ModelsCheck: the two public lists vs this deploy's catalogs + the last sync run (free, read-only; everyone)
//   POST → { ok: true } — starts the sync Action (an owner only; 403 otherwise, 503 no GitHub key, 409 one is running)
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
    if (user.role !== "owner") return NextResponse.json({ ok: false, error: UPDATES_WORDS.ownerOnly }, { status: 403, headers: NO_STORE });
    const r = await startSync();
    return r.ok ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ ok: false, error: r.error }, { status: r.status, headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}
