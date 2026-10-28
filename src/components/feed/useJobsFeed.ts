"use client";

// The live jobs feed — hydrate + Realtime + slow fallback poll (the wiring is battle-tested; the Job model is
// src/lib/jobs.ts). The Feed's since the Studio was retired (Hairline U8, 2026-10-13: moved here from the Studio's
// folder as it was). One generation = one card, whatever order the
// optimistic submit, Realtime INSERT and reconcile refetch land in.
// Swap cards (Studio › Image, 2026-09-29) also get a 3 s poll of GET /api/swap/status while one
// runs (SWAP_POLL_MS): the route settles / refreshes each row against RunPod and answers its
// status + live progress, merged onto the card (mergeSwapStatus); a row that reached a final
// status is then read again whole (images, params) and merged like a Realtime event — so the card
// is right even when Realtime is late or down. The poll stops when no swap is running.
// stuck-done (2026-09-29): whatever order the Realtime push, the poll, its refetch and the slow
// selects land in, a card its row settled never goes back into flight (mergeRows / isStaleRow), and a
// swap card stuck at the worker's "done" re-reads its row every 6 s (the self-heal, swapHealDue).
// The snapshot (2026-10-06, docs/INSTANT.md §1 rule 5 + §3 "Client cache"): the feed paints from the cards
// of the last visit instead of waiting on the first select (≈ 360 KB, 0.5–1.6 s on prod). Once the database
// has answered, the newest ≤ 100 cards with a row id (not the ones still being sent) go to
// sessionStorage["rs.feed.<userId>"] as rows — { at, userId, rows } — 500 ms after the last change and at
// once on unmount; the next mount turns them into cards with the hydrate's own mergeRows([], rows).
//   · The DB always wins: the snapshot is shown BESIDE the state, never merged into it. `jobs` (the state)
//     is exactly what it is without a snapshot — the hydrate, Realtime, the polls and the backfills never see
//     a snapshot card; the hook answers the state plus each snapshot card the state has no card for, until
//     the mount's reads finished (afterSubscribe: both hydrates and the sweep), then the state alone. So a
//     row archived / cleared / deleted since never lingers, and a snapshot `failed` card never shadows a
//     retried row (merged into the state it would: isStaleRow — scripts/cache-golden.mts shows both).
//   · Never another account's: the key and the stored userId are the auth-checked user's (cachedUser);
//     a snapshot is read only once that user is known, and written only while it is still the same one.
//   · Older than 24 h, or not parseable → ignored (the next write replaces it); storage refused → no writes.
// AR5 (2026-10-24 — Daniel: "nobody can really delete … failed generations: fine [hidden]"): the Feed never shows a
// failed / error / cancelled row, nor one in Trash (generations.trashed_at — phase-bk). Every select below asks
// `status not in (failed,error,cancelled)` and, once phase-bk is there (`trashReady` — the Feed's page asks the server,
// so the browser never asks for a missing column), `trashed_at is null` (feedRead: a read refused for the column anyway
// is asked again without it, and not asked with it for 5 minutes); a Realtime payload for such a row
// takes its card OUT (a running row stays until it settles; when it fails, it leaves). History, Costs and the character
// pages are untouched. `dropRows` takes rows out at once (the Feed's Move to Trash).
// FQ1 (2026-10-25): `refresh` = the hydrate's select once more — useFeedJobs calls it (≤ once per FALLBACK_MS) when a
// queued card's run made its row (or ended) and no row of it is here: a Realtime INSERT missed, while no card is active
// (the fallback poll below runs only then). The queued cards themselves are never in this state (useQueuedRuns; the
// snapshot never stores one).
// MP1 (2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §B; Daniel: "in character history more content doesnt
// load"): the Feed read the newest 100 + the last 100 of each kind and never paged. `loadOlder({ kind?, characterId? })`
// reads the next 100 OLDER rows of that kind (feedKindShape — the kind backfill's own shape, its refused-path fallback
// too) and / or that character (characterRowsFilter — the character page's match), through the Feed's filters (feedFilter
// / feedRead), merged like every read (mergeRows). The hook owns the cursors — the RAW created_at strings (Job carries
// only startedAt in ms; Postgres keeps microseconds) + the row's id (twins share a created_at: olderRows
// olderThanFilter; an older page is ordered by created_at, then id): every read notes its oldest under its key (olderKey:
// the hydrate and reread → `all|`, a kind backfill → `<kind>|` — both ordered by created_at alone, so their cursor has no
// id and the next page starts AT that time — an older page → its own, exact), the lowest kept; a key's cursor falls back
// to its kind's, then to everything's (olderCursor). `olderOf(kind?, characterId?)` → "more" · "loading" ·
// "done" (a page shorter than 100 = done; no cursor yet = done for now; a failed read → "more" again). One page in flight
// per key (the guard is a ref, read only in loadOlder). The snapshot is not changed (its newest ≤ 100 rows: older pages are cut from it, as before).
// LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §B; Daniel: "when videos are generating the site is very
// slow"): the cadence rules. While a card is active (submitting / queued / generating) the fallback poll ticks every
// FALLBACK_MS (12 s) and reads ONLY the active rows by id (jobs.ts activeRowIds: ≤ 40, newest first — readRows), merged
// like a Realtime event (a row the Feed no longer shows — failed / error / cancelled — takes its card out, the Realtime
// rule; the rest through mergeRows); one tick at a time. POST /api/reconcile rides the tick only every RECONCILE_MS (60 s in
// production, every tick in development — jobs.ts; the mount's sweep counts as the last one). The newest-100 select
// runs on the mount (the two hydrates, as before) and, as `reread` (it notes the cursor), for FQ1's `refresh` and on the
// window's focus (≤ once per FALLBACK_MS, the mount's reads counting as the last) — never on the tick. mergeRows answers
// the very same array when a read brought nothing new (jobs.ts — a running card whose row did not move too), so a no-op
// tick / event re-renders nothing and the snapshot (keyed on `jobs`) writes nothing. Unchanged: the swap poll, the
// self-heal, the queued-runs poll.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel, type AfterSubscribe } from "@/lib/useUserRowsChannel";
import { peekUser, subscribeUser } from "@/lib/useUser";
import { postClearFailed } from "@/lib/clearFailed";
import {
  FALLBACK_MS,
  HYDRATE_LIMIT,
  ROW_COLUMNS,
  SWAP_POLL_MS,
  activeRowIds,
  isActiveJob,
  isSwapJob,
  mergeRows,
  reconcileDue,
  type GenRow,
  type Job,
} from "@/lib/jobs";
import {
  mergeSwapStatus,
  swapAtDone,
  swapHealDue,
  type SwapHealState,
  type SwapStatusRow,
} from "@/components/feed/jobsView";
import { FEED_HIDDEN_IN, feedShowsRow, isMissingColumn } from "@/lib/saved/trashModel";
import { characterRowsFilter } from "@/lib/characterRows";
import { noteOldest, olderCursor, olderKey, olderThanFilter, type OlderCursor, type OlderKind, type OlderState, type OlderTarget } from "@/components/feed/olderRows";

