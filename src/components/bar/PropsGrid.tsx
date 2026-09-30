"use client";

// Misc — labelled extra references (REDESIGN_2026-09 §4; max 6). "Props" until 2026-09-30 (Daniel:
// "props can be anything — more clothes, another person … rename Props to Misc"). Round 2 ("4b",
// 2026-09-26 — CHANGES.md §6): 94 px wide, "Misc" + mono "1/6", a 2 × 3 grid (gap 5, radius 8) of
// picture tiles (✕ top-right on hover; the label + token as the tooltip — the tile is too small for
// the token chip, the hover Peek shows it) and a dashed "+" tile while there is room, its tooltip
// "Add a reference. Mention it in your notes to use it."
// With `onAddUrl` (docs/CHARACTERS_BULK_WAN.md "Misc (2026-09-30)") the grid runs the whole flow on
// the wardrobe's third kind, misc:
//   · "+" → the finder on All (`allKinds`: every kind, "Misc is all"; no "None" cell): pick one — or upload
//     one into the library there (the finder's own upload) and pick it — then <PropLabelDialog>,
//     then onAddUrl(url, label, name).
//   · pictures dropped on the grid → uploaded into Misc first (R2 under wardrobe/{user}/misc/, then
//     the wardrobe row; a shimmer tile meanwhile), then the label, then onAddUrl. A failed upload
//     leaves nothing behind (a toast says why); a refused row (supabase/phase-aj-wardrobe-misc.sql
//     not run yet) still gets its label — the picture is ours on R2 — and a toast says it is not in
//     Misc.
//   One label dialog at a time, as the pictures are ready; Cancel drops that one (a dropped picture
//   stays in Misc). The same reference may be added twice (each gets its own token). What is on its
//   way in counts against the room.
// Without `onAddUrl` (the fallback): "+" / a drop hand the picked files to onAdd(files); the parent
// asks each label with <PropLabelDialog> and uploads.

import { useEffect, useRef, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { MAX_PROP_LABEL, PROP_LABEL_ERROR, propLabelOk } from "@/lib/wan/compose";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { addWardrobeItem, wardrobeScope } from "@/lib/wardrobe";
import { errText, imageSize } from "@/components/characters/characterUi";
import { toast } from "@/components/ui/feedback";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";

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
  /** Misc: add a reference that is already in our storage (a Misc pick, or a dropped picture once
   *  it is in Misc) with its label. Given → the grid runs the finder / upload / label flow itself. */
  onAddUrl?: (url: string, label: string, name?: string | null) => void;
  /** the fallback without onAddUrl: picked / dropped files → the parent labels and uploads them */
  onAdd?: (files: File[]) => void;
  onRemove: (i: number) => void;
  /** the hovered tile (null = none) + its element, for the Peek above the bar */
  onHover?: (i: number | null, el?: HTMLElement | null) => void;
};

/** A reference on its way in (the Misc flow): uploading (url null), then waiting for its label.
 *  `preview` = the dropped file's local picture (revoked when it leaves). */
type Incoming = { id: number; name: string | null; url: string | null; preview?: string };

const imagesOf = (list: FileList | null | undefined): File[] =>
  Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));

export default function PropsGrid({ props, max = 6, onAddUrl, onAdd, onRemove, onHover }: PropsGridProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const library = !!onAddUrl;
  const [finder, setFinder] = useState(false);
  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [labelled, setLabelled] = useState(0); // of this run, for the dialog's "2 of 3"
  const uid = useRef(0);
  const previews = useRef(new Set<string>());
  const room = max - props.length - incoming.length;
  // the local previews of dropped pictures still on their way in go with the grid
  useEffect(() => {
    const live = previews.current;
    return () => {
      for (const u of live) URL.revokeObjectURL(u);
      live.clear();
    };
  }, []);

  /** An incoming reference leaves (added, cancelled, or its upload failed). */
  const leave = (e: Incoming) => {
    if (e.preview) {
      URL.revokeObjectURL(e.preview);
      previews.current.delete(e.preview);
    }
    setIncoming((xs) => xs.filter((x) => x.id !== e.id));
  };

  /** Dropped pictures (Misc flow): into the library first — R2, then the row — then the label. */
  async function upload(file: File, e: Incoming) {
    const size = e.preview ? await imageSize(e.preview) : null;
    let url: string;
    try {
      url = await uploadFile(file, { scope: wardrobeScope("misc") });
    } catch (err) {
      leave(e);
      toast({ title: "Upload failed", detail: `${file.name}: ${errText(err)}` });
      return;
    }
    try {
      await addWardrobeItem({ kind: "misc", url, name: file.name, width: size?.w ?? null, height: size?.h ?? null });
    } catch (err) {
      // the file is ours on R2: it can still be this video's reference
      toast({ title: "Not saved to Misc", detail: `${file.name}: ${errText(err)}` });
    }
    setIncoming((xs) => xs.map((x) => (x.id === e.id ? { ...x, url } : x)));
  }

  const add = (files: File[]) => {
    const take = files.slice(0, Math.max(0, room));
    if (!take.length) return;
    if (!library) return onAdd?.(take);
    const batch = take.map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      return { file, e: { id: ++uid.current, name: file.name, url: null, preview } as Incoming };
    });
    setIncoming((xs) => [...xs, ...batch.map((b) => b.e)]);
    for (const b of batch) void upload(b.file, b.e);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    add(imagesOf(e.dataTransfer.files));
  };

  // the label dialog: the first reference that is ready (picked, or uploaded)
  const head = incoming.find((x) => x.url) ?? null;
  const finish = (e: Incoming, label?: string) => {
    if (label !== undefined && e.url) onAddUrl?.(e.url, label, e.name);
    leave(e);
    setLabelled((n) => (incoming.length <= 1 ? 0 : n + 1));
  };

  return (
    <div className="st-props">
      <div className="st-sect">
        <span className="h">Misc</span>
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
        {incoming.map((x) => (
          <div key={`in-${x.id}`} className="st-prop up" title={x.url ? `${x.name ?? "reference"} · waiting for its label` : `${x.name ?? "reference"} · uploading to Misc…`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.preview ?? thumbUrl(x.url ?? "", 200)} alt="" onError={thumbFallback} draggable={false} />
            {!x.url && <span className="st-shimmer" aria-label="uploading" />}
          </div>
        ))}
        {room > 0 && (
          <button
            type="button"
            className="st-dash"
            title="Add a reference. Mention it in your notes to use it."
            aria-label="Add a reference"
            onClick={() => (library ? setFinder(true) : input.current?.click())}
          >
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
      {library && (
        <WardrobeFinder
          kind="misc"
          open={finder}
          hideNone
          allKinds
          selectedUrl={null}
          onPick={(item) => {
            if (!item || room <= 0) return;
            const id = ++uid.current;
            setIncoming((xs) => [...xs, { id, name: item.name, url: item.url }]);
          }}
          onClose={() => setFinder(false)}
        />
      )}
      {head &&
        createPortal(
          <PropLabelDialog
            key={head.id}
            url={head.preview ?? thumbUrl(head.url ?? "", 400)}
            index={labelled + 1}
            total={labelled + incoming.length}
            onCancel={() => finish(head)}
            onAdd={(label) => finish(head, label)}
          />,
          document.body,
        )}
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
