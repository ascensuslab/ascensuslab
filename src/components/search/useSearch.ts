"use client";

// Search · ⌘K — the client side (Hairline A2, 2026-10-13): the answer for the typed text (GET /api/search, 150 ms after
// the last key, the previous answer kept on screen until the next one lands — no spinner, CHANGES §2 "Slow results: a
// waiting look is not drawn"), "Show more" for one group, the empty state (Recent from this browser + the route's
// suggestions), Recent itself (the rows the viewer opened, per browser — CHANGES §2 "Data it needs": "the user's
// recently opened items"), and the open / ask hand-offs every surface shares.
//   openSearch(prefill) — any screen opens the palette with text in it (the lightbox's "Ask the agent", brief step 5);
//   the strip (shell/Strip.tsx) listens.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEBOUNCE_MS,
  HREF,
  RECENT_KEY,
  emptyGroups,
  parseQuery,
  pushRecent,
  readRecent,
  type GroupKey,
  type SearchAnswer,
  type SearchGroup,
  type SearchRow,
} from "@/lib/search/model";

// ── open the palette from anywhere ──────────────────────────────────────────────────────────────────────────────────
export const OPEN_SEARCH_EVENT = "rs:open-search";
/** open Search (the palette on desktop, the full screen on the phone) with `prefill` typed in */
export function openSearch(prefill = ""): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_SEARCH_EVENT, { detail: { q: prefill } }));
}

// ── Recent (per browser; a blocked storage = none, the palette still works) ────────────────────────────────────────
export function loadRecent(): SearchRow[] {
  try {
    return readRecent(window.localStorage.getItem(RECENT_KEY));
  } catch {
    return [];
  }
}
export function rememberRecent(row: SearchRow): void {
  try {
    // a Recent row re-opened keeps its own key, not the "recent:" one it was drawn with
    const clean: SearchRow = { ...row, key: row.key.replace(/^recent:/, "") };
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(pushRecent(loadRecent(), clean)));
  } catch {
    // no storage (a private window): nothing is remembered
  }
}

/** the Ask row's hand-off (release 1): the text is copied, and the Agent tab opens with it as ?ask= (A3's composer reads
 *  it later — today the tab ignores it) */
export function askHrefOf(text: string): string {
  return HREF.ask(text.trim());
}
export function copyText(text: string): void {
  try {
    void navigator.clipboard?.writeText(text).catch(() => {});
  } catch {
    // an insecure origin has no clipboard: the Agent tab still opens
  }
}

// ── the answer ───────────────────────────────────────────────────────────────────────────────────────────────────────
const cache = new Map<string, SearchAnswer>();
const SUGGEST_TTL_MS = 60_000;
let suggestCache: { at: number; rows: SearchRow[] } | null = null;

async function fetchAnswer(q: string, group: GroupKey | null, signal?: AbortSignal): Promise<SearchAnswer | null> {
  const qs = new URLSearchParams({ q, tzo: String(new Date().getTimezoneOffset()) });
  if (group) qs.set("group", group);
  try {
    const res = await fetch(`/api/search?${qs.toString()}`, { signal, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as SearchAnswer;
  } catch {
    return null;
  }
}

export type SearchState = {
  /** the groups to draw for the text as typed (the previous answer until the new one lands) */
  groups: SearchGroup[];
  /** the drawn groups answer the text as typed (the no-match line waits for this) */
  settled: boolean;
  /** "Show more": that group's rows past 8 */
  more: (group: GroupKey) => void;
};

export function useSearch(text: string): SearchState {
  const p = parseQuery(text);
  const key = p.empty ? "" : p.text.toLowerCase();
  const [answer, setAnswer] = useState<{ key: string; groups: SearchGroup[] } | null>(() => {
    const hit = key ? cache.get(key) : null;
    return hit ? { key, groups: hit.groups } : null;
  });
  const [recent, setRecent] = useState<SearchRow[]>([]);
  const [suggest, setSuggest] = useState<SearchRow[]>(() => suggestCache?.rows ?? []);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // the empty state: Recent (this browser) + the suggestions (once a minute)
  useEffect(() => {
    queueMicrotask(() => {
      if (live.current) setRecent(loadRecent());
    });
    if (suggestCache && Date.now() - suggestCache.at < SUGGEST_TTL_MS) return;
    const ctl = new AbortController();
    void fetchAnswer("", null, ctl.signal).then((a) => {
      const rows = a?.groups.flatMap((g) => g.rows) ?? [];
      suggestCache = { at: Date.now(), rows };
      if (live.current) setSuggest(rows);
    });
    return () => ctl.abort();
  }, []);

  // the typed text: 150 ms after the last key
  useEffect(() => {
    if (!key) return;
    const hit = cache.get(key);
    if (hit) {
      queueMicrotask(() => {
        if (live.current) setAnswer({ key, groups: hit.groups });
      });
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      void fetchAnswer(p.text, null, ctl.signal).then((a) => {
        if (!a || ctl.signal.aborted) return;
        cache.set(key, a);
        if (live.current) setAnswer({ key, groups: a.groups });
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [key, p.text]);

  const more = useCallback(
    (group: GroupKey) => {
      if (!key) return;
      void fetchAnswer(p.text, group).then((a) => {
        const g = a?.groups.find((x) => x.key === group);
        if (!g || !live.current) return;
        setAnswer((cur) => {
          if (!cur || cur.key !== key) return cur;
          const groups = cur.groups.map((x) => (x.key === group ? { ...g, more: false } : x));
          cache.set(key, { q: p.text, groups });
          return { key, groups };
        });
      });
    },
    [key, p.text],
  );

  if (!key) return { groups: emptyGroups(recent, suggest), settled: true, more };
  return { groups: answer?.groups ?? [], settled: answer?.key === key, more };
}
