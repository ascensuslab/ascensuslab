"use client";

// The lightbox on the phone (U1 phone, 2026-10-12 — design/handoff-phone-2026-10-12/CHANGES.md §1 "Lightbox (full screen,
// no strip, no tab bar)" + "Details sheet"; P-Feed.dc.html, P-Feed-Lightbox.dc.html, shot 07). Lightbox.tsx draws it
// below 700 px.
//   - The layer: inset 0, z 40 (over the strip and the tab bar), a veil + blur(40) saturate(1.4) under everything.
//   - The top bar 52 px (--m-glass-2, a hairline under it): Close × 44 · the id (mono 13/600) · the position "22 / 58"
//     (13 --m-mute, tabular) · spacer · Details 44 (a 32 × 32 visual, --m-sel while the sheet is open; the info icon).
//   - The media fills the rest (`object-fit: contain`, padding 10 12) — the ORIGINAL; a video shows a small play chip
//     "0:00 / 0:11" (24 px, radius 4, rgba(0,0,0,.45)) — a tap on it (or the video) plays / pauses.
//   - The neighbours: 72 px, 2 px gaps, real shapes, the open one outlined 2 px --m-ink, the others at .7; it scrolls
//     sideways (no bar) and keeps the open one in view. A tap moves to it.
//   - The details sheet behind the info button (the package's decision: "the details sidebar becomes a sheet behind the
//     info button, with Download original"): the grabber, the workflow 17/600 + the facts line 13 --m-mute, Download
//     original (48 px primary), then Copy id and Open workflow side by side (44 px outlined). "Copy id" → "Copied" 1.4 s.
//     Drawn as the package draws it — no scrim, no title row (the shell's Sheet carries both, so it is not used here).
//   Trending (U6, 2026-10-12 — the phone package's CHANGES §6 "Lightbox"): the caption block between the picture and the
//   strip (flex none, padding 10 16 12, gap 4, hairline top: the platform logo 16 (role img) · the handle 15/600 · spacer ·
//   "{views} views" 13 --m-mute; then our character's avatar 16 × 16 radius 3 + the status 13 --m-mute); the details
//   sheet = "@handle" 17/600 + "On Trending", the label "Reel", rows (min 36, 14 px, hairline: Platform as the logo,
//   Region, Views, Status, Tags), the note 12.5 --m-mute, Download original (48 primary + "MP4 · 12 MB" at .65), Copy id ·
//   Open original ↗ (44 outlined). `onDownload` replaces the default download (Trending copies to our storage first);
//   `poster` (an item's own still) feeds the stage and the strip, so a thumb never probes the mp4.
//   Side by side (U9, 2026-10-13 — Daniel's option A, design/showcase/sbs-mock/A-phone.png): an item with an original to
//   compare with (Lightbox.tsx passes `onCompare`) gets the action bar under the strip — Details (secondary) and
//   "Side by side" (primary, "Side by side ✓" while on); on → ComparePair.tsx in the media area (171 × 304 at 390 for a
//   9:16 pair, the tags, "⇄ Swap sides" above, the shared bar under). Only the toggle leaves the mode.
//   Review (U10, 2026-10-14 — a Sources review's reels, `pick`): the action bar under the strip carries Details (secondary)
//   and "Pick" / "Picked ✓" (primary); the strip rings the picked thumbs.
//   Trending, the making part (H2, 2026-10-14 — round 9 CHANGES §8 "Lightbox", P-Lightbox-Trending.dc.html): a reel that
//   can be copied (Lightbox.tsx passes `making`) gets the bottom bar (80: Open original 48 outline + the black
//   `Copy this reel…  ≈ $0.93`) in place of the caption block; its details sheet = the handle + Done, the caption, the Reel
//   rows (44), For (Done / Retire 36), the note, Download original OUTLINE (48), Copy id (48). Copy opens
//   the Copy sheet at top 168 (the media peeks). The strip stays (swiping is not drawn — Fable's call in H2 NOTES).
//   LT1 (2026-10-25 — opus5-changes/2026-10-25-lut-toggle/BRIEF.md): an item with a raw (Lightbox.tsx passes `onRaw` —
//   the feed variant only) gets "Raw" in the top bar, right of the spacer (a 44 px target, the 32 px visual with the
//   half-filled circle + the word, --m-sel while on); on: the media shows the raw file and the details sheet's Download
//   saves it (lbShownOf). Lightbox.tsx owns the state (kept across items, off on a fresh open). No key on the phone.
//   SO1 (2026-10-28): the feed variant with `saved` (target "output") — the details sheet's `Save to…` (48 outline) right
//   after Download original, a pointer to the output's ROW; the Saved tab's In: · Move to… · Remove under it.
//   PI1 (2026-10-28): on a trending post's slide (the item's `post`) the sheet's Save to… opens the picker sheet with This
//   picture · Whole post; its Do manually opens the Studio on that picture.
//   WD1 (2026-11-06 — docs/TEAM.md "Who did it"): the feed variant's sheet draws an item's who-did-it rows (LbRow.who — "By" on
//   an output, "Added by" on her reference; team mode only) as lines under the facts: "By daniel · 5 Nov".
//   UI3 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI3-lightbox.md; the handoff CHANGES.md §7 "390", drawn
//   18, 19, 14): a character's reference (LbItem.reference). The top bar as it is (Close · "{nn} · {name}" · "{i} / {total}" ·
//   (i)); the switch `No background` · `Original` centred in its own row under it (with a copy — Lightbox.tsx owns the state);
//   the picture in a box at its shape — the no-background copy standing on the floor on --m-tile, or the original contained
//   on #000; the strip's thumbs whole on the floor. (i) opens the sheet: the Info rows (32 high, 14 px), a separator, then
//   `Replace` · `Move to Extras` (a slot's) · `Download original` · `Copy id` (the asset's uuid; "Copied" 1.4 s) ·
//   `Remove picture` (red) — 44 px rows; Replace, Move to Extras and Remove call the item's own handlers (the page's), each
//   closing the sheet first (Replace opens the picker for one picture in the same tap and hands over the file chosen; a
//   picture the page holds offers none of the three). The phone's editing goes through here (DECISIONS 8).

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { followVolume } from "@/lib/ui/volume";
import VideoStill from "@/components/ui/VideoStill";
import ActionBar from "@/components/shell/ActionBar";
import ComparePair from "@/components/lightbox/ComparePair";
import RefSwitch from "@/components/lightbox/RefSwitch";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { SLOT_COPY } from "@/components/characters/slotsModel";
import { COPIED_MS, LB_COPY, clockOf, compareSourceOf, copyValueOf, fileMetaOf, lbShownOf, refStageOf, whoRowsOf, type LbDownload, type LbItem, type LbPick, type LbVariant } from "@/components/lightbox/lightboxModel";
import { CopyButton, MakingCaption, MakingFor, MakingSheet, type Making } from "@/components/trending/copy/TrendingMaking";
import { DoManuallyPhone, SlidersGlyph, manualTargetOf } from "@/components/trending/copy/DoManually";
import { OPEN_COPY } from "@/components/studio/fromRow";
import { CS_COPY } from "@/components/trending/copy/copyModel";
import { SaveToRow, SavedInRows, type LbSaved } from "@/components/saved/SaveRows";
import { isUuid } from "@/lib/saved/model";

