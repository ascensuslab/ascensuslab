"use client";
// VE7 (2026-12-14): up to VOICE_BULK_MAX reels, a tile each; the settings and the line go for all of them, Generate says
// how many and the total.
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's inputs in the bar, in the Studio's
// own pieces — the reel in Character swap's panel (SlotsPanel), what she says in Her voice's block (the orb, the voice,
// the text, Rewrite out loud, Place), the foot as Character swap's (cs-foot: setting rows, Generate) plus the Studio's own
// settings row for Speaker similarity (VE2: the dub = ElevenLabs Dubbing v2). Only the bar is the engine's: its tries are
// the Studio's own. VX2 (2026-12-17): "Dub model" = Dubbing v2 · v2.5, the Studio's Menu like "Dub into" (v2.5 tagged New).
// VX3: + WaveSpeed Translator — its Dub into lists its own 28 languages, and it has no Speaker similarity.

import PreviewOrb from "@/components/voice/PreviewOrb";
import { PlaceMenu } from "@/components/voice/PlaceMenu";
import { tipAttrs } from "@/components/ui/HoverTips";
import { Icon, Menu } from "@/components/blueprints/bits";
import { HER_VOICE_HINTS as H } from "@/lib/toolHints";
import { DUB_TARGET_LANGUAGES } from "@/lib/dubbing/languages";
import { DUB_MODELS, LIP_MODELS, lipNameOf, MODE_WORDS, SIMILARITY_DEFAULT, SIMILARITY_MAX, SIMILARITY_MIN, VOICE_TEXT_MAX, isWsDub, similarityOf, wsTargetOf, type DubModel, type LipModel } from "@/lib/voiceEngine/model";
import { Setting } from "@/components/playground/InputsPanel";
import type { SettingRow } from "@/components/playground/modelPageView";
import { generateWords } from "@/lib/studio/characterSwap";
import { VOICE_BULK_MAX } from "@/lib/studio/voiceEngine";
import { SlotsPanel, type SlotGroup } from "../composer/PicsPanel";
import { placeSlots } from "../swap/SwapPics";
import { money } from "../shared";
import type { VoiceEngineApi } from "./useVoiceEngine";
import { ElCreditsLine } from "@/components/voice/ElCreditsLine";
import { dubCreditsText } from "@/lib/dubbing/price";
import { elShortfallText } from "@/lib/dubbing/credits";
import PriceTip from "../composer/PriceTip";

/** the bar place of the reel */
export const VOICE_PLACE = "voice-video";

/** VX2 · the dub's models: v2 (what it always was) and v2.5, its tag as the menu's note, the details in the hover tip */
const DUB_MODEL_OPTIONS = DUB_MODELS.map((m) => ({ value: m.id, label: m.short, note: m.tag, tip: { name: m.name, say: m.say } }));

/** KS1 (2026-12-27) · dub the reel, or keep its own sound and only move the lips */
const SOUND_OPTIONS = [
  { value: "dub", label: "Dubbed", tip: { name: "Dubbed", say: "The speech in another language, then the lips moved to it." } },
  { value: "own", label: "The reel's own", tip: { name: "The reel's own", say: "The sound stays as it is, only the lips are moved to it. No dub is made or paid." } },
];

/** DB3 · ElevenLabs' own order (their Dubbing page), one flat list */
const DUB_LANG_OPTIONS = DUB_TARGET_LANGUAGES.map((l) => ({ value: l.code, label: l.name }));
/** VX3 · WaveSpeed's translator's languages, in the same order (our tags it has a target for) */
const WS_LANG_OPTIONS = DUB_LANG_OPTIONS.filter((o) => !!wsTargetOf(o.value));
/** VE2 · Speaker similarity as the Studio's own settings row (the slider a model's range setting gets, e.g. Duration) */
const SIMILARITY_ROW: SettingRow = {
  field: { name: "similarity", label: "Speaker similarity", description: "How close the dub stays to the speaker's own voice (ElevenLabs' cloning strength).", kind: "slider", required: false, min: SIMILARITY_MIN, max: SIMILARITY_MAX, step: 1, default: SIMILARITY_DEFAULT },
  label: "Speaker similarity",
  hint: "ElevenLabs Dubbing · 10 = closest to the speaker",
  control: "range",
  options: [],
};
/** the lip-sync models (VX1 2026-12-17: VEED removed; ELS1 2026-12-22: + Eleven Lipsync, tagged New); the details in the hover tip */
export const LIP_OPTIONS = LIP_MODELS.map((m) => ({ value: m.id, label: m.name, note: m.temporary ? "Temporary" : m.id === "eleven" ? "New" : undefined, tip: { name: lipNameOf(m.id), say: `${m.note} ${m.creditsPerSecond !== null ? `${m.creditsPerSecond} credits (≈ $${m.usdPerSecond})` : `$${m.usdPerSecond}`} a second of video.` } }));

