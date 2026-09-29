"use client";

// One wardrobe group of the generation bar — Outfit OR Background, the same UX for both (R6).
// Round 2 ("4b", 2026-09-26 — CHANGES.md §4/§5): the group is the pick only, no sideways row:
//   head — the title (13/700) + a 22 px round folder button ("Open finder") → the Wardrobe
//          finder on this kind; Bulk adds its scope line under it ("every clip" / "for c-002");
//   slot — 9:16-ish, fills the group's height (≈ 102×180), radius 12. Picked = the picture
//          (cover) + ✕, a scrim badge bottom-left (the `@ImageN` token with one person, Bulk's
//          "★ Aria’s default" / "batch’s"); empty = dashed on --surface-2, "Use the clip’s outfit"
//          / "Keep the clip’s background" 11/600 + "+ pick". A click on the slot opens the finder.
//          A picture dropped on the slot is uploaded (the parent's onDropFile) — upload otherwise
//          lives in the finder.
// Outfits with 2+ people: ONE slot shows the selected person's outfit; the avatar pill bottom-left
// (20 px avatar, 1.5 px white ring, first name) says whose, and a click on it moves to the next
// person. Pure and props-driven (the parent owns the finder, the hover peek and the uploads).

import { useState, type DragEvent, type ReactNode } from "react";
import type { WardrobeItem } from "@/lib/wardrobe";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

type WardrobeRowKind = "outfit" | "background";
/** The picture fields the bar needs (a WardrobeItem fits). */
export type WardrobePic = Pick<WardrobeItem, "id" | "url" | "name" | "folder">;

export type WardrobeRowProps = {
  kind: WardrobeRowKind;
  /** "Outfit" / "Background" by default */
  title?: string;
  /** the picked picture (null = the clip's own) */
  slot: WardrobePic | null;
  /** the finder on this kind (slot click and the folder button) */
  onOpen: () => void;
  onClear: () => void;
  /** a scrim badge bottom-left of a picked slot (hidden while the who pill shows) */
  badge?: string;
  /** outfits, 2+ people: whose outfit the slot shows — the avatar pill */
  who?: { name: string; avatar?: string | null };
  /** a click on the pill: the next person */
  onWho?: () => void;
  /** the empty card's words (default: "Use the clip’s outfit" / "Keep the clip’s background") */
  noneLabel?: ReactNode;
  /** the empty card's second line (default "+ pick"; Bulk's mixed selection: "pick to set all") */
  noneSub?: ReactNode;
  /** Bulk: what the slot edits, under the heading */
  scope?: string;
  /** Bulk: the scope line reads as a selection (--text) */
  scopeSel?: boolean;
  /** Bulk: a line under the slot ("3 clips use their own", the "Batch’s" link) */
  foot?: ReactNode;
  /** Bulk: the picture is the batch's (55 %) */
  inherited?: boolean;
  /** the slot hovered (true + the element) / left (false) — the parent peeks it */
  onHover?: (hovering: boolean, el?: HTMLElement | null) => void;
  /** a picture file dropped on the slot */
  onDropFile?: (file: File) => void;
};

const NONE: Record<WardrobeRowKind, string> = { outfit: "Use the clip’s outfit", background: "Keep the clip’s background" };
const TITLE: Record<WardrobeRowKind, string> = { outfit: "Outfit", background: "Background" };

/** The 12 px folder of the "Open finder" button (also Studio › Image's "Open wardrobe"). */
export function FolderIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  );
}

const firstName = (name: string) => name.trim().split(/[\s/]+/)[0] || name; // "Elena/Valentine" → "Elena" (Fable, 2026-09-26)

export default function WardrobeRow({
  kind,
  title,
  slot,
  onOpen,
  onClear,
  badge,
  who,
  onWho,
  noneLabel,
  noneSub,
  scope,
  scopeSel,
  foot,
  inherited,
  onHover,
  onDropFile,
}: WardrobeRowProps) {
  const [over, setOver] = useState(false);
  const noun = kind === "outfit" ? "outfit" : "background";
  const name = title ?? TITLE[kind];
  const drop = (e: DragEvent) => {
    if (!onDropFile) return;
    e.preventDefault();
    setOver(false);
    const f = Array.from(e.dataTransfer.files ?? []).find((x) => x.type.startsWith("image/"));
    if (f) onDropFile(f);
  };
  return (
    <div className={`st-wrow ${kind}`}>
      <div className="st-wrow-head">
        <span className="st-h">{name}</span>
        <button type="button" className="st-fold" title="Open finder" aria-label={`Open finder · ${name.toLowerCase()}`} onClick={onOpen}>
          <FolderIcon />
        </button>
      </div>
      {scope !== undefined && (
        <span className={`st-bslot-scope${scopeSel ? " on" : ""}`} title={scope}>
          {scope}
        </span>
      )}
      <div
        className={`st-wrow-slot${slot ? " on" : ""}${inherited ? " inh" : ""}${over ? " over" : ""}`}
        role="button"
        tabIndex={0}
        title={slot ? `${slot.name ?? slot.folder ?? noun} — click to change` : `Pick ${kind === "outfit" ? "an outfit" : "a background"}`}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
        onMouseEnter={(e) => onHover?.(true, e.currentTarget)}
        onMouseLeave={() => onHover?.(false)}
        onDragOver={
          onDropFile
            ? (e) => {
                if (e.dataTransfer.types.includes("Files")) {
                  e.preventDefault();
                  if (!over) setOver(true);
                }
              }
            : undefined
        }
        onDragLeave={onDropFile ? () => setOver(false) : undefined}
        onDrop={onDropFile ? drop : undefined}
      >
        {slot ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(slot.url, 400)} alt={slot.name ?? ""} onError={thumbFallback} draggable={false} />
            <button
              type="button"
              className="st-x sm"
              title={`Remove the ${noun}`}
              aria-label={`Remove the ${noun}`}
              onClick={(e) => {
                e.stopPropagation();
                onHover?.(false);
                onClear();
              }}
            >
              ✕
            </button>
            {badge && !who && <span className={`st-wrow-badge${badge.startsWith("@") ? " num" : ""}`}>{badge}</span>}
          </>
        ) : (
          <div className="none">
            <b>{noneLabel ?? NONE[kind]}</b>
            <span>{noneSub ?? "+ pick"}</span>
          </div>
        )}
        {who && (
          <button
            type="button"
            className="st-wrow-who"
            title="Whose outfit · click to switch"
            aria-label={`Outfit for ${who.name} · click to switch`}
            onClick={(e) => {
              e.stopPropagation();
              onWho?.();
            }}
          >
            {who.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(who.avatar, 64)} alt="" onError={thumbFallback} />
            ) : (
              <i>{who.name.trim().charAt(0).toUpperCase() || "?"}</i>
            )}
            <span>{firstName(who.name)}</span>
          </button>
        )}
      </div>
      {foot}
    </div>
  );
}
