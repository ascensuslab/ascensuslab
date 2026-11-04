// Reviews — the BROWSER side (Hairline A1, 2026-10-12): the routes' fetches, the list and one review as hooks that follow
// the rows over Realtime (phase-au put `reviews` in the publication: a new review from the agent, a plan turning done
// after its run, the app's Results review — /reviews updates without a reload), and the strip's count of reviews
// waiting for the user. Marks are optimistic: the move is drawn at once, the PATCH follows, the newest answer wins.
"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { accountIdOf, cachedUser } from "@/lib/useUser";
import { nudgeRun } from "@/lib/workflows/client";
import type { DecisionsPatch, ItemDecision, ReviewRow } from "@/lib/reviews/types";
import type { ReviewNamesMap } from "@/lib/reviews/store";

export type ReviewsAnswer = { reviews: ReviewRow[]; names: ReviewNamesMap; next_cursor: string | null; tools: number | null };
export type ReviewAnswer = { review: ReviewRow; names: ReviewNamesMap; runId?: string };
export const EMPTY_NAMES: ReviewNamesMap = { characters: {}, workflows: {}, runs: {} };

export class ReviewsApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new ReviewsApiError(res.status, body?.error ?? `HTTP ${res.status}`);
  return body as T;
}
export const fetchReviews = () => call<ReviewsAnswer>("/api/reviews?limit=200");
export const fetchReview = (id: string) => call<ReviewAnswer>(`/api/reviews/${encodeURIComponent(id)}`);
export const patchReview = (id: string, patch: DecisionsPatch) =>
  call<ReviewAnswer>(`/api/reviews/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
export const sendReview = (id: string) => call<ReviewAnswer>(`/api/reviews/${encodeURIComponent(id)}/send`, { method: "POST", body: "{}" });
export const queueReview = (id: string) => call<ReviewAnswer>(`/api/reviews/${encodeURIComponent(id)}/queue`, { method: "POST", body: "{}" });

/** one channel on the user's reviews rows; `onChange` fires (debounced) on any insert / update / delete. TM1: the
 *  ACCOUNT's rows (accountIdOf — a member's reviews are the owner's account's) */
function useReviewsChannel(onChange: () => void): void {
  const ref = useRef(onChange);
  useEffect(() => {
    ref.current = onChange;
  });
  useEffect(() => {
    const sb = createClient();
    let ch: ReturnType<typeof sb.channel> | null = null;
    let off = false;
    let t: ReturnType<typeof setTimeout> | null = null;
    void (async () => {
      const user = await cachedUser();
      if (!user || off) return;
      ch = sb
        .channel(`reviews-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "reviews", filter: `user_id=eq.${accountIdOf(user.id)}` }, () => {
          if (t) clearTimeout(t);
          t = setTimeout(() => ref.current(), 250);
        })
        .subscribe();
    })();
    return () => {
      off = true;
      if (t) clearTimeout(t);
      if (ch) void sb.removeChannel(ch);
    };
  }, []);
}

