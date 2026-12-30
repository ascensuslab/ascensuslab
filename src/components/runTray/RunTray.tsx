"use client";

// NT1: the running-jobs tray, bottom right on every page of the app (mounted once by the shell, AppShell). Its rows:
// what the signed-in person has running, waiting for them, or finished since (a finished row stays until its × — or
// « Clear finished »); a click on a row goes back to it (the row's href: the Studio with that try on show, Seedance
// creative with the prompt in the box, else the run in History). The rules: src/lib/runTray/model.ts; the data:
// ./useRunTray.ts; the look: ./runTray.css, loaded by (app)/layout.tsx like search.css (the popup glass of the kit, radius 8; the status dots are its colours).
// DP1 (2026-12-14): the downloads of this tab are its rows too, on top (./DownloadRow.tsx; src/lib/downloads/ — every
// zip the app builds reports there): "N downloading" leads the head, a folded tray shows the download's own line and bar
// in its head, Clear finished takes ended downloads too; on the phone a download shows above the Select bar.
// SU1 (2026-12-17): the uploads into Saved of this tab the same way, above the downloads (./UploadRow.tsx;
// src/lib/uploads/): "N uploading" leads the head, a folded tray shows the one transfer under way in its head.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTeam } from "@/lib/useTeam";
import { useIsPhone } from "@/lib/useIsPhone";
import { isResizedUrl } from "@/lib/smallPicture";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import { TRAY_COPY, TRAY_ROWS, isMoving, trayLineOf, type TrayRun } from "@/lib/runTray/model";
import { useRunTray } from "./useRunTray";
import { DownloadRow } from "./DownloadRow";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { dismissDownloads } from "@/lib/downloads/store";
import { useDownloads } from "./useDownloads";
import { DL_COPY, dlFractionOf, dlLineOf, dlStatusOf, isEnded, type DlJob } from "@/lib/downloads/model";
import { UploadRow } from "./UploadRow";
import { useUploads } from "./useUploads";
import { dismissUploads } from "@/lib/uploads/store";
import { UP_COPY, isUpEnded, upFractionOf, upLineOf, upStatusOf, type UpJob } from "@/lib/uploads/model";

