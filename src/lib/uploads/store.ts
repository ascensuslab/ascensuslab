// SU1: the uploads under way and just ended, in this tab — the one store Saved's upload reports to
// (src/components/saved/savedUpload.ts), read by the running-jobs tray (RunTray's upload rows). Nothing is kept past a
// reload: an upload lives in this tab. The shape and the words: ./model.ts. The downloads' store's shape (DP1).
//   startUpload(init) → a handle: bytes(n) · fileDone() · fileFailed(name, why, sent) · end() · fail(why)
// The bytes are told to the tray at most every 120 ms; a file filed, a file failed and the end at once.
// No React here: the tray's hook is src/components/runTray/useUploads.ts.

import { isUpEnded, newUpJob, trimUpJobs, type UpJob } from "./model";

let jobs: UpJob[] = [];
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
function put(id: string, f: (j: UpJob) => UpJob, now: boolean) {
  let hit = false;
  jobs = jobs.map((j) => (j.id === id ? ((hit = true), f(j)) : j));
  if (!hit) return;
  if (now) tell();
  else tellSoon();
}

export type UpHandle = {
  id: string;
  /** the bytes gone up so far, in all */
  bytes: (n: number) => void;
  /** one file up and filed in the folder */
  fileDone: () => void;
  /** one file left out — listed by name on the row; `sent` = it was one of the files sent (not refused before) */
  fileFailed: (name: string, why: string, sent: boolean) => void;
  /** every file dealt with */
  end: () => void;
  /** nothing came of it */
  fail: (why: string) => void;
};

let seq = 0;
export function startUpload(init: { title: string; folder: { id: string; path: string }; total: number; totalBytes: number }): UpHandle {
  const id = `up-${Date.now().toString(36)}-${++seq}`;
  jobs = trimUpJobs([newUpJob({ ...init, id, now: Date.now() }), ...jobs]);
  tell();
  return {
    id,
    bytes: (n) => put(id, (j) => ({ ...j, bytes: Math.max(j.bytes, Math.min(j.totalBytes, n)) }), false),
    fileDone: () => put(id, (j) => ({ ...j, done: j.done + 1 }), true),
    fileFailed: (name, why, sent) => put(id, (j) => ({ ...j, lost: j.lost + (sent ? 1 : 0), failed: [...j.failed, { name, why }] }), true),
    end: () => put(id, (j) => (isUpEnded(j) ? j : { ...j, phase: j.done === 0 && j.total > 0 ? "failed" : "done", error: j.done === 0 && j.total > 0 ? (j.failed[0]?.why ?? null) : null, endedAt: Date.now() }), true),
    fail: (why) => put(id, (j) => (isUpEnded(j) ? j : { ...j, phase: "failed", error: why, endedAt: Date.now() }), true),
  };
}

/** take these rows away (the ×, Clear finished) */
export function dismissUploads(ids: readonly string[]) {
  const gone = new Set(ids);
  const next = jobs.filter((j) => !gone.has(j.id));
  if (next.length === jobs.length) return;
  jobs = next;
  tell();
}

/** hear every change (useSyncExternalStore's subscribe) */
export function subscribeUploads(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}
/** the uploads, newest first (the same array until something changes) */
export const uploadsNow = (): UpJob[] => jobs;
