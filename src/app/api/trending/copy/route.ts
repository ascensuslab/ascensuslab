import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError, getSource, type TrendingHighlightsSource } from "@/lib/trending/source";
import { HANDLE_RE, ITEM_ID_RE, NETWORK_RE, highlightAsItem } from "@/lib/trending/shape";
import { MAX_COPY_FILES, copyMany } from "@/lib/trending/copy";
import { MAX_COPY_ITEMS, type TrendingItem, type TrendingSourceKind } from "@/lib/trending/types";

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
// Highlights (2026-10-03): POST { highlight: { handle, network?, id, scraped_at }, media: number[] } (1–20 indexes —
// the page sends ≈ 8 per call for "Download all") → { files } as above. A highlight is not an item: it is re-read from
// the profile's highlights (source.profileHighlights — this server's answer up to HIGHLIGHT_MAX_AGE_MS old, then once
// fresh on a miss) and copied as shape.highlightAsItem (its id carries scraped_at: a re-scrape never reuses the old
// copies). Not followed → 404; the highlight gone → 404 { error, id }; re-scraped since the page read it (scraped_at
// differs, fresh) → 409 { error, id, scraped_at } — the page reloads the highlights (the indexes point at other
// stories now). The client still never sends a URL.

export const maxDuration = 300;

/** the copy route's re-read of a profile's highlights may be this old (a "Download all" asks once per chunk) */
const HIGHLIGHT_MAX_AGE_MS = 60_000;
const STAMP_RE = /^[0-9A-Za-z:.+-]{0,40}$/;

type HighlightReq = { handle: string; network?: string; id: string; scraped_at: string; which: number[] };

/** { highlight: { handle, network?, id, scraped_at }, media: number[] } — or null when it isn't one */
function readHighlightReq(h: unknown, media: unknown): HighlightReq | null {
  const o = h && typeof h === "object" && !Array.isArray(h) ? (h as Record<string, unknown>) : null;
  if (!o) return null;
  const handle = typeof o.handle === "string" ? o.handle.trim().replace(/^@/, "") : "";
  const network = typeof o.network === "string" ? o.network.toLowerCase() : "";
  const id = typeof o.id === "string" ? o.id : "";
  const at = typeof o.scraped_at === "string" ? o.scraped_at : "";
  if (!HANDLE_RE.test(handle) || !ITEM_ID_RE.test(id) || !STAMP_RE.test(at) || (network && !NETWORK_RE.test(network))) return null;
  if (!Array.isArray(media) || media.length === 0 || media.length > MAX_COPY_FILES || !media.every((n) => Number.isInteger(n) && n >= 0)) return null;
  return { handle, ...(network ? { network } : {}), id, scraped_at: at, which: media as number[] };
}

/** a highlight's files onto our storage (see the header) */
async function copyHighlight(userId: string, kind: TrendingSourceKind, source: TrendingHighlightsSource, h: HighlightReq): Promise<NextResponse> {
  const net = h.network ? { network: h.network } : {};
  let page = await source.profileHighlights(h.handle, { ...net, maxAgeMs: HIGHLIGHT_MAX_AGE_MS });
  let found = page?.highlights.find((x) => x.id === h.id);
  // a kept answer that disagrees with the page (gone, or another scrape) — ask the agency once more before saying so
  if (kind === "agency" && (!found || (h.scraped_at && found.scraped_at !== h.scraped_at))) {
    page = await source.profileHighlights(h.handle, net);
    found = page?.highlights.find((x) => x.id === h.id);
  }
  if (!page) return NextResponse.json({ error: `@${h.handle} isn't a followed profile.`, id: h.id }, { status: 404 });
  if (!found) return NextResponse.json({ error: `This highlight is gone from @${h.handle}'s profile.`, id: h.id }, { status: 404 });
  if (h.scraped_at && found.scraped_at !== h.scraped_at) {
    return NextResponse.json(
      { error: "This highlight was re-scraped since the page loaded — its stories changed. Reloaded; try again.", id: h.id, scraped_at: found.scraped_at },
      { status: 409 },
    );
  }
  const files = await copyMany(userId, [{ item: highlightAsItem(page.profile, found), which: h.which }]);
  return NextResponse.json({ files });
}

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
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = (await req.json().catch(() => null)) as { id?: unknown; media?: unknown; items?: unknown; highlight?: unknown } | null;
  if (body && "highlight" in body) {
    const h = readHighlightReq(body.highlight, body.media);
    if (!h) {
      return NextResponse.json({ error: `send { highlight: { handle, network?, id, scraped_at }, media: 1–${MAX_COPY_FILES} file indexes }` }, { status: 400 });
    }
    try {
      const source = getSource(user.id);
      return await copyHighlight(user.id, source.kind, source, h);
    } catch (err) {
      if (err instanceof TrendingSourceError) {
        console.warn(`trending copy ${h.id}: ${err.message}`);
        return NextResponse.json({ error: err.message, id: h.id }, { status: err.status });
      }
      console.error(`trending copy ${h.id}:`, err instanceof Error ? err.message : err);
      return failed(err);
    }
  }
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
