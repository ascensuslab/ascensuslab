"use client";

// The Studio's front door, `/studio`. Four tiles (Wan 3.0 · Seedance 2.5 · Image · Carousel), each a link to its mode's
// screen with nothing loaded; under them Continue (one row per mode that has a draft — the four localStorage drafts, read
// after mount) and Recent runs (GET /api/workflows/runs?limit=40 → the Studio's kinds, prepared runs left out, newest 8;
// thumbs from fetchRunThumbs; a running one blurred with a spinner, re-read every 20 s while one runs). The words and the
// rules are doorView.ts (pure — the golden renders <DoorView/> from given rows). Phone (≤ 700): the tiles 2 across, the
// sections stacked, the runs 4 across.
// Each tile is a Characters card — the picture on top (3:4), the name (Wan and Seedance with their 16 px logo before
// it), the line, the "takes" line under it; no chevron (the whole card is the link). Its look is door/door.css (the
// .ch-card values copied), loaded by app/(app)/studio/page.tsx; the layout around it is studio.css's.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/shell/AppShell";
import { listRuns, type RunSummary } from "@/lib/workflows/client";
import { fetchRunThumbs } from "@/components/runs/useRunData";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import * as St from "@/components/studio/useStudio";
import { STUDIO_PATHS, type StudioPath } from "@/components/studio/studioView";
import {
  DOOR_COPY, DOOR_TILES, continueRowsOf, doorRunsOf, draftKeyOf, recentRunsOf, studioUserOf, type ContinueRow, type RecentRun,
} from "@/components/studio/door/doorView";

