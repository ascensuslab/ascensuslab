"use client";

// Videos mode (Phase Z6): the pair list — one row per video+image pair, each
// with its OWN output settings (preset/fps — MotionBoard bundles carry theirs
// through the seed). Slots accept OS file drops, click-to-pick, and in-app
// URL drags (text/uri-list, the app-wide media bus). The whole list is also a
// drop target: mixed files route videos/images into open slots in order.

import { useRef, useState, type DragEvent } from "react";
import {
  useBulk,
  effMaxSeconds,
  MAX_PAIRS,
  type StagedPair,
} from "@/components/bulk/useBulkStaging";
import { VIDEO_PRESETS } from "@/lib/video-presets";
import { Chip } from "@/components/ui/chips";
import { Input, Select } from "@/components/ui/fields";
import { Empty, toast } from "@/components/ui/feedback";

function droppedUrl(e: DragEvent): string | null {
  const raw =
    e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
  const url = raw?.trim().split("\n")[0] ?? "";
  return /^https:\/\//.test(url) ? url : null;
}

// Slot routing for URL drops. Includes .mov (uploads keep their extension and
// SKY decodes it) — the app-wide VIDEO_URL_RE deliberately doesn't, so it
// stays local: the video slot REQUIRES a match, the ref slot REJECTS one.
const PAIR_VIDEO_RE = /\.(mp4|webm|mov)(\?|$)/i;

