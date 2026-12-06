import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readWardrobeId } from "@/lib/wardrobeServer";
import { LinksNotSetUp, PathsNotSetUp, linksOf } from "@/lib/wardrobeLinks";
import { findExtractedOutfits, findRawOfOutfit, pairsOfIndex, type IndexLookupDeps } from "@/lib/wardrobeExtractedFrom";
import { readOutfitIndex, readUnlinked } from "@/lib/wardrobeOutfitIndexServer";

// RD1d · Raw › Done's "See extracted outfit" (2026-12-06, Adam; docs/changes/2026-12-06-rd1-raw-done.md): the outfits
// extracted in the Studio from one of the account's raw photos and saved to her Clean.
//   GET ?id=<wardrobe item id> → { outfits: [{ id, url, character, path }] } newest first
// RD1j: GET ?clean=<wardrobe item id> → { raws: [{ id, url, character, path }] } — the raw photo(s) an outfit in her Clean
// was extracted from.
// RD1k: GET ?pairs=1 → { pairs: [{ clean, raw }] } — EVERY outfit ↔ raw pair of the account (Library › All outfits).
// RD1l (2026-12-06, Adam: a raw and its outfit are found at ANY time): the three modes read ONE index of the account
// (wardrobeExtractedFrom.ts buildOutfitIndex — every copy, every generation made by a run, NO bound; made_from read first
// when the column is there, the derived chain the fallback), kept a short while per account on the server
// (wardrobePairsCache.ts — RD1p: the pairs only; Save to Library adds its new pairs, a picture deleted or put back from the
// Trash drops it; a link write never does). ?pairs=1 also answers `unlinked`: the account's pictures an unlink took a link
// from (the Trash's link rows), read FRESH each time — All outfits keeps those with no link left.
// Reads only. Service role, every read scoped by the account (user_id; wardrobeOutfitIndexServer.ts). 401 · 404 not one of
// the account's pictures · 503 the links' table / path column missing · 500 on a database error.

const NOT_FOUND = { error: "wardrobe item not found" };

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const cleanParam = req.nextUrl.searchParams.get("clean");
  const wantPairs = req.nextUrl.searchParams.get("pairs") === "1";
  const id = readWardrobeId(cleanParam ?? req.nextUrl.searchParams.get("id"));
  if (!id && !wantPairs) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const admin = createAdminClient();
    const index = () => readOutfitIndex(admin, user.id, user.ownerIds);
    if (wantPairs) {
      // RD1p: the pairs from the cached index; the unlinked pictures read fresh beside it (link-derived: never cached)
      const [idx, unlinked] = await Promise.all([index(), readUnlinked(admin, user.id)]);
      return NextResponse.json({ pairs: pairsOfIndex(idx), unlinked });
    }
    if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
    const deps: IndexLookupDeps = {
      item: async (itemId) => {
        const { data, error } = await admin.from("wardrobe_items").select("id, url, created_at").eq("id", itemId).eq("user_id", user.id).maybeSingle();
        if (error) throw new Error(`wardrobe_items read: ${error.message}`);
        return data ? { id: String(data.id), url: String(data.url), created_at: typeof data.created_at === "string" ? data.created_at : null } : null;
      },
      linksOf: (itemIds) => linksOf(admin, user.id, itemIds),
      index,
    };
    if (cleanParam !== null) {
      const raws = await findRawOfOutfit(deps, user.id, id);
      if (!raws) return NextResponse.json(NOT_FOUND, { status: 404 });
      return NextResponse.json({ raws });
    }
    const outfits = await findExtractedOutfits(deps, id);
    if (!outfits) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ outfits });
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
