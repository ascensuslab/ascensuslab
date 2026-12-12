"use client";

// The Library's set bar: Trending's Select mode on the Library page and her character page's section (never the pick
// window). The body (LibraryBody.tsx — `select`) holds the set, the live rule (manageLive · pageManageLive) and the
// verbs; these draw them with Trending's parts (src/components/trending/TrendingSelect.tsx — read, never edited):
//   LibSetBar      the desktop bar — ActionSetBar's markup (buttons, never underlined text) without its Studio verb:
//                  the selection pill (Select all {n} · `{n} selected` — `· {h} hidden` when the view hides some — · × Clear) · the
//                  tools pill (30 × 26 icon buttons, 16 px; the tooltip = the aria-label = the full words with the count): Rename (one
//                  selected) · Tag as (Pictures) or Move to (her folder: her folders) · Remove (Pictures) · then, in her folder, the
//                  worded « Remove from <name> (n) » with her photo (DN2 — it was a trash icon, read as Delete) · Done (quiet). Its menus hang under it (`.libp-selbar`). The page puts it at the right end of header
//                  row 1 (after Upload); her section at the right end of its folder strip.
//   LibPhoneSummary  the phone's summary line (PhoneSelSummaryFrame): `{n} selected` · Select all {n} · Done.
//   LibPhoneBar      the phone's bottom bar (PhoneSelBarFrame): Clear + the same verbs as 44 × 48 icon buttons (+ Add to… — the
//                  phone has no drag) and the menus above it. The frame hides the tab bar (useHideTabBar).
// Clear (= Done), Done and Esc leave the mode; so does the empty set. Nothing here spends anything.
// RD2b (2026-12-07): `extra` — the page's « Clean outfits (N) » in her Raw (after the tools pill; the phone: after the verbs).

import { useState, type MouseEvent, type ReactNode } from "react";
import CompareLightbox from "@/components/lightbox/CompareLightbox";
import { CMP_COPY, I_COMPARE, plainLbItem } from "@/components/lightbox/compareModel";
import { PhoneSelBarFrame, PhoneSelSummaryFrame } from "@/components/trending/TrendingSelect";
import { TR_COPY } from "@/components/trending/trendingModel";
import { PANEL_COPY, selLineOf } from "@/components/trending/panel/panelModel";
import { tipAttrs } from "@/components/ui/HoverTips";
import type { LibraryBody } from "./LibraryBody";
import { LIB_COPY } from "./libraryModel";
import { ModelPhoto } from "./ModelList";

/** the set bar's glyphs: Trending's rule icons (TrendingSelect RULE_ICONS — 24 units, stroke 1.8, round caps and joins: select all,
 *  clear, the folder with an arrow in = Move to, the trash = Remove, the folder-plus = Add to…) and the Library's two in the same set
 *  (a pencil = Rename, a tag = Tag as) */
const PATHS = {
  selectAll: "M8 8h12v12H8z M4 16V4h12 M11 14l2 2 4-4",
  clear: "M6 6l12 12 M18 6L6 18",
  rename: "M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16z M13 7l4 4",
  tag: "M3.5 3.5h8.2l8.8 8.8-8.2 8.2-8.8-8.8z M8 8h.01",
  move: "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M8.5 13h6.5 M12.5 10.5L15 13l-2.5 2.5",
  add: "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M12 10.5v5 M9.5 13h5",
  remove: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
  /** a person with a minus = Remove from <name> (her link goes, the picture stays — never the trash, DN2) */
  unlink: "M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M3 20.5v-.5a6 6 0 0 1 6-6h1.5 M15.5 17.5h6",
  /** four tiles (Compare) */
  compare: I_COMPARE,
} as const;
type LibGlyph = keyof typeof PATHS;

