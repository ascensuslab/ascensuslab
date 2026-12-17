"use client";

// RV1c (2026-12-05, docs/VOICE.md "Her voice in the Studio"): the compact "Her voice" control under the engine and her
// in the Video Studio — her voice's orb and a switch (off by default). On: "What she says" (400, a counter), Rewrite out
// loud (on), Place (Auto; RealVoicePanel's menu), Method (Real voice · Imitation — ids `lipsync` / `audioref`, the latter
// only when the model takes audio), and for Real voice the lip-sync engine (Sync v3 since VX2 2026-12-17, VEED removed;
// its price per second from the catalog). Every setting explains itself on hover / keyboard focus (ui/HoverTips, mounted by StudioPlay in the
// Video Studio; texts: lib/toolHints HER_VOICE_HINTS) — no native titles. Mounted only when useHerVoice says `visible`
// (the RV gate, a video model, her picked, ≥ 1 voice of hers). VP1 (2026-12-12): a click on her orb plays her voice's free
// sample (PreviewOrb), again = stop.
import PreviewOrb from "@/components/voice/PreviewOrb";
import { PlaceMenu } from "@/components/voice/PlaceMenu";
import { tipAttrs } from "@/components/ui/HoverTips";
import { HER_VOICE_HINTS as H, herVoiceEngineSay, usdOf } from "@/lib/toolHints";
import { HER_VOICE_MAX_CHARS, LIPSYNC_ENGINES, type HerVoiceDraft } from "@/lib/voice/herVoice";
import { perSecondOf, type HerVoiceUi } from "./useHerVoice";

const perS = (usd: number | null) => (usd === null ? "" : ` · ${usdOf(usd)}/s`);

export default function HerVoiceControl({ ui, onChange }: { ui: HerVoiceUi; onChange: (v: HerVoiceDraft) => void }) {
  const v = ui.value;
  const set = (p: Partial<HerVoiceDraft>) => onChange({ ...v, ...p });
  const n = v.text.length;
  const method = v.method === "audioref" && ui.audioIn ? "audioref" : "lipsync";
  if (!ui.voice) return null;
  const base = LIPSYNC_ENGINES[0];
  const baseUsd = perSecondOf(ui.lip[base.id]);
  return (
    <section className="bp-sec hv" aria-label="Her voice" data-hv={v.on ? "on" : "off"}>
      <div className="hv-head">
        <PreviewOrb voice={ui.voice} family={ui.families[ui.voice.voice_id]} size={24} active={ui.busy} />
        <span className="hv-t">
          <span className="t">Her voice</span>
          <span className="s">{ui.busy ? "Making her line" : v.on ? "Said by her real voice" : "The model's own audio"}</span>
        </span>
        <button type="button" role="switch" aria-checked={v.on} aria-label="Use her voice" className={`rv-tog${v.on ? " on" : ""}`} onClick={() => set({ on: !v.on })} {...tipAttrs({ name: "Her voice", say: H.on })} />
      </div>
      {v.on ? (
        <>
          <div className="rv-text">
            <textarea
              className="rv-ta hv-ta"
              value={v.text}
              maxLength={HER_VOICE_MAX_CHARS}
              placeholder="What she says"
              aria-label="What she says"
              {...tipAttrs({ name: "What she says", say: H.text(HER_VOICE_MAX_CHARS) })}
              onChange={(e) => set({ text: e.target.value.slice(0, HER_VOICE_MAX_CHARS) })}
            />
            <span className="rv-count tnum">
              {n} / {HER_VOICE_MAX_CHARS}
            </span>
          </div>
          <div className="rv-opts hv-opts">
            <label className="rv-opt rv-switch" {...tipAttrs({ name: "Rewrite out loud", say: H.spoken })}>
              <button type="button" role="switch" aria-checked={v.spoken} className={`rv-tog${v.spoken ? " on" : ""}`} onClick={() => set({ spoken: !v.spoken })} aria-label="Rewrite out loud" />
              <span className="l ink">Rewrite out loud</span>
            </label>
            <span className="rv-opt" {...tipAttrs({ name: "Place", say: H.place })}>
              <span className="l">Place</span>
              <PlaceMenu places={ui.places} value={v.place} onPick={(id) => set({ place: id })} />
            </span>
            {/* Method and the lip-sync engine on one row (compact, 2026-12-05); each button's hover tip says what it does */}
            <span className="rv-opt hv-mrow">
              <span className="hl-seg" role="radiogroup" aria-label="Method">
                <button type="button" role="radio" aria-checked={method === "lipsync"} className={method === "lipsync" ? "on" : undefined} onClick={() => set({ method: "lipsync" })} {...tipAttrs({ name: "Real voice", say: H.realVoice })}>
                  Real voice
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={method === "audioref"}
                  className={method === "audioref" ? "on" : undefined}
                  disabled={!ui.audioIn}
                  onClick={() => set({ method: "audioref" })}
                  {...tipAttrs({ name: "Imitation", say: ui.audioIn ? H.imitation : H.imitationNoAudio })}
                >
                  Imitation
                </button>
              </span>
              {method === "lipsync" ? (
                <span className="hl-seg" role="radiogroup" aria-label="Lip-sync engine">
                  {LIPSYNC_ENGINES.map((e) => (
                    <button key={e.id} type="button" role="radio" aria-checked={v.engine === e.id} className={v.engine === e.id ? "on" : undefined} onClick={() => set({ engine: e.id })} {...tipAttrs({ name: e.label, say: herVoiceEngineSay(e.label, perSecondOf(ui.lip[e.id]), baseUsd, base.label, H.engineNote[e.id]) })}>
                      {e.label}
                      {perS(perSecondOf(ui.lip[e.id]))}
                    </button>
                  ))}
                </span>
              ) : null}
            </span>
          </div>
          {ui.error ? <span className="rv-err">{ui.error}</span> : ui.warning ? <span className="rv-warn">{ui.warning}</span> : null}
        </>
      ) : null}
    </section>
  );
}
