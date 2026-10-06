"use client";

// One clip's own settings (redesign 2026-09 §5 R2): a raised popover beside the clicked tile —
// Notes for Gemini / Extra instruction / Length (Auto · 0:12 | Custom 2–30 s) for THIS clip
// only; an empty field uses the batch's. "Use the batch’s" drops them all. It is the store's
// WanClipOverride (setOverride), unchanged: the batch body sends a clip's notes / extra /
// duration only when it has them. Esc or a click outside closes it.
// R8: it shows while exactly ONE clip is selected (a clip's outfit / background are edited in the
// Bulk bar). Holding ⇧ or ⌘/ctrl fades it and lets clicks through, so a tile under it can still
// join a shift / ⌘ selection.
// Per-clip Misc (2026-09-30, Daniel: "make misc also be per clip in bulk"): under the Length, the
// clip's Misc — the Studio's grid (PropsGrid: "+" → the finder over the whole wardrobe → the label;
// a picture dropped on it goes into Misc first), each reference with the token it takes in THIS
// clip's job. Until the clip has its own list it shows the batch's; any add / remove makes the list
// the clip's own (a copy of the batch's, changed) — what the sheet shows is what runs. "Use the
// batch’s Misc" drops it. Straight to the store (useBulk().wan: clipMisc, addClipPropUrl,
// removeClipProp, setClipProps) — nothing to save; closing the sheet keeps it. The finder and the
// label dialog are portalled to <body>: a click or Esc there is theirs, never the sheet's close.
// INSTANT (2026-10-06, docs/INSTANT.md): the clip's thumb is its poster still — VideoStill, never the mp4 at rest.

import { useEffect, useRef, useState } from "react";
import { useBulk, type StagedVideo, type WanClipOverride, type WanClipView } from "@/components/bulk/useBulkStaging";
import PropsGrid from "@/components/bar/PropsGrid";
import TokenChip from "@/components/bar/TokenChip";
import { LENGTH_MAX, LENGTH_MIN, fmtClock } from "@/components/bar/RunColumn";
import { clipId, hasOwnSettings } from "@/components/bulk/ClipGrid";
import VideoStill from "@/components/ui/VideoStill";
import { fmtUsdFlat } from "@/lib/pricing";
import { wanAutoDuration } from "@/lib/wan/settings";

const SHEET_W = 340;
const SHEET_H = 590; // with the Misc section (per-clip Misc, 2026-09-30); taller than the room → it scrolls inside
/** the Misc section: PropsGrid's "Misc n/6" + its 2 × 3 grid (94 px wide) beside the token list */
const MISC_H = 150;
/** the finder and the label dialog (portalled to <body>) while they are open over the sheet */
const MISC_LAYERS = ".st-wf-ov, .rs-modal-ov";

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
      // the Misc finder / label dialog are the sheet's own (portalled): a click there keeps it
      if (t.closest?.(MISC_LAYERS)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      // Esc closes the finder / the label dialog first (their own handlers), not the sheet
      if (e.key === "Escape" && !document.querySelector(MISC_LAYERS)) onClose();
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
  // per-clip Misc: the clip's own references, else the batch's (with this clip's tokens)
  const w = useBulk().wan;
  const misc = w.clipMisc[clip.id] ?? { own: false, props: [] };
  const ids = [clip.id];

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
          <VideoStill src={clip.url} thumbWidth={200} hoverPlay={false} className="flow" />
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
      <div className="st-cs-misc" style={{ display: "flex", gap: 10, height: MISC_H, flex: "none", minHeight: 0 }}>
        <PropsGrid
          props={misc.props.map((p) => ({ url: p.url || p.preview || "", label: p.label, token: p.token, uploading: !p.url }))}
          onAddUrl={(url, label, name) => void w.addClipPropUrl(ids, url, label, name)}
          onRemove={(i) => w.removeClipProp(ids, i)}
        />
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, height: 22, flex: "none" }}>
            <span className="st-label" style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} data-misc-scope>
              {misc.own ? "This clip’s own" : "The batch’s"}
            </span>
            {misc.own && (
              <button
                type="button"
                className="st-link"
                style={{ fontSize: 11, flex: "none" }}
                title="Drop this clip’s own references — it uses the batch’s Misc again"
                onClick={() => w.setClipProps(ids, undefined)}
              >
                Use the batch’s Misc
              </button>
            )}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
            {misc.props.length === 0 ? (
              <span className="st-label" style={{ fontSize: 11, color: "var(--text-3)" }}>
                {misc.own ? "No references for this clip." : "None — + adds one for this clip only."}
              </span>
            ) : (
              misc.props.map((p, i) => (
                <span
                  key={`${p.url}-${i}`}
                  data-misc-row
                  style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: 11, lineHeight: 1.4, color: "var(--text-2)" }}
                  title={p.name ? `${p.label} · ${p.name}` : p.label}
                >
                  {p.token ? <TokenChip token={p.token} /> : <span className="st-tok">…</span>}
                  <span style={{ minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.label}</span>
                </span>
              ))
            )}
          </div>
          <span className="st-label" style={{ fontSize: 11, color: "var(--text-3)", flex: "none", lineHeight: 1.35 }}>
            {misc.own ? "Used instead of the batch’s Misc." : "Add or remove one to give this clip its own."}
          </span>
        </div>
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
