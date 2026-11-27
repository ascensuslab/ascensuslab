// DD1 (2026-11-27): one drop handler for every area that takes pictures (the Studio's pictures, the Edit page's
// pictures, a Blueprints step's pictures, the Add sheets). Dropping does what Add › Upload does: each file is uploaded
// (lib/uploadClient — a picture is also filed in the Library's references, as from Upload) and the area gets the
// pictures in the order they were dropped, once all of them are up. A picture dragged from the page or a link to our
// own storage is added as it is. What the drop carries is read by lib/mediaDrop.ts.
// The area spreads `bind` on its element and renders <DropHint> inside it; `.bp-dropzone` (blueprints.css) draws the
// outline while a drag is over it. `addFiles` is the same path for a "Choose files" button.

import { useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "@/components/ui/feedback";
import { REORDER_TYPE, canTakeDrag, labelOfFile, readDrop, sortFiles, type DropAccept } from "@/lib/mediaDrop";
import type { StudioPic } from "@/lib/studio/play";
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

export function useMediaDrop(opts: { accept: DropAccept; onPics: (pics: StudioPic[]) => void; off?: boolean }): MediaDrop {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(0);
  // the uploads answer after later renders: they call the area's newest onPics
  const latest = useRef(opts);
  useLayoutEffect(() => {
    latest.current = opts;
  });

  const send = (ready: StudioPic[], files: File[], refused: string[]) => {
    if (refused.length) toast({ kind: "err", title: "Not added", detail: refused.join(" · ") });
    if (!files.length) {
      if (ready.length) latest.current.onPics(ready);
      return;
    }
    setBusy((n) => n + files.length);
    void uploadPics(files, () => setBusy((n) => n - 1)).then((up) => {
      if (ready.length || up.length) latest.current.onPics([...ready, ...up]);
    });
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
      const r = readDrop(e.dataTransfer, latest.current.accept);
      send(r.ready, r.files, r.refused);
    },
  };
  const addFiles = (files: File[]) => {
    const r = sortFiles(files, latest.current.accept);
    send([], r.files, r.refused);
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

/** the label over a drop area while a drag is over it or its files upload */
export function DropHint({ drop, label = "Drop to add" }: { drop: MediaDrop; label?: string }) {
  if (!drop.over && !drop.busy) return null;
  return <span className={`bp-droptag${drop.over ? "" : " busy"}`}>{drop.over ? label : `Uploading ${drop.busy}…`}</span>;
}
