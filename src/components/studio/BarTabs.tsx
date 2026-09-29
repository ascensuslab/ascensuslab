"use client";

// The tab row above the generation bar (docs/REDESIGN_2026-09.md §5 R1; Studio › Image, 2026-09-29 —
// design/…/handoff-image/IMAGE.md "Placement"): "Video · Wan 3.0" | "Image · Qwen 2.1", on the
// store's bar mode (useStudio().mode / setMode, kept in localStorage["rs.bar.mode"]). The selected
// tab is the raised pill, the other the glass `.off` one; ← / → switch (roving tabindex). Each bar
// renders the row itself (VideoBar, ImageBar — StudioNext mounts one of them), so a keyboard switch
// remounts the row: `refocus` hands the focus to the new row's selected tab.
// Phone (≤ 700 px): no tab row — the bar sheet's header carries PhoneModeSeg (Video | Image) instead;
// a switch from the EXPANDED sheet keeps the new bar's sheet open (takeSheetCarry).

import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";
import { useStudio, type BarMode } from "@/components/studio/useStudioState";

const TABS: { mode: BarMode; label: string; k: string }[] = [
  { mode: "video", label: "Video", k: "Wan 3.0" },
  { mode: "image", label: "Image", k: "Qwen 2.1" },
];

/** the model under each mode's name (the phone sheet's header) */
export const MODE_MODEL: Record<BarMode, string> = { video: "Wan 3.0", image: "Qwen 2.1" };

// a keyboard switch remounts the row (the other bar mounts): its selected tab takes the focus
let refocus = false;
// phone: a switch from the expanded sheet opens the other bar's sheet too
let sheetCarry = false;
/** (event handlers only — never during render) */
function carry(next: { refocus?: boolean; sheet?: boolean }) {
  if (next.refocus !== undefined) refocus = next.refocus;
  if (next.sheet !== undefined) sheetCarry = next.sheet;
}
/** The phone bar's first render: open the sheet when the switch came from an open one (once). */
export function takeSheetCarry(): boolean {
  const open = sheetCarry;
  carry({ sheet: false });
  return open;
}

export default function BarTabs() {
  const s = useStudio();
  const on = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!refocus) return;
    carry({ refocus: false });
    on.current?.focus();
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.mode === s.mode);
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
    if (next.mode === s.mode) return;
    carry({ refocus: true });
    s.setMode(next.mode);
  };
  return (
    <div className="st-bar-tabs" role="tablist" aria-label="Generate">
      {TABS.map((t) => {
        const sel = t.mode === s.mode;
        return (
          <button
            key={t.mode}
            ref={sel ? on : undefined}
            type="button"
            role="tab"
            aria-selected={sel}
            tabIndex={sel ? 0 : -1}
            className={sel ? undefined : "off"}
            data-mode={t.mode}
            onClick={() => s.setMode(t.mode)}
            onKeyDown={onKey}
          >
            {t.label} <span className="k">{t.k}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Phone only: Video | Image as a seg in the bar sheet's header (a tap never opens / closes the
 *  sheet). `open` = the sheet is expanded — the other bar mounts expanded too. */
export function PhoneModeSeg({ open }: { open?: boolean }) {
  const s = useStudio();
  const pick = (e: MouseEvent, m: BarMode) => {
    e.stopPropagation();
    if (m === s.mode) return;
    carry({ sheet: !!open });
    s.setMode(m);
  };
  return (
    <span className="st-seg st-pmode" role="tablist" aria-label="Generate">
      {TABS.map((t) => (
        <button
          key={t.mode}
          type="button"
          role="tab"
          aria-selected={t.mode === s.mode}
          className={t.mode === s.mode ? "on" : undefined}
          onClick={(e) => pick(e, t.mode)}
        >
          {t.label}
        </button>
      ))}
    </span>
  );
}
