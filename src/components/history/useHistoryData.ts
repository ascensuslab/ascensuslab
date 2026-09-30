"use client";

// History data (Addendum 07): paged own-rows queries + Realtime prepend for
// the Generations and Describes scopes, and the day-grouping helpers all
// three scopes share. Query shapes are the legacy history ports (ROW_COLS,
// batch_id fallback) with paging instead of a fixed cap.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { VIDEO_MODE_PREFIX } from "@/lib/useSpend";
import { UPSCALE_MODE } from "@/components/studio/useUpscale";

// Lives here rather than in GenerationsScope so the hook can narrow the query
// by it without importing its own consumer.
export type GenFilter = "all" | "images" | "video" | "failed";

// ── day grouping ──

export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function dayLabel(key: string, now = new Date()): string {
  if (key === dayKey(now.toISOString())) return "Today";
  if (key === dayKey(new Date(now.getTime() - 86_400_000).toISOString())) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  const label = `${d} ${MONTHS[m - 1]}`;
  return y === now.getFullYear() ? label : `${label} ${y}`;
}

// Week/month keys (Costs · Content view) share the day-key property that
// lexicographic order IS chronological order ("YYYY-MM-DD" for days and
// week-Mondays, "YYYY-MM" for months) — one descending string sort works at
// every granularity. Weeks start Monday, matching the app's European labels.
export function weekKey(iso: string): string {
  const d = new Date(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function weekLabel(key: string, now = new Date()): string {
  if (key === weekKey(now.toISOString())) return "This week";
  if (key === weekKey(new Date(now.getTime() - 7 * 86_400_000).toISOString())) return "Last week";
  const [y, m, d] = key.split("-").map(Number);
  const label = `Week of ${d} ${MONTHS[m - 1]}`;
  return y === now.getFullYear() ? label : `${label} ${y}`;
}

export function monthKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string, now = new Date()): string {
  if (key === monthKey(now.toISOString())) return "This month";
  const [y, m] = key.split("-").map(Number);
  return y === now.getFullYear() ? MONTHS[m - 1] : `${MONTHS[m - 1]} ${y}`;
}

export function groupByDay<T>(rows: T[], iso: (r: T) => string): { key: string; rows: T[] }[] {
  const out: { key: string; rows: T[] }[] = [];
  for (const r of rows) {
    const k = dayKey(iso(r));
    const last = out[out.length - 1];
    if (last && last.key === k) last.rows.push(r);
    else out.push({ key: k, rows: [r] });
  }
  return out;
}

// ── live rows (both scopes) ──

// The Realtime prepend + lifetime count, once for both scopes (2026-09-26:
// generations and describes carried this block verbatim; the channel
// plumbing itself is useUserRowsChannel). A known id merges in place, a new
// one is prepended — regardless of the active filter/search: the grid applies
// the same predicates client-side, so a row the view excludes simply isn't
// rendered. The count stays unfiltered — it labels the account, not the view.
// Archived rows (phase-ag, 2026-09-26) are the one exception, everywhere here:
// the pages never select them, a Realtime payload for one is dropped (a change
// on an archived row must not pop it back in; a payload without the column
// counts as live), and the count skips them — it counts what the list can
// show, so an archived account reads 0, not a number with nothing under it.
function useHistoryLive<T extends { id: string; archived_at?: string | null }>(
  table: "generations" | "describes",
  name: string,
  setRows: (update: (prev: T[] | null) => T[]) => void,
  setTotal: (n: number | null) => void,
) {
  useUserRowsChannel<T>(
    table,
    name,
    (row) => {
      if (row.archived_at) return;
      setRows((prev) => {
        const list = prev ?? [];
        const at = list.findIndex((r) => r.id === row.id);
        if (at >= 0) {
          const next = list.slice();
          next[at] = { ...next[at], ...row };
          return next;
        }
        return [row, ...list];
      });
    },
    async ({ supabase, cancelled }) => {
      const { count } = await supabase
        .from(table)
        .select("id", { count: "exact", head: true })
        .is("archived_at", null);
      if (!cancelled()) setTotal(count ?? null);
    },
  );
}

// ── generations ──

type GenParams = {
  seed?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  width?: number;
  height?: number;
  denoise?: number;
  gpuSeconds?: number;
  [k: string]: unknown;
} | null;

export type GenRow = {
  id: string;
  status: string;
  model: string | null;
  mode: string | null;
  sampler_backend: string | null;
  prompt: string | null;
  params: GenParams;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  /** stamped when the row settles (done or failed) — History's elapsed time */
  completed_at?: string | null;
  batch_id?: string | null;
  /** the Atlas key a Wan video ran on (phase-ai, 2026-09-26; params.atlasKey snapshots it too) */
  atlas_key_id?: string | null;
  /** phase-ag soft hide (2026-09-26) — only Realtime payloads carry it; undefined = live */
  archived_at?: string | null;
};

const ROW_COLS =
  "id, status, model, mode, sampler_backend, prompt, params, image_urls, error, created_at, completed_at";

const GEN_PAGE = 100;
const SEARCH_DEBOUNCE_MS = 300;

/**
 * The filter/search chips must narrow the QUERY, not the page already in the
 * browser. Filtering client-side looks fine on a light account and lies on a
 * busy one: after a 628-image batch the newest 100 rows are all images, so
 * "Video" matched nothing and History claimed there were no videos at all —
 * while 53 sat a few pages down.
 *
 * Predicates deliberately mirror isVideoRow()'s mode-prefix test so the server
 * and the client agree on what a video is (see VIDEO_MODE_PREFIX).
 * Upscale (2026-09-30): an upscale row (mode "upscale") is a video too — a pending or failed one has
 * no mp4 to tell it by, so the Videos pill asks for the mode, and Images leaves it out. (Two or()
 * filters AND together in PostgREST: the search's or() still narrows it.)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyGenFilter(q: any, filter: GenFilter, search: string, rich = true) {
  if (filter === "video") q = q.or(`mode.like.${VIDEO_MODE_PREFIX}%,mode.eq.${UPSCALE_MODE}`);
  else if (filter === "images") q = q.not("mode", "like", `${VIDEO_MODE_PREFIX}%`).neq("mode", UPSCALE_MODE).neq("status", "failed");
  else if (filter === "failed") q = q.eq("status", "failed");

  const term = search.trim();
  if (term) {
    // or() takes a mini-DSL where , ( ) . are structural, so the value is
    // double-quoted and any quote/backslash stripped — otherwise a prompt
    // containing a comma would silently break the whole filter.
    const safe = term.replace(/["\\]/g, "");
    // "Search by character, clip or seed" (redesign 2026-09): a Wan row's first character's
    // name and its clip's file name live in params.job. `rich` = false retries without the
    // JSON paths (a PostgREST that refuses them must not blank the search).
    const parts = [`prompt.ilike."%${safe}%"`, `params->>seed.eq."${safe}"`];
    if (rich) {
      parts.push(
        `params->job->characters->0->>name.ilike."%${safe}%"`,
        `params->job->clip->>name.ilike."%${safe}%"`,
      );
    }
    q = q.or(parts.join(","));
  }
  return q;
}

export function useGenHistory(filter: GenFilter = "all", search = "") {
  const [rows, setRows] = useState<GenRow[] | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const offsetRef = useRef(0);
  const runRef = useRef(0);

  // Typing shouldn't fire a query per keystroke.
  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);

  // `reset` restarts the list for a new filter/search. It lives inside the
  // fetch (rather than as a setState beside it) so every state write happens
  // after an await — a synchronous setState in an effect trips react-compiler.
  // The run token means a page still in flight for the previous filter can
  // never append onto the new one.
  const fetchPage = useCallback(
    async (reset = false) => {
      const mine = reset ? ++runRef.current : runRef.current;
      const supabase = createClient();
      const from = reset ? 0 : offsetRef.current;
      const to = from + GEN_PAGE - 1;
      // Prefer batch_id (Phase K grouping); fall back for a DB where the bulk
      // migration hasn't run so history never breaks on the column.
      let data: GenRow[] | null = null;
      // Rich search first; each fallback drops one thing an older DB / PostgREST may refuse
      // (the JSON-path search terms, then batch_id).
      // atlas_key_id rides with batch_id (phase-ai, applied 2026-09-26; attribution falls back to
      // params.atlasKey without it).
      const tries: { cols: string; rich: boolean }[] = [
        { cols: `${ROW_COLS}, batch_id, atlas_key_id`, rich: true },
        { cols: `${ROW_COLS}, batch_id, atlas_key_id`, rich: false },
        { cols: ROW_COLS, rich: false },
      ];
      for (const t of debounced.trim() ? tries : [tries[0], tries[2]]) {
        const res = await applyGenFilter(
          supabase.from("generations").select(t.cols).is("archived_at", null),
          filter,
          debounced,
          t.rich,
        )
          .order("created_at", { ascending: false })
          .range(from, to);
        if (res.data) {
          data = res.data as GenRow[];
          break;
        }
      }
      if (runRef.current !== mine) return; // superseded by a newer filter
      const page = data ?? [];
      offsetRef.current = from + page.length;
      setHasMore(page.length >= GEN_PAGE);
      setRows((prev) => {
        const base = reset ? [] : (prev ?? []);
        const seen = new Set(base.map((r) => r.id));
        return [...base, ...page.filter((r) => !seen.has(r.id))];
      });
    },
    [filter, debounced],
  );

  // Filter/search changed → start the list over.
  useEffect(() => {
    void fetchPage(true);
  }, [fetchPage]);

  // Mount-only: live updates, and the LIFETIME count for the footer — which
  // stays unfiltered on purpose, since it labels the account, not the view
  // (archived rows excepted, see useHistoryLive).
  useHistoryLive("generations", "history-gens", setRows, setTotal);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      await fetchPage();
    } finally {
      setLoadingMore(false);
    }
  }, [fetchPage]);

  return { rows, hasMore, loadingMore, loadMore, total };
}

// ── describes ──

export type DescRow = {
  id: string;
  status: string;
  model: string | null;
  image_url: string;
  prompt: string | null;
  result_text: string | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
  /** phase-ag soft hide (2026-09-26) — only Realtime payloads carry it; undefined = live */
  archived_at?: string | null;
};

