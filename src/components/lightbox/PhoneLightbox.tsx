"use client";

// The lightbox on the phone — Lightbox.tsx draws it below 700 px; Lightbox.tsx owns the shared state (Side by side, Raw,
// Original — kept across items, reset on a fresh open). No keyboard on the phone.
//   - A full-screen layer over the strip and the tab bar: a top bar (Close · the id · "22 / 58" · Details), the media
//     (the ORIGINAL, contained; a video has a small play chip), a sideways strip of neighbours that keeps the open one
//     in view, and a details sheet behind the info button (Download original, Copy id, Open workflow). The sheet is
//     drawn here without the shell's Sheet (no scrim, no title row).
//   - Trending: a caption block between the picture and the strip; the making part (a reel) gets a bottom bar with Open
//     original + Do manually in the Studio (CR1, 2026-12-12: Copy this reel… and its sheet left the Lightbox).
//   - Side by side / Review: an action bar under the strip with Details and the mode's primary button.
//   - Raw (feed variant): a top-bar toggle; the media and Download show the raw file (lbShownOf).
//   - Save to… (`saved`): in the details sheet, a pointer to the output's ROW; trending post slides offer This picture ·
//     Whole post. Who-did-it rows are lines under the facts (team mode only).
//   - A character's reference (LbItem.reference): the No background · Original switch under the top bar; (i) opens the
//     picture's sheet: Info rows, then Replace · Move to Extras · Download original · Copy id · Remove picture. Replace,
//     Move to Extras and Remove call the page's handlers, each closing the sheet first (Replace opens the picker in the
//     same tap and hands over the file).
//   - Edit (LE1 → LE2, LightboxEditors.tsx; Lightbox.tsx owns the mode): a top-bar pencil on a picture / video we can
//     fetch → the retouch screen (`retouch`, LightboxEditors' PhoneRetouch: the top bar Cancel · Undo · Redo · Before ·
//     Download · Save, the stage, the Retouch sheet under it) in place of this one; the line after a save ("Saved as a
//     new picture · Open") floats over the media.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import VideoStill from "@/components/ui/VideoStill";
import { stageVideo } from "@/components/lightbox/stageVideo";
import ActionBar from "@/components/shell/ActionBar";
import ComparePair from "@/components/lightbox/ComparePair";
import StagePicture from "@/components/lightbox/StagePicture";
import RefSwitch from "@/components/lightbox/RefSwitch";
import OpenCarousel from "@/components/lightbox/OpenCarousel";
import { displayStillOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { SLOT_COPY } from "@/components/characters/slotsModel";
import { useLightboxId } from "@/components/lightbox/mediaIdStore";
import { usePlaySrc, wantPlayCopies } from "@/components/lightbox/playCopyStore";
import { LB_COPY, clockOf, compareSourceOf, fileMetaOf, lbShownOf, rawWordOf, refStageOf, stagePictureOf, whoRowsOf, type LbDownload, type LbItem, type LbVariant } from "@/components/lightbox/lightboxModel";
import { MakingCaption, MakingFor, type Making } from "@/components/trending/copy/TrendingMaking";
import { DoManuallyPhone, SlidersGlyph, manualTargetOf } from "@/components/trending/copy/DoManually";
import { OPEN_COPY } from "@/components/studio/fromRow";
import { CS_COPY } from "@/components/trending/copy/copyModel";
import { SaveToRow, SavedInRows, SavedNotes, type LbSaved } from "@/components/saved/SaveRows";
import { isUuid } from "@/lib/saved/model";
import { EditGlyph } from "@/components/lightbox/LightboxEditors";
import { EDIT_COPY, type EditKind } from "@/lib/editedMediaModel";

const Svg = ({ size, d, sw = 1.8, fill }: { size: number; d: string; sw?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I_X = "M6 6l12 12 M18 6L6 18";
const I_INFO = "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M12 11v5.5 M12 7.6v.2";
const I_PLAY = "M6 4l14 8-14 8z";
const I_PAUSE = "M6 4.5h4v15H6z M14 4.5h4v15h-4z";
const I_DOWN = "M12 4v11 M7 10.5l5 5 5-5 M5 20h14";
const I_EXT = "M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6";
/** "Raw": a half-filled circle (Lightbox.tsx's) */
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
  // the app's one volume (src/lib/ui/volume.ts), followed while mounted
  const setRef = useCallback((v: HTMLVideoElement | null) => {
    ref.current = v;
    if (v) return stageVideo(v); // volume while mounted, the download released on unmount
  }, []);
  // VL1: a heavy original's light playback copy when there is one (playCopyStore); asked for videos only
  const play = usePlaySrc(item.video ? item.url : "");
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
    // OP12 / LS1: the screen-sized picture first (over the tile's preview while it loads), the original over it once decoded
    // (the desktop's StagePicture, the one rule stagePictureOf — `item` is already the file on show, the raw while Raw is
    // on; keyed by the file, so the Raw switch starts afresh)
    const pic = stagePictureOf(item, { feed: false, raw: false, original: false });
    if (pic?.light) {
      return (
        <div className="plb-lit">
          <StagePicture key={pic.url} url={pic.url} light={pic.light} tile={pic.tile} className="plb-img" alt={item.id} />
        </div>
      );
    }
    // the original picture (never a thumb); RD1f: the item's `display` variant when it carries one
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.display ?? item.url} alt={item.id} className="plb-img" draggable={false} onError={item.display ? thumbFallback : undefined} />;
  }
  return (
    <>
      <video
        ref={setRef}
        className="plb-vid"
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

/** a reference's picture in a box at its shape (as large as the media area allows — container units): its
 *  no-background copy standing on the floor on --m-tile, or the original contained on #000 */
function RefStage({ item, url, cut }: { item: LbItem; url: string; cut: boolean }) {
  // LS1: its screen-sized picture first, the file over it once decoded (the desktop's rule: stagePictureOf on a reference —
  // `url` is refStageOf's, the copy while `cut`, else the original)
  const light = stagePictureOf(item, { feed: false, raw: false, original: !cut })?.light ?? null;
  return (
    <div className={`plb-box${cut ? " cut" : ""}`} style={{ "--ar": String(item.ar > 0 ? item.ar : 3 / 4) } as CSSProperties}>
      {light ? (
        <StagePicture key={url} url={url} light={light} className="plb-img" alt={item.id} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={item.id} className="plb-img" draggable={false} />
      )}
    </div>
  );
}

export default function PhoneLightbox({ items, index, onOpen, variant = "feed", infoOpen = false, onDownload, compare = false, onCompare, raw = false, onRaw, startAt = 0, making, saved, saveCharacter = null, original = false, onOriginal, rootRef, edit, editDone = null, retouch = null, carousel = null, onCarousel }: {
  items: readonly LbItem[];
  index: number;
  onOpen: (key: string | null) => void;
  variant?: LbVariant;
  /** the page's own Download original (Trending: copy to our storage first); absent = the file itself */
  onDownload?: LbDownload;
  /** the details sheet open on first render (tests) */
  infoOpen?: boolean;
  /** Side by side is on (Lightbox.tsx owns the mode — it is kept across items for the lightbox's session) */
  compare?: boolean;
  /** toggles Side by side; absent = this item has no original to compare with (no action bar) */
  onCompare?: () => void;
  /** the raw is shown (Lightbox.tsx owns it — kept across items) */
  raw?: boolean;
  /** toggles the raw; absent = this item has no raw (no button) */
  onRaw?: () => void;
  /** where the player that mounts starts (the time the other one was at when the mode was switched) */
  startAt?: number;
  /** Trending's making part: the reel's context, its rows, For */
  making?: Making;
  /** the Saved rows in the details sheet (Save to…; the Saved tab's In: / Move to… / Remove) */
  saved?: LbSaved;
  /** the For character a save carries */
  saveCharacter?: string | null;
  /** a reference shows its Original (Lightbox.tsx owns it — kept across items, off on a fresh open) */
  original?: boolean;
  /** the switch No background · Original; absent = no switch */
  onOriginal?: (original: boolean) => void;
  /** the dialog's root, for Lightbox.tsx's focus (into the dialog on open, Tab kept inside) */
  rootRef?: (el: HTMLElement | null) => void;
  /** Edit (LE1): the item can be edited — the pencil opens the editor (Lightbox.tsx's); absent = no pencil */
  edit?: { kind: EditKind; onEdit: () => void };
  /** the line after a save, over the media (Lightbox.tsx's EditDone); null = none */
  editDone?: ReactNode;
  /** LE2: retouching — the retouch screen drawn in place of this one (Lightbox.tsx's PhoneRetouch); null = not retouching */
  retouch?: ReactNode;
  /** OC1: the picture Open in Carousel hands over (lightboxModel carouselPhotoOf); null = no row */
  carousel?: string | null;
  /** the page takes it itself (Lightbox.tsx onCarousel); absent = a link */
  onCarousel?: (url: string) => void;
}) {
  const item = items[index];
  // the details sheet; a reference's is its own (the Info rows and the actions), so `info` is every other item's
  const [infoOn, setInfo] = useState(infoOpen);
  // MI1: the item's id (the row that stores its file) — the top bar, Copy id
  const lid = useLightboxId(items, index);
  // VL1: the videos on show and beside it — whether each has a playback copy, asked together (Lightbox.tsx's rule)
  const videosNear = item ? [items[index], items[index + 1], items[index - 1]].flatMap((x) => (x?.video ? [x.url] : [])).join("\n") : "";
  useEffect(() => {
    if (videosNear) wantPlayCopies(videosNear.split("\n"));
  }, [videosNear]);
  const strip = useRef<HTMLDivElement | null>(null);
  // a reference's Replace — the picker for one picture (outside the sheet, so it outlives the sheet's close)
  const replaceInput = useRef<HTMLInputElement | null>(null);
  // the open one stays in view in the sideways strip
  useEffect(() => {
    strip.current?.querySelector(".plb-th.on")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [index]);
  if (!item) return null;
  if (retouch) return <>{retouch}</>;
  const rf = item.reference ?? null;
  const info = infoOn && !rf;
  const stage = refStageOf(item, original);
  const copy = (e: { currentTarget: Element }) => lid.copy(e.currentTarget);
  const trend = variant === "trending";
  // what the media and Download show (the raw file while Raw is on)
  const view = onRaw ? lbShownOf(item, raw) : item;
  const download = () => void (onDownload ? onDownload(view) : downloadUrl(view.url));
  // a reference sheet's action — the sheet closes, then the page's handler runs (in the same tap: a picker may open)
  const act = (run: () => void) => () => {
    setInfo(false);
    run();
  };
  // Replace: the sheet closes and the picker opens in the same tap; the file chosen goes to the page's handler
  const replacePick = () => {
    setInfo(false);
    const el = replaceInput.current;
    if (!el) return;
    el.value = "";
    el.click();
  };
  const source = onCompare && !trend ? compareSourceOf(item) : null;
  const cmp = compare && !!source;
  const mk = trend && making?.ready ? making : null;
  // a trending carousel post's details sheet carries the Studio row too (Carousel mode, the picture on show)
  const photoTarget = trend && !mk ? manualTargetOf(item, null) : null;
  // the feed variant's Save to… — a finished output's ROW (the key's row id)
  const rowKey = item.key.split("#")[0];
  const fsaved = variant === "feed" && saved && item.url && isUuid(rowKey) ? saved : null;
  const fsave = fsaved ? rowKey.toLowerCase() : null;
  return (
    <section ref={rootRef} className="plb-root" role="dialog" aria-modal="true" aria-label={lid.id ?? item.id} tabIndex={-1} data-lightbox data-phone>
      <span className="plb-ground" aria-hidden="true" />
      <div className="plb-top">
        <button type="button" className="plb-44" aria-label={LB_COPY.close} onClick={() => onOpen(null)}>
          <Svg size={18} d={I_X} sw={2} />
        </button>
        <span className="id" title={lid.id ?? undefined} data-media-id={lid.id ?? ""}>{lid.shown}</span>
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
              {rawWordOf(item)}
            </span>
          </button>
        )}
        {edit && (
          <button type="button" className="plb-44" aria-label={edit.kind === "image" ? EDIT_COPY.tipPhoto : EDIT_COPY.tipVideo} onClick={edit.onEdit} data-edit>
            <span className="v">
              <EditGlyph size={19} />
            </span>
          </button>
        )}
        {/* the action bar (an item with an original) carries Details itself; the strip's ⓘ would be the same control twice */}
        {!source && <button type="button" className={`plb-44${infoOn ? " on" : ""}`} aria-label={LB_COPY.details} aria-pressed={infoOn} onClick={() => setInfo((o) => !o)}>
          <span className="v">
            <Svg size={19} d={I_INFO} />
          </span>
        </button>}
      </div>
      {/* a reference with a copy — the switch centred under the top bar */}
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
        {editDone}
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
              className={`plb-th${k === index ? " on" : ""}${x.reference ? (x.reference.extra ? " ref x" : " ref") : ""}`}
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
            </button>
          ))}
        </div>
      )}
      {source && (
        <div className="plb-abar">
          <ActionBar
            secondary={{ label: LB_COPY.details, icon: <span className="w">{LB_COPY.details}</span>, onClick: () => setInfo((o) => !o) }}
            primary={{ verb: cmp ? `${item?.compareLabel ?? LB_COPY.sideBySide} ✓` : (item?.compareLabel ?? LB_COPY.sideBySide), onClick: onCompare }}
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
          {mk.reelId && <DoManuallyPhone target={{ kind: "reel", id: mk.reelId }} forChar={mk.forChar} bar />}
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
          {saved?.notesOf && <SavedNotes key={`nt:${item.id}`} phone itemId={item.id} ctx={saved} />}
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
          {saved && <SaveToRow key={`sv:${item.key}`} phone itemId={item.post?.id ?? item.id} picture={item.post ?? null} characterId={saveCharacter} onSaved={saved.onSaved} onUnsaved={saved.onUnsaved} unsave={!saved.inOf} />}
          {saved?.inOf && <SavedInRows key={`in:${item.id}`} phone itemId={item.id} ctx={saved} />}
          <button type="button" className="dl ol" onClick={download}>
            <Svg size={15} d={I_DOWN} sw={2.2} />
            {LB_COPY.download}
            <span className="m">{item.file.type}</span>
          </button>
          <button type="button" className="ol big" onClick={copy} data-copy>
            {lid.word}
          </button>
        </div>
      )}
      {info && trend && !mk && (
        <div className="plb-sheet trend" aria-label={LB_COPY.details}>
          <span className="grab" aria-hidden="true" />
          <div className="hd">
            <span className="a">{item.name}</span>
            <span className="b">{item.sub ?? LB_COPY.onTrending}</span>
          </div>
          {saved?.notesOf && <SavedNotes key={`nt:${item.id}`} phone itemId={item.id} ctx={saved} />}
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
          {saved && <SaveToRow key={`sv:${item.key}`} phone itemId={item.post?.id ?? item.id} picture={item.post ?? null} characterId={saveCharacter} onSaved={saved.onSaved} onUnsaved={saved.onUnsaved} unsave={!saved.inOf} />}
          {saved?.inOf && <SavedInRows key={`in:${item.id}`} phone itemId={item.id} ctx={saved} />}
          <button type="button" className="dl" onClick={download}>
            <Svg size={16} d={I_DOWN} sw={2} />
            {LB_COPY.download}
            <span className="m">{fileMetaOf(item.file)}</span>
          </button>
          <div className={`two${item.link ? "" : " one"}`}>
            <button type="button" className="ol" onClick={copy} data-copy>
              {lid.word}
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
            {/* who did it — a line under the facts ("By daniel · 5 Nov"), team mode only (the desktop's last Info row) */}
            {whoRowsOf(item).map((r) => (
              <span className="b" key={`who:${r.label}`} data-who="">
                {`${r.label} ${r.value}`}
              </span>
            ))}
          </div>
          {fsave && fsaved?.notesOf && <SavedNotes key={`nt:${fsave}`} phone itemId={fsave} ctx={fsaved} />}
          {/* Open in the Studio — exactly as sent; nothing spent. LD1 (2026-12-17, Adam): the sheet's first action and its
              black one (the desktop panel's order); Download original under it, outlined */}
          {item.studio && (
            <Link href={item.studio.href} className="dl mk-man" title={item.studio.hint} prefetch={false} data-open-studio>
              <SlidersGlyph size={16} />
              {item.studio.label ?? OPEN_COPY.row}
            </Link>
          )}
          <button type="button" className={item.studio ? "dl ol" : "dl"} onClick={download}>
            <Svg size={16} d={I_DOWN} sw={2} />
            {LB_COPY.download}
          </button>
          {/* Save to… on the output's row (a pointer, nothing spent); the Saved tab's In: · Move to… · Remove */}
          {fsave && fsaved && <SaveToRow key={`so:${fsave}`} phone itemId={fsave} characterId={null} target="output" onSaved={fsaved.onSaved} onUnsaved={fsaved.onUnsaved} unsave={!fsaved.inOf} />}
          {fsave && fsaved?.inOf && <SavedInRows key={`soin:${fsave}`} phone itemId={fsave} ctx={fsaved} />}
          {/* OC1: Open in Carousel — this picture as her picture; nothing spent */}
          {carousel && <OpenCarousel url={carousel} onCarousel={onCarousel} phone />}
          <div className={`two${item.link ? "" : " one"}`}>
            <button type="button" className="ol" onClick={copy} data-copy>
              {lid.word}
            </button>
            {item.link &&
              (item.link.external || trend ? (
                <a className="ol" href={item.link.href} target="_blank" rel="noopener noreferrer">
                  {LB_COPY.openOriginal}
                </a>
              ) : (
                <Link className="ol" href={item.link.href} prefetch={false}>
                  {LB_COPY.openWorkflow}
                </Link>
              ))}
          </div>
        </div>
      )}
      {/* a reference's Replace picker — mounted while the picture offers Replace, sheet open or not */}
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
      {/* a reference's sheet — the Info rows, then the picture's actions (the page's handlers; the sheet closes first) */}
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
            {lid.word === LB_COPY.copy ? SLOT_COPY.copyId : lid.word}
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
