"use client";

// The lightbox's making part, Trending only (slice H2, 2026-10-14 — CHANGES §5 "The lightbox: looking and making", §8
// "Lightbox"; Lightbox-Trending.dc.html, P-Lightbox-Trending.dc.html). The Lightbox (and its phone layer) reach it by
// their own props (variant "trending") — the Trending page's mount is unchanged: the reel's making context is read here
// by its id (GET /api/trending/copy-run?id= — a highlight story, a carousel or a gone item answers none, and the rail
// stays the looking rail it was).
//   useMaking(item)   the context, the For character, the Status words, the Details rows (§5 item 4), the price of
//                     `Copy this reel… ≈ $x` (the dry run — free), Done / Retire (the existing marks, unchanged)
//   MakingCaption · MakingFor   the caption; For (desktop 22 px avatar + Done / Retire 24; phone 28 + 36)
//   CopyButton        the black `Copy this reel…  ≈ $0.93` with the dashed-frame glyph (key c) — desktop 34, phone 48

import { useState } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import type { LbItem, LbRow } from "@/components/lightbox/lightboxModel";
import CopySheet, { CopyGlyph, type CopyReel } from "@/components/trending/copy/CopySheet";
import { CS_COPY, copyStateOf, detailRowsOf, postedOf, priceOf, statusWords } from "@/components/trending/copy/copyModel";
import { lastUsed, markReel, refreshReelContext, useCopyCharacters, usePrice, useReelContext, type QueueAnswer } from "@/components/trending/copy/useCopyData";

export type Making = {
  /** the reel can be copied (a reel with a video, in the feed) */
  ready: boolean;
  reel: CopyReel | null;
  caption: string | null;
  rows: LbRow[];
  forChar: { id: string; name: string; avatar: string | null } | null;
  doneOn: boolean;
  retired: boolean;
  price: string | null;
  onDone: () => void;
  onRetire: () => void;
};

/** a carousel slide ("<id>#n") or a picture is never copied this round (CHANGES §10 "Carousels") */
const reelIdOf = (item: LbItem | undefined): string | null => (item && item.video && !item.key.includes("#") ? item.key : null);

export function useMaking(item: LbItem | undefined, on: boolean): Making {
  const id = on ? reelIdOf(item) : null;
  const ctx = useReelContext(id);
  const chars = useCopyCharacters();
  const it = ctx?.item ?? null;
  const ready = !!(id && it && item);
  const forId = ctx?.for_character_id ?? null;
  const fc = forId ? (chars?.find((c) => c.id === forId) ?? null) : null;
  const priceChar = forId ?? (lastUsed.character() && chars?.some((c) => c.id === lastUsed.character()) ? lastUsed.character() : (chars?.[0]?.id ?? null));
  const { dry } = usePrice("builtin:video", null, ready ? priceChar : null);
  const seconds = it?.seconds || item?.seconds || 0;
  const [busy, setBusy] = useState(false);
  const state = copyStateOf(ctx?.copies, ctx?.done_for ?? [], forId);
  const doneOn = !!forId && !!ctx?.done_for.includes(forId);
  const retired = it?.status === "done";
  const rows: LbRow[] = !ready || !item || !it
    ? (item?.info ?? [])
    : (detailRowsOf(item.info, { seconds, addedBy: it.added_by, posted: postedOf(it.created_at), status: statusWords(state, fc?.name ?? null) }) as LbRow[]);
  const act = (f: () => Promise<unknown>) => {
    if (busy || !id) return;
    setBusy(true);
    void f()
      .catch(() => {})
      .finally(() => {
        setBusy(false);
        refreshReelContext(id);
      });
  };
  return {
    ready,
    // the reel from the lightbox's own item at once (the sheet never waits for, or unmounts on, a context read)
    reel: id && item ? { id, handle: it?.handle ?? item.name, seconds, thumb: item.poster ?? posterUrlOf(item.url) ?? null, forCharacterId: forId } : null,
    caption: it?.caption ?? null,
    rows,
    forChar: fc,
    doneOn,
    retired,
    price: ready ? priceOf(dry, [seconds]).totalText || null : null,
    onDone: () => forId && act(() => markReel(id!, doneOn ? "undo" : "done", forId)),
    onRetire: () => act(() => markReel(id!, retired ? "unretire" : "retire")),
  };
}

/** the caption under the head card (Lightbox-Trending.dc.html: 12.5 / 1.45; the phone's details sheet 15 / 1.4) */
export function MakingCaption({ m, phone = false }: { m: Making; phone?: boolean }) {
  return m.caption ? <p className={phone ? "mk-pcap" : "mk-cap"}>{m.caption}</p> : null;
}

/** For: the reel's character, Done / Retire — the existing marks (Done = our mark for the character + the agency's
 *  models_done mirror; Retire = the agency's status, done for every model), unchanged */
export function MakingFor({ m, phone = false }: { m: Making; phone?: boolean }) {
  const fc = m.forChar;
  if (!fc) return null;
  return (
    <>
      {!phone && <span className="lab">{CS_COPY.forLabel}</span>}
      <div className={phone ? "mk-pfor" : "mk-for"} data-for>
        {fc.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(fc.avatar, 64)} alt="" onError={thumbFallback} />
        ) : (
          <span className="av" />
        )}
        <span className="n">{phone ? CS_COPY.forPhone(fc.name) : fc.name}</span>
        <button type="button" className="mk-b" aria-pressed={m.doneOn} onClick={m.onDone} data-done>
          {m.doneOn ? CS_COPY.doneOn : CS_COPY.done}
        </button>
        <button type="button" className="mk-b mute" aria-pressed={m.retired} onClick={m.onRetire} data-retire>
          {m.retired ? CS_COPY.retired : CS_COPY.retire}
        </button>
      </div>
    </>
  );
}

export function CopyButton({ m, onClick, phone = false }: { m: Making; onClick: () => void; phone?: boolean }) {
  return (
    <button type="button" className={phone ? "mk-pcopy" : "mk-copy"} title={phone ? undefined : CS_COPY.copyTip} onClick={onClick} data-copy-reel>
      <CopyGlyph size={phone ? 16 : 14} />
      <span className="t">{CS_COPY.copyReel}</span>
      {m.price && <span className="p">{m.price}</span>}
    </button>
  );
}

/** the sheet over the rail (desktop) / the phone's sheet at top 168 — one reel, re-targeted by the lightbox */
export function MakingSheet({ m, phone, onClose, onQueued }: { m: Making; phone: boolean; onClose: () => void; onQueued?: (a: QueueAnswer & { character_id: string }) => void }) {
  if (!m.reel) return null;
  // `pending` until the reel's context is read: its For character decides the default — no pick fires for another one
  return <CopySheet mode="one" reels={[m.reel]} placement="rail" phone={phone} pending={!m.ready} onClose={onClose} onQueued={onQueued} />;
}
