import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { LinksNotSetUp, PathsNotSetUp } from "@/lib/wardrobeLinks";
import { AssignPartial, assignOnServer, readAssignBody } from "@/lib/wardrobeAssignServer";
import { assignDeps } from "@/lib/wardrobeAssignDeps";

// RD1p · Library › All outfits' Assign, PLANNED ON THE SERVER (2026-12-06, the audit: the page planned it from its
// 5-minute cached links and pairs; docs/LIBRARY.md "All outfits"). The logic: src/lib/wardrobeAssignServer.ts.
//   POST { item_ids: string[] (1…500), models: [{ character_id, clean_path? }] (1…50) }
//        → { n: { clean, raw, done, toDone, assigned, already }, changes: [{ id, character, from, to }], items: [{ id,
//          characters, paths }] } — `changes` is the exact before-state for Undo (POST /api/wardrobe/assign/undo).
// Any person of the account (added_by = the person). Service role, scoped by the account. 400 a bad body · 404 an id that
// is not the account's (nothing written) · 503 the links' table / path column missing · 500 on a database error (with
// `changes`: what was written before it, so Undo can still revert it).

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readAssignBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    const out = await assignOnServer(assignDeps(createAdminClient(), user.id, user.ownerIds, actorOf(user)), read.ok);
    if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    if (e instanceof AssignPartial) {
      console.error("[wardrobe/assign] a write failed:", e.message);
      return NextResponse.json({ error: "The assign stopped part-way.", changes: e.changes }, { status: 500 });
    }
    return failed(e);
  }
}
