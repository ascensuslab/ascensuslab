// Job-feed model — extracted VERBATIM from StudioWorkspace (Phase R2 of the
// redesign) so the new studio and the old one share one implementation.
// Pure data + merge logic, no React.

type JobState = "submitting" | "queued" | "generating" | "done" | "error";

export type Job = {
  id: string; // React key: the DB row id once known, else a local uuid
  dbId?: string; // generations.id
  jobRef?: string; // the provider job ref: "atlas:{prediction}" (old image rows: RunPod "{endpoint}:{jobId}")
  seed: number;
  prompt: string;
  width: number;
  height: number;
  status: JobState;
  images?: string[];
  error?: string;
  startedAt: number;
  // Redesign extras (ledger columns) — carried through from the row when known.
  mode?: string | null;
  model?: string | null;
  completedAt?: number;
  params?: Record<string, unknown> | null;
  /** generations.character_id — the saved character the video was made with (R14) */
  characterId?: string | null;
};

// A generations row (hydration / Realtime payload) → the UI's Job shape.
export type GenRow = {
  id: string;
  provider_job_id: string | null;
  status: string;
  prompt: string | null;
  mode?: string | null;
  model?: string | null;
  params: Record<string, unknown> | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  completed_at?: string | null;
  character_id?: string | null;
  /** phase-ag soft hide (2026-09-26): set = not shown in the feed. Only Realtime payloads carry it
   *  (the selects filter on it instead of selecting it); undefined = live. */
  archived_at?: string | null;
  /** phase-ah "Clear failed" (2026-09-26): set = the user cleared this failed row from the Studio
   *  feed and the character pages (History still shows it). Same shape as archived_at: only
   *  Realtime payloads carry it; the selects filter on it. */
  dismissed_at?: string | null;
};

export const ROW_COLUMNS =
  "id, provider_job_id, status, prompt, mode, model, params, image_urls, error, created_at, completed_at, character_id";

export const HYDRATE_LIMIT = 100;
// Slow safety net while jobs are active: reconcile (DB↔Atlas) + refetch.
// Prod updates arrive via webhook→Realtime long before this fires; this covers
// Realtime hiccups and local dev, where Atlas can't reach a webhook.
export const FALLBACK_MS = 12_000;

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function rowToJob(row: GenRow): Job {
  return {
    id: row.id,
    dbId: row.id,
    jobRef: row.provider_job_id ?? undefined,
    seed: num(row.params?.seed) ?? 0,
    prompt: row.prompt ?? "",
    width: num(row.params?.width) ?? 1024,
    height: num(row.params?.height) ?? 1024,
    status:
      row.status === "completed"
        ? "done"
        : row.status === "failed"
          ? "error"
          : "generating",
    images: row.image_urls ?? undefined,
    error: row.error ?? undefined,
    startedAt: new Date(row.created_at).getTime(),
    mode: row.mode,
    model: row.model,
    completedAt: row.completed_at ? new Date(row.completed_at).getTime() : undefined,
    params: row.params,
    ...(row.character_id !== undefined ? { characterId: row.character_id } : {}),
  };
}

/** A Realtime UPDATE carries NO `params` when only small columns changed (status, image_urls):
 *  the big jsonb is TOASTed and logical replication sends it as "unchanged" — so the payload has
 *  params missing / null (R14: a Bulk video lost its character chip, length badge, … when its
 *  completion UPDATE arrived). Merge a row onto a known job keeping the params-derived fields. */
function mergeOnto(cur: Job, incoming: Job, row: GenRow): Job {
  const next: Job = { ...cur, ...incoming, id: cur.id };
  if (row.params == null && cur.params) {
    next.params = cur.params;
    next.seed = cur.seed;
    next.width = cur.width;
    next.height = cur.height;
  }
  if (row.character_id === undefined && cur.characterId !== undefined) next.characterId = cur.characterId;
  return next;
}

const STATUS_RANK: Record<JobState, number> = {
  submitting: 0,
  queued: 1,
  generating: 2,
  done: 3,
  error: 3,
};

// INVARIANT: one generation = exactly one card. An optimistic submit card and
// its DB counterpart (Realtime INSERT, hydration, reconcile refetch) can race
// in any order — the DB insert precedes the /api/generate response, so
// Realtime regularly wins. Collapse cards sharing a dbId into one: the
// further-along status wins, missing fields fill in from the other, and the
// first-rendered card keeps its React key so nothing remounts.
export function dedupeJobs(list: Job[]): Job[] {
  const byDb = new Map<string, number>();
  const out: Job[] = [];
  for (const j of list) {
    const at = j.dbId ? byDb.get(j.dbId) : undefined;
    if (at === undefined) {
      if (j.dbId) byDb.set(j.dbId, out.length);
      out.push(j);
      continue;
    }
    const cur = out[at];
    const adv = STATUS_RANK[j.status] >= STATUS_RANK[cur.status] ? j : cur;
    const other = adv === j ? cur : j;
    out[at] = {
      ...other,
      ...adv,
      id: cur.id,
      // a row heard without its params (a Realtime UPDATE, see mergeOnto) keeps the other's
      params: adv.params ?? other.params,
      ...(adv.params ? {} : { width: other.width, height: other.height }),
      characterId: adv.characterId ?? other.characterId,
      jobRef: adv.jobRef ?? other.jobRef,
      images: adv.images ?? other.images,
      error: adv.error ?? other.error,
      seed: adv.seed || other.seed,
      prompt: adv.prompt || other.prompt,
    };
  }
  return out;
}

// Merge DB rows into the job list: update matching jobs in place (by dbId, or
// by jobRef for optimistic entries whose insert we haven't heard back for),
// prepend rows we've never seen, then collapse any duplicates.
export function mergeRows(prev: Job[], rows: GenRow[]): Job[] {
  let next = prev;
  const fresh: Job[] = [];
  for (const row of rows) {
    const incoming = rowToJob(row);
    const at = next.findIndex(
      (j) => j.dbId === row.id || (!!j.jobRef && j.jobRef === row.provider_job_id),
    );
    if (at >= 0) {
      next = next.slice();
      next[at] = mergeOnto(next[at], incoming, row);
    } else {
      fresh.push(incoming);
    }
  }
  fresh.sort((a, b) => b.startedAt - a.startedAt);
  return dedupeJobs(fresh.length ? [...fresh, ...next] : next);
}

/** Video results: mode "video" rows, or any mp4/webm output. */
export function isVideoJob(j: Job): boolean {
  if (j.mode === "video") return true;
  if (j.prompt.startsWith("[video]")) return true;
  const url = j.images?.[0];
  return !!url && /\.(mp4|webm)(\?|$)/i.test(url);
}
