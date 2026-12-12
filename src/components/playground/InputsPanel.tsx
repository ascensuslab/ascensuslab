"use client";

// The one-model page's inputs panel: the form is made from the model's own schema (modelPageView.panelOf over
// src/lib/models).
//   Prompt — label 12 px 600 + "required" (11.5 px --m-red; the phone's is --m-mute) + the counter; the box 8 rows
//     (the phone's 6), padding 10 11, radius 6, --m-glass-2, outlined, 13 / 1.5.
//   Media groups — an outlined box (radius 6, padding 8): thumbs 64 × 114 (a clip) / 84 × 112 (a picture; the phone's
//     72 × 96), radius 3, a number badge + the @Video1 / @Image1 tag (mono 9.5 on rgba(0,0,0,.6)), the dashed add tile;
//     "Add from a URL" (a link from the account's own storage, as a paste box); files can be dropped on the box. A file
//     being uploaded shows as an empty tile (counts only).
//   Settings — 44 px rows (the phone's 56), the label 12.5 px 500 (+ the hint 11.5 px --m-mute), on the right a 28 px
//     segmented control (36 on the phone) for a short enum and every switch, a menu for a long enum (on the popup
//     glass, 26 px rows; the phone's native picker), a range = a slider + its number box (DR1), a number or a text box.
//   Seed — "Random" + the dice (a random 4-digit seed; the box keeps digits).
// The glass sits on a child span (`.pg-glass`, z −1) so a menu opened from the panel blurs the page (a popup never sits
// inside an element with its own backdrop blur).

import { useEffect, useRef, useState, type DragEvent } from "react";
import { BRAND } from "@/lib/brand";
import { LIKE_VIDEO, isShapeField, type RangeAuto } from "@/lib/studio/play";
import ShapePicker from "@/components/studio/play/ShapePicker";
import HelpLabel from "@/components/playground/SettingHelp";
import VideoStill from "@/components/ui/VideoStill";
import { isOwnStorageUrl } from "@/lib/media";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { CatalogModel, FieldSpec } from "@/lib/models/types";
import type { FieldValue, FormValues } from "@/components/models/modelsView";
import type { SizeMode } from "@/lib/models/sizeClass";
import {
  PG_COPY,
  diceSeed,
  isRange,
  panelOf,
  rangeValue,
  promptCounter,
  seedDigits,
  seedShown,
  type MediaGroup,
  type SettingOption,
  type SettingRow,
} from "@/components/playground/modelPageView";

/** SZ1c: an option's label with what tells it from a twin (the Playground's sizes) small beside it */
const OptText = ({ o }: { o: Pick<SettingOption, "label" | "detail"> }) => (
  <>
    {o.label}
    {o.detail ? <span className="pg-dt">{o.detail}</span> : null}
  </>
);
/** the same as plain text (a native picker's option) */
const optText = (o: Pick<SettingOption, "label" | "detail">) => (o.detail ? `${o.label} · ${o.detail}` : o.label);

export type InputsPanelProps = {
  /** the fields the form is made from (a media model's schema; a chat model's — the llm node's ports for it) */
  model: Pick<CatalogModel, "fields"> & { kind?: string };
  values: FormValues;
  phone: boolean;
  /** files being uploaded, per media group key */
  uploading: Record<string, number>;
  onValue: (name: string, v: FieldValue) => void;
  onFiles: (g: MediaGroup, files: File[]) => void;
  onUrl: (g: MediaGroup, url: string) => void;
  onRemove: (g: MediaGroup, index: number) => void;
  /** a link that is not from the account's own storage (the page's toast) */
  onBadUrl: (url: string) => void;
};

function Plus({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14 M5 12h14" />
    </svg>
  );
}

function Thumb({ it, onRemove }: { it: MediaGroup["items"][number]; onRemove: () => void }) {
  return (
    <div className={`pg-th ${it.kind}`} data-tag={it.tag}>
      {it.kind === "video" ? (
        <VideoStill src={it.url} hoverPlay={false} thumbWidth={200} className="pg-thm" />
      ) : it.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-thm" src={thumbUrl(it.url, 200)} alt="" draggable={false} onError={thumbFallback} />
      ) : (
        <span className="pg-thfile">{it.url.split("/").pop()?.split("?")[0]}</span>
      )}
      <span className="n">{it.n}</span>
      <span className="tag">{it.tag}</span>
      <button type="button" className="x" aria-label={`Remove ${it.tag}`} title={`Remove ${it.tag}`} onClick={onRemove}>
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}

