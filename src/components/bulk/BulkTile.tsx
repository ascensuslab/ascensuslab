"use client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

// One source tile in the bulk grid — fixed 3:4 geometry, all states INSIDE
// the box (same founder rule as the studio): ready → running (scrim + elapsed
// + indeterminate sweep) → done (source dims to 34%, ×n badge) → failed.

export type BulkTileState = "ready" | "running" | "done" | "failed";

export default function BulkTile({
  img,
  state,
  elapsed,
  badge,
  title,
  failText,
  label,
  onRemove,
  onClick,
}: {
  img?: string;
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
}) {
  return (
    <div className={`rs-btile ${state} ${onClick ? "click" : ""}`} title={title} onClick={onClick}>
      {img && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(img, 400)} onError={thumbFallback} alt={title ?? ""} loading="lazy" />
      )}
      {state === "running" && (
        <>
          <span className="scrim" />
          {label && <span className="lb">{label}</span>}
          {elapsed && <span className="el">{elapsed}</span>}
          <span className="rs-ind">
            <i />
          </span>
        </>
      )}
      {state === "failed" && (
        <>
          <span className="scrim fail" />
          <span className="el fail">{failText ?? "failed"}</span>
        </>
      )}
      {state === "done" && badge != null && badge > 0 && (
        <span className="ok rs-mono">{badge}</span>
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
