// SU1 (2026-12-17, docs/changes/2026-12-17-saved-upload-su1.md): an upload of files from the computer into a Saved folder
// shows its progress as a row of the running-jobs tray (bottom right, RunTray), as a download does (DP1): where it goes
// and how many ("Aria / Reels · 12 files"), "Uploading 7 of 12 · 34 of 98 MB" with the kit's live bar, then "Uploaded ·
// 12 files · 98 MB" (a click opens the folder) — a file that could not go up is named, in red, never dropped quietly.
// PURE (no React, no browser): the job's shape, its words and its bar. The store: ./store.ts; the runner that feeds it:
// src/components/saved/savedUpload.ts. `npm run saved-upload:golden` runs it as is.

import { mbOf } from "@/lib/downloads/model";

/** sending the files (and filing each in the folder as it lands) · done · failed (nothing came of it) */
export type UpPhase = "upload" | "done" | "failed";
export type UpFailed = { name: string; why: string };

export type UpJob = {
  id: string;
  /** "Aria / Reels · 12 files" */
  title: string;
  /** where they go (the row's click opens it) */
  folder: { id: string; path: string };
  phase: UpPhase;
  /** the files sent in all */
  total: number;
  /** filed in the folder (up AND saved there) */
  done: number;
  /** of `total`, the files that did not make it (each also in `failed`) */
  lost: number;
  /** the bytes gone up so far, of `totalBytes` */
  bytes: number;
  totalBytes: number;
  /** every file left out, by name: refused before sending (a type, a size) or failed on the way */
  failed: UpFailed[];
  /** the whole upload failed: why */
  error: string | null;
  startedAt: number;
  endedAt: number | null;
};

export const isUpEnded = (j: Pick<UpJob, "phase">): boolean => j.phase === "done" || j.phase === "failed";

export function newUpJob(init: { id: string; title: string; folder: { id: string; path: string }; total: number; totalBytes: number; now: number }): UpJob {
  return { id: init.id, title: init.title, folder: init.folder, phase: "upload", total: Math.max(0, init.total), done: 0, lost: 0, bytes: 0, totalBytes: Math.max(0, init.totalBytes), failed: [], error: null, startedAt: init.now, endedAt: null };
}

export const UP_COPY = {
  uploading: "Uploading",
  uploaded: "Uploaded",
  failed: "Failed",
  notUp: "Not uploaded",
  /** the tray's head: "1 uploading" */
  head: (n: number) => (n ? `${n} uploading` : ""),
  open: (path: string) => `Open ${path}`,
} as const;

const count = (n: number) => n.toLocaleString("en-US");
const join = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(" · ");
/** under this the size says nothing ("0 MB"), so the line leaves it out */
const TINY_BYTES = 0.05 * 1024 * 1024;
/** "34 of 98 MB" (the unit said once when both share it) */
function bytesWords(j: UpJob): string {
  if (j.totalBytes < TINY_BYTES) return "";
  const [a, b] = [mbOf(Math.min(j.bytes, j.totalBytes)), mbOf(j.totalBytes)];
  const unit = (x: string) => x.slice(x.lastIndexOf(" ") + 1);
  return unit(a) === unit(b) ? `${a.slice(0, a.lastIndexOf(" "))} of ${b}` : `${a} of ${b}`;
}

/** The row's line: "Uploading 7 of 12 · 34 of 98 MB" · "Uploaded · 12 files · 98 MB" · "Uploaded 11 of 12 · 90 MB" ·
 *  "Failed · <why>". Pure. */
export function upLineOf(j: UpJob): string {
  switch (j.phase) {
    case "upload":
      return join(`${UP_COPY.uploading} ${count(Math.min(j.total, j.done + j.lost))} of ${count(j.total)}`, bytesWords(j));
    case "done": {
      const mb = j.totalBytes >= TINY_BYTES ? mbOf(j.bytes) : null;
      if (j.done >= j.total) return join(UP_COPY.uploaded, `${count(j.done)} ${j.done === 1 ? "file" : "files"}`, mb);
      return join(`${UP_COPY.uploaded} ${count(j.done)} of ${count(j.total)}`, mb);
    }
    case "failed":
      return join(UP_COPY.failed, j.error);
  }
}

/** how far it is, 0–1, by the bytes (a big video weighs what it weighs); 1 once ended. Pure. */
export function upFractionOf(j: UpJob): number {
  if (isUpEnded(j)) return 1;
  if (!j.totalBytes) return j.total ? j.done / j.total : 0;
  return Math.max(0, Math.min(1, j.bytes / j.totalBytes));
}

/** the row's dot: running · done · failed (every file failed, or the whole upload) · partly (some did not go) */
export function upStatusOf(j: UpJob): "running" | "done" | "failed" {
  if (j.phase === "upload") return "running";
  if (j.phase === "failed" || (j.done === 0 && j.total > 0)) return "failed";
  return j.failed.length ? "failed" : "done";
}

/** "Not uploaded: a.heic, b.mov +3" and every one with its reason (the hover). null when none. Pure. */
export function upFailedLineOf(j: Pick<UpJob, "failed">, shown = 2): { line: string; all: string } | null {
  if (!j.failed.length) return null;
  const names = j.failed.map((f) => f.name || f.why);
  const more = names.length - shown;
  return {
    line: `${UP_COPY.notUp}: ${names.slice(0, shown).join(", ")}${more > 0 ? ` +${more}` : ""}`,
    all: j.failed.map((f) => (f.name ? `${f.name} — ${f.why}` : f.why)).join("\n"),
  };
}

/** how many ended uploads the tray keeps (the oldest goes first) */
export const UP_KEEP_ENDED = 8;
/** jobs newest first, the ended beyond UP_KEEP_ENDED dropped. Pure. */
export function trimUpJobs(jobs: readonly UpJob[]): UpJob[] {
  let ended = 0;
  return jobs.filter((j) => !isUpEnded(j) || ++ended <= UP_KEEP_ENDED);
}
