"use client";

// DM1 (2026-12-03 — Bartolic: "every piece of content that's visible should be draggable exactly like it is on Trending
// … it shows I have it in hand"; "if I drag the original content to the references, it should still reference that same
// piece of media from trending"): every picture and video the Output shows (a try on the stage, every step of an engine,
// the side by side, what a try was sent with) drags into the bar the way a Trending tile does — useBar's `useDragItem`:
// the lifted copy in hand, the places that take it lit, the bar's first place or the aimed one where it is let go.
//
// What it carries is the picture itself (StudioPic), with its identity: the Trending original it is (`origin`, OG1).
// That comes, in order, from the picture the caller hands over, from the pictures the try on show was sent with (its
// stamp — <MediaDrags pics>: the side by side's original is the reel the try was sent, so it lands as that same original),
// else from the file's own key (a Trending copy, lib/originals.ts originOfUrl). A generation made from it is then stamped
// with that original like a drag straight from Trending (the run route's params.originals).
//
// Only inside <MediaDrags> (the Output's side): the bar's own pictures keep their own handling (reorder, the tags). A
// picture inside a tile that drags itself (<DragTile>: Your tries) leaves the drag to the tile.

import { createContext, useContext, useMemo, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import type { StudioPic } from "@/lib/studio/play";
import type { BarItem } from "@/lib/studio/source";
import { originOfUrl } from "@/lib/originals";
import { displayStillOf } from "@/lib/poster";
import { thumbUrl } from "@/lib/thumb";
import { useDragItem } from "./useBar";

type Scope = { on: boolean; known: ReadonlyMap<string, StudioPic> };
const NONE: Scope = { on: false, known: new Map() };
const ScopeCtx = createContext<Scope>(NONE);
/** inside a tile that drags itself */
const InTile = createContext(false);

/** the Output's side: its pictures drag; `pics` = the pictures the try on show was sent with (their identity) */
export function MediaDrags({ pics, children }: { pics?: readonly StudioPic[] | null; children: ReactNode }) {
  const up = useContext(ScopeCtx);
  const scope = useMemo<Scope>(() => {
    if (!pics?.length) return { on: true, known: up.known };
    const known = new Map(up.known);
    for (const p of pics) known.set(p.url, p);
    return { on: true, known };
  }, [pics, up.known]);
  return <ScopeCtx.Provider value={scope}>{children}</ScopeCtx.Provider>;
}

/** a tile that drags itself (`on` false: it does not now): the pictures in it do not */
export function DragsItself({ on = true, children }: { on?: boolean; children: ReactNode }) {
  return <InTile.Provider value={on}>{children}</InTile.Provider>;
}

/** the picture a drag carries: the one handed over, else the one the try was sent with, else the file (its identity from
 *  its key). Pure. */
export function dragPicOf(url: string, kind: "image" | "video", known: ReadonlyMap<string, StudioPic>, pic?: StudioPic | null): StudioPic {
  const sent = known.get(url);
  const base: StudioPic = pic ?? sent ?? { url, kind, label: kind === "video" ? "Video" : "Picture", from: "Output" };
  const origin = base.origin ?? sent?.origin ?? originOfUrl(url) ?? undefined;
  return origin ? { ...base, origin } : base;
}

/** a video's controls take the bottom of it: a press there is the controls', not a drag */
const CONTROLS_PX = 48;

/** spread on a picture or video of the Output: it drags into the bar like a Trending tile (`lifted` while it is in hand) */
export function useMediaDrag(url: string | null | undefined, kind: "image" | "video", pic?: StudioPic | null) {
  const scope = useContext(ScopeCtx);
  const inTile = useContext(InTile);
  const item: BarItem | null = scope.on && !inTile && url ? { from: "pic", pic: dragPicOf(url, kind, scope.known, pic) } : null;
  const still = url ? (kind === "video" ? (pic?.poster ?? displayStillOf(url)) : thumbUrl(url, 400)) : null;
  const d = useDragItem(item, `media:${url ?? ""}`, still);
  const down = (d.props as { onPointerDown?: (e: RPointerEvent<HTMLElement>) => void }).onPointerDown;
  if (!down) return { lifted: false, props: {} };
  return {
    lifted: d.lifted,
    props: {
      ...d.props,
      "data-drags": "",
      ...(d.lifted ? { "data-lifted": "" } : {}),
      onPointerDown: (e: RPointerEvent<HTMLElement>) => {
        const el = e.currentTarget;
        if (el instanceof HTMLVideoElement && el.controls && e.clientY > el.getBoundingClientRect().bottom - CONTROLS_PX) return;
        down(e);
      },
    },
  };
}
