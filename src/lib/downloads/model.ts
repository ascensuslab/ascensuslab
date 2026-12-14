// DP1 (2026-12-14, docs/changes/2026-12-14-download-progress-dp1.md): a download of several files shows its progress —
// the owner: "When I'm downloading multiple pictures, it should show progress of the download, when it's zipping and
// all." One shared piece for every zip the app builds: a row in the running-jobs tray (bottom right, RunTray) for each
// download, from the press to the end — getting the files ready, fetched N of M (and the megabytes), zipping, then done
// with what is in the zip, or what failed BY NAME (a file that could not be fetched is listed, never dropped quietly).
// Two zips feed it: the browser's (src/lib/zip.ts zipFiles — Trending's selection, a highlight, the Studio's picked
// tries, a carousel try, a History run) and the server's (POST /api/export/zip with `progress: true`, a line of NDJSON
// per step — the set bars of All generations, Saved and the Trash; src/components/feed/useDownloadSet.ts).
// PURE (no React, no browser): the job's shape, its words and its bar. The store that holds the jobs: ./store.ts.
// `npm run run-tray:golden` (section DP1) runs it as is.

/** where a job stands: getting the files ready (a copy to our storage, the server's list), fetching them (the server's
 *  zip: fetching = zipping, it streams), zipping (the browser's), finishing (the server writes the zip's end), done,
 *  failed (nothing came of it) */
export type DlPhase = "prepare" | "fetch" | "zip" | "finish" | "done" | "failed";

export type DlFailed = { name: string; why: string };

export type DlJob = {
  id: string;
  /** what it is: "All generations · 20 pictures" */
  title: string;
  /** the zip's file name when known (the row's hover) */
  zipName: string | null;
  /** who builds the zip: the browser (fetch, then zip) or the server (fetching is zipping) */
  where: "browser" | "server";
  phase: DlPhase;
  /** the words while getting ready ("Copying 8 of 20 to our storage"); null = DL_COPY.prepare */
  prepare: string | null;
  /** files in all, files fetched (or written into the server's zip) */
  total: number;
  done: number;
  /** the browser's files on their way: the parts fetched of each (0–1 each, summed) */
  partial: number;
  bytes: number;
  /** the megabytes in all when known (the server's list has every size) */
  totalBytes: number | null;
  /** the browser's zipping, 0–100 */
  zipPct: number;
  /** several zips (the server cuts 50 files / 500 MB a zip): the one being made */
  zips: { at: number; of: number } | null;
  failed: DlFailed[];
  /** a line under the result ("2 not finished, left out") */
  note: string | null;
  /** the whole download failed: why */
  error: string | null;
  startedAt: number;
  endedAt: number | null;
};

export const isEnded = (j: Pick<DlJob, "phase">): boolean => j.phase === "done" || j.phase === "failed";

/** a new job (the store stamps id and time) */
export function newJob(init: { id: string; title: string; total: number; where: DlJob["where"]; zipName?: string | null; totalBytes?: number | null; prepare?: string | null; now: number }): DlJob {
  return {
    id: init.id,
    title: init.title,
    zipName: init.zipName ?? null,
    where: init.where,
    phase: "prepare",
    prepare: init.prepare ?? null,
    total: Math.max(0, init.total),
    done: 0,
    partial: 0,
    bytes: 0,
    totalBytes: init.totalBytes ?? null,
    zipPct: 0,
    zips: null,
    failed: [],
    note: null,
    error: null,
    startedAt: init.now,
    endedAt: null,
  };
}

export const DL_COPY = {
  prepare: "Getting the files ready",
  fetching: "Fetching",
  zipping: "Zipping",
  finishing: "Finishing the zip",
  downloaded: "Downloaded",
  failed: "Failed",
  notIn: "Not in the zip",
  zipOf: (at: number, of: number) => `Zip ${at} of ${of}`,
  /** the tray's head: "1 downloading" */
  head: (n: number) => (n ? `${n} downloading` : ""),
} as const;

