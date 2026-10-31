"use client";

// The Studio — one mode's screen (slice ST1, 2026-10-17 — round 10 CHANGES §2; ST3 added Image; round 11, slice SR1,
// 2026-10-31 — the handoff studio-round-11/CHANGES.md §1.3 + opus5-changes/2026-10-31-studio-round-11/BRIEF.md decisions
// 1–3: the Video ∣ Image ∣ Carousel switch is gone — the front door at /studio is where a mode is picked, and the mode IS
// the model). The route (src/app/(app)/studio/[mode]/page.tsx) hands the path: wan | seedance | image | carousel. Under
// the strip: the mode row (52 high: `‹ Studio` back to the door · a divider · the mode's name as the h1 · the source line
// — where the clip / the photo came from, else the mode's one line · Start over, hidden when the page is empty), then the
// three flush panes (inputs 360 ∣ the middle 540 ∣ the stage). Wan 3.0 and Seedance 2.5 both draw <VideoMode/> with
// `model` (the prop contract with SR2 — VideoMode locks the draft's model to it), each with its own draft (useStudio
// keyOf: `<user>|seedance` → the `.seedance` key; Wan keeps round 10's `.video`); Image and Carousel are as before.
// Phone (§9): no mode row — the strip
// becomes a pushed one (Back → the door, the mode's name, Start over; the Studio tab stays lit); each mode draws its tabs
// and its action bar above the tab bar.
// VT2 (2026-10-25 — opus5-changes/2026-10-25-view-tools/BRIEF.md §3, Daniel's change B): the floating control with the
// sound button ALONE (the app's one volume — the stage's clips play at it); the desktop only.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo } from "react";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import type { PushedStripProps } from "@/components/shell/PhoneStrip";
import { SoundTool, ViewToolsView, useViewTools } from "@/components/shell/ViewTools";
import { useAccount } from "@/components/shell/AppShell";
import { useIsPhone } from "@/lib/useIsPhone";
import { STUDIO_COPY, bulkSourceLineOf, modeHref, readStudioParams, sourceLineOf, type StudioPath } from "@/components/studio/studioView";
import type { StudioKey } from "@/components/studio/prepareView";
import { MODE_NAMES, MODE_ROW_COPY, studioUserOf } from "@/components/studio/door/doorView";
import * as St from "@/components/studio/useStudio";
import * as Car from "@/components/studio/useCarousel";
import { carouselSourceLineOf } from "@/components/studio/carouselView";
import VideoMode from "@/components/studio/VideoMode";
import CarouselMode from "@/components/studio/CarouselMode";
import * as Im from "@/components/studio/useImage";
import ImageMode from "@/components/studio/ImageMode";
import BulkMode from "@/components/studio/bulk/BulkMode";

/** the mode row (§1.3): ‹ Studio · the mode's name (h1) · [a tag — the bulk's `Bulk`, SR4] · the source line · Start over
 *  (hidden when the page is empty; it costs nothing) */
export function ModeRow({ path, source, empty, onStartOver, tag = null }: { path: StudioPath; source: string; empty: boolean; onStartOver: () => void; tag?: string | null }) {
  return (
    <div className="sv-moderow">
      <Link href="/studio" className="sv-back" title={MODE_ROW_COPY.backTitle} data-back>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {MODE_ROW_COPY.back}
      </Link>
      <span className="sv-div" aria-hidden="true" />
      <h1>{MODE_NAMES[path]}</h1>
      {tag && <span className="sv-tag">{tag}</span>}
      <span className="src">{source || MODE_ROW_COPY.idle[path]}</span>
      <span className="sp" />
      {!empty && (
        <button type="button" className="sv-startover" onClick={onStartOver} data-start-over>
          {STUDIO_COPY.startOver}
        </button>
      )}
    </div>
  );
}

/** §9 the phone (not drawn; Fable 2026-10-31): the mode row becomes a pushed strip — Back → the door, the mode's name, Start
 *  over on its right (the desktop's quiet button; hidden when the page is empty) — and the Studio tab stays lit */
