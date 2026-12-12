"use client";

// VA1 (2026-12-12, docs/changes/2026-12-12-view-as-manager-va1.md): the notice on top of every page while an owner views
// the site as a manager (lib/viewAs.ts). The floating view control's glass object (hairline.css .vt + .vt-glass: radius
// 6, padding 2, 36 high, the --m-panel glass with its ring and shadow): an amber status dot, the words, a hairline
// divider and one quiet button, Back to owner view (the cookie gone, the page loaded again). Drawn outside .st-app at z
// 200, so the lightbox, the Library and dialogs never cover it.
// Where: in the middle of the strip's free space (its .hl-spacer, measured — the tabs' lit label and the running link
// change its width) when the notice fits there with 12 px either side; otherwise (a narrow window, the phone) centred just
// under the strip. It is drawn once it is placed (hidden for the first frame), so it never jumps on a page load.
// The account menu's row turns the mode on (AccountMenu.tsx).

import { useLayoutEffect, useRef, useState } from "react";
import { VIEW_AS_COPY, viewAsCookieLine } from "@/lib/viewAs";

/** turn the mode on / off in this browser, then load the page again (the layout reads the gates again — never in place) */
export function setViewAs(on: boolean): void {
  document.cookie = viewAsCookieLine(on, window.location.protocol === "https:");
  window.location.reload();
}

/** where the notice sits: the centre x of the strip's free space, or under the strip (null) */
export type NoticeSpot = { left: number } | null;
/** the gap kept to the tabs and to the right group */
const SPOT_GAP = 12;

/** the strip's free space fits a notice this wide → its centre; else under the strip (pure) */
export function spotOf(space: { left: number; width: number } | null, noticeWidth: number): NoticeSpot {
  if (!space || space.width < noticeWidth + 2 * SPOT_GAP) return null;
  return { left: Math.round(space.left + space.width / 2) };
}

/** the notice's markup, pure (the team golden renders it); `placed` false = measured but not yet drawn */
export function ViewAsNoticeView({ busy = false, onBack, spot = null, placed = true, rootRef }: { busy?: boolean; onBack?: () => void; spot?: NoticeSpot; placed?: boolean; rootRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={rootRef}
      className="va-float"
      role="status"
      data-view-as=""
      data-spot={spot ? "strip" : "under"}
      style={spot || !placed ? { ...(spot ? { left: spot.left } : {}), ...(placed ? {} : { visibility: "hidden" as const }) } : undefined}
    >
      <div className="vt">
        <span className="vt-glass" aria-hidden />
        <span className="va-l" title={VIEW_AS_COPY.noticeTitle}>
          <i className="va-dot" aria-hidden />
          {VIEW_AS_COPY.notice}
        </span>
        <span className="vt-div" aria-hidden />
        <button type="button" className="vt-b va-b" disabled={busy} aria-busy={busy || undefined} onClick={onBack} data-view-as-back="">
          {VIEW_AS_COPY.back}
        </button>
      </div>
    </div>
  );
}

export default function ViewAsNotice() {
  const [busy, setBusy] = useState(false);
  const [spot, setSpot] = useState<NoticeSpot>(null);
  const [placed, setPlaced] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const space = document.querySelector<HTMLElement>(".hl-strip > .hl-spacer");
    const place = () => {
      const r = space?.getBoundingClientRect();
      setSpot(spotOf(r && r.width > 0 ? { left: r.left, width: r.width } : null, el.offsetWidth));
      setPlaced(true);
    };
    place();
    const ro = new ResizeObserver(place);
    if (space) ro.observe(space);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);
  return (
    <ViewAsNoticeView
      rootRef={ref}
      spot={spot}
      placed={placed}
      busy={busy}
      onBack={() => {
        setBusy(true);
        setViewAs(false);
      }}
    />
  );
}
