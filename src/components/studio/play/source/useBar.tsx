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
//   · the bar's element spreads `barProps` (files from the desktop dropped anywhere on it are uploaded, then land);
//   · AU1 (2026-12-12): a block that takes sounds says so with `useBarSounds(put)` (the plain model's pictures, on a model
//     with an audio input): audio files dropped on the bar are uploaded and handed to it; with none, they are refused.
// Landing: the first place that takes the item's shape (`firstPlace`), the item brought over to our storage as that
// place asked (./land.ts), then `place.put`. A refusal changes nothing and says why in the toast, in one sentence.
// CSW8: an aimed place (BarPlace.aimed — one of her three in Character swap's bar) takes only a drag let go over its tile
// (`data-bar-place`); while the drag is over it, it lights instead of the bar's first place. A reel landing where only
// pictures go opens the frame picker on it (../frame/FramePick.tsx; Cancel = nothing lands), as `pickFrame` does for a
// Frame tag in the bar.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { createPortal } from "react-dom";
import { firstPlace, shapeOf, type BarItem, type BarPlace, type ItemShape } from "@/lib/studio/source";
import { useMediaDrop, type MediaDrop } from "@/components/ui/useMediaDrop";
import { toast } from "@/components/ui/feedback";
import { Icon } from "@/components/blueprints/bits";
import { landOf, reelOfItem } from "./land";
import { warmTrending } from "@/lib/trending/bringOver";
import type { StudioPic } from "@/lib/studio/play";
import type { StudioSound } from "@/lib/studio/sounds";
import { FramePick, type FrameAsk } from "../frame/FramePick";

/** what is being dragged: the tile's key (it dims), its shape (which places light up) */
type Dragging = { key: string; shape: ItemShape } | null;

type BarApi = {
  dragging: Dragging;
  /** CSW8: the aimed place under the dragged tile (null = none) */
  aim: string | null;
  /** desktop files over the bar */
  filesOver: boolean;
  places: React.RefObject<Map<string, BarPlace>>;
  land: (item: BarItem, at?: string | null) => Promise<void>;
  landAll: (items: readonly BarItem[]) => Promise<void>;
  pickFrame: (reel: StudioPic, at: number, put: (frame: StudioPic) => void) => void;
  begin: (key: string, item: BarItem, still: string | null, e: RPointerEvent<HTMLElement>) => void;
  /** a click right after a drag is not a click */
  swallow: () => boolean;
  drop: MediaDrop;
  /** the bar's element (where a drag lands) */
  setBar: (el: HTMLElement | null) => void;
  /** TR2: items on their way, by the bar place they land in */
  incoming: Readonly<Record<string, number>>;
  phone: boolean;
  /** AU1: the block that takes the sounds dropped on the bar (null = none takes them) */
  setSounds: (taker: { put: (s: StudioSound[]) => void } | null) => void;
};
const Ctx = createContext<BarApi | null>(null);
const useApi = (): BarApi => {
  const api = useContext(Ctx);
  if (!api) throw new Error("useBar: no <BarProvider> above");
  return api;
};

/** DG4: an aimed tile's `data-bar-place` may name a spot inside its place ("describe-clothing#2"): the place is the part
 *  before "#", and its `put` gets the whole name */
const placeIdOf = (at: string): string => at.split("#")[0];
const placeAt = (map: Map<string, BarPlace>, at: string | null | undefined): BarPlace | undefined => (at ? (map.get(at) ?? map.get(placeIdOf(at))) : undefined);

/** a press moves this far before it is a drag */
const DRAG_PX = 5;
/** DM1: the lifted copy is at most this long on its longer side (a tile's size) */
const LIFT_MAX = 240;
/** the aimed place's tile under the pointer (CSW8) */
const aimAt = (x: number, y: number): string | null => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-bar-place]")?.dataset.barPlace ?? null;

