import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { LinksNotSetUp, PathsNotSetUp, readLinkBody, writeCharacterLinks } from "@/lib/wardrobeLinks";

// The Library's character folders (LB3, 2026-11-05 — docs/LIBRARY.md "The tree, the characters' folders and the links (LB3)"):
// link pictures to one of the account's characters, or unlink them. The pictures never change (no path, no kind): a link is a
// wardrobe_character_items row beside the picture (src/lib/wardrobeLinks.ts; supabase/phase-ca-library-character-links.sql).
//   POST { item_ids: string[] (1…500), character_id, on: boolean } → { items: [{ id, characters }] }
//        on → linked (a link already there is kept), off → unlinked; the answer = every asked picture's links after the write.
//        A character's ★ default outfit is in her folder without a link (read live) — unlinking it leaves it there.
// Any person of the account (an owner or a member — every member works on the team's content); added_by = the person (TM1's
// actorOf — the actor columns' one writer; null before phase-by).
// GET is /api/wardrobe's (each item's `characters`; ?character=<id> = her folder). Service role, scoped by the account.
// 401 not signed in · 400 a body that is not one (in words) · 404 {error:"character not found"} / {error:"wardrobe item not
// found"} for an id that is not the account's (nothing is written) · 503 {error:"Character folders are not set up yet — run
// supabase/phase-ca-library-character-links.sql first."} while the table is missing · 500 with words on a database error.
// LB5 (2026-11-06 — docs/LIBRARY.md "Flat (LB5)"): `path` (optional) = the folder of hers — "raw" (absent), "clean", "clean/gym
// girl" …; on → the link upserted AT that path (a link already there MOVES: on conflict update); the answer's items carry
// `paths` (character id → path). 400 {error:"path must be raw or clean, …"} for a path that is not one · 503 {error:"Character
// folders are not set up yet — run supabase/phase-cc-character-link-paths.sql first."} for a path other than "raw" while the
// column is missing (a "raw" link is written as before).

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readLinkBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    const out = await writeCharacterLinks(createAdminClient(), user.id, actorOf(user), read.ok);
    if ("notFound" in out) return NextResponse.json({ error: out.notFound }, { status: 404 });
    return NextResponse.json({ items: out.items });
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
