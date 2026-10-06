"use client";

// One input of a model's form (2026-10-07, docs/MODELS.md §5 "As built — F"; the designer's handoff CHANGES.md "Models ›
// SchemaForm / FieldRow", the look Models.dc.html + ModelField.dc.html). Generated from the FieldSpec the server
// normalised (src/lib/models/schema.ts) — zero code per model. The head: the label (the server's, humanised), "required"
// in 12 px --text-3, a "412 / 2,500" counter on a text with a maxLength, the description clamped to two lines (all of it
// on hover). The control by kind (modelsView.controlOf):
//   textarea → Textarea · text → a one-line field · a select with ≤ 5 options → .st-seg (numbers in mono), more → a
//   dropdown (a numeric duration reads "5 s") · boolean → .st-toggle + "on" / "off" · slider → a range + its value in a
//   mono box · integer / number → a mono field (a seed: "random each run") · upload → a 104×140 .st-dash "Drop an image ·
//   or click" (the accept from f.accept), filled: its picture (an image through thumbUrl, a video as VideoStill — never
//   the mp4 at rest — a sound or another file as FileGlyph) with a ✕ · uploads → 72×96 thumbs + an add slot + "1 / 14" ·
//   a json list (min/maxItems) → "+ Add an element · 0 / 6" rows, each element a JSON text (v1 — see NOTES) · other
//   json → one JSON text.
// Presentational: the value comes in, onChange goes out; files picked or dropped go to `onFiles` (the page uploads them
// and sets the value). Renders on the server too (the golden).

import { useRef, useState, type DragEvent, type ReactNode } from "react";
import type { FieldSpec } from "@/lib/models/types";
import { Textarea } from "@/components/ui/fields";
import VideoStill from "@/components/ui/VideoStill";
import { FileGlyph, extOf, fileKindOf, type FileKind } from "@/components/history/GenerationsScope";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { controlOf, optionLabel, type FieldValue } from "@/components/models/modelsView";

/** what a slot's file is to the page: a data: URI by its type, else by the URL's extension */
export function previewKind(url: string): FileKind {
  const data = /^data:([a-z]+)\/([a-z0-9.+-]+)/i.exec(url);
  if (data) {
    const fam = data[1].toLowerCase();
    return fam === "image" || fam === "video" || fam === "audio" ? fam : "file";
  }
  return fileKindOf(url, "", "image");
}

/** a file in a slot: an image (thumbUrl), a video (VideoStill — the still, never the mp4), a sound / file (the glyph) */
export function Preview({ url, width = 200 }: { url: string; width?: 64 | 200 | 400 }) {
  const kind = previewKind(url);
  if (kind === "video") return <VideoStill src={url} thumbWidth={width} hoverPlay={false} />;
  if (kind === "audio" || kind === "file") {
    const ext = url.startsWith("data:") ? (/^data:[a-z]+\/([a-z0-9]+)/i.exec(url)?.[1] ?? "") : extOf(url);
    return <FileGlyph kind={kind} label={ext} size={22} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, width)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />;
}

const ACCEPT: Record<NonNullable<FieldSpec["accept"]>, string | undefined> = {
  image: "image/*",
  video: "video/*",
  audio: "audio/*",
  any: undefined,
};
/** the empty slot's words: "Drop an image" · "Drop a video" · "Drop a sound" · "Drop a file" */
export const dropWord = (accept: FieldSpec["accept"]): string =>
  accept === "video" ? "Drop a video" : accept === "audio" ? "Drop a sound" : accept === "any" ? "Drop a file" : "Drop an image";
/** the add slot's word under "+" */
const addWord = (accept: FieldSpec["accept"]): string => (accept === "video" ? "video" : accept === "audio" ? "sound" : accept === "any" ? "media" : "image");
/** "412 / 2,500" */
export const counterText = (len: number, max: number): string => `${len.toLocaleString("en-US")} / ${max.toLocaleString("en-US")}`;
/** "1 / 14" (no maximum: the count alone) */
export const countOf = (n: number, max: number | undefined): string => (max !== undefined ? `${n} / ${max}` : String(n));

