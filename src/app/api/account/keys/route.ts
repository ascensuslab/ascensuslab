import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage, failed, requireActiveUser } from "@/lib/apiRoute";
import {
  ProviderKeyConfigError,
  ProviderKeyInputError,
  activateProviderKey,
  addProviderKey,
  getProviderKeyStates,
  renameProviderKey,
  setProviderKeyExtra,
  softDeleteProviderKey,
} from "@/lib/providerKeyStore";
import { PROVIDER_IDS, providerOf, type ProviderId } from "@/lib/providers";
import { TEAM_COPY, isMemberActor } from "@/lib/team";

// The user's provider keys — Atlas Cloud · OpenRouter · RunPod (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md; Daniel: "any
// user can add their own keys"; no app key). One store (src/lib/providerKeyStore.ts), one row per key, one ACTIVE key per
// provider. A full key goes IN here exactly once (POST, checked with its provider, stored encrypted) and never comes back
// out: every answer carries names + last four (+ a RunPod key's endpoint ids, never secret).
//
//   GET                                                   → the states { atlas, openrouter, runpod } (KeyState each)
//   POST   { provider, key, name?, activate?, extra? }    → add a key; a provider's first (or activate: true) is active.
//                                                           RunPod: extra { endpoints: { "<worker id>": "<endpoint id>" } }
//                                                           (required — checked with RunPod's /health on that endpoint)
//   PATCH  { provider, id, name?, active?: true, extra? } → rename / make it the provider's active key / new endpoints
//   DELETE { provider, id }                               → soft delete (name + last4 kept for attribution); deleting the
//                                                           active key activates the provider's newest remaining one
// Every write answers the full states (POST adds `added`), so the shell replaces its copy in one step. The Atlas-only
// alias /api/account/atlas-key is gone (PK1 F, 2026-10-30).
// TM1 (2026-11-04 — docs/TEAM.md): the keys are the ACCOUNT's (user.id) and the OWNER's to manage — POST / PATCH / DELETE
// answer a MEMBER 403 { error: "Only the owner manages the account's keys." } before anything is read; GET stays for everyone
// (the shell shows the active key; a member's paid runs bill it).

/** The store's refusals → 400 / 404 with its words; a missing ATLAS_KEY_SECRET → 503; else 500. */
function refusal(err: unknown): NextResponse {
  if (err instanceof ProviderKeyInputError) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof ProviderKeyConfigError) return failed(err, 503);
  const msg = errorMessage(err);
  const hint = /provider_keys/.test(msg) || /relation .* does not exist|column .* does not exist/i.test(msg)
    ? " — run supabase/phase-bs-provider-keys.sql first"
    : "";
  return failed(msg + hint);
}

/** TM1: a member's write → 403 in words (the owner manages the keys) */
const ownerOnly = () => NextResponse.json({ error: TEAM_COPY.keysOwnerOnly }, { status: 403 });

type Obj = Record<string, unknown>;
const readBody = async (req: NextRequest): Promise<Obj> => {
  const raw: unknown = await req.json().catch(() => null);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Obj) : {};
};
const WHICH_PROVIDER = `which provider? (${PROVIDER_IDS.join(" · ")})`;
const providerIn = (body: Obj): ProviderId | null => providerOf(body.provider);

export async function GET() {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    return NextResponse.json(await getProviderKeyStates(createAdminClient(), user.id), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return refusal(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    if (isMemberActor(user)) return ownerOnly();
    const body = await readBody(req);
    const provider = providerIn(body);
    if (!provider) return NextResponse.json({ error: WHICH_PROVIDER }, { status: 400 });
    const key = typeof body.key === "string" ? body.key : "";
    const db = createAdminClient();
    const added = await addProviderKey(db, user.id, provider, { key, name: body.name, activate: body.activate === true, extra: body.extra });
    return NextResponse.json({ ...(await getProviderKeyStates(db, user.id)), added: { provider, id: added.id, name: added.name, last4: added.last4 } });
  } catch (err) {
    return refusal(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    if (isMemberActor(user)) return ownerOnly();
    const body = await readBody(req);
    const provider = providerIn(body);
    if (!provider) return NextResponse.json({ error: WHICH_PROVIDER }, { status: 400 });
    const id = typeof body.id === "string" ? body.id : "";
    const rename = body.name !== undefined;
    const activate = body.active === true;
    const extra = body.extra !== undefined;
    if (!id) return NextResponse.json({ error: "which key? (id)" }, { status: 400 });
    if (!rename && !activate && !extra) return NextResponse.json({ error: "nothing to change (name, active: true or extra)" }, { status: 400 });
    const db = createAdminClient();
    if (extra) await setProviderKeyExtra(db, user.id, provider, id, body.extra);
    if (rename) await renameProviderKey(db, user.id, provider, id, body.name);
    if (activate) await activateProviderKey(db, user.id, provider, id);
    return NextResponse.json(await getProviderKeyStates(db, user.id));
  } catch (err) {
    return refusal(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal: refused } = await requireActiveUser();
    if (!user) return refused;
    if (isMemberActor(user)) return ownerOnly();
    const body = await readBody(req);
    const provider = providerIn(body);
    if (!provider) return NextResponse.json({ error: WHICH_PROVIDER }, { status: 400 });
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "which key? (id)" }, { status: 400 });
    const db = createAdminClient();
    await softDeleteProviderKey(db, user.id, provider, id);
    return NextResponse.json(await getProviderKeyStates(db, user.id));
  } catch (err) {
    return refusal(err);
  }
}