const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

/** The swap poll's call gives up after this (the route's maxDuration is 30 s: by then the platform
 *  has answered anyway) — a wait that never ends must not hold every later tick (stuck-done). */
const SWAP_STATUS_TIMEOUT_MS = 35_000;
/** A read of rows by id (the poll's refetch, the self-heal) gives up after this. */
const READ_ROWS_TIMEOUT_MS = 15_000;
/** How often the self-heal looks for cards due (swapHealDue decides; SWAP_HEAL_MS apart per card). */
const SWAP_HEAL_TICK_MS = 1_000;

// ── the Feed's rule (AR5 — see the header) ──
/** a select's builder, as feedFilter calls it (the two PostgREST filters the Feed adds) */
type FeedFilterable = { not: (col: string, op: string, v: string) => FeedFilterable; is: (col: string, v: null) => FeedFilterable };
/** phase-bk's trashed_at was missing at this time (ms): the filter is left off for a while */
let noTrashColumnAt = 0;
const TRASH_RECHECK_MS = 5 * 60_000;
/** The Feed's filters on a select: no failed / error / cancelled row; nothing in Trash (when the column is there). */
export function feedFilter<Q>(q: Q, trash: boolean): Q {
  const f = (q as unknown as FeedFilterable).not("status", "in", FEED_HIDDEN_IN);
  return (trash ? f.is("trashed_at", null) : f) as unknown as Q;
}
/** A Feed select, asked with the Trash filter; when the column is not there (phase-bk not applied), asked again
 *  without it (nothing is in Trash then). `run(trash)` builds and runs the select. */