export function VoiceBlock({ v, ready, incoming, onAdd, onOpen }: {
  v: VoiceEngineApi;
  /** a drag the reel's place takes is on */
  ready: boolean;
  incoming: number;
  onAdd: () => void;
  onOpen: (url: string) => void;
}) {
  const s = v.settings;
  const set = (p: Partial<typeof s>) => v.setSettings((x) => ({ ...x, ...p }));
  const n = v.reels.length;
  const speaks = !!s.text.trim();
  // VE7: several reels, a tile each; the empty tile takes the next ones until the place is full
  const slots = placeSlots({ video: true, items: v.reels, incoming, seconds: v.seconds, max: VOICE_BULK_MAX, what: "reel", onAdd, onOpen, onRemove: v.removeReel, onFrame: () => null }).filter((x) => !x.add || n < VOICE_BULK_MAX);
  const keeps = s.keepSound && !speaks;
  const note = keeps && n ? "its own sound kept, the lips moved to it" : !n ? "the video to dub" : n > 1 ? (speaks ? "the same line goes on each reel" : "each dubbed, then lip-synced") : speaks ? "her line goes on it" : "dubbed, then lip-synced";
  const groups: SlotGroup[] = [
    { key: "video", title: n > 1 ? "Reels" : "Reel", note, place: VOICE_PLACE, slots },
  ];
  // VP1 (2026-12-12): each voice's orb in the menu plays its free sample (PreviewOrb), the name picks it
  const lead = (x: (typeof v.hers)[number]) => <PreviewOrb voice={x} family={v.families[x.voice_id]} size={16} />;
  const voiceOpts = [
    ...v.hers.map((x) => ({ value: x.voice_id, label: x.voice_name, note: "Hers", lead: lead(x) })),
    ...v.others.map((x) => ({ value: x.voice_id, label: x.voice_name, note: x.model, lead: lead(x) })),
  ];
  return (
    <>
      <ElCreditsLine credits={v.credits} short={v.short} />
      <SlotsPanel label={n > 1 ? "The reels to dub or lip-sync" : "The reel to dub or lip-sync"} groups={groups} ready={ready} />
      <section className="bp-sec hv" aria-label="What she says" data-hv="on">
        <div className="hv-head">
          {v.voice ? <PreviewOrb voice={v.voice} family={v.families[v.voice.voice_id]} size={24} /> : null}
          <span className="hv-t">
            <span className="t">What she says</span>
            <span className="s">{speaks ? `In ${v.voice?.voice_name ?? "her voice"}` : keeps ? "Empty: the reel's own sound is kept" : n > 1 ? "Empty: each reel's own speech is dubbed" : "Empty: the reel's own speech is dubbed"}</span>
          </span>
          {speaks ? <Menu label="The voice" value={v.voice?.voice_id ?? null} placeholder="Pick a voice" options={voiceOpts} onPick={(id) => set({ voiceId: v.hers[0]?.voice_id === id ? "" : id })} /> : null}
        </div>
        <div className="rv-text">
          <textarea
            className="rv-ta hv-ta"
            value={s.text}
            maxLength={VOICE_TEXT_MAX}
            placeholder={keeps ? "Leave empty to keep the reel's own sound" : "Leave empty to dub the reel"}
            aria-label="What she says"
            onChange={(e) => set({ text: e.target.value.slice(0, VOICE_TEXT_MAX) })}
          />
          <span className="rv-count tnum">
            {s.text.length} / {VOICE_TEXT_MAX}
          </span>
        </div>
        {speaks ? (
          <div className="rv-opts hv-opts">
            <label className="rv-opt rv-switch" {...tipAttrs({ name: "Rewrite out loud", say: H.spoken })}>
              <button type="button" role="switch" aria-checked={s.spoken} className={`rv-tog${s.spoken ? " on" : ""}`} onClick={() => set({ spoken: !s.spoken })} aria-label="Rewrite out loud" />
              <span className="l ink">Rewrite out loud</span>
            </label>
            <span className="rv-opt" {...tipAttrs({ name: "Place", say: H.place })}>
              <span className="l">Place</span>
              <PlaceMenu places={v.places} value={s.place} onPick={(id) => set({ place: id })} />
            </span>
          </div>
        ) : null}
      </section>
    </>
  );
}

