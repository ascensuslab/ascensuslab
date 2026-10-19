// A running step's real progress in History's Steps (slice PG1, 2026-10-19): the words beside the time — the gpu step's
// "42 %" (the worker's), the carousel's edit "3 of 8" — mono, and the 2 px bar along the row's foot. Nothing for a step
// without a real number (runViewModel.stepLiveOf → null: a Wan step keeps its clock only). Pure markup.

import { ProgressBar } from "@/components/ui/ProgressBar";
import type { StepRow } from "@/components/history/run/runViewModel";

export function StepLive({ live }: { live: StepRow["live"] }) {
  if (!live) return null;
  return (
    <>
      <span className="pg" data-live={live.text}>
        {live.text}
      </span>
      <ProgressBar pct={live.pct} sweep={live.sweep} label={live.text} />
    </>
  );
}
