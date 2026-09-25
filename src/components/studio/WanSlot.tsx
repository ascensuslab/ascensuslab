"use client";

// One Wan 3.0 picture / clip slot, lifted out of the Studio's Video tab (docs/CHARACTERS_BULK_WAN.md
// "Layout"): thumbnail, what it is, its live @ token (or "skipped"), remove. Click to pick; drop a
// file, or a result dragged from the gallery. Props only — the Video tab, the Characters pages and
// Bulk share it. Beyond the Video tab's use: without `onFile` the slot is read-only (no picker, no
// drop — Bulk shows a character's default pictures this way); without `token` no token chip is
// shown (outside the Studio's prompt); without `onClear` there is no remove button; with
// `onBrowse` a small folder button (class `browse` on the slot) opens the wardrobe finder
// ("Wardrobe (2026-09-25b)" — the Video tab's Outfit and Background slots).

import { useRef, useState } from "react";
import { FolderOpen } from "lucide-react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

/** What a slot shows: our R2 URL ("" while the upload runs) and a display name; `preview` (an
 *  object URL) and `uploading` only while a file from this browser is on its way. The Studio's
 *  WanSlot / WanClip state (useWanVideo) fits as it is. */
export type WanSlotFile = { url: string; name?: string; preview?: string; uploading?: boolean };

export type WanSlotProps = {
  title: string;
  hint: string;
  /** shown instead of the hint once the slot is filled */
  meta?: string;
  /** the slot's live token in the prompt; null → "skipped"; left out → no token chip */
  token?: string | null;
  slot: WanSlotFile | null;
  video?: boolean;
  bad?: boolean;
  /** a picked or dropped file; left out → the slot is read-only */
  onFile?: (f: File) => void;
  /** a link dropped in (a result dragged from the gallery) */
  onUrl?: (url: string) => void;
  /** the remove button; left out → none */
  onClear?: () => void;
  /** the pointer / focus is on the slot (the Video tab lights its token in the prompt) */
  onHot?: (on: boolean) => void;
  /** a folder button beside the remove button: choose the picture from the wardrobe instead
   *  (the caller opens the finder); left out → none */
  onBrowse?: () => void;
};

const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

/** One upload slot: thumbnail, what it is, its live @ token (or "skipped"),
 *  remove. Click to pick; drop a file, or a result dragged from the gallery. */
export function WanSlot({ title, hint, meta, token, slot, video, bad, onFile, onUrl, onClear, onHot, onBrowse }: WanSlotProps) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const readOnly = !onFile;
  const src = slot ? slot.preview || (video ? slot.url : slot.url ? thumbUrl(slot.url, 64) : "") : "";
  const line = slot ? (slot.uploading ? `${slot.name ?? "file"} · uploading…` : meta || slot.name || "") : hint;
  return (
    <>
      <div
        className={cls("rs-wslot", slot && "filled", over && "over", bad && "bad", onBrowse && "browse")}
        role={readOnly ? undefined : "button"}
        tabIndex={readOnly ? undefined : 0}
        aria-label={readOnly ? undefined : `${title}: ${slot ? "replace" : "add"}`}
        style={readOnly ? { cursor: "default" } : undefined}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            input.current?.click();
          }
        }}
        onDragOver={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (!onFile) return;
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) {
            onFile(f);
            return;
          }
          const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
          if (url) onUrl?.(url);
        }}
        onMouseEnter={() => onHot?.(true)}
        onMouseLeave={() => onHot?.(false)}
        onFocus={() => onHot?.(true)}
        onBlur={() => onHot?.(false)}
      >
        <span className="th">
          {src ? (
            video ? (
              <video
                src={src}
                muted
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  try {
                    el.currentTime = Math.min(0.1, (el.duration || 0) / 2);
                  } catch {
                    /* no frame: the box stays empty */
                  }
                }}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt="" onError={thumbFallback} />
            )
          ) : (
            <span className="plus">+</span>
          )}
        </span>
        <span className="m">
          <span className="t">{title}</span>
          <span className="s" title={line}>
            {line}
          </span>
        </span>
        {token === undefined ? <span /> : <span className={cls("rs-wtok", !token && "skip")}>{token ?? "skipped"}</span>}
        {onBrowse && (
          <button
            type="button"
            className="rs-wbrowse"
            title="choose from the wardrobe"
            aria-label={`${title}: choose from the wardrobe`}
            onClick={(e) => {
              e.stopPropagation();
              onBrowse();
            }}
            // Enter / Space on this button must not reach the slot's own key handler (the file picker)
            onKeyDown={(e) => e.stopPropagation()}
          >
            <FolderOpen size={13} strokeWidth={1.75} aria-hidden />
          </button>
        )}
        {slot && onClear ? (
          <button
            type="button"
            className="rs-x"
            title={`remove the ${title.toLowerCase()}`}
            aria-label={`remove the ${title.toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
          >
            ×
          </button>
        ) : (
          <span className="rs-wxgap" />
        )}
      </div>
      {onFile && (
        <input
          ref={input}
          type="file"
          accept={video ? "video/*" : "image/*"}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      )}
    </>
  );
}

export default WanSlot;
