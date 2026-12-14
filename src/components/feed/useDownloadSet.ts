"use client";

// Download a selection — the client flow. The set bars' Download on the Feed, Saved and Trash:
//   1. the plan (POST /api/export/zip { …, plan: true } — free, writes nothing): every file of the set, named, sized
//   2. one file → it downloads directly (src/lib/download.ts downloadUrl — the original, as the lightbox's Download)
//   3. else the zips (src/lib/downloadSet.ts zipBatches: 50 files / 500 MB each) ONE AFTER ANOTHER: POST the batch, then
//      open the zip's URL as a navigation that downloads (an anchor click — never the zip as a blob in memory); the next
//      batch only after the previous answered.
// DP1 (2026-12-14): the download is a row of the running-jobs tray from the press (src/lib/downloads/): "Getting the
// files ready", then each zip's steps as the server makes it (the batch POSTed with `progress: true` answers NDJSON —
// files written of all, the megabytes of the plan's sizes, "Zip 2 of 3"), then "Downloaded · 20 files · 98 MB" — a file
// the server could not read named on the row, the set's rows not done ("2 not finished, left out") beside the result. A
// refusal = the row's "Failed · <the route's words>". While busy the verb reads "Zipping…" and is off. Nothing else of
// the set changes (Select mode stays on).

import { useCallback, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { downloadUrl } from "@/lib/download";
import { isSingle, leftOutWords, zipBatches, type DownloadPlan } from "@/lib/downloadSet";
import { dlTitleOf, readZipLine, splitLines } from "@/lib/downloads/model";
import { startDownload, type DlHandle } from "@/lib/downloads/store";

const ROUTE = "/api/export/zip";

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch(ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out;
}

/** One zip with its steps (`progress: true`): its lines told to the row as they come (`base` = the files and bytes of
 *  the zips before it) → the zip's URL and the files in it. A refusal (JSON with its status) or an `err` line throws. */
async function zipWithSteps(body: Record<string, unknown>, job: DlHandle, base: { done: number; bytes: number }): Promise<{ url: string; files: number; bytes: number }> {
  const res = await fetch(ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, progress: true }) });
  if (!res.ok || !res.body || !/ndjson/i.test(res.headers.get("content-type") ?? "")) {
    const out = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(out.error || `HTTP ${res.status}`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    const cut = splitLines(done ? `${rest}${value ?? ""}\n` : rest + value);
    rest = cut.rest;
    for (const raw of cut.lines) {
      const l = readZipLine(raw);
      if (!l) continue;
      if (l.t === "p") {
        bytes = l.bytes;
        job.set({ phase: "fetch", done: base.done + l.done, bytes: base.bytes + l.bytes });
      } else if (l.t === "skip") job.fileFailed(l.name, l.why);
      else if (l.t === "fin") job.set({ phase: "finish" });
      else if (l.t === "end") return { url: l.url, files: l.files, bytes };
      else throw new Error(l.error);
    }
    if (done) break;
  }
  throw new Error("the zip's answer stopped before its end");
}

/** open the zip as a navigation that downloads (the object is application/zip — the page stays) */
function openDownload(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** `kind`: what the ids are — generation rows (the Feed, the Trash) or saved reels (Saved); `from`: the page, the
 *  tray row's first words ("All generations · 20 pictures") */
export function useDownloadSet(kind: "rows" | "saved" = "rows", from = "Download"): { download: (ids: readonly string[]) => Promise<void>; busy: boolean } {
  const [busy, setBusy] = useState(false);
  const live = useRef(false);
  const download = useCallback(
    async (ids: readonly string[]) => {
      if (!ids.length || live.current) return;
      live.current = true;
      setBusy(true);
      const key = kind === "rows" ? "ids" : "saved";
      const job = startDownload({ title: from, total: ids.length, where: "server" });
      try {
        const plan = await post<DownloadPlan>({ [key]: ids, plan: true });
        const left = new Set(plan.skipped.map((s) => s.id.split("#")[0])).size;
        if (isSingle(plan)) {
          job.drop();
          await downloadUrl(plan.files[0].url);
          if (left) toast({ kind: "ok", title: leftOutWords(left) });
        } else {
          const batches = zipBatches(plan.files);
          // the megabytes in all: the sizes the plan knows (a size it could not read is most often a file that is gone)
          const known = plan.files.map((f) => f.bytes).filter((b): b is number => b !== null);
          const totalBytes = known.length ? known.reduce((a, b) => a + b, 0) : null;
          job.set({ title: dlTitleOf(from, plan.files.map((f) => f.name)), total: plan.files.length, totalBytes, phase: "fetch" });
          const base = { done: 0, bytes: 0 };
          let first = 1;
          for (const [k, b] of batches.entries()) {
            job.set({ phase: "fetch", zips: batches.length > 1 ? { at: k + 1, of: batches.length } : null });
            const z = await zipWithSteps({ [key]: b.map((f) => f.id), first, of: plan.files.length, pattern: plan.pattern }, job, base);
            openDownload(z.url);
            base.done += z.files;
            base.bytes += z.bytes;
            job.set({ done: base.done, bytes: base.bytes });
            first += b.length;
          }
          job.end({ note: left ? leftOutWords(left) : null });
        }
      } catch (e) {
        job.fail(e instanceof Error ? e.message : String(e));
      } finally {
        live.current = false;
        setBusy(false);
      }
    },
    [kind, from],
  );
  return { download, busy };
}
