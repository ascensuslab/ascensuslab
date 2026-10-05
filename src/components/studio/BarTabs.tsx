"use client";

// The mode control above the generation bar (docs/REDESIGN_2026-09.md §5 R1; Studio › Image, 2026-09-29 —
// design/…/handoff-image/IMAGE.md "Placement"), on the store's bar mode (useStudio().mode / setMode, kept in
// localStorage["rs.bar.mode"]). Each bar renders it itself (VideoBar, ImageBar, UpscaleBar — StudioNext mounts
// one of them), so a switch remounts it: `refocus` hands the focus to the new one.
// Studio › Upscale (2026-09-30): the third mode, "Upscale · BytePlus". Daniel, the same day: the desktop row
// (the Video | Image pills until then) is a DROP-UP — ONE trigger in the row's place ("Upscale · BytePlus ▾",
// the selected pill's look) opening the Studio header's own menu ABOVE it (Popover + .st-charpick /
// .st-charrow, the "All characters ▾" list; its bottom edge 6 px over the trigger's top, so it never covers
// the bar), the three modes with the current one ✓; a pick = setMode. Keys: ← / → on the trigger switch the
// mode as the tabs did; ↑ / ↓ / Enter / Space open the menu on the current mode (autoFocus, as the
// header's); in it ↑ / ↓ move, Enter picks, Esc closes (the focus back on the trigger).
// Phone (≤ 700 px): no drop-up — the bar sheet's header carries PhoneModeSeg (Video | Image | Upscale, a seg of
// three); a switch from the EXPANDED sheet keeps the new bar's sheet open (takeSheetCarry).
// Studio › Carousel (2026-10-04, design/handoff-image 4/CAROUSEL.md "ModePill"): the fourth entry, "Carousel ·
// Nano Banana" — in the drop-up and the phone seg (four now).

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Popover } from "@/components/ui/Popover";
import { useStudio, type BarMode } from "@/components/studio/useStudioState";

const TABS: { mode: BarMode; label: string; k: string }[] = [
  { mode: "video", label: "Video", k: "Wan 3.0" },
  { mode: "image", label: "Image", k: "Qwen 2.1" },
  { mode: "upscale", label: "Upscale", k: "BytePlus" },
  { mode: "carousel", label: "Carousel", k: "Nano Banana" },
];

/** the model under each mode's name (the phone sheet's header) */
export const MODE_MODEL: Record<BarMode, string> = { video: "Wan 3.0", image: "Qwen 2.1", upscale: "BytePlus", carousel: "Nano Banana" };

// a switch remounts the row (the other bar mounts): its trigger takes the focus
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

/** Desktop: the mode drop-up above the bar (see the header). */
export default function BarTabs() {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!refocus) return;
    carry({ refocus: false });
    trigger.current?.focus();
  }, []);
  const cur = TABS.find((t) => t.mode === s.mode) ?? TABS[0];
  const pick = (m: BarMode) => {
    setOpen(false);
    if (m === s.mode) return void trigger.current?.focus();
    carry({ refocus: true });
    s.setMode(m);
  };
  // the closed trigger: ← / → switch the mode (the tabs' keys); ↑ / ↓ open the menu
  const onTriggerKey = (e: KeyboardEvent) => {
    if (open) return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.mode === s.mode);
    pick(TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].mode);
  };
  // the open menu: ↑ / ↓ move between the options (wrapping); Enter / Space are the buttons' own
  const onListKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const opts = [...(list.current?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? [])];
    const at = opts.findIndex((b) => b === document.activeElement);
    const next = at < 0 ? 0 : (at + (e.key === "ArrowDown" ? 1 : opts.length - 1)) % opts.length;
    opts[next]?.focus();
  };
  return (
    <div className="st-bar-mode">
      <span
        className="st-modedrop"
        // Esc closes the menu and hands the focus back to the trigger; preventDefault so the bar's own
        // Esc ("closes the topmost layer") leaves its layers alone — the header dropdown's way
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !open) return;
          e.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }}
      >
        <button
          ref={trigger}
          type="button"
          className={`st-modetrig${open ? " open" : ""}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          title="Generate with · pick a mode"
          data-mode={cur.mode}
          data-testid="bar-mode-trigger"
          // the Popover closes on an outside mousedown — the trigger is outside it (the header's fix)
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={onTriggerKey}
        >
          {cur.label} <span className="k">· {cur.k}</span> <i aria-hidden>▾</i>
        </button>
        {/* the drop-up: the header's Popover, its bottom edge 6 px above the trigger's top */}
        <Popover open={open} onClose={() => setOpen(false)} style={{ top: "auto", bottom: "calc(100% + 6px)", left: 0, width: "auto", minWidth: "100%", padding: 0 }}>
          <div ref={list} className="st-charpick st-modepick" role="listbox" aria-label="Generate with" data-testid="bar-mode-list" onKeyDown={onListKey}>
            <div className="list">
              {TABS.map((t) => {
                const on = t.mode === s.mode;
                return (
                  <button
                    key={t.mode}
                    type="button"
                    role="option"
                    aria-selected={on}
                    autoFocus={on}
                    className={`st-charrow${on ? " on" : ""}`}
                    data-mode={t.mode}
                    onClick={() => pick(t.mode)}
                  >
                    <span className="nm">{t.label}</span>
                    <span className="g">{t.k}</span>
                    <span className="ok" aria-hidden>
                      {on ? "✓" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </Popover>
      </span>
    </div>
  );
}

/** Phone only: Video | Image | Upscale as a seg in the bar sheet's header (a tap never opens / closes the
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
