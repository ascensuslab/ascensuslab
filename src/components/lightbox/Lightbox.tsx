"use client";

// THE Hairline lightbox (slice U1, 2026-10-12 — Hairline README §2 "Lightbox", SharpLightbox.dc.html look="panel"; the
// other three looks are not built). The Feed opens it today; Characters, History and Trending (variant "trending")
// switch to it in their slices — until then they keep ui/MediaLightbox.tsx, untouched.
//   - Overlay: inset 0 (over the strip, z 40), --m-scrim + blur(28px) saturate(1.3).
//   - Top strip 44 px (glass, hairline): the id (mono 13 / 600), the meta "Wan 3.0 Prime · one call · 9:16 · 8 / 186",
//     the keys "← → · i · esc" (mono 11), Details · Download · Close (30 × 30).
//   - The media centred: 9:16 → 680 px tall, 3:4 → 620, 16:9 → 500 (clamped to the room), radius 6, black,
//     --m-shadow. The ORIGINAL plays (never a re-encode); the controls overlay the bottom: the gradient, play / pause,
//     "0:05 / 0:12" (12 px tabular), volume, a 2 px bar (click to seek). Sound: at the app's ONE volume (VT2, 2026-10-25 —
//     src/lib/ui/volume.ts; the speaker here is the app's mute, the floating control's slider sets the level).
//   - Arrows 38 × 38, transparent (hover --m-glass-2), 18 px from the media, .35 at the ends.
//   - Bottom strip 72 px (--m-glass, padding 2): the neighbours at their real shapes, 2 px gaps, centred on the current
//     one and running off both edges; the others at .55 (hover 1), the current with a 2 px --m-ink inset ring.
//   - Details 260 px (glass, an inset-left hairline, padding 14 10 12): "Details" + "Hide"; the current row (44 px,
//     --m-sel); "Made from" (44 px rows, left out when nothing is known); Info (28 px rows); the note; Download original
//     ("MP4 · 13.4 MB" at .65 — the type alone when the size is not known); Open workflow (or Open original ↗ for
//     Trending); Copy id ("Copied" 1.4 s).
//   - Keys (capture phase — an open overlay owns the keyboard): ← / → in the page's order and filters, i toggles the
//     panel, esc closes, space plays / pauses.
//   - Side by side (U9, 2026-10-13 — Daniel's option A, design/showcase/sbs-mock/): when the item has an original to
//     compare with (compareSourceOf — the Made from Clip, or a picture's first picture), the top bar gets "Side by side"
//     before Details (the icon + the word, .on while compare is on, tooltip "Side by side (c)") and the keys read
//     "← → · i · c · esc"; c toggles it. Compare on → ComparePair.tsx in place of the player (Original | Output, each
//     with its own controls, one shared "Together" bar; space = the shared ▶ / ⏸). The mode is kept for the lightbox's session (→ to an item without an original shows the output alone;
//     the next one with an original compares again); a fresh open starts with it off.
//   - Review (U10, 2026-10-14 — a Sources review's reels; `variant: "review"` + `pick`): the top bar gets "Pick" /
//     "Picked ✓" before Details (the .lb-btn look with its word, .on + aria-pressed while picked), the keys read
//     "← → · space · i · esc" and Space toggles the pick (the video plays / pauses on a click); the panel's first row is the
//     reel's label + handle with the same toggle; the strip rings the picked thumbs (a 2 px ink ring + a check disc). The
//     page owns the marks (its PATCH, one at a time); Esc returns to it with them kept.
//   - Trending, the making part (H2, 2026-10-14 — round 9 CHANGES §5, Daniel's direction A): the rail looks (the caption,
//     Reel rows Platform · Region · Length · Added by · Posted · Status, For with Done / Retire), then the spacer line,
//     the black `Copy this reel…  ≈ $x` (the dashed-frame glyph, key c) and Download original OUTLINE. Copy slides the Copy
//     sheet (src/components/trending/copy/, one reel, 360 wide) over the rail: the stage narrows, the i button is off, the
//     sheet's back chevron (or esc) returns to Details; the arrows and the strip keep it open and re-target it. All of it
//     reads the reel by its id (TrendingMaking.useMaking) — the Trending page's mount is unchanged; a highlight story or a
//     carousel slide keeps the looking rail as it was. The Feed variant is untouched. ST1 (2026-10-17, round 10 §8):
//     `Do manually in the Studio` (outline, the sliders glyph, a hover hint) under Copy this reel… opens the Studio with
//     the clip and the For character — it asks nothing (src/components/trending/copy/DoManually.tsx); a trending
//     carousel post's row opens Carousel mode with its first photo; the phone's row is in the details sheet.
//   - Saved (SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §2 §3): with `saved` (Trending and the Saved tab
//     pass it) the trending rail gets `Save to…` (outline, the bookmark) under Do manually in the Studio, and the line
//     `Saved to … · Open` after a save; the Saved tab's context adds `In: Anna / walking reels`, `Move to…` and `Remove from
//     folder` (src/components/saved/SaveRows.tsx). The picker owns the keys while it is open ([data-save-picker]).
//   - LT1 (2026-10-25 — Daniel: "i cant see LUT vs no LUT"; opus5-changes/2026-10-25-lut-toggle/BRIEF.md): the "feed"
//     variant, on an item with a raw (a Qwen 2.1 swap picture — LbItem.raw): the top bar gets "Raw" before Side by side
//     (a half-filled circle + the word, .on + aria-pressed while the raw shows, tooltip "Without the LUT (l)"), the keys
//     read "… · l · esc" and l toggles it. On: the stage shows the raw file, Download saves it, the Details LUT row reads
//     "off (raw) · graded 0.3" and File names it (lbShownOf); off: the graded picture, "LUT · 0.3". Kept while the lightbox
//     stays open (the next swap picture shows its raw too; an item without one shows as it is); a fresh open starts graded.
//     Side by side works in both (the canvas stays the original; the output side is what the stage shows).
//   - SO1 (2026-10-28 — opus5-changes/2026-10-28-save-outputs/BRIEF.md §C; Daniel: "also there should be a way to manually
//     save stuff to any saved folder from lightbox"): the "feed" variant with `saved` (the Feed, Made with, the Saved tab's
//     outputs — `target: "output"`) gets `Save to…` right after Download original on a finished output — a pointer to its
//     ROW (the key's row id: a swap ×4 is one save), the picker as on Trending, the line `Saved to … · Open`; the Saved
//     tab's context adds In: · Move to… · Remove under it. History passes no `saved` (not in this slice).
//   - PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §C §E; Daniel: "images must be able to do anything
//     by themselves"): on a trending post's slide (the item's `post`) Save to… opens the picker with This picture · Whole
//     post (the row remounts per slide — its line belongs to the slide) and Do manually opens the Studio on that picture
//     (photo=trending:<id>#<n>); the Saved tab's In: · Move to… · Remove act on the item's id (`<id>#<n>` for a picture
//     saved by itself).
//   - Phone (below 700 px): PhoneLightbox.tsx — the phone package's full-screen layer with the details sheet.
//   - WD1 (2026-11-06 — docs/TEAM.md "Who did it"): an item's who-did-it row (LbRow.who: "By | daniel · 5 Nov" on an output,
//     "Added by | …" on her reference — team mode only, the page adds it) is its last Info row, marked data-who.
//   - UI3 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI3-lightbox.md; the handoff CHANGES.md §7): a
//     character's reference (LbItem.reference — characters/slotLightbox.ts) opens on its NO-BACKGROUND copy, standing on the
//     floor on --m-tile with the hairline (top 5 %, bottom-aligned); the top bar gets the switch `No background` · `Original`
//     (radiogroup "Show", after the spacer, before the keys — kept while the lightbox stays open, a fresh open starts on the
//     copy); Original = the file as it came, contained on #000, as every picture. No copy → the original and no switch.
//     Download's and Close's titles are §7's (`Download original`, `Close · esc`); the strip's thumbs stand whole on the floor
//     (an extra's on --m-sel); the panel's row is the card "{Character} · {nn}" / "{name}", Info = the item's rows, the note
//     §7's, Download original + its format, `Download no background` + PNG (outline; with a copy), Open original, Copy id —
//     which copies the asset's uuid (copyValueOf; every other item copies its id as before). The phone: PhoneLightbox.tsx.
//   - Focus (UI3, every page): on open the focus moves into the dialog (its root, tabIndex −1) and goes back to the opener
//     on close (when it is still there and nothing else took the focus); Tab and Shift+Tab cycle inside the dialog; Enter and
//     Space on the stage (the dialog itself, the picture) are the lightbox's and never reach a control behind it — its own
//     buttons keep theirs. A window over the lightbox (the Library a Pick… opened, a menu, the Save picker, the confirm
//     dialog) owns its keys.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { audibleOf, followVolume, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";
import Link from "next/link";
import VideoStill from "@/components/ui/VideoStill";
import PhoneLightbox from "@/components/lightbox/PhoneLightbox";
import ComparePair from "@/components/lightbox/ComparePair";
import RefSwitch from "@/components/lightbox/RefSwitch";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { useIsPhone } from "@/lib/useIsPhone";
import { CopyButton, MakingCaption, MakingFor, MakingSheet, useMaking } from "@/components/trending/copy/TrendingMaking";
import { DoManuallyRow, SlidersGlyph, manualTargetOf } from "@/components/trending/copy/DoManually";
import { OPEN_COPY } from "@/components/studio/fromRow";
import { clearInputs } from "@/components/trending/copy/useCopyData";
import { CS_COPY } from "@/components/trending/copy/copyModel";
import { SaveToRow, SavedInRows, type LbSaved } from "@/components/saved/SaveRows";
import { isUuid } from "@/lib/saved/model";
import { SLOT_COPY } from "@/components/characters/slotsModel";
import {
  COPIED_MS,
  LB_COPY,
  clockOf,
  compareHeightOf,
  compareSourceOf,
  copyValueOf,
  fileMetaOf,
  lbMetaOf,
  lbShownOf,
  mediaHeightOf,
  refStageOf,
  stripWindowOf,
  tabWrapOf,
  withLutKey,
  type LbDownload,
  type LbItem,
  type LbPick,
  type LbVariant,
} from "@/components/lightbox/lightboxModel";