export async function feedRead<R extends { error: { code?: string | null; message: string } | null }>(run: (trash: boolean) => PromiseLike<R>, ready = true): Promise<R> {
  const trash = ready && Date.now() - noTrashColumnAt > TRASH_RECHECK_MS;
  const res = await run(trash);
  if (trash && res.error && isMissingColumn(res.error)) {
    noTrashColumnAt = Date.now();
    return run(false);
  }
  return res;
}
type FeedRow = GenRow & { trashed_at?: string | null };

/** Rows by id, whole (ROW_COLUMNS) — what the swap poll's refetch, the self-heal and (LG1) the fallback poll merge. */
const readRows = (ids: string[]) =>
  createClient()
    .from("generations")
    .select(ROW_COLUMNS)
    .in("id", ids)
    .abortSignal(AbortSignal.timeout(READ_ROWS_TIMEOUT_MS));

// ── the snapshot (see the header) ────────────────────────────────────────────

/** The kind backfill's filter (PostgREST or()) for the Video and the Image views: the bespoke rows of that kind, and
 *  (RB1, 2026-10-07) the model runs of that kind that carry a character — the feed's runs (jobs.ts isFeedRun). */
export const FEED_BACKFILL = {
  video: "mode.in.(video,upscale),and(mode.eq.model,params->run->>kind.eq.video,character_id.not.is.null)",
  swap: "mode.eq.swap,and(mode.eq.model,params->run->>kind.eq.image,character_id.not.is.null)",
} as const;

/** MP1: no cursor yet (the first hydrate has not answered) */
const NO_CURSORS: ReadonlyMap<string, OlderCursor> = new Map();

/** a select's builder, as feedKindShape calls it */
type KindFilterable = {
  or: (f: string) => KindFilterable;
  eq: (col: string, v: string) => KindFilterable;
  in: (col: string, v: string[]) => KindFilterable;
};
/** The kind backfill's shape on a select (MP1: hydrateFilter and loadOlder ask the same): video / swap → FEED_BACKFILL
 *  (`old` = the shape from before — no model runs — for a PostgREST that refused the JSON path); upscale / carousel →
 *  that mode; images → everything not a video (NULL-safe); anything else → no kind clause. */
export function feedKindShape<Q>(q: Q, kind: string | undefined, old = false): Q {
  const b = q as unknown as KindFilterable;
  if (kind === "video" || kind === "swap") {
    if (!old) return b.or(FEED_BACKFILL[kind]) as unknown as Q;
    return (kind === "video" ? b.in("mode", ["video", "upscale"]) : b.eq("mode", "swap")) as unknown as Q;
  }
  if (kind === "upscale" || kind === "carousel") return b.eq("mode", kind) as unknown as Q;
  if (kind === "images") return b.or("mode.is.null,mode.neq.video") as unknown as Q;
  return q;
}

export const SNAPSHOT_MAX_ROWS = HYDRATE_LIMIT;
export const SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60_000;
/** the write waits this long after the last change */
const SNAPSHOT_WRITE_MS = 500;

export type SnapshotStore = Pick<Storage, "getItem" | "setItem">;
export const feedSnapshotKey = (userId: string): string => `rs.feed.${userId}`;

/** The tab's sessionStorage, or null (no window, or storage blocked). */
function sessionStore(): SnapshotStore | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const strOrNone = (v: unknown) => v === null || v === undefined || typeof v === "string";
/** A stored row rowToJob can take — every field it reads has its type; anything else is dropped. */
function isRow(v: unknown): v is GenRow {
  return (
    isObj(v) &&
    typeof v.id === "string" &&
    !!v.id &&
    typeof v.status === "string" &&
    typeof v.created_at === "string" &&
    [v.provider_job_id, v.prompt, v.mode, v.model, v.error, v.completed_at, v.character_id].every(strOrNone) &&
    (v.params == null || isObj(v.params)) &&
    (v.image_urls == null || (Array.isArray(v.image_urls) && v.image_urls.every((u) => typeof u === "string")))
  );
}
const isFresh = (at: number, now: number) => now - at <= SNAPSHOT_MAX_AGE_MS;
const iso = (ms: number) => new Date(ms).toISOString();

/** A card → the row it shows (what rowToJob reads), so mergeRows([], [row]) gives the card back: a swap's
 *  graded images then its raw ones (the worker's order), the status as the row says it (a card still in flight
 *  = processing). Local-only fields (an optimistic card's stage, …) are not rows: they stay out. */
