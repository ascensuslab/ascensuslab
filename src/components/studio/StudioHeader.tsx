"use client";

// Studio's header (.st-head, docs/REDESIGN_2026-09.md §5 R1 · Studio Photo Stack): "Studio",
// "N videos · M running" (numbers mono), the filters and the spend chip.
// Filters (Daniel, 2026-09-26): ONE character dropdown — "All characters ▾" / "<Name> ▾" opening
// a list of the user's characters (avatar + name, the person picker's .st-charpick/.st-charrow
// rows) plus names only old rows carry (characterNames) — then the Failed pill (a status, not a
// character), then "Clear failed (N)": the failed rows leave this feed and the character pages,
// History keeps them (phase-ah, POST /api/video/clear-failed).
// Card 5a (2026-09-26): after the "videos · running" line, while any card is still enhancing or
// sending, the pill "n sending · keep this tab open" (the tab matters until Atlas has the job);
// it fades out over 1.2 s once the last one is queued (or failed).
// Studio › Image (2026-09-29): the gallery holds videos and swap images (galleryOf) — "N items · M
// running" once an image is in the feed, the "videos" wording otherwise; the sending pill counts
// videos only (a swap needs no open tab once its row exists); the character list sees swap rows.
// Carousel (2026-10-04): a carousel is ONE item (its slides grouped), running while any slide is.
// "Clear failed" clears failed VIDEO rows on the server (and every unsent card) — a failed swap
// row stays (the route knows mode "video" only), so its count leaves those out.

import { useRef, useState } from "react";
import SpendChip from "@/components/costs/SpendChip";
import { Popover } from "@/components/ui/Popover";
import { toast } from "@/components/ui/feedback";
import { useStudio } from "@/components/studio/useStudioState";
import { characterNames, galleryOf, isActive, isUnsent, stageOf } from "@/components/studio/studioJobs";
import { carouselKeyOf, groupCarousels, isCarouselJob } from "@/components/carousel/carouselJobs";
import type { Job } from "@/lib/jobs";

/** a carousel (by any of its slides) still has a slide in flight */
const carouselRunning = (jobs: readonly Job[], j: Job): boolean => {
  const key = carouselKeyOf(j);
  return jobs.some((x) => carouselKeyOf(x) === key && isActive(x));
};
import { isSwapJob } from "@/lib/jobs";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { clearedTitle } from "@/lib/clearFailed";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

type NameRow = { name: string; character: CharacterWithAssets | null };

/** "n sending · keep this tab open" while n > 0; at 0 it keeps the last n and fades out (1.2 s). */
function SendingPill({ n }: { n: number }) {
  const [last, setLast] = useState(n);
  const [gone, setGone] = useState(n === 0);
  if (n > 0 && (n !== last || gone)) {
    setLast(n);
    setGone(false);
  }
  if (gone) return null;
  return (
    <span
      className={`st-sendpill${n === 0 ? " out" : ""}`}
      title="Keep this tab open until the video is queued"
      data-testid="studio-sending-pill"
      onAnimationEnd={() => {
        if (n === 0) setGone(true);
      }}
    >
      <i />
      <b>{last}</b> sending · keep this tab open
    </span>
  );
}

