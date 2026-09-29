"use client";

// The tab row above the Bulk bar (2026-09-29, Bulk › Photos): "Clips · Wan 3.0" | "Photos · Qwen 2.1"
// — Studio's BarTabs, on the Bulk store's mode (useBulk().mode / setMode, kept in
// localStorage["rs.bulk.mode"]). The selected tab is the raised pill, the other the glass `.off`
// one; ← / → switch (roving tabindex). Each screen renders the row itself (ClipsScreen,
// PhotosScreen — BulkNext mounts one of them), so a keyboard switch remounts the row: `refocus`
// hands the focus to the new row's selected tab. Desktop only (Bulk is behind PhoneGate).

import { useEffect, useRef, type KeyboardEvent } from "react";
import { useBulk, type BulkMode } from "@/components/bulk/useBulkStaging";

const TABS: { mode: BulkMode; label: string; k: string }[] = [
  { mode: "clips", label: "Clips", k: "Wan 3.0" },
  { mode: "photos", label: "Photos", k: "Qwen 2.1" },
];

/** the model under each mode's name (the header's sub line) */
export const BULK_MODE_MODEL: Record<BulkMode, string> = { clips: "Wan 3.0", photos: "Qwen 2.1" };

// a keyboard switch remounts the row (the other screen mounts): its selected tab takes the focus
let refocus = false;
/** (event handlers / effects only — never during render) */
function setRefocus(v: boolean) {
  refocus = v;
}

export default function BulkTabs() {
  const s = useBulk();
  const on = useRef<HTMLButtonElement>(null);
  const busy = s.phase !== "idle" || s.photos.phase !== "idle"; // a Queue run stays on its screen
  useEffect(() => {
    if (!refocus) return;
    setRefocus(false);
    on.current?.focus();
  }, []);
  const go = (m: BulkMode, fromKey: boolean) => {
    if (m === s.mode || busy) return;
    if (fromKey) setRefocus(true);
    s.setMode(m);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.mode === s.mode);
    go(TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].mode, true);
  };
  return (
    <div className="st-bar-tabs" role="tablist" aria-label="Bulk">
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
            disabled={!sel && busy}
            onClick={() => go(t.mode, false)}
            onKeyDown={onKey}
          >
            {t.label} <span className="k">{t.k}</span>
          </button>
        );
      })}
    </div>
  );
}