export function phoneStripOf(path: StudioPath, empty: boolean, onStartOver: () => void): PushedStripProps {
  return {
    title: MODE_NAMES[path], back: "/studio", tab: true,
    ...(empty ? {} : {
      actions: (
        <button type="button" className="sv-startover" onClick={onStartOver} data-start-over>
          {STUDIO_COPY.startOver}
        </button>
      ),
    }),
  };
}

export default function StudioPage({ path }: { path: StudioPath }) {
  const sp = useSearchParams();
  const router = useRouter();
  const search = sp?.toString() ?? "";
  const params = useMemo(() => readStudioParams(search, path), [search, path]);
  const mode = params.mode;
  /** decision 1: the mode is the model (Video's panes) */
  const model: StudioKey = path === "seedance" ? "seedance" : "wan";
  const phone = useIsPhone();
  const user = studioUserOf(useAccount());
  /** the Video store's identity: Seedance keeps its own draft (useStudio keyOf: "<user>|seedance" → the .seedance key) */
  const videoUser = path === "seedance" ? `${user}|seedance` : user;
  // the hand-off from the address (a new reel / character starts a fresh draft)
  useEffect(() => {
    const q = search ? `?${search}` : "";
    if (mode === "video") St.begin(videoUser, q);
    else if (mode === "image") Im.begin(user, q);
    else Car.begin(user, q);
  }, [user, videoUser, search, mode]);
  const s = St.useStudioStore();
  const d = s.draft;
  // VideoMode mounts once the store holds THIS mode's draft: a child's effects run before this page's begin(), and
  // VideoMode's model lock (an effect) must never touch — nor its debounced save write — the other mode's draft
  const videoReady = s.user === videoUser;
  // round 11 (SR4 — BRIEF decision 4): the Wan draft is a bulk (`?reels=` — the table; `?open=3` — a reel on the single screen)
  const bulk = videoReady && path === "wan" ? s.bulk : null;
  const c = St.characterOf(d.characterId);
  const cs = Car.useCarouselStore();
  const cd = cs.draft;
  const is = Im.useImageStore();
  const id = is.draft;
  useViewTools(
    phone ? null : (
      <ViewToolsView>
        <SoundTool />
      </ViewToolsView>
    ),
  );
  // Start over empties the page and the address's hand-off (a reload would bring the reel back)
  const startOver = useCallback(() => {
    if (mode === "image") {
      Im.startOver();
      if (params.photo || params.for || params.from) router.replace(modeHref(path));
      return;
    }
    if (mode === "carousel") {
      Car.startOver();
      if (params.photo || params.for || params.from) router.replace(modeHref(path));
      return;
    }
    St.startOver();
    if (params.reel || params.reels || params.open || params.for || params.from) router.replace(modeHref(path));
  }, [mode, path, params, router]);
  const empty =
    mode === "video" ? !bulk && !d.clip && !d.prompt && !d.characterId && !s.clipBusy
    : mode === "image" ? !id.photo && !id.prompt && !id.characterId && !id.runId && !is.photoBusy
    : !cd.photo && !cd.characterId && !cd.runId && !cs.photoBusy;
  // phone: a pushed strip in place of the mode row (phoneStripOf)
  const pushed = useMemo(() => (phone ? phoneStripOf(path, empty, startOver) : null), [phone, path, empty, startOver]);
  usePushedStrip(pushed);
  const source =
    bulk ? bulkSourceLineOf(bulk, s.view, St.characterOf(bulk.shared.characterId)?.name ?? null)
    : mode === "video" ? sourceLineOf(d.clip, c?.name ?? null)
    : mode === "image" ? carouselSourceLineOf(id.photo, St.characterOf(id.characterId)?.name ?? null)
    : carouselSourceLineOf(cd.photo, St.characterOf(cd.characterId)?.name ?? null);
  return (
    <div className={`sv${phone ? " phone" : ""}`} data-mode={mode} data-path={path}>
      {!phone && <ModeRow path={path} source={source} empty={empty} onStartOver={startOver} tag={bulk && s.view === null ? MODE_ROW_COPY.bulk : null} />}
      {mode === "video" ? (bulk ? <BulkMode phone={phone} path={`/studio/${path}`} search={search} /> : videoReady ? <VideoMode key={path} phone={phone} model={model} /> : null) : mode === "image" ? <ImageMode phone={phone} /> : <CarouselMode phone={phone} />}
    </div>
  );
}
