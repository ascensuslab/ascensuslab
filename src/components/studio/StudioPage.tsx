"use client";

// The Studio — the skeleton (slice ST1, 2026-10-17 — CHANGES §2 "one page, two modes"; Daniel picked direction A and
// "next to Feed"; ST3 adds Image between them — a Qwen 2.1 swap by hand). Under the strip: the mode row (52 high: the switch Video ∣ Image ∣ Carousel — links —, the source line,
// Start over), then the three flush panes split by hairlines (inputs 360 ∣ the middle 540 ∣ the stage), the ambient the
// clip's blurred still. It renders <VideoMode/> or <CarouselMode/> (ST2 — its hand-off, source line and Start over here) by `?mode=`; switching keeps each mode's
// draft (per user, per mode — useStudio.ts). Phone (§9): the header carries the Video ∣ Image ∣ Carousel switch
// (useStripSwitch); each mode draws its tabs and its action bar above the tab bar.
// VT2 (2026-10-25 — opus5-changes/2026-10-25-view-tools/BRIEF.md §3, Daniel's change B): the floating control with the
// sound button ALONE (the app's one volume — the stage's clips play at it); the desktop only (the phone's Prepare / Run
// bar keeps the corner above the tab bar). Nothing else of the Studio's layout changes.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import Segmented from "@/components/shell/Segmented";
import { useStripSwitch } from "@/components/shell/phoneSlots";
import { SoundTool, ViewToolsView, useViewTools } from "@/components/shell/ViewTools";
import { useAccount } from "@/components/shell/AppShell";
import { useIsPhone } from "@/lib/useIsPhone";
import { STUDIO_COPY, modeHref, readStudioParams, sourceLineOf, type StudioMode } from "@/components/studio/studioView";
import * as St from "@/components/studio/useStudio";
import * as Car from "@/components/studio/useCarousel";
import { carouselSourceLineOf } from "@/components/studio/carouselView";
import VideoMode from "@/components/studio/VideoMode";
import CarouselMode from "@/components/studio/CarouselMode";
import * as Im from "@/components/studio/useImage";
import ImageMode from "@/components/studio/ImageMode";

const MODES: StudioMode[] = ["video", "image", "carousel"];

/** the mode switch (desktop: 30 high in the mode row; phone: the header's 32) — links between the two modes */
export function ModeSwitch({ mode, phone = false }: { mode: StudioMode; phone?: boolean }) {
  if (phone) return <Segmented label={STUDIO_COPY.modeLabel} value={mode} items={MODES.map((k) => ({ key: k, label: STUDIO_COPY.modes[k], href: modeHref(k) }))} />;
  return (
    <nav className="sv-modes" aria-label={STUDIO_COPY.modeLabel}>
      {MODES.map((k) => (
        <Link key={k} href={modeHref(k)} className={k === mode ? "on" : undefined} aria-current={k === mode ? "page" : undefined} data-mode-link={k}>
          {STUDIO_COPY.modes[k]}
        </Link>
      ))}
    </nav>
  );
}

/** the mode row (§2): the switch, the source line, Start over (hidden when the page is empty; it costs nothing) */
export function ModeRow({ mode, source, empty, onStartOver }: { mode: StudioMode; source: string; empty: boolean; onStartOver: () => void }) {
  return (
    <div className="sv-moderow">
      <ModeSwitch mode={mode} />
      {source && <span className="src">{source}</span>}
      <span className="sp" />
      {!empty && (
        <button type="button" className="sv-startover" onClick={onStartOver} data-start-over>
          {STUDIO_COPY.startOver}
        </button>
      )}
    </div>
  );
}

export default function StudioPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const search = sp?.toString() ?? "";
  const params = useMemo(() => readStudioParams(search), [search]);
  const phone = useIsPhone();
  const account = useAccount();
  const user = (account.email || account.name || "me").toLowerCase();
  // the hand-off from the address (a new reel / character starts a fresh Video draft)
  useEffect(() => {
    if (params.mode === "video") St.begin(user, search ? `?${search}` : "");
    else if (params.mode === "image") Im.begin(user, search ? `?${search}` : "");
    else Car.begin(user, search ? `?${search}` : "");
  }, [user, search, params.mode]);
  const s = St.useStudioStore();
  const d = s.draft;
  const c = St.characterOf(d.characterId);
  const cs = Car.useCarouselStore();
  const cd = cs.draft;
  const is = Im.useImageStore();
  const id = is.draft;
  const switchNode = useMemo(() => <ModeSwitch mode={params.mode} phone />, [params.mode]);
  useStripSwitch(phone ? switchNode : null);
  useViewTools(
    phone ? null : (
      <ViewToolsView>
        <SoundTool />
      </ViewToolsView>
    ),
  );
  // Start over empties the page and the address's hand-off (a reload would bring the reel back)
  const startOver = () => {
    if (params.mode === "image") {
      Im.startOver();
      if (params.photo || params.for || params.from) router.replace(modeHref("image"));
      return;
    }
    if (params.mode === "carousel") {
      Car.startOver();
      if (params.photo || params.for || params.from) router.replace(modeHref("carousel"));
      return;
    }
    St.startOver();
    if (params.reel || params.for || params.from) router.replace(modeHref("video"));
  };
  const empty =
    params.mode === "video" ? !d.clip && !d.prompt && !d.characterId && !s.clipBusy
    : params.mode === "image" ? !id.photo && !id.prompt && !id.characterId && !id.runId && !is.photoBusy
    : !cd.photo && !cd.characterId && !cd.runId && !cs.photoBusy;
  const source =
    params.mode === "video" ? sourceLineOf(d.clip, c?.name ?? null)
    : params.mode === "image" ? carouselSourceLineOf(id.photo, St.characterOf(id.characterId)?.name ?? null)
    : carouselSourceLineOf(cd.photo, St.characterOf(cd.characterId)?.name ?? null);
  return (
    <div className={`sv${phone ? " phone" : ""}`} data-mode={params.mode}>
      {!phone && <ModeRow mode={params.mode} source={source} empty={empty} onStartOver={startOver} />}
      {params.mode === "video" ? <VideoMode phone={phone} /> : params.mode === "image" ? <ImageMode phone={phone} /> : <CarouselMode phone={phone} />}
    </div>
  );
}
