"use client";
// VE4 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): "ElevenLabs credits · 130,423 / 307,080 used", as
// ElevenLabs' own Subscription page counts them; what is left and the reset date in the hover; a run that needs more
// than is left adds "needs ≈ N, M left" (a warning, never a block). Nothing at all while the count is unknown.
import { tipAttrs } from "@/components/ui/HoverTips";
import { elCreditsLine, elCreditsTip, elShortfallText, type ElCredits } from "@/lib/dubbing/credits";

export function ElCreditsLine({ credits, short = null }: { credits: ElCredits | null; short?: { needs: number; left: number } | null }) {
  if (!credits) return null;
  return (
    <div className="vc-credits tnum" role="status" {...tipAttrs({ name: "ElevenLabs credits", say: elCreditsTip(credits) })}>
      <span>{elCreditsLine(credits)}</span>
      {short ? <span className="short">· {elShortfallText(short)}</span> : null}
    </div>
  );
}
