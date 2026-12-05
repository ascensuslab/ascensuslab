"use client";

// RV1c (2026-12-05, docs/VOICE.md "Her voice in the Studio"): the compact "Her voice" control under the engine and her
// in the Video Studio — her voice's orb and a switch (off by default). On: "What she says" (400, a counter), Rewrite out
// loud (on), Place (Auto; RealVoicePanel's menu), Method (Lip-sync pass · Audio reference — the latter only when the
// model takes audio), and for Lip-sync the engine (VEED · Sync v3, each one's price per second from the catalog).
// Mounted only when useHerVoice says `visible` (the RV gate, a video model, her picked, ≥ 1 voice of hers).
import VoiceOrb from "@/components/voice/VoiceOrb";
import { PlaceMenu } from "@/components/voice/RealVoicePanel";
import { HER_VOICE_MAX_CHARS, LIPSYNC_ENGINES, type HerVoiceDraft } from "@/lib/voice/herVoice";
import { perSecondOf, type HerVoiceUi } from "./useHerVoice";

const perS = (usd: number | null) => (usd === null ? "" : ` · $${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}/s`);

export default function HerVoiceControl({ ui, onChange }: { ui: HerVoiceUi; onChange: (v: HerVoiceDraft) => void }) {
  const v = ui.value;
  const set = (p: Partial<HerVoiceDraft>) => onChange({ ...v, ...p });
  const n = v.text.length;
  const method = v.method === "audioref" && ui.audioIn ? "audioref" : "lipsync";
  if (!ui.voice) return null;
  return (
    <section className="bp-sec hv" aria-label="Her voice" data-hv={v.on ? "on" : "off"}>
      <div className="hv-head">
        <VoiceOrb seed={ui.voice.voice_id} family={ui.families[ui.voice.voice_id]} size={24} active={ui.busy} label={ui.voice.voice_name} />
        <span className="hv-t">
          <span className="t">Her voice</span>
          <span className="s">{ui.busy ? "Making her line" : v.on ? "Said by her real voice" : "The model's own audio"}</span>
        </span>
        <button type="button" role="switch" aria-checked={v.on} aria-label="Use her voice" title="Use her voice" className={`rv-tog${v.on ? " on" : ""}`} onClick={() => set({ on: !v.on })} />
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
              onChange={(e) => set({ text: e.target.value.slice(0, HER_VOICE_MAX_CHARS) })}
            />
            <span className="rv-count tnum">
              {n} / {HER_VOICE_MAX_CHARS}
            </span>
          </div>
          <div className="rv-opts hv-opts">
            <label className="rv-opt rv-switch">
              <button type="button" role="switch" aria-checked={v.spoken} className={`rv-tog${v.spoken ? " on" : ""}`} onClick={() => set({ spoken: !v.spoken })} aria-label="Rewrite out loud" />
              <span className="l ink">Rewrite out loud</span>
            </label>
            <span className="rv-opt">
              <span className="l">Place</span>
              <PlaceMenu places={ui.places} value={v.place} onPick={(id) => set({ place: id })} />
            </span>
            {/* Method and the lip-sync engine on one row (compact, 2026-12-05): the groups' names are their hover text */}
            <span className="rv-opt hv-mrow">
              <span className="hl-seg" role="radiogroup" aria-label="Method" title="Method: how her line gets into the video">
                <button type="button" role="radio" aria-checked={method === "lipsync"} className={method === "lipsync" ? "on" : undefined} onClick={() => set({ method: "lipsync" })} title="The video is made, then her lips are synced to her line. Keeps her real voice.">
                  Lip-sync pass
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={method === "audioref"}
                  className={method === "audioref" ? "on" : undefined}
                  disabled={!ui.audioIn}
                  onClick={() => set({ method: "audioref" })}
                  title={ui.audioIn ? "The video model hears her line and says it in its own imitation, not her real voice. Lip-sync pass keeps her real voice." : "This model takes no audio"}
                >
                  Audio reference
                </button>
              </span>
              {method === "lipsync" ? (
                <span className="hl-seg" role="radiogroup" aria-label="Lip-sync engine" title="Lip-sync engine">
                  {LIPSYNC_ENGINES.map((e) => (
                    <button key={e.id} type="button" role="radio" aria-checked={v.engine === e.id} className={v.engine === e.id ? "on" : undefined} onClick={() => set({ engine: e.id })} title={`Lip-sync engine: ${e.label}, on your Atlas key`}>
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
