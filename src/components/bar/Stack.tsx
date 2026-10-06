"use client";

// The photo stack (REDESIGN_2026-09 §4 · Studio Photo Stack; round 2 "4b", 2026-09-26): the clip
// card (118×206, radius 16, −2°) with the character card(s) fanned on top and a dashed "+ person"
// card beside them (max 3 people). Positions from the 4b prototype (stack 262 wide, 208 tall):
//   solo  {x:104, y:40, r:3}  120×166 · add card 48×60 at {210, 0}
//   duo   {104, 0, 4} and {152, 76, −3}  100×134 · add card 44×54 at {214, 0}
//   three = duo + {46, 72, 2}  100×134 (not drawn by the designer; ends inside the 208 px)
// A hovered or pinned card lifts (translateY(−8px) scale(1.04), rotation 0). With 2+ people the
// SELECTED card (whose outfit the bar's Outfit slot shows) has a 3 px --select border and sits on
// top of the fan. Pure and props-driven: the parent owns hover / pin / selection / drop behaviour.
// Studio › Image (2026-09-29): PhotoCard = the same card for a still picture (the canvas photo —
// "Canvas", an <img>, never a video probe); StackLayout takes a `width` (Image's left column is 250).
// INSTANT (2026-10-06, docs/INSTANT.md): the clip card shows the clip's poster still (VideoStill — `poster`, else
// the clip's `.poster.jpg`; a blob: preview of a file being added is its own first frame), never the mp4.

import type { DragEventHandler, MouseEventHandler, ReactNode } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";

export type StackPos = { x: number; y: number; r: number; w: number; h: number };

/** The prototype's positions for 1–3 people, the add card and the stack's width. */
function stackLayout(people: number): { cards: StackPos[]; add: { x: number; y: number; w: number; h: number }; width: number } {
  if (people <= 1) return { cards: [{ x: 104, y: 40, r: 3, w: 120, h: 166 }], add: { x: 210, y: 0, w: 48, h: 60 }, width: 262 };
  const duo: StackPos[] = [
    { x: 104, y: 0, r: 4, w: 100, h: 134 },
    { x: 152, y: 76, r: -3, w: 100, h: 134 },
  ];
  const add = { x: 214, y: 0, w: 44, h: 54 };
  if (people === 2) return { cards: duo, add, width: 262 };
  return { cards: [...duo, { x: 46, y: 72, r: 2, w: 100, h: 134 }], add, width: 262 };
}

type Hover = {
  onClick?: MouseEventHandler<HTMLElement>;
  onMouseEnter?: MouseEventHandler<HTMLElement>;
  onMouseLeave?: MouseEventHandler<HTMLElement>;
};

export type ClipCardProps = Hover & {
  /** the clip (its first frame shows; never autoplays) — null = the empty drop card */
  url: string | null;
  /** a still to show instead of the clip's own poster (default: its `.poster.jpg`, src/lib/poster.ts) */
  poster?: string | null;
  /** "▶ 0:09 · IMG_3649" */
  label?: string;
  onRemove?: () => void;
  /** a file dragged over the card */
  over?: boolean;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDragLeave?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
  /** the empty card's words */
  emptyTitle?: ReactNode;
  emptySub?: ReactNode;
  /** (additive, R1) the card is working — shimmers with this word ("trimming", "uploading") */
  busy?: ReactNode;
};

export function ClipCard({ url, poster, label, onRemove, over, onDragOver, onDragLeave, onDrop, emptyTitle, emptySub, busy, ...hover }: ClipCardProps) {
  const drop = { onDragOver, onDragLeave, onDrop };
  if (!url) {
    return (
      <div className={`st-clip empty${over ? " over" : ""}`} role="button" tabIndex={0} {...hover} {...drop}>
        <b>{emptyTitle ?? "+ Add the clip"}</b>
        <span>{emptySub ?? "drop a video here"}</span>
      </div>
    );
  }
  return (
    <div className={`st-clip${over ? " over" : ""}`} role="button" tabIndex={0} {...hover} {...drop}>
      <VideoStill src={url} poster={poster} hoverPlay={false} />
      <div className="grad" />
      {busy != null && (
        <>
          <span className="st-shimmer" />
          <span className="st-badge" style={{ left: 10, top: 34 }}>{busy}</span>
        </>
      )}
      <span className="k">Clip</span>
      {onRemove && (
        <button
          type="button"
          className="st-x"
          style={{ right: 8, top: 8 }}
          title="Remove the clip"
          aria-label="Remove the clip"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ✕
        </button>
      )}
      {label && <span className="lb">{label}</span>}
    </div>
  );
}

export type PhotoCardProps = Hover & {
  /** the picture (a blob: preview or our storage URL) — null = the empty drop card */
  src: string | null;
  /** the tag top-left (default "Canvas") */
  tag?: string;
  /** "PNG · 1080×1920" — bottom, mono */
  label?: string;
  /** the card's tooltip (e.g. the file name) */
  title?: string;
  onRemove?: () => void;
  removeTitle?: string;
  /** a file dragged over the card */
  over?: boolean;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDragLeave?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
  /** the empty card's words */
  emptyTitle?: ReactNode;
  emptySub?: ReactNode;
  /** the card is working — shimmers with this word ("uploading") */
  busy?: ReactNode;
};

