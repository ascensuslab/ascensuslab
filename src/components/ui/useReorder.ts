// DD2 (2026-11-27, Bartolic: "make it so i can drag references around easily in the add pictures"): the pictures of an
// area put in another order by dragging one onto another — it takes that one's place. The drag carries its own type
// (REORDER_TYPE), so the area's drop of new pictures (useMediaDrop) ignores it and a picture is never added twice.
// `move(from, to)` gets the indices; `dragging` / `target` let the tiles show what moves where. Mouse only: a phone's
// touch has no drag and drop, so the ‹ › buttons stay.

import { useState, type DragEvent } from "react";
import { REORDER_TYPE } from "@/lib/mediaDrop";

export function useReorder(move: (from: number, to: number) => void) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const end = () => {
    setDragging(null);
    setTarget(null);
  };
  /** spread on tile `i`; `extra` adds more drag data (e.g. the Edit page's picture, to drop it on the canvas) */
  const itemProps = (i: number, extra?: (e: DragEvent<HTMLElement>) => void) => ({
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.dataTransfer.setData(REORDER_TYPE, String(i));
      extra?.(e);
      e.dataTransfer.effectAllowed = "copyMove";
      setDragging(i);
    },
    onDragEnd: end,
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (dragging === null || !e.dataTransfer.types.includes(REORDER_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (target !== i) setTarget(i);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes(REORDER_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      const from = Number(e.dataTransfer.getData(REORDER_TYPE));
      end();
      if (Number.isInteger(from) && from !== i) move(from, i);
    },
  });
  return { dragging, target, itemProps };
}

/** `list` with the item at `from` moved to `to`. Pure. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return [...list];
  const out = [...list];
  const [it] = out.splice(from, 1);
  out.splice(to, 0, it);
  return out;
}
