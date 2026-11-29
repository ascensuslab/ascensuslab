import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { getUnifiedEntry } from "@/lib/models/unified";
import { FAV_WORDS, FavouritesRefusal, addFavourite, dbFavourites, favouriteIdRefusal, readFavourites, removeFavourite } from "@/lib/models/favourites";

// Models — the favourites (docs/MODELS.md; rules in src/lib/models/favourites.ts). Session auth; service-role writes
// scoped to the account (team mode: the data owner), so the whole team sees one list — the Playground's ★ and the
// Studio engine menu's. EV2 (Bartolic 2026-11-29: "only owners can do that and it shows for whole team"): only an
// owner seat stars or unstars (403 otherwise); everyone reads.
//   GET                       → { available: true, ids } (the order starred)
//   PUT    { model }          → { ok: true, available: true, ids }      (a second star changes nothing; > 100 → 400)
//   DELETE ?model=<id>        → { ok: true, available: true, ids }      (not starred → nothing changes)
// The table missing → 200 { available: false, ids: [] } (+ ok: false and the words on a write): fail soft, so no failed
// request lands in the browser's console. An id the catalog does not hold (a media model, "llm:<id>", "worker:<id>") →
// 400. Never cached.

const NO_STORE = { "Cache-Control": "no-store" };
/** any row of the one catalog — a media model, "llm:<id>" a chat model, "worker:<id>" a GPU worker (unified.ts) */
const known = (id: string) => !!getUnifiedEntry(id);
const answer = (a: Awaited<ReturnType<typeof readFavourites>>, write: boolean) =>
  NextResponse.json(
    a.available ? { ...(write ? { ok: true } : {}), ...a } : { ...(write ? { ok: false, error: FAV_WORDS.unavailable, detail: FAV_WORDS.unavailableDetail } : {}), ...a },
    { headers: NO_STORE },
  );
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return answer(await readFavourites(dbFavourites(createAdminClient()), user.id), false);
  } catch (err) {
    return failed(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    if (user.role !== "owner") return bad(FAV_WORDS.ownerOnly, 403);
    const body = (await req.json().catch(() => null)) as { model?: unknown } | null;
    const refused = favouriteIdRefusal(body?.model, known);
    if (refused) return bad(refused);
    return answer(await addFavourite(dbFavourites(createAdminClient()), user.id, String(body!.model).trim()), true);
  } catch (err) {
    if (err instanceof FavouritesRefusal) return bad(err.message, err.status);
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    if (user.role !== "owner") return bad(FAV_WORDS.ownerOnly, 403);
    const model = req.nextUrl.searchParams.get("model") ?? "";
    // unstarring is allowed for any id the user holds (a model the catalog has since dropped can still be removed)
    if (!model.trim() || model.length > 200) return bad(FAV_WORDS.badBody);
    return answer(await removeFavourite(dbFavourites(createAdminClient()), user.id, model.trim()), true);
  } catch (err) {
    return failed(err);
  }
}
