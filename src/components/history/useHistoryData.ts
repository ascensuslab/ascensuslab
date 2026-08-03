"use client";

// History data (Addendum 07): paged own-rows queries + Realtime prepend for
// the Generations and Describes scopes, and the day-grouping helpers all
// three scopes share. Query shapes are the legacy history ports (ROW_COLS,
// batch_id fallback) with paging instead of a fixed cap.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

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

// ── generations ──

export type GenParams = {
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
  batch_id?: string | null;
};

const ROW_COLS =
  "id, status, model, mode, sampler_backend, prompt, params, image_urls, error, created_at";

const GEN_PAGE = 100;

export function useGenHistory() {
  const [rows, setRows] = useState<GenRow[] | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const offsetRef = useRef(0);

  const fetchPage = useCallback(async () => {
    const supabase = createClient();
    const from = offsetRef.current;
    const to = from + GEN_PAGE - 1;
    // Prefer batch_id (Phase K grouping); fall back for a DB where the bulk
    // migration hasn't run so history never breaks on the column.
    let data: GenRow[] | null = null;
    const withBatch = await supabase
      .from("generations")
      .select(`${ROW_COLS}, batch_id`)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (withBatch.data) {
      data = withBatch.data as GenRow[];
    } else {
      const plain = await supabase
        .from("generations")
        .select(ROW_COLS)
        .order("created_at", { ascending: false })
        .range(from, to);
      data = (plain.data as GenRow[] | null) ?? null;
    }
    const page = data ?? [];
    offsetRef.current = from + page.length;
    if (page.length < GEN_PAGE) setHasMore(false);
    setRows((prev) => {
      const seen = new Set((prev ?? []).map((r) => r.id));
      return [...(prev ?? []), ...page.filter((r) => !seen.has(r.id))];
    });
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`history-gens-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "generations", filter: `user_id=eq.${user.id}` },
          (payload) => {
            const row = payload.new as GenRow;
            if (!row?.id) return;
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
        )
        .subscribe();

      const [, { count }] = await Promise.all([
        fetchPage(),
        supabase.from("generations").select("id", { count: "exact", head: true }),
      ]);
      if (!cancelled) setTotal(count ?? null);
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [fetchPage]);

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
};

const DESC_COLS =
  "id, status, model, image_url, prompt, result_text, error, created_at, completed_at";

const DESC_PAGE = 50;

export function useDescHistory() {
  const [rows, setRows] = useState<DescRow[] | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const offsetRef = useRef(0);

  const fetchPage = useCallback(async () => {
    const supabase = createClient();
    const from = offsetRef.current;
    const { data } = await supabase
      .from("describes")
      .select(DESC_COLS)
      .order("created_at", { ascending: false })
      .range(from, from + DESC_PAGE - 1);
    const page = (data ?? []) as DescRow[];
    offsetRef.current = from + page.length;
    if (page.length < DESC_PAGE) setHasMore(false);
    setRows((prev) => {
      const seen = new Set((prev ?? []).map((r) => r.id));
      return [...(prev ?? []), ...page.filter((r) => !seen.has(r.id))];
    });
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`history-descs-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "describes", filter: `user_id=eq.${user.id}` },
          (payload) => {
            const row = payload.new as DescRow;
            if (!row?.id) return;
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
        )
        .subscribe();

      const [, { count }] = await Promise.all([
        fetchPage(),
        supabase.from("describes").select("id", { count: "exact", head: true }),
      ]);
      if (!cancelled) setTotal(count ?? null);
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [fetchPage]);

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
