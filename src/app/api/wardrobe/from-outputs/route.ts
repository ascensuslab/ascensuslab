import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { copyInR2, headR2 } from "@/lib/r2";
import { dbSaved } from "@/lib/saved/store";
import { WARDROBE_COLS, findWardrobeItemByUrl, nextWardrobeSort, referencePictureSize, toWardrobeItem, wardrobeDbError } from "@/lib/wardrobeServer";
import { LinksNotSetUp, PathsNotSetUp, readAccountCharacter, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { FROM_OUTPUTS_FOLDER, fileOutputsToLibrary, readFromOutputsBody, type FromOutputsDeps } from "@/lib/wardrobeFromOutputs";

// SV5 · the Studio's "Save to Library" (2026-12-06, Adam: an extracted outfit belongs in the Library, in her Clean folder;
// docs/LIBRARY.md "From the Studio"). The account's own Studio outputs → COPIED into the Library's storage (the originals
// never move) → one row each (kind outfit, folder "outfits"; the same output again → its row, nothing copied twice) → linked
// to her at the chosen Clean path. The logic: src/lib/wardrobeFromOutputs.ts.
//   POST { urls: string[] (1–50), character_id, path? ("clean" when absent; "clean/<folder>…") }
//        → { items: WardrobeItem[] (one per url, with characters / paths), copied, already, character: { id, name }, path }
// Any person of the account (added_by / uploaded_by = the person). Service role, scoped by the account.
// 400 a bad body, a path outside her Clean, a file that is not a picture · 404 a character that is not the account's, a url
// that is not one of the account's generation pictures (nothing written), a source no longer on storage · 503 "run
// supabase/<file>.sql first" while the links' table / path column is missing · 500 on a storage or database error.

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readFromOutputsBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    const admin = createAdminClient();
    const saved = dbSaved(admin);
    const actor = actorOf(user);
    const deps: FromOutputsDeps = {
      character: async (id) => {
        const c = await readAccountCharacter(admin, user.id, id);
        return c ? { id: c.id, name: c.name } : null;
      },
      ownOutputs: async (urls) => new Set((await saved.rowIdsOfUrls(user.id, urls)).keys()),
      head: headR2,
      copy: copyInR2,
      findByUrl: (url) => findWardrobeItemByUrl(admin, user.id, url),
      size: (url) => referencePictureSize(url, { width: null, height: null }),
      insert: async ({ url, width, height }) => {
        const sort = await nextWardrobeSort(admin, user.id, "outfit", FROM_OUTPUTS_FOLDER);
        const { data, error } = await admin
          .from("wardrobe_items")
          .insert({ user_id: user.id, kind: "outfit", folder: FROM_OUTPUTS_FOLDER, url, name: null, width, height, sort, ...(actor ? { uploaded_by: actor } : {}) })
          .select(WARDROBE_COLS)
          .single();
        if (error) throw wardrobeDbError(error);
        return toWardrobeItem(data);
      },
      link: (itemIds, characterId, path) => writeCharacterLinks(admin, user.id, actor, { itemIds: [...itemIds], characterId, on: true, path }),
    };
    const out = await fileOutputsToLibrary(deps, user.id, user.ownerIds, read.ok);
    if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
