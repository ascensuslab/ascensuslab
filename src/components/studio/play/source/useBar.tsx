"use client";

// The bar as a drop target (CSW2, 2026-12-01 — the Character swap handoff, README 2 "Getting one into the bar").
// <BarProvider> wraps the Studio page. Inside it:
//   · a bar block declares its place with `useBarPlace(place)` (lib/studio/source.ts BarPlace: what it takes, how, and
//     `put`); it gets back whether a drag it takes is on, and draws <DropHere on> in the place (1.5 px ink ring,
//     --m-glass-2, "Drop it here"). Character swap's picture, a plain model's pictures, the tools and the video swap
//     all plug in this way;
//   · a tile (a source's, a try's) spreads `useDragItem(item, key, still)` on itself: a press and a move lift it (a copy
//     of the tile follows the pointer: 2 px ink ring, turned 4°, --m-float-sh; the tile stays at 30 %); let go over the
//     bar and it lands. No drag on the phone (a tap on + there). `land(item)` is + on a tile, Upload, a file dropped;
//   · the bar's element spreads `barProps` (files from the desktop dropped anywhere on it are uploaded, then land).
// Landing: the first place that takes the item's shape (`firstPlace`), the item brought over to our storage as that
// place asked (./land.ts), then `place.put`. A refusal changes nothing and says why in the toast, in one sentence.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { createPortal } from "react-dom";
import { firstPlace, shapeOf, type BarItem, type BarPlace, type ItemShape } from "@/lib/studio/source";
import { useMediaDrop, type MediaDrop } from "@/components/ui/useMediaDrop";
import { toast } from "@/components/ui/feedback";
import { Icon } from "@/components/blueprints/bits";
import { landOf } from "./land";

/** what is being dragged: the tile's key (it dims), its shape (which places light up) */
type Dragging = { key: string; shape: ItemShape } | null;

type BarApi = {
  dragging: Dragging;
  /** desktop files over the bar */
  filesOver: boolean;
  places: React.RefObject<Map<string, BarPlace>>;
  land: (item: BarItem) => void;
  begin: (key: string, item: BarItem, still: string | null, e: RPointerEvent<HTMLElement>) => void;
  /** a click right after a drag is not a click */
  swallow: () => boolean;
  drop: MediaDrop;
  /** the bar's element (where a drag lands) */
  setBar: (el: HTMLElement | null) => void;
  landing: number;
  phone: boolean;
};
const Ctx = createContext<BarApi | null>(null);
const useApi = (): BarApi => {
  const api = useContext(Ctx);
  if (!api) throw new Error("useBar: no <BarProvider> above");
  return api;
};

/** a press moves this far before it is a drag */
const DRAG_PX = 5;