const rowsOf = (f: FieldSpec): number => (/negative/i.test(f.name) ? 2 : /^(prompt|text)$/i.test(f.name) ? 4 : 3);
/** a slider's value as its box shows it: as many decimals as its step */
export function sliderText(v: number, step: number | undefined): string {
  const dec = step !== undefined && step > 0 && step < 1 ? Math.min(4, (String(step).split(".")[1] ?? "").length) : 0;
  return v.toFixed(dec);
}

function Chevron() {
  return (
    <svg className="md-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export type FieldRowProps = {
  f: FieldSpec;
  value: FieldValue;
  onChange: (v: FieldValue) => void;
  /** files picked or dropped on an upload slot (the page uploads them and sets the value) */
  onFiles?: (files: File[]) => void;
  /** this field's uploads still going */
  uploading?: number;
  /** a local word: the value cannot be read yet (it is left out of the run) */
  bad?: string;
};

export default function FieldRow({ f, value, onChange, onFiles, uploading = 0, bad }: FieldRowProps) {
  const ctl = controlOf(f);
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = () => fileRef.current?.click();
  const drop = {
    onDragOver: (e: DragEvent) => {
      if (!onFiles) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const files = [...e.dataTransfer.files];
      if (files.length && onFiles) onFiles(files);
    },
  };
  const fileInput = (multiple: boolean) => (
    <input
      ref={fileRef}
      type="file"
      hidden
      accept={ACCEPT[f.accept ?? "image"]}
      multiple={multiple}
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        if (files.length && onFiles) onFiles(files);
      }}
    />
  );

  const str = typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
  const count = (ctl === "textarea" || ctl === "line") && f.maxLength ? counterText(str.length, f.maxLength) : null;

  let control: ReactNode = null;
  switch (ctl) {
    case "textarea":
      control = <Textarea className="md-ta" rows={rowsOf(f)} value={str} onChange={(e) => onChange(e.target.value)} aria-label={f.label} />;
      break;
    case "line":
      control = (
        <input
          className="md-line"
          value={str}
          onChange={(e) => onChange(e.target.value)}
          placeholder={/url|link/i.test(f.name) ? "https://" : undefined}
          aria-label={f.label}
        />
      );
      break;
    case "seg":
      control = (
        <div className="st-seg md-seg" role="radiogroup" aria-label={f.label}>
          {(f.options ?? []).map((o) => {
            const on = value !== "" && value !== null && String(o.value) === String(value);
            return (
              <button
                key={String(o.value)}
                type="button"
                role="radio"
                aria-checked={on}
                className={[on && "on", typeof o.value === "number" && "num"].filter(Boolean).join(" ") || undefined}
                onClick={() => onChange(o.value)}
              >
                {optionLabel(f, o)}
              </button>
            );
          })}
        </div>
      );
      break;
    case "dropdown":
      control = (
        <span className="md-sel">
          <select
            value={str}
            aria-label={f.label}
            onChange={(e) => {
              const raw = e.target.value;
              const opt = (f.options ?? []).find((o) => String(o.value) === raw);
              onChange(opt ? opt.value : raw);
            }}
          >
            {str === "" && <option value="">Select</option>}
            {(f.options ?? []).map((o) => (
              <option key={String(o.value)} value={String(o.value)}>
                {optionLabel(f, o)}
              </option>
            ))}
          </select>
          <Chevron />
        </span>
      );
      break;
    case "toggle": {
      const on = value === true;
      control = (
        <button type="button" className="md-bool" role="switch" aria-checked={on} aria-label={f.label} onClick={() => onChange(!on)}>
          <span className={`st-toggle${on ? " on" : ""}`} aria-hidden />
          {on ? "on" : "off"}
        </button>
      );
      break;
    }
    case "slider": {
      const n = typeof value === "number" ? value : Number(value);
      const v = Number.isFinite(n) ? n : (f.min ?? 0);
      control = (
        <div className="md-range">
          <input type="range" min={f.min} max={f.max} step={f.step ?? "any"} value={v} aria-label={f.label} onChange={(e) => onChange(Number(e.target.value))} />
          <span className="md-rbox num">{sliderText(v, f.step)}</span>
        </div>
      );
      break;
    }
    case "number":
      control = (
        <input
          className="md-num"
          value={str}
          inputMode={f.kind === "integer" ? "numeric" : "decimal"}
          placeholder={f.name === "seed" ? "random each run" : undefined}
          aria-label={f.label}
          onChange={(e) => onChange(e.target.value.replace(f.kind === "integer" ? /[^\d-]/g : /[^\d.eE+-]/g, "").slice(0, 24))}
        />
      );
      break;
    case "upload":
      control = str ? (
        <div className="md-up">
          <Preview url={str} />
          <button type="button" className="st-x" aria-label={`Remove ${f.label}`} title="Remove" onClick={() => onChange("")}>
            ✕
          </button>
        </div>
      ) : (
        <>
          <button type="button" className={`st-dash md-drop${over ? " over" : ""}`} onClick={pick} {...drop} aria-label={`${dropWord(f.accept)} — ${f.label}`}>
            {uploading > 0 ? (
              <span>Uploading</span>
            ) : (
              <>
                <span className="plus">+</span>
                <span>{dropWord(f.accept)}</span>
                <span className="or">or click</span>
              </>
            )}
          </button>
          {fileInput(false)}
        </>
      );
      break;
    case "uploads": {
      const urls = Array.isArray(value) ? value : [];
      const canAdd = f.maxItems === undefined || urls.length + uploading < f.maxItems;
      control = (
        <div className="md-ups">
          {urls.map((u, i) => (
            <div key={`${u}-${i}`} className="md-upi">
              <Preview url={u} />
              <button type="button" className="st-x sm" aria-label={`Remove ${f.label} ${i + 1}`} title="Remove" onClick={() => onChange(urls.filter((_, j) => j !== i))}>
                ✕
              </button>
            </div>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <span key={`up-${i}`} className="st-dash md-upadd busy" aria-label="uploading">
              Uploading
            </span>
          ))}
          {canAdd && (
            <button type="button" className={`st-dash md-upadd${over ? " over" : ""}`} onClick={pick} {...drop} aria-label={`Add to ${f.label}`}>
              <span className="plus">+</span>
              <span>{addWord(f.accept)}</span>
            </button>
          )}
          <span className="md-upn num">{countOf(urls.length, f.maxItems)}</span>
          {fileInput(true)}
        </div>
      );
      break;
    }
    case "items": {
      const items = Array.isArray(value) ? value : [];
      const canAdd = f.maxItems === undefined || items.length < f.maxItems;
      control = (
        <div className="md-items">
          {items.map((t, i) => (
            <div key={i} className="md-item">
              <div className="hd">
                <span>Element {i + 1}</span>
                <button type="button" className="st-x plain md-ix" aria-label={`Remove element ${i + 1}`} title="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </div>
              <textarea
                className="md-json"
                rows={3}
                value={t}
                placeholder='{ "key": "value" }'
                spellCheck={false}
                aria-label={`${f.label} element ${i + 1}`}
                onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
              />
            </div>
          ))}
          {canAdd && (
            <button type="button" className="md-add" onClick={() => onChange([...items, ""])}>
              + Add an element · <span className="num">{countOf(items.length, f.maxItems)}</span>
            </button>
          )}
        </div>
      );
      break;
    }
    case "json":
      control = (
        <textarea className="md-json solo" rows={3} value={str} placeholder="JSON" spellCheck={false} aria-label={f.label} onChange={(e) => onChange(e.target.value)} />
      );
      break;
  }

  return (
    <div className="md-f" data-field={f.name}>
      <div className="md-f-hd">
        <div className="md-f-lb">
          <span className="l">{f.label}</span>
          {f.required && <span className="r">required</span>}
          <span className="sp" />
          {count && <span className="c num">{count}</span>}
        </div>
        {f.description && (
          <span className="md-f-desc" title={f.description}>
            {f.description}
          </span>
        )}
      </div>
      {control}
      {bad && <span className="md-hint">{bad}</span>}
    </div>
  );
}
