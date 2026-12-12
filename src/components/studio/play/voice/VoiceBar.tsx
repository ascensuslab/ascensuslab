"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's bar in the Studio's own pieces — the
// reel in Character swap's panel (SlotsPanel), what she says in Her voice's block (the orb, the voice, the text, Rewrite
// out loud, Place), the foot as Character swap's (cs-foot: setting rows, the stop tick, Generate).

import VoiceOrb from "@/components/voice/VoiceOrb";
import { PlaceMenu } from "@/components/voice/PlaceMenu";
import { tipAttrs } from "@/components/ui/HoverTips";
import { Icon, Menu, Seg } from "@/components/blueprints/bits";
import { HER_VOICE_HINTS as H } from "@/lib/toolHints";
import { COMMON_DUB_CODES, DUB_LANGUAGES, dubLanguageName } from "@/lib/dubbing/languages";
import { LIP_MODELS, MODE_WORDS, VOICE_TEXT_MAX, lipInfo, type LipModel } from "@/lib/voiceEngine/model";
import type { StudioPic } from "@/lib/studio/play";
import { SlotsPanel, type SlotGroup } from "../composer/PicsPanel";
import { placeSlots } from "../swap/SwapPics";
import { TickBox } from "../swapVideo/SwapVideoBar";
import { money } from "../shared";
import type { VoiceEngineApi } from "./useVoiceEngine";

/** the bar place of the video */
export const VOICE_PLACE = "voice-video";

export const DUB_LANG_OPTIONS = [
  ...COMMON_DUB_CODES.map((c) => ({ value: c, label: dubLanguageName(c) })),
  ...DUB_LANGUAGES.filter((l) => !COMMON_DUB_CODES.includes(l.code)).map((l) => ({ value: l.code, label: l.name })),
];
const SOUNDS = [
  { value: "voice_note", label: "Voice note", title: "Like a phone voice note: the room's sound under her voice" },
  { value: "video", label: "Video", title: "As if filmed: her voice in the place" },
  { value: "dry", label: "Dry", title: "Her voice alone, no place" },
];
export const LIP_OPTIONS = LIP_MODELS.map((m) => ({ value: m.id, label: m.temporary ? `${m.name} · temporary` : `${m.name} · ${m.via}`, title: `${m.note} $${m.usdPerSecond} a second of video.` }));

export function VoiceBlock({ v, ready, incoming, onAdd, onOpen }: {
  v: VoiceEngineApi;
  /** a drag the video's place takes is on */
  ready: boolean;
  incoming: number;
  onAdd: () => void;
  onOpen: (url: string) => void;
}) {
  const s = v.settings;
  const set = (p: Partial<typeof s>) => v.setSettings((x) => ({ ...x, ...p }));
  const items: StudioPic[] = v.video ? [v.video] : [];
  // one video at a time: the empty tile only while there is none (a new drop replaces it)
  const slots = placeSlots({ video: true, items, incoming, seconds: () => v.videoSeconds, max: 1, what: "reel", onAdd, onOpen, onRemove: () => v.setVideo(null), onFrame: () => null })
    .filter((x) => !v.video || x.pic)
    .map((x) => (x.pic ? x : { ...x, empty: "Drop the reel to dub, or add", count: "optional" }));
  const groups: SlotGroup[] = [
    { key: "video", title: "Reel", note: v.video ? (s.text.trim() ? "her line goes on it" : "dubbed, then lip-synced") : "none: her line comes out as audio", place: VOICE_PLACE, slots },
  ];
  const voiceOpts = [
    ...v.hers.map((x) => ({ value: x.voice_id, label: x.voice_name, note: "Hers" })),
    ...v.others.map((x) => ({ value: x.voice_id, label: x.voice_name, note: x.model })),
  ];
  const speaks = v.mode === "say" || v.mode === "sayOn";
  return (
    <>
      <SlotsPanel label="The reel to dub or lip-sync" groups={groups} ready={ready} />
      <section className="bp-sec hv" aria-label="What she says" data-hv="on">
        <div className="hv-head">
          {v.voice ? <VoiceOrb seed={v.voice.voice_id} family={v.families[v.voice.voice_id]} size={24} label={v.voice.voice_name} /> : null}
          <span className="hv-t">
            <span className="t">What she says</span>
            <span className="s">{speaks ? `In ${v.voice?.voice_name ?? "her voice"}` : v.video ? "Empty: the reel's own speech is dubbed" : "Her line, in her voice"}</span>
          </span>
          {speaks ? <Menu label="The voice" value={v.voice?.voice_id ?? null} placeholder="Pick a voice" options={voiceOpts} onPick={(id) => set({ voiceId: v.hers[0]?.voice_id === id ? "" : id })} /> : null}
        </div>
        <div className="rv-text">
          <textarea
            className="rv-ta hv-ta"
            value={s.text}
            maxLength={VOICE_TEXT_MAX}
            placeholder={v.video ? "Leave empty to dub the reel" : "What she says"}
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
            {v.mode === "sayOn" || s.preset !== "dry" ? (
              <span className="rv-opt" {...tipAttrs({ name: "Place", say: H.place })}>
                <span className="l">Place</span>
                <PlaceMenu places={v.places} value={s.place} onPick={(id) => set({ place: id })} />
              </span>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}

export function VoiceFoot({ v, onGenerate }: { v: VoiceEngineApi; onGenerate: () => void }) {
  const s = v.settings;
  const set = (p: Partial<typeof s>) => v.setSettings((x) => ({ ...x, ...p }));
  const lips = v.mode === "dub" || v.mode === "sayOn";
  const m = lipInfo(s.lip);
  return (
    <div className="bp-foot st-foot st-s3 cs-foot csv-foot" aria-label="Settings and Generate">
      {v.mode === "dub" ? (
        <div className="cs-setr">
          <span className="l">Dub into</span>
          <Menu label="The language to dub into" value={s.target} options={DUB_LANG_OPTIONS} onPick={(c) => set({ target: c })} />
        </div>
      ) : null}
      {v.mode === "say" ? (
        <div className="cs-setr">
          <span className="l">Sound</span>
          <Seg label="Sound" value={s.preset} options={SOUNDS} onPick={(x) => set({ preset: x as typeof s.preset })} />
        </div>
      ) : null}
      {lips ? (
        <>
          <div className="cs-setr">
            <span className="l">Lip-sync</span>
            <Seg label="Lip-sync model" value={s.lip} options={LIP_OPTIONS} onPick={(x) => set({ lip: x as LipModel })} />
          </div>
          <TickBox on={!s.auto} onChange={(x) => set({ auto: !x })} label="Stop before the lip-sync" />
          {m.temporary ? <p className="csv-note">{m.note}</p> : null}
        </>
      ) : null}
      {v.blocked ? <div className="dg-why" role="status">{v.blocked}</div> : null}
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">{v.mode ? MODE_WORDS[v.mode].name : ""}</span>
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!v.blocked || v.sending} title={v.blocked ?? (v.mode ? `${MODE_WORDS[v.mode].out}. ${v.price.tip}` : undefined)}>
          {Icon.spark(14)}
          {v.sending ? "Sending…" : "Generate"}
          {v.price.usd !== null ? <span className="pr">≈ {money(v.price.usd)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