export type { LbItem, LbPick, LbVariant } from "@/components/lightbox/lightboxModel";

// ── the icons (SharpLightbox.dc.html, verbatim paths) ──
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
// the review variant: a picked thumb's check (the review tiles' tick)
const I_TICK = "M5 12.5l4.5 4.5L19 7";
// Side by side: two rounded rectangles side by side (sbs-mock A's icon: rects 3,4 8×16 and 13,4 8×16, rx 1.5)
const I_SBS =
  "M4.5 4h5A1.5 1.5 0 0 1 11 5.5v13A1.5 1.5 0 0 1 9.5 20h-5A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4z M14.5 4h5A1.5 1.5 0 0 1 21 5.5v13A1.5 1.5 0 0 1 19.5 20h-5A1.5 1.5 0 0 1 13 18.5v-13A1.5 1.5 0 0 1 14.5 4z";
/** LT1 "Raw": a half-filled circle (Fable's glyph — the graded half and the plain half) */
const RawGlyph = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth={1.8} />
    <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" />
  </svg>
);

/** a window over the lightbox that owns the keys while it is open: the Library a Pick… opened, a menu, the Save picker,
 *  the confirm dialog (UI3: the phone sheet's Remove picture asks through it) */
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

/** The stage's player: the original, autoplaying at the app's volume, looped; our own controls over it. */
function Player({ item, startAt = 0 }: { item: LbItem; startAt?: number }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  // VT2: the app's one volume — followed while mounted; the speaker mutes / unmutes the app
  const setRef = useCallback((v: HTMLVideoElement | null) => {
    ref.current = v;
    if (v) return followVolume(v);
  }, []);
  const muted = !audibleOf(useAppVolume());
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
      <video
        ref={setRef}
        className="lb-vid"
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
          // back from Side by side: carry on where the pair was
          if (startAt > 0 && startAt < v.duration) v.currentTime = startAt;
        }}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
      />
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
function Strip({ items, index, onPick, picked }: { items: readonly LbItem[]; index: number; onPick: (i: number) => void; picked?: (key: string) => boolean }) {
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
              className={`lb-th${on ? " on" : ""}${picked?.(x.key) ? " picked" : ""}${x.reference ? (x.reference.extra ? " ref x" : " ref") : ""}`}
              style={{ width: width(k) }}
              title={LB_COPY.of(k + 1, items.length)}
              aria-current={on || undefined}
              onClick={() => !on && onPick(k)}
            >
              <Thumb url={x.thumb ?? x.url} video={x.video} poster={x.poster} width={200} />
              {picked?.(x.key) && <span className="lb-pkd" aria-hidden="true"><Svg size={9} d={I_TICK} sw={3.4} /></span>}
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
  pick,
  characterHint = null,
  saved,
  rawOpen = false,
  originalOpen = false,
}: {
  /** the page's outputs in its own order and filters (finished ones) */
  items: readonly LbItem[];
  /** the open item's key; null = closed */
  openKey: string | null;
  onOpen: (key: string | null) => void;
  variant?: LbVariant;
  /** the page's own Download original (Trending: copy to our storage, then download the copy); absent = the file itself */
  onDownload?: LbDownload;
  /** the review variant's pick (U10): the page's marks */
  pick?: LbPick;
  /** Trending (H4): the page's Character filter — the For row's default when a reel has no mapped character */
  characterHint?: string | null;
  /** SV1: the Saved rows (Save to…; the Saved tab's In: / Move to… / Remove) — absent = none */
  saved?: LbSaved;
  /** LT1: the raw shown on first render (the goldens; the page never sets it — a fresh open starts graded) */
  rawOpen?: boolean;
  /** UI3: a reference's Original shown on first render (the goldens; the page never sets it — a fresh open starts on the
   *  no-background copy) */
  originalOpen?: boolean;
}) {
  const phone = useIsPhone();
  const index = openKey ? items.findIndex((x) => x.key === openKey) : -1;
  const item = index >= 0 ? items[index] : undefined;
  // open = an item drawn: the resets below, the focus in and back (UI3) — not openKey alone, which can name an item that left
  // the set (a removed picture) while the page still holds its key; the lightbox then draws nothing and counts as closed
  const drawn = !!item;
  // the panel: open on open (as drawn); i / Details / Hide toggle it
  const [panel, setPanel] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  // Side by side (U9): what the viewer asked for, kept while the lightbox stays open; drawn only for an item with an
  // original (`cmp` below). A fresh open starts with it off — reset on close, in render (React's "adjust state when a
  // prop changes" pattern; no effect). Close = nothing drawn (UI3 repair: also when the open item left the set).
  const [compareWanted, setCompareWanted] = useState(false);
  const [wasOpen, setWasOpen] = useState(drawn);
  // the Copy sheet over the rail (Trending, H2): kept across the arrows, closed with the lightbox
  const [sheet, setSheet] = useState(false);
  // LT1 "Raw": what the viewer asked for, kept while the lightbox stays open (drawn only on an item with a raw); a fresh
  // open starts graded — reset on close with Side by side
  const [rawWanted, setRawWanted] = useState(rawOpen);
  // UI3: a reference's Original (the switch), kept while the lightbox stays open (drawn only on a reference with a copy); a
  // fresh open starts on the no-background copy — reset on close with Raw
  const [origWanted, setOrigWanted] = useState(originalOpen);
  if (drawn !== wasOpen) {
    setWasOpen(drawn);
    if (!drawn) {
      setCompareWanted(false);
      setSheet(false);
      setRawWanted(false);
      setOrigWanted(false);
    }
  }
  // UI3 focus: the dialog's root (the desktop's or the phone's) and what had the focus when it opened
  const rootRef = useRef<HTMLElement | null>(null);
  const setRoot = useCallback((el: HTMLElement | null) => {
    rootRef.current = el;
  }, []);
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
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  // the Copy sheet's kept inputs (H4: Back to Details and `c` reopen it as left) end when the lightbox closes
  useEffect(() => {
    if (openKey === null && variant === "trending") clearInputs("one");
  }, [openKey, variant]);
  const making = useMaking(item, variant === "trending", characterHint);
  const sheetOn = sheet && !!making.reel;
  const review = variant === "review" && !!pick ? pick : null;
  const source = item && variant !== "trending" && !review ? compareSourceOf(item) : null;
  const cmp = compareWanted && !!source;
  // LT1: the feed variant's Raw toggle, on an item with a raw only; `view` = what the stage, Download and Details show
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
      // UI3: Tab and Shift+Tab stay inside the dialog (from a field too) — the last stop wraps to the first and back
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
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // a window over the lightbox (the Library a Pick… opened, a menu, the Save picker, the confirm dialog) owns its keys
      if (document.querySelector(OVER_LIGHTBOX)) return;
      const own = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      // UI3: Enter / Space aimed at one of the dialog's own controls are that control's; anywhere else (the dialog itself,
      // the picture — or, should the focus be behind it, the page) they are the lightbox's
      const ctl = t?.closest(CONTROL) ?? null;
      const onControl = !!ctl && !!root && root.contains(ctl);
      if (e.key === "Escape" && sheetOn) {
        // the sheet first: back to Details
        own();
        setSheet(false);
      } else if (e.key === "Escape") {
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
        // LT1: l = Raw (the LUT off / on)
        own();
        if (!e.repeat) toggleRaw();
      } else if ((e.key === "c" || e.key === "C") && making.ready) {
        // Trending: c = Copy this reel… (CHANGES §5 item 7)
        own();
        setSheet(true);
      } else if (e.key === "Enter" && !onControl) {
        // UI3: never the opener behind the dialog (a tile, a card: it would open its picture again)
        own();
      } else if (e.key === " " && review) {
        // the review variant: space = Pick / take it back (a click on the video plays / pauses)
        own();
        if (!review.locked && !e.repeat) review.toggle(item.key);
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
          // UI3: a picture's stage — nothing to play, nothing behind it to press, no page to scroll under it
          own();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // toggleCompare reads only state listed here (item, source, cmp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, index, items, onOpen, panel, source, cmp, review, making.ready, sheetOn, hasRaw]);

  if (!item) return null;
  const startAt = handoff && handoff.key === item.key ? handoff.t : 0;
  if (phone)
    return (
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
        pick={review ?? undefined}
        making={variant === "trending" ? making : undefined}
        sheet={sheetOn}
        onSheet={setSheet}
        saved={saved}
        saveCharacter={making.forChar?.id ?? characterHint}
        original={origWanted}
        onOriginal={setOrigWanted}
        rootRef={setRoot}
      />
    );
  const many = items.length > 1;
  const trend = variant === "trending";
  const view = hasRaw ? lbShownOf(item, rawOn) : item;
  // UI3: a reference — the stage on its no-background copy (or the original), the switch when it has a copy
  const rf = item.reference ?? null;
  const stage = refStageOf(item, origWanted);
  const manualTarget = trend ? manualTargetOf(item, making.ready ? (making.reel?.id ?? null) : null) : null;
  // SO1: the feed variant's Save to… — a finished output's ROW (the key's row id), only with the page's `saved`
  const outSave = variant === "feed" && saved ? saved : null;
  const outRow = outSave && item.url && isUuid(item.key.split("#")[0]) ? item.key.split("#")[0].toLowerCase() : null;
  const h = mediaHeightOf(item.ar);
  const copy = () => {
    try {
      // UI3: a reference's asset uuid; every other item its id, as before
      void navigator.clipboard?.writeText(copyValueOf(item)).catch(() => {});
    } catch {
      // no clipboard (an insecure origin): the word still confirms
    }
    setCopied(item.key);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), COPIED_MS);
  };
  const download = () => void (onDownload ? onDownload(view) : downloadUrl(view.url));
  // UI3: Download no background — the copy itself (a PNG on our storage), never re-encoded
  const downloadCut = () => void (rf?.cut ? downloadUrl(rf.cut) : undefined);
  const picked = !!review && review.picked(item.key);
  const pickBtn = (cls: string) =>
    review && (
      <button type="button" className={`${cls}${picked ? " on" : ""}`} title={LB_COPY.tipPick} aria-pressed={picked} aria-disabled={review.locked || undefined} data-pick
        onClick={(e) => {
          e.stopPropagation();
          if (!review.locked) review.toggle(item.key);
        }}>
        {picked ? LB_COPY.picked : LB_COPY.pick}
      </button>
    );
  const keys0 = review
    ? many ? LB_COPY.keysReview : LB_COPY.keysReviewOne
    : source ? (many ? LB_COPY.keysCompare : LB_COPY.keysOneCompare)
    : trend && making.ready ? (many ? CS_COPY.keys : CS_COPY.keysOne)
    : many ? LB_COPY.keys : LB_COPY.keysOne;
  const keys = hasRaw ? withLutKey(keys0) : keys0;
  const showPanel = panel && !sheetOn;

  return (
    <div ref={setRoot} className={`lb-root${showPanel ? " panel" : ""}${sheetOn ? " copying" : ""}`} role="dialog" aria-modal="true" aria-label={item.id} tabIndex={-1} data-lightbox onClick={() => onOpen(null)}>
      <div className="lb-stage">
        <div className="lb-top" onClick={(e) => e.stopPropagation()}>
          <span className="id">{item.id}</span>
          <span className="meta">{lbMetaOf(item, index, items.length, variant)}</span>
          <span className="sp" />
          {stage.canSwitch && <RefSwitch original={!stage.cut} onOriginal={setOrigWanted} />}
          <span className="keys">{keys}</span>
          {pickBtn("lb-btn lb-pick")}
          {hasRaw && (
            <button type="button" className={`lb-btn lb-raw${rawOn ? " on" : ""}`} title={LB_COPY.tipRaw} aria-pressed={rawOn} data-raw onClick={toggleRaw}>
              <RawGlyph size={15} />
              {LB_COPY.raw}
            </button>
          )}
          {source && (
            <button type="button" className={`lb-btn lb-sbs${cmp ? " on" : ""}`} title={LB_COPY.tipCompare} aria-pressed={cmp} data-sbs onClick={toggleCompare}>
              <Svg size={15} d={I_SBS} sw={2} />
              {LB_COPY.sideBySide}
            </button>
          )}
          <button type="button" className={`lb-btn${showPanel ? " on" : ""}`} title={LB_COPY.tipDetails} aria-label={LB_COPY.details} aria-pressed={showPanel} disabled={sheetOn} onClick={() => setPanel(!panel)}>
            <Svg size={15} d={I_INFO} />
          </button>
          {/* UI3: a reference's buttons carry CHANGES §7's names (Download original · Close, its title "Close · esc") */}
          <button type="button" className="lb-btn" title={rf ? SLOT_COPY.downloadOriginal : LB_COPY.tipDownload} aria-label={rf ? SLOT_COPY.downloadOriginal : LB_COPY.tipDownload} onClick={download}>
            <Svg size={15} d={I_DOWN} />
          </button>
          <button type="button" className="lb-btn" title={LB_COPY.tipClose} aria-label={rf ? LB_COPY.close : LB_COPY.tipClose} onClick={() => onOpen(null)}>
            <Svg size={12} d={I_X} sw={2.4} />
          </button>
        </div>
        <div className="lb-mid">
          {many && (
            <button type="button" className="lb-arrow" title={LB_COPY.tipPrev} aria-label={LB_COPY.tipPrev} disabled={index === 0} onClick={(e) => (e.stopPropagation(), step(-1))}>
              <Svg size={22} d={I_PREV} sw={1.4} />
            </button>
          )}
          {cmp && source ? (
            <ComparePair key={item.key} item={view} source={source} maxH={compareHeightOf(item.ar)} startAt={startAt} />
          ) : (
            <div
              className={`lb-media${stage.cut ? " cut" : ""}`}
              style={{ height: `min(${h}px, 100%)`, aspectRatio: String(item.ar > 0 ? item.ar : 9 / 16) }}
              onClick={(e) => e.stopPropagation()}
            >
              {item.video ? (
                <Player key={item.key} item={item} startAt={startAt} />
              ) : (
                // the original picture (never a thumb — originals are sacred, the stage shows the file; LT1: the raw one when Raw is on;
                // UI3: a reference's no-background copy, whole, until Original is asked for)
                // eslint-disable-next-line @next/next/no-img-element
                <img key={item.key} src={rf ? stage.url : view.url} alt="" className="lb-img" draggable={false} />
              )}
            </div>
          )}
          {many && (
            <button type="button" className="lb-arrow" title={LB_COPY.tipNext} aria-label={LB_COPY.tipNext} disabled={index === items.length - 1} onClick={(e) => (e.stopPropagation(), step(1))}>
              <Svg size={22} d={I_NEXT} sw={1.4} />
            </button>
          )}
        </div>
        {many && (
          <div className="lb-bottom" onClick={(e) => e.stopPropagation()}>
            <Strip items={items} index={index} onPick={(k) => onOpen(items[k].key)} picked={review?.picked} />
          </div>
        )}
      </div>

      {sheetOn && <MakingSheet m={making} phone={false} onClose={() => setSheet(false)} />}
      {showPanel && (
        <aside className="lb-panel" onClick={(e) => e.stopPropagation()}>
          <div className="hd">
            <span className="t">{LB_COPY.details}</span>
            <button type="button" className="hide" onClick={() => setPanel(false)}>
              {LB_COPY.hide}
            </button>
          </div>
          <div className={`cur${review ? " rv" : ""}`}>
            <Thumb url={view.thumb ?? view.url} video={item.video} poster={item.poster} width={64} className={rf ? "th fit" : "th"} />
            {rf ? (
              // UI3: a reference's card — "{Character} · {nn}" over "{name}"
              <div className="tx">
                <span className="a">{rf.card.a}</span>
                <span className="b">{rf.card.b}</span>
              </div>
            ) : review ? (
              // the review variant: the reel's label + its handle, and the same Pick as the top bar
              <div className="tx">
                {/* a label that already carries the handle ("uxfl · @salarrea") gives the id alone above it */}
                <span className="a">{item.sub && !item.sub.includes(item.name) ? item.sub : item.id}</span>
                <span className="b">{item.name}</span>
              </div>
            ) : (
              <div className="tx">
                <span className="a">{item.name}</span>
                <span className="b">{item.sub ?? (trend ? LB_COPY.onTrending : item.id)}</span>
              </div>
            )}
            {pickBtn("lb-pk")}
          </div>
          {trend && <MakingCaption m={making} />}
          {!trend && item.sources.length > 0 && (
            <>
              <span className="lab">{LB_COPY.madeFrom}</span>
              {item.sources.map((s) => {
                const inner = (
                  <>
                    {s.thumb ? <Thumb url={s.thumb} video={!!s.video} width={64} className="th" /> : <span className="th" />}
                    <div className="tx">
                      <span className="a">{s.label}</span>
                      <span className="b">{s.meta}</span>
                    </div>
                  </>
                );
                const key = `${s.label}:${s.thumb ?? s.meta}`;
                // the original opens full size in a new tab (Daniel, 2026-10-12); a row with no file stays plain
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
              <span className="v" title={r.value}>
                {r.value}
              </span>
            </div>
          ))}
          {trend && <MakingFor m={making} />}
          <span className="fill" />
          <span className="note">{rf ? SLOT_COPY.note : trend || review ? LB_COPY.noteTrending : LB_COPY.note}</span>
          {/* the making part: the one black button; Download original turns outline beside it (CHANGES §5 items 7–8) */}
          {trend && making.ready && <CopyButton m={making} onClick={() => setSheet(true)} />}
          {/* ST1 (2026-10-17): Do manually in the Studio — the clip and the For character, nothing asked, nothing spent */}
          {trend && manualTarget && <DoManuallyRow target={manualTarget} forChar={making.forChar} />}
          {/* SV1: Save to… (a pointer, nothing spent); the Saved tab's In: · Move to… · Remove from folder */}
          {trend && saved && <SaveToRow key={`sv:${item.key}`} itemId={item.post?.id ?? item.id} picture={item.post ?? null} characterId={making.forChar?.id ?? characterHint} onSaved={saved.onSaved} />}
          {trend && saved?.inOf && <SavedInRows key={`in:${item.id}`} itemId={item.id} ctx={saved} />}
          <button type="button" className={`dl${trend && making.ready ? " ol" : ""}`} onClick={download}>
            <Svg size={12} d={I_DOWN} sw={2.2} />
            {LB_COPY.download}
            <span className="m">{fileMetaOf(view.file)}</span>
          </button>
          {/* UI3: a reference's no-background copy (outline, PNG) — only when it has one */}
          {rf?.cut && (
            <button type="button" className="dl ol" onClick={downloadCut} data-download-cut="">
              <Svg size={12} d={I_DOWN} sw={2.2} />
              {SLOT_COPY.downloadNoBackground}
              <span className="m">{SLOT_COPY.noBackgroundFormat}</span>
            </button>
          )}
          {/* SO1: Save to… on the output's row (a pointer, nothing spent); the Saved tab's In: · Move to… · Remove */}
          {outRow && outSave && <SaveToRow key={`so:${outRow}`} itemId={outRow} characterId={null} target="output" onSaved={outSave.onSaved} />}
          {outRow && outSave?.inOf && <SavedInRows key={`soin:${outRow}`} itemId={outRow} ctx={outSave} />}
          {item.link &&
            (item.link.external ? (
              <a className="row" href={item.link.href} target="_blank" rel="noopener noreferrer">
                <Svg size={14} d={I_EXT} />
                {LB_COPY.openOriginal}
              </a>
            ) : (
              <Link className="row" href={item.link.href} title={item.name}>
                <Svg size={14} d={I_WF} />
                {LB_COPY.openWorkflow}
              </Link>
            ))}
          {/* OS1 (2026-10-19): Open in the Studio — the references, the settings and the prompt exactly as sent; nothing spent */}
          {!trend && !review && item.studio && (
            <>
              <Link href={item.studio.href} className="dl ol mk-man" title={item.studio.hint} data-open-studio>
                <SlidersGlyph size={13} />
                {OPEN_COPY.row}
              </Link>
              <span className="mk-man-hint">{item.studio.hint}</span>
            </>
          )}
          <button type="button" className="row" onClick={copy} data-copy>
            <Svg size={14} d={I_COPY} />
            {copied === item.key ? LB_COPY.copied : LB_COPY.copy}
          </button>
        </aside>
      )}
    </div>
  );
}
