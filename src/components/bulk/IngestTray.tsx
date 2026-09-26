"use client";

// The ingest row (dev mode's images / video-frames screens): the dashed drop target. Hidden once
// a batch is live — the sources are frozen with it. The mode switch lives in the header
// (BulkTopBar's ModeSeg); Clips · Wan 3.0 has its own screen (the grid's "Add clips" tile).

import { useRef, useState } from "react";
import { useBulk, MAX_ITEMS, MAX_VIDEOS } from "@/components/bulk/useBulkStaging";

export default function IngestTray() {
  const s = useBulk();
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (s.activeBatchId) return null;

  const frames = s.srcMode === "frames";
  const videoMode = frames;
  const count = videoMode ? s.videos.length : s.staged.length;
  const max = frames ? MAX_VIDEOS : MAX_ITEMS;

  return (
    <div className="rs-btray">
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
          {frames ? "Drop videos or click to add" : "Drop images or click to add"}
        </span>
        <span className="rs-mono">
          {count} / {max} ·{" "}
          {frames ? "mp4 webm mov" : "jpg png webp"}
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
