"use client";

// NT1: the running-jobs tray, bottom right on every page of the app (mounted once by the shell, AppShell). Its rows:
// what the signed-in person has running, waiting for them, or finished since (a finished row stays until its × — or
// « Clear finished »); a click on a row goes back to it (the row's href: the Studio with that try on show, Seedance
// creative with the prompt in the box, else the run in History). The rules: src/lib/runTray/model.ts; the data:
// ./useRunTray.ts; the look: ./runTray.css, loaded by (app)/layout.tsx like search.css (the popup glass of the kit, radius 8; the status dots are its colours).

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTeam } from "@/lib/useTeam";
import { useIsPhone } from "@/lib/useIsPhone";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import { TRAY_COPY, TRAY_ROWS, isMoving, trayLineOf, type TrayRun } from "@/lib/runTray/model";
import { useRunTray } from "./useRunTray";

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
            if (/\/cdn-cgi\/image\//.test(e.currentTarget.src)) thumbFallback(e);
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
  // the phone starts folded (the tray would cover the bar), the desktop open; a fold pressed is kept either way
  const phone = useIsPhone();
  const folded = t.folded ?? phone;
  const [all, setAll] = useState(false);
  const box = useRef<HTMLElement | null>(null);

  // the toasts stand above the tray (they share its corner): its height as a CSS variable
  const shown = rows.length > 0;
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
  const head = TRAY_COPY.head(moving, waiting, ended.length);
  const state = moving ? "running" : failedN ? "failed" : waiting ? "paused" : "done";
  const list = all ? rows : rows.slice(0, TRAY_ROWS);

  return (
    <aside className="rt-tray" ref={box} aria-label="Running and finished" data-folded={folded ? "" : undefined}>
      <div className="rt-head">
        <button type="button" className="rt-fold" onClick={() => fold(!folded)} aria-expanded={!folded} title={folded ? TRAY_COPY.unfold : TRAY_COPY.fold}>
          <i className="rt-dot" data-status={state} aria-hidden="true" />
          <span className="rt-h">{head}</span>
          <svg className="rt-chev" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {!folded && ended.length > 0 && (
          <button type="button" className="rt-clear" onClick={() => dismiss(ended.map((r) => r.key))}>
            {TRAY_COPY.clear}
          </button>
        )}
      </div>
      {!folded && (
        <>
          <ul className="rt-list" data-all={all ? "" : undefined}>
            {list.map((r) => (
              <Row key={r.key} r={r} now={now} onGone={() => dismiss([r.key])} />
            ))}
          </ul>
          {rows.length > TRAY_ROWS && (
            <button type="button" className="rt-more" onClick={() => setAll((v) => !v)}>
              {all ? TRAY_COPY.less : TRAY_COPY.all(rows.length)}
            </button>
          )}
        </>
      )}
    </aside>
  );
}
