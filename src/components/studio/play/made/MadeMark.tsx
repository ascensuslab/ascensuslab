"use client";

// AM2 (2026-12-14): on a picture's tile, when the bar holds several photos — this one was already made for her: the ✦ and
// how many finished outputs; a click opens that photo's own "Made from this". Bottom left, where a tile has nothing else
// (its tag is top left, Remove top right, the use box or ↶ bottom right). A drag never starts from it.

import { Icon } from "@/components/blueprints/bits";
import { sourceKeyOf } from "@/lib/studio/alreadyMade";
import type { StudioPic } from "@/lib/studio/play";
import { useTileMark } from "./marks";
import "./made.css";

export default function MadeMark({ pic }: { pic: StudioPic }) {
  const mark = useTileMark(pic.off ? null : sourceKeyOf(pic));
  if (!mark) return null;
  return (
    <button
      type="button"
      className="am-mark"
      title={mark.title}
      aria-label={mark.title.replace(/\n/g, " · ")}
      data-am-mark={mark.outputs}
      draggable
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        mark.open();
      }}
    >
      {Icon.spark(10)}
      {mark.outputs}
    </button>
  );
}
