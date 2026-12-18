"use client";

// OG1 (2026-12-03): an original's use badge and what it opens. The badge (a spark + the number of finished outputs the
// click shows, AM2: outputCounts.ts; nothing when there is none) sits at a tile's bottom right — the Trending Hub, the Studio's Trending and Saved,
// the Saved page. A click opens the original's view (MF1, OriginalFamily.tsx): the original apart, what was made from it
// beside it; any one opens THE Lightbox (the owner's rule: every full open of media is the Lightbox).

import { useCallback, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import OriginalFamily from "./OriginalFamily";
import { noteOutputs, useOutputCount } from "./outputCounts";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { Icon } from "@/components/blueprints/bits";
import { lbItemOf, statsOfItem, type ReelRow } from "@/components/trending/trendingModel";
import { feedItemsOf, type FeedItem, type ItemFrom } from "@/components/feed/feedItems";
import { feedRead } from "@/components/feed/useJobsFeed";
import { feedRunOf } from "@/components/feed/jobsView";
import { toast } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, rowToJob, type GenRow } from "@/lib/jobs";
import { IDS_PER_READ, MAX_SHOWN, outputsOfGeneration, shownRows, tallyOf } from "@/lib/madeOutputs";
import { doneTip, usedTip } from "@/lib/originals";
import type { TrendingItem } from "@/lib/trending/types";
import "./originals.css";

/** an output in "Made from this": `engine` = the Studio's engine its run was sent with ("Krea 2"; absent = no Studio stamp) */
export type MadeItem = FeedItem & { engine?: string };

/** SB2: the original as the Made from row of what was made from it — a reel, or the picture `n` (a whole post: its one
 *  picture, else none — which picture each output took is not known here). BY1 (2026-12-18): its line names who posted
 *  it, "Reel by @handle" (no handle: "The reel it was made from") */
export function originalFromOf(item: TrendingItem, n: number | null): ItemFrom | null {
  const m = n !== null ? item.media[n] : item.media.length === 1 ? item.media[0] : undefined;
  if (!m?.url) return null;
  const video = m.kind === "video";
  const handle = item.author_handle?.trim().replace(/^@/, "");
  const meta = handle ? `${video ? "Reel" : "Picture"} by @${handle}` : video ? "The reel it was made from" : "The picture it was made from";
  return { url: m.url, video, label: "Original", meta };
}

/** SB2: outputs made from an original, Made from it — an output of its kind (a video beside the reel, a picture beside
 *  the picture); one that knows its own keeps it */
export const madeFrom = <T extends FeedItem>(items: readonly T[], from: ItemFrom | null): T[] =>
  items.map((it) => (from && !it.from && from.video === it.video ? { ...it, from } : it));

/** the runs' Studio engines, as the Studio names them (one light read by id); a read that fails names none */
async function enginesOf(runIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const sb = createClient();
  for (let i = 0; i < runIds.length; i += IDS_PER_READ) {
    const { data } = await sb.from("workflow_runs").select("id, engine:params->studio->>model, tool:params->studio->>tool").in("id", runIds.slice(i, i + IDS_PER_READ));
    for (const r of (data ?? []) as unknown as { id: string; engine: string | null; tool: string | null }[]) if (r.engine && !r.tool) out.set(r.id, r.engine);
  }
  if (!out.size) return out;
  // the engines' names come with the engines' files: loaded only when there is one to name
  const { engineLabel } = await import("@/lib/studio/engineLabel");
  for (const [id, engine] of out) out.set(id, engineLabel(engine));
  return out;
}

/** the finished outputs of these runs (and of their batches' children), newest first — what counts: lib/madeOutputs.ts,
 *  the badge's own rule; `from` = the original they were made from (SB2: Made from it, Side by side with it — an output of
 *  its kind: a video beside the reel, a picture beside the picture) */
