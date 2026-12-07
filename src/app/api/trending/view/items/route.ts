import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { itemsOf, readLibraryItems } from "@/lib/trending/view";
import { TRENDING_MAX_LIMIT } from "@/lib/trending/types";

// Trending — the next tiles of the tab's view (OP6, lib/trending/view.ts).
//   GET ?ids=<id>,<id>,… (1 to 100, the view's order) → { items } — full items as GET /api/trending answers them (the
//   account's copies, the saved counts), in that order; an id gone since the view was read is left out.
//   GET ?ids=…&profile=…[&network&kind&sort] (OP6 PR 3) → a library's items as its page answers them (the profile's
//   name and models, a reel's multiplier); an id the library does not hold is left out; not followed → 404.
// A GET, not a POST: it reads (the account's event log notes every POST — apiRoute.ts). Item ids hold no comma
// (shape.ITEM_ID_RE). Session auth; the account's rows only.

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const raw = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean);
  const ids = [...new Set(raw)];
  if (!ids.length || ids.length > TRENDING_MAX_LIMIT || !ids.every((id) => ITEM_ID_RE.test(id))) {
    return NextResponse.json({ error: `Ask for 1 to ${TRENDING_MAX_LIMIT} item ids.` }, { status: 400 });
  }
  try {
    const sp = req.nextUrl.searchParams;
    if (sp.get("profile")) {
      const items = await readLibraryItems(user.id, sp, ids);
      return items ? NextResponse.json({ items }) : NextResponse.json({ error: "That profile isn't followed." }, { status: 404 });
    }
    return NextResponse.json({ items: await itemsOf(user.id, ids) });
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
