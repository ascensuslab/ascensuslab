"use client";

// The pictures' sizes and a video's seconds, read in the browser (a picture through its 400 px thumbnail — the shape is
// the original's), once per file per visit. The Studio's "Like picture 1" / "Like the video" settings read them.

import { useEffect, useState } from "react";
import { thumbUrl } from "@/lib/thumb";

export type MediaSize = { w: number; h: number; seconds: number | null };
const seen = new Map<string, MediaSize | null>();
const reading = new Map<string, Promise<MediaSize | null>>();

function readImage(src: string): Promise<MediaSize | null> {
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight, seconds: null } : null);
    img.onerror = () => done(null);
    img.src = src;
  });
}
function readVideo(src: string): Promise<MediaSize | null> {
  return new Promise((done) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => done(v.videoWidth > 0 ? { w: v.videoWidth, h: v.videoHeight, seconds: Number.isFinite(v.duration) ? v.duration : null } : null);
    v.onerror = () => done(null);
    v.src = src;
  });
}
/** one file's size, read once per visit (also used at send time: Blueprints' "Like picture 1") */
export function read(url: string, kind: "image" | "video"): Promise<MediaSize | null> {
  let p = reading.get(url);
  if (!p) {
    p = kind === "video" ? readVideo(url) : readImage(thumbUrl(url, 400)).then((s) => s ?? readImage(url));
    p = p.then((s) => (seen.set(url, s), s));
    reading.set(url, p);
  }
  return p;
}

/** url → its size (null = could not be read; missing = still reading) */
export function useMediaSize(media: readonly { url: string; kind: "image" | "video" }[]): ReadonlyMap<string, MediaSize | null> {
  const [, bump] = useState(0);
  const key = media.map((m) => m.url).join("\n");
  useEffect(() => {
    let live = true;
    for (const m of media) if (!seen.has(m.url)) void read(m.url, m.kind).then(() => live && bump((n) => n + 1));
    return () => {
      live = false;
    };
    // the files, by url
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return seen;
}
