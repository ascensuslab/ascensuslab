import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { agencyNamesOf, dbMarks, doneForItems } from "@/lib/trending/marks";
import { withCopies } from "@/lib/trending/copies";
import { CopyRunError, copyPrice, copyRun, readCopyReq } from "@/lib/trending/copyRun";
import { actorOf } from "@/lib/team";

// Queue from Trending (slice H2, 2026-10-14 — src/lib/trending/copyRun.ts is the work; CHANGES §4 / §5).
//   POST copy-request.json's shape → { run_id, items: [{ reel_id, run_id }] } · with dryRun: true → the price
//        ({ steps, names, capSeconds, settings, workflow } — the run route's own dry run of one run)
//   GET  ?id=<feed item id> → the lightbox's making part for one reel: { item: { id, handle, caption, seconds,
//        added_by, created_at, network, status } | null (not a reel / gone), for_character_id (the reel's character by
//        the agency's names — trendingModel's rule: the reel's own names, else its profile's copy), done_for, copies }
// Session auth. A refusal of the run route passes through with its status and words.

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readCopyReq(await req.json().catch(() => null));
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  try {
    if (read.req.dryRun) return NextResponse.json(await copyPrice(user.id, read.req));
    // TM1: the account's copy (user.id), queued_by = the person (team.ts actorOf)
    return NextResponse.json(await copyRun(createAdminClient(), user.id, read.req, actorOf(user)));
  } catch (err) {
    if (err instanceof CopyRunError) return NextResponse.json({ error: err.message, ...err.more }, { status: err.status });
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message, ...(err.id ? { id: err.id } : {}) }, { status: err.status });
    console.error("trending copy-run:", err instanceof Error ? err.message : err);
    return failed(err);
  }
}

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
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
