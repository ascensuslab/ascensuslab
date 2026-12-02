"use client";

// The Library's search box for the pickers (SL2, 2026-12-02 — Bartolic: "I need to be able to search in the library too
// just like I can there"): the Library page's field (LibraryBody's .lib-search), styled by the caller's class.

import { LIBRARY_SEARCH } from "./useLibraryPicks";

export default function LibrarySearch({ q, onQ, className }: { q: string; onQ: (q: string) => void; className: string }) {
  return (
    <label className={className}>
      <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4.5 4.5" />
      </svg>
      <input type="search" aria-label={LIBRARY_SEARCH} placeholder={LIBRARY_SEARCH} value={q} onChange={(e) => onQ(e.target.value)} />
    </label>
  );
}