export function BarProvider({ phone, children }: { phone: boolean; children: ReactNode }) {
  const places = useRef(new Map<string, BarPlace>());
  const bar = useRef<HTMLElement | null>(null);
  const [dragging, setDragging] = useState<Dragging>(null);
  const [aim, setAim] = useState<string | null>(null);
  const [lift, setLift] = useState<{ still: string | null; w: number; h: number } | null>(null);
  const liftEl = useRef<HTMLDivElement | null>(null);
  const justDragged = useRef(false);
  // TR2 (2026-12-02 — Bartolic: "Bringing it over" belongs where it is brought over): what is on its way, per place
  const [incoming, setIncoming] = useState<Record<string, number>>({});
  const bump = useCallback((id: string, d: number) => setIncoming((m) => ({ ...m, [id]: Math.max(0, (m[id] ?? 0) + d) })), []);
  const [framing, setFraming] = useState<FrameAsk | null>(null);
  const pickFrame = useCallback((reel: StudioPic, at: number, put: (frame: StudioPic) => void) => setFraming({ reel, at, again: true, put }), []);

  // (ST1: settles once it is in the bar, refused or failed — Put N in the bar lands one after the other)
  // `counted`: landAll counted this one in already, in that place (TR2)
  const land = useCallback((item: BarItem, at?: string | null, counted?: string): Promise<void> => {
    const aimed = placeAt(places.current, at);
    const took = aimed?.accepts(shapeOf(item));
    // DG2: not aimed at a place that takes it — a place that prefers the item (its accepts still decides), else the first
    const preferred = aimed && took?.ok ? undefined : [...places.current.values()].find((p) => p.prefers?.(item) && p.accepts(shapeOf(item)).ok);
    const took2 = preferred?.accepts(shapeOf(item));
    const pick = aimed && took?.ok ? { place: aimed, as: took.as } : preferred && took2?.ok ? { place: preferred, as: took2.as } : firstPlace([...places.current.values()], shapeOf(item));
    const settle = () => counted && bump(counted, -1);
    if (!pick.place) return (settle(), toast({ kind: "err", title: "Not put in the bar", detail: pick.why }), Promise.resolve());
    const place = pick.place;
    // a picture already on our storage, taken as it is, lands at once; the rest is brought over first
    if (item.from === "pic" && (pick.as === "as-is" || item.pic.kind === "image")) return (settle(), place.put(item.pic, aimed === place ? at : null), Promise.resolve());
    const on = counted ?? place.id;
    if (!counted) bump(on, 1);
    const done = () => bump(on, -1);
    // CSW8: a reel where only pictures go — the frame picker on it
    const put = (pic: StudioPic) => places.current.get(place.id)?.put(pic, aimed === place ? at : null);
    if (pick.as === "picture" && shapeOf(item) === "reel")
      return reelOfItem(item)
        .then((reel) => setFraming({ reel, at: 0, again: false, put }))
        .catch((e: unknown) => toast({ kind: "err", title: "Not put in the bar", detail: e instanceof Error ? e.message : String(e) }))
        .finally(done);
    return landOf(item, pick.as, place.maxSeconds)
      .then(put)
      .catch((e: unknown) => toast({ kind: "err", title: "Not put in the bar", detail: e instanceof Error ? e.message : String(e) }))
      .finally(done);
  }, [bump]);
  /** ST1: several at once (Trending's Select mode in the Studio), in their order, one after the other — all of them where
   *  the first lands in a place that takes several (`BarPlace.many`), else the first alone */
  const landAll = useCallback(
    async (items: readonly BarItem[]) => {
      if (!items.length) return;
      const first = firstPlace([...places.current.values()], shapeOf(items[0]));
      // HR1: reels where only pictures go are the frame picker's, which asks for one at a time: the first alone
      const framed = "as" in first && first.as === "picture" && shapeOf(items[0]) === "reel";
      // BK1: a place with room for some more takes that many
      const room = first.place?.many && !framed ? first.place.room?.() : undefined;
      const list = first.place && (!first.place.many || framed) ? items.slice(0, 1) : room ? items.slice(0, Math.max(0, room.left)) : items;
      if (room && !list.length) return void toast({ kind: "err", title: "Not put in the bar", detail: room.why });
      // TR1: the copies (and cuts) start together, a few at a time; the bar still lands them in order, each as its own
      // copy is ready (land → bringTrending's memo)
      const all = [...places.current.values()];
      void warmTrending(
        list.flatMap((it) => {
          if (it.from !== "trending") return [];
          const p = firstPlace(all, shapeOf(it));
          return p.place ? [{ t: it.t, maxSeconds: p.as === "as-is" ? p.place.maxSeconds : undefined }] : [];
        }),
      );
      // TR2: every one counted in at once (a waiting tile each in the place), then landed in order
      const into = first.place?.id;
      if (into) bump(into, list.length);
      for (const it of list) await land(it, null, into);
      if (list.length < items.length)
        toast(
          room
            ? { kind: "ok", title: `The first ${list.length} went in`, detail: room.why }
            : { kind: "ok", title: "The first one went in", detail: framed ? "Only pictures go there: pick a frame of this reel." : shapeOf(items[0]) === "reel" ? "This bar takes one reel there." : "This bar takes one picture there." },
        );
    },
    [land, bump],
  );

  // files from the desktop, anywhere on the bar (and Upload's picker): uploaded, then each lands; AU1: sounds, when a block
  // takes them, go to it
  const [sounds, setSounds] = useState<{ put: (s: StudioSound[]) => void } | null>(null);
  const drop = useMediaDrop({ accept: "media", onPics: (ps) => ps.forEach((pic) => land({ from: "pic", pic })), onSounds: sounds?.put ?? null });

  const begin = useCallback(
    (key: string, item: BarItem, still: string | null, e: RPointerEvent<HTMLElement>) => {
      if (phone || e.button !== 0 || e.pointerType === "touch") return;
      // a DragTile's wrapper is `display: contents` (no box of its own: a 0 × 0 rect, so the lifted copy was invisible, 12-11):
      // the tile inside it is what is held
      const el = e.currentTarget;
      const own = el.getBoundingClientRect();
      const r = own.width || own.height ? own : (el.firstElementChild?.getBoundingClientRect() ?? own);
      const x0 = e.clientX;
      const y0 = e.clientY;
      // where in the tile it was held, kept while it moves
      // DM1: a big picture (the Output's stage) is lifted at a tile's size, held at the same place in it
      const k = Math.min(1, LIFT_MAX / Math.max(r.width, r.height, 1));
      const dx = (x0 - r.left) * k;
      const dy = (y0 - r.top) * k;
      let live = false;
      const place = (x: number, y: number) => {
        if (liftEl.current) liftEl.current.style.transform = `translate(${x - dx}px, ${y - dy}px) rotate(-4deg)`;
      };
      const move = (ev: PointerEvent) => {
        if (!live) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_PX) return;
          live = true;
          setDragging({ key, shape: shapeOf(item) });
          setLift({ still, w: r.width * k, h: r.height * k });
          document.body.classList.add("src-grabbing");
        }
        place(ev.clientX, ev.clientY);
        setAim(aimAt(ev.clientX, ev.clientY));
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
        setAim(null);
        document.body.classList.remove("src-grabbing");
        const b = bar.current?.getBoundingClientRect();
        if (!ev) return;
        const at = aimAt(ev.clientX, ev.clientY);
        // IR1: an aimed place lands wherever it is on the page (a try's inputs, outside the bar); the rest only on the bar
        if (placeAt(places.current, at)?.aimed) land(item, at);
        else if (b && ev.clientX >= b.left && ev.clientX <= b.right && ev.clientY >= b.top && ev.clientY <= b.bottom) land(item, at);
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
    () => ({ dragging, aim, filesOver: drop.over, places, land, landAll, pickFrame, begin, swallow: () => justDragged.current, drop, setBar, incoming, phone, setSounds }),
    [dragging, aim, drop, land, landAll, pickFrame, begin, setBar, incoming, phone],
  );
  return (
    <Ctx.Provider value={api}>
      {children}
      {framing ? <FramePick key={`${framing.reel.url}@${framing.at}`} ask={framing} onClose={() => setFraming(null)} /> : null}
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
    /** ST1: several, in order (all where the place takes several, else the first) */
    landAll: api.landAll,
    /** CSW8: the frame picker on a reel (a Frame tag's: the frame picked replaces its picture) */
    pickFrame: api.pickFrame,
    /** spread on the bar's element: it is where a drag lands, and files dropped on it are uploaded */
    barProps: { ref: api.setBar, ...api.drop.bind },
    /** Upload's picker: the files, uploaded, then each lands */
    addFiles: api.drop.addFiles,
    /** something brought over that its place does not show (TR2: BarPlace.showsIncoming), or files uploading */
    busy: api.drop.busy + Object.entries(api.incoming).reduce((n, [id, k]) => n + (api.places.current.get(id)?.showsIncoming ? 0 : k), 0),
    dragging: api.dragging !== null || api.filesOver,
    phone: api.phone,
  };
}

