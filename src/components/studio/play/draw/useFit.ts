"use client";

// The largest box of a given shape that fits inside an element (its content box), read again when it resizes. The
// drawing surface and the compare need an exact box: the marks are placed in the picture's pixels over it.

import { useEffect, useState, type RefObject } from "react";

export function useFit(ref: RefObject<HTMLElement | null>, ratio: number | null): { w: number; h: number } | null {
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      setRoom((r) => (r && r.w === w && r.h === h ? r : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  if (!room || !ratio || room.w <= 0 || room.h <= 0) return null;
  const w = Math.min(room.w, room.h * ratio);
  return { w: Math.floor(w), h: Math.floor(w / ratio) };
}

/** a picture's own size, read once it loads (null until then) */
export function useNaturalSize(url: string | null): { w: number; h: number } | null {
  const [got, setGot] = useState<{ url: string; w: number; h: number } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const img = new Image();
    img.onload = () => live && setGot({ url, w: img.naturalWidth, h: img.naturalHeight });
    img.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return got && got.url === url ? { w: got.w, h: got.h } : null;
}
