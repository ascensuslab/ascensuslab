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
// CS2 (2026-12-13, the owner: "Instead of match body pose, do … the same thing we did with motion control where we show
// the preview of how it looks"): the foot's first row is Control, Motion control's way — the Studio's dropdown, the open
// list showing the hovered option's picture beside its map (Depth map · Room only; no Both, the owner 12-13: "just do
// either not both option"); no ⓘ, no hint line.
// CS3 (2026-12-13): the foot is the plain model's (PromptFoot), as Motion control's: Control on top, Seedream's own
// Settings from its Atlas schema, Tries, the Inputs popup and Generate. "Stop before the swap" is gone.
// PC1 (2026-12-14, Pose control): Control = Depth map · Skeleton · Previs, each previewing the owner's three benchmark
// pictures over their maps; the Note to the writer under the pictures (Motion control's Notes box), told to Gemini 3.8
// Flash as it writes the prompt.
// PC3 (2026-12-14, the owner: "on the left is the thumbnail of the image that you want to input the specific note for, so
// this way each note goes for a specific image, even in the bulk"): with several pictures, one Note box per picture, its
// thumbnail on the left, in a list that scrolls; each run is told only its own picture's note. One picture = the one box.
// PM1 (2026-12-14, the owner: "make the pose control be able to take more models … GPT, Nano, Grok … a selection of
// models, the favorites"): under Control, "Generate with" — Describe & generate's picker (the Studio's Engine picker,
// models only, the team's ★ favourites first, "Show all models", only models that take her pictures); the Settings are
// the picked model's own.

import { useFold } from "../useFold";
import EnginePicker from "../EnginePicker";
import { SWAP_MODEL } from "@/lib/characterSwap/definition";
import { Media } from "../shared";
import { Icon, Menu, Seg } from "@/components/blueprints/bits";
import { TRIES } from "@/lib/studio/play";
import { settingsLineOf } from "@/lib/studio/settingsLine";
import { SWAP_CONTROLS, SWAP_LIKE_SIZES, SWAP_NOTE_MAX, SWAP_SHAPES, countOf, generateWords, matchesOfControl, swapControlOf, swapHandLine, swapLikeFromOf, swapLikeLine, swapLikeSizeOf, seedreamSizeName, swapNoteFor, swapNoteSet, swapSettingsLine, swapWithMaker, swapWithParam, usd, type SwapQuality, type SwapSettings, type SwapShape } from "@/lib/studio/characterSwap";
import type { StudioPic } from "@/lib/studio/play";
import PromptFoot, { type FootShared } from "../composer/PromptFoot";
import type { useSwapPress } from "./useSwapPress";

