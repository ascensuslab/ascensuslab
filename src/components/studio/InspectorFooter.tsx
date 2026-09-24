"use client";

// Always-visible footer: cost preflight (with the .short 402 state + disabled
// CTA), the batch-count stepper (the design's "Generate 4"), and the one
// primary button — ink, never coloured. ⌘⏎ / Ctrl+⏎ submits.

import { useEffect } from "react";
import { Sparkles } from "lucide-react";
import { useStudio } from "@/components/studio/useStudioState";
import BillingCostBox from "@/components/costs/BillingCostBox";
import Button, { BlockWhy } from "@/components/ui/Button";
import { estWanUsd, fmtUsd } from "@/lib/pricing";

export default function InspectorFooter() {
  const s = useStudio();
  const isVideo = s.mode === "video";
  const isFsw = s.mode === "faceswap";
  const n = isVideo || isFsw ? 1 : s.batchCount;
  const unit = isVideo ? 0 : s.cost;
  const total = unit * n;
  const v = s.video;

  const what = isVideo
    ? `1 × ${v.resolution} · ${v.duration}s · wan3`
    : isFsw
      ? `1 × faceswap · raw`
      : `${n} × ${s.dims.width}×${s.dims.height} · raw`;

  // Why the CTA is disabled, in words (the old 5-way label state machine).
  // Video: the first of useWanVideo's blockers, in the contract's order.
  let blocker: string | null = null;
  if (isVideo) blocker = v.blockers[0] ?? null;
  else if (isFsw && !s.img?.value) blocker = "add a target image first (Faceswap · target)";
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
      <BillingCostBox
        what={what}
        count={n}
        video={isVideo}
        totalCredits={total}
        credits={s.credits}
        byok={
          isVideo
            ? {
                // Atlas prices each resolution differently: `what` above names the one selected
                usd: estWanUsd(v.duration, v.resolution),
                note: `${fmtUsd(v.usdPerSecond)} per second · app adds $0`,
              }
            : undefined
        }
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
      <Button
        block
        hint="⌘⏎"
        icon={<Sparkles size={13} strokeWidth={2} />}
        disabled={!s.canQueue}
        onClick={() => s.queue()}
      >
        {label}
      </Button>
      {blocker && (
        <BlockWhy>
          {isVideo && v.blockers.length > 1 ? (
            // the first reason, plus how many more — hover lists them all, in order
            <span title={v.blockers.join("\n")}>
              {blocker} · +{v.blockers.length - 1} more
            </span>
          ) : (
            blocker
          )}
        </BlockWhy>
      )}
    </div>
  );
}
