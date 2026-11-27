import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { withTrashReceipt } from "@/lib/trash/receipt";
import { LinksNotSetUp, PathsNotSetUp, readLinkBody, writeCharacterLinks } from "@/lib/wardrobeLinks";

// The Library's character folders (docs/LIBRARY.md): link pictures to one of the account's characters, or unlink them. The
// pictures never change: a link is a wardrobe_character_items row beside the picture (src/lib/wardrobeLinks.ts).
//   POST { item_ids: string[] (1…500), character_id, on: boolean, path? } → { items: [{ id, characters, paths }] }
//        on → linked (upserted AT `path` — "raw" (absent), "clean", "clean/gym girl" …; a link already there MOVES),
//        off → unlinked. A character's ★ default outfit is in her folder without a link — unlinking leaves it there.
// Any person of the account; added_by = the person. GET is /api/wardrobe's. Service role, scoped by the account.
// 400 a bad body / path · 404 an id that is not the account's (nothing written) · 503 "run supabase/<file>.sql first"
// while the table (or, for a non-"raw" path, the column) is missing · 500 on a database error.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readLinkBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    // an unlink keeps the links in the Trash (wardrobeLinks → keepInTrash); its row's id comes back as `trash` for Undo
    const { value: out, trash } = await withTrashReceipt(() => writeCharacterLinks(createAdminClient(), user.id, actorOf(user), read.ok));
    if ("notFound" in out) return NextResponse.json({ error: out.notFound }, { status: 404 });
    return NextResponse.json({ items: out.items, ...(trash.length ? { trash } : {}) });
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
