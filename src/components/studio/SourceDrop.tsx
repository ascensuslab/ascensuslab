"use client";
import { thumbFallback } from "@/lib/thumb";

// The shared source-image slot (i2i source / faceswap target — ONE state, two
// labels): preview with remove + kind tag, or a dropzone accepting file drops,
// URL drops (any result card / pin), paste-a-URL and click-to-pick.

import { useRef, useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import { Hint, Input } from "@/components/ui/fields";

export default function SourceDrop({ label }: { label: string }) {
  const s = useStudio();
  const [over, setOver] = useState(false);
  const [url, setUrl] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  if (s.img) {
    return (
      <div className="rs-srcprev">
        {/* the ORIGINAL, not a thumb — right-click → open gives the real file */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.img.previewUrl} onError={thumbFallback} alt={label} />
        <span className="tag">
          {s.uploading
            ? "uploading…"
            : `${s.img.kind}${s.img.w ? ` · ${s.img.w}×${s.img.h}` : ""}`}
        </span>
        <span className="x" title="remove" onClick={() => s.setImg(null)}>
          ×
        </span>
      </div>
    );
  }

  return (
    <>
      <div
        className={`rs-srcdrop ${over ? "over" : ""}`}
        onClick={() => fileInput.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file && file.type.startsWith("image/")) {
            s.onPickImage(file);
            return;
          }
          const dropped =
            e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
          if (dropped) s.useUrlSource(dropped);
        }}
      >
        {label} — drop, click, or paste a URL below
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) s.onPickImage(f);
          e.target.value = "";
        }}
      />
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        <Input
          className="rs-mono"
          placeholder="https:// image url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && url.trim()) {
              s.useUrlSource(url);
              setUrl("");
            }
          }}
        />
      </div>
      {s.imgError && <Hint bad>{s.imgError}</Hint>}
    </>
  );
}
