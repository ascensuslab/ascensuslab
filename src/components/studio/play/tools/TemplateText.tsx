"use client";

// The helper's template box (Create · Studio slice 2 — handoff 4a): the template's text in full, editable for this run,
// with its slots as chips (ChipText): @1… the numbered inputs (the tile's thumb + its number), {{look}} her look (blue,
// "<name>'s look"; a click edits the words), {{note}} your note (yellow, its words or "+ your note"; a click writes it).
// Typing @ offers the numbered tiles. Also the template dialog's text (read-only look: same chips).

import { useMemo } from "react";
import { HELPER_TOKEN_RE } from "@/lib/studio/helper";
import ChipText, { type ChipGrammar, type ChipMenuItem } from "../composer/ChipText";
import { paintChip, thumbOfPic } from "../composer/TagPrompt";

export type NumberedPic = { n: string; url: string; kind: "image" | "video"; poster?: string };

export const tokenOf = (m: RegExpMatchArray): string => (m[1] ? `@${Number(m[1])}` : `{{${m[2]}}}`);

/** the helper's chips: a number with its tile's thumb, her look, your note */
export function helperGrammar(refs: readonly NumberedPic[], look: { name: string; words: string; thumb: string | null }, note: string): ChipGrammar {
  return {
    re: HELPER_TOKEN_RE,
    token: tokenOf,
    paint: (c, token) => {
      if (token === "{{look}}") return paintChip(c, `${look.name}'s look`, look.thumb, { look: true }, `Her look, as the model writes her in: “${look.words}” · click to change it`);
      if (token === "{{note}}") return paintChip(c, note.trim() || "+ your note", null, { note: true, empty: !note.trim() }, note.trim() ? "Your note · click to change it" : "Your note: the one thing you write · click to write it");
      const n = token.slice(1);
      const r = refs.find((x) => x.n === n);
      paintChip(c, n, r ? thumbOfPic(r) : null, { num: true, none: !r, vid: r?.kind === "video" }, r ? `Input ${n}: the tile in that place now` : `Input ${n}: no ticked tile has this number`);
    },
  };
}

export default function TemplateText({ value, onChange, refs, look, note, onLook, onNote, onAddPicture, short, onOpen }: {
  value: string;
  onChange: (v: string) => void;
  refs: readonly NumberedPic[];
  look: { name: string; words: string; thumb: string | null };
  note: string;
  onLook: () => void;
  onNote: () => void;
  onAddPicture: () => void;
  /** a few lines only (an answer shows under it); a click opens it */
  short: boolean;
  onOpen: () => void;
}) {
  const grammar = useMemo(() => helperGrammar(refs, look, note), [refs, look, note]);
  const items = useMemo<ChipMenuItem[]>(() => refs.map((r) => ({ token: `@${r.n}`, label: r.n, thumb: thumbOfPic(r), video: r.kind === "video" ? r.url : null })), [refs]);
  return (
    <ChipText
      value={value}
      onChange={onChange}
      grammar={grammar}
      paintKey={grammar}
      items={items}
      extra={{ label: "Add a picture", onPick: onAddPicture }}
      placeholder="Pick a template, or write what the model should do. @1 is the first picture, {{look}} her look, {{note}} your note."
      label="Template"
      className={`hb-ttext${short ? " short" : ""}`}
      onChipClick={(t) => (t === "{{look}}" ? onLook() : t === "{{note}}" ? onNote() : undefined)}
      onFocus={short ? onOpen : undefined}
    />
  );
}
