"use client";

// SU1: one upload into Saved in the running-jobs tray (RunTray) — where it goes and how many ("Aria / Reels · 12 files"),
// where it stands ("Uploading 7 of 12 · 34 of 98 MB" · "Uploaded · 12 files · 98 MB"), the kit's live bar, the files left
// out by name (red; the hover lists each with its reason). A click opens the folder; the × once it has ended. The words
// and the bar: src/lib/uploads/model.ts. A download's row's look (DownloadRow, DP1).

import Link from "next/link";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { TRAY_COPY } from "@/lib/runTray/model";
import { savedHref } from "@/components/saved/SaveRows";
import { UP_COPY, isUpEnded, upFailedLineOf, upFractionOf, upLineOf, upStatusOf, type UpJob } from "@/lib/uploads/model";

/** an arrow out of a tray (the Upload button's glyph, on the tray's 16 grid) */
export function UploadGlyph({ size }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...(size ? { width: size, height: size } : {})}>
      <path d="M8 10V2.5M5 5.5l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 10.5v1.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5v-1.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function UploadRow({ j, onGone }: { j: UpJob; onGone: () => void }) {
  const line = upLineOf(j);
  const fail = upFailedLineOf(j);
  const ended = isUpEnded(j);
  return (
    <li className="rt-row rt-dl rt-up" data-status={upStatusOf(j)}>
      <Link href={savedHref(j.folder.id)} className="rt-go" prefetch={false} title={UP_COPY.open(j.folder.path)}>
        <span className="rt-th">
          <UploadGlyph />
        </span>
        <span className="rt-tx">
          <span className="rt-t">{j.title}</span>
          <span className="rt-l">
            <i className="rt-dot" aria-hidden="true" />
            <span className="rt-lt" title={line}>
              {line}
            </span>
          </span>
          {!ended && <ProgressBar pct={upFractionOf(j) * 100} label={line} />}
          {fail && (
            <span className="rt-fail" title={fail.all}>
              {fail.line}
            </span>
          )}
        </span>
      </Link>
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
