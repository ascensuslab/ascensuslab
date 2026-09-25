"use client";

// Top bar: breadcrumb with the active template, the template chip (opens the
// designed picker popover: quick-fill / full load / save / update / delete),
// credits + buy link.

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useStudio } from "@/components/studio/useStudioState";
import SpendChip from "@/components/costs/SpendChip";
import { Popover, PopoverFooter, PopoverHeader, PopoverItem } from "@/components/ui/Popover";
import Button from "@/components/ui/Button";
import { Banner } from "@/components/ui/feedback";
import { useDevMode } from "@/lib/useDevMode";

export default function TopBar() {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  // Templates are an image feature — no chip (and no crumb) without dev mode.
  const { images } = useDevMode();
  const active = images ? s.activeTemplate : null;

  return (
    <div className="rs-topbar">
      <span className="rs-crumb">
        Studio {active && <b>/ {active.trigger || active.name}</b>}
      </span>
      {images && (
      <span style={{ position: "relative" }}>
        <button type="button" className="rs-chip-template" onClick={() => setOpen((o) => !o)}>
          {active ? `Template · ${active.name}` : "Template · none"}
          {active?.trigger && <span className="trg rs-mono">{active.trigger}</span>}
          <ChevronDown size={12} strokeWidth={2} style={{ color: "var(--rs-text-faint)" }} aria-hidden />
        </button>
        <Popover open={open} onClose={() => setOpen(false)} style={{ width: 320 }}>
          <PopoverHeader>
            <span className="rs-sectionhead">Templates</span>
            <span className="rs-mono" style={{ marginLeft: "auto", fontSize: "var(--rs-t-tag)", color: "var(--rs-text-faint)" }}>
              {s.templates.length}
            </span>
          </PopoverHeader>
          {s.templatesMigrationPending && (
            <div style={{ padding: 10 }}>
              <Banner>templates migration not applied — run the phase-r SQL files</Banner>
            </div>
          )}
          {s.templates.length === 0 && !s.templatesMigrationPending && (
            <div style={{ padding: "12px", fontSize: "var(--rs-t-chip)", color: "var(--rs-text-dim)" }}>
              No templates yet — configure a character (Engine · LoRA + trigger + features) and save.
            </div>
          )}
          {s.templates.map((t) => (
            <PopoverItem
              key={t.id}
              on={t.id === s.activeTemplateId}
              name={t.name}
              meta={t.trigger}
              onClick={() => {
                s.applyTemplateFields(t.id);
                setOpen(false);
              }}
            />
          ))}
          <PopoverFooter>
            {active && (
              <>
                <Button variant="ghost" size="sm" onClick={() => { s.loadTemplate(active); setOpen(false); }} title="apply the whole recipe incl. sampler settings">
                  Load full
                </Button>
                <Button variant="ghost" size="sm" disabled={s.savingTemplate} onClick={() => s.saveTemplate(active)} title="overwrite this template with the current settings">
                  Update
                </Button>
                <Button variant="ghost" size="sm" onClick={() => s.deleteTemplate(active.id)}>
                  Delete
                </Button>
              </>
            )}
            <Button variant="ghost" size="sm" disabled={s.savingTemplate} onClick={() => s.saveTemplate()} title="save the current settings as a new template">
              {s.savingTemplate ? "…" : "Save as…"}
            </Button>
          </PopoverFooter>
        </Popover>
      </span>
      )}
      <span className="rs-spacer" />
      <SpendChip />
    </div>
  );
}
