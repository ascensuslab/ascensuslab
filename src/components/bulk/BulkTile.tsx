"use client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { TileFail } from "@/components/ui/unified";

// One source tile in the bulk grid — fixed 3:4 geometry, all states INSIDE
// the box (same founder rule as the studio): ready → running (scrim + elapsed
// + indeterminate sweep) → done (source dims to 34%, ×n badge) → failed.

export type BulkTileState = "ready" | "running" | "done" | "failed";

export default function BulkTile({
  img,
  video,
  state,
  elapsed,
  badge,
  title,
  failText,
  label,
  onRemove,
  onClick,
  picked,
  onPick,
  pickVisible,
}: {
  img?: string;
  /** Phase Z6: the source is a driving VIDEO (blob/R2 url — render <video>,
   *  never thumbUrl an mp4). Flag, not sniffing: blob urls carry no extension. */
  video?: boolean;
  state: BulkTileState;
  /** mono clock shown while running, e.g. "00:15" */
  elapsed?: string;
  /** done count badge (×n) */
  badge?: number;
  title?: string;
  failText?: string;
  /** subtle in-tile status word ("prompting" · "queued" · "rendering") */
  label?: string;
  onRemove?: () => void;
  /** live mode: opens the result preview */
  onClick?: () => void;
  /** drop 12 §6 — staging multi-select */
  picked?: boolean;
  onPick?: (shift: boolean) => void;
  pickVisible?: boolean;
}) {
  return (
    <div
      className={`rs-btile rs-tile ${state} ${onClick ? "click" : ""} ${picked ? "on" : ""}`}
      title={title}
      onClick={(e) => {
        if (onPick && (e.shiftKey || e.metaKey || e.ctrlKey || (pickVisible && state === "ready"))) {
          onPick(e.shiftKey);
          return;
        }
        onClick?.();
      }}
    >
      {img &&
        (video ? (
          <video src={img} muted playsInline preload="metadata" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(img, 400)} onError={thumbFallback} alt={title ?? ""} loading="lazy" />
        ))}
      {state === "running" && (
        <>
          <span className="scrim" />
          {label && <span className="lb">{label}</span>}
          {elapsed && <span className="el">{elapsed}</span>}
          <span className="rs-wire" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} />
        </>
      )}
      {state === "failed" && (
        <TileFail word="failed" reason={failText} money="REFUNDED" />
      )}
      {state === "done" && badge != null && badge > 0 && (
        <span className="ok rs-mono">{badge}</span>
      )}
      {onPick && state === "ready" && (
        <span
          className="pick"
          style={pickVisible ? { opacity: 1 } : undefined}
          role="checkbox"
          aria-checked={picked ?? false}
          onClick={(e) => {
            e.stopPropagation();
            onPick(e.shiftKey);
          }}
        >
          {picked ? "✓" : ""}
        </span>
      )}
      {onRemove && (
        <button
          type="button"
          className="x"
          title="remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}
