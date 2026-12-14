"use client";

// The pictures' sizes and a video's seconds, read in the browser (a picture through its 400 px thumbnail — the shape is
// the original's), once per file per visit. The Studio's "Like picture 1" / "Like the video" settings read them.
// VE8b: a video's read waits for the tab to be visible and never hangs (lib/studio/mediaRead.ts); one that could not be
// read is tried again on a later mount or when the tab is shown again.

import { useEffect, useSyncExternalStore } from "react";
import { READ_SLOTS, keptReads, readPatiently, slots, type ReadEnv } from "@/lib/studio/mediaRead";
import { thumbUrl } from "@/lib/thumb";

export type MediaSize = { w: number; h: number; seconds: number | null };
type Kind = "image" | "video";

const env: ReadEnv = {
  visible: () => document.visibilityState !== "hidden",
  onVisibility: (f) => {
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  },
  now: () => Date.now(),
  later: (f, ms) => {
    const t = setTimeout(f, ms);
    return () => clearTimeout(t);
  },
};
const slot = slots(READ_SLOTS);
/** the videos being read: held here, or the browser may collect a detached one before it answers */
const held = new Set<HTMLVideoElement>();

function readImage(src: string): Promise<MediaSize | null> {
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight, seconds: null } : null);
    img.onerror = () => done(null);
    img.src = src;
  });
}
function openVideo(src: string, answer: (s: MediaSize | null) => void): () => void {
  const v = document.createElement("video");
  held.add(v);
  v.preload = "metadata";
  v.muted = true;
  v.onloadedmetadata = () => answer(v.videoWidth > 0 ? { w: v.videoWidth, h: v.videoHeight, seconds: Number.isFinite(v.duration) ? v.duration : null } : null);
  v.onerror = () => answer(null);
  v.src = src;
  return () => {
    v.onloadedmetadata = null;
    v.onerror = null;
    // lets its connection go
    v.removeAttribute("src");
    v.load();
    held.delete(v);
  };
}

const reads = keptReads<MediaSize, Kind>({
  ask: (url, kind) => (kind === "video" ? readPatiently<MediaSize>((answer) => openVideo(url, answer), env, { slot }) : readImage(thumbUrl(url, 400)).then((s) => s ?? readImage(url))),
  again: (kind) => kind === "video",
  now: () => Date.now(),
});
/** one file's size, read once per visit (also used at send time: Blueprints' "Like picture 1") */
export const read = reads.read;
/** moves at every answer: what a memo reading the sizes depends on (a size can replace a null, the map's size stays) */
export const mediaReads = reads.count;

/** url → its size (null = could not be read; missing = still reading) */
export function useMediaSize(media: readonly { url: string; kind: Kind }[]): ReadonlyMap<string, MediaSize | null> {
  const key = media.map((m) => m.url).join("\n");
  // re-renders when one of these files gets its answer, whoever asked for it
  useSyncExternalStore(
    reads.onRead,
    () => media.map((m) => (reads.seen.get(m.url) ? "2" : reads.seen.has(m.url) ? "1" : "0")).join(""),
    () => "0".repeat(media.length),
  );
  useEffect(() => {
    const start = () => {
      for (const m of media) if (!reads.seen.get(m.url)) void read(m.url, m.kind);
    };
    const shown = () => env.visible() && start();
    start();
    return env.onVisibility(shown);
    // the files, by url
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return reads.seen;
}
