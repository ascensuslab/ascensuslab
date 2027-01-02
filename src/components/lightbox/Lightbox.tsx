"use client";

// THE lightbox, used by the Feed, Characters, History, Trending and Saved. Below 700 px it renders
// PhoneLightbox.tsx instead.
//   - Overlay over the whole app; a top strip (id, meta, keys, buttons), the media centred, arrows, a bottom strip of
//     neighbours, and a Details panel. The ORIGINAL plays (never a re-encode), at the app's one volume (ui/volume.ts).
//   - Keys (capture phase — an open overlay owns the keyboard): ← / → in the page's order, i toggles the panel, esc
//     closes, space plays / pauses; c = Side by side, l = Raw.
//   - Side by side: when the item has an original to compare with (compareSourceOf), ComparePair.tsx replaces the
//     player. The viewer's choice is kept while the lightbox stays open; until there is one, the item decides — off,
//     or on for an item the page shows as a pair (LbItem.pair, SB1: the Studio's video swap). A fresh open starts over.
//   - Trending: the making rail (Do manually in the Studio, Save to…). CR1 (2026-12-12, Bartolic): no Copy this reel… and
//     no Copy sheet here — nothing paid starts from the Lightbox.
//   - Raw (feed variant, an item with LbItem.raw — a swap picture before the LUT): toggles the raw file on the stage,
//     Download and Details. Kept while open; a fresh open starts graded.
//   - Save to… (`saved`): a pointer to the output's ROW (a swap ×4 is one save); the Saved tab adds In: · Move to… · Remove.
//   - A character's reference (LbItem.reference) opens on its NO-BACKGROUND copy with a No background · Original switch;
//     Copy id copies the asset's uuid (copyValueOf).
//   - Focus: on open the focus moves into the dialog and goes back to the opener on close; Tab cycles inside. Enter and
//     Space on the stage are the lightbox's and never reach a control behind it. A window over the lightbox (the Library,
//     a menu, the Save picker, the confirm dialog) owns its keys.
//   - Edit (LE1 → LE2, LightboxEditors.tsx): a picture or a video with a file we can fetch → the lightbox's RETOUCH MODE
//     on the same item, in the same frame: the stage shows the retouch's stage, the Details panel becomes Retouch, the
//     top strip Undo · Redo · Before · Download · Cancel · Save as new; the neighbours, the arrows, the making rail and the
//     item's other actions are hidden; ← → do nothing, esc = Cancel, ⌘Z / ⇧⌘Z = undo / redo. A save makes a NEW output
//     (never a replacement) and the lightbox says "Saved as a new picture · Open".

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { audibleOf, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";
import Link from "next/link";
import VideoStill from "@/components/ui/VideoStill";
import { stageVideo } from "@/components/lightbox/stageVideo";
import PhoneLightbox from "@/components/lightbox/PhoneLightbox";
import ComparePair, { Still } from "@/components/lightbox/ComparePair";
import RefSwitch from "@/components/lightbox/RefSwitch";
import CompareGrid from "@/components/lightbox/CompareGrid";
import OpenCarousel from "@/components/lightbox/OpenCarousel";
import StagePicture from "@/components/lightbox/StagePicture";
import { aheadActionOf, aheadInFlight, cancelAhead, isOriginalLoaded, nextOriginalOf, preloadRequestOf, releaseAhead, startAhead, useOriginalLoaded } from "@/components/lightbox/loadedOriginals";
import ZoomBox from "@/components/lightbox/ZoomBox";
import { CMP_COPY, I_COMPARE } from "@/components/lightbox/compareModel";
import { displayStillOf } from "@/lib/poster";
import { usePlaySrc, wantPlayCopies } from "@/components/lightbox/playCopyStore";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { useIsPhone } from "@/lib/useIsPhone";
import { MakingCaption, MakingFor, useMaking } from "@/components/trending/copy/TrendingMaking";
import { DoManuallyRow, SlidersGlyph, manualTargetOf } from "@/components/trending/copy/DoManually";
import { OPEN_COPY } from "@/components/studio/fromRow";
import { SaveToRow, SavedInRows, SavedNotes, type LbSaved } from "@/components/saved/SaveRows";
import { isUuid } from "@/lib/saved/model";
import { SLOT_COPY } from "@/components/characters/slotsModel";
import { EditDone, EditGlyph, PhoneRetouch, RetouchPanel, RetouchStage, RetouchStrip, editTargetOf, useLightboxRetouch, type EditNote } from "@/components/lightbox/LightboxEditors";
import { EDIT_COPY } from "@/lib/editedMediaModel";
import { tipAttrs } from "@/components/ui/HoverTips";
import { TOOL_HINTS } from "@/lib/toolHints";
import {
  LB_COPY,
  carouselPhotoOf,
  clockOf,
  compareHeightOf,
  compareOnOf,
  compareSourceOf,
  fileMetaOf,
  lbMetaOf,
  lbShownOf,
  mediaHeightOf,
  rawWordOf,
  refStageOf,
  stagePictureOf,
  stripWindowOf,
  tabWrapOf,
  withLutKey,
  type LbDownload,
  type LbItem,
  type LbVariant,
} from "@/components/lightbox/lightboxModel";
import { useLightboxId } from "@/components/lightbox/mediaIdStore";
import { useContentSource, type LbContent } from "@/components/contentMenu/registry";
import EditAskTaker from "@/components/contentMenu/EditAskTaker";
import { useViewerBack } from "@/lib/ui/useViewerBack";
import { itemKeysOf } from "@/components/contentMenu/contentModel";

export type { LbItem, LbVariant } from "@/components/lightbox/lightboxModel";

/** Compare (CP1, CompareLightbox.tsx): the items are a selection compared — `grid` = the stage shows them all
 *  (CompareGrid.tsx) with the size control in the top bar; off = the current one alone, with Compare (g) back */
export type LbCompare = {
  grid: boolean;
  onGrid: (on: boolean) => void;
  /** compare ends (esc / × on the grid) */
  onClose: () => void;
  /** a shape read from a file the page had none for */
  onShape: (key: string, ar: number) => void;
};

// ── the icons ──
const Svg = ({ size, d, sw = 1.8, fill }: { size: number; d: string; sw?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I_INFO = "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M12 11v5 M12 7.6v.1";
const I_DOWN = "M12 4v11 M7 10l5 5 5-5 M5 20h14";
const I_X = "M6 6l12 12 M18 6L6 18";
const I_PREV = "M15 5l-7 7 7 7";
const I_NEXT = "M9 5l7 7-7 7";
const I_PLAY = "M7 4.5v15l12-7.5z";
const I_PAUSE = "M7 5h3.5v14H7z M13.5 5H17v14h-3.5z";
const I_VOL = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6";
const I_MUTE = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9.5l5 5 M21.5 9.5l-5 5";
// the agent's sparkle (Search.dc.html's Ask row)
const I_WF = "M4 4.5h6.5v5H4z M13.5 14.5H20v5h-6.5z M7.25 9.5v4.5a3 3 0 0 0 3 3h3.25";
const I_EXT = "M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6";
const I_COPY = "M9 9h10v11H9z M5 15V4h10";
const I_MINUS = "M6 12h12";
const I_PLUS = "M12 6v12 M6 12h12";
const I_RESTART = "M4 12a8 8 0 1 0 2.4-5.7 M4 4v4.5h4.5";
// Side by side: two rounded rectangles side by side
const I_SBS =
  "M4.5 4h5A1.5 1.5 0 0 1 11 5.5v13A1.5 1.5 0 0 1 9.5 20h-5A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4z M14.5 4h5A1.5 1.5 0 0 1 21 5.5v13A1.5 1.5 0 0 1 19.5 20h-5A1.5 1.5 0 0 1 13 18.5v-13A1.5 1.5 0 0 1 14.5 4z";
/** "Raw": a half-filled circle (the graded half and the plain half) */
const RawGlyph = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth={1.8} />
    <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" />
  </svg>
);

/** a window over the lightbox that owns the keys while it is open: the Library a Pick… opened, a menu, the Save picker,
 *  the confirm dialog */
const OVER_LIGHTBOX = "[data-library-host] > *, .cs-menu, [data-save-picker], .rs-modal-ov";
/** what Enter and Space may act on inside the dialog (its own buttons, links, fields, the switch, anything focusable that
 *  handles its own keys) */
const CONTROL =
  "button, a[href], input, select, textarea, summary, [contenteditable='true'], [tabindex]:not([tabindex='-1']), " +
  "[role='button'], [role='radio'], [role='checkbox'], [role='switch'], [role='tab'], [role='menuitem'], [role='option'], [role='slider']";
/** the dialog's Tab stops, in order (what is drawn and not off) */
function tabStopsIn(root: HTMLElement): HTMLElement[] {
  const all = root.querySelectorAll<HTMLElement>(
    "a[href], button:not([disabled]), input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
  );
  return Array.from(all).filter((el) => el.getClientRects().length > 0);
}

/** A small thumb: a video's still (never the mp4; the item's own poster when it has one), a picture's 200 / 64 variant. */
function Thumb({ url, video, width, poster, className, style }: { url: string; video: boolean; width: 64 | 200; poster?: string; className?: string; style?: CSSProperties }) {
  if (video) return <VideoStill src={url} poster={poster} thumbWidth={width} hoverPlay={false} className={className} style={style} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, width)} alt="" className={className} style={style} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />;
}

