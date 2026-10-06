"use client";

// The Bulk bar in upscale mode (2026-09-30, Bulk › Upscale · BytePlus — opus5-changes/2026-09-30-bulk-upscale/
// PLAN.md): Studio › Upscale's bar (UpscaleBar) for a batch, under the same mode drop-up (BulkTabs), in the
// Bulk bars' shell (236 px · stack 262 · the middle · line · the wide run column 210, as BulkBar /
// BulkPhotoBar). Studio's parts, by their classes (stone.css "upscale 2026-09-30" — UpscaleBar's JSX is
// inline in a Studio file, not exported):
//   Stack: Bulk › Clips' batch stack (.st-bstack — the first four clips as 2×2 minis, a click adds clips;
//     "12 clips · 4:12 total") with Studio's Output card (.st-uout, display only: "720p · 60 fps ·
//     BytePlus") in the character's place. With clips selected in the grid the minis are the selection's.
//   Middle: Studio's facts (.st-upane): what goes in and what comes out — for the grid's selection (one
//     clip: its name, length, frame → the output, its cost; several: their count, length and cost), else
//     for every clip; empty = where clips come from. The note under it: "New files · the source videos are
//     never changed", or a refused Queue's words (red — nothing staged is lost).
//   Run column: Studio's ONE Resolution cell (.st-cell.st-ures, a click cycles 720p → 1080p — the whole
//     batch), the batch's cost ("≈ $0.42", "12 clips · on your Atlas key"; the rate "$0.003 / s" before a
//     length is known), and "Queue 12 clips ⌘⏎". Blocked: the first reason takes the note's place; a click
//     (or ⌘⏎) explains — the file picker for no clips, the key dialog for no Atlas key. While the Queue
//     runs the pill says what runs ("Uploading 2 of 5…", "Creating the batch…").
// Keys (only while this bar is mounted): ⌘⏎ queues; Esc drops the grid's selection. State is the staging
// store (useBulk().upscale); this file lays it out.
// INSTANT (2026-10-06, docs/INSTANT.md): the four clip minis are poster stills — VideoStill, never the mp4 at rest.

import { useEffect, type ReactNode } from "react";
import { useBulk, UPSCALE_CLIPS_BLOCKER, WAN_KEY_BLOCKER, type StagedVideo } from "@/components/bulk/useBulkStaging";
import BulkTabs from "@/components/bulk/BulkTabs";
import VideoStill from "@/components/ui/VideoStill";
import { fmtClock } from "@/components/bar/RunColumn";
import { openAtlasKeyDialog } from "@/components/rail/AccountPopover";
import { toast } from "@/components/ui/feedback";
import { estUpscaleBatch } from "@/lib/bulkUpscale";
import { fmtUsdFlat } from "@/lib/pricing";

/** "$0.03" — a sub-cent figure keeps its third digit ("$0.006", the rate "$0.003"): Studio's UpscaleBar rule */
const usdShort = (usd: number) => (usd < 0.01 ? `$${usd.toFixed(3)}` : fmtUsdFlat(usd));
const clipsWord = (n: number) => (n === 1 ? "clip" : "clips");

/** The frames of these clips, said short: one size ("720×1280"), several ("3 sizes"), or none known. */
function framesOf(list: readonly StagedVideo[]): string | null {
  const sizes = new Set(list.filter((v) => v.width > 0 && v.height > 0).map((v) => `${v.width}×${v.height}`));
  if (sizes.size === 0) return null;
  return sizes.size === 1 ? [...sizes][0] : `${sizes.size} sizes`;
}

