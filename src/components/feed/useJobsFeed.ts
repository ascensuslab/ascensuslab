"use client";

// The Feed's live jobs — hydrate + Realtime + slow fallback poll (the Job model is src/lib/jobs.ts). One generation =
// one card, whatever order the optimistic submit, Realtime INSERT and reconcile refetch land in.
// - Swap cards get a 3 s poll of GET /api/swap/status while one runs (SWAP_POLL_MS): the route settles each row against
//   RunPod and answers its status + live progress (mergeSwapStatus); a row that reached a final status is read again
//   whole and merged like a Realtime event, so the card is right even when Realtime is late or down.
// - Whatever order the Realtime push, the poll, its refetch and the slow selects land in, a card its row settled never
//   goes back into flight (mergeRows / isStaleRow), and a swap card stuck at the worker's "done" re-reads its row every
//   6 s (the self-heal, swapHealDue).
// - The snapshot (docs/INSTANT.md): the feed paints from the cards of the last visit instead of waiting on the first
//   select. Once the database has answered, the newest ≤ 100 cards with a row id go to sessionStorage["rs.feed.<userId>"]
//   as rows — { at, userId, rows } — 500 ms after the last change and at once on unmount.
//   · The DB always wins: the snapshot is shown BESIDE the state, never merged into it. The hook answers the state plus
//     each snapshot card the state has no card for, until the mount's reads finished, then the state alone. So a row
//     archived / cleared / deleted since never lingers, and a snapshot `failed` card never shadows a retried row
//     (scripts/cache-golden.mts).
//   · Never another account's: the key and the stored userId are the auth-checked user's (cachedUser); a snapshot is read
//     only once that user is known, and written only while it is still the same one.
//   · Older than 24 h, or not parseable → ignored; storage refused → no writes.
// - The Feed never shows a failed / error / cancelled row, nor one in Trash (generations.trashed_at). Every select asks
//   `status not in (failed,error,cancelled)` and, when `trashReady` (the page asks the server, so the browser never asks
//   for a missing column), `trashed_at is null` (feedRead: a read refused for the column is asked again without it, and
//   not asked with it for 5 minutes); a Realtime payload for such a row takes its card OUT. `dropRows` takes rows out at
//   once (Move to Trash).
// - `refresh` = the hydrate's select once more — useFeedJobs calls it (≤ once per FALLBACK_MS) when a queued card's run
//   made its row and no row of it is here. Queued cards are never in this state (useQueuedRuns).
// - `loadOlder({ kind?, characterId?, by? })` reads the next 100 OLDER rows of that kind (feedKindShape) and / or
//   character (characterRowsFilter) and / or, UF1 (2026-12-14), maker (`started_by = by`: the person's rows — the column
//   is stamped on every row from its run, supabase/2026-12-14-uf1-generations-maker.sql), through the Feed's filters,
//   merged like every read. The cursors are the RAW created_at strings
//   (Postgres keeps microseconds; Job's ms would lose them) + the row's id (twins share a created_at: olderThanFilter; an
//   older page is ordered by created_at, then id). Every read notes its oldest under its key (olderKey: hydrate/reread →
//   `all|` — ordered by created_at alone, so the next page starts AT that time); a key's
//   cursor falls back to its kind's, then to everything's (olderCursor). `olderOf` → "more" · "loading" · "done" (a page
//   shorter than 100 = done). One page in flight per key. The snapshot keeps only the newest ≤ 100 rows.
// - FG1 (2026-12-03, the owner: tiles "pop out after or in the middle … it reorders the whole feed"): ONE timeline. The
//   mount read the newest 100 of everything AND, side by side, the newest 100 of each kind (video · swap · upscale ·
//   carousel); each kind's answer landed whenever it came and filled rows in BELOW the newest 100, between each other —
//   the lower feed reshuffled four times. The kind backfills are gone (no filter asks for a kind any more), and the Feed
//   shows nothing older than `floorOf` — the oldest row its reads reached without a gap — so whatever lands later goes
//   on top (new) or at the bottom (the next older page), never in between.
// - Cadence: while a card is active the fallback poll ticks every FALLBACK_MS (12 s) and reads ONLY the active rows by id
//   (jobs.ts activeRowIds: ≤ 40), one tick at a time. POST /api/reconcile rides the tick only every RECONCILE_MS (60 s in
//   production). The newest-100 select runs on mount (twice only when the mount's sweep settled a row — OP2) and as
//   `reread` on refresh; the window's focus (≤ once per FALLBACK_MS) reads only rows newer than the server read mark —
//   never on the tick. mergeRows answers the very same array when a read brought nothing new, so a no-op tick
//   re-renders nothing and the snapshot writes nothing.
// - F2 (2026-12-13): a document load of /feed with no query starts the first screen with the document (GET
//   /api/feed/first — the hydrate's own select, the runs those rows name and their Saved marks, read on the server with
//   the session's client: lib/feedFirst.ts, lib/early/feedEarly.ts). The FIRST mount pass takes it once and lays it as
//   the hydrate's answer, then reads only the rows created after it and checks which of its rows are still shown
//   (components/feed/feedFirstPass.ts has the gap's rules); no usable answer → the hydrate, as before.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel, type AfterSubscribe } from "@/lib/useUserRowsChannel";
import { peekUser, subscribeUser } from "@/lib/useUser";
import { postClearFailed } from "@/lib/clearFailed";
import {
  FALLBACK_MS,
  ACTIVE_READ_MAX,
  HYDRATE_LIMIT,
  type ListColumns,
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
import { feedShowsRow } from "@/lib/saved/trashModel";
import { characterRowsFilter } from "@/lib/characterRows";
import { createReadMark, readFromMark, sweepMoved } from "@/components/feed/feedReads";
import { feedFilter, feedNewestSelect, feedRead, feedStillShownSelect, isMissingLite } from "@/components/feed/feedList";
import { createFirstTake, feedFirstPass, goneOf } from "@/components/feed/feedFirstPass";
import { noteRunsRead } from "@/components/feed/useFeedRuns";
import { noteGeneration } from "@/components/originals/outputCounts";
import { takeFeedFirst } from "@/lib/early/feedEarly";
import { noteOldest, olderCursor, olderKey, olderThanFilter, type OlderCursor, type OlderState, type OlderTarget } from "@/components/feed/olderRows";

const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

/** The swap poll's call gives up after this (the route's maxDuration is 30 s: by then the platform has answered anyway)
 *  — a wait that never ends must not hold every later tick. */
const SWAP_STATUS_TIMEOUT_MS = 35_000;
/** A read of rows by id (the poll's refetch, the self-heal) gives up after this. */
const READ_ROWS_TIMEOUT_MS = 15_000;
/** How often the self-heal looks for cards due (swapHealDue decides; SWAP_HEAL_MS apart per card). */
const SWAP_HEAL_TICK_MS = 1_000;

// ── the Feed's rule (see the header): feedList.ts (F1, 2026-12-13 — shared with GET /api/feed/first) ──
export { feedFilter, feedRead, isMissingLite };
type FeedRow = GenRow & { trashed_at?: string | null; run_id?: string | null };

/** Rows by id, whole (ROW_COLUMNS) — what the swap poll's refetch, the self-heal and the fallback poll merge. */
const readRows = (ids: string[]) =>
  createClient()
    .from("generations")
    .select(ROW_COLUMNS)
    .in("id", ids)
    .abortSignal(AbortSignal.timeout(READ_ROWS_TIMEOUT_MS));

// ── the snapshot (see the header) ────────────────────────────────────────────

/** A kind's filter (PostgREST or()) for the Video and the Image views: the bespoke rows of that kind, and
 *  the model runs of that kind — the feed's runs (jobs.ts isFeedRun); LE5 the lightbox's edits of that kind (mode "edit",
 *  params.edit.kind). */
export const FEED_BACKFILL = {
  video: "mode.in.(video,upscale),and(mode.eq.model,params->run->>kind.eq.video),and(mode.eq.edit,params->edit->>kind.eq.video)",
  swap: "mode.in.(swap,krea2),and(mode.eq.model,params->run->>kind.eq.image),and(mode.eq.edit,params->edit->>kind.eq.image)",
} as const;

/** no cursor yet (the first hydrate has not answered) */
const NO_CURSORS: ReadonlyMap<string, OlderCursor> = new Map();

/** a select's builder, as feedKindShape calls it */
type KindFilterable = {
  or: (f: string) => KindFilterable;
  eq: (col: string, v: string) => KindFilterable;
  in: (col: string, v: string[]) => KindFilterable;
};
/** A kind's shape on a select (loadOlder's): video / swap → FEED_BACKFILL
 *  (`old` = the shape without model runs, for a PostgREST that refused the JSON path); upscale / carousel → that mode;
 *  images → everything not a video (NULL-safe); anything else → no kind clause. */
export function feedKindShape<Q>(q: Q, kind: string | undefined, old = false): Q {
  const b = q as unknown as KindFilterable;
  if (kind === "video" || kind === "swap") {
    if (!old) return b.or(FEED_BACKFILL[kind]) as unknown as Q;
    return (kind === "video" ? b.in("mode", ["video", "upscale"]) : b.in("mode", ["swap", "krea2"])) as unknown as Q;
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

/** `trashReady`: trashed_at exists — the selects ask `trashed_at is null` (see the header) */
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
  // F2: the document's early first screen (lib/early/feedEarly.ts), taken by the FIRST mount pass only (feedFirstPass
  // createFirstTake: every later pass reads itself; a re-run of that pass before it finished — StrictMode's double
  // effect — waits on the same answer). `firstMarks` = its Saved marks: the saved tags' first paint (useSavedMarks' own
  // read still runs and replaces them).
  const [firstTake] = useState(() => createFirstTake(takeFeedFirst));
  const [firstMarks, setFirstMarks] = useState<ReadonlyMap<string, readonly string[]> | null>(null);

  // Latest jobs, readable from the polling interval without stale closures.
  const jobsRef = useRef<Job[]>([]);
  // the server read mark (feedReads.nextReadMark): every server read moves it, Realtime never does — the focus reads from it
  const [readMark] = useState(createReadMark);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  // the cursors and the older pages' states (see the header); loadOlder closes over them (a new one per change — the
  // Feed's sentinel asks again with it)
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

  // Hydrate from the DB + live-update via Realtime: the Atlas webhook writes the row server-side and Realtime pushes it
  // here. Hydrate first, reconcile after: the gallery renders from the first select; the sweep runs beside it and, once
  // it answers, the same select runs again and merges — so stuck rows still land with their real status. The channel
  // plumbing lives in useUserRowsChannel.
  // Archived rows stay out: every select filters archived_at is null, and a Realtime payload for an archived row is
  // dropped so a settle or edit never pops it back in (a payload without the column counts as live). Cleared failed rows
  // stay out too (dismissed_at, same rule; a Realtime payload for a dismissed row takes the card OUT). History, Costs and
  // the batch monitor keep showing them — this feed is "recent work", not the record.
  useUserRowsChannel<FeedRow>(
    "generations",
    "generations-feed",
    (row) => {
      noteGeneration(row); // AM2: the originals' badges (By original)
      if (row.archived_at) return;
      if (row.status === "failed") creditsChanged(); // refund landed server-side
      // a failed / cancelled row, one moved to Trash, or a cleared one leaves the Feed
      if (row.dismissed_at || !feedShowsRow(row)) {
        setJobs((prev) => (prev.some((j) => j.dbId === row.id) ? prev.filter((j) => j.dbId !== row.id) : prev));
        return;
      }
      setJobs((prev) => mergeRows(prev, [row]));
    },
    afterReads(() => setLiveAs(peekUser()?.id ?? ""), async ({ supabase, cancelled }) => {
      const hydrate = async () => {
        // the newest 100: feedList's ONE builder (GET /api/feed/first reads the same select on the server)
        const { data: rows } = await feedRead((trash, cols) => feedNewestSelect(supabase, trash, cols), trashReady);
        if (!cancelled() && rows) {
          noteRows(olderKey(), rows as GenRow[]);
          readMark.note(rows as GenRow[], true);
          setJobs((prev) => mergeRows(prev, rows as GenRow[]));
        }
      };
      // The sweep starts now but nothing waits on it for the first render.
      const swept = fetch("/api/reconcile", { method: "POST" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      // F2 (components/feed/feedFirstPass.ts): the document's early first screen when there is a usable one — laid as
      // the hydrate's rows (+ the runs and marks it read beside them), then the newer read and the gap check right
      // after the subscribe — else the hydrate, as before
      const how = await feedFirstPass({
        first: firstTake.take(trashReady),
        cancelled,
        hydrate,
        lay: (a) => {
          noteRows(olderKey(), a.rows);
          readMark.note(a.rows, true);
          if (a.runs) noteRunsRead(a.runs.rows, a.runs.asked); // before the rows land: the runs read asks for none of them
          if (a.marks) setFirstMarks(new Map(a.marks));
          setJobs((prev) => mergeRows(prev, a.rows));
        },
        newer: () => reread({ newer: true }),
        stillShown: async (ids) => {
          if (!ids.length) return;
          const res = await feedRead((trash) => feedStillShownSelect(supabase, ids, trash), trashReady);
          const gone = goneOf(ids, res);
          if (cancelled() || !gone.size) return;
          setSeedOff(true); // the snapshot's copies of those cards must not stand in for them
          setJobs((prev) => (prev.some((j) => j.dbId && gone.has(j.dbId)) ? prev.filter((j) => !(j.dbId && gone.has(j.dbId))) : prev));
        },
      });
      if (how !== "cancelled") firstTake.done(); // the first pass is over: a later one reads itself
      const answer: unknown = await swept;
      if (cancelled()) return;
      // OP2 (PF-11): the same select again only when the sweep moved something (a row settled, a run woken or ended).
      // Otherwise nothing it could bring is new: a row still in flight is read by id on the active poll below (every
      // FALLBACK_MS), and a webhook write that beat the channel's join was to such a row. It runs after the first select
      // resolved, so an older snapshot never lands last.
      if (sweepMoved(answer)) await hydrate();
    }),
  );

  // The snapshot's write: once live, the newest rows after every change (500 ms after the last one), and at once on
  // unmount. Only while the user is the same.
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

  // The newest rows, read again and merged (refresh; the window's focus). `newer` (the focus, OP2 PF-11): only the rows
  // created after the server read mark (feedReads.nextReadMark: the newest created_at every server read so far covered
  // in full — never a row heard through Realtime, whose socket can drop while the tab is hidden) — what this tab missed.
  // The rows already shown need no re-read there: a final row does not change, and one in flight is read by id on the
  // active poll. No mark yet (no read has answered): the newest 100.
  const reread = useCallback(async ({ newer = false }: { newer?: boolean } = {}) => {
    const supabase = createClient();
    const since = newer ? readMark.since() : null;
    // feedList's ONE builder; `after` = the mark, 5 s under it (feedReads.readFromMark)
    const { data: rows } = await feedRead((trash, cols) => feedNewestSelect(supabase, trash, cols, since ? readFromMark(since) : null), trashReady);
    if (!rows) return;
    // a newer-only read says nothing about where the Feed's oldest row is: it never moves the older cursors
    if (!since) noteRows(olderKey(), rows as GenRow[]);
    readMark.note(rows as GenRow[], !since || rows.length < HYDRATE_LIMIT);
    if (rows.length) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
  }, [trashReady, noteRows, readMark]);

  // the next older page of a kind and / or a character and / or a maker (see the header); false only when the read failed
  const inFlight = useRef<Set<string>>(new Set());
  const loadOlder = useCallback(
    async ({ kind, characterId, by }: OlderTarget = {}): Promise<boolean> => {
      const key = olderKey(kind, characterId, by);
      if (inFlight.current.has(key) || older[key] === "done") return true;
      const cursor = olderCursor(cursors, kind, characterId, by);
      if (!cursor) return true; // the first hydrate has not answered: nothing to read below yet
      inFlight.current.add(key);
      setOlderOf(key, "loading");
      try {
        const supabase = createClient();
        const page = (trash: boolean, old: boolean, cols: ListColumns) => {
          const shaped = feedKindShape(feedFilter(supabase.from("generations").select(cols).is("archived_at", null).is("dismissed_at", null), trash), kind, old);
          const q = by ? shaped.eq("started_by", by) : shaped;
          return (characterId ? q.or(characterRowsFilter(characterId)) : q)
            .or(olderThanFilter(cursor))
            // OP8 (PF-8): the same bound as a plain filter beside the .or(…), so the planner can start the created_at
            // index at the cursor instead of reading the account's rows from the newest down
            .lte("created_at", cursor.at)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(HYDRATE_LIMIT);
        };
        let res = await feedRead((trash, cols) => page(trash, false, cols), trashReady);
        // without model runs when the JSON path was refused
        if (res.error && (kind === "video" || kind === "swap")) res = await feedRead((trash, cols) => page(trash, true, cols), trashReady);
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
  /** where the older pages of (kind, character, maker) stand — "done" too while there is no cursor yet */
  const olderOf = useCallback(
    ({ kind, characterId, by }: OlderTarget = {}): OlderState => older[olderKey(kind, characterId, by)] ?? (olderCursor(cursors, kind, characterId, by) ? "more" : "done"),
    [older, cursors],
  );
  /** FG1: the oldest row the reads of (kind, character, maker) reached without a gap — the Feed shows nothing below it,
   *  so a row another read brought (a Realtime update of an old row, another filter's older page) never lands in the
   *  middle of what is shown; the next older page lowers it. null = no read has answered yet. */
  const floorOf = useCallback(({ kind, characterId, by }: OlderTarget = {}): OlderCursor | null => olderCursor(cursors, kind, characterId, by), [cursors]);

  // Slow fallback while anything is active — covers local dev (no reachable webhook) and dropped Realtime connections:
  // the active rows by id every tick; the reconcile every RECONCILE_MS; one tick at a time.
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
        // a row the Feed no longer shows (failed / error / cancelled) takes its card out — the Realtime rule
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

  // the hydrate's select once more (see the header)
  const refresh = useCallback(() => {
    void reread().catch(() => {});
  }, [reread]);

  // the newest rows again when the window gets focus (≤ once per FALLBACK_MS — the mount's reads count as the last)
  const lastFocusRead = useRef(0);
  useEffect(() => {
    lastFocusRead.current = Date.now();
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRead.current < FALLBACK_MS) return;
      lastFocusRead.current = now;
      void reread({ newer: true }).catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reread]);

  // Swap cards: GET /api/swap/status every 3 s while one runs (see the header). A card counts once it has a row id (an
  // id the server does not know yet is simply left out of the answer). ≤ 20 ids a call (the route's cap), the newest
  // first. One call at a time; a failed call waits for the next. An answer that landed always merges, even after this
  // effect was torn down — a card already final ignores the poll (mergeSwapStatus) and a row read never moves a settled
  // card back (mergeRows / isStaleRow) — and neither wait can hold the next tick forever.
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

  // The self-heal: a swap card at the worker's "done" (or pct 100) for more than 6 s reads its row again by id, every 6 s
  // until the row settles (swapHealDue). This read needs neither Realtime nor the poll alive. A row still in flight lands
  // as it is, so a job RunPod never finishes keeps its pending card.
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

  // "Clear failed": the route stamps dismissed_at on every failed row of the user and answers their ids; those cards
  // leave the feed now, without a reload.
  const clearFailed = useCallback(async (): Promise<number> => {
    const { cleared, ids } = await postClearFailed();
    const gone = new Set(ids);
    setSeedOff(true); // the snapshot's copies of those cards must not stand in for them
    setJobs((prev) => prev.filter((j) => !(j.dbId && gone.has(j.dbId))));
    return cleared;
  }, []);

  // rows moved to Trash leave at once (the route's answer follows; Realtime confirms)
  const dropRows = useCallback((ids: readonly string[]) => {
    const gone = new Set(ids);
    setSeedOff(true); // the snapshot's copies of those cards must not stand in for them
    setJobs((prev) => (prev.some((j) => j.dbId && gone.has(j.dbId)) ? prev.filter((j) => !(j.dbId && gone.has(j.dbId))) : prev));
  }, []);

  // OP8 (D1): rows the lists read lite, read whole by id (what the Lightbox shows: Made from, Info) and merged — a whole
  // row replaces its lite one; a later lite read leaves a finished row whole (jobs.ts mergeOnto). Ids already asked for
  // are not asked again while their read is out; a failed read can be asked again.
  const asking = useRef<Set<string>>(new Set());
  const whole = useCallback(async (ids: readonly string[]) => {
    const todo = [...new Set(ids)].filter((id) => !asking.current.has(id)).slice(0, ACTIVE_READ_MAX);
    if (!todo.length) return;
    todo.forEach((id) => asking.current.add(id));
    try {
      const { data } = await readRows(todo);
      if (data?.length) setJobs((prev) => mergeRows(prev, data as GenRow[]));
    } catch {
      // the next open asks again
    } finally {
      todo.forEach((id) => asking.current.delete(id));
    }
  }, []);

  // `jobs` = what the feed shows (the state, plus the snapshot until live); setJobs / patch act on the state
  return { jobs: shown, setJobs, patch, clearFailed, dropRows, refresh, loadOlder, olderOf, floorOf, whole, firstMarks };
}
