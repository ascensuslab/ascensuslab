"use client";
// The lightbox's quick video retouch (LE2, 2026-12-05; LE3 the photo's pattern) — the common pieces of the Body / Face /
// Skin tabs, from the CRM editor's Retouch panel (retouch-ui.tsx), drawn like the photo retouch's panel (lightbox.css
// `.lb-rt-tools`, mirrored in retouch.css with `vr-` classes and the Lab tokens):
//   - RetouchProvider / useRetouch: the clip, its canonical fx, L(), the writes (act = one undo step; gesture = a slider
//     drag as ONE undo step: begin → update → commit);
//   - FxSlider: one value of FX_RANGES (double-click on the label = its default);
//   - PresetCards: the tab's presets as cards (name + one line, the ink ring when chosen); ZonePicker: the zone chips (a
//     dot on a zone that changes something) and ONE slider for the chosen zone, its two end phrases under it;
//   - useFxStatus: the media's analysis state, read from the fx bridge (stable snapshots).
// Reads through labels.valueAt; writes through setFx only (labels.patchClip / replaceClipFx).
import { createContext, useContext, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Locale } from "@/components/videoEditor/i18n";
import type { MediaItem, MediaRef, Project } from "@/lib/videoEditor/v2/model";
import type { ClipFx, ClipFxPatch, FxMediaStatus } from "@/lib/videoEditor/v2/fx/types";
import { applyChip, chipActive, rangeOf, resetChip, type FxChip } from "@/lib/videoEditor/v2/fx/schema";
import { fxMediaStatus, fxSubscribe } from "@/lib/videoEditor/v2/fx-bridge";
import { FX_LABEL_CTX, fmtInt, fmtSigned, fxOf, labelFor, patchAt, patchClip, replaceClipFx, valueAt } from "./labels";
import { Hint } from "./hint";
import { PATH_HINTS, chipHint } from "./hints";

export const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(" ");

// ── The panel's context ─────────────────────────────────────────────────

export interface RetouchGesture {
  begin(): void;
  update(fn: (p: Project) => Project): void;
  commit(): void;
}

export interface RetouchState {
  item: MediaItem;
  media: MediaRef | undefined;
  /** canonical fx (lenient read); undefined = neutral */
  fx: ClipFx | undefined;
  /** a still (never here: the lightbox retouches videos) — kept for the schema's calls */
  still: boolean;
  locale: Locale;
  /** t() with an optional context (labels.tr) */
  L: (text: string, ctx?: string) => string;
  /** the analysis could not cover this clip (> 3 min, fxClipTooLong): every tool is off, the export would fail */
  tooLong: boolean;
  /** one undo step */
  act: (fn: (p: Project) => Project) => void;
  gesture: RetouchGesture;
}

const RetouchContext = createContext<RetouchState | null>(null);
export const RetouchProvider = RetouchContext.Provider;

export function useRetouch(): RetouchState {
  const v = useContext(RetouchContext);
  if (!v) throw new Error("useRetouch outside the Retouch panel");
  return v;
}

/** The chips' writes, always on the project as it is when the operation runs. */
export function useFxEdit() {
  const r = useRetouch();
  const id = r.item.id;
  const still = r.still;
  return {
    /** a chip sets its scope (retouch turned back on), or goes back to the default when it is on */
    chip: (chip: FxChip) =>
      r.act((p) => {
        const cur = fxOf(p, id);
        const on = chipActive(cur, chip);
        return replaceClipFx(p, id, on ? resetChip(cur, chip) : applyChip(cur, chip), { still, turnOn: !on });
      }),
    patch: (patch: ClipFxPatch) => r.act((p) => patchClip(p, id, patch)),
  };
}

// ── The fx bridge's states ──────────────────────────────────────────────

const IDLE: FxMediaStatus = Object.freeze({ state: "idle", level: null, progress: 0 }) as FxMediaStatus;
const idle = () => IDLE;

/** A media's analysis state (the bridge's stable snapshot). */
export function useFxStatus(mediaId: string): FxMediaStatus {
  return useSyncExternalStore(fxSubscribe, () => fxMediaStatus(mediaId), idle);
}

// ── Small pieces ────────────────────────────────────────────────────────

export function Note({ children }: { children: ReactNode }) {
  return <p className="vr-note">{children}</p>;
}

