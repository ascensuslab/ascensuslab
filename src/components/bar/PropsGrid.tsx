"use client";

// Props — labelled extra references (REDESIGN_2026-09 §4; max 6). Round 2 ("4b", 2026-09-26 —
// CHANGES.md §6): 94 px wide, "Props" + mono "1/6", a 2 × 3 grid (gap 5, radius 8) of picture
// tiles (✕ top-right on hover; the label + token as the tooltip — the tile is too small for the
// token chip, the hover Peek shows it) and a dashed "+" tile while there is room; the old hint is
// the "+" tile's tooltip: "Add a prop. Mention it in your notes to use it." Adding files (click +
// or drop onto the grid) calls onAdd(files); the parent asks for each label with
// <PropLabelDialog> (one dialog per file) and uploads. Pure and props-driven.

import { useEffect, useRef, useState, type DragEvent } from "react";
import { MAX_PROP_LABEL, PROP_LABEL_ERROR, propLabelOk } from "@/lib/wan/compose";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

type PropTile = {
  url: string;
  label: string;
  /** "@Image6"… — shown once the upload finished */
  token?: string;
  uploading?: boolean;
};

export type PropsGridProps = {
  props: PropTile[];
  max?: number;
  onAdd: (files: File[]) => void;
  onRemove: (i: number) => void;
  /** the hovered tile (null = none) + its element, for the Peek above the bar */
  onHover?: (i: number | null, el?: HTMLElement | null) => void;
};

const imagesOf = (list: FileList | null | undefined): File[] =>
  Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));

export default function PropsGrid({ props, max = 6, onAdd, onRemove, onHover }: PropsGridProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const room = max - props.length;
  const add = (files: File[]) => {
    const take = files.slice(0, Math.max(0, room));
    if (take.length) onAdd(take);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    add(imagesOf(e.dataTransfer.files));
  };
  return (
    <div className="st-props">
      <div className="st-sect">
        <span className="h">Props</span>
        <span className="st-count">
          {props.length}/{max}
        </span>
      </div>
      <div
        className={`st-props-grid${over ? " over" : ""}`}
        onDragOver={(e) => {
          if (room > 0 && e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {props.map((p, i) => (
          <div
            key={`${p.url}-${i}`}
            className={`st-prop${p.uploading ? " up" : ""}`}
            title={p.token && !p.uploading ? `${p.label} · ${p.token}` : p.label}
            onMouseEnter={(e) => onHover?.(i, e.currentTarget)}
            onMouseLeave={() => onHover?.(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(p.url, 200)} alt={p.label} onError={thumbFallback} draggable={false} />
            {p.uploading && <span className="st-shimmer" aria-label="uploading" />}
            <button
              type="button"
              className="st-x sm"
              title="Remove"
              aria-label={`Remove ${p.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemove(i);
              }}
            >
              ✕
            </button>
          </div>
        ))}
        {room > 0 && (
          <button type="button" className="st-dash" title="Add a prop. Mention it in your notes to use it." aria-label="Add a prop" onClick={() => input.current?.click()}>
            +
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          add(imagesOf(e.target.files));
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** Ask for one reference's label (1–120 characters, one line, no @). One dialog per file:
 *  the parent keeps the queue and mounts this for the head of it. */
export function PropLabelDialog({
  file,
  url,
  onAdd,
  onCancel,
  index,
  total,
}: {
  /** the picked file (its local preview is made here) … */
  file?: File;
  /** … or a picture already online */
  url?: string;
  onAdd: (label: string) => void;
  onCancel: () => void;
  /** "2 of 3" when several files were added at once */
  index?: number;
  total?: number;
}) {
  const [label, setLabel] = useState("");
  const [tried, setTried] = useState(false);
  // the local preview: made and revoked by the same effect (R1 fix — a memoized URL revoked by
  // StrictMode's simulated unmount left the dev <img> on a dead blob: ERR_FILE_NOT_FOUND)
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    queueMicrotask(() => setPreview(u));
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const ok = propLabelOk(label);
  const submit = () => {
    setTried(true);
    if (ok) onAdd(label.trim());
  };
  const src = preview ?? url ?? "";
  return (
    <div className="rs-modal-ov" onMouseDown={onCancel}>
      <div className="rs-dialog" role="dialog" aria-label="Label the reference" style={{ width: 420 }} onMouseDown={(e) => e.stopPropagation()}>
        <h3>
          Label the reference
          {total && total > 1 ? <span className="st-count" style={{ marginLeft: 8 }}>{index ?? 1} of {total}</span> : null}
        </h3>
        <div className="st-plabel" style={{ marginTop: 12 }}>
          <div className="th">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {src && <img src={src} alt="" />}
          </div>
          <div className="f">
            <input
              className="rs-input"
              autoFocus
              value={label}
              maxLength={MAX_PROP_LABEL + 20}
              placeholder="Give the reference a short label, e.g. 'the red Porsche'"
              aria-label="Label"
              onChange={(e) => setLabel(e.target.value.replace(/[\r\n]+/g, " "))}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
              }}
            />
            {tried && !ok ? (
              <p className="rs-hint bad" style={{ color: "var(--bad)", margin: 0 }}>{PROP_LABEL_ERROR}</p>
            ) : (
              <p className="rs-hint" style={{ margin: 0 }}>It goes into the prompt as written. Mention it in your notes to use it.</p>
            )}
          </div>
        </div>
        <div className="row">
          <button type="button" className="rs-btn ghost sm" onClick={onCancel}>Cancel</button>
          <button type="button" className="rs-btn sm" onClick={submit}>Add</button>
        </div>
      </div>
    </div>
  );
}
