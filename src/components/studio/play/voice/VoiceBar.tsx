"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's inputs in the bar, in the Studio's
// own pieces — the reel in Character swap's panel (SlotsPanel), what she says in Her voice's block (the orb, the voice,
// the text, Rewrite out loud, Place), the foot as Character swap's (cs-foot: setting rows, Generate) plus the Studio's own
// settings row for Speaker similarity (VE2: the dub = ElevenLabs Dubbing v2). Only the bar is the engine's: its tries are
// the Studio's own.

import PreviewOrb from "@/components/voice/PreviewOrb";
import { PlaceMenu } from "@/components/voice/PlaceMenu";
import { tipAttrs } from "@/components/ui/HoverTips";
import { Icon, Menu } from "@/components/blueprints/bits";
import { HER_VOICE_HINTS as H } from "@/lib/toolHints";
import { DUB_TARGET_LANGUAGES } from "@/lib/dubbing/languages";
import { DUB_V2_NAME, LIP_MODELS, MODE_WORDS, SIMILARITY_DEFAULT, SIMILARITY_MAX, SIMILARITY_MIN, VOICE_TEXT_MAX, similarityOf, type LipModel } from "@/lib/voiceEngine/model";
import { Setting } from "@/components/playground/InputsPanel";
import type { SettingRow } from "@/components/playground/modelPageView";
import type { StudioPic } from "@/lib/studio/play";
import { SlotsPanel, type SlotGroup } from "../composer/PicsPanel";
import { placeSlots } from "../swap/SwapPics";
import { money } from "../shared";
import type { VoiceEngineApi } from "./useVoiceEngine";
import { ElCreditsLine } from "@/components/voice/ElCreditsLine";
import { dubCreditsText } from "@/lib/dubbing/price";
import { elShortfallText } from "@/lib/dubbing/credits";

/** the bar place of the reel */
export const VOICE_PLACE = "voice-video";

/** DB3 · ElevenLabs' own order (their Dubbing page), one flat list */
const DUB_LANG_OPTIONS = DUB_TARGET_LANGUAGES.map((l) => ({ value: l.code, label: l.name }));
/** VE2 · Speaker similarity as the Studio's own settings row (the slider a model's range setting gets, e.g. Duration) */
const SIMILARITY_ROW: SettingRow = {
  field: { name: "similarity", label: "Speaker similarity", description: "How close the dub stays to the speaker's own voice (ElevenLabs' cloning strength).", kind: "slider", required: false, min: SIMILARITY_MIN, max: SIMILARITY_MAX, step: 1, default: SIMILARITY_DEFAULT },
  label: "Speaker similarity",
  hint: `${DUB_V2_NAME} · 10 = closest to the speaker`,
  control: "range",
  options: [],
};
/** LatentSync first, the default; "Temporary" as the menu's tag, the details in the hover tip */
const LIP_OPTIONS = LIP_MODELS.map((m) => ({ value: m.id, label: m.name, note: m.temporary ? "Temporary" : undefined, tip: { name: `${m.name} · ${m.via}`, say: `${m.note} $${m.usdPerSecond} a second of video.` } }));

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
  const items: StudioPic[] = v.video ? [v.video] : [];
  // one reel at a time: the empty tile only while there is none (a new drop replaces it)
  const slots = placeSlots({ video: true, items, incoming, seconds: () => v.videoSeconds, max: 1, what: "reel", onAdd, onOpen, onRemove: () => v.setVideo(null), onFrame: () => null })
    .filter((x) => !v.video || x.pic);
  const groups: SlotGroup[] = [
    { key: "video", title: "Reel", note: v.video ? (s.text.trim() ? "her line goes on it" : "dubbed, then lip-synced") : "the video to dub", place: VOICE_PLACE, slots },
  ];
  // VP1 (2026-12-12): each voice's orb in the menu plays its free sample (PreviewOrb), the name picks it
  const lead = (x: (typeof v.hers)[number]) => <PreviewOrb voice={x} family={v.families[x.voice_id]} size={16} />;
  const voiceOpts = [
    ...v.hers.map((x) => ({ value: x.voice_id, label: x.voice_name, note: "Hers", lead: lead(x) })),
    ...v.others.map((x) => ({ value: x.voice_id, label: x.voice_name, note: x.model, lead: lead(x) })),
  ];
  const speaks = !!s.text.trim();
  return (
    <>
      <ElCreditsLine credits={v.credits} short={v.short} />
      <SlotsPanel label="The reel to dub or lip-sync" groups={groups} ready={ready} />
      <section className="bp-sec hv" aria-label="What she says" data-hv="on">
        <div className="hv-head">
          {v.voice ? <PreviewOrb voice={v.voice} family={v.families[v.voice.voice_id]} size={24} /> : null}
          <span className="hv-t">
            <span className="t">What she says</span>
            <span className="s">{speaks ? `In ${v.voice?.voice_name ?? "her voice"}` : "Empty: the reel's own speech is dubbed"}</span>
          </span>
          {speaks ? <Menu label="The voice" value={v.voice?.voice_id ?? null} placeholder="Pick a voice" options={voiceOpts} onPick={(id) => set({ voiceId: v.hers[0]?.voice_id === id ? "" : id })} /> : null}
        </div>
        <div className="rv-text">
          <textarea
            className="rv-ta hv-ta"
            value={s.text}
            maxLength={VOICE_TEXT_MAX}
            placeholder="Leave empty to dub the reel"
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
  const set = (p: Partial<typeof s>) => v.setSettings((x) => ({ ...x, ...p }));
  return (
    <div className="bp-foot st-foot st-s3 cs-foot csv-foot" aria-label="Settings and Generate">
      {!s.text.trim() ? (
        <div className="cs-setr">
          <span className="l">Dub into</span>
          <Menu label="The language to dub into" value={s.target} options={DUB_LANG_OPTIONS} onPick={(c) => set({ target: c })} />
        </div>
      ) : null}
      {!s.text.trim() ? <Setting row={SIMILARITY_ROW} value={s.similarity} phone={phone} onValue={(x) => set({ similarity: similarityOf(x) })} /> : null}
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
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!v.blocked} title={v.blocked ?? (v.mode ? `${MODE_WORDS[v.mode].out}. ${v.price.tip}${v.short ? ` Not enough ElevenLabs credits: ${elShortfallText(v.short)} (a warning; the estimate runs ≈ 10 % high).` : ""}` : undefined)}>
          {Icon.spark(14)}
          Generate
          {v.price.usd !== null ? <span className="pr">≈ {money(v.price.usd)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
