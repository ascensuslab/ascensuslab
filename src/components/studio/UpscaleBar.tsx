"use client";

// Studio › Upscale's generation bar (2026-09-30 — opus5-changes/2026-09-30-upscale/PLAN.md, Slice U):
// BytePlus's video upscaler on the user's own Atlas key, the whole clip, 720p | 1080p at 60 fps. Under the
// same Video | Image | Upscale tabs (BarTabs); StudioNext mounts one bar. All state lives in the store
// (useStudio().upscale — useUpscale).
// Uniform (2026-09-29, Daniel: "one shell and one run column … Nothing may differ in geometry"): the Video
// bar's shell — the 236 px bar, stack 262 · the middle · line · the run column 196:
//   Stack: the Video bar's clip card (ClipCard, 118×206, −2°: drop / click / paste a video → uploads/ through
//     the presign path, a blob preview + "uploading" meanwhile, ✕; empty = "+ Add the clip") — NO trim (the
//     whole clip is upscaled): hover = the Peek above the bar playing it muted, in the clip player's box at
//     its own aspect; a click opens the file picker. In the person's place: the Output card (display only)
//     — "720p · 60 fps · BytePlus".
//   Middle: the facts (.st-upane): what goes in (the source — the row it came from, or the file —, its
//     length and frame) and what comes out; empty = where a clip comes from.
//   Run column (RunColumn's cells and classes, its own rows): ONE Resolution cell (a click cycles 720p →
//     1080p; the ratio cell's kind), the cost (estUpscaleUsd: "≈ $0.03"; the rate "$0.003 / s" while the
//     length is unknown) + its note, and the pill reading "Upscale" (⌘⏎) = useStudio().generateUpscale()
//     (no gear: the pill fills the row, like Image's). Blocked: the first reason takes the note's place; a
//     click explains (the file picker for a missing clip, the key dialog for a missing Atlas key).
// Keys (only while this bar is mounted): ⌘⏎ upscales; Esc closes the phone sheet; a pasted video is the clip.
// Phone (≤ 700 px): the sheet path like Image — collapsed = PhoneUpscaleSummary (grabber, Video | Image |
// Upscale, "720p · 60 fps", the clip mini + the output mini, the cost, Upscale); a tap expands it into one
// scrolling column (the stack, the facts, the Resolution row, the cost + Upscale pinned at the foot).
// INSTANT (2026-10-06, docs/INSTANT.md): the phone mini's clip is its poster still (VideoStill), never the mp4.

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import { fmtClock } from "@/components/bar/RunColumn";
import { ClipCard } from "@/components/bar/Stack";
import Peek, { fitIn, peekX, playerBox } from "@/components/bar/Peek";
import BarTabs, { MODE_MODEL, PhoneModeSeg, takeSheetCarry } from "@/components/studio/BarTabs";
import { toast } from "@/components/ui/feedback";
import { fmtUsdFlat } from "@/lib/pricing";
import { useIsPhone } from "@/lib/useIsPhone";
import VideoStill from "@/components/ui/VideoStill";

/** "$0.03" — a sub-cent figure keeps its third digit ("$0.006", the rate "$0.003") */
const usdShort = (usd: number) => (usd < 0.01 ? `$${usd.toFixed(3)}` : fmtUsdFlat(usd));
/** "≈ $0.03" */
const approx = (usd: number) => `≈ ${usdShort(usd)}`;