export function QuietButton({ children, onClick, disabled, className }: { children: ReactNode; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button type="button" className={cx("vr-q", className)} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function Progress({ value }: { value: number }) {
  const p = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className="vr-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
      <i style={{ width: `${p}%` }} />
    </div>
  );
}

export function Spinner() {
  return <span className="vr-spin" aria-hidden />;
}

// ── Sliders ─────────────────────────────────────────────────────────────

/** The bare slider, as the photo's: the name and its number (in ink once it moved), a 3 px track, an 18 px knob. */
function Range({ label, value, min, max, format, moved, disabled, onStart, onEnd, onChange }: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  format: (v: number) => string;
  /** the value is not the default */
  moved: boolean;
  disabled?: boolean;
  onStart: () => void;
  onEnd: () => void;
  onChange: (v: number) => void;
}) {
  const active = useRef(false);
  const start = () => { if (!active.current) { active.current = true; onStart(); } };
  const end = () => { if (active.current) { active.current = false; onEnd(); } };
  return (
    <label className={cx("vr-sl", moved && "nz", disabled && "off")}>
      <span className="lh">
        <span className="l">{label}</span>
        <span className="v">{format(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        onPointerDown={start}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={start}
        onKeyUp={end}
        onBlur={end}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

/** A slider of one FX_RANGES value (integers): a drag = ONE undo step; double-click on the label = the default. */
export function FxSlider({ path, label, ctx, format, disabled }: {
  path: string;
  label?: ReactNode;
  /** the label's translation context (else FX_LABEL_CTX's) */
  ctx?: string;
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  const r = useRetouch();
  const spec = rangeOf(path);
  const id = r.item.id;
  const value = Number(valueAt(r.fx, path));
  const min = spec?.min ?? 0;
  const max = spec?.max ?? 100;
  const reset = () => { if (spec && value !== spec.def) r.act((p) => patchClip(p, id, patchAt(path, null))); };
  const hint = PATH_HINTS[path] ? r.L(PATH_HINTS[path]) : null;
  return (
    <Range
      label={
        <Hint text={hint}>
          <span onDoubleClick={reset}>{label ?? r.L(labelFor(path), ctx ?? FX_LABEL_CTX[path])}</span>
        </Hint>
      }
      value={value}
      min={min}
      max={max}
      format={format ?? (min < 0 ? fmtSigned : fmtInt)}
      moved={value !== (spec?.def ?? 0)}
      disabled={disabled}
      onStart={r.gesture.begin}
      onEnd={r.gesture.commit}
      onChange={(v) => r.gesture.update((p) => patchClip(p, id, patchAt(path, Math.round(v))))}
    />
  );
}

// ── Presets and zones (the photo retouch's Body tab) ────────────────────

/** A group's label (Presets, Zones, Fine-tune): 11/600 faint, sentence case. */
export function GroupLabel({ children, first }: { children: ReactNode; first?: boolean }) {
  return <div className={cx("vr-gl", first && "first")}>{children}</div>;
}

/** A preset card's one line (and the skin looks' swatch). */
export interface CardText {
  readonly desc: string;
  readonly swatch?: string;
}

/** The tab's presets as cards (the photo's): the name, one line under it; chosen = the ink ring. A tap on a chosen card
 *  takes it back off (useFxEdit.chip). */
export function PresetCards<C extends { readonly id: string; readonly label: string; readonly part?: string }>({ chips, cards, cols, active, onTap, ctx, disabled }: {
  chips: readonly C[];
  cards: Readonly<Record<string, CardText>>;
  cols: number;
  active: (c: C) => boolean;
  onTap: (c: C) => void;
  ctx?: string;
  disabled?: boolean;
}) {
  const r = useRetouch();
  return (
    <div className={cx("vr-pre", disabled && "off")}>
      <GroupLabel first>{r.L("Presets")}</GroupLabel>
      <div className="vr-pre-g" style={{ ["--n" as string]: cols }}>
        {chips.map((c) => {
          const h = chipHint(c);
          const on = active(c);
          const card = cards[c.id];
          return (
            <Hint key={c.id} text={h ? r.L(h) : null} className="vr-pz-at">
              <button type="button" className={cx("vr-pz", on && "on")} aria-pressed={on} disabled={disabled} onClick={() => onTap(c)}>
                {card?.swatch && (
                  <i aria-hidden>
                    <span className="vr-pdot" style={{ background: card.swatch }} />
                  </i>
                )}
                <b>{r.L(c.label, ctx)}</b>
                {card?.desc && <small>{r.L(card.desc)}</small>}
              </button>
            </Hint>
          );
        })}
      </div>
    </div>
  );
}

/** One zone of a ZonePicker: its FX_RANGES path, its chip's word, its two end phrases (left, right) for a two-way one. */
export interface Zone {
  readonly path: string;
  readonly chip: string;
  readonly ctx?: string;
  readonly ends?: readonly [string, string];
  readonly format?: (v: number) => string;
}

/** The chosen zone of each tab, kept while the panel is open (the photo keeps its zone across tabs too). */
const ZoneMemory = createContext<{ get: (tab: string) => string | undefined; set: (tab: string, path: string) => void } | null>(null);
export const ZoneMemoryProvider = ZoneMemory.Provider;

/** The zone chips (a dot on a zone that changes something) and ONE slider for the chosen zone, its end phrases under it. */
export function ZonePicker({ tab, title, zones, disabled }: { tab: string; title: string; zones: readonly Zone[]; disabled?: boolean }) {
  const r = useRetouch();
  const mem = useContext(ZoneMemory);
  const [local, setLocal] = useState(zones[0].path);
  const want = mem?.get(tab) ?? local;
  const cur = zones.find((z) => z.path === want) ?? zones[0];
  const pick = (path: string) => {
    setLocal(path);
    mem?.set(tab, path);
  };
  return (
    <>
      <GroupLabel>{title}</GroupLabel>
      <div className={cx("vr-row", disabled && "off")} role="group" aria-label={title}>
        {zones.map((z) => {
          const spec = rangeOf(z.path);
          const changed = Number(valueAt(r.fx, z.path)) !== (spec?.def ?? 0);
          const on = z.path === cur.path;
          const h = PATH_HINTS[z.path];
          return (
            <Hint key={z.path} text={h ? r.L(h) : null}>
              <button type="button" className={on ? "on" : undefined} aria-pressed={on} disabled={disabled} onClick={() => pick(z.path)}>
                {r.L(z.chip, z.ctx)}
                {changed && <span aria-hidden> •</span>}
              </button>
            </Hint>
          );
        })}
      </div>
      <FxSlider key={cur.path} path={cur.path} format={cur.format} disabled={disabled} />
      {cur.ends && (
        <div aria-hidden className={cx("vr-ends", disabled && "off")}>
          <span>← {r.L(cur.ends[0])}</span>
          <span>{r.L(cur.ends[1])} →</span>
        </div>
      )}
    </>
  );
}