const count = (n: number) => n.toLocaleString("en-US");
/** 0 MB · 0.4 MB · 34 MB · 1.2 GB */
export function mbOf(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  if (mb < 0.05) return "0 MB";
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1)} MB`;
}
/** "34 of 98 MB" (the unit said once when both share it) · "34 MB" without the total · "" before any */
function bytesWords(j: DlJob): string {
  if (!j.totalBytes) return j.bytes >= 0.05 * 1024 * 1024 ? mbOf(j.bytes) : "";
  const [a, b] = [mbOf(Math.min(j.bytes, j.totalBytes)), mbOf(j.totalBytes)];
  const unit = (x: string) => x.slice(x.lastIndexOf(" ") + 1);
  return unit(a) === unit(b) ? `${a.slice(0, a.lastIndexOf(" "))} of ${b}` : `${a} of ${b}`;
}
const join = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(" · ");

/** the files dealt with: fetched or failed (a failed one counts as handled — "Fetching 21 of 21" ends the fetching) */
const handledOf = (j: DlJob): number => Math.min(j.total, j.done + j.failed.length);

/** The row's line: "Fetching 7 of 20 · 34 MB" · "Zipping 45%" · "Zip 2 of 3 · 57 of 120 · 290 of 600 MB" ·
 *  "Downloaded · 20 files · 98 MB" · "Downloaded 19 of 20 · 94 MB" (the failed ones by name on their own line, the note on
 *  its own) · "Failed · <why>". Pure. */
export function dlLineOf(j: DlJob): string {
  const zips = j.zips && j.zips.of > 1 && !isEnded(j) ? DL_COPY.zipOf(j.zips.at, j.zips.of) : null;
  switch (j.phase) {
    case "prepare":
      return join(zips, j.prepare ?? DL_COPY.prepare);
    case "fetch": {
      // several zips: "Zip 2 of 3" already says what is happening — the verb goes (the line fits the tray)
      const verb = zips ? "" : j.where === "server" ? `${DL_COPY.zipping} ` : `${DL_COPY.fetching} `;
      return join(zips, `${verb}${count(handledOf(j))} of ${count(j.total)}`, bytesWords(j));
    }
    case "zip":
      return join(zips, `${DL_COPY.zipping} ${Math.round(Math.max(0, Math.min(100, j.zipPct)))}%`);
    case "finish":
      return join(zips, DL_COPY.finishing);
    case "failed":
      return j.error ? `${DL_COPY.failed} · ${j.error}` : DL_COPY.failed;
    case "done": {
      const got = Math.max(0, j.done);
      const head = j.failed.length ? `${DL_COPY.downloaded} ${count(got)} of ${count(got + j.failed.length)}` : `${DL_COPY.downloaded} · ${count(got)} ${got === 1 ? "file" : "files"}`;
      return join(head, j.bytes > 0 ? mbOf(j.bytes) : "");
    }
  }
}

/** The bar, 0–1: the browser's fetching fills 90 % (files, the parts on their way counted), its zipping the rest; the
 *  server's zip by its megabytes when the sizes are known (else by files) up to 96 %, finishing 98 %; done 1. Pure. */
export function dlFractionOf(j: DlJob): number {
  const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  if (j.phase === "done") return 1;
  if (j.phase === "prepare" || j.phase === "failed") return 0;
  if (j.phase === "finish") return 0.98;
  if (j.where === "server") {
    const f = j.totalBytes ? j.bytes / j.totalBytes : j.total ? handledOf(j) / j.total : 0;
    return clamp(f) * 0.96;
  }
  if (j.phase === "zip") return 0.9 + clamp(j.zipPct / 100) * 0.1;
  return clamp(j.total ? (handledOf(j) + j.partial) / j.total : 0) * 0.9;
}

/** the row's dot: moving (amber) · done (green) · failed — nothing came, or some files did not (red) */
export function dlStatusOf(j: DlJob): "running" | "done" | "failed" {
  if (!isEnded(j)) return "running";
  return j.phase === "failed" || j.failed.length ? "failed" : "done";
}

/** "Not in the zip: 03_aria.png, 07_aria.png +2" — the failed files by name (the row's red line); the hover holds all,
 *  each with its reason. null when none. Pure. */
export function dlFailedLineOf(j: DlJob, shown = 2): { line: string; all: string } | null {
  if (!j.failed.length) return null;
  const names = j.failed.map((f) => f.name);
  const more = names.length - shown;
  return {
    line: `${DL_COPY.notIn}: ${names.slice(0, shown).join(", ")}${more > 0 ? ` +${more}` : ""}`,
    all: j.failed.map((f) => `${f.name} — ${f.why}`).join("\n"),
  };
}

const PICTURE_RE = /\.(png|jpe?g|webp|avif|gif|heic)$/i;
const VIDEO_RE = /\.(mp4|webm|mov|m4v)$/i;
/** "20 pictures" · "3 videos" · "12 files" — by the names' extensions (a URL's query dropped) */
export function filesNoun(names: readonly string[]): string {
  const bare = names.map((n) => n.split(/[?#]/)[0]);
  const n = bare.length;
  if (n && bare.every((x) => PICTURE_RE.test(x))) return `${count(n)} ${n === 1 ? "picture" : "pictures"}`;
  if (n && bare.every((x) => VIDEO_RE.test(x))) return `${count(n)} ${n === 1 ? "video" : "videos"}`;
  return `${count(n)} ${n === 1 ? "file" : "files"}`;
}
/** the row's title: "All generations · 20 pictures" */
export const dlTitleOf = (from: string, names: readonly string[]): string => join(from.trim(), filesNoun(names));

// ── the server zip's progress lines (POST /api/export/zip { …, progress: true }: NDJSON, one object a line) ──────────
/** p = files written and the files' bytes so far (this zip) · skip = a file that could not be read · fin = the files are
 *  in, the zip's end is being written · end = the zip is on our storage · err = it failed */
export type ZipLine =
  | { t: "p"; done: number; bytes: number }
  | { t: "skip"; name: string; why: string }
  | { t: "fin" }
  | { t: "end"; url: string; files: number }
  | { t: "err"; error: string };

/** One line as sent → the line, or null (a blank, a body from another build). Pure. */
export function readZipLine(raw: string): ZipLine | null {
  const s = raw.trim();
  if (!s) return null;
  let o: unknown;
  try {
    o = JSON.parse(s);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const txt = (v: unknown) => (typeof v === "string" ? v : null);
  if (r.t === "p" && num(r.done) !== null && num(r.bytes) !== null) return { t: "p", done: num(r.done)!, bytes: num(r.bytes)! };
  if (r.t === "skip" && txt(r.name) !== null) return { t: "skip", name: txt(r.name)!, why: txt(r.why) ?? "could not be read" };
  if (r.t === "fin") return { t: "fin" };
  if (r.t === "end" && txt(r.url) && num(r.files) !== null) return { t: "end", url: txt(r.url)!, files: num(r.files)! };
  if (r.t === "err") return { t: "err", error: txt(r.error) ?? "the zip failed" };
  return null;
}

/** Split a growing text into whole lines: → the lines done and the rest (a line still on its way). Pure. */
export function splitLines(buf: string): { lines: string[]; rest: string } {
  const at = buf.lastIndexOf("\n");
  if (at < 0) return { lines: [], rest: buf };
  return { lines: buf.slice(0, at).split("\n"), rest: buf.slice(at + 1) };
}

/** how many ended downloads the tray keeps (the oldest goes first) */
export const DL_KEEP_ENDED = 8;
/** Jobs newest first, the ended beyond DL_KEEP_ENDED dropped. Pure. */
export function trimJobs(jobs: readonly DlJob[]): DlJob[] {
  let ended = 0;
  return jobs.filter((j) => !isEnded(j) || ++ended <= DL_KEEP_ENDED);
}
