"use client";

// The Studio panel — a set's way into the Studio (slice SR3, Studio round 11, 2026-10-31 — CHANGES §4.2–4.5,
// Trending-Studio.dc.html / Trending-Mixed / Trending-Collapsed; BRIEF decision 8: it REPLACES the Copy sheet for a set —
// Queue for a set is retired, nothing is paid here). Mounted by Trending's tab and Saved while Select mode is on and the
// set bar's `Do in the Studio` opened it. The words and the rules: panel/panelModel.ts (pure).
//   Desktop: where the Copy sheet sat — right 0, top 48, bottom 0, 360 wide, --m-panel at round 11's denser value with
//     the blur (panel.css), over the grid (the grid doesn't reflow). Header 64: the collapse glyph (H4's — "Collapse —
//     your settings stay") · `Do 7 in the Studio` over `7 reels from Trending`. Body: Where they go (a 2 × 2 radiogroup —
//     the door's pictures 44 × 78, picked / can be picked / greyed with the line that says why), For (the Copy sheet's
//     character chips — useCopyCharacters, the same default rule), the line. Footer: `Open 7 in the Studio →` (black, 40)
//     + `Nothing is paid here. Each reel shows its price in the Studio.`
//   Collapsed (§4.4): the bar at right 16, bottom 16, 392 × 64 — expand · the destination's picture · `Wan 3.0 · 7 reels`
//     over `for Elena/Valentine` · `Open in the Studio`. The set bar stays usable under it.
//   The phone (390, not drawn — BRIEF decision 11, round 10's "sheets for pickers"): the same body in the shell's bottom
//     sheet (its Done reads `Collapse`; the picks stay); no collapsed bar (the action bar's Do in the Studio reopens it).
//   The picks (Where they go, For) live in the H4 store (useCopyData — `dest`, `charPicked`) under the set's key: collapse
//   and reopen, or change the set, and they are as left; Open clears the key, then the page ends Select mode and goes.

import { useEffect, useState, type ReactNode } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { SheetView } from "@/components/shell/Sheet";
import type { ReelsSource } from "@/components/studio/studioView";
import { shortName } from "@/components/trending/copy/copyModel";
import {
  EMPTY_INPUTS,
  clearInputs,
  inputsKey,
  lastUsed,
  loadInputs,
  saveInputs,
  useCopyCharacters,
  useInputsEpoch,
  type CopyCharacter,
  type SheetInputs,
} from "@/components/trending/copy/useCopyData";
import { PANEL_COPY, openHrefOf, panelCharacterOf, panelViewOf, type PanelDest, type PanelView, type SetShape } from "@/components/trending/panel/panelModel";
// panel.css is loaded by the pages that mount the panel (TrendingPage, SavedPage) — the goldens render this file under tsx

