"use client";

// The ingest row: source-mode toggle + dashed drop target.
// Hidden once a batch is live — the sources are frozen with it.
// Modes: Images (i2i) · Video frames (one frame per video → an image batch) ·
// Clips · Wan 3.0 (one Wan 3.0 video per clip, docs/CHARACTERS_BULK_WAN.md §8.5).

import { useRef, useState } from "react";
import { useBulk, MAX_ITEMS, MAX_VIDEOS, MAX_WAN_CLIPS } from "@/components/bulk/useBulkStaging";
import { Seg } from "@/components/ui/fields";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { useDevMode } from "@/lib/useDevMode";

export default function IngestTray() {
  const s = useBulk();
  // Without dev mode Bulk is Clips · Wan 3.0 only — no mode switch.
  const { images } = useDevMode();
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (s.activeBatchId) return null;

  const frames = s.srcMode === "frames";
  const clips = s.srcMode === "clips";
  const videoMode = frames || clips;
  const count = videoMode ? s.videos.length : s.staged.length;
  const max = clips ? MAX_WAN_CLIPS : frames ? MAX_VIDEOS : MAX_ITEMS;

  return (
    <div className="rs-btray">
      {images && (
      <Seg
        options={[
          { value: "images" as const, label: "Images" },
          { value: "frames" as const, label: "Video frames" },
          { value: "clips" as const, label: "Clips · Wan 3.0" },
        ]}
        value={s.srcMode}
        onChange={s.setSrcMode}
        // mid-upload the mode is part of the run (a Wan batch lands on the clips screen)
        disabled={s.phase !== "idle"}
      />
      )}
      <span
        className={`drop ${over ? "over" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => fileRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") fileRef.current?.click();
        }}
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
        <span>
          {clips
            ? "Drop clips or click to add"
            : frames
              ? "Drop videos or click to add"
              : "Drop images or click to add"}
        </span>
        <span className="rs-mono">
          {count} / {max} ·{" "}
          {clips ? `mp4 webm mov · ≤ ${CLIP_MAX_SECONDS} s each` : frames ? "mp4 webm mov" : "jpg png webp"}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept={videoMode ? "video/*" : "image/*"}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) s.addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </span>
    </div>
  );
}
