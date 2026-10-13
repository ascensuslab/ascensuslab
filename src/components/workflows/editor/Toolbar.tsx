"use client";

// The Workflows toolbar (slice U3a, 2026-10-12; design/handoff-agent-2026-10-12/CHANGES.md §8.3, the prototype
// Workflows.dc.html). 48 px, --m-glass-2 + blur 30 on a CHILD span (the layering rule — CHANGES §1: the Run popover
// and the preset menu are this bar's children and must blur the page, not only the bar), a bottom hairline.
// Left to right: the sidebar toggle · the name · the badge (Yours / System with the lock) · the Preset switcher (a REAL
// menu on the popup glass listing the presets — the prototype only cycles) · Save preset (once a value differs) · the
// meta ("≈ $0.77 a clip · your key"; hidden while a status shows or a preset is edited) · spacer · the status
// (Running · k of n / Done · k of n · m failed / The agent is writing a step) · Copy N ids · Duplicate / Edit a copy ·
// the zoom group · Run / Stop. Strings verbatim (§8.3 copy).

import { useRef, useState, type ReactNode } from "react";
import AnchoredPop from "./AnchoredPop";
import type { PresetCard } from "@/lib/workflows/client";
import { LockIcon } from "./Sidebar";
import { WF_WORDS, copyIdsWord, statusWords, zoomLabel, type ToolbarStatus } from "./screenView";

export default function Toolbar({
  sideOpen,
  onToggleSide,
  name,
  system,
  presets,
  preset,
  edited,
  onPickPreset,
  onSavePreset,
  meta,
  status,
  failedIds,
  onCopyIds,
  onCopy,
  zoom,
  onZoom,
  live,
  onStop,
  onRun,
  runDisabled,
  runTip,
  popover,
}: {
  sideOpen: boolean;
  onToggleSide: () => void;
  name: string;
  system: boolean;
  presets: readonly PresetCard[];
  preset: { id: string; name: string } | null;
  edited: boolean;
  onPickPreset: (p: PresetCard) => void;
  onSavePreset: () => void;
  meta: string | null;
  status: ToolbarStatus | null;
  failedIds: readonly string[];
  onCopyIds: () => void;
  onCopy: () => void;
  zoom: number;
  onZoom: (dir: 1 | -1) => void;
  live: boolean;
  onStop: () => void;
  onRun: () => void;
  runDisabled: boolean;
  runTip?: string;
  /** the Run popover (rendered inside the bar: it blurs the page) */
  popover: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const st = statusWords(status);
  const showMeta = !!meta && !st && !edited;
  return (
    <div className={`hw-bar${sideOpen ? "" : " full"}`}>
      <span className="hw-glass" aria-hidden />
      <button type="button" className="hw-ibtn" title={sideOpen ? WF_WORDS.hideSidebar : WF_WORDS.showSidebar} aria-label={sideOpen ? WF_WORDS.hideSidebar : WF_WORDS.showSidebar} onClick={onToggleSide}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
          <path d="M4 5h16v14H4z M9.5 5v14" />
        </svg>
      </button>
      <span className="hw-name">{name}</span>
      <span className="hw-badge">
        {system && <LockIcon size={9} stroke={2.6} />}
        {system ? WF_WORDS.badgeSystem : WF_WORDS.badgeYours}
      </span>
      {presets.length > 0 && (
        <>
          <button ref={menuRef} type="button" className="hw-presetbtn" title={WF_WORDS.presetSwitchTip} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <span className="mu">{WF_WORDS.preset}</span>
            <span className="nm">{preset?.name ?? WF_WORDS.noPreset}</span>
            {edited && preset && <span className="mu">{WF_WORDS.edited}</span>}
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="mu" aria-hidden>
              <path d="M7 10l5 5 5-5" />
            </svg>
          </button>
          <AnchoredPop anchor={menuRef} open={menu} onClose={() => setMenu(false)}>
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={preset?.id === p.id}
                className={preset?.id === p.id ? "on" : ""}
                onClick={() => {
                  setMenu(false);
                  onPickPreset(p);
                }}
              >
                {p.name}
              </button>
            ))}
          </AnchoredPop>
        </>
      )}
      {edited && preset && (
        <button type="button" className="hw-tbtn sm strong" onClick={onSavePreset}>
          {WF_WORDS.savePreset}
        </button>
      )}
      {showMeta && <span className="hw-meta">{meta}</span>}
      <span className="sp" />
      {st && (
        <span className="hw-status">
          {st.spark && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z" />
            </svg>
          )}
          <span className="t">{st.text}</span>
          {st.red && <span className="r">{st.red}</span>}
        </span>
      )}
      {status?.t === "failed" && failedIds.length > 0 && (
        <button type="button" className="hw-tbtn" title={WF_WORDS.copyIdsTip} onClick={onCopyIds}>
          {copyIdsWord(failedIds.length)}
        </button>
      )}
      <button type="button" className="hw-tbtn" title={system ? WF_WORDS.editCopyTip : WF_WORDS.duplicateTip} onClick={onCopy}>
        {system ? WF_WORDS.editCopy : WF_WORDS.duplicate}
      </button>
      <span className="hw-zoom">
        <button type="button" title={WF_WORDS.zoomOut} aria-label={WF_WORDS.zoomOut} onClick={() => onZoom(-1)}>
          −
        </button>
        <span className="v">{zoomLabel(zoom)}</span>
        <button type="button" title={WF_WORDS.zoomIn} aria-label={WF_WORDS.zoomIn} onClick={() => onZoom(1)}>
          +
        </button>
      </span>
      {live ? (
        <button type="button" className="hw-stop" onClick={onStop}>
          <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M5 5h14v14H5z" />
          </svg>
          {WF_WORDS.stop}
        </button>
      ) : (
        <button type="button" className="hw-run" aria-disabled={runDisabled} title={runTip} onClick={onRun}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M7 4.5v15l12-7.5z" />
          </svg>
          {WF_WORDS.run}
        </button>
      )}
      {popover}
    </div>
  );
}
