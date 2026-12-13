// DD1 (2026-11-27): one drop handler for every area that takes pictures (the Studio's pictures, the Edit page's
// pictures, a Blueprints step's pictures, the Add sheets). Dropping does what Add › Upload does: each file is uploaded
// (lib/uploadClient — a picture is also filed in the Library's references, as from Upload) and the area gets the
// pictures in the order they were dropped, once all of them are up. A picture dragged from the page or a link to our
// own storage is added as it is. What the drop carries is read by lib/mediaDrop.ts.
// The area spreads `bind` on its element and draws its drop look from `over` / `busy` (the Studio: source/useBar.tsx
// DropHere, DZ1). `addFiles` is the same path for a "Choose files" button.
// AU1 (2026-12-12): `onSounds` — while the area takes sounds (the Studio's bar on a model with an audio input) its
// audio files are uploaded too (never filed in the Library) and handed over apart, as sounds; null = refused as before.
// DZ1 (2026-12-13): `onUpload` — told as each batch of files starts uploading (pictures and reels, or sounds); the
// function it returns is called once that batch was handed over (or failed): the Studio's bar shows the files in the
// zone they will land in meanwhile.

import { useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "@/components/ui/feedback";
import { REORDER_TYPE, canTakeDrag, labelOfFile, readDrop, sortFiles, type DropAccept } from "@/lib/mediaDrop";
import type { StudioPic } from "@/lib/studio/play";
import type { StudioSound } from "@/lib/studio/sounds";
import { uploadFile } from "@/lib/uploadClient";

export type MediaDrop = {
  over: boolean;
  /** files uploading now */
  busy: number;
  bind: {
    onDragOver: (e: DragEvent<HTMLElement>) => void;
    onDragLeave: (e: DragEvent<HTMLElement>) => void;
    onDrop: (e: DragEvent<HTMLElement>) => void;
  };
  addFiles: (files: File[]) => void;
};

export function useMediaDrop(opts: {
  accept: DropAccept;
  onPics: (pics: StudioPic[]) => void;
  off?: boolean;
  onSounds?: ((sounds: StudioSound[]) => void) | null;
  onUpload?: (files: readonly File[], as: "pics" | "sounds") => () => void;
}): MediaDrop {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(0);
  // the uploads answer after later renders: they call the area's newest onPics
  const latest = useRef(opts);
  useLayoutEffect(() => {
    latest.current = opts;
  });

  const send = (ready: StudioPic[], files: File[], refused: string[], sounds: File[] = []) => {
    if (refused.length) toast({ kind: "err", title: "Not added", detail: refused.join(" · ") });
    if (sounds.length) {
      setBusy((n) => n + sounds.length);
      const done = latest.current.onUpload?.(sounds, "sounds");
      void uploadSounds(sounds, () => setBusy((n) => n - 1))
        .then((up) => {
          if (up.length) latest.current.onSounds?.(up);
        })
        .finally(() => done?.());
    }
    if (!files.length) {
      if (ready.length) latest.current.onPics(ready);
      return;
    }
    setBusy((n) => n + files.length);
    const done = latest.current.onUpload?.(files, "pics");
    void uploadPics(files, () => setBusy((n) => n - 1))
      .then((up) => {
        if (ready.length || up.length) latest.current.onPics([...ready, ...up]);
      })
      .finally(() => done?.());
  };

  // a picture moved inside its own area (useReorder) is not a picture to add
  const takes = (e: DragEvent<HTMLElement>) => {
    const types = [...e.dataTransfer.types];
    return !latest.current.off && !types.includes(REORDER_TYPE) && canTakeDrag(types);
  };
  const bind: MediaDrop["bind"] = {
    onDragOver: (e) => {
      if (!takes(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "copy";
      if (!over) setOver(true);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e) => {
      if (!takes(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(false);
      const r = readDrop(e.dataTransfer, latest.current.accept, !!latest.current.onSounds);
      send(r.ready, r.files, r.refused, r.sounds);
    },
  };
  const addFiles = (files: File[]) => {
    const r = sortFiles(files, latest.current.accept, !!latest.current.onSounds);
    send([], r.files, r.refused, r.sounds);
  };
  return { over, busy, bind, addFiles };
}

/** the files uploaded (as Add › Upload does) → their pictures, in order; a failed one is left out and named in one toast.
 *  `onEach` hears each file finish, uploaded or not. Never throws. */
export async function uploadPics(files: File[], onEach?: () => void): Promise<StudioPic[]> {
  const done = await Promise.allSettled(
    files.map((f) =>
      uploadFile(f)
        .then((url): StudioPic => ({ url, kind: f.type.startsWith("video/") ? "video" : "image", label: labelOfFile(f), from: "Upload" }))
        .finally(() => onEach?.()),
    ),
  );
  const failed = done.flatMap((d, i) => (d.status === "rejected" ? [`${files[i].name}: ${d.reason instanceof Error ? d.reason.message : String(d.reason)}`] : []));
  if (failed.length) toast({ kind: "err", title: "Upload failed", detail: failed.join(" · ") });
  return done.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
}

/** AU1: the audio files uploaded (their types already the allowlist's — mediaDrop.soundFile) → sounds, in order; a failed
 *  one is left out and named in one toast. Never filed in the Library. Never throws. */
export async function uploadSounds(files: File[], onEach?: () => void): Promise<StudioSound[]> {
  const done = await Promise.allSettled(
    files.map((f) =>
      uploadFile(f, { library: false })
        .then((url): StudioSound => ({ url, label: labelOfFile(f), from: "Upload" }))
        .finally(() => onEach?.()),
    ),
  );
  const failed = done.flatMap((d, i) => (d.status === "rejected" ? [`${files[i].name}: ${d.reason instanceof Error ? d.reason.message : String(d.reason)}`] : []));
  if (failed.length) toast({ kind: "err", title: "Upload failed", detail: failed.join(" · ") });
  return done.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
}
