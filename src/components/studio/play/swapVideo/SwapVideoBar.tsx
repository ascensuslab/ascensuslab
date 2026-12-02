"use client";

// Character swap's bar in the Video Studio (CSW4, 2026-12-01 — the handoff's section 5, "The bar" and "The tick box"):
// the picture swap's pictures with the reel first (CSW8: swap/SwapPics.tsx — ▶ and its length on its tag, Remove;
// empty: "Drop the reel to reproduce"), then her three; in the foot Quality 480p | 720p, under it the small tick box
// "Stop before the video" (KP3, 12-02; was "Stop at the swap to check"; ticked by default, kept per person), then Tries and Generate with the price both set:
// ticked = up to the cut-out, unticked = the whole reel; no reel = the button off, no price. KP1: under it the tick
// "Neon picks the keyframe" (off by default: Generate asks for each reel's keyframe first).

import { Icon, Seg } from "@/components/blueprints/bits";
import { TRIES } from "@/lib/studio/play";
import { countOf, generateWords, usd } from "@/lib/studio/characterSwap";
import { VIDEO_QUALITIES, type VideoQuality } from "@/lib/characterSwap/video";

/** the small tick box (16 px, radius 4): --m-btn with a tick when on, a 1.5 px --m-edge-2 outline when off */
export function TickBox({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="csv-chk">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className={`bx${on ? " on" : ""}`} aria-hidden>
        {on ? Icon.check(10) : null}
      </span>
      <span className="t">{label}</span>
    </label>
  );
}

/** the foot: Quality, the tick box, Tries, Generate */
export function SwapVideoFoot({ quality, onQuality, stop, onStop, auto, onAuto, tries, onTries, price, runs, blocked, sending, onGenerate, note }: {
  /** a soft note over the button (her Expressions picture not there: what goes in its place) */
  note?: string | null;
  quality: VideoQuality;
  onQuality: (q: VideoQuality) => void;
  stop: boolean;
  onStop: (v: boolean) => void;
  /** KP1: "Neon picks the keyframe" (off = Generate asks for each reel's keyframe first) */
  auto: boolean;
  onAuto: (v: boolean) => void;
  tries: number;
  onTries: (n: number) => void;
  /** null = no reel (or its length not read yet): no price */
  price: number | null;
  /** BK1: the tries a press makes (reels × tries): "Generate 6" */
  runs: number;
  blocked: string | null;
  /** a press on its way: how far ("Sending 3/6") */
  sending: { done: number; of: number } | null;
  onGenerate: () => void;
}) {
  return (
    <div className="bp-foot st-foot st-s3 cs-foot csv-foot" aria-label="Quality, the stop, tries and Generate">
      <div className="cs-setr">
        <span className="l">Quality</span>
        <Seg label="Quality" value={quality} options={VIDEO_QUALITIES.map((q) => ({ value: q, label: q }))} onPick={(q) => onQuality(q as VideoQuality)} />
      </div>
      <TickBox on={stop} onChange={onStop} label="Stop before the video" />
      <TickBox on={auto} onChange={onAuto} label="Neon picks the keyframe" />
      {note ? <p className="csv-note">{note}</p> : null}
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Tries</span>
          <Seg label="Tries per press" value={String(tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => onTries(Number(x))} />
        </span>
        <span className="sp" />
        <button
          type="button"
          className="bp-gen"
          onClick={onGenerate}
          disabled={!!blocked || !!sending}
          title={blocked ?? (price !== null ? `≈ ${usd(price)} on your Atlas and OpenRouter keys for ${countOf(runs, "try", "tries")}${auto ? "" : " — you pick each reel's keyframe first"}${stop ? " — each stops before the video for a look" : ""}` : undefined)}
        >
          {Icon.spark(14)}
          {generateWords(sending, runs)}
          {price !== null ? <span className="pr">≈ {usd(price)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