const VIDEO_RE = /\.(mp4|webm|mov)(\?|#|$)/i;

/** the row's picture: a picture's small copy, a video's still; null = the glyph */
function stillSrc(r: TrayRun): string | null {
  if (!r.still) return null;
  return VIDEO_RE.test(r.still) ? posterUrlOf(r.still) : thumbUrl(r.still, 200);
}

function Glyph({ makes }: { makes: TrayRun["makes"] }) {
  if (makes === "video")
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <rect x="2" y="3.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d="M11 7l3-2v6l-3-2z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  if (makes === "text")
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 4.5h10M3 8h10M3 11.5h6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3 11.5l3.2-3.2 2.3 2.3 1.7-1.7 2.8 2.8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

function Still({ r }: { r: TrayRun }) {
  const src = stillSrc(r);
  const [bad, setBad] = useState<string | null>(null);
  return (
    <span className="rt-th">
      {src && bad !== src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a 40 px still from our storage's resizer
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={(e) => {
            if (isResizedUrl(e.currentTarget.src)) thumbFallback(e);
            else setBad(src);
          }}
        />
      ) : (
        <Glyph makes={r.makes} />
      )}
    </span>
  );
}

function Row({ r, now, onGone }: { r: TrayRun; now: number; onGone: () => void }) {
  const line = trayLineOf(r, now);
  return (
    <li className="rt-row" data-status={r.status}>
      <Link href={r.href} className="rt-go" prefetch={false} title={r.error ?? undefined}>
        <Still r={r} />
        <span className="rt-tx">
          <span className="rt-t">{r.title}</span>
          <span className="rt-l">
            <i className="rt-dot" aria-hidden="true" />
            <span className="rt-lt">{r.characterName && r.status !== "failed" ? `${line} · ${r.characterName}` : line}</span>
          </span>
        </span>
      </Link>
      <button type="button" className="rt-x" aria-label={TRAY_COPY.dismiss} title={TRAY_COPY.dismiss} onClick={onGone}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
    </li>
  );
}

export default function RunTray() {
  const actorId = useTeam().actor.id;
  const t = useRunTray(actorId);
  const { rows, now, dismiss, fold } = t;
  const downloads = useDownloads();
  const uploads = useUploads();
  // the phone starts folded (the tray would cover the bar), the desktop open; a fold pressed is kept either way
  const phone = useIsPhone();
  const folded = t.folded ?? phone;
  const [all, setAll] = useState(false);
  const box = useRef<HTMLElement | null>(null);

  // the toasts stand above the tray (they share its corner): its height as a CSS variable
  const shown = rows.length > 0 || downloads.length > 0 || uploads.length > 0;
  useEffect(() => {
    const el = box.current;
    const root = document.documentElement;
    if (!shown || !el) {
      root.style.removeProperty("--rt-h");
      return;
    }
    const ro = new ResizeObserver(() => root.style.setProperty("--rt-h", `${Math.ceil(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--rt-h");
    };
  }, [shown]);

  if (!shown) return null;
  const moving = rows.filter((r) => isMoving(r.status)).length;
  const waiting = rows.filter((r) => r.status === "paused").length;
  const ended = rows.filter((r) => r.status === "done" || r.status === "failed");
  const failedN = ended.filter((r) => r.status === "failed").length;
  const dlMoving = downloads.filter((j) => !isEnded(j));
  const dlEnded = downloads.filter(isEnded);
  const dlFailedN = dlEnded.filter((j) => dlStatusOf(j) === "failed").length;
  const upMoving = uploads.filter((j) => !isUpEnded(j));
  const upEnded = uploads.filter(isUpEnded);
  const upFailedN = upEnded.filter((j) => upStatusOf(j) === "failed").length;
  // folded, the head shows the one transfer under way (its line and bar); else the counts, uploads and downloads first
  const oneMoving = upMoving.length + dlMoving.length === 1;
  const upHead = folded && oneMoving && upMoving.length ? upMoving[0] : null;
  const dlHead = folded && oneMoving && dlMoving.length ? dlMoving[0] : null;
  const head = upHead
    ? upLineOf(upHead)
    : dlHead
      ? dlLineOf(dlHead)
      : [UP_COPY.head(upMoving.length), DL_COPY.head(dlMoving.length), TRAY_COPY.head(moving, waiting, ended.length + dlEnded.length + upEnded.length)].filter(Boolean).join(" · ");
  const state = moving || dlMoving.length || upMoving.length ? "running" : failedN || dlFailedN || upFailedN ? "failed" : waiting ? "paused" : "done";
  const items: { up: UpJob | null; dl: DlJob | null; run: TrayRun | null }[] = [
    ...uploads.map((up) => ({ up, dl: null, run: null })),
    ...downloads.map((dl) => ({ up: null, dl, run: null })),
    ...rows.map((run) => ({ up: null, dl: null, run })),
  ];
  const list = all ? items : items.slice(0, Math.max(TRAY_ROWS, dlMoving.length + upMoving.length));

  return (
    <aside className="rt-tray" ref={box} aria-label="Running and finished" data-folded={folded ? "" : undefined} data-dl={dlMoving.length || upMoving.length ? "" : undefined}>
      <div className="rt-head">
        <button type="button" className="rt-fold" onClick={() => fold(!folded)} aria-expanded={!folded} title={folded ? TRAY_COPY.unfold : TRAY_COPY.fold}>
          <i className="rt-dot" data-status={state} aria-hidden="true" />
          <span className="rt-h">{head}</span>
          <svg className="rt-chev" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {dlHead && (
          <span className="rt-hbar">
            <ProgressBar pct={dlHead.phase === "prepare" ? null : dlFractionOf(dlHead) * 100} sweep={dlHead.phase === "prepare"} label={head} />
          </span>
        )}
        {upHead && (
          <span className="rt-hbar">
            <ProgressBar pct={upFractionOf(upHead) * 100} label={head} />
          </span>
        )}
        {!folded && ended.length + dlEnded.length + upEnded.length > 0 && (
          <button
            type="button"
            className="rt-clear"
            onClick={() => {
              dismiss(ended.map((r) => r.key));
              dismissDownloads(dlEnded.map((j) => j.id));
              dismissUploads(upEnded.map((j) => j.id));
            }}
          >
            {TRAY_COPY.clear}
          </button>
        )}
      </div>
      {!folded && (
        <>
          <ul className="rt-list" data-all={all ? "" : undefined}>
            {list.map(({ up, dl, run }) =>
              up ? (
                <UploadRow key={up.id} j={up} onGone={() => dismissUploads([up.id])} />
              ) : dl ? (
                <DownloadRow key={dl.id} j={dl} onGone={() => dismissDownloads([dl.id])} />
              ) : run ? (
                <Row key={run.key} r={run} now={now} onGone={() => dismiss([run.key])} />
              ) : null,
            )}
          </ul>
          {(all || items.length > list.length) && (
            <button type="button" className="rt-more" onClick={() => setAll((v) => !v)}>
              {all ? TRAY_COPY.less : TRAY_COPY.all(items.length)}
            </button>
          )}
        </>
      )}
    </aside>
  );
}
