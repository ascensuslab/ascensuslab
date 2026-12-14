"use client";

// All generations · By original (OG1, 2026-12-03 — the owner: "filter it by original content, so we know exactly which
// has been generated, and then you click on the original content, and it shows the generations"). The Feed's Show
// filter "By original" draws this in place of its grid: every original the account used as a reference (newest use
// first, a badge with how many finished outputs it has, AM2 — none, no badge); a click shows that original and every output made from it — any one opens THE
// Lightbox, walking the original then its outputs.

import { useEffect, useMemo, useRef, useState } from "react";
import Lightbox from "@/components/lightbox/Lightbox";
import FeedGrid from "@/components/feed/FeedGrid";
import { lightboxItemsOf, sectionsOf, type FeedItem, type FeedShape } from "@/components/feed/feedItems";
import { toast } from "@/components/ui/feedback";
import VideoStill from "@/components/ui/VideoStill";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { stillOf } from "@/components/studio/play/source/trending/model";
import { NO_USES, segId, usedOriginals, type Origin } from "@/lib/originals";
import type { TrendingItem } from "@/lib/trending/types";
import { useOriginalUses } from "./useOriginalUses";
import { useOutputCount } from "./outputCounts";
import { UsesBadge, madeFrom, originalFromOf, originalLbItems, outputsOfRuns } from "./OriginalBox";
import "./originals.css";

const COPY = {
  none: "Nothing made from Trending yet. A picture or reel from Trending (or Saved) used in the Studio shows here.",
  reading: "Reading…",
  back: "All originals",
  count: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "original" : "originals"} used`,
  made: (n: number | null) => (n === null ? "Reading what was made…" : `${n.toLocaleString("en-US")} ${n === 1 ? "output" : "outputs"} made from it`),
  gone: "Gone from Trending",
};
const ITEMS_PAGE = 200;
const NONE: readonly string[] = [];

/** the items, keyed by their stored form (segId — the uses' ids) */
async function readItems(ids: readonly string[]): Promise<Map<string, TrendingItem>> {
  const out = new Map<string, TrendingItem>();
  for (let i = 0; i < ids.length; i += ITEMS_PAGE) {
    const res = await fetch(`/api/originals?ids=${encodeURIComponent(ids.slice(i, i + ITEMS_PAGE).join(","))}`, { cache: "no-store" });
    const b = (await res.json().catch(() => null)) as { items?: TrendingItem[]; error?: string } | null;
    if (!res.ok || !b?.items) throw new Error(b?.error ?? `HTTP ${res.status}`);
    for (const it of b.items) out.set(segId(it.id), it);
  }
  return out;
}

function OriginalTile({ item, origin, runs, ring = false, onOpen }: { item: TrendingItem | undefined; origin: Origin; runs: readonly string[]; ring?: boolean; onOpen: () => void }) {
  const m = item?.media[origin.n] ?? item?.media[0];
  const still = item ? stillOf(item, item.media[origin.n] ? origin.n : 0) : null;
  const slides = item && item.media.length > 1 ? ` · ${origin.n + 1}/${item.media.length}` : "";
  return (
    // one box, two sibling controls: the tile's open button and the "used" badge (a button inside a button is invalid
    // HTML and a hydration warning)
    <div className={`og-tile${ring ? " orig" : ""}`} data-og-original={`${origin.id}#${origin.n}`}>
      <button type="button" className="og-open" onClick={onOpen} title={item ? `${item.author_handle}${slides}` : COPY.gone}>
        {m?.kind === "video" && m.url ? (
          <VideoStill src={m.url} poster={still} thumbWidth={400} hoverPlay={false} className="m" />
        ) : still ? (
          // eslint-disable-next-line @next/next/no-img-element -- own-storage pictures use Cloudflare Image Transformations
          <img className="m" src={thumbUrl(still, 400)} onError={thumbFallback} alt="" loading="lazy" decoding="async" />
        ) : null}
        <span className="h">{item ? `${item.author_handle}${slides}` : COPY.gone}</span>
      </button>
      <UsesBadge runs={runs} onOpen={onOpen} />
    </div>
  );
}