export function VoiceFoot({ v, phone, onGenerate }: { v: VoiceEngineApi; phone: boolean; onGenerate: () => void }) {
  const s = v.settings;
  const n = v.reels.length;
  const set = (p: Partial<typeof s>) => v.setSettings((x) => ({ ...x, ...p }));
  const ws = isWsDub(s.dubModel);
  const speaks = !!s.text.trim();
  const dubs = !speaks && !s.keepSound;
  return (
    <div className="bp-foot st-foot st-s3 cs-foot csv-foot" aria-label="Settings and Generate">
      {!speaks ? (
        <div className="cs-setr">
          <span className="l">Sound</span>
          <Menu label="The sound of the video" value={s.keepSound ? "own" : "dub"} options={SOUND_OPTIONS} onPick={(x) => set({ keepSound: x === "own" })} />
        </div>
      ) : null}
      {dubs ? (
        <div className="cs-setr">
          <span className="l">Dub model</span>
          <Menu label="The dubbing model" value={s.dubModel} options={DUB_MODEL_OPTIONS} onPick={(x) => set({ dubModel: x as DubModel })} />
        </div>
      ) : null}
      {dubs ? (
        <div className="cs-setr">
          <span className="l">Dub into</span>
          <Menu label="The language to dub into" value={s.target} options={ws ? WS_LANG_OPTIONS : DUB_LANG_OPTIONS} onPick={(c) => set({ target: c })} />
        </div>
      ) : null}
      {dubs && !ws ? <Setting row={SIMILARITY_ROW} value={s.similarity} phone={phone} onValue={(x) => set({ similarity: similarityOf(x) })} /> : null}
      <div className="cs-setr">
        <span className="l">Lip-sync</span>
        <Menu label="Lip-sync model" value={s.lip} options={LIP_OPTIONS} onPick={(x) => set({ lip: x as LipModel })} />
      </div>
      {v.blocked ? <div className="dg-why" role="status">{v.blocked}</div> : null}
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">{v.mode ? MODE_WORDS[v.mode].name : ""}</span>
          {v.price.credits !== null ? <span className={`vc-need tnum${v.short ? " short" : ""}`}>≈ {dubCreditsText(v.price.credits)} credits</span> : null}
        </span>
        <span className="sp" />
        {/* PB1 · the price step by step on hover (the credits warning stays on the button's title) */}
        <PriceTip lines={v.blocked || v.short ? null : v.price.lines} price={v.price.usd !== null ? `≈ ${money(v.price.usd)}` : null}>
          <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!v.blocked || v.sending} title={v.blocked ?? (v.short ? `Not enough ElevenLabs credits: ${elShortfallText(v.short)} (a warning; the estimate runs ≈ 10 % high).` : v.price.lines.length ? undefined : v.mode ? `${MODE_WORDS[v.mode].out}. ${v.price.tip}` : undefined)}>
            {Icon.spark(14)}
            {v.sending && n > 1 ? "Sending…" : generateWords(n)}
            {v.price.usd !== null ? <span className="pr">≈ {money(v.price.usd)}</span> : null}
            <span className="k">⌘↵</span>
          </button>
        </PriceTip>
      </div>
    </div>
  );
}