export default function BulkUpscaleBar({ selection, onClearSelection, onPickClips, onQueue }: {
  /** the clips selected in the grid (ids in grid order + "c-003" / "3 selected clips"); null = none */
  selection: { ids: string[]; label: string } | null;
  /** Esc: back to every clip */
  onClearSelection: () => void;
  /** opens the clip file picker */
  onPickClips: () => void;
  /** creates the batch and opens its monitor (only called when nothing blocks) */
  onQueue: () => void;
}) {
  const s = useBulk();
  const u = s.upscale;
  const n = u.clips.length;
  const sel = selection && selection.ids.length > 0 ? selection : null;
  const scoped = sel ? u.clips.filter((v) => sel.ids.includes(v.id)) : u.clips;
  const one = sel && scoped.length === 1 ? scoped[0] : null;
  const busy = u.phase !== "idle";

  // ── Queue, and why not ──
  const blocked = u.blockers[0];
  const explain = (why: string) => {
    if (why === UPSCALE_CLIPS_BLOCKER) onPickClips();
    else if (why === WAN_KEY_BLOCKER) openAtlasKeyDialog();
    else if (why.startsWith("Reading")) toast({ title: "Still reading the clips", detail: "Queue once their length is known" });
    else if (why.startsWith("Checking")) toast({ title: "Checking your Atlas key", detail: "a moment" });
    else toast({ title: "Not yet", detail: why });
  };
  const queue = () => {
    if (busy) return;
    if (blocked) explain(blocked);
    else onQueue();
  };

  // ── keys: ⌘⏎ queues; Esc drops the selection ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (document.querySelector(".rs-modal-ov")) return; // a dialog is open
        e.preventDefault();
        queue();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".rs-modal-ov")) return; // a dialog is up: it closes itself
      if (sel) onClearSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── the stack: the first four clips (the selection's) + the Output card ──
  const minis = scoped.slice(0, 4);
  const allSecs = u.clips.reduce((a, v) => a + (v.width !== 0 && v.duration > 0 ? v.duration : 0), 0);
  const stack = (
    <div className="st-bstack st-bustack">
      <div
        className="minis"
        role="button"
        tabIndex={0}
        title={n > 0 ? `${n} ${clipsWord(n)} · click to add more` : "Add clips"}
        aria-label="Add clips"
        onClick={onPickClips}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPickClips();
          }
        }}
      >
        {[0, 1, 2, 3].map((i) => {
          const v = minis[i];
          return v && v.width !== 0 ? (
            <div key={v.id} className="mini">
              <VideoStill src={v.url} thumbWidth={200} hoverPlay={false} className="flow" />
            </div>
          ) : (
            <div key={`e${i}`} className="mini empty" />
          );
        })}
      </div>
      <span className="sum">
        {sel ? (
          <>
            <span className="num on">{scoped.length}</span> selected ·{" "}
            <button type="button" className="st-link" title="Every clip · esc" onClick={onClearSelection}>
              All
            </button>
          </>
        ) : (
          <>
            <span className="num on">{n}</span> {clipsWord(n)} · <span className="num">{fmtClock(allSecs)}</span> total
          </>
        )}
      </span>
      <div className={`st-uout${n ? "" : " none"}`} aria-label={`Output: ${u.resolution} at ${u.fps} fps`}>
        <span className="role">Output</span>
        <b className="num">{u.resolution}</b>
        <span className="num">{u.fps} fps</span>
        <span className="en">BytePlus</span>
      </div>
    </div>
  );

  // ── the middle: what goes in, what comes out (the selection's, else every clip's) ──
  const est = estUpscaleBatch(scoped.map((v) => ({ seconds: v.width !== 0 && v.duration > 0 ? v.duration : null })));
  const frames = framesOf(scoped);
  const idOf = (v: StagedVideo) => `c-${String(u.clips.indexOf(v) + 1).padStart(3, "0")}`;
  const facts = (
    <div className="st-upane">
      <div className="st-upane-head">
        <span className="st-h">Upscale</span>
        <span className="s">
          BytePlus · standard · {u.fps} fps · high bitrate{sel ? ` · for ${sel.label}` : ""}
        </span>
      </div>
      <div className="st-upane-box">
        {n > 0 ? (
          <dl className="st-uprows">
            <dt>{one ? "clip" : "clips"}</dt>
            <dd title={one ? one.name : undefined}>
              {one ? (
                <>
                  <span className="num">{idOf(one)}</span> · {one.name}
                </>
              ) : sel ? (
                <>
                  <span className="num">{scoped.length}</span> selected of <span className="num">{n}</span>
                </>
              ) : (
                <>
                  <span className="num">{n}</span> {clipsWord(n)} · each one upscale
                </>
              )}
            </dd>
            <dt>length</dt>
            <dd className="num">
              {fmtClock(est.seconds)} {one ? "· the whole clip" : "total · every clip whole"}
              {est.unknown > 0 && ` · ${est.unknown} still reading`}
            </dd>
            <dt>frame</dt>
            <dd className="num">
              {frames ? `${frames} → ` : "→ "}
              {u.resolution} · {u.fps} fps
            </dd>
            <dt>cost</dt>
            <dd className="num">≈ {usdShort(est.usd)} · on your Atlas key</dd>
          </dl>
        ) : (
          <p className="st-upane-empty">
            Drop clips on the grid or click <b>Add clips</b> — or <b>Reuse</b> an upscale batch from History. Every clip is
            upscaled whole to {u.resolution} at {u.fps} fps.
          </p>
        )}
        {u.error ? (
          <span className="st-upane-note bad" title={u.error} role="alert">
            {u.error}
          </span>
        ) : (
          <span className="st-upane-note">New files · the source videos are never changed.</span>
        )}
      </div>
    </div>
  );

  // ── the run column (the whole batch) ──
  const known = n > 0 && u.cost.seconds > 0;
  const cost = known ? `≈ ${usdShort(u.cost.usd)}` : usdShort(u.usdPerSecond);
  const costNote: ReactNode = known ? (
    <>
      <span className="num">{n}</span> {clipsWord(n)} · on your Atlas key
      {u.cost.unknown > 0 && (
        <>
          {" "}· <span className="num">{u.cost.unknown}</span> unmeasured
        </>
      )}
    </>
  ) : (
    <>per second of video · on your Atlas key</>
  );
  const label: ReactNode =
    u.phase === "uploading" && u.uploadTotal > 0 ? (
      <span>
        Uploading <span className="num">{Math.min(u.uploadTotal, u.uploadedCount + 1)}</span> of <span className="num">{u.uploadTotal}</span>…
      </span>
    ) : busy ? (
      "Creating the batch…"
    ) : n > 0 ? (
      `Queue ${n} ${clipsWord(n)}`
    ) : (
      "Queue clips"
    );
  const run = (
    <div className="st-run wide st-urun">
      <button
        type="button"
        className="st-cell st-ures"
        title="Resolution · every clip · click to change"
        aria-label={`Resolution: ${u.resolution} · click to change`}
        disabled={busy}
        onClick={u.cycleResolution}
      >
        <span className="l">Resolution</span>
        <span className="num">{u.resolution}</span>
      </button>
      <div className="st-cost">
        <b>
          {cost}
          {!known && <small> / s</small>}
        </b>
        {blocked && !busy ? (
          <span className="why" title={blocked}>
            {blocked}
          </span>
        ) : (
          <span>{costNote}</span>
        )}
      </div>
      <div className="st-go">
        <button
          type="button"
          className="st-primary"
          aria-disabled={busy || blocked ? true : undefined}
          title={busy ? undefined : blocked}
          data-testid="bulk-upscale-queue"
          onClick={queue}
        >
          {label}
          {!busy && <span className="k">⌘⏎</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="st-bar-wrap">
      <BulkTabs />
      <div className="st-bar st-ubar st-bubar">
        {stack}
        <div className="st-bar-mid">{facts}</div>
        <div className="st-bar-sep" />
        {run}
      </div>
    </div>
  );
}
