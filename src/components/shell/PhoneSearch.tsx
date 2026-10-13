"use client";

// Search on the phone (U0 drew the frame, 2026-10-12; A2 filled it, 2026-10-13 — design/handoff-phone-2026-10-12/
// CHANGES.md §2 "Search", P-Search.dc.html): a full screen, not a box over a scrim (no strip, no tab bar — it covers
// both). The 60 px top bar (the glass on a child span, gap 6, padding 0 6px 0 12px) with the field (44 tall, radius 6,
// --m-glass-3, the magnifier 17, the input 16/500 so iOS does not zoom, the Clear × while it holds text) and "Cancel";
// the results below (scrolls, no fill — on the ambient + veil, drawn again inside this layer so the page never shows
// through): the same groups as the palette (src/components/search/SearchViews.tsx PhoneResults) as two-line rows of at
// least 60 px with stills at their real shapes, no selected row (tap to open), "Show more" past 8, the no-match line,
// and the Ask row as the last row of the list (its chip = the typed text, mono when it is an id).
// Cancel returns to where Search was opened (the phone package's open point 7): Search is a layer over the current
// screen, so closing it IS returning. Esc closes too. The input is focused on open (the package's open item).

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAmbientSrc } from "@/components/shell/Ambient";
import { PALETTE_COPY, SearchIcon } from "@/components/shell/Palette";
import { PhoneResults } from "@/components/search/SearchViews";
import { askHrefOf, copyText, rememberRecent, useSearch } from "@/components/search/useSearch";
import { SEARCH_COPY, isGroupKey, phoneChip, type SearchGroup, type SearchRow } from "@/lib/search/model";

/** The phone's Search strings (CHANGES §2 "Copy"). */
export const PHONE_SEARCH_COPY = {
  placeholder: SEARCH_COPY.phonePlaceholder,
  inputLabel: PALETTE_COPY.inputLabel,
  cancel: "Cancel",
  clear: "Clear",
  results: "Results",
} as const;

export function PhoneSearchView({ query, onQuery, onCancel, ambient, inputRef, groups = [], now = 0, settled = true, onOpen, onMore, onAsk }: {
  query: string;
  onQuery?: (q: string) => void;
  onCancel?: () => void;
  ambient: string | null;
  inputRef?: React.Ref<HTMLInputElement>;
  groups?: readonly SearchGroup[];
  now?: number;
  settled?: boolean;
  onOpen?: (row: SearchRow) => void;
  onMore?: (group: SearchGroup) => void;
  onAsk?: () => void;
}) {
  const chip = phoneChip(query);
  return (
    <div className="hl-psearch" role="dialog" aria-modal="true" aria-label={PALETTE_COPY.dialog}>
      {ambient && (
        <>
          <div className="hl-amb" aria-hidden style={{ backgroundImage: `url(${JSON.stringify(ambient)})` }} />
          <div className="hl-veil" aria-hidden />
        </>
      )}
      <header className="bar">
        <span className="hl-glass" aria-hidden="true" />
        <div className="field" role="search">
          <SearchIcon size={17} stroke={2} />
          <input
            ref={inputRef}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label={PHONE_SEARCH_COPY.inputLabel}
            placeholder={PHONE_SEARCH_COPY.placeholder}
            value={query}
            onChange={(e) => onQuery?.(e.target.value)}
          />
          {query && (
            <button type="button" className="clear" aria-label={PHONE_SEARCH_COPY.clear} onClick={() => onQuery?.("")}>
              <span>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12 M18 6L6 18" />
                </svg>
              </span>
            </button>
          )}
        </div>
        <button type="button" className="cancel" onClick={onCancel}>
          {PHONE_SEARCH_COPY.cancel}
        </button>
      </header>
      <div className="res" role="region" aria-label={PHONE_SEARCH_COPY.results}>
        <PhoneResults q={query} groups={groups} now={now} settled={settled} chip={chip} askHref={askHrefOf(chip?.text ?? "")} onOpen={onOpen} onMore={onMore} onAsk={onAsk} />
      </div>
    </div>
  );
}

export default function PhoneSearch({ onClose, initial = "" }: { onClose: () => void; initial?: string }) {
  const router = useRouter();
  const ambient = useAmbientSrc();
  const [query, setQuery] = useState(initial);
  const { groups, settled, more } = useSearch(query);
  const [now] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const go = (href: string) => {
    router.push(href);
    onClose();
  };
  return (
    <PhoneSearchView
      query={query}
      onQuery={setQuery}
      onCancel={onClose}
      ambient={ambient}
      inputRef={input}
      groups={groups}
      now={now}
      settled={settled}
      onOpen={(row) => {
        rememberRecent(row);
        go(row.href);
      }}
      onMore={(g) => {
        if (isGroupKey(g.key)) more(g.key);
      }}
      onAsk={() => {
        const text = query.trim();
        if (text) copyText(text);
        go(askHrefOf(text));
      }}
    />
  );
}
