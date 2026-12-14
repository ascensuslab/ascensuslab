"use client";

// DP1: one download in the running-jobs tray (RunTray) — what it is ("All generations · 20 pictures"), where it stands
// ("Fetching 7 of 20 · 34 MB" · "Zipping 45%" · "Downloaded · 20 files · 98 MB"), the kit's live bar (PG1: ink filling
// the edge, the sweep while the files are got ready), the files that did not make it, by name (red; the hover lists each
// with its reason), and a note under the end ("2 not finished, left out"). The × once it has ended. The words and the
// bar: src/lib/downloads/model.ts.

import { ProgressBar } from "@/components/ui/ProgressBar";
import { TRAY_COPY } from "@/lib/runTray/model";
import { dlFailedLineOf, dlFractionOf, dlLineOf, dlStatusOf, isEnded, type DlJob } from "@/lib/downloads/model";

/** an arrow into a tray (the set bars' Download glyph, on the tray's 16 grid) */
export function DownloadGlyph() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2.5v7.5M5 7l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 10.5v1.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5v-1.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function DownloadRow({ j, onGone }: { j: DlJob; onGone: () => void }) {
  const line = dlLineOf(j);
  const fail = dlFailedLineOf(j);
  const ended = isEnded(j);
  return (
    <li className="rt-row rt-dl" data-status={dlStatusOf(j)}>
      <div className="rt-go" title={j.zipName ?? undefined}>
        <span className="rt-th">
          <DownloadGlyph />
        </span>
        <span className="rt-tx">
          <span className="rt-t">{j.title}</span>
          <span className="rt-l">
            <i className="rt-dot" aria-hidden="true" />
            <span className="rt-lt" title={line}>
              {line}
            </span>
          </span>
          {!ended && <ProgressBar pct={j.phase === "prepare" ? null : dlFractionOf(j) * 100} sweep={j.phase === "prepare"} label={line} />}
          {fail && (
            <span className="rt-fail" title={fail.all}>
              {fail.line}
            </span>
          )}
          {ended && j.note && <span className="rt-note">{j.note}</span>}
        </span>
      </div>
      {ended && (
        <button type="button" className="rt-x" aria-label={TRAY_COPY.dismiss} title={TRAY_COPY.dismiss} onClick={onGone}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </li>
  );
}
