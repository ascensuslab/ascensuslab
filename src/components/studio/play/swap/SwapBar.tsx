"use client";

// Character swap's bar (CSW1, 2026-12-01 — the handoff's section 4, "The bar"): under the picks, one block — on the left
// the picture's place (9:16, the picture shown whole, Remove, its Frame / Slide tag), on the right her three pictures
// stacked (face, bust, body: from the character); in the foot Settings folded with its values on the row (Quality 1K ·
// 2K · 4K, Shape The picture's · 9:16 · 3:4 · 1:1), Tries 1 · 2 · 4 and Generate with the press's price. No prompt, no
// template, no Neon step in the bar. The place takes a drop (files, a tile of your tries), or a click opens the Add
// sheet (the right side's sources come in the next slice).

import { useState } from "react";
import { DropHint, type MediaDrop } from "@/components/ui/useMediaDrop";
import { Icon, Seg } from "@/components/blueprints/bits";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { HER_LABELS, SWAP_SHAPES, swapSettingsLine, usd, type HerThree, type SwapQuality, type SwapSettings } from "@/lib/studio/characterSwap";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";

/** the block: the place and her three */
export function SwapBlock({ place, her, drop, onAdd, onRemove, onPickHer }: {
  place: StudioPic | null;
  her: HerThree;
  drop: MediaDrop;
  onAdd: () => void;
  onRemove: () => void;
  /** no character picked: a click on her places asks for her */
  onPickHer: (() => void) | null;
}) {
  const tag = place && /^(Frame|Slide)\b/.test(place.label) ? place.label : null;
  return (
    <section className={`bp-sec cs-block bp-dropzone${drop.over ? " over" : ""}`} aria-label="The picture to reproduce, and her pictures" {...drop.bind}>
      <DropHint drop={drop} />
      <div className="cs-place">
        {place ? (
          <div className="cs-in">
            <Media url={place.url} kind="image" big />
            <button type="button" className="cs-rm" onClick={onRemove} aria-label="Remove the picture" title="Remove">
              {Icon.x(9)}
            </button>
            {tag ? (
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
            <span key={k} className="cs-hp" title={HER_LABELS[k].alt}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={her[k]!} alt={HER_LABELS[k].alt} loading="lazy" />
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

/** the foot: Settings folded, Tries, Generate */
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
    <div className="bp-foot st-foot st-s3 cs-foot" aria-label="Settings, tries and Generate">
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
