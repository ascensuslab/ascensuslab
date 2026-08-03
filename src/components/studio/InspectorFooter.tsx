"use client";

// Always-visible footer: cost preflight (with the .short 402 state + disabled
// CTA), the batch-count stepper (the design's "Generate 4"), and the one
// primary button — ink, never coloured. ⌘⏎ / Ctrl+⏎ submits.

import { useEffect } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import CostBox from "@/components/ui/CostBox";
import Button from "@/components/ui/Button";
import { Hint } from "@/components/ui/fields";
import { VIDEO_PRESETS } from "@/lib/video-presets";

export default function InspectorFooter() {
  const s = useStudio();
  const isVideo = s.mode === "video";
  const isFsw = s.mode === "faceswap";
  const n = isVideo || isFsw ? 1 : s.batchCount;
  const unit = isVideo ? (s.video.cost ?? 0) : s.cost;
  const total = unit * n;
  const balance = s.credits ?? 0;
  const short = s.credits !== null && balance < total;

  const what = isVideo
    ? `1 × ${VIDEO_PRESETS[s.video.presetIdx].w}×${VIDEO_PRESETS[s.video.presetIdx].h} · video`
    : isFsw
      ? `1 × faceswap · raw`
      : `${n} × ${s.dims.width}×${s.dims.height} · raw`;

  // Why the CTA is disabled, in words (the old 5-way label state machine).
  let blocker: string | null = null;
  if (isVideo && (!s.video.drive?.url || !s.video.ref?.url))
    blocker = "add a driving video + a reference first (Video tab)";
  else if (isVideo && s.video.uploading) blocker = "uploading…";
  else if (!isVideo && isFsw && !s.img?.value) blocker = "add a target image first";
  else if (!isVideo && !isFsw && s.mode === "i2i" && !s.img?.value)
    blocker = "add a source image first (Compose · source)";
  else if (!isVideo && s.uploading) blocker = "uploading…";

  const label = isVideo
    ? `Generate video`
    : isFsw
      ? "Faceswap"
      : n > 1
        ? `Generate ${n}`
        : "Generate";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        s.queue();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.queue]);

  return (
    <div className="rs-foot">
      <CostBox
        what={what}
        cost={short ? `short ${total - balance} cr` : `${total} cr`}
        balanceLeft={`balance ${s.credits ?? "—"}`}
        balanceRight={short ? `needs ${total}` : `→ ${balance - total}`}
        short={short}
      />
      {!isVideo && !isFsw && (
        <div className="rs-count">
          <span className="lbl">batch</span>
          <button type="button" disabled={n <= 1} onClick={() => s.setBatchCount(Math.max(1, n - 1))}>
            −
          </button>
          <span className="v">{n}</span>
          <button type="button" disabled={n >= 8} onClick={() => s.setBatchCount(Math.min(8, n + 1))}>
            +
          </button>
        </div>
      )}
      <Button block hint="⌘⏎" disabled={!s.canQueue} onClick={() => s.queue()}>
        {label}
      </Button>
      {blocker && <Hint>{blocker}</Hint>}
    </div>
  );
}
