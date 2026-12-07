// OP2 (2026-12-07, the live walk's A1): a <video> the Lightbox stops showing lets go of its file. A removed element keeps
// downloading to the end until a garbage collection frees it (lab: after 30 quick steps on 16 Mbit/s the video stopped
// on showed no frame within 15 s; with this, 0.1 s — /mnt/project-files/audit-1207/lbtest/README.md), and each one holds
// an HTTP/2 stream of the storage host. VideoStill.tsx does the same for its hover and probe videos.

import { followVolume } from "@/lib/ui/volume";

/** stop the element and cancel its download (pause, drop src, load() — the media spec's way to abort the fetch) */
export function releaseVideo(v: HTMLVideoElement): void {
  try {
    v.pause();
    v.removeAttribute("src");
    v.load();
  } catch {
    // a detached element that errors on load(): nothing left to cancel
  }
}

/** Release `v` once it has really left the page. Checked after the commit: React's StrictMode (development) runs a ref's
 *  cleanup and attaches it again on the SAME element, which stays connected — that one must keep playing. */
export function releaseWhenGone(v: HTMLVideoElement): void {
  setTimeout(() => {
    if (!v.isConnected) releaseVideo(v);
  }, 0);
}

/** A stage player's ref body: the app's one volume while mounted (followVolume), its download released on unmount.
 *  Use as `useCallback((v) => { ref.current = v; if (v) return stageVideo(v); }, [])`. */
export function stageVideo(v: HTMLVideoElement): () => void {
  const off = followVolume(v);
  return () => {
    off();
    releaseWhenGone(v);
  };
}
