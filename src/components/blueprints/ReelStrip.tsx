"use client";

// The batch under the bar: every reel as a numbered tile (64 × 96, 54 × 80 on the phone; Bartolic 2026-11-26: bigger) (its frame, else its poster) with where it stands on the
// tab on screen — in use ✓, to review, generating, failed, waiting — the one on screen outlined; "+" adds a reel, × takes
// one out of the batch (its tries stay in History).

import type { RunState, StepStand } from "@/lib/blueprints/model";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { Icon } from "./bits";

const WORD: Record<StepStand["kind"], string> = {
  chosen: "In use",
  review: "To review",
  working: "Working",
  failed: "Failed",
  ready: "Ready",
  blocked: "Waiting",
  skipped: "Skipped",
};

export default function ReelStrip({ runs, active, marks, onOpen, onAdd, onRemove }: {
  runs: RunState[];
  active: string;
  /** each reel's stand on the tab on screen, in the runs' order */
  marks: StepStand["kind"][];
  onOpen: (rid: string) => void;
  onAdd: () => void;
  onRemove: (rid: string) => void;
}) {
  const n = (k: StepStand["kind"]) => marks.filter((m) => m === k).length;
  const summary = [`${runs.length} ${runs.length === 1 ? "reel" : "reels"}`, n("chosen") ? `${n("chosen")} done` : "", n("review") ? `${n("review")} to review` : "", n("working") ? `${n("working")} working` : "", n("failed") ? `${n("failed")} failed` : ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="bp-strip-q" role="list" aria-label="Reels in this batch">
      <span className="bp-glass" aria-hidden />
      <span className="sum">{summary}</span>
      <div className="row">
        {runs.map((r, i) => {
          const pic = r.frame ?? r.reel?.poster ?? null;
          const m = marks[i] ?? "blocked";
          const handle = r.reel?.handle.replace(/^@/, "");
          return (
            <div key={r.rid} role="listitem" className={`bp-q ${m}${r.rid === active ? " on" : ""}`}>
              <button type="button" className="th" onClick={() => onOpen(r.rid)} title={`Reel ${i + 1}${handle ? ` · @${handle}` : ""} · ${WORD[m]}`} aria-current={r.rid === active ? "true" : undefined}>
                {pic ? <img src={thumbUrl(pic, 200)} onError={thumbFallback} alt="" /> : <span className={`ph${r.pending ? " rs-skel" : ""}`} />}
                <span className="no">{i + 1}</span>
                <span className="dot" aria-label={WORD[m]}>
                  {m === "chosen" ? Icon.check(10) : null}
                </span>
              </button>
              {runs.length > 1 ? (
                <button type="button" className="rm" onClick={() => onRemove(r.rid)} aria-label={`Take reel ${i + 1} out of the batch`} title="Take out of the batch">
                  {Icon.x(10)}
                </button>
              ) : null}
            </div>
          );
        })}
        <button type="button" className="bp-qadd" onClick={onAdd} aria-label="Add a reel" title="Add a reel (pick it on the Reel tab)">
          {Icon.plus(18)}
        </button>
      </div>
    </div>
  );
}
