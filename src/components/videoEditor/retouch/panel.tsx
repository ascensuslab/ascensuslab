"use client";
// The panel of the lightbox's quick video retouch (LE2, 2026-12-05): it takes the Details panel's place (desktop) or
// fills the phone's sheet. Only the retouch tools of the CRM editor's Retouch panel — Body, Face, Skin (with their own
// presets: the cards); Color, Film, Detail, Stabilize and the Presets grid stay in the agency CRM's full editor.
// A segmented track (a dot = the tab changes something), the tab (scrolling under the track), and "Reset <tab>" — the
// photo retouch's panel, piece for piece (LE3). Every change is undoable (the lightbox's Undo / Redo); a slider drag is
// one step.
import { useMemo, useState } from "react";
import { resetTabFx, tabActive, TAB_LABELS, TAB_STORAGE_KEY, fxOf, replaceClipFx, type RetouchTab } from "./labels";
import { QuietButton, RetouchProvider, ZoneMemoryProvider, cx, type RetouchState } from "./retouch-ui";
import { TabBody } from "./tab-body";
import { TabFace } from "./tab-face";
import { TabSkin } from "./tab-skin";

export const PANEL_TABS = ["body", "face", "skin"] as const;
export type PanelTab = (typeof PANEL_TABS)[number];

const BODIES = { body: TabBody, face: TabFace, skin: TabSkin } as const;

function readTab(): PanelTab {
  try {
    const v = localStorage.getItem(TAB_STORAGE_KEY);
    return (PANEL_TABS as readonly string[]).includes(v ?? "") ? (v as PanelTab) : "body";
  } catch {
    return "body";
  }
}

export function RetouchPanel({ state, phone }: { state: RetouchState; phone: boolean }) {
  const [tab, setTab] = useState<PanelTab>(readTab);
  // the chosen zone of each tab, kept across tabs while the panel is open
  const [zones, setZones] = useState<Readonly<Record<string, string>>>({});
  const zoneMemory = useMemo(() => ({ get: (t: string) => zones[t], set: (t: string, path: string) => setZones((z) => ({ ...z, [t]: path })) }), [zones]);
  const pick = (t: PanelTab) => {
    setTab(t);
    try { localStorage.setItem(TAB_STORAGE_KEY, t); } catch { /* storage blocked */ }
  };
  const { L, fx, item, still } = state;
  const reset = resetTabFx(fx, tab as RetouchTab, { still });
  const Body = BODIES[tab];
  return (
    <RetouchProvider value={state}>
      <ZoneMemoryProvider value={zoneMemory}>
        <div className={cx("vr-panel", phone && "phone")} data-video-retouch="">
          <div className="vr-seg" role="tablist" aria-label={L("Retouch")}>
            {PANEL_TABS.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : undefined} onClick={() => pick(t)}>
                {L(TAB_LABELS[t])}
                {tabActive(fx, t, { still }) && <i aria-hidden className="dot" />}
              </button>
            ))}
          </div>
          <div className="vr-tab" role="tabpanel">
            <Body />
            <div className="vr-reset">
              <QuietButton
                disabled={!reset.changed}
                onClick={() => state.act((p) => replaceClipFx(p, item.id, resetTabFx(fxOf(p, item.id), tab as RetouchTab, { still }).next, { still }))}
              >
                {L("Reset {tab}").replace("{tab}", L(TAB_LABELS[tab]).toLowerCase())}
              </QuietButton>
            </div>
          </div>
        </div>
      </ZoneMemoryProvider>
    </RetouchProvider>
  );
}