export default function UpscaleBar() {
  const s = useStudio();
  const u = s.upscale;
  const clip = u.clip;
  const phone = useIsPhone();

  const [clipHover, setClipHover] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState(false); // a file dragged over the clip card
  const clipInput = useRef<HTMLInputElement>(null);
  // phone: the bar sheet expanded (collapsed = the summary above the tab bar)
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (takeSheetCarry()) queueMicrotask(() => setSheetOpen(true)); // switched here from an open sheet
  }, []);

  // ── Upscale, and why not ──
  const blocked = u.blocked[0];
  const explain = (why: string) => {
    if (phone) setSheetOpen(true); // the reason sits in the sheet's footer
    if (why.startsWith("Add the clip")) clipInput.current?.click();
    else if (why.startsWith("Uploading")) toast({ title: "Still uploading", detail: "Upscale once the clip is up" });
    else if (why.startsWith("Save your Atlas key")) s.video.openKeyPanel();
  };
  const go = () => {
    const why = s.generateUpscale();
    if (why.length) explain(why[0]);
  };

  // ── keys: ⌘⏎ upscales; Esc closes the phone sheet; a pasted video is the clip ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (s.lightboxId) return; // the lightbox owns the keys while open
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (s.mode !== "upscale") return;
        e.preventDefault();
        go();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".rs-modal-ov")) return; // a dialog is up: it closes itself
      if (sheetOpen) setSheetOpen(false); // phone only (never open on desktop)
    };
    const onPaste = (e: ClipboardEvent) => {
      if (s.lightboxId || document.querySelector(".rs-modal-ov")) return;
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("video/"));
      if (!f) return;
      e.preventDefault();
      u.setClipFile(f);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  // ── the stack: the clip + the output card ──
  const clipSrc = clip ? clip.preview || clip.url || null : null;
  const len = u.seconds !== null ? fmtClock(u.seconds) : null;
  const dropClip = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = Array.from(e.dataTransfer.files ?? []).find((x) => x.type.startsWith("video/"));
    if (f) return void u.setClipFile(f);
    const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (url) u.setClipUrl(url);
  };
  const stack = (
    <div className="st-stack" style={{ width: 262 }}>
      <ClipCard
        url={clipSrc}
        label={clip ? `▶ ${len ?? "—"}` : undefined}
        busy={clip?.uploading ? "uploading" : undefined}
        onRemove={
          clip
            ? () => {
                setClipHover(null); // the card is replaced by the drop card: no leave event comes
                u.setClipFile(null);
              }
            : undefined
        }
        over={over}
        onDragOver={(e) => {
          e.preventDefault();
          if (!over) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={dropClip}
        onClick={() => clipInput.current?.click()}
        onMouseEnter={clip && !phone ? (e) => setClipHover(e.currentTarget) : undefined}
        onMouseLeave={clip && !phone ? () => setClipHover(null) : undefined}
        emptyTitle="+ Add the clip"
        emptySub="drop a video here"
      />
      <div className={`st-uout${clip ? "" : " none"}`} aria-label={`Output: ${u.resolution} at ${u.fps} fps`}>
        <span className="role">Output</span>
        <b className="num">{u.resolution}</b>
        <span className="num">{u.fps} fps</span>
        <span className="en">BytePlus</span>
      </div>
    </div>
  );

  // hover on the clip card: the Peek above the bar, the clip playing muted in the player's box
  const peekSize = fitIn(playerBox(), clip?.width, clip?.height);
  const peekAt = clipHover && clipSrc && !phone ? peekX(clipHover, clipHover.closest(".st-panel"), peekSize.w) : null;

  // ── the middle: what goes in, what comes out ──
  const frame = clip?.width && clip.height ? `${clip.width}×${clip.height}` : null;
  const facts = (
    <div className="st-upane">
      <div className="st-upane-head">
        <span className="st-h">Upscale</span>
        <span className="s">BytePlus · standard · {u.fps} fps · high bitrate</span>
      </div>
      <div className="st-upane-box">
        {clip ? (
          <dl className="st-uprows">
            <dt>source</dt>
            <dd title={clip.title || clip.name}>
              {clip.title || clip.name || "the clip"}
              {clip.sourceId && <span className="id num"> · {clip.sourceId.slice(0, 4)}</span>}
            </dd>
            <dt>length</dt>
            <dd className="num">{len ?? (clip.uploading ? "reading…" : "—")} · the whole clip</dd>
            <dt>frame</dt>
            <dd className="num">
              {frame ? `${frame} → ` : "→ "}
              {u.resolution} · {u.fps} fps
            </dd>
          </dl>
        ) : (
          <p className="st-upane-empty">
            {/* phone: the lightbox's rail foot (its Upscale action) is desktop-only */}
            {phone ? (
              <>Tap the card to pick a clip.</>
            ) : (
              <>
                Pick <b>Upscale</b> on a finished video in its lightbox, or drop a clip on the card.
              </>
            )}{" "}
            The whole clip is upscaled to {u.resolution} at {u.fps} fps.
          </p>
        )}
        <span className="st-upane-note">A new file · the source video is never changed.</span>
      </div>
    </div>
  );

  // ── the run column ──
  const cost = u.usd !== null ? approx(u.usd) : usdShort(u.usdPerSecond);
  const costUnit = u.usd !== null ? undefined : "/ s";
  const costNote: ReactNode =
    u.usd !== null ? (
      <>
        {u.resolution} · <span className="num">{u.fps} fps</span> · <span className="num">{len}</span> · on your Atlas key
      </>
    ) : (
      <>per second of the clip · on your Atlas key</>
    );
  const run = (
    <div className="st-run st-urun">
      <button
        type="button"
        className="st-cell st-ures"
        title="Resolution · click to change"
        aria-label={`Resolution: ${u.resolution} · click to change`}
        onClick={u.cycleResolution}
      >
        <span className="l">Resolution</span>
        <span className="num">{u.resolution}</span>
      </button>
      <div className="st-cost">
        <b>
          {cost}
          {costUnit && <small> {costUnit}</small>}
        </b>
        {blocked ? <span className="why">{blocked}</span> : <span>{costNote}</span>}
      </div>
      <div className="st-go">
        <button
          type="button"
          className="st-primary"
          aria-disabled={blocked ? true : undefined}
          title={blocked}
          onClick={() => (blocked ? explain(blocked) : go())}
        >
          Upscale
          <span className="k">⌘⏎</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {peekAt !== null && clipSrc && (
        <Peek
          x={peekAt}
          title={clip?.title || clip?.name || "The clip"}
          sub={[len, frame].filter(Boolean).join(" · ") || undefined}
          src={clipSrc}
          w={peekSize.w}
          h={peekSize.h}
          video
        />
      )}

      {phone && sheetOpen && <div className="st-pscrim" onClick={() => setSheetOpen(false)} aria-hidden />}
      <div className={phone ? `st-bar-wrap st-pbar st-pubar${sheetOpen ? " open" : ""}` : "st-bar-wrap"}>
        {!phone ? (
          <BarTabs />
        ) : sheetOpen ? (
          <div className="st-pbar-head">
            <span className="st-pbar-grab" aria-hidden />
            <PhoneModeSeg open />
            <span className="k">{MODE_MODEL.upscale}</span>
            <span className="st-spacer" />
            <button type="button" className="st-pbar-chev" title="Close" aria-label="Close the generation bar" onClick={() => setSheetOpen(false)}>
              <Chevron down />
            </button>
          </div>
        ) : (
          <PhoneUpscaleSummary
            clipSrc={clipSrc}
            len={len}
            name={clip ? clip.title || clip.name || "the clip" : "Add the clip"}
            resolution={u.resolution}
            fps={u.fps}
            cost={cost}
            costUnit={costUnit}
            note={blocked ?? costNote}
            blocked={!!blocked}
            onOpen={() => setSheetOpen(true)}
            onGo={() => (blocked ? explain(blocked) : go())}
          />
        )}
        <div className="st-bar st-ubar">
          {stack}
          <div className="st-bar-mid">{facts}</div>
          <div className="st-bar-sep" />
          {run}
        </div>
      </div>
      <input
        ref={clipInput}
        type="file"
        accept="video/*"
        hidden
        data-testid="upscale-clip-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) u.setClipFile(f);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** The chevron of the phone bar's header (up = open, down = close). */
function Chevron({ down }: { down?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={down ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"} />
    </svg>
  );
}

/** Phone only: the collapsed Upscale bar — grabber, Video | Image | Upscale · "BytePlus … 720p · 60 fps ⌃",
 *  the minis (the clip 64×114 −2°, the output 62×86 3°), the clip's name, the cost + note, Upscale. A tap
 *  anywhere but Upscale / the seg opens the sheet. */
function PhoneUpscaleSummary({ clipSrc, len, name, resolution, fps, cost, costUnit, note, blocked, onOpen, onGo }: {
  clipSrc: string | null;
  len: string | null;
  name: string;
  resolution: string;
  fps: number;
  cost: string;
  costUnit?: string;
  note: ReactNode;
  blocked: boolean;
  onOpen: () => void;
  onGo: () => void;
}) {
  return (
    <div className="st-pbar-mini" onClick={onOpen}>
      <span className="st-pbar-grab" aria-hidden />
      <div className="st-pbar-hd">
        <PhoneModeSeg />
        <span className="k">{MODE_MODEL.upscale}</span>
        <span className="st-spacer" />
        <span className="s">
          {resolution} · {fps} fps
        </span>
        <button type="button" className="st-pbar-chev" title="Open" aria-label="Open the generation bar" aria-expanded={false}>
          <Chevron />
        </button>
      </div>
      <div className="st-pbar-body">
        <div className="st-pbar-stack" aria-hidden>
          <div className={`clip${clipSrc ? "" : " none"}`}>
            {clipSrc ? (
              <>
                <VideoStill src={clipSrc} thumbWidth={200} hoverPlay={false} />
                {len && <span className="len num">▶ {len}</span>}
              </>
            ) : (
              <span>+ clip</span>
            )}
          </div>
          <div className="person out">
            <b className="num">{resolution}</b>
            <span className="num">{fps} fps</span>
          </div>
        </div>
        <div className="st-pbar-info">
          <div className="m">
            <b title={name}>{name}</b>
            <span className="cost num">
              {cost}
              {costUnit && <small> {costUnit}</small>}
            </span>
            <span className={`note${blocked ? " why" : ""}`}>{note}</span>
          </div>
          <button
            type="button"
            className="st-primary"
            aria-disabled={blocked || undefined}
            onClick={(e) => {
              e.stopPropagation();
              onGo();
            }}
          >
            Upscale
          </button>
        </div>
      </div>
    </div>
  );
}
