import { NextRequest, NextResponse } from "next/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { MAX_COPY_FILES, copyMany } from "@/lib/trending/copy";
import { MAX_COPY_ITEMS, type TrendingItem } from "@/lib/trending/types";

// Trending (2026-09-30, PLAN.md §3–§4) — items' files onto our storage, for Send to Bulk › Clips /
// Photos and Use as Studio canvas.
//   POST { id, media: number[] | "all" }                       (one item — the panel's Send)
//   POST { items: [{ id, media: number[] | "all" }, …] }       (multi-select, 2026-09-30: ≤ 50 items, ≤ 60 files)
//     → { files: [{ id, url, kind, width, height, seconds, name, bytes }] } — every file in request order
//     (the 60-file cap is copyMany's: "all" is resolved against each item's media first)
// The items are re-read from the source by id (the client never sends a URL): one gone → 404
// { error, id } ("gone from the feed"), the page names it and drops it. Then copy.ts: HEAD-and-reuse,
// own-storage files pass through, originals byte for byte, 4 lanes; the first failure fails the whole call
// as "@handle: <reason>" with the item's `id` (an expired / refused signed link → 502) — nothing is
// returned unless every file landed, so the page stages nothing; files already copied stay on R2 (reused).
// Session auth.

export const maxDuration = 300;

type Req = { id: string; which: number[] | "all" };

/** one { id, media } — or null when it isn't one */
function readReq(v: unknown): Req | null {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as { id?: unknown; media?: unknown }) : null;
  if (!o || typeof o.id !== "string" || !ITEM_ID_RE.test(o.id)) return null;
  const media = o.media;
  if (media === "all") return { id: o.id, which: "all" };
  if (Array.isArray(media) && media.length > 0 && media.length <= MAX_COPY_FILES && media.every((n) => Number.isInteger(n) && n >= 0)) {
    return { id: o.id, which: media as number[] };
  }
  return null;
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => null)) as { id?: unknown; media?: unknown; items?: unknown } | null;
  const many = Array.isArray(body?.items);
  const reqs = many ? (body!.items as unknown[]).map(readReq) : [readReq(body)];
  if (reqs.length === 0 || reqs.length > MAX_COPY_ITEMS) {
    return NextResponse.json({ error: `items must hold 1–${MAX_COPY_ITEMS} entries` }, { status: 400 });
  }
  if (reqs.some((r) => r === null)) {
    return NextResponse.json({ error: `every entry needs an item id and media: "all" or 1–${MAX_COPY_FILES} file indexes` }, { status: 400 });
  }
  const list = reqs as Req[];
  if (new Set(list.map((r) => r.id)).size !== list.length) return NextResponse.json({ error: "an item is listed twice" }, { status: 400 });
  const label = many ? `${list.length} items` : list[0].id;
  try {
    const source = getSource(user.id);
    const found: Map<string, TrendingItem> = many
      ? await source.getMany(list.map((r) => r.id))
      : new Map([[list[0].id, await source.get(list[0].id)]].filter((e): e is [string, TrendingItem] => e[1] !== null));
    const gone = list.find((r) => !found.has(r.id));
    if (gone) {
      return NextResponse.json({ error: "This item is gone from the feed (deleted, or no longer listed).", id: gone.id }, { status: 404 });
    }
    const files = await copyMany(
      user.id,
      list.map((r) => ({ item: found.get(r.id)!, which: r.which })),
    );
    return NextResponse.json({ files });
  } catch (err) {
    if (err instanceof TrendingSourceError) {
      console.warn(`trending copy ${label}: ${err.message}`);
      return NextResponse.json({ error: err.message, ...(err.id ? { id: err.id } : {}) }, { status: err.status });
    }
    console.error(`trending copy ${label}:`, err instanceof Error ? err.message : err);
    return failed(err);
  }
}
