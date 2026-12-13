"use client";

// The lightbox's making part, Trending only. The Lightbox reaches it by its own props (variant "trending"); the reel's
// making context is read here by its id (GET /api/trending/copy-run/context?id=, SP-W5 2 — a highlight story, a carousel
// or a gone item answers none, and the rail stays a looking rail).
//   useMaking(item)            the context, the For character, Status, Details, Done / Retire
//   MakingCaption · MakingFor  the caption; the For row
// CR1 (2026-12-12 — Bartolic's pick on "Copy this reel": "Remove it from the Lightbox"): no Copy button, no `c` key, no
// Copy sheet (no paid run starts from the Lightbox); Do manually in the Studio is the way out, Generate is the Studio's.

import { useState } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { LbItem, LbRow } from "@/components/lightbox/lightboxModel";
import { CS_COPY, copyStateOf, detailRowsOf, forChoiceOf, postedOf, statusWords } from "@/components/trending/copy/copyModel";
import { lastUsed, markReel, refreshReelContext, useCopyCharacters, useReelContext } from "@/components/trending/copy/useCopyData";

export type Making = {
  /** the reel's making part is read (a reel with a video, in the feed) */
  ready: boolean;
  /** the reel's id (Do manually's target), once the lightbox is on a reel */
  reelId: string | null;
  caption: string | null;
  rows: LbRow[];
  /** the For row's character: the reel's mapped one, else the one chosen in the row — null = no characters */
  forChar: { id: string; name: string; avatar: string | null } | null;
  /** the reel has a mapped character (the row shows it as a chip); false = the row is a picker */
  forMapped: boolean;
  /** the picker's characters (ours, in order) */
  forChoices: { id: string; name: string; avatar: string | null }[];
  onFor: (id: string) => void;
  doneOn: boolean;
  retired: boolean;
  onDone: () => void;
  onRetire: () => void;
};

/** a carousel slide ("<id>#n") or a picture has no reel's making part */
const reelIdOf = (item: LbItem | undefined): string | null => (item && item.video && !item.key.includes("#") ? item.key : null);

/** `hint` = the page's Character filter (the For row's default when the reel has no mapped character) */
export function useMaking(item: LbItem | undefined, on: boolean, hint: string | null = null): Making {
  const id = on ? reelIdOf(item) : null;
  const ctx = useReelContext(id);
  const chars = useCopyCharacters();
  const it = ctx?.item ?? null;
  const ready = !!(id && it && item);
  // the For row always has a character — the mapped one, else the one picked in the row (kept across the arrows),
  // else the page's Character filter, the last used, the first
  const [picked, setPicked] = useState<string | null>(null);
  const choice = forChoiceOf({ mapped: ctx?.for_character_id ?? null, picked, hint, last: lastUsed.character(), ids: (chars ?? []).map((c) => c.id) });
  const forId = choice.id;
  const fc = forId ? (chars?.find((c) => c.id === forId) ?? null) : null;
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
    reelId: id && item ? id : null,
    caption: it?.caption ?? null,
    rows,
    forChar: fc,
    forMapped: choice.mapped,
    forChoices: chars ?? [],
    onFor: (cid: string) => {
      setPicked(cid);
      lastUsed.keep("character", cid);
    },
    doneOn,
    retired,
    // Done / Retire act on the row's character (Done is only ever set by hand, for a specific character)
    onDone: () => forId && act(() => markReel(id!, doneOn ? "undo" : "done", forId)),
    onRetire: () => act(() => markReel(id!, retired ? "unretire" : "retire")),
  };
}

/** the caption under the head card (Lightbox-Trending.dc.html: 12.5 / 1.45; the phone's details sheet 15 / 1.4) */
export function MakingCaption({ m, phone = false }: { m: Making; phone?: boolean }) {
  return m.caption ? <p className={phone ? "mk-pcap" : "mk-cap"}>{m.caption}</p> : null;
}

/** For: the reel's character, Done / Retire — the existing marks (Done = our mark for the character + the agency's
 *  models_done mirror; Retire = the agency's status, done for every model). the row ALWAYS renders — a reel with no
 *  mapped character gets a compact select of ours in place of the name (same row height); Done acts on the chosen one. */
export function MakingFor({ m, phone = false }: { m: Making; phone?: boolean }) {
  const fc = m.forChar;
  if (!fc) return null;
  return (
    <>
      {!phone && <span className="lab">{CS_COPY.forLabel}</span>}
      <div className={phone ? "mk-pfor" : "mk-for"} data-for={m.forMapped ? "mapped" : "pick"}>
        {fc.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(fc.avatar, 64)} alt="" onError={thumbFallback} />
        ) : (
          <span className="av" />
        )}
        {m.forMapped ? (
          <span className="n">{phone ? CS_COPY.forPhone(fc.name) : fc.name}</span>
        ) : (
          <span className="mk-sel">
            <select aria-label={CS_COPY.forPick} title={CS_COPY.forPickTip} value={fc.id} onChange={(e) => m.onFor(e.target.value)} data-for-pick>
              {m.forChoices.map((c) => (
                <option key={c.id} value={c.id}>
                  {phone ? CS_COPY.forPhone(c.name) : c.name}
                </option>
              ))}
            </select>
            <svg width={phone ? 12 : 10} height={phone ? 12 : 10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        )}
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