/** The stage's player: the original (VL1: or its light playback copy), autoplaying at the app's volume, looped, zoomed as
 *  a picture is (ZoomBox); our own controls over it, which stay in place. */
function Player({ item, startAt = 0 }: { item: LbItem; startAt?: number }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  // the app's one volume — followed while mounted; the speaker mutes / unmutes the app
  const setRef = useCallback((v: HTMLVideoElement | null) => {
    ref.current = v;
    if (v) return stageVideo(v); // volume while mounted, the download released on unmount
  }, []);
  const muted = !audibleOf(useAppVolume());
  // VL1: a heavy original's light playback copy when there is one (playCopyStore); the poster stays the original's
  const play = usePlaySrc(item.url);
  const [t, setT] = useState(0);
  const [len, setLen] = useState(item.seconds);
  const [paused, setPaused] = useState(false);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = ref.current;
    const r = e.currentTarget.getBoundingClientRect();
    if (!v || !(len > 0) || r.width <= 0) return;
    v.currentTime = Math.max(0, Math.min(len, ((e.clientX - r.left) / r.width) * len));
  };
  const total = len > 0 ? len : item.seconds;
  return (
    <>
      <ZoomBox>
        <video
          ref={setRef}
          className="lb-vid"
          src={play.src}
          poster={item.poster ?? displayStillOf(item.url) ?? undefined}
          autoPlay
          loop
          playsInline
          onClick={toggle}
          onLoadedData={play.drawn}
          onError={play.onError}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration)) setLen(v.duration);
            // back from Side by side: carry on where the pair was
            if (startAt > 0 && startAt < v.duration) v.currentTime = startAt;
          }}
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
        />
      </ZoomBox>
      <div className="lb-ctl">
        <div className="row">
          <button type="button" className="b" aria-label={paused ? "Play" : "Pause"} onClick={toggle}>
            <Svg size={12} d={paused ? I_PLAY : I_PAUSE} fill />
          </button>
          <span className="tm">
            {clockOf(t)} / {clockOf(total)}
          </span>
          <span className="sp" />
          <button type="button" className="b" aria-label={muted ? "Sound on" : "Sound off"} onClick={() => toggleVolumeMuted()}>
            <Svg size={14} d={muted ? I_MUTE : I_VOL} sw={1.9} />
          </button>
        </div>
        <div className="bar" onClick={seek}>
          <i style={{ width: `${total > 0 ? Math.min(100, (t / total) * 100) : 0}%` }} />
        </div>
      </div>
    </>
  );
}

