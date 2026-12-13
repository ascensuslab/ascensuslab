import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser, type SessionUser } from "@/lib/apiRoute";
import { readUuid } from "@/lib/charactersServer";
import { actorOf } from "@/lib/team";
import { checkCard } from "@/lib/sheetBuilder/plan";
import {
  SheetRefusal, acceptStep, markPending, mirrorStep, prepareStep, readSheet, rejectStep, saveCard, settleStep, sheetAllowedFor,
} from "@/lib/sheetBuilder/server";

// SB1 (2026-12-13, Adam — OWNER ONLY, local branch feat/sheet-builder): the Sheet builder of a character's page
// (src/lib/sheetBuilder/). Every method is gated HERE, on the server: a signed-in active user (requireActiveUser) AND
// sheetAllowedFor — on the builder's list (gate.ts), an owner seat on the agency's team account, not viewing the site as
// a manager. Anyone else gets the 404 a missing route answers ({ error: "not_found" }), so nothing says it exists.
//   GET    ?characterId → { state: { card, candidates } }
//   PATCH  { characterId, card: { face, look } } → { state }                      her identity card
//   POST   { characterId, op, step, runId? } → op:
//            prepare → { body, estimate: { model, inputs }, prompt, images }       nothing run, nothing written
//            pending { runId } → { state }      the run the owner just started (its id from prepare's body)
//            settle → { state }                 the run read back (made / failed / still making)
//            mirror → { state }                 the free mirror of the validated twin, as the candidate
//            accept → { state, replaced, placed }   the slot replace (the old picture → the Trash)
//            reject → { state }
// The Generate itself goes through POST /api/workflows/run-definition (the existing runner) with prepare's body, after
// the price from POST /api/models/estimate — one press of the owner's each time; nothing here spends.

const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404 });
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the signed-in person on the builder's gate, else the refusal (401 / 403 / the 404) */
async function gate(): Promise<{ user: SessionUser; refusal: null } | { user: null; refusal: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { user: null, refusal };
  if (!(await sheetAllowedFor(user.email, user.actorId))) return { user: null, refusal: notFound() };
  return { user, refusal: null };
}

function refused(e: unknown): NextResponse {
  if (e instanceof SheetRefusal) return e.status === 404 ? NextResponse.json({ error: "character not found" }, { status: 404 }) : bad(e.message, e.status);
  return failed(e);
}

export async function GET(req: NextRequest) {
  const { user, refusal } = await gate();
  if (!user) return refusal;
  const characterId = readUuid(req.nextUrl.searchParams.get("characterId"));
  if (!characterId) return NextResponse.json({ error: "character not found" }, { status: 404 });
  try {
    const state = await readSheet(createAdminClient(), user.id, characterId);
    if (!state) return NextResponse.json({ error: "character not found" }, { status: 404 });
    return NextResponse.json({ state }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return refused(e);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await gate();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("Send { characterId, card }.");
  const characterId = readUuid(body.characterId);
  if (!characterId) return NextResponse.json({ error: "character not found" }, { status: 404 });
  const card = checkCard(body.card);
  if (!card.ok) return bad(card.error);
  try {
    return NextResponse.json({ state: await saveCard(createAdminClient(), user.id, characterId, card.card) });
  } catch (e) {
    return refused(e);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await gate();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("Send { characterId, op, step }.");
  const characterId = readUuid(body.characterId);
  if (!characterId) return NextResponse.json({ error: "character not found" }, { status: 404 });
  const admin = createAdminClient();
  try {
    switch (body.op) {
      case "prepare":
        return NextResponse.json(await prepareStep(admin, user.id, characterId, body.step));
      case "pending":
        return NextResponse.json({ state: await markPending(admin, user.id, characterId, body.step, body.runId) });
      case "settle":
        return NextResponse.json({ state: await settleStep(admin, user.id, user.ownerIds, characterId, body.step) });
      case "mirror":
        return NextResponse.json({ state: await mirrorStep(admin, user.id, characterId, body.step) });
      case "accept":
        return NextResponse.json(await acceptStep(admin, { id: user.id, ownerIds: user.ownerIds, addedBy: actorOf(user) }, characterId, body.step));
      case "reject":
        return NextResponse.json({ state: await rejectStep(admin, user.id, characterId, body.step) });
      default:
        return bad("op must be prepare, pending, settle, mirror, accept or reject.");
    }
  } catch (e) {
    return refused(e);
  }
}
