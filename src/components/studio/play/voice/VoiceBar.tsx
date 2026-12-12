"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's bar — the video (optional), what she
// says (optional), then only what the mode needs: the language to dub into, or her voice and its sound. The foot: the
// lip-sync model (LatentSync on WaveSpeed marked Temporary, VEED on Atlas), lip-sync straight after, Generate.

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
  { value: "video", label: "Video voice", title: "As if filmed: her voice in the place" },
  { value: "dry", label: "Dry", title: "Her voice alone, no place" },
];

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
  const slots = placeSlots({ video: true, items, incoming, seconds: () => v.videoSeconds, max: 1, what: "video", onAdd, onOpen, onRemove: () => v.setVideo(null), onFrame: () => null })
    .filter((x) => !v.video || x.pic)
    .map((x) => (x.pic ? { ...x, tag: "Video" } : { ...x, empty: "Drop a video to dub, or add", count: "optional" }));
  const groups: SlotGroup[] = [
    { key: "video", title: "Video", note: v.video ? (s.text.trim() ? "her line goes on it" : "dubbed, then lip-synced") : "leave it empty to make an audio line", place: VOICE_PLACE, slots },
  ];
  const voiceOpts = [
    ...v.hers.map((x) => ({ value: x.voice_id, label: x.voice_name, note: "Hers" })),
    ...v.others.map((x) => ({ value: x.voice_id, label: x.voice_name, note: x.model })),
  ];
  const n = s.text.length;
  const speaks = v.mode === "say" || v.mode === "sayOn";
  return (
    <>
      <SlotsPanel label="The video to dub or lip-sync" groups={groups} ready={ready} />
      <section className="bp-sec ve-sec" aria-label="What she says">
        <div className="ve-hd">
          <span className="t">What she says</span>
          <span className="s">{v.video ? "optional: empty = dub the video's own speech" : "her line, in her voice"}</span>
        </div>
        <div className="rv-text">
          <textarea
            className="rv-ta ve-ta"
            value={s.text}
            maxLength={VOICE_TEXT_MAX}
            placeholder={v.video ? "Leave empty to dub the video" : "What she says"}
            aria-label="What she says"
            onChange={(e) => set({ text: e.target.value.slice(0, VOICE_TEXT_MAX) })}
          />
          <span className="rv-count tnum">
            {n} / {VOICE_TEXT_MAX}
          </span>
        </div>
      </section>
      {v.mode === "dub" ? (
        <section className="bp-sec ve-sec" aria-label="Dub">
          <div className="rv-opts">
            <span className="rv-opt">
              <span className="l">Dub into</span>
              <Menu label="The language to dub into" value={s.target} options={DUB_LANG_OPTIONS} onPick={(c) => set({ target: c })} />
            </span>
          </div>
          <p className="ve-note">The speaker keeps their own voice (ElevenLabs Dubbing); only the language changes.</p>
        </section>
      ) : speaks ? (
        <section className="bp-sec ve-sec" aria-label="Her voice">
          <div className="ve-voice">
            {v.voice ? <VoiceOrb seed={v.voice.voice_id} family={v.families[v.voice.voice_id]} size={24} label={v.voice.voice_name} /> : null}
            <Menu
              label="The voice"
              wide
              value={v.voice?.voice_id ?? null}
              placeholder={v.hers.length ? "Her voice" : "Pick a voice"}
              options={voiceOpts}
              onPick={(id) => set({ voiceId: v.hers[0]?.voice_id === id ? "" : id })}
            />
          </div>
          <div className="rv-opts">
            <label className="rv-opt rv-switch" {...tipAttrs({ name: "Rewrite out loud", say: H.spoken })}>
              <button type="button" role="switch" aria-checked={s.spoken} className={`rv-tog${s.spoken ? " on" : ""}`} onClick={() => set({ spoken: !s.spoken })} aria-label="Rewrite out loud" />
              <span className="l ink">Rewrite out loud</span>
            </label>
            {v.mode === "say" ? (
              <span className="rv-opt">
                <Seg label="Sound" value={s.preset} options={SOUNDS} onPick={(x) => set({ preset: x as typeof s.preset })} />
              </span>
            ) : null}
            {v.mode === "sayOn" || s.preset !== "dry" ? (
              <span className="rv-opt" {...tipAttrs({ name: "Place", say: H.place })}>
                <span className="l">Place</span>
                <PlaceMenu places={v.places} value={s.place} onPick={(id) => set({ place: id })} />
              </span>
            ) : null}
          </div>
        </section>
      ) : null}
      {v.mode ? (
        <div className="ve-mode" role="status">
          <b>{MODE_WORDS[v.mode].name}</b>
          <span>{MODE_WORDS[v.mode].out}</span>
        </div>
      ) : null}
    </>
  );
}

/** the lip-sync model picker (the foot's, and a try's own) */
export function LipPicker({ value, onPick }: { value: LipModel; onPick: (m: LipModel) => void }) {
  return (
    <span className="hl-seg ve-lips" role="radiogroup" aria-label="Lip-sync model">
      {LIP_MODELS.map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={value === m.id} className={value === m.id ? "on" : undefined} onClick={() => onPick(m.id)} {...tipAttrs({ name: `${m.name} · ${m.via}`, say: `${m.note} $${m.usdPerSecond} a second of video.` })}>
          {m.name}
          {m.temporary ? <span className="ve-temp">Temporary</span> : <span className="ve-via">{m.via}</span>}
        </button>
      ))}
    </span>
  );
}

export function VoiceFoot({ v, onGenerate }: { v: VoiceEngineApi; onGenerate: () => void }) {
  const s = v.settings;
  const lips = v.mode === "dub" || v.mode === "sayOn";
  const m = lipInfo(s.lip);
  return (
    <div className="bp-foot st-foot st-s3 cs-foot ve-foot" aria-label="Lip-sync and Generate">
      {lips ? (
        <>
          <div className="cs-setr ve-lipr">
            <span className="l">Lip-sync</span>
            <LipPicker value={s.lip} onPick={(x) => v.setSettings((o) => ({ ...o, lip: x }))} />
          </div>
          <p className={`ve-note${m.temporary ? " temp" : ""}`}>{m.note}</p>
          <TickBox on={s.auto} onChange={(x) => v.setSettings((o) => ({ ...o, auto: x }))} label="Lip-sync straight after the voice" />
        </>
      ) : null}
      {v.blocked ? <div className="dg-why" role="status">{v.blocked}</div> : null}
      <div className="st-gen">
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!v.blocked || v.sending} title={v.blocked ?? v.price.tip}>
          {Icon.spark(14)}
          {v.sending ? "Starting…" : "Generate"}
          {v.price.usd !== null ? <span className="pr">≈ {money(v.price.usd)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}