const Svg = ({ d, size = 14, sw = 2.2 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
/** the collapse glyph (H4's): two chevrons pointing right; expand: two pointing left; the footer's arrow */
const I_COLLAPSE = "M6 6l6 6-6 6 M13 6l6 6-6 6";
const I_EXPAND = "M18 6l-6 6 6 6 M11 6l-6 6 6 6";
const I_ARROW = "M5 12h14 M13 6l6 6-6 6";

export type PanelChar = Pick<CopyCharacter, "id" | "name" | "avatar">;

/** The panel as drawn — pure (the golden renders it). `collapsed` draws §4.4's bar; `phone` the bottom sheet. */
export function StudioPanelView({ v, chars, charId, collapsed = false, phone = false, canOpen, onPick, onChar, onCollapse, onExpand, onOpen }: {
  v: PanelView;
  /** our characters (null: still loading — the For section waits; [] — none: no For section) */
  chars: readonly PanelChar[] | null;
  charId: string | null;
  collapsed?: boolean;
  phone?: boolean;
  canOpen: boolean;
  onPick: (d: PanelDest) => void;
  onChar: (id: string) => void;
  onCollapse: () => void;
  onExpand: () => void;
  onOpen: () => void;
}) {
  const ch = chars?.find((c) => c.id === charId) ?? null;
  if (collapsed && !phone) {
    return (
      <div className="tp-dock" role="region" aria-label={PANEL_COPY.collapsed} data-studio-dock>
        <button type="button" className="tp-ib" aria-label={PANEL_COPY.expand} title={PANEL_COPY.expand} onClick={onExpand} data-expand>
          <Svg d={I_EXPAND} />
        </button>
        {v.dockPicture && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="pic" src={v.dockPicture} alt="" />
        )}
        <span className="tx">
          <span className="t">{v.dockTitle}</span>
          {ch && <span className="s">{PANEL_COPY.forName(ch.name)}</span>}
        </span>
        <button type="button" className="go" aria-disabled={!canOpen} onClick={canOpen ? onOpen : undefined} data-open-studio>
          {PANEL_COPY.openShort}
        </button>
      </div>
    );
  }
  if (collapsed) return null;
  const body: ReactNode = (
    <>
      <section className="tp-sec">
        <span className="tp-lab">{PANEL_COPY.where}</span>
        <div className="tp-dests" role="radiogroup" aria-label={PANEL_COPY.where}>
          {v.dests.map((d) => (
            <button
              key={d.dest}
              type="button"
              role="radio"
              aria-checked={d.state === "picked"}
              aria-disabled={d.state === "greyed"}
              className={`tp-dest ${d.state}`}
              onClick={d.state === "greyed" ? undefined : () => onPick(d.dest)}
              data-dest={d.dest}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={d.picture} alt="" />
              <span className="tx">
                <span className="n">{d.name}</span>
                <span className={`l${d.strong ? " strong" : ""}`}>{d.line}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
      {(chars === null || chars.length > 0) && (
        <section className="tp-sec">
          <span className="tp-lab">{PANEL_COPY.forLabel}</span>
          <div className="tp-chars" role="radiogroup" aria-label={PANEL_COPY.forWhich}>
            {(chars ?? []).map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={c.id === charId} className={`tp-char${c.id === charId ? " on" : ""}`} onClick={() => onChar(c.id)} data-char={c.id}>
                {c.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbUrl(c.avatar, 64)} alt="" onError={thumbFallback} />
                ) : (
                  <span className="av" />
                )}
                {phone ? shortName(c.name) : c.name}
              </button>
            ))}
          </div>
        </section>
      )}
      {v.explain && <span className="tp-line">{v.explain}</span>}
    </>
  );
  const foot: ReactNode = (
    <>
      <button type="button" className="tp-open" aria-disabled={!canOpen} onClick={canOpen ? onOpen : undefined} data-open-studio>
        {v.openLabel}
        <Svg d={I_ARROW} size={13} sw={2.4} />
      </button>
      <span className="tp-note">{v.note}</span>
    </>
  );
  if (phone) {
    return (
      <SheetView title={v.title} onClose={onCollapse} closeLabel={PANEL_COPY.collapseTip} done={PANEL_COPY.collapse}>
        <div className="tp-psheet" data-studio-panel="phone">
          {v.sub && <span className="tp-psub">{v.sub}</span>}
          {body}
          <div className="tp-pfoot">{foot}</div>
        </div>
      </SheetView>
    );
  }
  return (
    <aside className="tp-panel" aria-label={PANEL_COPY.panel} data-studio-panel>
      <div className="tp-head">
        <button type="button" className="tp-ib" aria-label={PANEL_COPY.collapse} title={PANEL_COPY.collapseTip} onClick={onCollapse} data-collapse>
          <Svg d={I_COLLAPSE} />
        </button>
        <span className="tx">
          <span className="t">{v.title}</span>
          <span className="s">{v.sub}</span>
        </span>
      </div>
      <div className="tp-body">{body}</div>
      <div className="tp-foot">{foot}</div>
    </aside>
  );
}

/** The panel with its data: our characters, the H4 store's picks for this set, Open. */
export default function StudioPanel({ shape, src, forIds, hint = null, collapsed, phone, onCollapse, onExpand, onOpened }: {
  shape: SetShape;
  src: ReelsSource;
  /** each entry's own For character (Trending's mapped one, Saved's saved-for one), in the set's order */
  forIds: readonly (string | null)[];
  /** the page's Character filter (For's default when the entries do not share one) */
  hint?: string | null;
  collapsed: boolean;
  phone: boolean;
  onCollapse: () => void;
  onExpand: () => void;
  /** after Open: the page ends Select mode and goes there */
  onOpened: (href: string) => void;
}) {
  const chars = useCopyCharacters();
  // the picks (H4: collapse, don't close) — read on mount, written on every change, re-read for a changed set (the
  // newest set entry's picks carry over); a cleared scope starts over (the Copy sheet's own pattern)
  const ids = shape.entries.map((e) => e.id);
  const key = inputsKey("set", ids);
  const epoch = useInputsEpoch("set");
  const [inp, setInp] = useState<SheetInputs>(() => loadInputs("set", ids) ?? EMPTY_INPUTS);
  const [bound, setBound] = useState({ key, epoch });
  if (bound.key !== key || bound.epoch !== epoch) {
    setBound({ key, epoch });
    setInp(bound.epoch !== epoch ? EMPTY_INPUTS : (loadInputs("set", ids) ?? inp));
  }
  useEffect(() => {
    saveInputs(key, inp);
  }, [key, inp]);
  const v = panelViewOf(shape, src, inp.dest);
  const charId = panelCharacterOf({ picked: inp.charPicked, forIds, hint, last: lastUsed.character(), ids: (chars ?? []).map((c) => c.id) });
  const href = openHrefOf(shape, v.dest, charId, src);
  const open = () => {
    if (!href) return;
    if (charId) lastUsed.keep("character", charId);
    clearInputs({ key });
    onOpened(href);
  };
  return (
    <StudioPanelView
      v={v}
      chars={chars}
      charId={charId}
      collapsed={collapsed}
      phone={phone}
      canOpen={!!href}
      onPick={(d) => setInp((s) => ({ ...s, dest: d }))}
      onChar={(id) => setInp((s) => ({ ...s, charPicked: id }))}
      onCollapse={onCollapse}
      onExpand={onExpand}
      onOpen={open}
    />
  );
}
