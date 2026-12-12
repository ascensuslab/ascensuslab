"use client";

// OG1 (2026-12-03): an original's use badge and what it opens. The badge (a spark + the number of runs that used it as a
// reference; nothing when none did) sits at a tile's bottom right — the Trending Hub, the Studio's Trending and Saved,
// the Saved page. A click opens the original's view (MF1, OriginalFamily.tsx): the original apart, what was made from it
// beside it; any one opens THE Lightbox (the owner's rule: every full open of media is the Lightbox).

import { useCallback, useRef, useState, type ReactNode } from "react";
import OriginalFamily from "./OriginalFamily";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { Icon } from "@/components/blueprints/bits";
import { lbItemOf, statsOfItem, type ReelRow } from "@/components/trending/trendingModel";
import { feedItemsOf, type FeedItem, type ItemFrom } from "@/components/feed/feedItems";
import { feedFilter, feedRead } from "@/components/feed/useJobsFeed";
import { toast } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, rowToJob, type GenRow } from "@/lib/jobs";
import { usedTip } from "@/lib/originals";
import type { TrendingItem } from "@/lib/trending/types";
import "./originals.css";

const CHUNK = 100;
/** at most this many outputs are shown for one original */
const MAX_OUTPUTS = 600;

/** SB2: the original as the Made from row of what was made from it — a reel, or the picture `n` (a whole post: its one
 *  picture, else none — which picture each output took is not known here) */
export function originalFromOf(item: TrendingItem, n: number | null): ItemFrom | null {
  const m = n !== null ? item.media[n] : item.media.length === 1 ? item.media[0] : undefined;
  if (!m?.url) return null;
  const video = m.kind === "video";
  return { url: m.url, video, label: "Original", meta: video ? "The reel it was made from" : "The picture it was made from" };
}

/** SB2: outputs made from an original, Made from it — an output of its kind (a video beside the reel, a picture beside
 *  the picture); one that knows its own keeps it */
export const madeFrom = (items: readonly FeedItem[], from: ItemFrom | null): FeedItem[] =>
  items.map((it) => (from && !it.from && from.video === it.video ? { ...it, from } : it));

/** the finished outputs of these runs (and of their batches' children), newest first; `from` = the original they were
 *  made from (SB2: Made from it, Side by side with it — an output of its kind: a video beside the reel, a picture beside
 *  the picture) */
export async function outputsOfRuns(runIds: readonly string[], from: ItemFrom | null = null): Promise<FeedItem[]> {
  if (!runIds.length) return [];
  const sb = createClient();
  const ids = [...runIds];
  for (let i = 0; i < runIds.length; i += CHUNK) {
    const { data } = await sb.from("workflow_runs").select("id").in("parent_run_id", runIds.slice(i, i + CHUNK));
    for (const r of (data ?? []) as { id: string }[]) ids.push(r.id);
  }
  const rows: GenRow[] = [];
  for (let i = 0; i < ids.length && rows.length < MAX_OUTPUTS; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const res = await feedRead((trash) =>
      feedFilter(sb.from("generations").select(ROW_COLUMNS).is("archived_at", null).is("dismissed_at", null), trash)
        .in("run_id", part)
        .order("created_at", { ascending: false })
        .limit(MAX_OUTPUTS),
    );
    if (res.error) throw new Error(res.error.message);
    rows.push(...((res.data ?? []) as GenRow[]));
  }
  const items = feedItemsOf(rows.map(rowToJob), new Map());
  return madeFrom(items.filter((it) => it.status === "done" && !!it.url), from).sort((a, b) => b.at - a.at);
}

/** a Trending item as the Lightbox's original (a reel, or the post's pictures — `n` one of them, null all) */
export function originalLbItems(item: TrendingItem, n: number | null): LbItem[] {
  const stats = statsOfItem(item);
  const row: ReelRow = { item, character: null, recreated: { done: false, run: null }, mine: [], views: stats?.views ?? null, stats };
  const at = (i: number) => ({ ...lbItemOf(row, undefined, i), key: `og:${item.id}#${i}`, sub: "Original · Trending Hub" });
  if (n !== null) return [at(item.media[n] ? n : 0)];
  return item.media.map((_, i) => at(i));
}

export type OriginalTarget = { item: TrendingItem; n: number | null; runs: readonly string[] };

/** the badge's view (MF1, OriginalFamily.tsx): `open(target)` shows the original apart from what was made from it, then
 *  reads its outputs; `node` is drawn by the host once */
export function useOriginalBox(): { open: (t: OriginalTarget) => void; node: ReactNode } {
  const [on, setOn] = useState<{ head: LbItem[]; where: string; outs: FeedItem[] | null } | null>(null);
  const seq = useRef(0);
  const open = useCallback((t: OriginalTarget) => {
    const head = originalLbItems(t.item, t.n);
    const handle = t.item.author_handle.startsWith("@") ? t.item.author_handle : `@${t.item.author_handle}`;
    const where = t.n !== null && t.item.media.length > 1 ? `${handle} · picture ${t.n + 1} of ${t.item.media.length}` : handle;
    const mine = ++seq.current;
    setOn({ head, where, outs: null });
    outputsOfRuns(t.runs, originalFromOf(t.item, t.n))
      .then((outs) => mine === seq.current && setOn((o) => (o ? { ...o, outs } : o)))
      .catch((e: unknown) => {
        if (mine === seq.current) setOn((o) => (o ? { ...o, outs: [] } : o));
        toast({ kind: "err", title: "What was made from it could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
  }, []);
  const close = useCallback(() => {
    seq.current++;
    setOn(null);
  }, []);
  return { open, node: on ? <OriginalFamily original={on.head} outs={on.outs} where={on.where} onClose={close} /> : null };
}

/** the badge: nothing when it was never used */
export function UsesBadge({ n, onOpen, className = "" }: { n: number; onOpen: () => void; className?: string }) {
  if (n <= 0) return null;
  return (
    <button
      type="button"
      className={`og-uses ${className}`.trim()}
      title={usedTip(n)}
      aria-label={usedTip(n)}
      data-og-uses={n}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
    >
      {Icon.spark(12)}
      <span>{n}</span>
    </button>
  );
}

/** OG2 (2026-12-03 — the owner: "if I have Valentine selected, and a specific Reel or Image has already been done by
 *  Valentine, it should already show a tag … done by Valentine"): the Studio's Trending and Saved tiles, for the character
 *  picked in the Studio only (never a list of everyone's); nothing when she has none. A click opens her outputs. */
export function DoneTag({ name, n, onOpen }: { name: string; n: number; onOpen: () => void }) {
  if (n <= 0) return null;
  const tip = `Done by ${name}${n > 1 ? ` · ${n} times` : ""} · show what was made for her`;
  return (
    <button
      type="button"
      className="og-done"
      title={tip}
      aria-label={tip}
      data-og-done={n}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
    >
      {Icon.check(11)}
      <span>{name}</span>
    </button>
  );
}
