"use client";

// Bulk › Clips grid (redesign 2026-09 §5 R2; README "Screen: Bulk › Clips"): 8 columns of 9:16
// clip tiles (radius 12, gap 8) — the clip's first frame (never autoplays; hover plays it
// muted), its length top-right (a trimmed clip simply reads 0:14), an "own notes" glass badge when
// the clip has its own notes / extra instruction / length, bottom-right the outfit and background
// it will use (1:1 thumbs: its own at full opacity, the batch's at 55 %), a shimmer while it is
// read or trimmed, ✕ on hover; caption "c-001 · IMG_3649.mp4". While Queue runs (instant
// feedback, 2026-09-26) each tile shows its upload: the shimmer + "uploading" while its file is
// in flight, "✓ sent" once its R2 URL is back (a url-backed clip at once), nothing while it
// waits for a lane; a failed upload flags "upload failed" (red) until the next Queue.
// Selection (R8): click = that clip alone (+ its sheet), ⌘/ctrl-click toggles, shift-click = a
// range — the parent owns the set. The last cell is the dashed "Add clips · n / 50" tile.

import { useRef, type KeyboardEvent } from "react";
import {
  MAX_WAN_CLIPS,
  wanTrimPending,
  type ClipUploadState,
  type StagedVideo,
  type WanClipLook,
  type WanClipOverride,
} from "@/components/bulk/useBulkStaging";
import { fmtClock } from "@/components/bar/RunColumn";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { WardrobeItem } from "@/lib/wardrobe";

/** How a tile was clicked: plain = select it alone, toggle (⌘/ctrl), range (shift). */
export type ClickMods = { toggle: boolean; range: boolean };
const modsOf = (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): ClickMods => ({
  toggle: e.metaKey || e.ctrlKey,
  range: e.shiftKey,
});

/** The outfit / background a clip will use, as up to two little 1:1 thumbs (R8). Its own = full
 *  opacity, the batch's = 55 %; nothing when none. */
export function LookThumbs({
  outfit,
  background,
  className,
  unit = "this clip",
}: {
  outfit: { item: WardrobeItem | { url: string; name?: string | null }; own: boolean } | null;
  background: { item: WardrobeItem | { url: string; name?: string | null }; own: boolean } | null;
  className?: string;
  /** the tooltip's word for its own ("this clip"; Bulk › Photos: "this photo") */
  unit?: string;
}) {
  if (!outfit && !background) return null;
  const one = (kind: string, x: NonNullable<typeof outfit>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={kind}
      className={x.own ? "own" : "inh"}
      src={thumbUrl(x.item.url, 64)}
      onError={thumbFallback}
      alt=""
      title={`${kind} · ${x.item.name || "picture"} · ${x.own ? unit : "batch"}`}
    />
  );
  return (
    <span className={["st-looks", className].filter(Boolean).join(" ")}>
      {outfit && one("outfit", outfit)}
      {background && one("background", background)}
    </span>
  );
}

/** "c-001" — a staged clip's id in the grid, the sheet and the monitor. */
export const clipId = (i: number) => `c-${String(i + 1).padStart(3, "0")}`;

/** The clip has its own notes, extra instruction or length (the "own notes" badge). */
export const hasOwnSettings = (ov: WanClipOverride | undefined): boolean =>
  !!ov?.on && (ov.notes.trim() !== "" || ov.extra.trim() !== "" || ov.duration != null);

/** A video's first frame without autoplay: the media fragment makes Chrome paint it. */
export const firstFrame = (url: string) => (url.includes("#") ? url : `${url}#t=0.1`);

/** Hover plays a clip muted, leaving rewinds it (README: no autoplay in grids). */
export function hoverPlay(el: HTMLVideoElement | null, on: boolean) {
  if (!el) return;
  if (on) {
    el.muted = true;
    el.play().catch(() => {});
  } else {
    el.pause();
    try {
      el.currentTime = 0.1;
    } catch {}
  }
}

