"use client";

// Bulk top bar: crumb + pick-only template chip (editing templates lives in
// the studio) + credits. Frozen once a batch is live — params froze with it.
// Clips mode (Wan 3.0) has its own Stone header (BulkNext's ClipsScreen); this bar is the
// dev-mode images / video-frames one. ModeSeg = the mode switch both headers show (dev mode).

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useBulk } from "@/components/bulk/useBulkStaging";
import SpendChip from "@/components/costs/SpendChip";
import { Popover, PopoverHeader, PopoverItem } from "@/components/ui/Popover";
import { Banner } from "@/components/ui/feedback";
import { useDevMode } from "@/lib/useDevMode";

/** Images · Video frames · Clips — dev mode only (without it Bulk is clips only). */
export function ModeSeg() {
  const s = useBulk();
  const { images } = useDevMode();
  if (!images || s.activeBatchId) return null;
  const opts = [
    { value: "images" as const, label: "Images" },
    { value: "frames" as const, label: "Video frames" },
    { value: "clips" as const, label: "Clips · Wan 3.0" },
  ];
  return (
    <span className="st-seg" role="radiogroup" aria-label="Bulk mode">
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={s.srcMode === o.value}
          className={s.srcMode === o.value ? "on" : undefined}
          // mid-upload the mode is part of the run
          disabled={s.phase !== "idle"}
          onClick={() => s.setSrcMode(o.value)}
        >
          {o.label}
        </button>
      ))}
    </span>
  );
}

export default function BulkTopBar() {
  const s = useBulk();
  const [open, setOpen] = useState(false);
  const t = s.selectedTemplate;
  const frozen = s.activeBatchId != null;
  // Templates are an image feature — no chip without dev mode.
  const { images } = useDevMode();

  if (s.srcMode === "clips" || !images) {
    return (
      <div className="rs-topbar">
        <span className="rs-crumb">Bulk</span>
        <span className="rs-spacer" />
        <SpendChip />
      </div>
    );
  }

  return (
    <div className="rs-topbar">
      <span className="rs-crumb">
        Bulk {t && <b>/ {t.trigger || t.name}</b>}
      </span>
      <ModeSeg />
      <span style={{ position: "relative" }}>
        <button
          type="button"
          className="rs-chip-template"
          disabled={frozen}
          title={frozen ? "params are frozen with the running batch" : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          {t ? `Template · ${t.name}` : "Template · none"}
          {t?.trigger && <span className="trg rs-mono">{t.trigger}</span>}
          <ChevronDown size={12} strokeWidth={2} style={{ color: "var(--rs-text-faint)" }} aria-hidden />
        </button>
        <Popover open={open} onClose={() => setOpen(false)} style={{ width: 320 }}>
          <PopoverHeader>
            <span className="rs-sectionhead">Templates</span>
            <span
              className="rs-mono"
              style={{ marginLeft: "auto", fontSize: "var(--rs-t-tag)", color: "var(--rs-text-faint)" }}
            >
              {s.templates.length}
            </span>
          </PopoverHeader>
          {s.migrationPending && (
            <div style={{ padding: 10 }}>
              <Banner>templates migration not applied — run the phase-r SQL files</Banner>
            </div>
          )}
          {s.templates.length === 0 && !s.migrationPending && (
            <div style={{ padding: 12, fontSize: "var(--rs-t-chip)", color: "var(--rs-text-dim)" }}>
              No templates yet — dial in a character in the studio and &quot;Save as
              template&quot;; bulk runs from it.
            </div>
          )}
          {s.templates.map((tp) => (
            <PopoverItem
              key={tp.id}
              on={tp.id === s.selectedTemplateId}
              name={tp.name}
              meta={tp.trigger}
              onClick={() => {
                s.selectTemplate(tp.id);
                setOpen(false);
              }}
            />
          ))}
        </Popover>
      </span>
      {/* the Batches ▾ chip died here (Addendum 06) — the drawer supersedes it;
          it survives in the Batch monitor, which has no drawer */}
      <span className="rs-spacer" />
      <SpendChip />
    </div>
  );
}
