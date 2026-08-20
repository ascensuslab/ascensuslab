"use client";

// The ingest row: source-mode toggle + dashed drop target.
// Hidden once a batch is live — the sources are frozen with it.

import { useRef, useState } from "react";
import { useBulk, MAX_ITEMS, MAX_VIDEOS, MAX_PAIRS } from "@/components/bulk/useBulkStaging";
import { Seg } from "@/components/ui/fields";

export default function IngestTray() {
  const s = useBulk();
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (s.activeBatchId) return null;

  const frames = s.srcMode === "frames";
  const pairsMode = s.srcMode === "pairs";
  const count = frames ? s.videos.length : pairsMode ? s.pairs.length : s.staged.length;
  const max = frames ? MAX_VIDEOS : pairsMode ? MAX_PAIRS : MAX_ITEMS;

  return (
    <div className="rs-btray">
      <Seg
        options={[
          { value: "images" as const, label: "Images" },
          { value: "frames" as const, label: "Video frames" },
          { value: "pairs" as const, label: "Videos" },
        ]}
        value={s.srcMode}
        onChange={s.setSrcMode}
      />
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
          {frames
            ? "Drop videos or click to add"
            : pairsMode
              ? "Drop videos + reference images — they pair up in order"
              : "Drop images or click to add"}
        </span>
        <span className="rs-mono">
          {count} / {max}
          {pairsMode ? " pairs" : ""} ·{" "}
          {frames ? "mp4 webm mov" : pairsMode ? "mp4 webm mov + jpg png webp" : "jpg png webp"}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept={frames ? "video/*" : pairsMode ? "video/*,image/*" : "image/*"}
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