const DESC_COLS =
  "id, status, model, image_url, prompt, result_text, error, created_at, completed_at";

const DESC_PAGE = 50;

export function useDescHistory(search = "") {
  const [rows, setRows] = useState<DescRow[] | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const offsetRef = useRef(0);
  const runRef = useRef(0);

  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = useCallback(
    async (reset = false) => {
      const mine = reset ? ++runRef.current : runRef.current;
      const supabase = createClient();
      const from = reset ? 0 : offsetRef.current;
      // Same reason as generations: searching only the loaded page hides
      // matches one "Load more" away. Matches description text + prompt.
      let q = supabase.from("describes").select(DESC_COLS).is("archived_at", null);
      const term = debounced.trim();
      if (term) {
        const safe = term.replace(/["\\]/g, "");
        q = q.or(`result_text.ilike."%${safe}%",prompt.ilike."%${safe}%"`);
      }
      const { data } = await q
        .order("created_at", { ascending: false })
        .range(from, from + DESC_PAGE - 1);
      if (runRef.current !== mine) return;
      const page = (data ?? []) as DescRow[];
      offsetRef.current = from + page.length;
      setHasMore(page.length >= DESC_PAGE);
      setRows((prev) => {
        const base = reset ? [] : (prev ?? []);
        const seen = new Set(base.map((r) => r.id));
        return [...base, ...page.filter((r) => !seen.has(r.id))];
      });
    },
    [debounced],
  );

  useEffect(() => {
    void fetchPage(true);
  }, [fetchPage]);

  // Mount-only: live updates + the lifetime count (unfiltered, as above).
  useHistoryLive("describes", "history-descs", setRows, setTotal);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      await fetchPage();
    } finally {
      setLoadingMore(false);
    }
  }, [fetchPage]);

  return { rows, hasMore, loadingMore, loadMore, total };
}
