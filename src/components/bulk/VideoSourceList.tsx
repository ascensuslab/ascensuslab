"use client";

// Video-frames mode (Addendum 05, founder ratio 9:16): 5-across frame
// pickers — the card IS the chosen frame. Slim scrub track with a playhead
// (drag to seek), glass "frame n" chip on the media, mono readout
// `mm:ss.ss / n of N`. Click the video to play/pause; Run captures whatever
// each player is paused on (unchanged capture pipeline). The whole area is a
// drop target, same as the image grid.
// Clips mode (Wan 3.0, §8.5): the same grid of players without the scrubber —
// each card shows the clip's name, its length (red "over 15 s") and what its
// video will be, plus an "override" toggle for this clip's own notes / extra
// instruction / length.

import { useMemo, useRef, useState } from "react";
import { FRAME } from "@/components/VideoScrubber";
import {
  useBulk,
  WAN_OVERRIDE0,
  type StagedVideo,
  type WanClipOverride,
  type WanClipView,
} from "@/components/bulk/useBulkStaging";
import { Chip } from "@/components/ui/chips";
import { Banner, Empty } from "@/components/ui/feedback";
import { Label, Select, Textarea } from "@/components/ui/fields";
import { fmtUsdFlat } from "@/lib/pricing";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { wanAutoDuration } from "@/lib/wan/settings";

const LENGTHS = Array.from({ length: 29 }, (_, i) => i + 2); // 2–30 s

/** One staged clip in clips mode: player (click = play/pause), name, length, the video it
 *  becomes, and the per-clip override panel. */
