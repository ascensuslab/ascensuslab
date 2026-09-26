"use client";

// The photo stack (REDESIGN_2026-09 §4 · Studio Photo Stack): the clip card (150×266,
// radius 18, −2°) with the character card(s) fanned on top and a dashed "+ person" card
// beside them (max 3 people). Positions come from the prototype:
//   solo  {x:128, y:40, r:3}  150×200
//   duo   {134, 6, 4} and {200, 112, −3}  112×150
//   three = duo + {60, 118, 2}  112×150 (y 150 in the contract overflowed the bar)
//   add card at {286, 44} (solo) / {258, 10} (duo, three)
// A hovered or pinned card lifts (translateY(−8px) scale(1.04), rotation 0).
// Pure and props-driven: the parent owns hover / pin / drop behaviour.

import type { DragEventHandler, MouseEventHandler, ReactNode } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export type StackPos = { x: number; y: number; r: number; w: number; h: number };

/** The prototype's positions for 1–3 people, the add card and the stack's width. */
export function stackLayout(people: number): { cards: StackPos[]; add: { x: number; y: number }; width: number } {
  if (people <= 1) return { cards: [{ x: 128, y: 40, r: 3, w: 150, h: 200 }], add: { x: 286, y: 44 }, width: 336 };
  const duo: StackPos[] = [
    { x: 134, y: 6, r: 4, w: 112, h: 150 },
    { x: 200, y: 112, r: -3, w: 112, h: 150 },
  ];
  if (people === 2) return { cards: duo, add: { x: 258, y: 10 }, width: 318 };
  // the third card: the contract's y 150 pushed it 32 px below the bar (R0 flag) — y 118 ends at
  // the stack's 268 px (R1)
  return { cards: [...duo, { x: 60, y: 118, r: 2, w: 112, h: 150 }], add: { x: 258, y: 10 }, width: 318 };
}

type Hover = {
  onClick?: MouseEventHandler<HTMLElement>;
  onMouseEnter?: MouseEventHandler<HTMLElement>;
  onMouseLeave?: MouseEventHandler<HTMLElement>;
};

export type ClipCardProps = Hover & {
  /** the clip (its first frame shows; never autoplays) — null = the empty drop card */
  url: string | null;
  /** a still to show instead of the video's first frame */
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
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(poster, 400)} alt="" onError={thumbFallback} />
      ) : (
        <video src={`${url}#t=0.5`} preload="metadata" muted playsInline />
      )}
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

export type PersonCardProps = Hover & {
  name: string;
  avatar?: string | null;
  /** "Replaces" (solo) / "Person 1"… / "Replaces · every clip" (Bulk) */
  role: string;
  pos: StackPos;
  z?: number;
  /** hovered or pinned: the card lifts */
  lifted?: boolean;
  /** (additive, R1) a click on the name ▾ (e.g. the character picker) — the card's own click is not fired */
  onName?: () => void;
  /** (additive, R1) an ✕ shown on hover that removes the person */
  onRemove?: () => void;
};

export function PersonCard({ name, avatar, role, pos, z = 2, lifted, onName, onRemove, ...hover }: PersonCardProps) {
  return (
    <div
      className={`st-person${avatar ? "" : " noface"}`}
      role="button"
      tabIndex={0}
      style={{
        left: pos.x,
        top: pos.y,
        width: pos.w,
        height: pos.h,
        zIndex: lifted ? 4 : z,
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

/** Clip + people + the add card, positioned for 1–3 people. */
export function StackLayout({ clip, people, max = 3, onAddPerson }: {
  clip: ReactNode;
  people: StackPerson[];
  max?: number;
  onAddPerson?: () => void;
}) {
  const L = stackLayout(Math.max(1, people.length));
  return (
    <div className="st-stack" style={{ width: L.width }}>
      {onAddPerson && people.length < max && (
        <button
          type="button"
          className="st-dash st-addp"
          style={{ left: L.add.x, top: L.add.y }}
          title="Add person"
          onClick={onAddPerson}
        >
          + person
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
