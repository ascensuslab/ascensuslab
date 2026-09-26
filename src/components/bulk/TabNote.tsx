// "Keep this tab open" (Daniel, 2026-09-26): a Bulk batch's loop — prompt enhance, then the Wan
// submits — runs in THIS browser tab; once every clip is on Atlas the webhook + reconcile finish it
// with no tab open. One line in the header's right side says which: on the staging screen while
// the clips upload and the batch is created, on the monitor from the engine's counts (WanMonitor).

export type TabNoteState = "keep" | "close" | "paused";

const clips = (n: number) => (n === 1 ? "clip" : "clips");

/** `left` / `total` — the monitor's counts; the "keep" state without them (staging, where the Queue
 *  pill already counts the uploads) is the bare "Keep this tab open". */
export default function TabNote({ state, left, total }: { state: TabNoteState; left?: number; total?: number }) {
  if (state === "close")
    return (
      <span className="st-tabnote" role="status">
        <span className="t">✓ You can close this tab · the videos finish on their own</span>
      </span>
    );
  if (state === "paused")
    return (
      <span className="st-tabnote" role="status">
        <span className="t">
          Paused · press Resume to send the remaining <span className="num">{left ?? 0}</span> {clips(left ?? 0)}
        </span>
      </span>
    );
  return (
    <span className="st-tabnote keep" role="status">
      <i aria-hidden />
      <span className="t">
        Keep this tab open
        {left != null && total != null && (
          <>
            {" · "}
            <span className="num">{left}</span> of <span className="num">{total}</span>
            {` ${clips(total)} still to send`}
          </>
        )}
      </span>
    </span>
  );
}