type SwapPressApi = ReturnType<typeof useSwapPress>;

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
  const [open, toggleOpen] = useFold("settings");
  return (
    <div className={`st-sets${open ? " open" : ""}`}>
      <button type="button" className="st-setsbtn" aria-expanded={open} onClick={toggleOpen}>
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

/** PC1: the Note to the writer (Motion control's Notes box): Gemini 3.8 Flash is told it as it writes the prompt */
export function SwapNote({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <section className="bp-sec hv hw-notes pc-note" aria-label="Note to the prompt writer">
      <div className="rv-text">
        <textarea
          className="rv-ta hv-ta"
          value={value}
          maxLength={SWAP_NOTE_MAX}
          placeholder="Note to the prompt writer (optional)"
          aria-label="Note to the prompt writer"
          onChange={(e) => onChange(e.target.value.slice(0, SWAP_NOTE_MAX))}
        />
      </div>
    </section>
  );
}

/** PC3: the Notes under the pictures — one picture (or none): the one box; several: a box per picture, its thumbnail on
 *  the left, the list scrolling past three */
export function SwapNotes({ places, settings, onSettings }: { places: readonly StudioPic[]; settings: SwapSettings; onSettings: (s: SwapSettings) => void }) {
  const set = (of: string | null, v: string) => onSettings(swapNoteSet(settings, places, of, v));
  if (places.length <= 1) return <SwapNote value={swapNoteFor(settings, places[0]?.url)} onChange={(v) => set(places[0]?.url ?? null, v)} />;
  return (
    <section className="bp-sec hv hw-notes pc-note pc-notes" aria-label="Notes to the prompt writer, one per picture">
      <ol className="pc-notes-list">
        {places.map((p, i) => (
          <li key={p.url} className="pc-notes-row">
            <span className="pc-notes-pic" title={`Picture ${i + 1}`}><Media url={p.url} kind="image" controls={false} /></span>
            <div className="rv-text">
              <textarea
                className="rv-ta hv-ta"
                value={swapNoteFor(settings, p.url)}
                maxLength={SWAP_NOTE_MAX}
                placeholder={`Note for picture ${i + 1} (optional)`}
                aria-label={`Note to the prompt writer for picture ${i + 1}`}
                onChange={(e) => set(p.url, e.target.value)}
              />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** the Control dropdown's options (each with its preview picture) */
const CONTROL_OPTIONS = SWAP_CONTROLS.map((c) => ({ value: c.value, label: c.label, preview: c.preview }));

/** CS3 (2026-12-13, the owner's card pick "Motion control's foot"): the foot IS the plain model's (composer/PromptFoot),
 *  as Motion control's — Control on top, Seedream 5.5 Edit's own Settings from its Atlas schema (Shape: Like picture 1 =
 *  each picture's own), Tries, the Inputs popup and Generate with its price. No prompt box (DeepSeek writes it). */
export function SwapFoot({ s, settings, onSettings, tries, onTries, shared }: {
  s: SwapPressApi;
  settings: SwapSettings;
  onSettings: (s: SwapSettings) => void;
  tries: number;
  onTries: (n: number) => void;
  shared: FootShared;
}) {
  const runs = s.tries;
  return (
    <PromptFoot
      {...shared}
      top={
        <>
          <div className="cp-top" role="group" aria-label="What the model follows">
            <span className="l">Control</span>
            <Menu wide label="What the model follows" value={swapControlOf(settings.matches)} options={CONTROL_OPTIONS} onPick={(v) => onSettings({ ...settings, matches: matchesOfControl(v) })} />
          </div>
          {/* PM1: the model that makes her (Describe & generate's Generate with) */}
          <div className="dg-engine pc-maker">
            <EnginePicker kind="image" modelsOnly task="image-to-image" label="Generate with" value={s.makerId || SWAP_MODEL} onPick={(id) => onSettings(swapWithMaker(settings, id))} />
          </div>
        </>
      }
      settings={{
        panel: s.panel,
        values: s.formValues,
        // PM1: another model's shape rows too (an aspect ratio follows picture 1 when unset)
        shapes: s.makerId ? s.set : { size: s.set.size },
        // PL1: Like picture 1 says its size ("Picture 1 · 1.5K")
        // PL2: a 1.5K picked by hand says so ("1.5K · 3:4")
        line: s.panel ? swapLikeLine(swapHandLine(settingsLineOf(s.panel.settings, s.formValues, s.firstSent), s.likeSize || s.makerId ? null : s.firstSent.size), s.likeSize) : "",
        first: s.first,
        kind: "image",
        onValue: (name, v) => onSettings(swapWithParam(settings, name, v)),
        label: `${s.makerName} settings`,
        likeFrom: s.makerId ? undefined : swapLikeFromOf(swapLikeSizeOf(settings.likeSize)),
        // PL1: Like picture 1 at 2K, 1.5K or 1K (Seedream; another model's resolution row says its own)
        likeSize: s.makerId ? undefined : { value: swapLikeSizeOf(settings.likeSize), options: SWAP_LIKE_SIZES, onPick: (v) => onSettings({ ...settings, likeSize: swapLikeSizeOf(v) }) },
        // PL2: a shape picked by hand offers Seedream's own sizes (4K · 2K · 1.5K · 1K)
        ownSizes: s.makerId || !s.sizeOptions ? undefined : { options: s.sizeOptions, nameOf: seedreamSizeName },
      }}
      blocked={s.blocked}
      left={
        <>
          <span className="l">Tries</span>
          <Seg label="Tries per press" value={String(tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => onTries(Number(x))} />
        </>
      }
      gen={{
        disabled: !!s.blocked,
        title: s.blocked ?? `≈ ${usd(s.price)} on your Atlas and OpenRouter keys for ${countOf(runs, "try", "tries")}`,
        price: `≈ ${usd(s.price)}`,
        label: generateWords(runs),
        // PB1: the price step by step on hover
        lines: s.priceLines,
      }}
      sent={s.sentView}
    />
  );
}