function Group({ g, uploading, onFiles, onUrl, onRemove, onBadUrl }: {
  g: MediaGroup;
  uploading: number;
  onFiles: (files: File[]) => void;
  onUrl: (url: string) => void;
  onRemove: (index: number) => void;
  onBadUrl: (url: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [over, setOver] = useState(false);
  const add = () => {
    const u = url.trim();
    if (!u) return;
    if (!isOwnStorageUrl(u)) return onBadUrl(u);
    onUrl(u);
    setUrl("");
    setUrlOpen(false);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(files);
  };
  return (
    <div className="pg-media" data-group={g.key}>
      <div className="hd">
        <span className="l">{g.label}</span>
        {g.count && <span className="c">{g.count}</span>}
        <span className="sp" />
        <button type="button" className="url" aria-expanded={urlOpen} onClick={() => setUrlOpen((o) => !o)}>
          {PG_COPY.addFromUrl}
        </button>
      </div>
      {urlOpen && (
        <div className="pg-urlrow">
          <input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setUrlOpen(false);
              }
            }}
            aria-label={`${PG_COPY.addFromUrl} · ${g.label}`}
            placeholder={`${BRAND.storageUrl}/…`}
            spellCheck={false}
          />
          <button type="button" onClick={add} disabled={!url.trim()}>
            {PG_COPY.add}
          </button>
        </div>
      )}
      <div
        className={`box${over ? " over" : ""}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        {g.items.map((it) => (
          <Thumb key={`${it.index}:${it.url}`} it={it} onRemove={() => onRemove(it.index)} />
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`up${i}`} className={`pg-th ${g.kind} up`} aria-hidden />
        ))}
        {!g.full && (
          <button type="button" className={`pg-add ${g.kind}`} aria-label={PG_COPY.add} title={PG_COPY.add} onClick={() => fileRef.current?.click()}>
            <Plus size={14} />
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          multiple={g.many}
          accept={g.accept || undefined}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) onFiles(files);
          }}
        />
      </div>
    </div>
  );
}

/** a long enum's menu (desktop): the current value on a 28 px outlined button; the list on the popup glass, 26 px rows,
 *  placed fixed under the button (the panel's body scrolls — a menu inside it would be clipped) */
function Menu({ row, onPick }: { row: SettingRow; onPick: (v: string | number | boolean) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; right: number; up: boolean } | null>(null);
  const cur = row.options.find((o) => o.on);
  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    // a scroll of the page behind closes it (the list is placed fixed) — but not the one that brought the button into view
    // as it opened, and never the list's own scroll (DU1: a long Duration list is scrolled to its last lengths)
    const since = Date.now();
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && list.current?.contains(e.target)) return;
      if (Date.now() - since > 250) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(".pg-menu") && t !== btn.current && !btn.current?.contains(t)) close();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [at]);
  const open = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const up = window.innerHeight - r.bottom < 240;
    setAt({ top: up ? r.top - 4 : r.bottom + 4, right: window.innerWidth - r.right, up });
  };
  return (
    <>
      <button ref={btn} type="button" className="pg-mbtn" aria-haspopup="listbox" aria-expanded={!!at} aria-label={row.label} onClick={() => (at ? setAt(null) : open())}>
        <span>{cur ? <OptText o={cur} /> : "—"}</span>
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {at && (
        <div
          ref={list}
          className="pg-menu hl-pop"
          role="listbox"
          aria-label={row.label}
          style={{ right: at.right, ...(at.up ? { bottom: window.innerHeight - at.top } : { top: at.top }) }}
        >
          {row.options.map((o) => (
            <button
              key={String(o.value)}
              type="button"
              role="option"
              aria-selected={o.on}
              className={o.on ? "on" : undefined}
              title={o.title}
              onClick={() => {
                onPick(o.value);
                setAt(null);
              }}
            >
              <OptText o={o} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** one Settings row — the Playground's, and the Studio's (the same control for the same field). `mode` (SZ1c) = whose size
 *  rule a shape setting follows: "studio" (the default) or "playground" (every option of the schema) */
export function Setting({ row, value, phone, onValue, kind, mode = "studio", help = mode === "playground" }: { row: SettingRow; value: FieldValue | undefined; phone: boolean; onValue: (v: FieldValue) => void; kind?: string; mode?: SizeMode; help?: boolean }) {
  const f = row.field;
  // HP1: in the Playground the label explains the setting (hover, focus, tap) — settingHelp's glossary, else the schema's
  const label = help ? <HelpLabel name={f.name} label={row.label} description={f.description} /> : <span className="l">{row.label}</span>;
  // a size / aspect ratio / ratio with shape options: rectangles with the ratio ("16:9"), the pixel sizes of one shape
  // under them (PS1 — "always show the format in normal size like 16:9 etc... automatically for all models")
  if (isShapeField(f)) {
    return (
      <div className="pg-row block" data-field={f.name}>
        {label}
        <ShapePicker field={f} value={value === null || value === "" || Array.isArray(value) ? undefined : value} first={null} noPicture kind={kind === "video" || kind === "image" ? kind : undefined} mode={mode} onPick={onValue} />
      </div>
    );
  }
  const pick = (v: string | number | boolean) => onValue(v);
  let control = null;
  if (row.control === "seg") {
    control = (
      <div className="pg-seg" role="group" aria-label={row.label}>
        {row.options.map((o) => (
          <button key={String(o.value)} type="button" aria-pressed={o.on} className={o.on ? "on" : undefined} title={o.title} onClick={() => pick(o.value)}>
            <OptText o={o} />
          </button>
        ))}
      </div>
    );
  } else if (row.control === "menu") {
    control = phone ? (
      <select
        className="pg-select"
        aria-label={row.label}
        value={String(row.options.find((o) => o.on)?.value ?? "")}
        onChange={(e) => {
          const o = row.options.find((x) => String(x.value) === e.target.value);
          if (o) pick(o.value);
        }}
      >
        {!row.options.some((o) => o.on) && <option value="">—</option>}
        {row.options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {optText(o)}
          </option>
        ))}
      </select>
    ) : (
      <Menu row={row} onPick={pick} />
    );
  } else if (row.control === "range" && isRange(f)) {
    control = <RangeControl f={f} label={row.label} value={value} auto={row.auto} onValue={onValue} />;
  } else if (row.control === "number") {
    control = (
      <input
        className="pg-num"
        inputMode="decimal"
        aria-label={row.label}
        value={value === null || value === undefined ? "" : String(value)}
        placeholder={f.default !== undefined && f.default !== null ? String(f.default) : ""}
        onChange={(e) => {
          // a slider holds a number (inputsOf sends numbers only); a half-typed "0." stays text until it reads as one
          const t = e.target.value;
          onValue(f.kind === "slider" && /^-?\d+(\.\d+)?$/.test(t.trim()) ? Number(t) : t);
        }}
      />
    );
  } else if (row.control === "line") {
    control = <input className="pg-line" aria-label={row.label} value={typeof value === "string" ? value : ""} onChange={(e) => onValue(e.target.value)} spellCheck={false} />;
  }
  if (row.control === "text" || row.control === "json") {
    return (
      <div className="pg-row block" data-field={f.name}>
        {label}
        <textarea
          className={`pg-ta${row.control === "json" ? " mono" : ""}`}
          rows={3}
          aria-label={row.label}
          value={typeof value === "string" ? value : Array.isArray(value) ? value.join("\n") : ""}
          onChange={(e) => onValue(row.control === "json" && Array.isArray(value) ? e.target.value.split("\n") : e.target.value)}
          spellCheck={row.control !== "json"}
        />
      </div>
    );
  }
  return (
    <div className="pg-row" data-field={f.name}>
      <div className="lb">
        {label}
        {row.hint && <span className="h">{row.hint}</span>}
      </div>
      {control}
    </div>
  );
}

/** most ticks a range shows under its track (a step each); a longer range shows none */
const RANGE_TICKS = 40;

/** DR1 — a schema range (MAGI 2's Duration 4–30, Kling 4.0's 3–30, a guidance scale): the slider, a dot per step under it
 *  when they fit, and the number box at its right. The box takes typing; it is snapped to the step and clamped to the
 *  range on Enter or when it loses focus, so only a value the model accepts is ever sent. */
export function RangeControl({ f, label, value, auto, onValue }: { f: FieldSpec & { min: number; max: number }; label: string; value: FieldValue | undefined; auto?: RangeAuto; onValue: (v: FieldValue) => void }) {
  const fallback = rangeValue(f, f.default, f.min);
  // AD1: while Auto is on, the slider and the box show the length Auto sends (the reference video's, snapped and clamped)
  const autoOn = !!auto?.on;
  const cur = autoOn && auto?.seconds != null ? auto.seconds : rangeValue(f, value, fallback);
  const [text, setText] = useState<string | null>(null); // the box while typed in; null = shows the value
  const step = f.step && f.step > 0 ? f.step : 1;
  const steps = Math.round((f.max - f.min) / step);
  const ticks = steps > 0 && steps <= RANGE_TICKS ? steps + 1 : 0;
  const commit = () => {
    if (text !== null) onValue(rangeValue(f, text, cur));
    setText(null);
  };
  const pct = ((cur - f.min) / (f.max - f.min)) * 100;
  return (
    <div className={`pg-range${auto ? " with-auto" : ""}${autoOn ? " auto-on" : ""}`}>
      {auto && (
        <button
          type="button"
          className={`pg-rauto${autoOn ? " on" : ""}`}
          aria-pressed={autoOn}
          title={autoOn ? "The reference video's length. Tap to set it by hand." : "Use the reference video's length"}
          // off → keeps the length Auto had, as a hand-picked one
          onClick={() => onValue(autoOn ? cur : LIKE_VIDEO)}
        >
          Auto
        </button>
      )}
      <div className="track">
        <input
          type="range"
          aria-label={label}
          min={f.min}
          max={f.max}
          step={step}
          value={cur}
          style={{ ["--pct" as string]: `${pct}%` }}
          onChange={(e) => onValue(rangeValue(f, e.target.value, cur))}
        />
        {ticks > 0 && (
          <span className="ticks" aria-hidden>
            {Array.from({ length: ticks }, (_, i) => (
              <i key={i} className={f.min + i * step <= cur ? "on" : undefined} />
            ))}
          </span>
        )}
      </div>
      <input
        className="pg-rnum"
        inputMode="decimal"
        aria-label={`${label}, ${f.min} to ${f.max}`}
        title={`${f.min} – ${f.max}`}
        value={text ?? (autoOn && auto?.seconds == null ? "…" : String(cur))}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setText(null);
        }}
      />
    </div>
  );
}

/** the Seed row — "Random" + the dice */
export function SeedSetting({ field, value, phone, onValue, help = false }: { field: FieldSpec; value: FieldValue | undefined; phone: boolean; onValue: (v: FieldValue) => void; help?: boolean }) {
  return (
    <div className="pg-row seed" data-field={field.name}>
      <div className="lb">
        {help ? <HelpLabel name={field.name} label={PG_COPY.seed} description={field.description} /> : <span className="l">{PG_COPY.seed}</span>}
        <span className="h">{PG_COPY.seedHint}</span>
      </div>
      <input
        className="pg-seedbox"
        inputMode="numeric"
        aria-label={PG_COPY.seed}
        placeholder={PG_COPY.random}
        value={seedShown(value)}
        onChange={(e) => onValue(seedDigits(e.target.value))}
      />
      <button type="button" className="pg-dice" aria-label={PG_COPY.newSeed} title={PG_COPY.newSeed} onClick={() => onValue(diceSeed())}>
        <span className="v">
          <svg width={phone ? 16 : 13} height={phone ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 5h14v14H5z M9 9h.01 M15 15h.01 M15 9h.01 M9 15h.01" />
          </svg>
        </span>
      </button>
    </div>
  );
}

/** The panel's body (the page puts the footer under it on desktop; the phone's Reset is in the strip, Run in the bar). */
export default function InputsPanel({ model, values, phone, uploading, onValue, onFiles, onUrl, onRemove, onBadUrl }: InputsPanelProps) {
  const panel = panelOf(model, values, "playground"); // SZ1c: the Playground offers every option of the schema
  const p = panel.prompt;
  const text = p && typeof values[p.name] === "string" ? (values[p.name] as string) : "";
  return (
    <>
      {p && (
        <div className="pg-prompt" data-field={p.name}>
          <div className="hd">
            <span className="l">{p.label}</span>
            {p.required && <span className="req">{PG_COPY.required}</span>}
            <span className="sp" />
            <span className="c">{promptCounter(p, text)}</span>
          </div>
          <textarea
            rows={phone ? 6 : 8}
            value={text}
            placeholder={PG_COPY.promptPlaceholder}
            aria-label={p.label}
            maxLength={p.maxLength}
            onChange={(e) => onValue(p.name, e.target.value)}
          />
        </div>
      )}
      {panel.media.map((g) => (
        <Group
          key={g.key}
          g={g}
          uploading={uploading[g.key] ?? 0}
          onFiles={(files) => onFiles(g, files)}
          onUrl={(url) => onUrl(g, url)}
          onRemove={(i) => onRemove(g, i)}
          onBadUrl={onBadUrl}
        />
      ))}
      {(panel.settings.length > 0 || panel.seed) && (
        <div className="pg-settings">
          {phone && <div className="pg-slab">{PG_COPY.settings}</div>}
          <div className="rows">
            {panel.settings.map((row) => (
              <Setting key={row.field.name} row={row} value={values[row.field.name]} phone={phone} kind={model.kind} mode="playground" onValue={(v) => onValue(row.field.name, v)} />
            ))}
            {panel.seed && <SeedSetting field={panel.seed} value={values[panel.seed.name]} phone={phone} help onValue={(v) => onValue(panel.seed!.name, v)} />}
          </div>
        </div>
      )}
    </>
  );
}