function PairRow({ p, idx, disabled }: { p: StagedPair; idx: number; disabled: boolean }) {
  const s = useBulk();
  const vidInput = useRef<HTMLInputElement | null>(null);
  const imgInput = useRef<HTMLInputElement | null>(null);
  const [overV, setOverV] = useState(false);
  const [overI, setOverI] = useState(false);
  const preset = VIDEO_PRESETS[p.presetIdx] ?? VIDEO_PRESETS[1];
  const ms = effMaxSeconds(p, s.vp.capSeconds);

  const dropVideo = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOverV(false);
    if (disabled) return;
    const f = [...(e.dataTransfer.files || [])].find((x) => x.type.startsWith("video/"));
    if (f) {
      s.setPairVideo(p.id, f);
      return;
    }
    const url = droppedUrl(e);
    if (!url) return;
    if (!PAIR_VIDEO_RE.test(url)) {
      toast({ title: "Not a video URL", detail: "the video slot needs an mp4 / webm / mov" });
      return;
    }
    s.setPairVideo(p.id, url);
  };
  const dropImage = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOverI(false);
    if (disabled) return;
    const f = [...(e.dataTransfer.files || [])].find((x) => x.type.startsWith("image/"));
    if (f) {
      s.setPairImage(p.id, f);
      return;
    }
    const url = droppedUrl(e);
    if (!url) return;
    if (PAIR_VIDEO_RE.test(url)) {
      toast({ title: "That's a video", detail: "the reference slot needs an image" });
      return;
    }
    s.setPairImage(p.id, url);
  };

  return (
    <div className="rs-pair">
      <span className="ix">{String(idx + 1).padStart(2, "0")}</span>

      {/* driving video slot */}
      {p.video ? (
        <span
          className={`rs-pslot${overV ? " over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOverV(true);
          }}
          onDragLeave={() => setOverV(false)}
          onDrop={dropVideo}
        >
          {/* no crossOrigin: this preview never touches a canvas, and R2's
              CACHED responses can lack CORS headers — a crossOrigin video
              would silently fail to load (remote-seeded pairs showed blank) */}
          <video
            src={p.video.url}
            muted
            playsInline
            preload="metadata"
            onClick={(e) => {
              const el = e.currentTarget;
              if (el.paused) el.play().catch(() => {});
              else el.pause();
            }}
            onLoadedMetadata={(e) => {
              if (p.video!.width === -1) {
                const el = e.currentTarget;
                s.patchPairVideoMeta(p.id, el.duration || 0, el.videoWidth, el.videoHeight);
              }
            }}
          />
          <span className="k">video</span>
        </span>
      ) : (
        <span
          role="button"
          tabIndex={0}
          className={`rs-pslot empty${overV ? " over" : ""}`}
          onClick={() => !disabled && vidInput.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !disabled) vidInput.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOverV(true);
          }}
          onDragLeave={() => setOverV(false)}
          onDrop={dropVideo}
        >
          + video
        </span>
      )}
      <input
        ref={vidInput}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) s.setPairVideo(p.id, f);
          e.target.value = "";
        }}
      />

      {/* character reference slot */}
      {p.image ? (
        <span
          className={`rs-pslot${overI ? " over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOverI(true);
          }}
          onDragLeave={() => setOverI(false)}
          onDrop={dropImage}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.image.url} alt={p.image.name} onClick={() => !disabled && imgInput.current?.click()} />
          <span className="k">ref</span>
        </span>
      ) : (
        <span
          role="button"
          tabIndex={0}
          className={`rs-pslot empty${overI ? " over" : ""}`}
          onClick={() => !disabled && imgInput.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !disabled) imgInput.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOverI(true);
          }}
          onDragLeave={() => setOverI(false)}
          onDrop={dropImage}
        >
          + ref image
        </span>
      )}
      <input
        ref={imgInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) s.setPairImage(p.id, f);
          e.target.value = "";
        }}
      />

      <span className="pmeta">
        <span className="nm" title={p.video?.name}>
          {p.video?.name ?? "—"}
        </span>
        <span className="tm">
          {p.video && p.video.duration > 0 ? `${p.video.duration.toFixed(1)}s clip` : " "}
        </span>
        <span className="nm" style={{ color: "var(--rs-text-dim)" }} title={p.image?.name}>
          {p.image?.name ?? "—"}
        </span>
        {/* per pair like resolution — blank = the graph's promptless default */}
        <Input
          className="pprompt"
          value={p.prompt ?? ""}
          placeholder="prompt (optional)"
          disabled={disabled}
          onChange={(e) => s.setPairPrompt(p.id, e.target.value)}
        />
      </span>

      <span className="pset">
        <Select
          value={String(p.presetIdx)}
          disabled={disabled}
          onChange={(e) => s.setPairPreset(p.id, Number(e.target.value))}
        >
          {VIDEO_PRESETS.map((r, i) => (
            <option key={r.label} value={String(i)}>
              {r.w}×{r.h}
            </option>
          ))}
        </Select>
        <span style={{ display: "inline-flex", gap: 4 }}>
          {([20, 30] as const).map((f) => (
            <Chip key={f} on={p.fps === f} onClick={() => !disabled && s.setPairFps(p.id, f)}>
              {f} fps
            </Chip>
          ))}
        </span>
      </span>

      <span className="ptag">
        {preset.w}×{preset.h} · {p.fps}→{p.fps * 2}fps · ≤{ms}s
      </span>

      {!disabled && (
        <button type="button" className="px" title="remove pair" onClick={() => s.removePair(p.id)}>
          ×
        </button>
      )}
    </div>
  );
}

export default function PairList() {
  const s = useBulk();
  const [over, setOver] = useState(false);
  const disabled = s.phase !== "idle";
  return (
    <div
      className="rs-pairlist"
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
      // capture-phase: slot drops stopPropagation in bubble, which would leave
      // the list outline stuck on — this always clears it first
      onDropCapture={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) s.addFiles(e.dataTransfer.files);
      }}
    >
      {s.pairs.map((p, i) => (
        <PairRow key={p.id} p={p} idx={i} disabled={disabled} />
      ))}
      {s.pairs.length < MAX_PAIRS && !disabled && (
        <span>
          <Chip outline onClick={s.addPair}>
            + Add pair
          </Chip>
        </span>
      )}
      {s.pairs.length === 0 && (
        <div style={{ padding: "28px 0" }}>
          <Empty
            title="no pairs yet"
            detail="drop driving videos + reference images anywhere here — they pair up in order, and each pair renders one video with its own resolution and fps"
          />
        </div>
      )}
    </div>
  );
}