export function BarProvider({ phone, children }: { phone: boolean; children: ReactNode }) {
  const places = useRef(new Map<string, BarPlace>());
  const bar = useRef<HTMLElement | null>(null);
  const [dragging, setDragging] = useState<Dragging>(null);
  const [lift, setLift] = useState<{ still: string | null; w: number; h: number } | null>(null);
  const liftEl = useRef<HTMLDivElement | null>(null);
  const justDragged = useRef(false);
  const [landing, setLanding] = useState(0);

  const land = useCallback((item: BarItem) => {
    const pick = firstPlace([...places.current.values()], shapeOf(item));
    if (!pick.place) return toast({ kind: "err", title: "Not put in the bar", detail: pick.why });
    const place = pick.place;
    // a picture already on our storage, taken as it is, lands at once; the rest is brought over first
    if (item.from === "pic" && (pick.as === "as-is" || item.pic.kind === "image")) return place.put(item.pic);
    setLanding((n) => n + 1);
    landOf(item, pick.as, place.maxSeconds)
      .then((pic) => places.current.get(place.id)?.put(pic))
      .catch((e: unknown) => toast({ kind: "err", title: "Not put in the bar", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => setLanding((n) => n - 1));
  }, []);

  // files from the desktop, anywhere on the bar (and Upload's picker): uploaded, then each lands
  const drop = useMediaDrop({ accept: "media", onPics: (ps) => ps.forEach((pic) => land({ from: "pic", pic })) });

  const begin = useCallback(
    (key: string, item: BarItem, still: string | null, e: RPointerEvent<HTMLElement>) => {
      if (phone || e.button !== 0 || e.pointerType === "touch") return;
      const el = e.currentTarget;
      const r = el.getBoundingClientRect();
      const x0 = e.clientX;
      const y0 = e.clientY;
      // where in the tile it was held, kept while it moves
      const dx = x0 - r.left;
      const dy = y0 - r.top;
      let live = false;
      const place = (x: number, y: number) => {
        if (liftEl.current) liftEl.current.style.transform = `translate(${x - dx}px, ${y - dy}px) rotate(-4deg)`;
      };
      const move = (ev: PointerEvent) => {
        if (!live) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_PX) return;
          live = true;
          setDragging({ key, shape: shapeOf(item) });
          setLift({ still, w: r.width, h: r.height });
          document.body.classList.add("src-grabbing");
        }
        place(ev.clientX, ev.clientY);
      };
      const end = (ev: PointerEvent | null) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("keydown", key0);
        if (!live) return;
        justDragged.current = true;
        setTimeout(() => (justDragged.current = false), 0);
        setDragging(null);
        setLift(null);
        document.body.classList.remove("src-grabbing");
        const b = bar.current?.getBoundingClientRect();
        if (ev && b && ev.clientX >= b.left && ev.clientX <= b.right && ev.clientY >= b.top && ev.clientY <= b.bottom) land(item);
      };
      const up = (ev: PointerEvent) => end(ev);
      const key0 = (ev: KeyboardEvent) => ev.key === "Escape" && end(null);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("keydown", key0);
    },
    [phone, land],
  );
  const setBar = useCallback((el: HTMLElement | null) => {
    bar.current = el;
  }, []);
  const api = useMemo<BarApi>(
    () => ({ dragging, filesOver: drop.over, places, land, begin, swallow: () => justDragged.current, drop, setBar, landing, phone }),
    [dragging, drop, land, begin, setBar, landing, phone],
  );
  return (
    <Ctx.Provider value={api}>
      {children}
      {lift
        ? createPortal(
            <div ref={liftEl} className="src-lift" style={{ width: lift.w, height: lift.h, transform: "translate(-9999px,-9999px)" }} aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {lift.still ? <img src={lift.still} alt="" draggable={false} /> : null}
            </div>,
            document.body,
          )
        : null}
    </Ctx.Provider>
  );
}

/** the page's bar API: + on a tile, Upload, the bar's own element and its drop, whether something is being brought over */
export function useBar() {
  const api = useApi();
  return {
    land: api.land,
    /** spread on the bar's element: it is where a drag lands, and files dropped on it are uploaded */
    barProps: { ref: api.setBar, ...api.drop.bind },
    /** Upload's picker: the files, uploaded, then each lands */
    addFiles: api.drop.addFiles,
    busy: api.landing + api.drop.busy,
    dragging: api.dragging !== null || api.filesOver,
    phone: api.phone,
  };
}

/** a bar block's place: registered while mounted (null = none now); true while a drag it takes is on */
export function useBarPlace(place: BarPlace | null): boolean {
  const api = useApi();
  const id = place?.id ?? null;
  useLayoutEffect(() => {
    if (place) api.places.current.set(place.id, place);
  });
  useEffect(() => {
    if (!id) return;
    const map = api.places.current;
    return () => void map.delete(id);
  }, [id, api.places]);
  const shape: ItemShape | null = api.dragging?.shape ?? (api.filesOver ? "picture" : null);
  return !!place && shape !== null && place.accepts(shape).ok;
}

/** a tile that drags into the bar: spread on it; `lifted` = it is the one being dragged (drawn at 30 %) */
export function useDragItem(item: BarItem | null, key: string, still: string | null) {
  const api = useApi();
  const latest = useRef({ item, still });
  useLayoutEffect(() => {
    latest.current = { item, still };
  });
  return {
    lifted: api.dragging?.key === key,
    props:
      item && !api.phone
        ? {
            onPointerDown: (e: RPointerEvent<HTMLElement>) => latest.current.item && api.begin(key, latest.current.item, latest.current.still, e),
            onClickCapture: (e: React.MouseEvent) => {
              if (!api.swallow()) return;
              e.preventDefault();
              e.stopPropagation();
            },
            onDragStart: (e: React.DragEvent) => e.preventDefault(),
          }
        : {},
  };
}

/** a place's "Drop it here" while a drag it takes is on */
export function DropHere({ on }: { on: boolean }) {
  if (!on) return null;
  return (
    <span className="src-here" aria-hidden>
      <span className="ic">{Icon.image(22)}</span>
      <b>Drop it here</b>
    </span>
  );
}