function ClipCard({
  item,
  disabled,
  view,
  ov,
  batch,
  onRemove,
  onMeta,
  onOverride,
}: {
  item: StagedVideo;
  disabled: boolean;
  view: WanClipView | undefined;
  ov: WanClipOverride;
  /** the batch's values the override inherits */
  batch: { notes: string; extra: string; duration: number | "auto" };
  onRemove: () => void;
  onMeta: (dur: number, w: number, h: number) => void;
  onOverride: (p: Partial<WanClipOverride>) => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  if (item.width === 0) {
    return (
      <div className="rs-vc rs-bwclip">
        <Banner>
          {item.name} — this browser can&apos;t read it. Convert to H.264 MP4.
        </Banner>
        {!disabled && (
          <Chip outline onClick={onRemove}>
            remove
          </Chip>
        )}
      </div>
    );
  }
  const loading = item.width === -1;
  const tooLong = !!view?.tooLong;
  const auto = wanAutoDuration(item.duration);
  const inherited = batch.duration === "auto" ? `auto · ${auto} s` : `${batch.duration} s`;
  const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
  return (
    <div className={`rs-vc rs-bwclip${tooLong || view?.problem ? " bad" : ""}`}>
      <span className="rs-vp">
        <video
          ref={ref}
          // metadata only — nothing is drawn to a canvas here, so no CORS mode
          src={item.url}
          preload="metadata"
          playsInline
          muted
          onClick={() => {
            const el = ref.current;
            if (!el) return;
            if (el.paused) el.play().catch(() => {});
            else el.pause();
          }}
          onLoadedMetadata={(e) => {
            if (item.width === -1) {
              const el = e.currentTarget;
              onMeta(el.duration || 0, el.videoWidth, el.videoHeight);
            }
          }}
          onError={() => {
            if (item.width === -1) onMeta(0, 0, 0);
          }}
        />
        <span className={`pin${tooLong ? " bad" : ""}`}>
          {loading ? "reading…" : tooLong ? `over ${CLIP_MAX_SECONDS} s` : `${item.duration.toFixed(1)} s`}
        </span>
        {!disabled && (
          <button type="button" className="x" title="remove" onClick={onRemove}>
            ×
          </button>
        )}
      </span>
      <span className="rs-vm">
        <span className="nm" title={item.name}>
          {item.name}
        </span>
        <span className={`tm${tooLong ? " bad" : ""}`}>
          {loading
            ? "reading the clip…"
            : tooLong
              ? `${item.duration.toFixed(1)} s — over ${CLIP_MAX_SECONDS} s, trim it`
              : view
                ? `${item.duration.toFixed(1)} s → ${view.seconds} s video · ≈ ${fmtUsdFlat(view.usd)}`
                : `${item.duration.toFixed(1)} s`}
        </span>
        {view?.problem && <span className="tm bad">{view.problem}</span>}
      </span>
      <span className="rs-bwov">
        <Chip
          outline
          on={ov.on}
          disabled={disabled}
          title="this clip's own notes, extra instruction or length"
          onClick={() => onOverride({ on: !ov.on })}
        >
          {ov.on ? "override · on" : "override"}
        </Chip>
      </span>
      {ov.on && (
        <span className="rs-bwovp">
          <Label>Notes for Gemini</Label>
          <Textarea
            rows={2}
            value={ov.notes}
            disabled={disabled}
            placeholder={batch.notes ? `batch: ${clip(batch.notes)}` : "the batch's notes"}
            onChange={(e) => onOverride({ notes: e.target.value })}
          />
          <Label>Extra instruction</Label>
          <Textarea
            rows={2}
            value={ov.extra}
            disabled={disabled}
            placeholder={batch.extra ? `batch: ${clip(batch.extra)}` : "the batch's extra instruction"}
            onChange={(e) => onOverride({ extra: e.target.value })}
          />
          <Label>Length</Label>
          <Select
            aria-label="Clip length"
            value={ov.duration == null ? "" : String(ov.duration)}
            disabled={disabled}
            onChange={(e) => {
              const v = e.target.value;
              onOverride({ duration: v === "" ? null : v === "auto" ? "auto" : Number(v) });
            }}
          >
            <option value="">batch · {inherited}</option>
            <option value="auto">auto · {auto} s</option>
            {LENGTHS.map((n) => (
              <option key={n} value={n}>
                {n} s
              </option>
            ))}
          </Select>
        </span>
      )}
    </div>
  );
}

function fmtT(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}

function FrameCard({
  item,
  disabled,
  onRemove,
  onEl,
  onMeta,
}: {
  item: StagedVideo;
  disabled: boolean;
  onRemove: () => void;
  onEl: (el: HTMLVideoElement | null) => void;
  /** remote-seeded videos report their real duration/dims from the player */
  onMeta: (dur: number, w: number, h: number) => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const [time, setTime] = useState(0);
  const dur = item.duration || 0;
  // Remote videos load in CORS mode (frame capture draws to canvas), but the
  // edge/browser cache may hold a plain copy WITHOUT CORS headers — e.g. the
  // MotionBoard card that just played this exact URL. A cache-buster keyed on
  // the staged id forces a CORS-carrying MISS past that copy; without it the
  // load errors and the card wrongly claims the codec is undecodable.
  const src = useMemo(
    () =>
      item.remote
        ? `${item.url}${item.url.includes("?") ? "&" : "?"}cors=${item.id}`
        : item.url,
    [item.url, item.remote, item.id],
  );

  // Scrub responsiveness: precise seeks (currentTime=) decode from the last
  // keyframe forward and take 30-100ms+ each — queueing one per pointermove
  // makes the preview lag the pointer. So while DRAGGING we (a) coalesce:
  // never issue a seek while one is in flight, just remember the newest
  // target and jump there when the decoder frees up, and (b) use fastSeek
  // (nearest-keyframe, much cheaper) where the browser has it. On RELEASE we
  // do one precise seek so the captured frame is exactly what was chosen.
  const seeking = useRef(false);
  const pending = useRef<number | null>(null);
  const issueSeek = (t: number, precise: boolean) => {
    const el = ref.current;
    if (!el) return;
    if (seeking.current) {
      pending.current = t;
      return;
    }
    seeking.current = true;
    const onSeeked = () => {
      seeking.current = false;
      if (pending.current != null) {
        const next = pending.current;
        pending.current = null;
        issueSeek(next, precise);
      }
    };
    el.addEventListener("seeked", onSeeked, { once: true });
    if (!precise && typeof el.fastSeek === "function") el.fastSeek(t);
    else el.currentTime = t;
  };
  const seekAt = (clientX: number, precise = false) => {
    const el = ref.current;
    const tr = trackRef.current;
    if (!el || !tr || dur === 0) return;
    const r = tr.getBoundingClientRect();
    const t = Math.min(Math.max((clientX - r.left) / r.width, 0), 1) * dur;
    el.pause();
    issueSeek(t, precise);
    setTime(t);
  };

  if (item.width === 0) {
    return (
      <div className="rs-vc">
        <Banner>
          {item.name} — this browser can&apos;t decode it. Convert to H.264 MP4.
        </Banner>
        {!disabled && (
          <Chip outline onClick={onRemove}>
            remove
          </Chip>
        )}
      </div>
    );
  }

  const pct = dur > 0 ? Math.min(100, (time / dur) * 100) : 0;
  const frame = Math.round(time / FRAME);
  const frames = Math.max(1, Math.round(dur / FRAME));

  return (
    <div className="rs-vc">
      <span className="rs-vp">
        <video
          ref={(el) => {
            ref.current = el;
            onEl(el);
          }}
          src={src}
          // Remote (R2) videos need CORS opt-in or frame capture taints the canvas.
          crossOrigin={item.remote ? "anonymous" : undefined}
          preload="auto"
          playsInline
          muted
          onClick={() => {
            const el = ref.current;
            if (!el) return;
            if (el.paused) el.play().catch(() => {});
            else el.pause();
          }}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            if (item.width === -1) {
              const el = e.currentTarget;
              onMeta(el.duration || 0, el.videoWidth, el.videoHeight);
            }
          }}
          onError={() => {
            if (item.width === -1) onMeta(0, 0, 0);
          }}
        />
        <span className="pin">frame {frame}</span>
        {!disabled && (
          <button type="button" className="x" title="remove" onClick={onRemove}>
            ×
          </button>
        )}
      </span>
      <span
        className="rs-vtr"
        ref={trackRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seekAt(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons & 1) seekAt(e.clientX);
        }}
        onPointerUp={(e) => {
          // land frame-EXACT — the drag may have keyframe-snapped via fastSeek
          seekAt(e.clientX, true);
        }}
      >
        <i style={{ width: `${pct}%` }} />
        <b style={{ left: `${pct}%` }} />
      </span>
      <span className="rs-vm">
        <span className="nm" title={item.name}>
          {item.name}
        </span>
        <span className="tm">
          {fmtT(time)} / {frame} of {frames}
        </span>
      </span>
    </div>
  );
}