const Svg = ({ size, d, sw = 1.8, fill }: { size: number; d: string; sw?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
// P-Feed.dc.html, verbatim paths
const I_X = "M6 6l12 12 M18 6L6 18";
const I_INFO = "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M12 11v5.5 M12 7.6v.2";
const I_PLAY = "M6 4l14 8-14 8z";
const I_PAUSE = "M6 4.5h4v15H6z M14 4.5h4v15h-4z";
const I_DOWN = "M12 4v11 M7 10.5l5 5 5-5 M5 20h14";
const I_EXT = "M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6";
const I_TICK = "M5 12.5l4.5 4.5L19 7";
/** LT1 "Raw": a half-filled circle (Lightbox.tsx's) */
const RawGlyph = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth={1.8} />
    <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" />
  </svg>
);

/** the phone pair's height before its room clamps it (ComparePair measures the media area; this is the first paint) */
const PHONE_CMP_MAX = 560;

function Stage({ item, startAt = 0 }: { item: LbItem; startAt?: number }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  // VT2: the app's one volume (src/lib/ui/volume.ts), followed while mounted
  const setRef = useCallback((v: HTMLVideoElement | null) => {
    ref.current = v;
    if (v) return followVolume(v);
  }, []);
  const [t, setT] = useState(0);
  const [len, setLen] = useState(item.seconds);
  const [paused, setPaused] = useState(true);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  if (!item.video) {
    // the original picture (never a thumb)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.url} alt={item.id} className="plb-img" draggable={false} />;
  }
  return (
    <>
      <video
        ref={setRef}
        className="plb-vid"
        src={item.url}
        poster={item.poster ?? posterUrlOf(item.url) ?? undefined}
        autoPlay
        loop
        playsInline
        onClick={toggle}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration)) setLen(v.duration);
          if (startAt > 0 && startAt < v.duration) v.currentTime = startAt;
        }}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
      />
      <button type="button" className="plb-chip" aria-label={paused ? "Play" : "Pause"} onClick={toggle}>
        <Svg size={9} d={paused ? I_PLAY : I_PAUSE} fill />
        {clockOf(t)} / {clockOf(len > 0 ? len : item.seconds)}
      </button>
    </>
  );
}

