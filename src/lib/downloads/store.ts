// DP1: the downloads under way and just ended, in this tab — the one store every zip reports to (src/lib/zip.ts
// zipFiles, src/components/feed/useDownloadSet.ts), read by the running-jobs tray (RunTray's download rows). Nothing is
// kept past a reload: a download lives in this tab. The shape and the words: ./model.ts.
//   startDownload(init) → a handle: set(patch) · fileDone(bytes) · fileFailed(name, why) · end(patch?) · fail(why) · drop()
// Progress (bytes, parts) is told to the tray at most every 120 ms; a change of phase, a file failed and the end at once.
// No React here (the server zip's route imports src/lib/zip.ts, which reports to this store): the tray's hook is
// src/components/runTray/useDownloads.ts.

import { isEnded, newJob, trimJobs, type DlJob } from "./model";

let jobs: DlJob[] = [];
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function tell() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  for (const l of listeners) l();
}
function tellSoon() {
  if (!timer) timer = setTimeout(tell, 120);
}
function put(id: string, f: (j: DlJob) => DlJob, now: boolean) {
  let hit = false;
  jobs = jobs.map((j) => (j.id === id ? ((hit = true), f(j)) : j));
  if (!hit) return;
  if (now) tell();
  else tellSoon();
}

export type DlHandle = {
  id: string;
  /** anything of the job; a new phase is told at once */
  set: (patch: Partial<Omit<DlJob, "id" | "startedAt">>) => void;
  /** one file in (its bytes) */
  fileDone: (bytes: number) => void;
  /** one file that could not be fetched — listed by name on the row */
  fileFailed: (name: string, why: string) => void;
  /** the download is done (what is in the zip is what was counted) */
  end: (patch?: Partial<Pick<DlJob, "note" | "zipName">>) => void;
  /** nothing came of it */
  fail: (why: string) => void;
  /** take the row away (one file after all: it downloads directly, no zip) */
  drop: () => void;
};

let seq = 0;
export function startDownload(init: { title: string; total: number; where: DlJob["where"]; zipName?: string | null; totalBytes?: number | null; prepare?: string | null }): DlHandle {
  const id = `dl-${Date.now().toString(36)}-${++seq}`;
  jobs = trimJobs([newJob({ ...init, id, now: Date.now() }), ...jobs]);
  tell();
  return {
    id,
    set: (patch) => put(id, (j) => ({ ...j, ...patch }), patch.phase !== undefined),
    fileDone: (bytes) => put(id, (j) => ({ ...j, done: j.done + 1, bytes: j.bytes + Math.max(0, bytes) }), false),
    fileFailed: (name, why) => put(id, (j) => ({ ...j, failed: [...j.failed, { name, why }] }), true),
    end: (patch) => put(id, (j) => (isEnded(j) ? j : { ...j, ...patch, phase: "done", partial: 0, endedAt: Date.now() }), true),
    fail: (why) => put(id, (j) => (isEnded(j) ? j : { ...j, phase: "failed", error: why, partial: 0, endedAt: Date.now() }), true),
    drop: () => dismissDownloads([id]),
  };
}

/** take these rows away (the ×, Clear finished) */
export function dismissDownloads(ids: readonly string[]) {
  const gone = new Set(ids);
  const next = jobs.filter((j) => !gone.has(j.id));
  if (next.length === jobs.length) return;
  jobs = next;
  tell();
}

/** hear every change (useSyncExternalStore's subscribe) */
export function subscribeDownloads(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}
/** the downloads, newest first (the same array until something changes) */
export const downloadsNow = (): DlJob[] => jobs;
