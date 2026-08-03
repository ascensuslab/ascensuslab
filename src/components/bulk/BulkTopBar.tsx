"use client";

// Bulk top bar: crumb + pick-only template chip (editing templates lives in
// the studio) + credits. Frozen once a batch is live — params froze with it.

import { useState } from "react";
import Link from "next/link";
import { useBulk } from "@/components/bulk/useBulkStaging";
import { Popover, PopoverHeader, PopoverItem } from "@/components/ui/Popover";
import { Banner } from "@/components/ui/feedback";

export default function BulkTopBar() {
  const s = useBulk();
  const [open, setOpen] = useState(false);
  const t = s.selectedTemplate;
  const frozen = s.activeBatchId != null;

  return (
    <div className="rs-topbar">
      <span className="rs-crumb">
        Bulk {t && <b>/ {t.trigger || t.name}</b>}
      </span>
      <span style={{ position: "relative" }}>
        <button
          type="button"
          className="rs-chip-template"
          disabled={frozen}
          title={frozen ? "params are frozen with the running batch" : undefined}
          style={frozen ? { opacity: 0.55, cursor: "default" } : undefined}
          onClick={() => !frozen && setOpen((o) => !o)}
        >
          {t ? `Template · ${t.name}` : "Template · none"}
          {t?.trigger && <span className="trg rs-mono">{t.trigger}</span>}
          <span style={{ color: "var(--rs-text-faint)" }}>▾</span>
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
      <span className="rs-credits rs-mono">
        <b>{s.credits ?? "—"}</b> credits
      </span>
      <Link href="/credits" style={{ fontSize: "var(--rs-t-small)" }}>
        Buy more
      </Link>
    </div>
  );
}
