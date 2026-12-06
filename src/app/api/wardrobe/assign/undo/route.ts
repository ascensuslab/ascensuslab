import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { LinksNotSetUp, PathsNotSetUp } from "@/lib/wardrobeLinks";
import { readUndoBody, undoAssignOnServer } from "@/lib/wardrobeAssignServer";
import { assignDeps } from "@/lib/wardrobeAssignDeps";

// RD1p · the Undo of Library › All outfits' Assign — COMPARE-AND-SET (2026-12-06, the audit). The logic:
// src/lib/wardrobeAssignServer.ts undoAssignOnServer → wardrobeLinks.ts casRevertLinks.
//   POST { changes: [{ id, character, from, to }] } (the assign's answer, as it came)
//        → { reverted, skipped, items: [{ id, characters, paths }] }
// Each (picture, model) link goes back to `from` (null: removed) ONLY where it still sits at `to`; a link changed since the
// assign is left as it is and counted in `skipped`. A removed link is NOT kept in the Trash (an Undo is no unlink).
// Any person of the account. Service role, scoped by the account. 400 a bad body · 503 the path column missing · 500.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readUndoBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    return NextResponse.json(await undoAssignOnServer(assignDeps(createAdminClient(), user.id, user.ownerIds, actorOf(user)), read.ok));
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
