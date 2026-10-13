"use client";

// The Workflow editor's phone parts (slice U3 phone, 2026-10-12 — design/handoff-phone-2026-10-12/CHANGES.md §5
// "Workflow editor (`P-Workflow.dc.html`)"; the shell's kit for the strip, the sheets and the action bar). The desktop
// toolbar splits three ways on a phone: the name + badge + "+" (Add a node) + "⋯" in the pushed strip (Editor.tsx's
// usePushedStrip), the preset + status / meta / Save preset in a 44 px sub-bar (here), Run / Stop / Copy 2 ids in the
// 80 px run bar (here). The zoom group floats bottom-right (− · % · + | Fit — pinch is not built). The preset switcher
// opens a menu (300 px, rows 44); "⋯" a one-row menu (Duplicate / Edit a copy with its tooltip as the sub-line); "+" the
// tall "Add a node" sheet (the desktop's Nodes tab at phone sizes).

import { useState, type ReactNode } from "react";
import Sheet from "@/components/shell/Sheet";
import type { CatalogEntry } from "@/lib/models/types";
import type { PresetCard } from "@/lib/workflows/client";
import { LEGEND, NODE_LIBRARY, PHONE_WORDS, TYPE_COLOR, WF_WORDS, copyIdsWord, filterLibrary, nodePrice, presetAria, statusWords, zoomLabel, type LibItem, type ToolbarStatus } from "./screenView";

function Sliders({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
      <path d="M5 7h8 M17 7h2 M5 17h2 M11 17h8 M15 5v4 M9 15v4" />
    </svg>
  );
}

export function PhoneSubBar({ presets, preset, edited, menuOpen, onMenu, status, meta, onSavePreset }: {
  presets: readonly PresetCard[];
  preset: { id: string; name: string } | null;
  edited: boolean;
  menuOpen: boolean;
  onMenu: () => void;
  status: ToolbarStatus | null;
  meta: string | null;
  onSavePreset: () => void;
}) {
  const st = statusWords(status);
  return (
    <div className="hw-psub">
      <span className="hw-glass" aria-hidden />
      {presets.length > 0 ? (
        <button type="button" className={`hw-ppreset${menuOpen ? " open" : ""}`} aria-label={presetAria(preset?.name ?? PHONE_WORDS.noPreset, edited && !!preset)} aria-expanded={menuOpen} onClick={onMenu}>
          <span className="box">
            <span className="mu">{WF_WORDS.preset}</span>
            <span className="nm">{preset?.name ?? PHONE_WORDS.noPreset}</span>
            {edited && preset && <span className="mu">{WF_WORDS.edited}</span>}
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="mu" aria-hidden>
              <path d="M7 10l5 5 5-5" />
            </svg>
          </span>
        </button>
      ) : (
        <span className="hw-pnopreset">{PHONE_WORDS.noPreset}</span>
      )}
      <span className="sp" />
      {st ? (
        <span className="hw-pstatus">
          {st.spark && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z" />
            </svg>
          )}
          <span className="t">{st.text}</span>
          {st.red && <span className="r">{st.red}</span>}
        </span>
      ) : edited && preset ? (
        <button type="button" className="hw-psave" onClick={onSavePreset}>
          <span className="box">{WF_WORDS.savePreset}</span>
        </button>
      ) : meta ? (
        <span className="hw-pmetaline">{meta}</span>
      ) : null}
    </div>
  );
}

export function PhoneZoom({ k, onZoom, onFit, hidden }: { k: number; onZoom: (dir: 1 | -1) => void; onFit: () => void; hidden: boolean }) {
  if (hidden) return null;
  return (
    <div className="hw-pzoom">
      <span className="hw-glass" aria-hidden />
      <button type="button" aria-label={WF_WORDS.zoomOut} onClick={() => onZoom(-1)}>
        −
      </button>
      <span className="v">{zoomLabel(k)}</span>
      <button type="button" aria-label={WF_WORDS.zoomIn} onClick={() => onZoom(1)}>
        +
      </button>
      <span className="dv" aria-hidden />
      <button type="button" className="fit" aria-label={PHONE_WORDS.fitTip} onClick={onFit}>
        {PHONE_WORDS.fit}
      </button>
    </div>
  );
}

