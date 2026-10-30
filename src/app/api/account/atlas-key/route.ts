import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage, failed, requireActiveUser } from "@/lib/apiRoute";
import {
  AtlasKeyConfigError,
  AtlasKeyInputError,
  activateAtlasKey,
  addAtlasKey,
  getAtlasKeyState,
  renameAtlasKey,
  softDeleteAtlasKey,
} from "@/lib/atlasKeyStore";

// The user's Atlas keys (Phase Z3 BYOK; several named keys, one active, since 2026-09-26 —
// docs/ATLAS_KEYS.md). A full key goes IN here exactly once (POST, validated against Atlas,
// stored encrypted) and never comes back out: every answer carries names + last four only.
// Moved from /api/carousels/key on 2026-09-26.
//
//   GET                              → the key state (below)
//   POST   { key, name?, activate? } → add a key; the first one (or activate: true) becomes active
//   PATCH  { id, name?, active?: true } → rename and/or make it the active key
//   DELETE { id }                    → soft delete (name + last4 kept for attribution); deleting
//                                      the active key activates the newest remaining one
// Every write answers with the new key state, so the shell replaces its copy in one step.
// The key state: { active: {id,name,last4} | null, keys: [{id,name,last4,active,createdAt}],
//   deleted: [{id,name,last4,deletedAt}], set, last4 } — `set` / `last4` are the pre-2026-09-26
//   fields, derived from `active` (the Studio / Bulk gating still reads them).
// A body-less DELETE (the old single-key dialog) is gone: the dialog was migrated with this
// route (2026-09-26), so DELETE without an id is a 400.

/** The store's refusals → 400/404 with its words; a missing secret → 503; else 500. */
function refusal(err: unknown): NextResponse {
  if (err instanceof AtlasKeyInputError) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof AtlasKeyConfigError) return failed(err, 503);
  const msg = errorMessage(err);
  // the table not migrated yet reads as a store failure — say which SQL to run (PK1: the store reads provider_keys)
  const hint = /atlas_keys|provider_keys/.test(msg) || /relation .* does not exist|column .* does not exist/i.test(msg)
    ? " — run supabase/phase-bs-provider-keys.sql first"
    : "";
  return failed(msg + hint);
}

type Obj = Record<string, unknown>;
const readBody = async (req: NextRequest): Promise<Obj> => {
  const raw: unknown = await req.json().catch(() => null);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Obj) : {};
};

export async function GET() {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    return NextResponse.json(await getAtlasKeyState(createAdminClient(), user.id));
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    const body = await readBody(req);
    const key = typeof body.key === "string" ? body.key : "";
    const db = createAdminClient();
    const added = await addAtlasKey(db, user.id, { key, name: body.name, activate: body.activate === true });
    return NextResponse.json({ ...(await getAtlasKeyState(db, user.id)), added: { id: added.id, name: added.name, last4: added.last4 } });
  } catch (err) {
    return refusal(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    const body = await readBody(req);
    const id = typeof body.id === "string" ? body.id : "";
    const rename = body.name !== undefined;
    const activate = body.active === true;
    if (!id) return NextResponse.json({ error: "which key? (id)" }, { status: 400 });
    if (!rename && !activate) return NextResponse.json({ error: "nothing to change (name or active: true)" }, { status: 400 });
    const db = createAdminClient();
    if (rename) await renameAtlasKey(db, user.id, id, body.name);
    if (activate) await activateAtlasKey(db, user.id, id);
    return NextResponse.json(await getAtlasKeyState(db, user.id));
  } catch (err) {
    return refusal(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    const body = await readBody(req);
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "which key? (id)" }, { status: 400 });
    const db = createAdminClient();
    await softDeleteAtlasKey(db, user.id, id);
    return NextResponse.json(await getAtlasKeyState(db, user.id));
  } catch (err) {
    return refusal(err);
  }
}
