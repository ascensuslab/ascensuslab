"use client";

// Character swap's bar in the Video Studio (CSW4, 2026-12-01 — the handoff's section 5, "The bar" and "The tick box"):
// the picture swap's block with a reel in the place (its poster, ▶ and its length at the bottom left, Remove; empty:
// "Drop the reel to reproduce") and her three beside it; in the foot Quality 480p | 720p, under it the small tick box
// "Stop at the swap to check" (ticked by default, kept per person), then Tries and Generate with the price both set:
// ticked = up to the cut-out, unticked = the whole reel; no reel = the button off, no price. The place is the bar's
// reel place (CSW2's contract, source/useBar.tsx: a drag it takes lights it, "Drop it here"); her three as the picture
// swap's (a click opens Her photos, the one picked there replaces it for this bar only).

import { Icon, Seg } from "@/components/blueprints/bits";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { HER_LABELS, usd, type HerThree } from "@/lib/studio/characterSwap";
import { VIDEO_QUALITIES, clock, type VideoQuality } from "@/lib/characterSwap/video";
import { Media } from "../shared";
import { DropHere } from "../source/useBar";

/** the block: the reel's place and her three */
export function SwapVideoBlock({ reel, seconds, her, ready, onAdd, onRemove, onPickHer, onHer, herFor, swapped, onHerBack }: {
  reel: StudioPic | null;
  /** the reel's length, read in the browser */
  seconds: number | null;
  her: HerThree;
  /** a drag the reel's place takes is on */
  ready: boolean;
  onAdd: () => void;
  onRemove: () => void;
  onPickHer: (() => void) | null;
  /** a click on one of her three (Her photos opens; the one picked there replaces it) */
  onHer: (k: keyof HerThree) => void;
  herFor: keyof HerThree | null;
  swapped: Partial<HerThree>;
  onHerBack: (k: keyof HerThree) => void;
}) {
  return (
    <section className={`bp-sec cs-block${ready ? " over" : ""}`} aria-label="The reel to reproduce, and her pictures">
      <div className="cs-place">
        <DropHere on={ready} />
        {reel ? (
          <div className="cs-in csv-reel" role="img" aria-label="The reel to reproduce">
            <Media url={reel.url} kind="video" />
            <button type="button" className="cs-rm" onClick={onRemove} aria-label="Remove the reel" title="Remove">
              {Icon.x(9)}
            </button>
            <span className="cs-tag csv-len" title={reel.from ? `${reel.label || "The reel"} · ${reel.from}` : reel.label}>
              <span className="pl" aria-hidden>▶</span>
              {seconds !== null ? clock(seconds) : "…"}
            </span>
          </div>
        ) : (
          <button type="button" className="cs-empty" onClick={onAdd}>
            <span className="ic">{Icon.film(22)}</span>
            <b>Drop the reel to reproduce</b>
            <span>from Trending, Saved or your tries</span>
          </button>
        )}
      </div>
      <div className="cs-her" aria-label="Her pictures, sent with it">
        {(["face", "bust", "body"] as const).map((k) =>
          her[k] ? (
            <span key={k} className={`cs-hp pick${herFor === k ? " on" : ""}`}>
              <button type="button" className="cs-hpb" onClick={() => onHer(k)} title="Swap this picture of her" aria-pressed={herFor === k}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={her[k]!} alt={HER_LABELS[k].alt} loading="lazy" />
              </button>
              {swapped[k] ? (
                <button type="button" className="back" onClick={() => onHerBack(k)} aria-label={`Put her own ${HER_LABELS[k].name.toLowerCase()} back`} title="Put hers back">
                  {Icon.undo(10)}
                </button>
              ) : null}
            </span>
          ) : (
            <button key={k} type="button" className="cs-hp none" onClick={onPickHer ?? undefined} disabled={!onPickHer} title={onPickHer ? "Pick her" : `No ${HER_LABELS[k].name.toLowerCase()} picture yet`}>
              <span>{HER_LABELS[k].name}</span>
            </button>
          ),
        )}
      </div>
    </section>
  );
}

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
export function SwapVideoFoot({ quality, onQuality, stop, onStop, tries, onTries, price, blocked, sending, onGenerate }: {
  quality: VideoQuality;
  onQuality: (q: VideoQuality) => void;
  stop: boolean;
  onStop: (v: boolean) => void;
  tries: number;
  onTries: (n: number) => void;
  /** null = no reel (or its length not read yet): no price */
  price: number | null;
  blocked: string | null;
  sending: boolean;
  onGenerate: () => void;
}) {
  return (
    <div className="bp-foot st-foot st-s3 cs-foot csv-foot" aria-label="Quality, the stop, tries and Generate">
      <div className="cs-setr">
        <span className="l">Quality</span>
        <Seg label="Quality" value={quality} options={VIDEO_QUALITIES.map((q) => ({ value: q, label: q }))} onPick={(q) => onQuality(q as VideoQuality)} />
      </div>
      <TickBox on={stop} onChange={onStop} label="Stop at the swap to check" />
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
          disabled={!!blocked || sending}
          title={blocked ?? (price !== null ? `≈ ${usd(price)} on your Atlas and OpenRouter keys${stop ? " — it stops at the swap for a look" : ""}` : undefined)}
        >
          {Icon.spark(14)}
          {sending ? "Sending…" : "Generate"}
          {price !== null ? <span className="pr">≈ {usd(price)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