function ClipTile({
  v,
  index,
  own,
  look,
  problem,
  locked,
  upload,
  uploadError,
  onOpen,
  onRemove,
  onMeta,
  onRetryTrim,
}: {
  v: StagedVideo;
  index: number;
  own: boolean;
  look: WanClipLook | undefined;
  problem: string | null;
  locked: boolean;
  /** this clip's upload in the Queue run (undefined outside one) */
  upload: ClipUploadState | undefined;
  uploadError: string | undefined;
  onOpen: (el: HTMLElement, mods: ClickMods) => void;
  onRemove: () => void;
  onMeta: (dur: number, w: number, h: number) => void;
  onRetryTrim: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const reading = v.width === -1;
  const unreadable = v.width === 0;
  const trimming = wanTrimPending(v) || v.trim === "trimming";
  const failed = v.trim === "failed";
  // the Queue run (locked = mid-run): in flight / back; a failure stays after the run stopped
  const upUploading = locked && upload === "uploading";
  const upSent = locked && upload === "done";
  const upFailed = upload === "failed";
  const upFlag = upUploading || upSent || upFailed;
  const open = (el: HTMLElement, mods: ClickMods) => {
    if (!unreadable) onOpen(el, mods);
  };
  return (
    <div className="st-clipcell">
      <div
        className={`st-tile st-cliptile${unreadable || failed || problem || upFailed ? " bad" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={`${clipId(index)} · ${v.name}`}
        title={problem ?? undefined}
        onMouseDown={(e) => {
          if (e.shiftKey) e.preventDefault(); // no text selection on a shift-click range
        }}
        onClick={(e) => open(e.currentTarget, modsOf(e))}
        onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open(e.currentTarget, modsOf(e));
          }
        }}
        onMouseEnter={() => hoverPlay(ref.current, true)}
        onMouseLeave={() => hoverPlay(ref.current, false)}
      >
        {!unreadable && (
          <video
            ref={ref}
            src={firstFrame(v.url)}
            preload="metadata"
            muted
            playsInline
            loop
            onLoadedMetadata={(e) => {
              if (v.width === -1) {
                const el = e.currentTarget;
                onMeta(el.duration || 0, el.videoWidth, el.videoHeight);
              }
            }}
            onError={() => {
              if (v.width === -1) onMeta(0, 0, 0);
            }}
          />
        )}
        {unreadable && (
          <span className="st-clipbad">
            This browser can’t read this clip.
            <br />
            Convert it to H.264 MP4.
          </span>
        )}
        {!reading && !unreadable && v.duration > 0 && <span className="st-cliplen">{fmtClock(v.duration)}</span>}
        {(reading || trimming) && !upFlag && (
          <>
            <span className="st-shimmer" />
            <span className="st-clipflag mid">{trimming ? "trimming" : "reading"}</span>
          </>
        )}
        {failed && (
          <button
            type="button"
            className="st-clipflag err"
            title={v.trimError ? `${v.trimError} — click to try again` : "click to try again"}
            onClick={(e) => {
              e.stopPropagation();
              onRetryTrim();
            }}
          >
            trim failed · retry
          </button>
        )}
        {upUploading && (
          <>
            <span className="st-shimmer" />
            <span className="st-clipflag mid">uploading</span>
          </>
        )}
        {upSent && (
          <span className="st-clipflag mid ok">
            <span aria-hidden>✓ </span>sent
          </span>
        )}
        {upFailed && (
          <span className="st-clipflag err" title={uploadError}>
            upload failed
          </span>
        )}
        {(own || look?.miscOwn) && <span className="st-clipown">{own && look?.miscOwn ? "own notes · misc" : own ? "own notes" : "own misc"}</span>}
        {look && !unreadable && (
          <LookThumbs
            outfit={look.outfit ? { item: look.outfit, own: look.outfitOwn } : null}
            background={look.background ? { item: look.background, own: look.backgroundOwn } : null}
          />
        )}
        {!locked && (
          <button
            type="button"
            className="st-x"
            title="Remove"
            aria-label={`Remove ${v.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            ✕
          </button>
        )}
      </div>
      <span className="st-clipcap" title={v.name}>
        <span className="num">{clipId(index)}</span> · {v.name}
      </span>
    </div>
  );
}

export default function ClipGrid({
  clips,
  overrides,
  looks,
  problems,
  locked,
  uploads,
  uploadErrors,
  selected,
  onOpen,
  onRemove,
  onMeta,
  onRetryTrim,
  onAdd,
  addHint,
}: {
  /** the add tile's tooltip (Upscale: the whole clip, up to 60 s); default = the Clips wording */
  addHint?: string;
  clips: readonly StagedVideo[];
  overrides: Readonly<Record<string, WanClipOverride>>;
  /** what each clip will wear / stand in (the store's clipLooks) */
  looks: Readonly<Record<string, WanClipLook>>;
  /** a clip's settings refusal (wanStagingIssues.perClip[id].problem) */
  problems: Readonly<Record<string, string | null>>;
  /** mid-queue: nothing is added or removed */
  locked: boolean;
  /** the Queue run's upload per clip + each failure's text (useBulkStaging) */
  uploads: Readonly<Record<string, ClipUploadState>>;
  uploadErrors: Readonly<Record<string, string>>;
  /** the selected clips (ringed) */
  selected: ReadonlySet<string>;
  onOpen: (id: string, el: HTMLElement, mods: ClickMods) => void;
  onRemove: (id: string) => void;
  onMeta: (id: string, dur: number, w: number, h: number) => void;
  onRetryTrim: (id: string) => void;
  onAdd: () => void;
}) {
  const full = clips.length >= MAX_WAN_CLIPS;
  return (
    <div className="st-clipgrid">
      {clips.map((v, i) => (
        <div key={v.id} className={selected.has(v.id) ? "st-clipsel" : undefined} style={{ display: "contents" }}>
          <ClipTile
            v={v}
            index={i}
            own={hasOwnSettings(overrides[v.id])}
            look={looks[v.id]}
            problem={problems[v.id] ?? null}
            locked={locked}
            upload={uploads[v.id]}
            uploadError={uploadErrors[v.id]}
            onOpen={(el, mods) => onOpen(v.id, el, mods)}
            onRemove={() => onRemove(v.id)}
            onMeta={(d, w, h) => onMeta(v.id, d, w, h)}
            onRetryTrim={() => onRetryTrim(v.id)}
          />
        </div>
      ))}
      <button
        type="button"
        className="st-dash st-clipadd"
        disabled={full || locked}
        title={full ? `A batch takes at most ${MAX_WAN_CLIPS} clips` : (addHint ?? "mp4 · webm · mov — over 14 s is trimmed to the first 14 s")}
        onClick={onAdd}
      >
        <span className="plus">+</span>
        <span>{full ? "Full" : "Add clips"}</span>
        <span className="num">
          {clips.length} / {MAX_WAN_CLIPS}
        </span>
      </button>
    </div>
  );
}
