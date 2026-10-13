"use client";

// The Search palette (slice U0 drew the frame, 2026-10-12; slice A2 filled it, 2026-10-13 — round 7 CHANGES §2 "Search ·
// ⌘K", Search.dc.html; D14: search and jump only, the chat lives in the Agent tab). A Spotlight-style box over a light
// scrim. Opened by the strip's field, by ⌘K / Ctrl-K, and by openSearch(prefill) from any screen (the lightbox's "Ask the
// agent"); Strip.tsx owns the open state. Esc and a click on the scrim close it.
//   - The input (autofocused; a prefill arrives selected), "esc".
//   - The results (src/components/search/SearchViews.tsx): the groups in their fixed order, one selected row (typing
//     resets it to the first; ↑ / ↓ move — no wrap, the caret stays; hover moves it), ↵ opens the selected thing (and
//     remembers it in Recent), "Show more" past 8. The empty state: Recent + suggestions, the first selected.
//   - The Ask row, always last, outside the scrolling list: its chip names what it will send (the selected row's
//     words, or the typed text when the Ask row itself is selected). ⌘↵ or a click: the text is copied and the Agent
//     tab opens with it as ?ask= (release 1 — A3's composer reads it later).
//   - The footer: ↑↓ move · ↵ open · ⌘↵ ask the agent · Search and jump only · the chat lives in the Agent tab.
// Rendered OUTSIDE the strip's header (a sibling of it): a popup never sits inside an element with its own backdrop
// blur (round 7 CLAUDE.md "Rules added"). PaletteView is the pure markup (the shell golden renders it). Its sheet,
// src/components/search/search.css, loads in (app)/layout.tsx (tsx loads no CSS — the goldens import this file).

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AskRow, PaletteFoot, PaletteResults } from "@/components/search/SearchViews";
import { askHrefOf, copyText, rememberRecent, useSearch } from "@/components/search/useSearch";
import { SEARCH_COPY, deskChip, isGroupKey, moveSel, stopsOf, type SearchGroup } from "@/lib/search/model";

/** The palette's strings (CHANGES §2 "Copy"). */
export const PALETTE_COPY = {
  dialog: SEARCH_COPY.dialog,
  placeholder: SEARCH_COPY.placeholder,
  inputLabel: SEARCH_COPY.inputLabel,
  esc: SEARCH_COPY.esc,
  note: SEARCH_COPY.foot.note,
} as const;

export function SearchIcon({ size, stroke }: { size: number; stroke: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

export type PaletteViewProps = {
  q: string;
  groups: readonly SearchGroup[];
  sel: number;
  now: number;
  settled: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  resRef?: React.Ref<HTMLDivElement>;
  onQuery?: (q: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onHover?: (i: number) => void;
  onOpen?: (i: number) => void;
  onAsk?: () => void;
  onClose?: () => void;
};

/** The palette's markup, pure (no hooks) — Palette wires it; the shell golden renders it. */
export function PaletteView({ q, groups, sel, now, settled, inputRef, resRef, onQuery, onKeyDown, onHover, onOpen, onAsk, onClose }: PaletteViewProps) {
  const stops = stopsOf(groups);
  const askAt = stops.length - 1;
  const cur = stops[Math.min(sel, askAt)];
  const chip = deskChip(cur?.type === "row" ? cur.row : null, q);
  return (
    <>
      {/* closes on click, not mousedown: a mousedown close let the same click fall through to the tile under it */}
      <div className="hl-scrim" onClick={onClose} data-testid="palette-scrim" />
      <div className="hl-pal hl-pop" role="dialog" aria-modal="true" aria-label={PALETTE_COPY.dialog}>
        <div className="in">
          <SearchIcon size={18} stroke={2} />
          <input
            ref={inputRef}
            type="text"
            aria-label={PALETTE_COPY.inputLabel}
            placeholder={PALETTE_COPY.placeholder}
            autoComplete="off"
            spellCheck={false}
            value={q}
            onChange={(e) => onQuery?.(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <span className="mono">{PALETTE_COPY.esc}</span>
        </div>
        {/* the list scrolls inside (max 520 px); the page never does */}
        <div className="res" ref={resRef}>
          <PaletteResults q={q} groups={groups} sel={sel} now={now} settled={settled} onHover={onHover} onOpen={onOpen} />
        </div>
        <AskRow chip={chip} selected={sel >= askAt} href={askHrefOf(chip?.text ?? "")} onHover={() => onHover?.(askAt)} onAsk={onAsk} />
        <PaletteFoot />
      </div>
    </>
  );
}

export default function Palette({ onClose, initial = "" }: { onClose: () => void; initial?: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [sel, setSel] = useState(0);
  const { groups, settled, more } = useSearch(q);
  const stops = useMemo(() => stopsOf(groups), [groups]);
  const askAt = stops.length - 1;
  const at = Math.min(sel, askAt);
  const input = useRef<HTMLInputElement>(null);
  const res = useRef<HTMLDivElement>(null);
  // the clock the right column reads (the palette is short-lived: the time it opened)
  const [now] = useState(() => Date.now());

  useEffect(() => {
    input.current?.focus();
    if (initial) input.current?.select();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, initial]);

  // the selected row stays in view inside the list
  useEffect(() => {
    res.current?.querySelector(".row.sel")?.scrollIntoView({ block: "nearest" });
  }, [at, groups]);

  const go = (href: string) => {
    router.push(href);
    onClose();
  };
  const ask = () => {
    const cur = stops[at];
    const text = cur?.type === "row" ? cur.row.chip : q.trim();
    if (text) copyText(text);
    go(askHrefOf(text));
  };
  const open = (i: number) => {
    const s = stops[i];
    if (!s) return;
    if (s.type === "ask") return ask();
    if (s.type === "more") {
      if (isGroupKey(s.group)) more(s.group);
      return;
    }
    rememberRecent(s.row);
    go(s.row.href);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); // the caret stays where it is
      setSel(moveSel(at, e.key === "ArrowDown" ? 1 : -1, stops.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) ask();
      else open(at);
    }
  };

  return (
    <PaletteView
      q={q}
      groups={groups}
      sel={at}
      now={now}
      settled={settled}
      inputRef={input}
      resRef={res}
      onQuery={(v) => {
        setQ(v);
        setSel(0); // typing resets the selection to the first row
      }}
      onKeyDown={onKeyDown}
      onHover={setSel}
      onOpen={open}
      onAsk={ask}
      onClose={onClose}
    />
  );
}
