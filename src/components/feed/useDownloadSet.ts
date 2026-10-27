"use client";

// Download a selection — the client flow (DL1, 2026-10-27 — opus5-changes/2026-10-27-download-set/BRIEF.md §B;
// docs/HAIRLINE_2026-10.md §12). The set bars' Download on the Feed, Saved and Trash:
//   1. the plan (POST /api/export/zip { …, plan: true } — free, writes nothing): every file of the set, named, sized
//   2. one file → it downloads directly (src/lib/download.ts downloadUrl — the original, as the lightbox's Download)
//   3. else the zips (src/lib/downloadSet.ts zipBatches: 50 files / 500 MB each) ONE AFTER ANOTHER: POST the batch, then
//      open the zip's URL as a navigation that downloads (an anchor click — never the zip as a blob in memory); the next
//      batch only after the previous answered. Several zips → the toast "Downloading 120 files in 3 zips".
// While busy the verb reads "Zipping…" and is off. A refusal → the error toast with the route's words; the set's rows
// that are not done → one toast line "{n} not finished, left out". Nothing else of the set changes (Select mode stays on).

import { useCallback, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { downloadUrl } from "@/lib/download";
import { downloadWords, isSingle, leftOutWords, zipBatches, type DownloadPlan } from "@/lib/downloadSet";
import { TRASH_COPY } from "@/lib/saved/trashModel";

const ROUTE = "/api/export/zip";
type Skipped = { id: string; why: string }[];

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch(ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out;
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

/** `kind`: what the ids are — generation rows (the Feed, the Trash) or saved reels (Saved) */
export function useDownloadSet(kind: "rows" | "saved" = "rows"): { download: (ids: readonly string[]) => Promise<void>; busy: boolean } {
  const [busy, setBusy] = useState(false);
  const live = useRef(false);
  const download = useCallback(
    async (ids: readonly string[]) => {
      if (!ids.length || live.current) return;
      live.current = true;
      setBusy(true);
      const key = kind === "rows" ? "ids" : "saved";
      try {
        const plan = await post<DownloadPlan>({ [key]: ids, plan: true });
        const left = new Set(plan.skipped.map((s) => s.id.split("#")[0])).size;
        if (isSingle(plan)) {
          await downloadUrl(plan.files[0].url);
        } else {
          const batches = zipBatches(plan.files);
          const words = downloadWords(plan.files.length, batches.length);
          if (words) toast({ kind: "ok", title: words });
          let first = 1;
          for (const b of batches) {
            const z = await post<{ url: string; files: number; skipped: Skipped }>({ [key]: b.map((f) => f.id), first, of: plan.files.length, pattern: plan.pattern });
            openDownload(z.url);
            first += b.length;
          }
        }
        if (left) toast({ kind: "ok", title: leftOutWords(left) });
      } catch (e) {
        toast({ kind: "err", title: TRASH_COPY.notDownloaded, detail: e instanceof Error ? e.message : String(e) });
      } finally {
        live.current = false;
        setBusy(false);
      }
    },
    [kind],
  );
  return { download, busy };
}