export default function OriginalsView({ shape, size, phone }: { shape: FeedShape; size: number; phone: boolean }) {
  const uses = useOriginalUses();
  const list = useMemo(() => usedOriginals(uses), [uses]);
  const ids = useMemo(() => [...new Set(list.map((x) => x.origin.id))], [list]);
  const idsKey = ids.join(",");
  const [items, setItems] = useState<Map<string, TrendingItem> | null>(null);
  useEffect(() => {
    if (!idsKey) return;
    let live = true;
    readItems(idsKey.split(","))
      .then((m) => live && setItems(m))
      .catch((e: unknown) => {
        if (!live) return;
        setItems(new Map());
        toast({ kind: "err", title: "The originals could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [idsKey]);

  // one original picked: its outputs
  const [picked, setPicked] = useState<string | null>(null);
  const one = picked ? list.find((x) => x.key === picked) ?? null : null;
  const runs = one ? uses.byKey.get(one.key) ?? [] : null;
  const runsKey = runs?.join(",") ?? "";
  const [outs, setOuts] = useState<{ key: string; items: FeedItem[] } | null>(null);
  // AM2: an output finished, moved to Trash or restored while its original is open: the count moves, the page reads again
  const counted = useOutputCount(runs ?? NONE);
  const n = typeof counted === "number" ? counted : null;
  const want = useRef(""); // the question on screen: an answer to another one is dropped
  const read = useRef<{ of: string; n: number | null }>({ of: "", n: null }); // the question read, and what it gave (null = under way)
  useEffect(() => {
    const of = picked && runsKey ? `${picked}|${runsKey}` : "";
    want.current = of;
    if (!picked || !of) return;
    if (read.current.of === of && (read.current.n === null || n === null || read.current.n === n)) return;
    read.current = { of, n: null };
    outputsOfRuns(runsKey.split(","))
      .then((x) => {
        if (read.current.of === of) read.current.n = x.length;
        if (want.current !== of) return;
        setOuts({ key: picked, items: x });
      })
      .catch((e: unknown) => {
        if (read.current.of === of) read.current = { of: "", n: null };
        if (want.current !== of) return;
        setOuts({ key: picked, items: [] });
        toast({ kind: "err", title: "What was made from it could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
  }, [picked, runsKey, n]);
  useEffect(() => () => void (want.current = ""), []);
  const made = outs && outs.key === picked ? outs.items : null;

  const [openKey, setOpenKey] = useState<string | null>(null);
  const item = one ? items?.get(one.origin.id) : undefined;
  const head = useMemo(() => (item && one ? originalLbItems(item, item.media[one.origin.n] ? one.origin.n : 0) : []), [item, one]);
  // SB2: what was made from it is Made from it (Side by side with it)
  const from = useMemo(() => (item && one ? originalFromOf(item, item.media[one.origin.n] ? one.origin.n : 0) : null), [item, one]);
  const walk = useMemo(() => [...head, ...(made ? lightboxItemsOf(madeFrom(made, from), made) : [])], [head, made, from]);
  const sections = useMemo(() => (made?.length ? sectionsOf(made, "all", 0) : []), [made]);

  if (!list.length) return <div className="og-empty">{uses === NO_USES ? COPY.reading : COPY.none}</div>;

  if (one) {
    return (
      <div className="og-view" data-og-view="one">
        <div className="og-head">
          <button type="button" className="og-back" onClick={() => (setPicked(null), setOpenKey(null))}>
            ← {COPY.back}
          </button>
          <span>
            <b>{item?.author_handle ?? COPY.gone}</b> · {COPY.made(made ? made.length : null)}
          </span>
        </div>
        <div className="og-grid" style={{ marginBottom: 16 }}>
          <OriginalTile item={item} origin={one.origin} runs={runs ?? NONE} ring onOpen={() => head[0] && setOpenKey(head[0].key)} />
        </div>
        {sections.length > 0 && <FeedGrid sections={sections} shape={shape} size={size} phone={phone} openKey={openKey} onOpen={setOpenKey} />}
        <Lightbox items={walk} openKey={openKey} onOpen={setOpenKey} />
      </div>
    );
  }
  return (
    <div className="og-view" data-og-view="all">
      <div className="og-head">{COPY.count(list.length)}</div>
      <div className="og-grid">
        {list.map((x) => (
          <OriginalTile key={x.key} item={items?.get(x.origin.id)} origin={x.origin} runs={uses.byKey.get(x.key) ?? NONE} onOpen={() => setPicked(x.key)} />
        ))}
      </div>
    </div>
  );
}