export default function StudioHeader() {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // a carousel counts as ONE item (its group, as the gallery shows it), running while any slide is
  const items = groupCarousels(galleryOf(s.jobs).concat(s.jobs.filter(isCarouselJob))).list;
  const anyImage = items.some((j) => isSwapJob(j) || isCarouselJob(j));
  const running = items.filter((j) => (isCarouselJob(j) ? carouselRunning(s.jobs, j) : isActive(j))).length;
  const sending = items.filter((j) => !isSwapJob(j) && !isCarouselJob(j) && stageOf(j) && j.status !== "error").length;
  // what "Clear failed" clears: failed videos, and cards that never reached the server
  const failedN = items.filter((j) => j.status === "error" && (!isSwapJob(j) || isUnsent(j))).length;
  const noun = anyImage ? (items.length === 1 ? "item" : "items") : items.length === 1 ? "video" : "videos";
  const f = s.videoFilter;

  // The list (2026-09-26): every saved character, then the names only older rows carry (a
  // deleted or renamed character, a person without one) — uncapped, the list scrolls.
  const chars = s.video.characters;
  const known = new Set(chars.map((c) => c.name.toLowerCase()));
  const rows: NameRow[] = [
    ...chars.map((c) => ({ name: c.name, character: c })),
    ...characterNames(items, chars)
      .filter((n) => !known.has(n.toLowerCase()))
      .map((n) => ({ name: n, character: null })),
  ];
  const current = f.kind === "character" ? f.name : null;
  const isCurrent = (n: string) => current !== null && current.toLowerCase() === n.toLowerCase();
  const pick = (next: typeof f) => {
    s.setVideoFilter(next);
    setOpen(false);
  };

  async function clearFailed() {
    if (clearing) return;
    setClearing(true);
    try {
      const n = await s.clearFailed();
      toast({ kind: "ok", title: clearedTitle(n), detail: "still in History" });
    } catch (e) {
      toast({ title: "Couldn't clear the failed videos", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="st-head">
      <span className="st-title">Studio</span>
      <span className="st-sub">
        <span className="num">{items.length}</span> {noun} · <span className="num">{running}</span> running
      </span>
      <SendingPill n={sending} />
      <span className="st-spacer" />
      <div className="st-filters" role="group" aria-label="Filter the gallery">
        <span
          style={{ position: "relative", display: "flex", minWidth: 0 }}
          // Esc closes the list and hands focus back to the trigger; preventDefault so the bar's
          // own Esc (VideoBar: "closes the topmost layer") leaves its layers alone
          onKeyDown={(e) => {
            if (e.key !== "Escape" || !open) return;
            e.preventDefault();
            setOpen(false);
            triggerRef.current?.focus();
          }}
        >
          <button
            ref={triggerRef}
            type="button"
            className={`st-pill${f.kind !== "failed" ? " on" : ""}`}
            style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }}
            aria-haspopup="listbox"
            aria-expanded={open}
            title={current ? `${current} · pick a character` : "Pick a character"}
            data-testid="studio-char-filter"
            // the Popover closes on an outside mousedown — the trigger is outside it, so without
            // this a click on the open trigger would close it and the click would reopen it
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setOpen((o) => !o)}
          >
            {current ?? "All characters"} ▾
          </button>
          <Popover open={open} onClose={() => setOpen(false)} style={{ left: "auto", right: 0, width: "auto", padding: 0 }}>
            <div className="st-charpick" role="listbox" aria-label="Filter by character" data-testid="studio-char-filter-list">
              <div className="list">
                <button type="button" role="option" aria-selected={current === null} autoFocus={current === null} className={`st-charrow${current === null ? " on" : ""}`} onClick={() => pick({ kind: "all" })}>
                  <i />
                  <span className="nm">All characters</span>
                  {current === null && <span className="ok">✓</span>}
                </button>
                {rows.map(({ name, character }) => {
                  const on = isCurrent(name);
                  const avatar = character ? characterAvatar(character) : null; // display only (R12)
                  return (
                    <button key={name.toLowerCase()} type="button" role="option" aria-selected={on} autoFocus={on} className={`st-charrow${on ? " on" : ""}`} onClick={() => pick({ kind: "character", name })}>
                      {avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbUrl(avatar, 64)} alt="" onError={thumbFallback} />
                      ) : (
                        <i />
                      )}
                      <span className="nm">{name}</span>
                      {!character && <span className="g">older videos</span>}
                      {on && <span className="ok">✓</span>}
                    </button>
                  );
                })}
                {rows.length === 0 && <span className="empty">No characters yet.</span>}
              </div>
            </div>
          </Popover>
        </span>
        {failedN > 0 && (
          <button
            type="button"
            className="st-link"
            style={{ fontSize: "var(--t-xs)", alignSelf: "center", marginLeft: 6, opacity: clearing || failedN === 0 ? 0.45 : undefined }}
            disabled={clearing || failedN === 0}
            title="Hide these failed videos here and on the character pages — History keeps them"
            data-testid="studio-clear-failed"
            onClick={() => void clearFailed()}
          >
            {clearing ? "Clearing…" : `Clear failed (${failedN})`}
          </button>
        )}
      </div>
      <SpendChip />
    </div>
  );
}
