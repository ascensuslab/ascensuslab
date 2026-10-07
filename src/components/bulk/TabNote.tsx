// "Keep this tab open" (Daniel, 2026-09-26): a Bulk batch's loop — the Gemini analysis, then the Wan
// submits — runs in THIS browser tab; once every clip is on Atlas the webhook + reconcile finish it
// with no tab open. One line in the header's right side says which: on the staging screen while
// the clips upload and the batch is created, on the monitor from the engine's counts (WanMonitor).
// Bulk › Photos (bulk-k, 2026-09-29): the same three lines in photos (`kind="photos"`, SwapMonitor) —
// the loop sends each photo to /api/bulk/generate-swap; once every photo is on RunPod the status
// poll / reconcile / webhook finish it with no tab open. Bulk › Carousels (2026-10-04): `kind="carousels"`
// (CarouselMonitor) — "the slides finish on their own" once every photo is read and its slides are on Atlas.

export type TabNoteState = "keep" | "close" | "paused";

const nouns = { clips: ["clip", "clips", "videos"], photos: ["photo", "photos", "images"], carousels: ["photo", "photos", "slides"] } as const;

/** `left` / `total` — the monitor's counts; the "keep" state without them (staging, where the Queue
 *  pill already counts the uploads) is the bare "Keep this tab open". `kind` — what the batch holds
 *  (default clips). */
export default function TabNote({
  state,
  left,
  total,
  kind = "clips",
}: {
  state: TabNoteState;
  left?: number;
  total?: number;
  kind?: "clips" | "photos" | "carousels";
}) {
  const [one, many, results] = nouns[kind];
  const noun = (n: number) => (n === 1 ? one : many);
  if (state === "close")
    return (
      <span className="st-tabnote" role="status">
        <span className="t">✓ You can close this tab · the {results} finish on their own</span>
      </span>
    );
  if (state === "paused")
    return (
      <span className="st-tabnote" role="status">
        <span className="t">
          Paused · press Resume to send the remaining <span className="num">{left ?? 0}</span> {noun(left ?? 0)}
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
            {` ${noun(total)} still to send`}
          </>
        )}
      </span>
    </span>
  );
}
