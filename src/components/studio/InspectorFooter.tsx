"use client";

// Always-visible footer of the Image panel (dev mode; Video's controls are the bar since the
// Stone redesign): cost preflight (with the .short 402 state + disabled CTA), the batch-count
// stepper (the design's "Generate 4"), and the one primary button. ⌘⏎ / Ctrl+⏎ submits.

import { useEffect } from "react";
import { Sparkles } from "lucide-react";
import { useStudio } from "@/components/studio/useStudioState";
import BillingCostBox from "@/components/costs/BillingCostBox";
import Button, { BlockWhy } from "@/components/ui/Button";

export default function InspectorFooter() {
  const s = useStudio();
  const isFsw = s.mode === "faceswap";
  const n = isFsw ? 1 : s.batchCount;
  const total = s.cost * n;

  const what = isFsw ? `1 × faceswap · raw` : `${n} × ${s.dims.width}×${s.dims.height} · raw`;

  // Why the CTA is disabled, in words (the old 5-way label state machine).
  let blocker: string | null = null;
  if (isFsw && !s.img?.value) blocker = "add a target image first (Faceswap · target)";
  else if (!isFsw && s.mode === "i2i" && !s.img?.value)
    blocker = "add a source image first (Compose · source)";
  else if (s.uploading) blocker = "uploading…";

  const label = isFsw ? "Faceswap" : n > 1 ? `Generate ${n}` : "Generate";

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
        totalCredits={total}
        credits={s.credits}
      />
      {!isFsw && (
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
      {blocker && <BlockWhy>{blocker}</BlockWhy>}
    </div>
  );
}