function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** the door, pure: `rows` / `runs` null = still reading (an empty box of the same height, so nothing jumps) */
export function DoorView({ rows, runs }: { rows: ContinueRow[] | null; runs: RecentRun[] | null }) {
  return (
    <div className="sd" data-door>
      <header className="sd-hd">
        <h1>{DOOR_COPY.title}</h1>
        <span>{DOOR_COPY.sub}</span>
      </header>
      <nav className="sd-cards" aria-label={DOOR_COPY.tilesLabel}>
        {DOOR_TILES.map((t) => (
          <Link key={t.path} href={t.href} className="sd-card" data-tile={t.path}>
            <span className="pic">
              {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 9:16 still from public/, shown 3:4 (cover) */}
              <img src={t.picture} alt="" />
              {t.dots > 0 && (
                <span className="dots" aria-hidden="true">
                  {Array.from({ length: t.dots }, (_, i) => (
                    <i key={i} />
                  ))}
                </span>
              )}
            </span>
            <span className="body">
              <span className="name">
                {t.mark && (
                  // eslint-disable-next-line @next/next/no-img-element -- the model's logo from public/studio/marks/, 16 px, drawn as is
                  <img className="mark" src={t.mark} alt="" draggable={false} />
                )}
                <span className="t">{t.name}</span>
              </span>
              <span className="line">{t.line}</span>
              <span className="last">{t.takes}</span>
            </span>
          </Link>
        ))}
      </nav>
      <div className="sd-below">
        {/* no drafts: no Continue box — Recent runs takes the whole row */}
        {(rows === null || rows.length > 0) && (
        <section className="sd-sec" aria-label={DOOR_COPY.continue}>
          <div className="sd-h2">
            <h2>{DOOR_COPY.continue}</h2>
            {rows && rows.length > 0 && <span>{DOOR_COPY.onePerMode}</span>}
          </div>
          {rows === null ? (
            <div className="sd-wait" />
          ) : rows.length ? (
            <div className="sd-rows">
              {rows.map((r) => (
                <Link key={r.path} href={r.href} className="sd-row" data-continue={r.path}>
                  {r.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a storage thumb (thumbUrl), its fallback the original
                    <img className="th" src={thumbUrl(r.thumb, 64)} alt="" onError={thumbFallback} />
                  ) : (
                    <span className="th" />
                  )}
                  <span className="tx">
                    <span className="l1">
                      {r.mode} <span>· {r.rest}</span>
                    </span>
                    {r.line && <span className="l2">{r.line}</span>}
                  </span>
                  {r.when && <span className="when">{r.when}</span>}
                  <Chevron />
                </Link>
              ))}
            </div>
          ) : (
            <div className="sd-empty">{DOOR_COPY.continueEmpty}</div>
          )}
        </section>
        )}
        <section className={`sd-sec${rows && rows.length === 0 ? " wide" : ""}`} aria-label={DOOR_COPY.recent}>
          <div className="sd-h2">
            <h2>{DOOR_COPY.recent}</h2>
            <Link href="/history">{DOOR_COPY.allHistory}</Link>
          </div>
          {runs === null ? (
            <div className="sd-wait" />
          ) : runs.length ? (
            <div className="sd-runs">
              {runs.map((r) => (
                <Link key={r.id} href={r.href} title={r.title} className={`sd-run${r.running ? " running" : ""}`} data-run={r.id}>
                  <span className="th">
                    {r.thumb && (
                      // eslint-disable-next-line @next/next/no-img-element -- a storage thumb (thumbUrl), its fallback the original
                      <img src={thumbUrl(r.thumb, 200)} alt="" onError={thumbFallback} />
                    )}
                    {r.running && <span className="spin" aria-hidden="true" />}
                  </span>
                  <span className="m">{r.who}</span>
                  <span className={`w${r.failed ? " red" : ""}`}>{r.when}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="sd-empty">{DOOR_COPY.recentEmpty}</div>
          )}
        </section>
      </div>
    </div>
  );
}

/** the four drafts as stored (read once after mount — the server has no localStorage) */
function useDrafts(user: string): { drafts: Partial<Record<StudioPath, unknown>>; now: number } | null {
  const [got, setGot] = useState<{ drafts: Partial<Record<StudioPath, unknown>>; now: number } | null>(null);
  useEffect(() => {
    const drafts: Partial<Record<StudioPath, unknown>> = {};
    for (const p of STUDIO_PATHS) {
      try {
        const raw = localStorage.getItem(draftKeyOf(user, p));
        drafts[p] = raw ? JSON.parse(raw) : null;
      } catch {
        drafts[p] = null; // private mode / a bad value: no row
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-time read of localStorage, after mount
    setGot({ drafts, now: Date.now() });
  }, [user]);
  return got;
}

/** how many recent runs show when Recent runs has the whole row (no drafts) */
const RECENT_WIDE = 12;

/** the door's runs and their thumbs; re-read every 20 s while one of them runs */
function useRecentRuns(): { runs: RunSummary[]; thumbs: Record<string, string[]>; now: number } | null {
  const [got, setGot] = useState<{ runs: RunSummary[]; thumbs: Record<string, string[]>; now: number } | null>(null);
  useEffect(() => {
    let on = true;
    let t: ReturnType<typeof setTimeout> | null = null;
    const read = async () => {
      try {
        const runs = doorRunsOf((await listRuns({ limit: 40 })).runs ?? [], RECENT_WIDE);
        const thumbs = await fetchRunThumbs(runs.map((r) => ({ id: r.id, batch: r.itemCount != null })), 1).catch(() => ({}));
        if (!on) return;
        setGot({ runs, thumbs, now: Date.now() });
        if (runs.some((r) => r.status === "running" || r.status === "queued")) t = setTimeout(read, 20_000);
      } catch {
        if (on) setGot((g) => g ?? { runs: [], thumbs: {}, now: Date.now() });
      }
    };
    void read();
    return () => {
      on = false;
      if (t) clearTimeout(t);
    };
  }, []);
  return got;
}

export default function StudioDoor() {
  const user = studioUserOf(useAccount());
  const drafts = useDrafts(user);
  const runs = useRecentRuns();
  // her name on a Continue row (the Studio's one read of the characters)
  useEffect(() => St.ensureCharacters(), []);
  const characters = St.useStudioStore().characters;
  const nameOf = (id: string) => characters?.find((c) => c.id === id)?.name ?? null;
  const rows = drafts ? continueRowsOf(drafts.drafts, nameOf, drafts.now) : null;
  return <DoorView rows={rows} runs={runs ? recentRunsOf(runs.runs, runs.thumbs, runs.now, rows && rows.length === 0 ? RECENT_WIDE : 8, nameOf) : null} />;
}
