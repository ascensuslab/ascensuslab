"use client";

// Character swap's bar (CSW1, 2026-12-01 — the handoff's section 4, "The bar"): under the picks, one block — on the left
// the picture's place (9:16, the picture shown whole, Remove, its Frame / Slide tag), on the right her three pictures
// stacked (face, bust, body: from the character); in the foot Settings folded with its values on the row (Quality 1K ·
// 2K · 4K, Shape The picture's · 9:16 · 3:4 · 1:1), Tries 1 · 2 · 4 and Generate with the press's price. No prompt, no
// template, no Neon step in the bar. CSW2: the place is the bar's first place (source/useBar.tsx: a drag it takes lights
// it, "Drop it here"); a click on it empty shows the right side's last source; a click on one of her three opens Her
// photos, and the one picked there replaces it for this bar only (the character does not change). CSW3: a "Frame …" tag
// whose reel is known is a button — Pick another frame opens Keyframe on that reel, at that time.
// CSW6: the foot's first row, "Match" Body · Pose (the owner's templates B and A; Body the default), with its hint —
// a setting of the engine like Quality and Shape (kept, stamped, restored by Use again), priced in Generate.

import { useState } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { HER_LABELS, SWAP_MATCHES, SWAP_SHAPES, swapSettingsLine, usd, type HerThree, type SwapQuality, type SwapSettings } from "@/lib/studio/characterSwap";
import { readMatch } from "@/lib/characterSwap/templates";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";
import { DropHere } from "../source/useBar";

/** the block: the place and her three */
export function SwapBlock({ place, her, ready, onAdd, onRemove, onFrame, onPickHer, onHer, herFor, swapped, onHerBack }: {
  place: StudioPic | null;
  her: HerThree;
  /** CSW2: a drag the place takes is on */
  ready: boolean;
  onAdd: () => void;
  onRemove: () => void;
  /** CSW3: the place's frame tag pressed (Keyframe on its reel); null = its reel is not known */
  onFrame?: (() => void) | null;
  /** no character picked: a click on her places asks for her */
  onPickHer: (() => void) | null;
  /** CSW2: a click on one of her three (Her photos opens; the one picked there replaces it) */
  onHer: (k: keyof HerThree) => void;
  /** the one being picked now */
  herFor: keyof HerThree | null;
  /** her pictures replaced for this bar only (each with Put hers back) */
  swapped: Partial<HerThree>;
  onHerBack: (k: keyof HerThree) => void;
}) {
  const tag = place && /^(Frame|Slide)\b/.test(place.label) ? place.label : null;
  return (
    <section className={`bp-sec cs-block${ready ? " over" : ""}`} aria-label="The picture to reproduce, and her pictures">
      <div className="cs-place">
        <DropHere on={ready} />
        {place ? (
          <div className="cs-in">
            <Media url={place.url} kind="image" big />
            <button type="button" className="cs-rm" onClick={onRemove} aria-label="Remove the picture" title="Remove">
              {Icon.x(9)}
            </button>
            {tag && onFrame ? (
              <button type="button" className="cs-tag tl-tagbtn" onClick={onFrame} title={`${tag}${place.from ? ` · ${place.from}` : ""} — pick another frame`} aria-label={`${tag}: pick another frame`}>
                {ToolIcon.keyframe(11)} {tag}
              </button>
            ) : tag ? (
              <span className="cs-tag" title={place.from ? `${tag} · ${place.from}` : tag}>
                {ToolIcon.keyframe(11)} {tag}
              </span>
            ) : null}
          </div>
        ) : (
          <button type="button" className="cs-empty" onClick={onAdd}>
            <span className="ic">{Icon.image(22)}</span>
            <b>Drop the picture to reproduce</b>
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

/** the foot: Match, Settings folded, Tries, Generate */
export function SwapFoot({ settings, qualities, onSettings, tries, onTries, price, blocked, sending, onGenerate }: {
  settings: SwapSettings;
  qualities: readonly SwapQuality[];
  onSettings: (s: SwapSettings) => void;
  tries: number;
  onTries: (n: number) => void;
  price: number;
  blocked: string | null;
  sending: boolean;
  onGenerate: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bp-foot st-foot st-s3 cs-foot" aria-label="Match, settings, tries and Generate">
      <div className="cs-match">
        <span className="l">Match</span>
        <Seg label="Match" value={settings.match} options={SWAP_MATCHES.map((m) => ({ value: m.value, label: m.label, title: m.hint }))} onPick={(m) => onSettings({ ...settings, match: readMatch(m) })} />
        <span className="h">{SWAP_MATCHES.find((m) => m.value === settings.match)?.hint}</span>
      </div>
      <div className={`st-sets${open ? " open" : ""}`}>
        <button type="button" className="st-setsbtn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="l">Settings</span>
          <span className="c">{swapSettingsLine(settings)}</span>
          <span className="ch">{Icon.chevron(12)}</span>
        </button>
        {open ? (
          <div className="cs-sets">
            <div className="cs-setr">
              <span className="l">Quality</span>
              <Seg label="Quality" value={settings.quality} options={qualities.map((q) => ({ value: q, label: q }))} onPick={(q) => onSettings({ ...settings, quality: q as SwapQuality })} />
            </div>
            <div className="cs-setr">
              <span className="l">Shape</span>
              <Seg label="Shape" value={settings.shape} options={SWAP_SHAPES.map((x) => ({ value: x.value, label: x.label }))} onPick={(v) => onSettings({ ...settings, shape: v as SwapSettings["shape"] })} />
            </div>
          </div>
        ) : null}
      </div>
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Tries</span>
          <Seg label="Tries per press" value={String(tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => onTries(Number(x))} />
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!blocked || sending} title={blocked ?? `≈ ${usd(price)} on your Atlas and OpenRouter keys`}>
          {Icon.spark(14)}
          {sending ? "Sending…" : "Generate"}
          <span className="pr">≈ {usd(price)}</span>
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