/** The bottom strip (see the header): a window of neighbours, positioned so the current one sits in the middle. */
function Strip({ items, index, onPick }: { items: readonly LbItem[]; index: number; onPick: (i: number) => void }) {
  const H = 68;
  const ars = items.map((x) => x.ar);
  const [lo, hi] = stripWindowOf(ars, index, 1600, H);
  const width = (k: number) => Math.max(8, Math.round(H * (ars[k] > 0 ? ars[k] : 9 / 16)));
  let offset = width(index) / 2;
  for (let k = lo; k < index; k++) offset += width(k) + 2;
  return (
    <div className="lb-strip">
      <div className="lb-strip-in" style={{ transform: `translateX(${-Math.round(offset)}px)` }}>
        {items.slice(lo, hi + 1).map((x, i) => {
          const k = lo + i;
          const on = k === index;
          return (
            <button
              type="button"
              key={x.key}
              className={`lb-th${on ? " on" : ""}${x.reference ? (x.reference.extra ? " ref x" : " ref") : ""}`}
              style={{ width: width(k) }}
              title={LB_COPY.of(k + 1, items.length)}
              aria-current={on || undefined}
              onClick={() => !on && onPick(k)}
            >
              <Thumb url={x.thumb ?? x.url} video={x.video} poster={x.poster} width={200} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function Lightbox({
  items,
  openKey,
  onOpen,
  variant = "feed",
  onDownload,
  characterHint = null,
  saved,
  rawOpen = false,
  originalOpen = false,
  actions,
  compare,
  onCarousel,
  content,
  back = null,
}: {
  /** the page's outputs in its own order and filters (finished ones) */
  items: readonly LbItem[];
  /** the open item's key; null = closed */
  openKey: string | null;
  onOpen: (key: string | null) => void;
  variant?: LbVariant;
  /** the page's own Download original (Trending: copy to our storage, then download the copy); absent = the file itself */
  onDownload?: LbDownload;
  /** Trending: the page's Character filter — the For row's default when a reel has no mapped character */
  characterHint?: string | null;
  /** the Saved rows (Save to…; the Saved tab's In: / Move to… / Remove) — absent = none */
  saved?: LbSaved;
  /** the raw shown on first render (tests only; a fresh open starts graded) */
  rawOpen?: boolean;
  /** a reference's Original shown on first render (tests only; a fresh open starts on the no-background copy) */
  originalOpen?: boolean;
  /** ST1: the page's own buttons in the top row, for the item on show (the Studio's Trending: Put in the bar; desktop) */
  actions?: (item: LbItem) => ReactNode;
  /** Compare's mode (see LbCompare); absent = the plain Lightbox */
  compare?: LbCompare;
  /** OC1: the page takes "Open in Carousel" itself (the Image Studio: its engine switched in place); absent = a link */
  onCarousel?: (url: string) => void;
  /** CX1: what the page adds to the right-click menu on its items (Trending's bar items, Select mode's picks) */
  content?: LbContent;
  /** BK1: this viewer's name on its page — come back to the page (Open in Studio, then Back) and it opens again on the
   *  item it was left on; absent = it stays closed */
  back?: string | null;
}) {
  const phone = useIsPhone();
  const hasItem = useCallback((key: string) => items.some((x) => x.key === key), [items]);
  useViewerBack(back, openKey, hasItem, onOpen);
  // CX1: every Lightbox, open or not, tells the right-click menu what its tiles are (contentMenu/registry.ts)
  useContentSource({ items, openKey, onOpen, variant, characterHint, ...content });
  const index = openKey ? items.findIndex((x) => x.key === openKey) : -1;
  const item = index >= 0 ? items[index] : undefined;
  // open = an item drawn — not openKey alone, which can name an item that left the set (a removed picture) while the page
  // still holds its key; the lightbox then draws nothing and counts as closed
  const drawn = !!item;
  // the panel: open on every open (as drawn); i / Details / Hide toggle it while the lightbox stays open. LD1 (2026-12-17,
  // Adam: "when we click on a content we should have the informations that shows automatically"): a Hide used to last
  // for the page's life, so every later open came up without Details (and without Open in Studio) — reset on close below
  const [panel, setPanel] = useState(!compare);
  // Compare's grid: per row (null = Fit), the videos playing, a restart (bumped), the count the grid used
  const gridOn = !!compare?.grid;
  const [cols, setCols] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const [restart, setRestart] = useState(0);
  const [layout, setLayout] = useState({ per: 1, max: 1 });
  // the files' own shapes, read as they load (by item key)
  const [shapes, setShapes] = useState<ReadonlyMap<string, number>>(() => new Map());
  const noteShape = useCallback((key: string, width: number, height: number) => {
    if (!(width > 0) || !(height > 0)) return;
    // the variants of one file round their sides differently: under 1 % is the same shape
    setShapes((m) => (Math.abs((m.get(key) ?? 0) * (height / width) - 1) < 0.01 ? m : new Map(m).set(key, width / height)));
  }, []);
  const onLayout = useCallback((l: { per: number; max: number }) => setLayout((o) => (o.per === l.per && o.max === l.max ? o : l)), []);
  const bigger = () => setCols(Math.max(1, layout.per - 1));
  const smaller = () => setCols(Math.min(layout.max, layout.per + 1));
  // MI1: the item's id (the row that stores its file) — the top bar, Copy id
  const lid = useLightboxId(items, index);
  // Side by side: what the viewer asked for, kept while the lightbox stays open (null = nothing asked yet: the item's own
  // `pair` decides — compareOnOf); drawn only for an item with an original (`cmp` below). Reset on close, in render
  // (React's "adjust state when a prop changes" pattern; no effect).
  const [compareWanted, setCompareWanted] = useState<boolean | null>(null);
  const [wasOpen, setWasOpen] = useState(drawn);
  // "Raw": kept while the lightbox stays open (drawn only on an item with a raw); reset on close
  const [rawWanted, setRawWanted] = useState(rawOpen);
  // a reference's Original (the switch), kept while open (drawn only on a reference with a copy); reset on close
  const [origWanted, setOrigWanted] = useState(originalOpen);
  // Edit (LE2): the line after a save (or a failure), for the item it was made from; the retouch mode itself is
  // useLightboxRetouch's (below)
  const [editNote, setEditNote] = useState<{ key: string; note: EditNote } | null>(null);
  // SP-W5 3: the item the lightbox opened on — its stage asks for the original at once (StagePicture `rest`: no step to
  // rest from); set on open, cleared on the first step and on the close, so every item stepped to keeps the rest
  const [openedOn, setOpenedOn] = useState<string | null>(drawn ? openKey : null);
  if (drawn !== wasOpen) setOpenedOn(drawn ? openKey : null);
  if (drawn !== wasOpen) {
    setWasOpen(drawn);
    if (!drawn) {
      setCompareWanted(null);
      setRawWanted(false);
      setOrigWanted(false);
      setPanel(!compare);
    }
  }
  // closed: no line (the retouch mode ends by itself — useLightboxRetouch's `open`)
  if (!drawn && editNote) setEditNote(null);
  if (openedOn && item && item.key !== openedOn) setOpenedOn(null);
  useEffect(() => {
    if (!editNote) return;
    const t = setTimeout(() => setEditNote(null), editNote.note.error ? 8_000 : 12_000);
    return () => clearTimeout(t);
  }, [editNote]);
  // focus: the dialog's root (the desktop's or the phone's) and what had the focus when it opened
  const rootRef = useRef<HTMLElement | null>(null);
  const setRoot = useCallback((el: HTMLElement | null) => {
    rootRef.current = el;
  }, []);
  // the retouch mode (LE2): on the item on show; after a save its line ("Saved as a new picture · Open")
  const onEditNote = useCallback((key: string, note: EditNote) => setEditNote({ key, note }), []);
  const focusRoot = useCallback(() => rootRef.current?.focus({ preventScroll: true }), []);
  const rt = useLightboxRetouch({ open: drawn, itemKey: item?.key ?? null, phone, onNote: onEditNote, focusRoot });
  const retouching = rt.active;
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!drawn) return;
    // the opener: what had the focus outside the dialog (a tile, a card, a row — the body is none)
    const at = document.activeElement;
    if (at instanceof HTMLElement && at !== document.body && !at.closest("[data-lightbox]")) openerRef.current = at;
    // into the dialog (again after a desktop ↔ phone switch, which draws the other root)
    const root = rootRef.current;
    if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
  }, [drawn, phone]);
  useEffect(() => {
    if (drawn) return;
    // closed: back to the opener when it is still on the page and nothing else took the focus meanwhile
    const back = openerRef.current;
    openerRef.current = null;
    const at = document.activeElement;
    if (back?.isConnected && (!at || at === document.body)) back.focus({ preventScroll: true });
  }, [drawn]);
  // where the player that mounts next starts: the time the other one was at when the mode was switched (same item only)
  const [handoff, setHandoff] = useState<{ key: string; t: number } | null>(null);

  const making = useMaking(item, variant === "trending", characterHint);
  const source = item && variant !== "trending" ? compareSourceOf(item) : null;
  const cmp = compareOnOf(compareWanted, item, !!source);
  // the feed variant's Raw toggle, on an item with a raw only; `view` = what the stage, Download and Details show
  const hasRaw = variant === "feed" && !!item?.raw;
  const rawOn = rawWanted && hasRaw;
  const toggleRaw = () => setRawWanted((w) => !w);
  const toggleCompare = () => {
    if (!item || !source) return;
    const v = document.querySelector<HTMLVideoElement>(".lb-root .lb-vid, .plb-root .lb-vid, .plb-root .plb-vid");
    setHandoff(v && v.currentTime > 0 ? { key: item.key, t: v.currentTime } : null);
    setCompareWanted(!cmp);
  };

  const step = (d: number) => {
    const next = items[Math.max(0, Math.min(items.length - 1, index + d))];
    if (next && index >= 0 && next.key !== openKey) onOpen(next.key);
  };

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const root = rootRef.current;
      // Tab and Shift+Tab stay inside the dialog (from a field too) — the last stop wraps to the first and back
      if (e.key === "Tab" && root && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector(OVER_LIGHTBOX)) {
        const stops = tabStopsIn(root);
        const at = document.activeElement;
        const k = tabWrapOf(stops.length, at instanceof HTMLElement ? stops.indexOf(at) : -1, e.shiftKey);
        if (k !== null) {
          e.preventDefault();
          e.stopPropagation();
          (k < 0 ? root : stops[k]).focus();
        }
        return;
      }
      // a window over the lightbox (the Library a Pick… opened, a menu, the Save picker, the confirm dialog) owns its keys
      if (document.querySelector(OVER_LIGHTBOX)) return;
      const own = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      // Enter / Space aimed at one of the dialog's own controls are that control's; anywhere else they are the lightbox's
      const ctl = t?.closest(CONTROL) ?? null;
      const onControl = !!ctl && !!root && root.contains(ctl);
      // retouching: esc = Cancel, ⌘Z / ⇧⌘Z = undo / redo (from a slider too), the lightbox's own keys do nothing
      if (retouching) return rt.onKey(e, own, onControl);
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (compare) {
        // Compare: esc = back to the grid (alone) / close (on the grid); g = the grid on / off; on the grid − + space Enter
        const k = e.key;
        if (k === "Escape") return own(), gridOn ? compare.onClose() : compare.onGrid(true);
        if (k === "g" || k === "G") return own(), compare.onGrid(!gridOn);
        if (gridOn && (k === "-" || k === "_")) return own(), smaller();
        if (gridOn && (k === "+" || k === "=")) return own(), bigger();
        if (gridOn && k === " " && !onControl) return own(), setPlaying((p) => !p);
        if (gridOn && k === "Enter" && !onControl) return own(), compare.onGrid(false);
      }
      if (e.key === "Escape") {
        own();
        onOpen(null);
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        own();
        const next = items[Math.max(0, Math.min(items.length - 1, index + (e.key === "ArrowRight" ? 1 : -1)))];
        if (next && next.key !== item.key) onOpen(next.key);
      } else if (e.key === "i" || e.key === "I") {
        own();
        setPanel(!panel);
      } else if ((e.key === "c" || e.key === "C") && source) {
        own();
        toggleCompare();
      } else if ((e.key === "l" || e.key === "L") && hasRaw) {
        // l = Raw (the LUT off / on)
        own();
        if (!e.repeat) toggleRaw();
      } else if (e.key === "Enter" && !onControl) {
        // never the opener behind the dialog (a tile, a card: it would open its picture again)
        own();
      } else if (e.key === " ") {
        // Side by side: space = the shared bar's ▶ / ⏸ (both)
        const both = document.querySelector<HTMLButtonElement>(".lb-root [data-together], .plb-root [data-together]");
        if (both) {
          own();
          both.click();
          return;
        }
        const v = document.querySelector<HTMLVideoElement>(".lb-root .lb-vid");
        if (v) {
          own();
          if (v.paused) void v.play().catch(() => {});
          else v.pause();
        } else if (!onControl) {
          // a picture's stage — nothing to play, nothing behind it to press, no page to scroll under it
          own();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // toggleCompare reads only state listed here (item, source, cmp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, index, items, onOpen, panel, source, cmp, hasRaw, compare, gridOn, layout, retouching, rt.onKey]);

  // The neighbours' pictures loaded ahead, so a step ← / → draws from the cache: exactly what their stage will ask for
  // (stageRequestOf — the screen-sized variant when an item carries one, never its original as well). Keyed by the URLs,
  // not by `items`: a page that rebuilds its list does not cancel and restart them. Not when the browser saves data.
  const feedLb = variant === "feed";
  // the last step's direction (React's "information from the previous render": a state set while rendering)
  const [walk, setWalk] = useState<{ index: number; dir: 1 | -1 }>({ index, dir: 1 });
  if (index !== walk.index) setWalk({ index, dir: index >= 0 && walk.index >= 0 && index < walk.index ? -1 : 1 });
  // each line = "<its url>\t<its key>": its shape is known before the step to it, so its frame opens right (noteShape)
  const ahead = item
    ? [1, -1]
        .map((d) => {
          const adj = items[index + d];
          if (!adj) return "";
          // a video neighbour: the still its stage shows first (no blank stage before its first frame)
          if (adj.video) return adj.poster ?? displayStillOf(adj.url) ?? "";
          // OP12: a neighbour whose original this page already loaded is held by its original (no download), else stageRequestOf
          return preloadRequestOf(stagePictureOf(adj, { feed: feedLb, raw: rawWanted, original: origWanted }), isOriginalLoaded) || "";
        })
        .map((u, i) => u && `${u}\t${items[index + (i ? -1 : 1)].key}`)
        .filter(Boolean)
        .join("\n")
    : "";
  useEffect(() => {
    if (!ahead || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const imgs = ahead.split("\n").map((line) => {
      const [u, key] = line.split("\t");
      const im = new window.Image();
      im.onload = () => noteShape(key, im.naturalWidth, im.naturalHeight);
      im.src = u;
      return im;
    });
    return () => {
      imgs.forEach((im) => {
        im.src = "";
      });
    };
  }, [ahead, noteShape]);
  // VL1: whether the videos on show and beside it have a playback copy is asked together (one request), so a step lands
  // on a known answer and its player starts with the copy
  const videosNear = item ? [items[index], items[index + 1], items[index - 1]].flatMap((x) => (x?.video ? [x.url] : [])).join("\n") : "";
  useEffect(() => {
    if (videosNear) wantPlayCopies(videosNear.split("\n"));
  }, [videosNear]);

  // OP12: ONE original loaded ahead — once the original on show has loaded, the next item's in the direction of the last
  // step (forward at first), so a rested step is sharp at once; fast stepping asks for nothing extra (the one on show
  // never loads). A step TO it keeps it (the stage takes it over); a step elsewhere or a close cancels it; not when the
  // browser saves data; written to loadedOriginals on load (aheadActionOf is the rule).
  const stageOpts = { feed: feedLb, raw: rawWanted, original: origWanted };
  const shownPic = item ? stagePictureOf(item, stageOpts) : null;
  const shownLoaded = useOriginalLoaded(shownPic?.light ? shownPic.url : null);
  const nextOriginal = item && shownLoaded ? nextOriginalOf(index, walk.dir, items.length, (i) => stagePictureOf(items[i], stageOpts), isOriginalLoaded) : null;
  const aheadShown = shownPic?.light ? shownPic.url : null;
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return cancelAhead();
    const a = aheadActionOf({ shown: aheadShown, shownLoaded, next: nextOriginal, inflight: aheadInFlight() });
    if (a.cancel) cancelAhead();
    if (a.start) startAhead(a.start);
  }, [aheadShown, shownLoaded, nextOriginal]);
  // the close (or the page leaving): nothing loads ahead for a Lightbox nobody looks at
  const open = !!item;
  useEffect(() => {
    if (!open) return;
    return () => releaseAhead();
  }, [open]);

  if (!item) return null;
  const startAt = handoff && handoff.key === item.key ? handoff.t : 0;
  // Edit (LE1): the file on show (the raw while Raw is on; a reference's no-background copy until Original), the Saved
  // folder the original sits in (the Saved tab's), the target — null = no Edit on this item
  const rawRowKey = item.key.split("#")[0];
  const rowKey = isUuid(rawRowKey) ? rawRowKey : isUuid(item.dbId ?? "") ? item.dbId! : isUuid(lid.id ?? "") ? lid.id! : rawRowKey;
  const shownUrl = item.reference ? refStageOf(item, origWanted).url : (hasRaw ? lbShownOf(item, rawOn) : item).url;
  // SV3b (B8): the Feed names its output's folder through `editFolderOf` (the Saved tab through `inOf`)
  const holder = saved?.inOf?.(item.id) ?? (isUuid(rowKey) ? (saved?.inOf?.(rowKey.toLowerCase()) ?? saved?.editFolderOf?.(rowKey.toLowerCase()) ?? null) : null);
  const editTarget = gridOn ? null : editTargetOf(item, shownUrl, variant, holder ? { id: holder.folderId, path: holder.path } : null, isUuid(rowKey) ? rowKey.toLowerCase() : null);
  const startEdit = () => {
    if (!editTarget) return;
    setEditNote(null);
    rt.start(editTarget);
  };
  const carousel = carouselPhotoOf(item, variant);
  const editDone = editNote && editNote.key === item.key && !retouching ? editNote.note : null;
  // CX1: the right-click menu's Edit on this file starts the editor (once)
  const editAsk = <EditAskTaker key={item.key} keys={itemKeysOf(item)} start={editTarget ? startEdit : null} />;
  if (phone && !gridOn)
    return (
      <>
        {editAsk}
        {rt.host}
        <PhoneLightbox
          items={items}
          index={index}
          onOpen={onOpen}
          variant={variant}
          onDownload={onDownload}
          compare={cmp}
          onCompare={source ? toggleCompare : undefined}
          raw={rawOn}
          onRaw={hasRaw ? toggleRaw : undefined}
          startAt={startAt}
          making={variant === "trending" ? making : undefined}
          saved={saved}
          saveCharacter={making.forChar?.id ?? characterHint}
          original={origWanted}
          onOriginal={setOrigWanted}
          rootRef={setRoot}
          edit={editTarget ? { kind: editTarget.kind, onEdit: startEdit } : undefined}
          editDone={editDone ? <EditDone note={editDone} phone onOpen={() => onOpen(null)} /> : null}
          retouch={retouching ? <PhoneRetouch r={rt} rootRef={setRoot} label={lid.id ?? item.id} /> : null}
          carousel={carousel}
          onCarousel={onCarousel}
        />
      </>
    );
  const many = items.length > 1;
  const trend = variant === "trending";
  const view = hasRaw ? lbShownOf(item, rawOn) : item;
  // a reference — the stage on its no-background copy (or the original), the switch when it has a copy
  const rf = item.reference ?? null;
  const stage = refStageOf(item, origWanted);
  // what the stage draws (the neighbours are loaded ahead by the same rule)
  const pic = stagePictureOf(item, { feed: feedLb, raw: rawWanted, original: origWanted });
  const manualTarget = trend ? manualTargetOf(item, making.ready ? making.reelId : null) : null;
  // the feed variant's Save to… — a finished output's ROW (the key's row id), only with the page's `saved`
  const outSave = variant === "feed" && saved ? saved : null;
  const outRow = outSave && item.url && isUuid(item.key.split("#")[0]) ? item.key.split("#")[0].toLowerCase() : null;
  // Open in the Studio (not on Trending's items: Do manually is theirs) — when there is one, the panel's first action
  const studio = !trend ? (item.studio ?? null) : null;
  // the frame's shape: the file's own once it is known (a picture some feeds call 9:16 for want of its size was drawn
  // between black bars); a reference keeps its slot's
  const ar = (rf ? 0 : shapes.get(item.key)) || (item.ar > 0 ? item.ar : 9 / 16);
  const h = mediaHeightOf(ar);
  const download = () => void (onDownload ? onDownload(view) : downloadUrl(view.url));
  // Download no background — the copy itself (a PNG on our storage), never re-encoded
  const downloadCut = () => void (rf?.cut ? downloadUrl(rf.cut) : undefined);
  const keys0 = source ? (many ? LB_COPY.keysCompare : LB_COPY.keysOneCompare)
    : many ? LB_COPY.keys : LB_COPY.keysOne;
  const keys = hasRaw ? withLutKey(keys0) : keys0;
  const showPanel = !retouching && panel;

  // retouching: the panel is Retouch's, and a click beside the picture never closes (Cancel does).
  // Shared Fragment matches PhoneLightbox branch's leading children so resizing across 700 px keeps RetouchSessionHost mounted.
  return (
    <>
      {editAsk}
      {rt.host}
      <div ref={setRoot} className={`lb-root${showPanel || retouching ? " panel" : ""}${retouching ? " retouch" : ""}`} role="dialog" aria-modal="true" aria-label={lid.id ?? item.id} tabIndex={-1} data-lightbox onClick={() => !retouching && onOpen(null)}>
      <div className="lb-stage">
        <div className="lb-top" onClick={(e) => e.stopPropagation()}>
          {gridOn ? (
            <>
              <span className="id lbc-t">{CMP_COPY.title}</span>
              <span className="meta">{CMP_COPY.count(items.length)}</span>
            </>
          ) : (
            <>
              <span className="id" title={lid.id ?? undefined} data-media-id={lid.id ?? ""}>{lid.shown}</span>
              <span className="meta">{lbMetaOf(item, index, items.length, variant)}</span>
            </>
          )}
          <span className="sp" />
          {retouching ? <RetouchStrip r={rt} /> : (<>
          {gridOn && (
            <div className="lbc-size" role="group" aria-label={CMP_COPY.size}>
              <button type="button" className={`lb-btn lbc-fit${cols === null ? " on" : ""}`} title={CMP_COPY.fitTip} aria-pressed={cols === null} onClick={() => setCols(null)} data-compare-fit>
                {CMP_COPY.fit}
              </button>
              <button type="button" className="lb-btn" title={CMP_COPY.bigger} aria-label={CMP_COPY.bigger} disabled={layout.per <= 1} onClick={bigger}>
                <Svg size={14} d={I_PLUS} sw={2} />
              </button>
              <input
                type="range"
                className="lbc-range"
                min={1}
                max={layout.max}
                step={1}
                // left = bigger (fewer per row), right = smaller
                value={layout.max + 1 - layout.per}
                aria-label={CMP_COPY.size}
                aria-valuetext={CMP_COPY.perRow(layout.per)}
                onChange={(e) => setCols(layout.max + 1 - Number(e.currentTarget.value))}
                disabled={layout.max <= 1}
                data-compare-size
              />
              <button type="button" className="lb-btn" title={CMP_COPY.smaller} aria-label={CMP_COPY.smaller} disabled={layout.per >= layout.max} onClick={smaller}>
                <Svg size={14} d={I_MINUS} sw={2} />
              </button>
              <span className="per" data-compare-per>
                {CMP_COPY.perRow(layout.per)}
              </span>
            </div>
          )}
          {gridOn && items.some((x) => x.video) && (
            <>
              <button type="button" className="lb-btn" title={playing ? CMP_COPY.pauseAll : CMP_COPY.playAll} aria-label={playing ? CMP_COPY.pauseAll : CMP_COPY.playAll} onClick={() => setPlaying((p) => !p)} data-compare-play>
                <Svg size={12} d={playing ? I_PAUSE : I_PLAY} fill />
              </button>
              <button type="button" className="lb-btn" title={CMP_COPY.restartTip} aria-label={CMP_COPY.restart} onClick={() => (setRestart((r) => r + 1), setPlaying(true))} data-compare-restart>
                <Svg size={15} d={I_RESTART} />
              </button>
            </>
          )}
          {!gridOn && stage.canSwitch && <RefSwitch original={!stage.cut} onOriginal={setOrigWanted} />}
          <span className="keys">{gridOn ? CMP_COPY.keys : compare ? `${keys} · g` : keys}</span>
          {compare && (
            <button type="button" className={`lb-btn${gridOn ? " on" : ""}`} title={gridOn ? CMP_COPY.openCurrent : CMP_COPY.backTip} aria-label={gridOn ? CMP_COPY.openCurrent : CMP_COPY.backTip} aria-pressed={gridOn} onClick={() => compare.onGrid(!gridOn)} data-compare-toggle>
              <Svg size={15} d={I_COMPARE} sw={1.8} />
            </button>
          )}
          {hasRaw && !gridOn && (
            <button type="button" className={`lb-btn lb-raw${rawOn ? " on" : ""}`} title={LB_COPY.tipRaw} aria-pressed={rawOn} data-raw onClick={toggleRaw} {...tipAttrs({ name: rawWordOf(item), say: TOOL_HINTS.raw })}>
              <RawGlyph size={15} />
              {rawWordOf(item)}
            </button>
          )}
          {source && !gridOn && (
            <button type="button" className={`lb-btn lb-sbs${cmp ? " on" : ""}`} title={LB_COPY.tipCompare} aria-pressed={cmp} data-sbs onClick={toggleCompare} {...tipAttrs({ name: item.compareLabel ?? LB_COPY.sideBySide, say: TOOL_HINTS.sideBySide })}>
              <Svg size={15} d={I_SBS} sw={2} />
              {item.compareLabel ?? LB_COPY.sideBySide}
            </button>
          )}
          {editTarget && (
            <button type="button" className="lb-btn lb-edit" title={editTarget.kind === "image" ? EDIT_COPY.tipPhoto : EDIT_COPY.tipVideo} onClick={startEdit} data-edit {...tipAttrs({ name: EDIT_COPY.edit, say: TOOL_HINTS.edit })}>
              <EditGlyph size={15} />
              {EDIT_COPY.edit}
            </button>
          )}
          {!gridOn && actions?.(item)}
          <button type="button" className={`lb-btn${showPanel ? " on" : ""}${gridOn ? " lbc-ph-off" : ""}`} title={LB_COPY.tipDetails} aria-label={LB_COPY.details} aria-pressed={showPanel} onClick={() => setPanel(!panel)} {...tipAttrs({ name: LB_COPY.details, say: TOOL_HINTS.details })}>
            <Svg size={15} d={I_INFO} />
          </button>
          {/* a reference's buttons are named Download original · Close */}
          <button type="button" className="lb-btn" title={rf ? SLOT_COPY.downloadOriginal : LB_COPY.tipDownload} aria-label={rf ? SLOT_COPY.downloadOriginal : LB_COPY.tipDownload} onClick={download} {...tipAttrs({ name: rf ? SLOT_COPY.downloadOriginal : LB_COPY.tipDownload, say: TOOL_HINTS.downloadOne })}>
            <Svg size={15} d={I_DOWN} />
          </button>
          <button type="button" className="lb-btn" title={compare ? CMP_COPY.close : LB_COPY.tipClose} aria-label={compare ? CMP_COPY.close : rf ? LB_COPY.close : LB_COPY.tipClose} onClick={() => (compare ? compare.onClose() : onOpen(null))} {...tipAttrs({ name: compare ? CMP_COPY.close : LB_COPY.close, say: TOOL_HINTS.close })}>
            <Svg size={12} d={I_X} sw={2.4} />
          </button>
          </>)}
        </div>
        <div className={`lb-mid${gridOn ? " lbc-mid" : ""}`} data-zoom-room>
          {gridOn && compare ? (
            <CompareGrid items={items} current={item.key} cols={cols} playing={playing} restart={restart} onOpen={(k) => (onOpen(k), compare.onGrid(false))} onPick={onOpen} onShape={compare.onShape} onLayout={onLayout} />
          ) : null}
          {many && !gridOn && !retouching && (
            <button type="button" className="lb-arrow" title={LB_COPY.tipPrev} aria-label={LB_COPY.tipPrev} disabled={index === 0} onClick={(e) => (e.stopPropagation(), step(-1))}>
              <Svg size={22} d={I_PREV} sw={1.4} />
            </button>
          )}
          {gridOn ? null : retouching ? (
            // the retouch's stage in the media's own box: same place, same size
            <RetouchStage r={rt} poster={item.poster} style={{ height: `min(${h}px, 100%)`, aspectRatio: String(ar) }} />
          ) : cmp && source ? (
            <ComparePair key={item.key} item={view} source={source} maxH={compareHeightOf(item.ar)} startAt={startAt} />
          ) : (
            <div
              className={`lb-media${stage.cut ? " cut" : ""}`}
              style={{ height: `min(${h}px, 100%)`, aspectRatio: String(ar) }}
              onClick={(e) => e.stopPropagation()}
              onLoadCapture={(e) => e.target instanceof HTMLImageElement && noteShape(item.key, e.target.naturalWidth, e.target.naturalHeight)}
              onLoadedMetadataCapture={(e) => e.target instanceof HTMLVideoElement && noteShape(item.key, e.target.videoWidth, e.target.videoHeight)}
            >
              {!pic ? (
                // (no picture to draw = a video: stagePictureOf)
                <Player key={item.key} item={item} startAt={startAt} />
              ) : (
                // the original picture (never a thumb — originals are sacred; the raw one when Raw is on; a reference's no-background
                // copy until Original is asked for); RD1f: an item's `display` variant when it carries one — Download keeps the original;
                // LS1: a file with no screen-sized picture (not on our storage) is drawn as it is
                // RD1h: a `display` variant is shown only once fully decoded, over its blurred thumb (ComparePair Still)
                // a pinch zooms the picture out of its frame, over the stage
                <ZoomBox key={item.key}>
                  {pic.display ? (
                    <Still url={pic.url} display={pic.display} className="lb-img" />
                  ) : pic.light ? (
                    // OP12 / LS1: the screen-sized picture at once (over the page's tile preview while it loads), the original
                    // over it once the step rests and it is decoded; keyed by the file (the Raw / Original switch is another one)
                    <StagePicture key={pic.url} url={pic.url} light={pic.light} tile={pic.tile} className="lb-img" rest={item.key !== openedOn} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pic.url} alt="" className="lb-img" draggable={false} />
                  )}
                </ZoomBox>
              )}
            </div>
          )}
          {many && !gridOn && !retouching && (
            <button type="button" className="lb-arrow" title={LB_COPY.tipNext} aria-label={LB_COPY.tipNext} disabled={index === items.length - 1} onClick={(e) => (e.stopPropagation(), step(1))}>
              <Svg size={22} d={I_NEXT} sw={1.4} />
            </button>
          )}
        </div>
        {many && !retouching && (
          <div className="lb-bottom" onClick={(e) => e.stopPropagation()}>
            <Strip items={items} index={index} onPick={(k) => onOpen(items[k].key)} />
          </div>
        )}
        {editDone && <EditDone note={editDone} onOpen={() => onOpen(null)} />}
      </div>

      {retouching && <RetouchPanel r={rt} />}
      {showPanel && (
        <aside className="lb-panel" onClick={(e) => e.stopPropagation()}>
          <div className="hd">
            <span className="t">{LB_COPY.details}</span>
            <button type="button" className="hide" onClick={() => setPanel(false)}>
              {LB_COPY.hide}
            </button>
          </div>
          <div className="cur">
            <Thumb url={view.thumb ?? view.url} video={item.video} poster={item.poster} width={64} className={rf ? "th fit" : "th"} />
            {rf ? (
              // a reference's card — "{Character} · {nn}" over "{name}"
              <div className="tx">
                <span className="a">{rf.card.a}</span>
                <span className="b">{rf.card.b}</span>
              </div>
            ) : (
              <div className="tx">
                <span className="a">{item.name}</span>
                <span className="b">{item.sub ?? (trend ? LB_COPY.onTrending : lid.shown)}</span>
              </div>
            )}
          </div>
          {/* SN1: what is asked for from this content, before anything else (Saved only) */}
          {trend && saved?.notesOf && <SavedNotes key={`nt:${item.id}`} itemId={item.id} ctx={saved} />}
          {outRow && outSave?.notesOf && <SavedNotes key={`nt:${outRow}`} itemId={outRow} ctx={outSave} />}
          {trend && <MakingCaption m={making} />}
          {!trend && item.sources.length > 0 && (
            <>
              <span className="lab">{LB_COPY.madeFrom}</span>
              {item.sources.map((s) => {
                const inner = (
                  <>
                    {s.thumb ? <Thumb url={s.thumb} video={!!s.video} poster={s.poster ?? undefined} width={64} className="th" /> : <span className="th" />}
                    <div className="tx">
                      <span className="a">{s.label}</span>
                      <span className="b">{s.meta}</span>
                    </div>
                  </>
                );
                const key = `${s.label}:${s.thumb ?? s.meta}`;
                // the original opens full size in a new tab; a row with no file stays plain
                return s.url ? (
                  <a className="src" key={key} href={s.url} target="_blank" rel="noopener" title={LB_COPY.openOriginalTab}>
                    {inner}
                  </a>
                ) : (
                  <div className="src" key={key}>
                    {inner}
                  </div>
                );
              })}
            </>
          )}
          <span className="lab">{trend ? LB_COPY.reel : LB_COPY.info}</span>
          {(trend ? making.rows : view.info).map((r) => (
            <div className="kv" key={r.label} {...(r.who ? { "data-who": "" } : {})}>
              <span className="l">{r.label}</span>
              <span className="v" title={r.title ?? r.value}>
                {r.value}
              </span>
            </div>
          ))}
          {trend && <MakingFor m={making} />}
          <span className="fill" />
          <span className="note">{rf ? SLOT_COPY.note : trend ? LB_COPY.noteTrending : LB_COPY.note}</span>
          {/* Do manually in the Studio — the clip and the For character, nothing asked, nothing spent */}
          {trend && manualTarget && <DoManuallyRow target={manualTarget} forChar={making.forChar} />}
          {/* Save to… (a pointer, nothing spent); the Saved tab's In: · Move to… · Remove from folder */}
          {trend && saved && <SaveToRow key={`sv:${item.key}`} itemId={item.post?.id ?? item.id} picture={item.post ?? null} characterId={making.forChar?.id ?? characterHint} onSaved={saved.onSaved} onUnsaved={saved.onUnsaved} unsave={!saved.inOf} />}
          {trend && saved?.inOf && <SavedInRows key={`in:${item.id}`} itemId={item.id} ctx={saved} />}
          {/* Open in the Studio — the references, the settings and the prompt exactly as sent; nothing spent. LD1 (2026-12-17,
              Adam: "we should have open in studio in first imo instead of download"): the panel's first action and its black
              one; Download original goes under it, outlined */}
          {studio && (
            <>
              <Link href={studio.href} className="dl mk-man main" title={studio.hint} prefetch={false} data-open-studio>
                <SlidersGlyph size={13} />
                {studio.label ?? OPEN_COPY.row}
              </Link>
              <span className="mk-man-hint">{studio.hint}</span>
            </>
          )}
          <button type="button" className={studio ? "dl ol" : "dl"} onClick={download}>
            <Svg size={12} d={I_DOWN} sw={2.2} />
            {LB_COPY.download}
            <span className="m">{fileMetaOf(view.file)}</span>
          </button>
          {/* a reference's no-background copy (outline, PNG) — only when it has one */}
          {rf?.cut && (
            <button type="button" className="dl ol" onClick={downloadCut} data-download-cut="">
              <Svg size={12} d={I_DOWN} sw={2.2} />
              {SLOT_COPY.downloadNoBackground}
              <span className="m">{SLOT_COPY.noBackgroundFormat}</span>
            </button>
          )}
          {/* Save to… on the output's row (a pointer, nothing spent); the Saved tab's In: · Move to… · Remove */}
          {outRow && outSave && <SaveToRow key={`so:${outRow}`} itemId={outRow} characterId={null} target="output" onSaved={outSave.onSaved} onUnsaved={outSave.onUnsaved} unsave={!outSave.inOf} />}
          {outRow && outSave?.inOf && <SavedInRows key={`soin:${outRow}`} itemId={outRow} ctx={outSave} />}
          {item.link &&
            (item.link.external ? (
              <a className="row" href={item.link.href} target="_blank" rel="noopener noreferrer">
                <Svg size={14} d={I_EXT} />
                {LB_COPY.openOriginal}
              </a>
            ) : (
              <Link className="row" href={item.link.href} title={item.name} prefetch={false}>
                <Svg size={14} d={I_WF} />
                {LB_COPY.openWorkflow}
              </Link>
            ))}
          {/* OC1: Open in Carousel — this picture as her picture; nothing spent */}
          {carousel && <OpenCarousel url={carousel} onCarousel={onCarousel} />}
          <button type="button" className="row" onClick={(e) => lid.copy(e.currentTarget)} title={lid.id ?? undefined} data-copy>
            <Svg size={14} d={I_COPY} />
            {lid.word}
          </button>
        </aside>
      )}
      </div>
    </>
  );
}
