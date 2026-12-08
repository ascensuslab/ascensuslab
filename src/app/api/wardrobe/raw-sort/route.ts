import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { LinksNotSetUp, PathsNotSetUp, linksOf } from "@/lib/wardrobeLinks";
import { pairsOfIndex } from "@/lib/wardrobeExtractedFrom";
import { readOutfitIndex, readUnlinked } from "@/lib/wardrobeOutfitIndexServer";
import { pairIndexOf } from "@/lib/wardrobeAllOutfits";
import { pickRawSortIds, readRawSortBody, type PickItem, type RawSortSkip } from "@/lib/rawSort/pick";
import { startRawSort } from "@/lib/rawSortServer";

// RS1 (2026-12-08, Adam) · Raw sort for pictures ALREADY in the Library (they predate RS1; docs/LIBRARY.md "Raw sort"). No UI.
//   POST { item_ids: string[] (1…100) } → { started: n, skipped: [{ id, reason }] }
//        the account's pictures currently Raw (a link at "raw" or a raw folder, none in Clean / Done; or unassigned, in All
//        outfits and Raw — wardrobeAllOutfits.ts outfitStatusOf) and not sorted yet → startRawSort (one run, or one batch).
//        reasons: not_found · sorted · not_outfit · not_raw (src/lib/rawSort/pick.ts) · sorting (a sort on its way).
//        The filing is the minute tick's, as for every Raw sort.
// Any person of the account. Service role, scoped by the account. 400 a bad body · 428 the account's OpenRouter key missing
// (the run order's refusal, as startRawSort answers it; 402 the cap / 503 the worker likewise) · 503 the links' table
// missing · 500 on a database error.

const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readRawSortBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    const admin = createAdminClient();
    const ids = read.ok.itemIds;
    const rows: { id: string; url: string; kind: string; raw_sort?: unknown }[] = [];
    for (const part of chunk(ids, 100)) {
      // the Raw sort's answer only (labels->sort), never the whole labels
      const { data, error } = await admin.from("wardrobe_items").select("id, url, kind, raw_sort:labels->sort").eq("user_id", user.id).in("id", part);
      if (error) throw new Error(`wardrobe_items read: ${error.message}`);
      rows.push(...((data ?? []) as typeof rows));
    }
    const links = await linksOf(admin, user.id, rows.map((r) => String(r.id).toLowerCase()));
    const items: PickItem[] = rows.map((r) => {
      const id = String(r.id).toLowerCase();
      const ls = links.get(id) ?? [];
      return {
        id,
        url: String(r.url),
        kind: r.kind as PickItem["kind"],
        characters: ls.map((l) => l.character.toLowerCase()),
        paths: Object.fromEntries(ls.map((l) => [l.character.toLowerCase(), l.path])),
        ...(r.raw_sort ? { labels: { sort: r.raw_sort } } : {}),
      };
    });
    // the pairs and the unlinked ones only matter for an unassigned picture (Done through the pairs; in All outfits)
    const anyUnassigned = items.some((it) => !(it.characters ?? []).length);
    const [pairs, unlinked] = anyUnassigned
      ? await Promise.all([readOutfitIndex(admin, user.id, user.ownerIds).then((ix) => pairIndexOf(pairsOfIndex(ix))), readUnlinked(admin, user.id)])
      : [undefined, [] as string[]];
    const { pick, skipped } = pickRawSortIds(ids, items, pairs, new Set(unlinked.map((x) => x.toLowerCase())));
    if (!pick.length) return NextResponse.json({ started: 0, skipped });
    const out = await startRawSort(admin, user, pick);
    if (out.refusal) return NextResponse.json({ error: out.refusal.error, ...(out.refusal.code ? { code: out.refusal.code } : {}) }, { status: out.refusal.status });
    if (out.skipped === "error") throw new Error("The Raw sort could not start.");
    // ≤ 100 pictures = one run: it started whole, or the run order refused it (answered above)
    const left: RawSortSkip[] = [...skipped, ...(out.left ?? [])];
    return NextResponse.json({ started: out.started, skipped: left });
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
