"use client";

// The ingest row: source-mode toggle, dashed drop target, pinboard import.
// Hidden once a batch is live — the sources are frozen with it.

import { useRef, useState } from "react";
import { useBulk, MAX_ITEMS, MAX_VIDEOS } from "@/components/bulk/useBulkStaging";
import { Seg } from "@/components/ui/fields";
import Button from "@/components/ui/Button";

export default function IngestTray() {
  const s = useBulk();
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (s.activeBatchId) return null;

  const videos = s.srcMode === "videos";
  const count = videos ? s.videos.length : s.staged.length;
  const max = videos ? MAX_VIDEOS : MAX_ITEMS;

  return (
    <div className="rs-btray">
      <Seg
        options={[
          { value: "images" as const, label: "Images" },
          { value: "videos" as const, label: "Video frames" },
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
        <span>{videos ? "Drop videos or click to add" : "Drop images or click to add"}</span>
        <span className="rs-mono">
          {count} / {max} · {videos ? "mp4 webm mov" : "jpg png webp"}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept={videos ? "video/*" : "image/*"}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) s.addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </span>
      {!videos && (
        <Button variant="ghost" size="sm" onClick={s.importFromPinboard}>
          Import from pinboard
        </Button>
      )}
    </div>
  );
}
