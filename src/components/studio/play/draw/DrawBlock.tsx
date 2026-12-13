"use client";

// Draw's bar (DT1, 2026-12-01 — Bartolic: "you have a very small amount of space, but I think it's good enough"): with no
// picture, the tool's dashed place (a drop, + on a tile, a try dragged in, Upload; a click shows the right side's last
// source); with one, the drawing surface as big as the bar allows (./MarkCanvas.tsx: Move, Box, Circle, Arrow, Pen,
// Text, Picture on top; any colour, three widths, Undo · Redo · Clear, and Remove the picture; every mark an object),
// its tools in one strip of icons (draw.css). A picture dropped from the desktop on the picture goes on top of it (not
// into the bar's place); "Picture" uploads one and puts it on top.

import { useRef, useState, type DragEvent, type ReactNode } from "react";
import MarkCanvas, { type Placed } from "./MarkCanvas";
import { Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { uploadPics } from "@/components/ui/useMediaDrop";
import { imageSize } from "@/lib/imageSize";
import { readDrop } from "@/lib/mediaDrop";
import { DropHere, useBringing } from "../source/useBar";
import type { DrawApi } from "./useDraw";

/** the stage took the drag (a picture over the picture): the bar's own drop does not take it too */
const kept = (e: DragEvent) => {
  if (e.defaultPrevented) e.stopPropagation();
};

export function DrawBlock({ draw, ready, empty }: { draw: DrawApi; ready: boolean; empty: ReactNode }) {
  const input = draw.dd.input;
  const [adding, setAdding] = useState(0);
  // DZ1: a picture on its way into the place (a Trending copy, a file uploading), shown on it
  const bringing = useBringing()(draw.place.id);
  const file = useRef<HTMLInputElement>(null);
  const putNext = useRef<((pic: Placed) => void) | null>(null);

  /** pictures on our storage → on top of the picture (none there yet: the first is the picture) */
  const placeAll = (pics: { url: string; label: string }[], put: ((pic: Placed) => void) | null) => {
    setAdding((n) => n + 1);
    (async () => {
      for (const p of pics) {
        const size = await imageSize(p.url);
        if (!size) throw new Error(`${p.label || "The picture"}: its size could not be read.`);
        put?.({ url: p.url, w: size.w, h: size.h });
      }
    })()
      .catch((e: unknown) => toast({ kind: "err", title: "Not put on the picture", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => setAdding((n) => n - 1));
  };
  const onDropPictures = (dt: DataTransfer, put: ((pic: Placed) => void) | null) => {
    const { ready: now, files, refused } = readDrop(dt, "image");
    if (refused.length) toast({ kind: "err", title: "Not added", detail: refused.join(" · ") });
    if (!now.length && !files.length) return;
    setAdding((n) => n + 1);
    void uploadPics(files)
      .then((up) => {
        const pics = [...now, ...up];
        if (!pics.length) return;
        if (!put) return draw.setInput(pics[0]);
        placeAll(pics, put);
      })
      .finally(() => setAdding((n) => n - 1));
  };
  const onPickPicture = (put: (pic: Placed) => void) => {
    putNext.current = put;
    file.current?.click();
  };
  const onFiles = (files: File[]) => {
    const put = putNext.current;
    if (!put || !files.length) return;
    setAdding((n) => n + 1);
    void uploadPics(files)
      .then((pics) => placeAll(pics, put))
      .finally(() => setAdding((n) => n - 1));
  };

  if (!input) {
    return (
      <section className="bp-sec st-step tl-one src-place" aria-label="The picture">
        <DropHere on={ready} bringing={bringing} />
        <div className="tl-oneplace">{empty}</div>
      </section>
    );
  }
  return (
    <section className="bp-sec st-step dr-block src-place" aria-label="The picture, to draw on">
      <DropHere on={ready} bringing={bringing} />
      <div className="dr-box" onDragOver={kept} onDrop={kept}>
        <MarkCanvas
          url={input.url}
          marks={draw.dd.marks}
          onMarks={draw.setMarks}
          onPickPicture={onPickPicture}
          onDropPictures={onDropPictures}
          adding={adding > 0}
          actions={
            <button type="button" className="bp-hbtn dr-rm" onClick={() => draw.setInput(null)} title="Take the picture out (its marks go with it)" aria-label="Remove the picture">
              {Icon.x(9)}
            </button>
          }
        />
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          onFiles([...(e.currentTarget.files ?? [])]);
          e.currentTarget.value = "";
        }}
      />
    </section>
  );
}