export async function outputsOfRuns(runIds: readonly string[], from: ItemFrom | null = null): Promise<MadeItem[]> {
  if (!runIds.length) return [];
  const sb = createClient();
  const engines = enginesOf(runIds).catch(() => new Map<string, string>());
  const parentOf = new Map<string, string>();
  for (let i = 0; i < runIds.length; i += IDS_PER_READ) {
    const { data, error } = await sb.from("workflow_runs").select("id, parent_run_id").in("parent_run_id", runIds.slice(i, i + IDS_PER_READ));
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { id: string; parent_run_id: string }[]) parentOf.set(r.id, r.parent_run_id);
  }
  const ids = [...runIds, ...parentOf.keys()];
  const rows: GenRow[] = [];
  for (let i = 0; i < ids.length && rows.length < MAX_SHOWN; i += IDS_PER_READ) {
    const part = ids.slice(i, i + IDS_PER_READ);
    const res = await feedRead((trash) => shownRows(sb.from("generations").select(ROW_COLUMNS), trash).in("run_id", part).order("created_at", { ascending: false }).limit(MAX_SHOWN));
    if (res.error) throw new Error(res.error.message);
    rows.push(...((res.data ?? []) as GenRow[]));
  }
  const runOfRow = (params: unknown) => feedRunOf({ params })?.runId ?? "";
  const shown = rows.filter((r) => outputsOfGeneration(r) > 0);
  // everything was read: the badges take the page's numbers
  if (rows.length < MAX_SHOWN) noteOutputs(tallyOf(runIds, shown.map((r) => ({ id: r.id, run: runOfRow(r.params), n: outputsOfGeneration(r) })), parentOf));
  const named = await engines;
  const items = outputItemsOf(shown).map((it): MadeItem => {
    const run = runOfRow(it.job.params);
    const engine = named.get(parentOf.get(run) ?? run);
    return engine ? { ...it, engine } : it;
  });
  return madeFrom(items, from).sort((a, b) => b.at - a.at).slice(0, MAX_SHOWN);
}
/** the rows that count as the Feed's items (every one of them has its tile: lib/madeOutputs.ts already decided). Pure. */
export const outputItemsOf = (rows: readonly GenRow[]): FeedItem[] =>
  feedItemsOf(rows.map(rowToJob), new Map(), [], [], undefined, (jobs) => [...jobs]).filter((it) => it.status === "done" && !!it.url);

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
 *  reads its outputs; `node` is drawn by the host once. MF2 (2026-12-18 — the owner's screenshot: on Saved the view was
 *  see-through, the page's header, folder tree and top bar drawn over it, its own title and × hidden): the node goes on
 *  the page's body, as the Studio's (MadeView.tsx) always did. Saved draws it inside its grid's scroll pane, a fixed
 *  layer (trending.css .tr-scroll) that is its own stacking context, so the view's z 39 ranked under .tr-heads (5) and
 *  .svd-tree (4) and the top strip (20). On the body it is over every host's layers. */
export function useOriginalBox(): { open: (t: OriginalTarget) => void; node: ReactNode } {
  const [on, setOn] = useState<{ head: LbItem[]; where: string; outs: MadeItem[] | null } | null>(null);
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
  return { open, node: on ? createPortal(<OriginalFamily original={on.head} outs={on.outs} where={on.where} onClose={close} />, document.body) : null };
}

/** the badge of these runs: nothing when they made nothing that is still there, or while they are being counted (never a
 *  wrong number); they could not be counted = the spark alone, which still opens the page */
export function UsesBadge({ runs, onOpen, className = "" }: { runs: readonly string[]; onOpen: () => void; className?: string }) {
  const got = useOutputCount(runs);
  if (!got) return null;
  const n = got === "failed" ? null : got;
  return (
    <button
      type="button"
      className={`og-uses ${className}`.trim()}
      title={usedTip(n)}
      aria-label={usedTip(n)}
      data-og-uses={n ?? ""}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
    >
      {Icon.spark(12)}
      {n !== null && <span>{n}</span>}
    </button>
  );
}

/** OG2 (2026-12-03 — the owner: "if I have Valentine selected, and a specific Reel or Image has already been done by
 *  Valentine, it should already show a tag … done by Valentine"): the Studio's Trending and Saved tiles, for the character
 *  picked in the Studio only (never a list of everyone's); `runs` = hers. Nothing when none of her outputs is there (AM2:
 *  the badge's rule). A click opens her outputs. */
export function DoneTag({ name, runs, onOpen }: { name: string; runs: readonly string[]; onOpen: () => void }) {
  const n = useOutputCount(runs);
  if (!n || n === "failed") return null;
  const tip = doneTip(name, n);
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