export function jobToRow(j: Job & { dbId: string }): GenRow {
  return {
    id: j.dbId,
    provider_job_id: j.jobRef ?? null,
    status: j.status === "done" ? "completed" : j.status === "error" ? "failed" : "processing",
    prompt: j.prompt,
    mode: j.mode ?? null,
    model: j.model ?? null,
    params: j.params ?? null,
    image_urls: j.images ? [...j.images, ...(j.rawImages ?? [])] : null,
    error: j.error ?? null,
    created_at: iso(j.startedAt),
    completed_at: j.completedAt !== undefined && Number.isFinite(j.completedAt) ? iso(j.completedAt) : null,
    ...(j.characterId !== undefined ? { character_id: j.characterId } : {}),
  };
}

/** The rows a snapshot keeps: the newest ≤ 100 cards with a row id that are not still being sent. */
export function snapshotRowsOf(jobs: readonly Job[]): GenRow[] {
  return jobs
    .filter((j): j is Job & { dbId: string } => !!j.dbId && j.status !== "submitting" && Number.isFinite(j.startedAt))
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, SNAPSHOT_MAX_ROWS)
    .map(jobToRow);
}

/** A snapshot's text → when it was written and its rows (≤ 100, the bad ones dropped); null when it is not
 *  a snapshot of `userId` (or not one at all). */
export function parseFeedSnapshot(raw: string | null, userId: string): { at: number; rows: GenRow[] } | null {
  if (!raw) return null;
  let snap: unknown;
  try {
    snap = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(snap) || snap.userId !== userId || typeof snap.at !== "number" || !Number.isFinite(snap.at)) return null;
  if (!Array.isArray(snap.rows)) return null;
  return { at: snap.at, rows: snap.rows.filter(isRow).slice(0, SNAPSHOT_MAX_ROWS) };
}

/** The snapshot's cards, read once per user per page (useSyncExternalStore's getSnapshot: the same array
 *  until a write replaced it). */
let seedMemo: { userId: string; at: number; jobs: Job[] | null } | null = null;

/** The signed-in user's snapshot as cards, or null: no user known yet, none stored, older than 24 h, empty. */
export function storedSnapshot(): Job[] | null {
  const userId = peekUser()?.id;
  if (!userId) return null;
  if (seedMemo?.userId !== userId) {
    let raw: string | null = null;
    try {
      raw = sessionStore()?.getItem(feedSnapshotKey(userId)) ?? null;
    } catch {
      raw = null;
    }
    const snap = parseFeedSnapshot(raw, userId);
    seedMemo = { userId, at: snap?.at ?? 0, jobs: snap?.rows.length ? mergeRows([], snap.rows) : null };
  }
  return seedMemo.jobs && isFresh(seedMemo.at, Date.now()) ? seedMemo.jobs : null;
}
const noSnapshot = (): Job[] | null => null;

/** Write `userId`'s snapshot of `jobs`. false = the storage refused (quota, blocked): stop writing. */
export function saveFeedSnapshot(store: SnapshotStore | null, userId: string, jobs: readonly Job[], now: number): boolean {
  if (!store) return false;
  try {
    store.setItem(feedSnapshotKey(userId), JSON.stringify({ at: now, userId, rows: snapshotRowsOf(jobs) }));
  } catch {
    return false;
  }
  seedMemo = null; // the next mount reads the new one
  return true;
}

/** What the feed shows while the snapshot stands in: the state, plus each snapshot card the state has no
 *  card for (by row id or job ref — mergeRows' match), newest first, in front. The state alone when none. */
export function withSnapshot(state: Job[], seed: readonly Job[] | null): Job[] {
  if (!seed?.length) return state;
  const ids = new Set<string>();
  const refs = new Set<string>();
  for (const j of state) {
    if (j.dbId) ids.add(j.dbId);
    if (j.jobRef) refs.add(j.jobRef);
  }
  const extra = seed.filter((s) => !(s.dbId && ids.has(s.dbId)) && !(s.jobRef && refs.has(s.jobRef)));
  return extra.length ? [...extra, ...state] : state;
}

/** The feed's mount reads, run as given; once they finished (and were not cancelled), `done()`. */
export const afterReads =
  (done: () => void, after: AfterSubscribe): AfterSubscribe =>
  async (ctx) => {
    try {
      await after(ctx);
    } finally {
      if (!ctx.cancelled()) done();
    }
  };

