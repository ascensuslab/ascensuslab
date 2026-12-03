"use client";

// Character swap's bar (CSW1, 2026-12-01 — the handoff's section 4, "The bar"): under the picks, its pictures (CSW8: the
// plain model's panel — the picture to reproduce, her face, bust, body: ./SwapPics.tsx); in the foot Settings folded
// with its values on the row (Quality 1K · 2K · 4K, Shape The picture's · 9:16 · 3:4 · 1:1), Tries 1 · 2 · 4 and
// Generate with the press's price. No prompt, no template, no Neon step in the bar.
// CSW6: the foot's first row, "Match" Body · Pose (the owner's templates B and A; Body the default), with its hint —
// a setting of the engine like Quality and Shape (kept, stamped, restored by Use again), priced in Generate.
// MS1 (2026-12-02): Body and Pose are each on or off (one at least): both = a Body and a Pose picture per try.
// SS1 (2026-12-02): "Stop before the swap" — each run pauses with its swap prompt written; the try opens on the Swap
// step's pictures and prompt, editable, and Swap goes on from there.

import { useState } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import { TRIES } from "@/lib/studio/play";
import { SWAP_MATCHES, SWAP_SHAPES, countOf, generateWords, swapSettingsLine, toggleMatch, usd, type SwapQuality, type SwapSettings, type SwapShape } from "@/lib/studio/characterSwap";
import { HelpTip } from "@/components/playground/SettingHelp";
import { TickBox } from "../swapVideo/SwapVideoBar";

/** the ⓘ beside Match (the owner, 12-01 13:27Z: "an info element … on hover, it says exactly the issues with both, so why
 *  there is body, why there's pose"; 13:29Z: not "squeezed" — her body "can match" the other woman's; Body's point is
 *  that the model never sees the other woman's body; 13:33Z: "a very slight silhouette of the pose" — the room-only
 *  map's fill keeps a faint trace of where she stood) */
/** `pair`: the picture swap's last line (both = one of each per try); the video swap makes one video */
export const matchInfo = (pair: boolean) => (
  <>
    <span>
      <b>Body</b>: the original woman is cut out, so Seedream only gets the room and a very slight
      silhouette of the pose. Her own pictures are the only body the model sees, which keeps her shape truer to her. The
      pose can drift a little.
    </span>
    <span>
      <b>Pose</b> (the default): Seedream gets the full outline of the original picture, including the original woman. Pose and
      framing come out exact, but her body can end up matching the original woman&apos;s instead of her own.
    </span>
    <span>When her own body shape matters most, try Body.{pair ? " Pick both to get one of each for every try." : " Both maps are made on every video try; you can switch on the try."}</span>
  </>
);

/** Settings, folded with its values on the row: Quality 1K · 2K · 4K, Shape The picture's · 9:16 · 3:4 · 1:1 (Seedream's
 *  size — Character swap's and Describe & generate's, DG1) */
export function SizeSettings({ value, qualities, onChange }: { value: { quality: SwapQuality; shape: SwapShape }; qualities: readonly SwapQuality[]; onChange: (v: { quality: SwapQuality; shape: SwapShape }) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`st-sets${open ? " open" : ""}`}>
      <button type="button" className="st-setsbtn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="l">Settings</span>
        <span className="c">{swapSettingsLine(value)}</span>
        <span className="ch">{Icon.chevron(12)}</span>
      </button>
      {open ? (
        <div className="cs-sets">
          <div className="cs-setr">
            <span className="l">Quality</span>
            <Seg label="Quality" value={value.quality} options={qualities.map((q) => ({ value: q, label: q }))} onPick={(q) => onChange({ ...value, quality: q as SwapQuality })} />
          </div>
          <div className="cs-setr">
            <span className="l">Shape</span>
            <Seg label="Shape" value={value.shape} options={SWAP_SHAPES.map((x) => ({ value: x.value, label: x.label }))} onPick={(v) => onChange({ ...value, shape: v as SwapShape })} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** the foot: Match, Settings folded, Tries, Generate */
export function SwapFoot({ settings, qualities, onSettings, tries, onTries, price, runs, blocked, sending, onGenerate }: {
  settings: SwapSettings;
  qualities: readonly SwapQuality[];
  onSettings: (s: SwapSettings) => void;
  tries: number;
  onTries: (n: number) => void;
  price: number;
  /** BK1: the tries a press makes (pictures × tries): "Generate 8" */
  runs: number;
  blocked: string | null;
  /** a press on its way: how far ("Sending 3/4") */
  sending: { done: number; of: number } | null;
  onGenerate: () => void;
}) {
  return (
    <div className="bp-foot st-foot st-s3 cs-foot" aria-label="Match, settings, tries and Generate">
      <div className="cs-match">
        <span className="l">Match</span>
        <div className="bp-seg" role="group" aria-label="Match: Body, Pose or both">
          {SWAP_MATCHES.map((m) => {
            const on = settings.matches.includes(m.value);
            const last = on && settings.matches.length === 1;
            return (
              <button key={m.value} type="button" aria-pressed={on} className={on ? "on" : undefined} title={last ? `${m.hint} · one match stays on` : m.hint} onClick={() => onSettings({ ...settings, matches: toggleMatch(settings.matches, m.value) })}>
                {m.label}
              </button>
            );
          })}
        </div>
        <HelpTip head="Body or Pose?" text={matchInfo(true)} className="cs-info" label="What Body and Pose do" tipClass="cs-info-tip">
          {Icon.info(15)}
        </HelpTip>
        <span className="h">{settings.matches.length > 1 ? "One Body and one Pose picture per try" : SWAP_MATCHES.find((m) => m.value === settings.matches[0])?.hint}</span>
      </div>
      <SizeSettings value={settings} qualities={qualities} onChange={(v) => onSettings({ ...settings, ...v })} />
      {/* SS1 (the owner: "before the final swap happens i want it to stop there and look at the inputs and final prompt") */}
      <TickBox on={settings.stop} onChange={(v) => onSettings({ ...settings, stop: v })} label="Stop before the swap" />
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Tries</span>
          <Seg label="Tries per press" value={String(tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => onTries(Number(x))} />
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!blocked || !!sending} title={blocked ?? `≈ ${usd(price)} on your Atlas and OpenRouter keys for ${countOf(runs, "try", "tries")}${settings.stop ? " — each stops before the swap for a look" : ""}`}>
          {Icon.spark(14)}
          {generateWords(sending, runs)}
          <span className="pr">≈ {usd(price)}</span>
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
