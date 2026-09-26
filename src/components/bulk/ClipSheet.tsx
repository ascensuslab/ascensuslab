"use client";

// One clip's own settings (redesign 2026-09 §5 R2): a raised popover beside the clicked tile —
// Notes for Gemini / Extra instruction / Length (Auto · 0:12 | Custom 2–30 s) for THIS clip
// only; an empty field uses the batch's. "Use the batch’s" drops them all. It is the store's
// WanClipOverride (setOverride), unchanged: the batch body sends a clip's notes / extra /
// duration only when it has them. Esc or a click outside closes it.
// R8: it shows while exactly ONE clip is selected (a clip's outfit / background are edited in the
// Bulk bar). Holding ⇧ or ⌘/ctrl fades it and lets clicks through, so a tile under it can still
// join a shift / ⌘ selection.

import { useEffect, useRef, useState } from "react";
import type { StagedVideo, WanClipOverride, WanClipView } from "@/components/bulk/useBulkStaging";
import { LENGTH_MAX, LENGTH_MIN, fmtClock } from "@/components/bar/RunColumn";
import { clipId, firstFrame, hasOwnSettings } from "@/components/bulk/ClipGrid";
import { fmtUsdFlat } from "@/lib/pricing";
import { wanAutoDuration } from "@/lib/wan/settings";

const SHEET_W = 340;
const SHEET_H = 440;

/** Where the sheet opens: beside the tile (right, else left), inside the panel, above the bar. */
export function sheetPos(tile: DOMRect, panel: DOMRect): { left: number; top: number; maxHeight: number } {
  const x = tile.left - panel.left;
  const room = panel.width - 16;
  const left = x + tile.width + 10 + SHEET_W <= room ? x + tile.width + 10 : Math.max(16, x - 10 - SHEET_W);
  const floor = panel.height - 306; // above the bar (round 2: the 236 px bar, panels at bottom 306)
  const top = Math.max(16, Math.min(tile.top - panel.top, floor - SHEET_H));
  return { left, top, maxHeight: Math.max(200, floor - top) };
}

const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function Seconds({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Math.trunc(Number(draft));
    if (Number.isFinite(n) && draft.trim() !== "") onCommit(Math.min(LENGTH_MAX, Math.max(LENGTH_MIN, n)));
    setDraft(null);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      min={LENGTH_MIN}
      max={LENGTH_MAX}
      aria-label="This clip's length in seconds"
      value={draft ?? String(value)}
      onFocus={() => setDraft(String(value))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export default function ClipSheet({
  clip,
  index,
  ov,
  view,
  batch,
  pos,
  onChange,
  onReset,
  onClose,
}: {
  clip: StagedVideo;
  index: number;
  ov: WanClipOverride;
  view: WanClipView | undefined;
  /** the batch's values an empty field uses */
  batch: { notes: string; extra: string };
  pos: { left: number; top: number; maxHeight: number };
  onChange: (p: Partial<WanClipOverride>) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // ⇧ / ⌘ / ctrl held: the sheet steps aside (pointer-events none) for a range / toggle click
  const [pass, setPass] = useState(false);
  useEffect(() => {
    const sync = (e: KeyboardEvent) => setPass(e.shiftKey || e.metaKey || e.ctrlKey);
    const off = () => setPass(false);
    window.addEventListener("keydown", sync);
    window.addEventListener("keyup", sync);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", sync);
      window.removeEventListener("keyup", sync);
      window.removeEventListener("blur", off);
    };
  }, []);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current?.contains(t)) return;
      // a click on another tile re-opens the sheet there (the grid handles it)
      if (t.closest?.(".st-cliptile")) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const auto = wanAutoDuration(clip.duration);
  const custom = typeof ov.duration === "number" ? ov.duration : null;
  const own = hasOwnSettings(ov);
  const set = (p: Partial<WanClipOverride>) => onChange({ ...p, on: true });

  return (
    <div
      ref={ref}
      className={`st-pop st-clipsheet${pass ? " pass" : ""}`}
      role="dialog"
      aria-label={`${clipId(index)} · this clip’s own settings`}
      style={{ left: pos.left, top: pos.top, maxHeight: pos.maxHeight, width: SHEET_W }}
    >
      <div className="hd">
        <div className="th">
          <video src={firstFrame(clip.url)} preload="metadata" muted playsInline />
        </div>
        <div className="t">
          <b title={clip.name}>
            <span className="num">{clipId(index)}</span> · {clip.name}
          </b>
          <span>
            <span className="num">{fmtClock(clip.duration)}</span>
            {view ? (
              <>
                {" "}
                → <span className="num">{view.seconds} s</span> video · <span className="num">≈ {fmtUsdFlat(view.usd)}</span>
              </>
            ) : null}
            {clip.trimmed ? " · trimmed" : ""}
          </span>
        </div>
        <button type="button" className="st-x plain" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <label className="st-label" htmlFor="st-cs-notes">
        Notes · this clip
      </label>
      <textarea
        id="st-cs-notes"
        className="st-ta"
        rows={3}
        value={ov.notes}
        placeholder={batch.notes ? `The batch’s: ${short(batch.notes)}` : "Empty = the batch’s notes (none yet)"}
        onChange={(e) => set({ notes: e.target.value })}
      />
      <label className="st-label" htmlFor="st-cs-extra">
        Extra instruction · this clip
      </label>
      <textarea
        id="st-cs-extra"
        className="st-ta"
        rows={2}
        value={ov.extra}
        placeholder={batch.extra ? `The batch’s: ${short(batch.extra)}` : "Empty = the batch’s (none yet)"}
        onChange={(e) => set({ extra: e.target.value })}
      />
      <span className="st-label">Length</span>
      <div className="st-len">
        <button
          type="button"
          className={`st-cell${custom === null ? " on" : ""}`}
          aria-pressed={custom === null}
          onClick={() => set({ duration: null })}
        >
          Auto · <span className="num">{fmtClock(auto)}</span>
        </button>
        {custom !== null ? (
          <span className="st-cell custom on">
            <Seconds value={custom} onCommit={(v) => set({ duration: v })} />
            <span>s</span>
          </span>
        ) : (
          <button type="button" className="st-cell custom dim" onClick={() => set({ duration: auto })}>
            Custom
          </button>
        )}
      </div>
      {view?.problem && <span className="st-why bad">{view.problem}</span>}
      <div className="ft">
        <span>Empty fields use the batch’s.</span>
        <button type="button" className="st-link" disabled={!own} onClick={onReset}>
          Use the batch’s
        </button>
      </div>
    </div>
  );
}
