import { NextRequest, NextResponse } from "next/server";
import { failed, type SessionUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { agencyNamesOf, dbMarks, doneForItems } from "@/lib/trending/marks";
import { withCopies } from "@/lib/trending/copies";

// The Trending Lightbox's making part for one reel (moved here unchanged from ../route.ts's GET, SP-W5 2): GET
// /api/trending/copy-run/context?id= (the Lightbox, the default function) answers it. CR2 (2026-12-13): the Copy routes
// (POST /api/trending/copy-run, the Queue, with its GET ?id= twin, and POST ./price) are gone with the Copy sheet; this
// read is what stays (For, Done, the copies a queued copy left).
//   ?id=<feed item id> → { item | null (not a reel / gone), for_character_id (by the agency's names — the reel's own,
//   else its profile's), done_for, copies }. Session auth: the route opens with requireActiveUser and hands the user
//   here (SP-W5 2b).
export async function makingGET(req: NextRequest, user: SessionUser): Promise<NextResponse> {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!ITEM_ID_RE.test(id)) return NextResponse.json({ error: "Send ?id=<a feed item's id>." }, { status: 400 });
  try {
    const item = await getSource(user.id).get(id);
    const m = item?.media[0];
    // a highlight story, a carousel, a gone item: no making part (200 — the lightbox simply leaves it out)
    if (!item || item.type !== "reel" || m?.kind !== "video") return NextResponse.json({ item: null });
    const admin = createAdminClient();
    const marks = dbMarks(admin);
    const [chars, done, [withC]] = await Promise.all([marks.characters(user.id), doneForItems(marks, user.id, [item]), withCopies(user.id, [item], admin)]);
    const names = (item.models.length ? item.models : (item.profile_models ?? [])).map((n) => n.trim().toLowerCase());
    const forChar = names.map((n) => chars.find((c) => agencyNamesOf(c).some((a) => a.toLowerCase() === n))).find(Boolean) ?? null;
    return NextResponse.json({
      item: {
        id: item.id,
        handle: item.author_handle,
        caption: item.caption,
        seconds: m.duration_seconds ?? 0,
        added_by: item.added_by.name,
        created_at: item.created_at,
        network: item.network,
        status: item.status,
      },
      for_character_id: forChar?.id ?? null,
      done_for: done.get(item.id) ?? [],
      copies: withC?.copies ?? [],
    });
  } catch (err) {
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    return failed(err);
  }
}