/** the run bar (the phone's action bar): Run; Stop while a run lives; Copy N ids + Run after failures */
export function PhoneRunBar({ live, failedIds, onRun, onStop, runDisabled }: { live: boolean; failedIds: readonly string[]; onRun: () => void; onStop: () => void; runDisabled: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="hl-abar hw-prunbar" role="toolbar" aria-label="Actions">
      <span className="hl-glass up" aria-hidden="true" />
      {live ? (
        <button type="button" className="stop" onClick={onStop}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M5 5h14v14H5z" />
          </svg>
          {WF_WORDS.stop}
        </button>
      ) : (
        <>
          {failedIds.length > 0 && (
            <button
              type="button"
              className="ids"
              aria-label={WF_WORDS.copyIdsTip}
              onClick={() => {
                void navigator.clipboard?.writeText(failedIds.join(" ")).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? PHONE_WORDS.copied : copyIdsWord(failedIds.length)}
            </button>
          )}
          <button type="button" className="pri run" disabled={runDisabled} onClick={onRun}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M7 4.5v15l12-7.5z" />
            </svg>
            {WF_WORDS.run}
          </button>
        </>
      )}
    </div>
  );
}

/** the preset menu: left 8 / top 94 (under the sub-bar), 300 wide, rows 44, the open one ticked, the note */
export function PhonePresetMenu({ presets, current, onPick, onClose }: { presets: readonly PresetCard[]; current: string | null; onPick: (p: PresetCard) => void; onClose: () => void }) {
  return (
    <>
      <button type="button" className="hl-popm-scrim" aria-label={PHONE_WORDS.closePresets} onClick={onClose} />
      <section className="hl-popm hl-pop hw-ppmenu" aria-label={WF_WORDS.preset}>
        {presets.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === current} className={p.id === current ? "on" : ""} onClick={() => onPick(p)}>
            <Sliders />
            <span className="nm">{p.name}</span>
            {p.id === current && (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </button>
        ))}
        <span className="rule" aria-hidden />
        <span className="note">{PHONE_WORDS.presetNote}</span>
      </section>
    </>
  );
}

/** the ⋯ menu: one row — Duplicate (Yours) / Edit a copy (System), its tooltip as the sub-line (phones have no hover) */
export function PhoneMoreMenu({ system, onCopy, onClose }: { system: boolean; onCopy: () => void; onClose: () => void }) {
  return (
    <>
      <button type="button" className="hl-popm-scrim" aria-label={PHONE_WORDS.closeMenu} onClick={onClose} />
      <section className="hl-popm hl-pop hw-pmore" aria-label={PHONE_WORDS.more}>
        <button
          type="button"
          onClick={() => {
            onClose();
            onCopy();
          }}
        >
          <span className="l">{system ? WF_WORDS.editCopy : WF_WORDS.duplicate}</span>
          <span className="s">{system ? WF_WORDS.editCopyTip : WF_WORDS.duplicateTip}</span>
        </button>
      </section>
    </>
  );
}

/** "Add a node" (the tall sheet): the search, the groups and rows of the desktop's Nodes tab at phone sizes */
export function PhoneAddSheet({ catalog, llmCallUsd, onAdd, onClose }: { catalog: readonly CatalogEntry[] | null; llmCallUsd: number | null; onAdd: (item: LibItem) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const groups = filterLibrary(q, NODE_LIBRARY);
  const rows: ReactNode[] = groups.map((g) => (
    <div key={g.label} className="hw-pagroup">
      <span className="hw-palabel">{g.label}</span>
      {g.items.map((it) => {
        const price = nodePrice(it, { catalog, llmCallUsd });
        return (
          <button key={it.id} type="button" className="hw-parow" onClick={() => onAdd(it)}>
            <span className="glyph" aria-hidden>
              {it.ins.slice(0, 2).map((t, i) => (
                <span key={i} className="i" style={{ background: TYPE_COLOR[t] }} />
              ))}
              <span className="o" style={{ background: TYPE_COLOR[it.out] }} />
            </span>
            <span className="tx">
              <span className="l1">
                <span className="nm">{it.name}</span>
                {price && <span className="pr">{price}</span>}
              </span>
              <span className="ds">{it.desc}</span>
            </span>
          </button>
        );
      })}
    </div>
  ));
  return (
    <Sheet title={PHONE_WORDS.addNode} tall onClose={onClose}>
      <label className="hw-pasearch">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M15.5 15.5L20 20" />
        </svg>
        <input value={q} placeholder={WF_WORDS.searchNodes} aria-label={WF_WORDS.searchNodes} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="hw-pascroll">
        {rows}
        <div className="hw-palegend">
          {LEGEND.map((t) => (
            <span key={t.t}>
              <span className="d" style={{ background: TYPE_COLOR[t.t] }} />
              {t.label}
            </span>
          ))}
        </div>
        <p className="hw-pafoot">{WF_WORDS.footNodes}</p>
      </div>
    </Sheet>
  );
}
