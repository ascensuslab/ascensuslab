"use client";

// The mode control above the Bulk bar, on the Bulk store's mode (useBulk().mode / setMode, kept in
// localStorage["rs.bulk.mode"]). Each screen renders it itself (ClipsScreen, PhotosScreen, UpscaleScreen —
// BulkNext mounts one of them), so a switch remounts it: `refocus` hands the focus to the new one.
// Bulk › Upscale (2026-09-30, Daniel: "make the dropdown on the generation bar for Bulk too"): the
// "Clips · Wan 3.0" | "Photos · Qwen 2.1" pills (2026-09-29) became Studio's DROP-UP (BarTabs.tsx as built)
// with three modes (a fourth since 2026-10-04: "Carousels · Nano Banana", docs/BULK_CAROUSELS.md) — ONE trigger in the row's place ("Upscale · BytePlus ▾", the selected pill's look)
// opening the Studio header's own menu ABOVE it (Popover + .st-charpick / .st-charrow; its bottom edge
// 6 px over the trigger's top, so it never covers the bar), the current mode ✓; a pick = setMode. Keys as
// Studio's: ← / → on the trigger switch the mode; ↑ / ↓ / Enter / Space open the menu on the current mode
// (autoFocus); in it ↑ / ↓ move (wrapping), Enter picks, Esc closes (the focus back on the trigger).
// The same markup and classes as BarTabs (stone.css "upscale 2026-09-30" block) — BarTabs reads Studio's
// store, so it can't be mounted here. Bulk's own rule: while a Queue run is on (uploading / creating the
// batch) the run stays on its screen — the other modes are disabled in the menu and ← / → do nothing.
// Desktop only (Bulk is behind PhoneGate).

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Popover } from "@/components/ui/Popover";
import { useBulk, type BulkMode } from "@/components/bulk/useBulkStaging";

const TABS: { mode: BulkMode; label: string; k: string }[] = [
  { mode: "clips", label: "Clips", k: "Wan 3.0" },
  { mode: "photos", label: "Photos", k: "Qwen 2.1" },
  { mode: "upscale", label: "Upscale", k: "BytePlus" },
  { mode: "carousels", label: "Carousels", k: "Nano Banana" },
];

/** the model under each mode's name (the header's sub line) */
export const BULK_MODE_MODEL: Record<BulkMode, string> = { clips: "Wan 3.0", photos: "Qwen 2.1", upscale: "BytePlus", carousels: "Nano Banana" };

// a switch remounts the control (the other screen mounts): its trigger takes the focus
let refocus = false;
/** (event handlers / effects only — never during render) */
function setRefocus(v: boolean) {
  refocus = v;
}

export default function BulkTabs() {
  const s = useBulk();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // a Queue run stays on its screen
  const busy = s.phase !== "idle" || s.photos.phase !== "idle" || s.upscale.phase !== "idle" || s.carousels.phase !== "idle";
  useEffect(() => {
    if (!refocus) return;
    setRefocus(false);
    trigger.current?.focus();
  }, []);
  const cur = TABS.find((t) => t.mode === s.mode) ?? TABS[0];
  const pick = (m: BulkMode) => {
    setOpen(false);
    if (m === s.mode || busy) return void trigger.current?.focus();
    setRefocus(true);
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
  // the open menu: ↑ / ↓ move between the options (wrapping, the disabled ones skipped); Enter /
  // Space are the buttons' own
  const onListKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const opts = [...(list.current?.querySelectorAll<HTMLButtonElement>("[role=option]:not(:disabled)") ?? [])];
    const at = opts.findIndex((b) => b === document.activeElement);
    const next = at < 0 ? 0 : (at + (e.key === "ArrowDown" ? 1 : opts.length - 1)) % opts.length;
    opts[next]?.focus();
  };
  return (
    <div className="st-bar-mode">
      <span
        className="st-modedrop"
        // Esc closes the menu and hands the focus back to the trigger; preventDefault so the bar's own
        // Esc (its layers, then the grid's selection) leaves them alone — the header dropdown's way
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
          title="Bulk · pick a mode"
          data-mode={cur.mode}
          data-testid="bulk-mode-trigger"
          // the Popover closes on an outside mousedown — the trigger is outside it (the header's fix)
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={onTriggerKey}
        >
          {cur.label} <span className="k">· {cur.k}</span> <i aria-hidden>▾</i>
        </button>
        {/* the drop-up: the header's Popover, its bottom edge 6 px above the trigger's top */}
        <Popover open={open} onClose={() => setOpen(false)} style={{ top: "auto", bottom: "calc(100% + 6px)", left: 0, width: "auto", minWidth: "100%", padding: 0 }}>
          <div ref={list} className="st-charpick st-modepick" role="listbox" aria-label="Bulk" data-testid="bulk-mode-list" onKeyDown={onListKey}>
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
                    disabled={!on && busy}
                    title={!on && busy ? "The batch is being queued — wait for it" : undefined}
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