export default function VideoSourceList() {
  const s = useBulk();
  const [over, setOver] = useState(false);
  const clips = s.srcMode === "clips";
  const f = s.wan.form;
  return (
    <div
      className="rs-vgrid"
      style={
        over
          ? {
              outline: "2px dashed var(--rs-select)",
              outlineOffset: -6,
              borderRadius: "var(--rs-radius)",
            }
          : undefined
      }
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files?.length) s.addFiles(e.dataTransfer.files);
      }}
    >
      {s.videos.map((v) =>
        clips ? (
          <ClipCard
            key={v.id}
            item={v}
            disabled={s.phase !== "idle"}
            view={s.wan.perClip[v.id]}
            ov={s.wan.overrides[v.id] ?? WAN_OVERRIDE0}
            batch={{ notes: f.notes, extra: f.extra, duration: f.settings.duration }}
            onRemove={() => s.removeVideo(v.id)}
            onMeta={(dur, w, h) => s.patchVideoMeta(v.id, dur, w, h)}
            onOverride={(p) => s.wan.setOverride(v.id, p)}
          />
        ) : (
          <FrameCard
            key={v.id}
            item={v}
            disabled={s.phase !== "idle"}
            onRemove={() => s.removeVideo(v.id)}
            onEl={(el) => s.setVideoEl(v.id, el)}
            onMeta={(dur, w, h) => s.patchVideoMeta(v.id, dur, w, h)}
          />
        ),
      )}
      {s.videos.length === 0 && (
        <div style={{ gridColumn: "1/-1", padding: "28px 0" }}>
          {clips ? (
            <Empty
              title="no clips yet"
              detail={`drop clips anywhere here — each one becomes a Wan 3.0 video of your character; ${CLIP_MAX_SECONDS} s max each, trim longer ones on the Board`}
            />
          ) : (
            <Empty
              title="no videos yet"
              detail="drop videos anywhere here — scrub each to the frame you want; only that frame is generated, the videos never upload"
            />
          )}
        </div>
      )}
    </div>
  );
}
