import { NextRequest, NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { withTrashReceipt } from "@/lib/trash/receipt";
import { LinksNotSetUp, PathsNotSetUp, linksOf, readLinkBody, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { firstRawIdsOf, isSortTriggerPath } from "@/lib/rawSort/file";
import { startRawSort } from "@/lib/rawSortServer";
import { isRawDonePath } from "@/lib/wardrobe";
import { followCleansOnServer } from "@/lib/wardrobeAssignServer";
import { assignDeps } from "@/lib/wardrobeAssignDeps";

// The Library's character folders (docs/LIBRARY.md): link pictures to one of the account's characters, or unlink them. The
// pictures never change: a link is a wardrobe_character_items row beside the picture (src/lib/wardrobeLinks.ts).
//   POST { item_ids: string[] (1…500), character_id, on: boolean, path? } → { items: [{ id, characters, paths }] }
//        on → linked (upserted AT `path` — "raw" (absent), "clean", "clean/gym girl" …; a link already there MOVES),
//        off → unlinked. A character's ★ default outfit is in her folder without a link — unlinking leaves it there.
// Any person of the account; added_by = the person. GET is /api/wardrobe's. Service role, scoped by the account.
// 400 a bad body / path · 404 an id that is not the account's (nothing written) · 503 "run supabase/<file>.sql first"
// while the table (or, for a non-"raw" path, the column) is missing · 500 on a database error.
// RS1 (2026-12-08, Adam): a link written at "raw" (on; never raw/done or a raw folder) for a picture never Clean / Done
// before → its Raw sort starts after the answer (src/lib/rawSortServer.ts startRawSort: a person, or the clothes alone —
// a product picture is then filed in Clean by the minute tick). An upload into her Raw is this write too.
// AS2 (2026-12-13, Adam: a Done outfit given to her never brought its clean outfit): a link written in her Done (on, at
// raw/done or a folder under it) with `with_clean: true` (the Library's user writes — never an Undo's restore) → the
// pictures' clean outfit(s) she holds in no folder are linked to her "clean" too (wardrobeAssignServer.ts
// followCleansOnServer — the Assign's own plan); the answer's `items` include them, `clean_added` = how many, `clean_changes`
// = their links for an Undo (POST /api/wardrobe/assign/undo); `clean_failed` = the follow failed (the link stands).

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const raw: unknown = await req.json().catch(() => null);
  const read = readLinkBody(raw);
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  const withClean = read.ok.on && isRawDonePath(read.ok.path) && !!raw && typeof raw === "object" && (raw as { with_clean?: unknown }).with_clean === true;
  try {
    // RS1: the pictures' links BEFORE the write (only for a write at "raw"): those never Clean / Done are sorted
    const sortable = isSortTriggerPath(read.ok.on, read.ok.path) ? firstRawIdsOf(read.ok.itemIds, await linksOf(createAdminClient(), user.id, read.ok.itemIds)) : [];
    // an unlink keeps the links in the Trash (wardrobeLinks → keepInTrash); its row's id comes back as `trash` for Undo
    const { value: out, trash } = await withTrashReceipt(() => writeCharacterLinks(createAdminClient(), user.id, actorOf(user), read.ok));
    if ("notFound" in out) return NextResponse.json({ error: out.notFound }, { status: 404 });
    if (sortable.length) {
      try {
        after(() => startRawSort(createAdminClient(), user, sortable).then(() => undefined));
      } catch {
        // outside a request scope (a golden calling the route): no sort started, the answer unchanged (as accountEvents)
      }
    }
    // AS2: her Done brings its clean outfit(s) — after the write, on the links as they stand
    let follow: Awaited<ReturnType<typeof followCleansOnServer>> | null = null;
    let cleanFailed = false;
    if (withClean) {
      try {
        follow = await followCleansOnServer(assignDeps(createAdminClient(), user.id, user.ownerIds, actorOf(user)), read.ok.itemIds, read.ok.characterId);
      } catch (e) {
        console.error("[wardrobe/links] the clean outfits' follow failed:", e instanceof Error ? e.message : e);
        cleanFailed = true;
      }
    }
    const asked = new Set(out.items.map((it) => it.id));
    const items = [...out.items, ...(follow?.items ?? []).filter((it) => !asked.has(it.id))];
    return NextResponse.json({
      items,
      ...(trash.length ? { trash } : {}),
      ...(follow?.changes.length ? { clean_added: follow.added, clean_changes: follow.changes } : {}),
      ...(cleanFailed ? { clean_failed: true } : {}),
    });
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
