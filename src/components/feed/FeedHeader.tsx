"use client";

// The Feed's header (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "StudioHeader → FeedHeader"):
// .st-head with the title "Feed", the sub "31 items · 2 running" (mono counts), then — left to right — "Clear failed (1)",
// "Run…" (RunMenu: a 36 px pill on --surface-2), the character dropdown (a 36 px pill — "All characters ▾" / "<Name> ▾";
// the phone says "All ▾") and SpendChip. No .st-sendpill ("keep this tab open"): the server runs everything.
// The counts and the list are the Studio header's (StudioHeader.tsx, as built): the gallery's set (studioGalleryOf), a
// carousel ONE item (its slides grouped), running while any of its slides is; "Clear failed" clears the failed rows here
// and on the character pages (History keeps them) and every card that never reached the server. The dropdown lists every
// saved character, then the names only older rows carry. Phone (CHANGES.md "Phone"): the header wraps — the title and
// the sub, "Run…" and "All ▾" (stone.css's phone .st-head); "Clear failed" and the spend chip are desktop only.

import { useRef, useState } from "react";
import SpendChip from "@/components/costs/SpendChip";
import { Popover } from "@/components/ui/Popover";
import { toast } from "@/components/ui/feedback";
import RunMenu from "@/components/feed/RunMenu";
import { useStudio } from "@/components/studio/useStudioState";
import { byNewest, studioGalleryOf } from "@/components/studio/VideoGallery";
import { characterNames, isActive, isUnsent } from "@/components/studio/studioJobs";
import { carouselKeyOf, groupCarousels, isCarouselJob } from "@/components/carousel/carouselJobs";
import { isSwapJob, type Job } from "@/lib/jobs";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { clearedTitle } from "@/lib/clearFailed";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";

type NameRow = { name: string; character: CharacterWithAssets | null };

/** a carousel (by any of its slides) still has a slide in flight */
const carouselRunning = (jobs: readonly Job[], j: Job): boolean => {
  const key = carouselKeyOf(j);
  return jobs.some((x) => carouselKeyOf(x) === key && isActive(x));
};

/** The header's counts (pure): the gallery's items (a carousel = one), the running ones, what "Clear failed" clears. */
export function feedCounts(jobs: readonly Job[]): { items: number; running: number; failed: number } {
  const items = groupCarousels(byNewest(studioGalleryOf(jobs))).list;
  return {
    items: items.length,
    running: items.filter((j) => (isCarouselJob(j) ? carouselRunning(jobs, j) : isActive(j))).length,
    // failed videos and runs, and cards that never reached the server (a failed swap row stays — the route clears videos)
    failed: items.filter((j) => j.status === "error" && (!isSwapJob(j) || isUnsent(j))).length,
  };
}

export default function FeedHeader() {
  const s = useStudio();
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const counts = feedCounts(s.jobs);
  const f = s.videoFilter;

  // every saved character, then the names only older rows carry (uncapped, the list scrolls)
  const chars = s.video.characters;
  const known = new Set(chars.map((c) => c.name.toLowerCase()));
  const rows: NameRow[] = [
    ...chars.map((c) => ({ name: c.name, character: c })),
    ...characterNames(studioGalleryOf(s.jobs), chars)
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
      toast({ title: "Couldn't clear the failed items", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="st-head fd-head">
      <span className="st-title">Feed</span>
      <span className="st-sub">
        <span className="num">{counts.items}</span> {counts.items === 1 ? "item" : "items"} · <span className="num">{counts.running}</span> running
      </span>
      <span className="st-spacer" />
      {!phone && counts.failed > 0 && (
        <button
          type="button"
          className="st-link fd-clear"
          disabled={clearing}
          title="Hide these failed items here and on the character pages — History keeps them"
          data-testid="feed-clear-failed"
          onClick={() => void clearFailed()}
        >
          {clearing ? (
            "Clearing…"
          ) : (
            <>
              Clear failed (<span className="num">{counts.failed}</span>)
            </>
          )}
        </button>
      )}
      <RunMenu />
      <span
        className="fd-charwrap"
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
          className="fd-pill"
          aria-haspopup="listbox"
          aria-expanded={open}
          title={current ? `${current} · pick a character` : "Pick a character"}
          data-testid="feed-char-filter"
          // the Popover closes on an outside mousedown — the trigger is outside it
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="nm">{current ?? (phone ? "All" : "All characters")}</span> <span className="car">▾</span>
        </button>
        <Popover open={open} onClose={() => setOpen(false)} style={{ left: "auto", right: 0, width: "auto", padding: 0 }}>
          <div className="st-charpick" role="listbox" aria-label="Filter by character" data-testid="feed-char-filter-list">
            <div className="list">
              <button type="button" role="option" aria-selected={current === null} autoFocus={current === null} className={`st-charrow${current === null ? " on" : ""}`} onClick={() => pick({ kind: "all" })}>
                <i />
                <span className="nm">All characters</span>
                {current === null && <span className="ok">✓</span>}
              </button>
              {rows.map(({ name, character }) => {
                const on = isCurrent(name);
                const avatar = character ? characterAvatar(character) : null;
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
      <SpendChip />
    </div>
  );
}