/** UI3: a reference's picture in a box at its shape (as large as the media area allows — container units): its
 *  no-background copy standing on the floor on --m-tile, or the original contained on #000 */
function RefStage({ item, url, cut }: { item: LbItem; url: string; cut: boolean }) {
  return (
    <div className={`plb-box${cut ? " cut" : ""}`} style={{ "--ar": String(item.ar > 0 ? item.ar : 3 / 4) } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={item.id} className="plb-img" draggable={false} />
    </div>
  );
}

export default function PhoneLightbox({ items, index, onOpen, variant = "feed", infoOpen = false, onDownload, compare = false, onCompare, raw = false, onRaw, startAt = 0, pick, making, sheet = false, onSheet, saved, saveCharacter = null, original = false, onOriginal, rootRef }: {
  items: readonly LbItem[];
  index: number;
  onOpen: (key: string | null) => void;
  variant?: LbVariant;
  /** the page's own Download original (Trending: copy to our storage first); absent = the file itself */
  onDownload?: LbDownload;
  /** the details sheet open on first render (P-Feed-Lightbox's `lightbox-info`; the goldens) */
  infoOpen?: boolean;
  /** Side by side is on (Lightbox.tsx owns the mode — it is kept across items for the lightbox's session) */
  compare?: boolean;
  /** toggles Side by side; absent = this item has no original to compare with (no action bar) */
  onCompare?: () => void;
  /** LT1: the raw is shown (Lightbox.tsx owns it — kept across items for the lightbox's session) */
  raw?: boolean;
  /** LT1: toggles the raw; absent = this item has no raw (no button) */
  onRaw?: () => void;
  /** where the player that mounts starts (the time the other one was at when the mode was switched) */
  startAt?: number;
  /** the review variant's pick (U10): the action bar carries Pick / Picked ✓ */
  pick?: LbPick;
  /** Trending's making part (H2): the reel's context, its rows, For, the Copy button's price */
  making?: Making;
  /** the Copy sheet is open (Lightbox.tsx owns it — kept across items) */
  sheet?: boolean;
  onSheet?: (open: boolean) => void;
  /** SV1: the Saved rows in the details sheet (Save to…; the Saved tab's In: / Move to… / Remove) */
  saved?: LbSaved;
  /** the For character a save carries */
  saveCharacter?: string | null;
  /** UI3: a reference shows its Original (Lightbox.tsx owns it — kept across items, off on a fresh open) */
  original?: boolean;
  /** UI3: the switch No background · Original; absent = no switch */
  onOriginal?: (original: boolean) => void;
  /** UI3: the dialog's root, for Lightbox.tsx's focus (into the dialog on open, Tab kept inside) */
  rootRef?: (el: HTMLElement | null) => void;
}) {
  const item = items[index];
  // the details sheet; UI3: a reference's is its own (the Info rows and the actions), so `info` is every other item's
  const [infoOn, setInfo] = useState(infoOpen);
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  // UI3: a reference's Replace — the picker for one picture (outside the sheet, so it outlives the sheet's close)
  const replaceInput = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  // the open one stays in view in the sideways strip
  useEffect(() => {
    strip.current?.querySelector(".plb-th.on")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [index]);
  if (!item) return null;
  const rf = item.reference ?? null;
  const info = infoOn && !rf;
  const stage = refStageOf(item, original);
  const copy = () => {
    try {
      // UI3: a reference's asset uuid; every other item its id, as before
      void navigator.clipboard?.writeText(copyValueOf(item)).catch(() => {});
    } catch {
      // no clipboard: the word still confirms
    }
    setCopied(item.key);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), COPIED_MS);
  };
  const trend = variant === "trending";
  // LT1: what the media and Download show (the raw file while Raw is on)
  const view = onRaw ? lbShownOf(item, raw) : item;
  const download = () => void (onDownload ? onDownload(view) : downloadUrl(view.url));
  // UI3: a reference sheet's action — the sheet closes, then the page's handler runs (in the same tap: a picker may open)
  const act = (run: () => void) => () => {
    setInfo(false);
    run();
  };
  // UI3 Replace: the sheet closes and the picker opens in the same tap; the file chosen goes to the page's handler
  const replacePick = () => {
    setInfo(false);
    const el = replaceInput.current;
    if (!el) return;
    el.value = "";
    el.click();
  };
  const source = onCompare && !trend && !pick ? compareSourceOf(item) : null;
  const picked = !!pick && pick.picked(item.key);
  const cmp = compare && !!source;
  const mk = trend && making?.ready ? making : null;
  // ST1: a trending carousel post's details sheet carries the Studio row too (Carousel mode — PI1: the picture on show)
  const photoTarget = trend && !mk ? manualTargetOf(item, null) : null;
  // SO1: the feed variant's Save to… — a finished output's ROW (the key's row id)
  const rowKey = item.key.split("#")[0];
  const fsaved = variant === "feed" && saved && item.url && isUuid(rowKey) ? saved : null;
  const fsave = fsaved ? rowKey.toLowerCase() : null;
  return (
    <section ref={rootRef} className="plb-root" role="dialog" aria-modal="true" aria-label={item.id} tabIndex={-1} data-lightbox data-phone>
      <span className="plb-ground" aria-hidden="true" />
      <div className="plb-top">
        <button type="button" className="plb-44" aria-label={LB_COPY.close} onClick={() => onOpen(null)}>
          <Svg size={18} d={I_X} sw={2} />
        </button>
        <span className="id">{item.id}</span>
        {items.length > 1 && (
          <span className="pos">
            {index + 1} / {items.length}
          </span>
        )}
        <span className="sp" />
        {onRaw && (
          <button type="button" className={`plb-44 plb-raw${raw ? " on" : ""}`} title={LB_COPY.tipRaw} aria-pressed={raw} data-raw onClick={onRaw}>
            <span className="v">
              <RawGlyph size={16} />
              {LB_COPY.raw}
            </span>
          </button>
        )}
        {/* the action bar (an item with an original — U9) carries Details itself; the strip's ⓘ would be the same control twice */}
        {!source && !pick && <button type="button" className={`plb-44${infoOn ? " on" : ""}`} aria-label={LB_COPY.details} aria-pressed={infoOn} onClick={() => setInfo((o) => !o)}>
          <span className="v">
            <Svg size={19} d={I_INFO} />
          </span>
        </button>}
      </div>
      {/* UI3: a reference with a copy — the switch centred under the top bar */}
      {stage.canSwitch && onOriginal && (
        <div className="plb-segrow">
          <RefSwitch original={!stage.cut} onOriginal={onOriginal} />
        </div>
      )}
      <div className={`plb-media${rf ? " ref" : ""}`}>
        {cmp && source ? (
          <ComparePair key={item.key} item={view} source={source} phone maxH={PHONE_CMP_MAX} startAt={startAt} />
        ) : rf ? (
          <RefStage key={item.key} item={item} url={stage.url} cut={stage.cut} />
        ) : (
          <Stage key={item.key} item={view} startAt={startAt} />
        )}
      </div>
      {trend && !mk && item.caption && (
        <div className="plb-cap">
          <div className="l1">
            {item.caption.glyph && (
              <span className="pf" role="img" aria-label={item.caption.platform}>
                <Svg size={16} d={item.caption.glyph} sw={1.9} />
              </span>
            )}
            <span className="h">{item.caption.handle}</span>
            <span className="sp" />
            {item.caption.views && <span className="v">{LB_COPY.views(item.caption.views)}</span>}
          </div>
          <div className="l2">
            {item.caption.avatar && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.caption.avatar} alt="" />
            )}
            <span>{item.caption.status}</span>
          </div>
        </div>
      )}
      {items.length > 1 && (
        <div className="plb-strip" ref={strip}>
          {items.map((x, k) => (
            <button
              type="button"
              key={x.key}
              className={`plb-th${k === index ? " on" : ""}${pick?.picked(x.key) ? " picked" : ""}${x.reference ? (x.reference.extra ? " ref x" : " ref") : ""}`}
              style={{ aspectRatio: (x.ar > 0 ? x.ar : 9 / 16).toFixed(4) }}
              aria-label={LB_COPY.openItem(x.id)}
              aria-current={k === index || undefined}
              onClick={() => k !== index && onOpen(x.key)}
            >
              {x.video ? (
                <VideoStill src={x.thumb ?? x.url} poster={x.poster} thumbWidth={200} hoverPlay={false} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(x.thumb ?? x.url, 200)} alt="" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
              )}
              {pick?.picked(x.key) && <span className="lb-pkd" aria-hidden="true"><Svg size={9} d={I_TICK} sw={3.4} /></span>}
            </button>
          ))}
        </div>
      )}
      {pick && (
        <div className="plb-abar" data-pick-bar>
          <ActionBar
            secondary={{ label: LB_COPY.details, icon: <span className="w">{LB_COPY.details}</span>, onClick: () => setInfo((o) => !o) }}
            primary={{ verb: picked ? LB_COPY.picked : LB_COPY.pick, disabled: !!pick.locked, onClick: () => !pick.locked && pick.toggle(item.key) }}
          />
        </div>
      )}
      {source && (
        <div className="plb-abar">
          <ActionBar
            secondary={{ label: LB_COPY.details, icon: <span className="w">{LB_COPY.details}</span>, onClick: () => setInfo((o) => !o) }}
            primary={{ verb: cmp ? `${LB_COPY.sideBySide} ✓` : LB_COPY.sideBySide, onClick: onCompare }}
          />
        </div>
      )}
      {mk && (
        <div className="mk-pbar" data-making-bar>
          <span className="gl" aria-hidden="true" />
          {item.link && (
            <a className="oo" href={item.link.href} target="_blank" rel="noopener noreferrer" aria-label={LB_COPY.openOriginal} title={LB_COPY.openOriginal}>
              <Svg size={18} d={I_EXT} />
            </a>
          )}
          <CopyButton m={mk} phone onClick={() => onSheet?.(true)} />
        </div>
      )}
      {info && mk && (
        <div className="plb-sheet trend" aria-label={LB_COPY.details}>
          <span className="grab" aria-hidden="true" />
          <div className="hd row">
            <div className="tx">
              <span className="a">{item.name}</span>
              <span className="b">{item.sub ?? LB_COPY.onTrending}</span>
            </div>
            <button type="button" className="done" onClick={() => setInfo(false)}>
              {CS_COPY.done}
            </button>
          </div>
          <MakingCaption m={mk} phone />
          <div className="rows">
            {mk.rows.map((r) => (
              <div className="kv mk" key={r.label}>
                <span className="l">{r.label}</span>
                {r.glyph ? (
                  <span className="v" role="img" aria-label={r.value}>
                    <Svg size={16} d={r.glyph} sw={1.9} />
                  </span>
                ) : (
                  <span className="v">{r.value}</span>
                )}
              </div>
            ))}
            <MakingFor m={mk} phone />
          </div>
          <span className="note">{LB_COPY.noteTrending}</span>
          {/* ST1 (2026-10-17, round 10 §8): Do manually in the Studio, above Download original */}
          {mk.reel && <DoManuallyPhone target={{ kind: "reel", id: mk.reel.id }} forChar={mk.forChar} />}
          {saved && <SaveToRow key={`sv:${item.key}`} phone itemId={item.post?.id ?? item.id} picture={item.post ?? null} characterId={saveCharacter} onSaved={saved.onSaved} />}
          {saved?.inOf && <SavedInRows key={`in:${item.id}`} phone itemId={item.id} ctx={saved} />}
          <button type="button" className="dl ol" onClick={download}>
            <Svg size={15} d={I_DOWN} sw={2.2} />
            {LB_COPY.download}
            <span className="m">{item.file.type}</span>
          </button>
          <button type="button" className="ol big" onClick={copy} data-copy>
            {copied === item.key ? LB_COPY.copied : LB_COPY.copy}
          </button>
        </div>
      )}
      {sheet && making?.reel && <MakingSheet m={making} phone onClose={() => onSheet?.(false)} />}
      {info && trend && !mk && (
        <div className="plb-sheet trend" aria-label={LB_COPY.details}>
          <span className="grab" aria-hidden="true" />
          <div className="hd">
            <span className="a">{item.name}</span>
            <span className="b">{item.sub ?? LB_COPY.onTrending}</span>
          </div>
          <span className="lab">{LB_COPY.reel}</span>
          <div className="rows">
            {item.info.map((r) => (
              <div className="kv" key={r.label}>
                <span className="l">{r.label}</span>
                {r.glyph ? (
                  <span className="v" role="img" aria-label={r.value}>
                    <Svg size={16} d={r.glyph} sw={1.9} />
                  </span>
                ) : (
                  <span className="v">{r.value}</span>
                )}
              </div>
            ))}
          </div>
          <span className="note">{LB_COPY.noteTrending}</span>
          {photoTarget && <DoManuallyPhone target={photoTarget} forChar={making?.forChar ?? null} />}
          {saved && <SaveToRow key={`sv:${item.key}`} phone itemId={item.post?.id ?? item.id} picture={item.post ?? null} characterId={saveCharacter} onSaved={saved.onSaved} />}
          {saved?.inOf && <SavedInRows key={`in:${item.id}`} phone itemId={item.id} ctx={saved} />}
          <button type="button" className="dl" onClick={download}>
            <Svg size={16} d={I_DOWN} sw={2} />
            {LB_COPY.download}
            <span className="m">{fileMetaOf(item.file)}</span>
          </button>
          <div className={`two${item.link ? "" : " one"}`}>
            <button type="button" className="ol" onClick={copy} data-copy>
              {copied === item.key ? LB_COPY.copied : LB_COPY.copy}
            </button>
            {item.link && (
              <a className="ol" href={item.link.href} target="_blank" rel="noopener noreferrer">
                <Svg size={14} d={I_EXT} />
                {LB_COPY.openOriginal}
              </a>
            )}
          </div>
        </div>
      )}
      {info && !trend && (
        <div className="plb-sheet" aria-label={LB_COPY.details}>
          <span className="grab" aria-hidden="true" />
          <div className="hd">
            <span className="a">{item.name}</span>
            {item.facts && <span className="b">{item.facts}</span>}
            {/* WD1: who did it — a line under the facts ("By daniel · 5 Nov"), team mode only (the desktop's last Info row) */}
            {whoRowsOf(item).map((r) => (
              <span className="b" key={`who:${r.label}`} data-who="">
                {`${r.label} ${r.value}`}
              </span>
            ))}
          </div>
          <button type="button" className="dl" onClick={download}>
            <Svg size={16} d={I_DOWN} sw={2} />
            {LB_COPY.download}
          </button>
          {/* SO1: Save to… on the output's row (a pointer, nothing spent); the Saved tab's In: · Move to… · Remove */}
          {fsave && fsaved && <SaveToRow key={`so:${fsave}`} phone itemId={fsave} characterId={null} target="output" onSaved={fsaved.onSaved} />}
          {fsave && fsaved?.inOf && <SavedInRows key={`soin:${fsave}`} phone itemId={fsave} ctx={fsaved} />}
          {/* OS1: Open in the Studio (the 48 px outline row) — exactly as sent; nothing spent */}
          {item.studio && (
            <Link href={item.studio.href} className="ol big mk-man" title={item.studio.hint} data-open-studio>
              <SlidersGlyph size={16} />
              {OPEN_COPY.row}
            </Link>
          )}
          <div className={`two${item.link ? "" : " one"}`}>
            <button type="button" className="ol" onClick={copy} data-copy>
              {copied === item.key ? LB_COPY.copied : LB_COPY.copy}
            </button>
            {item.link &&
              (item.link.external || trend ? (
                <a className="ol" href={item.link.href} target="_blank" rel="noopener noreferrer">
                  {LB_COPY.openOriginal}
                </a>
              ) : (
                <Link className="ol" href={item.link.href}>
                  {LB_COPY.openWorkflow}
                </Link>
              ))}
          </div>
        </div>
      )}
      {/* UI3: a reference's Replace picker — mounted while the picture offers Replace, sheet open or not */}
      {rf?.actions?.replace && (
        <input
          ref={replaceInput}
          type="file"
          accept="image/*"
          hidden
          data-ref-replace-input=""
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) rf.actions?.replace?.(file);
          }}
        />
      )}
      {/* UI3: a reference's sheet — the Info rows, then the picture's actions (the page's handlers; the sheet closes first) */}
      {infoOn && rf && (
        <div className="plb-sheet ref" aria-label={LB_COPY.details} data-ref-sheet="">
          <span className="grab" aria-hidden="true" />
          <div className="rows">
            {item.info.map((r) => (
              <div className="kv" key={r.label} {...(r.who ? { "data-who": "" } : {})}>
                <span className="l">{r.label}</span>
                <span className="v">{r.value}</span>
              </div>
            ))}
          </div>
          <span className="sep" aria-hidden="true" />
          {rf.actions?.replace && (
            <button type="button" className="act" data-act="replace" onClick={replacePick}>
              {SLOT_COPY.replace}
            </button>
          )}
          {rf.actions?.moveToExtras && (
            <button type="button" className="act" data-act="move" onClick={act(rf.actions.moveToExtras)}>
              {SLOT_COPY.moveToExtras}
            </button>
          )}
          <button type="button" className="act" data-act="download" onClick={download}>
            {SLOT_COPY.downloadOriginal}
          </button>
          <button type="button" className="act" data-act="copy" onClick={copy} data-copy>
            {copied === item.key ? LB_COPY.copied : SLOT_COPY.copyId}
          </button>
          {rf.actions?.remove && (
            <button type="button" className="act bad" data-act="remove" onClick={act(rf.actions.remove)}>
              {SLOT_COPY.removePicture}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