/** `trashReady` (AR5): phase-bk is applied — the selects ask `trashed_at is null` (see the header) */
export function useJobsFeed(trashReady = false) {
  const [jobs, setJobs] = useState<Job[]>([]);

  // The snapshot (see the header): shown beside the state until the mount's reads finished (`liveAs` = the
  // user they ran as — the snapshot is then written under that id), or until "Clear failed" (the cards it
  // took out must not come back from the snapshot).
  const [liveAs, setLiveAs] = useState<string | null>(null);
  const live = liveAs !== null;
  const [seedOff, setSeedOff] = useState(false);
  const seed = useSyncExternalStore(subscribeUser, live || seedOff ? noSnapshot : storedSnapshot, noSnapshot);
  const shown = useMemo(() => withSnapshot(jobs, seed), [jobs, seed]);

  // Latest jobs, readable from the polling interval without stale closures.
  const jobsRef = useRef<Job[]>([]);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  // MP1: the cursors and the older pages' states (see the header); loadOlder closes over them (a new one per change —
  // the Feed's sentinel asks again with it)
  const [cursors, setCursors] = useState<ReadonlyMap<string, OlderCursor>>(NO_CURSORS);
  /** `exact` = the read was ordered by created_at, then id (an older page) */
  const noteRows = useCallback((key: string, rows: readonly GenRow[], exact = false) => setCursors((m) => noteOldest(m, key, rows, exact)), []);
  const [older, setOlder] = useState<Readonly<Record<string, "loading" | "done">>>({});
  const setOlderOf = useCallback((key: string, v: "loading" | "done" | "more") => {
    setOlder((cur) => {
      if (v === "more" ? !(key in cur) : cur[key] === v) return cur;
      const next: Record<string, "loading" | "done"> = { ...cur };
      if (v === "more") delete next[key];
      else next[key] = v;
      return next;
    });
  }, []);

  const patch = (id: string, next: Partial<Job>) =>
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...next } : j)));

  // Hydrate from the DB + live-update via Realtime. A reload doesn't lose
  // generations, and status flips arrive without polling: the Atlas webhook
  // writes the row server-side and Realtime pushes it here. A reconcile pass
  // on mount rescues anything stuck from missed webhooks.
  // Hydrate first, reconcile after (2026-09-26): the gallery renders from the
  // first select instead of waiting on the sweep (225 ms median, up to 1.2 s);
  // the sweep runs beside it and, once it answers, the same select runs again
  // and merges — so stuck rows still land with their real status.
  // The channel plumbing lives in useUserRowsChannel (2026-09-26); the merge
  // and the mount reads below are this feed's own.
  // Archived rows stay out (phase-ag, 2026-09-26): every select below filters
  // archived_at is null, and a Realtime payload for an archived row is dropped
  // so a settle or edit on one never pops it back in. A payload without the
  // column counts as live.
  // Cleared failed rows stay out too (phase-ah "Clear failed", 2026-09-26): the same filter on
  // dismissed_at in every select, and a Realtime payload for a dismissed row takes the card OUT
  // (a clear from another tab or the character page lands here without a reload). History,
  // Costs and the batch monitor keep showing them — this feed is "recent work", not the record.
  useUserRowsChannel<FeedRow>(
    "generations",
    "generations-feed",
    (row) => {
      if (row.archived_at) return;
      if (row.status === "failed") creditsChanged(); // refund landed server-side
      // AR5: a failed / cancelled row, or one moved to Trash, leaves the Feed (a cleared one too — phase-ah)
      if (row.dismissed_at || !feedShowsRow(row)) {
        setJobs((prev) => (prev.some((j) => j.dbId === row.id) ? prev.filter((j) => j.dbId !== row.id) : prev));
        return;
      }
      setJobs((prev) => mergeRows(prev, [row]));
    },
    afterReads(() => setLiveAs(peekUser()?.id ?? ""), async ({ supabase, cancelled }) => {
      const hydrate = async () => {
        const { data: rows } = await feedRead(
          (trash) =>
            feedFilter(supabase.from("generations").select(ROW_COLUMNS).is("archived_at", null).is("dismissed_at", null), trash)
              .order("created_at", { ascending: false })
              .limit(HYDRATE_LIMIT),
          trashReady,
        );
        if (!cancelled() && rows) {
          noteRows(olderKey(), rows as GenRow[]);
          setJobs((prev) => mergeRows(prev, rows as GenRow[]));
        }
      };
      // The sweep starts now but nothing waits on it for the first render.
      const swept = fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      await hydrate();
      await swept;
      if (cancelled()) return;
      // Always re-select, even when the sweep reports nothing changed
      // (2026-09-26): this read stands where the old single select stood —
      // after the sweep, by which time the Realtime channel has usually joined —
      // so a webhook write landing before the join still shows. It runs after
      // the first select resolved, so an older snapshot never lands last.
      await hydrate();
    }),
  );

  // The snapshot's write: once live, the newest rows after every change (500 ms after the last one), and
  // at once on unmount (Studio → Characters → Studio paints from it). Only while the user is the same.
  const pendingWrite = useRef<{ uid: string; jobs: Job[] } | null>(null);
  const writesOff = useRef(false);
  const flushSnapshot = useCallback(() => {
    const p = pendingWrite.current;
    pendingWrite.current = null;
    if (!p?.uid || writesOff.current || peekUser()?.id !== p.uid) return;
    if (!saveFeedSnapshot(sessionStore(), p.uid, p.jobs, Date.now())) writesOff.current = true;
  }, []);
  useEffect(() => {
    if (liveAs === null) return;
    pendingWrite.current = { uid: liveAs, jobs };
    const t = setTimeout(flushSnapshot, SNAPSHOT_WRITE_MS);
    return () => clearTimeout(t);
  }, [jobs, liveAs, flushSnapshot]);
  useEffect(() => flushSnapshot, [flushSnapshot]);

  // Kind-aware backfill: the Video gallery must not depend on the kind mix of
  // the last HYDRATE_LIMIT rows — the first ask for a kind fetches the last
  // HYDRATE_LIMIT rows OF THAT KIND and merges them in. mode='video' is stamped
  // on every video row (studio + bulk); images = everything else, NULL-safe.
  // The Studio asks for "video" and "swap" (the Image tab's results, mode='swap',
  // 2026-09-29), "upscale", and "carousel" (the slides, mode='carousel', 2026-10-04 —
  // one row per slide); the "images" kind stays harmless.
  // RB1 (2026-10-07): the feed's model runs (jobs.ts isFeedRun — a run about a character, e.g. a workflow's Wan video)
  // backfill with their kind: "video" also asks for video runs with a character_id, "swap" for image runs
  // (FEED_BACKFILL — a nested and() in PostgREST's or()); a PostgREST that refuses the JSON path answers an error and
  // the kind is asked again in the shape from before. The snapshot rules above are unchanged (a backfill is a read).
  const hydratedKinds = useRef<Set<string>>(new Set());
  const hydrateFilter = useCallback((f: string) => {
    if (f !== "video" && f !== "images" && f !== "swap" && f !== "upscale" && f !== "carousel") return;
    if (hydratedKinds.current.has(f)) return;
    hydratedKinds.current.add(f);
    (async () => {
      const supabase = createClient();
      const base = (trash: boolean) =>
        feedFilter(supabase.from("generations").select(ROW_COLUMNS).is("archived_at", null).is("dismissed_at", null), trash)
          .order("created_at", { ascending: false })
          .limit(HYDRATE_LIMIT);
      let res = await feedRead((trash) => feedKindShape(base(trash), f), trashReady);
      // the shape from before (no model runs) when the JSON path was refused
      if (res.error && (f === "video" || f === "swap")) res = await feedRead((trash) => feedKindShape(base(trash), f, true), trashReady);
      const rows = res.data;
      if (rows?.length) {
        noteRows(olderKey(f), rows as GenRow[]);
        setJobs((prev) => mergeRows(prev, rows as GenRow[]));
      }
    })();
  }, [trashReady, noteRows]);

  // The newest rows, read again and merged (FQ1's refresh; LG1: the window's focus — no longer the fallback poll's).
  const reread = useCallback(async () => {
    const supabase = createClient();
    const { data: rows } = await feedRead(
      (trash) =>
        feedFilter(supabase.from("generations").select(ROW_COLUMNS).is("archived_at", null).is("dismissed_at", null), trash)
          .order("created_at", { ascending: false })
          .limit(HYDRATE_LIMIT),
      trashReady,
    );
    if (rows) {
      noteRows(olderKey(), rows as GenRow[]);
      setJobs((prev) => mergeRows(prev, rows as GenRow[]));
    }
  }, [trashReady, noteRows]);

  // MP1: the next older page of a kind and / or a character (see the header); false only when the read failed
  const inFlight = useRef<Set<string>>(new Set());
  const loadOlder = useCallback(
    async ({ kind, characterId }: OlderTarget = {}): Promise<boolean> => {
      const key = olderKey(kind, characterId);
      if (inFlight.current.has(key) || older[key] === "done") return true;
      const cursor = olderCursor(cursors, kind, characterId);
      if (!cursor) return true; // the first hydrate has not answered: nothing to read below yet
      inFlight.current.add(key);
      setOlderOf(key, "loading");
      try {
        const supabase = createClient();
        const page = (trash: boolean, old: boolean) => {
          const q = feedKindShape(feedFilter(supabase.from("generations").select(ROW_COLUMNS).is("archived_at", null).is("dismissed_at", null), trash), kind, old);
          return (characterId ? q.or(characterRowsFilter(characterId)) : q)
            .or(olderThanFilter(cursor))
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(HYDRATE_LIMIT);
        };
        let res = await feedRead((trash) => page(trash, false), trashReady);
        // the shape from before (no model runs) when the JSON path was refused — as the kind backfill
        if (res.error && (kind === "video" || kind === "swap")) res = await feedRead((trash) => page(trash, true), trashReady);
        if (res.error || !res.data) {
          setOlderOf(key, "more");
          return false;
        }
        const rows = res.data as GenRow[];
        noteRows(key, rows, true);
        if (rows.length) setJobs((prev) => mergeRows(prev, rows));
        setOlderOf(key, rows.length < HYDRATE_LIMIT ? "done" : "more");
        return true;
      } catch {
        setOlderOf(key, "more");
        return false;
      } finally {
        inFlight.current.delete(key);
      }
    },
    [trashReady, noteRows, setOlderOf, older, cursors],
  );
  /** MP1: where the older pages of (kind, character) stand — "done" too while there is no cursor yet */
  const olderOf = useCallback(
    (kind?: OlderKind, characterId?: string): OlderState => older[olderKey(kind, characterId)] ?? (olderCursor(cursors, kind, characterId) ? "more" : "done"),
    [older, cursors],
  );

  // Slow fallback while anything is active — covers local dev (no reachable
  // webhook) and dropped Realtime connections.
  // LG1 (see the header): the active rows by id every tick; the reconcile every RECONCILE_MS; one tick at a time.
  useEffect(() => {
    let busy = false;
    // when the last POST /api/reconcile went out: the mount's sweep (it leaves now), then the poll's own
    let reconciled = Date.now();
    const t = setInterval(async () => {
      if (busy || !jobsRef.current.some(isActiveJob)) return;
      busy = true;
      try {
        if (reconcileDue(reconciled, Date.now())) {
          reconciled = Date.now();
          await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
        }
        const ids = activeRowIds(jobsRef.current);
        if (!ids.length) return;
        const { data } = await readRows(ids);
        const rows = (data ?? []) as GenRow[];
        if (!rows.length) return;
        // a row the Feed no longer shows (failed / error / cancelled) takes its card out — the Realtime rule (AR5)
        const out = new Set(rows.filter((r) => !feedShowsRow(r)).map((r) => r.id));
        if (out.size) setJobs((prev) => (prev.some((j) => j.dbId && out.has(j.dbId)) ? prev.filter((j) => !(j.dbId && out.has(j.dbId))) : prev));
        const kept = rows.filter((r) => !out.has(r.id));
        if (kept.length) setJobs((prev) => mergeRows(prev, kept));
      } catch {
        // offline / a wait that ran out: the next tick asks again
      } finally {
        busy = false;
      }
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, []);

  // FQ1: the hydrate's select once more (see the header)
  const refresh = useCallback(() => {
    void reread().catch(() => {});
  }, [reread]);

  // LG1: the newest rows again when the window gets focus (≤ once per FALLBACK_MS — the mount's reads count as the last)
  const lastFocusRead = useRef(0);
  useEffect(() => {
    lastFocusRead.current = Date.now();
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRead.current < FALLBACK_MS) return;
      lastFocusRead.current = now;
      void reread().catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reread]);

  // Swap cards: GET /api/swap/status every 3 s while one runs (see the header). A card counts once
  // it has a row id (the optimistic card has one from the click: the row goes in under it within
  // a second, and an id the server does not know yet is simply left out of the answer). ≤ 20 ids a
  // call (the route's cap), the newest first. One call at a time; a failed call waits for the next.
  // stuck-done (2026-09-29): an answer that landed always merges, even after this effect was torn
  // down — a card already final ignores the poll (mergeSwapStatus) and a row read never moves a
  // settled card back (mergeRows / isStaleRow) — and neither wait can hold the next tick forever.
  const swapRunning = jobs.some(
    (j) => isSwapJob(j) && !!j.dbId && (j.status === "submitting" || j.status === "queued" || j.status === "generating"),
  );
  useEffect(() => {
    if (!swapRunning) return;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      const ids = jobsRef.current
        .filter((j) => isSwapJob(j) && !!j.dbId && (j.status === "submitting" || j.status === "queued" || j.status === "generating"))
        .map((j) => j.dbId as string)
        .slice(0, 20);
      if (!ids.length) return;
      busy = true;
      try {
        const res = await fetch(`/api/swap/status?ids=${ids.join(",")}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(SWAP_STATUS_TIMEOUT_MS),
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as { rows?: SwapStatusRow[] } | null;
        const rows = Array.isArray(body?.rows) ? body.rows : [];
        if (!rows.length) return;
        setJobs((prev) => mergeSwapStatus(prev, rows).jobs);
        const settled = rows.filter((r) => r.status === "completed" || r.status === "failed").map((r) => r.id);
        if (!settled.length) return;
        const { data } = await readRows(settled);
        if (data?.length) setJobs((prev) => mergeRows(prev, data as GenRow[]));
      } catch {
        // offline / a platform error page / a wait that ran out: the next tick asks again
      } finally {
        busy = false;
      }
    };
    const t = setInterval(tick, SWAP_POLL_MS);
    return () => clearInterval(t);
  }, [swapRunning]);

  // The self-heal (stuck-done, 2026-09-29): a swap card at the worker's "done" (or pct 100) for more
  // than 6 s reads its row again by id, every 6 s until the row settles (swapHealDue). The settle
  // normally comes within a second of "done" — Realtime, or the poll's refetch; this read needs
  // neither of them alive. A row still in flight simply lands as it is (the card stays), so a job
  // RunPod never finishes keeps its pending card, as its row says.
  const swapAtDoneSeen = jobs.some((j) => !!j.dbId && swapAtDone(j));
  useEffect(() => {
    if (!swapAtDoneSeen) return;
    let state: SwapHealState = { since: {}, asked: {} };
    let busy = false;
    const t = setInterval(async () => {
      if (busy) return;
      const r = swapHealDue(jobsRef.current, state, Date.now());
      state = r.state;
      if (!r.due.length) return;
      busy = true;
      try {
        const { data } = await readRows(r.due);
        if (data?.length) setJobs((prev) => mergeRows(prev, data as GenRow[]));
      } catch {
        // the next due read asks again
      } finally {
        busy = false;
      }
    }, SWAP_HEAL_TICK_MS);
    return () => clearInterval(t);
  }, [swapAtDoneSeen]);

  // "Clear failed" (phase-ah, 2026-09-26): the route stamps dismissed_at on every failed row of
  // the user and answers their ids; those cards leave the feed now, without a reload.
  const clearFailed = useCallback(async (): Promise<number> => {
    const { cleared, ids } = await postClearFailed();
    const gone = new Set(ids);
    setSeedOff(true); // the snapshot's copies of those cards must not stand in for them
    setJobs((prev) => prev.filter((j) => !(j.dbId && gone.has(j.dbId))));
    return cleared;
  }, []);

  // AR5: rows moved to Trash leave at once (the route's answer follows; Realtime confirms)
  const dropRows = useCallback((ids: readonly string[]) => {
    const gone = new Set(ids);
    setSeedOff(true); // the snapshot's copies of those cards must not stand in for them
    setJobs((prev) => (prev.some((j) => j.dbId && gone.has(j.dbId)) ? prev.filter((j) => !(j.dbId && gone.has(j.dbId))) : prev));
  }, []);

  // `jobs` = what the feed shows (the state, plus the snapshot until live); setJobs / patch act on the state
  return { jobs: shown, setJobs, patch, hydrateFilter, clearFailed, dropRows, refresh, loadOlder, olderOf };
}