/** TR2: how many are on their way into this bar place (its waiting tiles) */
export function useIncoming(id: string | null): number {
  const api = useApi();
  return id ? (api.incoming[id] ?? 0) : 0;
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
  if (!place || shape === null || !place.accepts(shape).ok) return false;
  // CSW8: an aimed place lights while the drag is over its tile; the others step back then
  const aimed = placeAt(api.places.current, api.aim);
  const onAimed = !!aimed?.aimed && aimed.accepts(shape).ok;
  return place.aimed ? aimed === place && onAimed : !onAimed;
}

/** AU1: this block takes the sounds dropped on the bar while `put` is given (null = it takes none now); the newest `put`
 *  is called */
export function useBarSounds(put: ((s: StudioSound[]) => void) | null): void {
  const { setSounds } = useApi();
  const latest = useRef(put);
  useLayoutEffect(() => {
    latest.current = put;
  });
  const on = !!put;
  useEffect(() => {
    if (!on) return;
    setSounds({ put: (s) => latest.current?.(s) });
    return () => setSounds(null);
  }, [on, setSounds]);
}

/** DG4: the aimed spot under the dragged tile, whole ("describe-clothing#2"; null = none) */
export function useBarAim(): string | null {
  return useApi().aim;
}

/** a tile that drags into the bar: spread on it; `lifted` = it is the one being dragged (drawn at 30 %). DM1: outside a
 *  <BarProvider> (a page without the bar) it drags nothing */
export function useDragItem(item: BarItem | null, key: string, still: string | null) {
  const api = useContext(Ctx);
  const latest = useRef({ item, still });
  useLayoutEffect(() => {
    latest.current = { item, still };
  });
  return {
    lifted: !!api && api.dragging?.key === key,
    props:
      api && item && !api.phone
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