/** The reviews board's list (/reviews — every review, newest first) + the names + the tool count; live. */
export function useReviews(): { data: ReviewsAnswer | null; error: string | null; reload: () => void } {
  const [data, setData] = useState<ReviewsAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const reload = useCallback(() => {
    const my = ++seq.current;
    fetchReviews()
      .then((a) => {
        if (my !== seq.current) return;
        setData(a);
        setError(null);
        waitingStore.set(a.reviews.filter((r) => r.status === "waiting").length);
      })
      .catch((e: unknown) => my === seq.current && setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  useReviewsChannel(reload);
  // a queued plan's run moves on without the row changing: look again every 15 s while one is queued
  const queued = !!data?.reviews.some((r) => r.status === "queued");
  useEffect(() => {
    if (!queued) return;
    const t = setInterval(reload, 15_000);
    return () => clearInterval(t);
  }, [queued, reload]);
  return { data, error, reload };
}

export type ReviewHandle = {
  data: ReviewAnswer | null;
  error: string | null;
  notFound: boolean;
  busy: boolean;
  /** merge marks (null clears one) — drawn at once, saved behind */
  mark: (items: Record<string, ItemDecision | null>) => void;
  setting: (key: string, value: string | number | boolean) => void;
  send: () => Promise<boolean>;
  queue: () => Promise<boolean>;
  reload: () => void;
};

/** One review, live, with optimistic marks. */
export function useReview(id: string, onError?: (words: string) => void): ReviewHandle {
  const [data, setData] = useState<ReviewAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const pending = useRef(0);
  // one PATCH at a time, in order (the server merges each into the newest row)
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const reload = useCallback(() => {
    if (pending.current > 0) return; // a mark in flight answers with the row
    const my = ++seq.current;
    fetchReview(id)
      .then((a) => my === seq.current && (setData(a), setError(null)))
      .catch((e: unknown) => {
        if (my !== seq.current) return;
        if (e instanceof ReviewsApiError && e.status === 404) setNotFound(true);
        else setError(e instanceof Error ? e.message : String(e));
      });
  }, [id]);
  useEffect(() => {
    reload();
  }, [reload]);
  useReviewsChannel(reload);

  const save = useCallback(
    (patch: DecisionsPatch) => {
      const my = ++seq.current;
      pending.current++;
      const run = chain.current.then(() => patchReview(id, patch));
      chain.current = run.catch(() => undefined);
      run
        .then((a) => my === seq.current && setData(a))
        .catch((e: unknown) => {
          onError?.(e instanceof Error ? e.message : String(e));
          pending.current = 0;
          reload();
        })
        .finally(() => {
          pending.current = Math.max(0, pending.current - 1);
        });
    },
    [id, onError, reload],
  );
  const mark = useCallback(
    (items: Record<string, ItemDecision | null>) => {
      setData((cur) => {
        if (!cur) return cur;
        const next = { ...(cur.review.decisions.items ?? {}) };
        for (const [k, v] of Object.entries(items)) {
          if (v && Object.keys(v).length) next[k] = v;
          else delete next[k];
        }
        return { ...cur, review: { ...cur.review, decisions: { ...cur.review.decisions, items: next } } };
      });
      save({ items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v && Object.keys(v).length ? v : null])) });
    },
    [save],
  );
  const setting = useCallback(
    (key: string, value: string | number | boolean) => {
      setData((cur) =>
        cur ? { ...cur, review: { ...cur.review, decisions: { ...cur.review.decisions, settings_changes: { ...cur.review.decisions.settings_changes, [key]: value } } } } : cur,
      );
      save({ settings_changes: { [key]: value } });
    },
    [save],
  );
  const act = useCallback(
    async (fn: () => Promise<ReviewAnswer>): Promise<boolean> => {
      setBusy(true);
      try {
        // the marks still saving land first (a Send / Queue before them would lock the review under them → 409)
        await chain.current;
        ++seq.current;
        const a = await fn();
        setData(a);
        // the run was created and woken: nudge it once (the route that may measure a clip carries ffmpeg)
        if (a.runId) void nudgeRun(a.runId).catch(() => undefined);
        return true;
      } catch (e) {
        onError?.(e instanceof Error ? e.message : String(e));
        reload();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [onError, reload],
  );
  const send = useCallback(() => act(() => sendReview(id)), [act, id]);
  const queue = useCallback(() => act(() => queueReview(id)), [act, id]);
  return { data, error, notFound, busy, mark, setting, send, queue, reload };
}

// ── the strip's count: reviews waiting for you ───────────────────────────────────────────────────────────────────
const waitingStore = (() => {
  let n = 0;
  const subs = new Set<() => void>();
  return {
    get: () => n,
    set(v: number) {
      if (v === n) return;
      n = v;
      subs.forEach((s) => s());
    },
    subscribe(cb: () => void) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
  };
})();

/** The strip's reviews-waiting count (History's tab since R2, desktop + the phone's tab bar): reviews waiting for the user. One head count under
 *  RLS on mount and after any change on the user's reviews. */
export function useReviewsWaiting(): number {
  const n = useSyncExternalStore(waitingStore.subscribe, waitingStore.get, () => 0);
  const count = useCallback(() => {
    const sb = createClient();
    void sb
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("status", "waiting")
      .then(({ count: c, error }) => {
        if (!error && typeof c === "number") waitingStore.set(c);
      });
  }, []);
  useEffect(() => {
    count();
  }, [count]);
  useReviewsChannel(count);
  return n;
}