/** The clip card's twin for a still picture (118×206, radius 16, −2° — `.st-clip`). */
export function PhotoCard({ src, tag = "Canvas", label, title, onRemove, removeTitle, over, onDragOver, onDragLeave, onDrop, emptyTitle, emptySub, busy, ...hover }: PhotoCardProps) {
  const drop = { onDragOver, onDragLeave, onDrop };
  if (!src) {
    return (
      <div className={`st-clip empty st-photo${over ? " over" : ""}`} role="button" tabIndex={0} title={title} {...hover} {...drop}>
        {emptyTitle}
        {emptySub}
      </div>
    );
  }
  return (
    <div className={`st-clip st-photo${over ? " over" : ""}`} role="button" tabIndex={0} title={title} {...hover} {...drop}>
      {/* a blob: preview passes thumbUrl untouched; our storage gets the 400 px preview */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumbUrl(src, 400)} alt="" onError={thumbFallback} draggable={false} />
      <div className="grad" />
      {busy != null && (
        <>
          <span className="st-shimmer" />
          <span className="st-badge" style={{ left: 10, top: 34 }}>{busy}</span>
        </>
      )}
      <span className="k">{tag}</span>
      {onRemove && (
        <button
          type="button"
          className="st-x"
          style={{ right: 8, top: 8 }}
          title={removeTitle ?? "Remove"}
          aria-label={removeTitle ?? "Remove"}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ✕
        </button>
      )}
      {label && <span className="lb">{label}</span>}
    </div>
  );
}

type PersonCardProps = Hover & {
  name: string;
  avatar?: string | null;
  /** "Replaces" (solo) / "Person 1"… / "Replaces · every clip" (Bulk) */
  role: string;
  pos: StackPos;
  z?: number;
  /** hovered or pinned: the card lifts */
  lifted?: boolean;
  /** (round 2) 2+ people: the person the Outfit slot shows — 3 px --select border, on top */
  selected?: boolean;
  /** (additive, R1) a click on the name ▾ (e.g. the character picker) — the card's own click is not fired */
  onName?: () => void;
  /** (additive, R1) an ✕ shown on hover that removes the person */
  onRemove?: () => void;
};

function PersonCard({ name, avatar, role, pos, z = 2, lifted, selected, onName, onRemove, ...hover }: PersonCardProps) {
  return (
    <div
      className={`st-person${avatar ? "" : " noface"}${selected ? " sel" : ""}`}
      aria-pressed={selected}
      role="button"
      tabIndex={0}
      style={{
        left: pos.x,
        top: pos.y,
        width: pos.w,
        height: pos.h,
        zIndex: lifted ? 6 : selected ? 5 : z,
        transform: lifted ? "rotate(0deg) translateY(-8px) scale(1.04)" : `rotate(${pos.r}deg)`,
      }}
      {...hover}
    >
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(avatar, 400)} alt="" onError={thumbFallback} draggable={false} />
      ) : (
        <span className="ph">{name.trim().charAt(0).toUpperCase() || "?"}</span>
      )}
      <div className="grad" />
      <span className="role">{role}</span>
      {onRemove && (
        <button
          type="button"
          className="st-x sm st-person-x"
          title={`Remove ${name}`}
          aria-label={`Remove ${name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ✕
        </button>
      )}
      <span
        className="nm"
        role={onName ? "button" : undefined}
        title={onName ? "Pick a character" : undefined}
        onClick={
          onName
            ? (e) => {
                e.stopPropagation();
                onName();
              }
            : undefined
        }
      >
        {name} <i>▾</i>
      </span>
    </div>
  );
}

export type StackPerson = Omit<PersonCardProps, "pos" | "z">;

/** Clip + people + the add card, positioned for 1–3 people. `width` overrides the stack's own
 *  (Image: 250 — one person, no add card). */
export function StackLayout({ clip, people, max = 3, onAddPerson, width }: {
  clip: ReactNode;
  people: StackPerson[];
  max?: number;
  onAddPerson?: () => void;
  width?: number;
}) {
  const L = stackLayout(Math.max(1, people.length));
  return (
    <div className="st-stack" style={{ width: width ?? L.width }}>
      {onAddPerson && people.length < max && (
        <button
          type="button"
          className="st-dash st-addp"
          style={{ left: L.add.x, top: L.add.y, width: L.add.w, height: L.add.h }}
          title="Add person"
          onClick={onAddPerson}
        >
          {people.length <= 1 ? "+ person" : "+"}
          <span className="num">
            {Math.max(1, people.length)}/{max}
          </span>
        </button>
      )}
      {clip}
      {people.map((p, i) => (
        <PersonCard key={`${p.name}-${i}`} {...p} pos={L.cards[i] ?? L.cards[L.cards.length - 1]} z={2 + i} />
      ))}
    </div>
  );
}