function Glyph({ name, size = 16, sw = 1.8 }: { name: LibGlyph; size?: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** one verb as an icon button — TrendingSelect ToolButton's markup (desktop `ib` 30 × 26 in the tools pill; the phone's `sec` 44 × 48
 *  outline): the tooltip and the aria-label the same full words; a menu's button says it is expanded */
function Tool({ icon, label, off, phone, menu, onClick, data }: {
  icon: LibGlyph;
  label: string;
  off: boolean;
  phone: boolean;
  /** a menu's button: open or not (absent = not a menu) */
  menu?: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  data: string;
}) {
  return (
    <button
      type="button"
      className={phone ? "sec" : "ib"}
      aria-label={label}
      title={label}
      aria-disabled={off}
      aria-haspopup={menu === undefined ? undefined : "menu"}
      aria-expanded={menu}
      onClick={off ? undefined : onClick}
      {...{ [data]: "" }}
    >
      <Glyph name={icon} size={phone ? 18 : 16} />
    </button>
  );
}

/** the verbs, in order: Rename (one selected) · Tag as (Pictures) / Move to (her folder) · Add to… (the phone page) · Remove (Pictures)
 *  / Remove from <name> (her folder); off while a write runs */
function Verbs({ body, phone }: { body: LibraryBody; phone: boolean }) {
  const { set, live, pageLive, charFolder, busy, menu } = body;
  const n = set.n;
  // CP1: Compare — the selected pictures side by side in the Lightbox (the view's order)
  const [comparing, setComparing] = useState(false);
  const picks = body.shown.filter((it) => body.sel.has(it.id));
  return (
    <>
      <Tool icon="compare" label={picks.length < 2 ? CMP_COPY.buttonTipFew : `${CMP_COPY.button} ${picks.length}`} off={picks.length < 2} phone={phone} onClick={() => setComparing(true)} data="data-set-compare" />
      {comparing && picks.length > 0 && (
        <CompareLightbox
          items={picks.map((it) => plainLbItem({ key: it.id, url: it.url, video: false, ar: it.width && it.height ? it.width / it.height : 0, name: it.name ?? "" }))}
          onClose={() => setComparing(false)}
        />
      )}
      <Tool icon="rename" label={LIB_COPY.rename} off={!live.rename || busy} phone={phone} onClick={body.startRename} data="data-set-rename" />
      {charFolder ? (
        <Tool icon="move" label={LIB_COPY.moveToN(n)} off={!live.move || busy} phone={phone} menu={menu === "move"} onClick={() => body.toggleMenu("move")} data="data-move-to" />
      ) : (
        <Tool icon="tag" label={LIB_COPY.tagAsN(n)} off={!live.move || busy} phone={phone} menu={menu === "tag"} onClick={() => body.toggleMenu("tag")} data="data-tag-as" />
      )}
      {body.page && phone && <Tool icon="add" label={LIB_COPY.addTo} off={!pageLive.addTo || busy} phone menu={menu === "add"} onClick={() => body.toggleMenu("add")} data="data-add-to" />}
      {charFolder ? (
        // DN2: the desktop draws it as words after the tools pill (UnlinkButton); the phone as a person-minus icon, never the trash
        phone && <Tool icon="unlink" label={LIB_COPY.removeFromN(body.linkedN, charFolder.name)} off={!pageLive.unlink || busy} phone onClick={() => void body.unlinkSel()} data="data-unlink" />
      ) : (
        <Tool icon="remove" label={LIB_COPY.removeN(n)} off={!live.remove || busy} phone={phone} onClick={() => void body.removeIds([...body.sel])} data="data-set-remove" />
      )}
    </>
  );
}

/** DN2 (2026-12-12, Adam: "I only see a way to delete the outfit, not to remove it from the model"): in her folder the bar's
 *  Remove from <name> is a worded button with her photo — « Remove from Isa (3) » — after the tools pill; the tip says the
 *  picture stays in the Library. Only her links go (body.unlinkSel); Delete stays on the right-click menu. */
function UnlinkButton({ body }: { body: LibraryBody }) {
  const c = body.charFolder;
  if (!c) return null;
  const off = !body.pageLive.unlink || body.busy;
  const n = body.linkedN;
  return (
    <button
      type="button"
      className="lib-btn libp-unlink"
      aria-disabled={off}
      aria-label={LIB_COPY.removeFromN(n, c.name)}
      data-unlink=""
      {...tipAttrs({ name: LIB_COPY.removeFromN(n, c.name), say: LIB_COPY.removeFromTip(c.name) })}
      onClick={off ? undefined : () => void body.unlinkSel()}
    >
      <ModelPhoto c={c} size={16} />
      {LIB_COPY.removeFrom(c.name)}
      {n > 1 ? ` (${n.toLocaleString("en-US")})` : ""}
    </button>
  );
}

/** the desktop set bar (see the header) — `.tr-root` around it: trending.css's pill rules are scoped under it (display: contents) */
export function LibSetBar({ body, extra }: { body: LibraryBody; extra?: ReactNode }) {
  const { set } = body;
  const all = TR_COPY.selectAll(set.allN);
  return (
    <div className="tr-root">
      <div className="libp-selbar">
        <div className="tr-acts" data-setbar>
          <div className="tr-pill" role="group" aria-label={PANEL_COPY.selection} data-sel-pill>
            <button type="button" className="ib sq" aria-label={all} title={all} aria-disabled={set.allN === 0} onClick={set.allN ? body.selectAll : undefined} data-select-all>
              <Glyph name="selectAll" size={15} />
            </button>
            <span className="n" title={LIB_COPY.count(set.n)} data-sel-line>
              {selLineOf(set.n, set.hidden)}
            </span>
            <button type="button" className="ib sq x" aria-label={PANEL_COPY.clear} title={PANEL_COPY.clear} onClick={body.endSelect} data-clear>
              <Glyph name="clear" size={13} sw={2} />
            </button>
          </div>
          <div className="tr-pill" role="group" aria-label={PANEL_COPY.tools} data-tools>
            <Verbs body={body} phone={false} />
          </div>
          <UnlinkButton body={body} />
          {extra}
          <button type="button" className="tr-quiet" title={PANEL_COPY.doneTip} onClick={body.endSelect} data-select-done>
            {TR_COPY.selectDone}
          </button>
        </div>
        {body.parts.moveMenu}
      </div>
    </div>
  );
}

/** the phone's summary line in the mode: `{n} selected` · Select all {n} · Done */
export function LibPhoneSummary({ body }: { body: LibraryBody }) {
  return <PhoneSelSummaryFrame n={body.set.n} hidden={body.set.hidden} allN={body.set.allN} onSelectAll={body.selectAll} onDone={body.endSelect} />;
}

/** the phone's bottom bar in the mode: Clear + the verbs (+ Add to… on the Library page), the open menu above it */
export function LibPhoneBar({ body, extra }: { body: LibraryBody; extra?: ReactNode }) {
  return (
    <div className="tr-root">
      <PhoneSelBarFrame n={body.set.n} onClear={body.endSelect}>
        <Verbs body={body} phone />
        {extra}
        {body.parts.moveMenu}
      </PhoneSelBarFrame>
    </div>
  );
}
