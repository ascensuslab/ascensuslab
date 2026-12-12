"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's tries on Output — newest first, each
// with its two steps in view: 1 the voice (the dub or her line: listen to it before the lip-sync), 2 the lip-sync (its
// takes, newest first). Each step is redone on its own; an error names the step and the model.

import { useState } from "react";
import { DownloadButton, Icon, Menu } from "@/components/blueprints/bits";
import { dubLanguageName } from "@/lib/dubbing/languages";
import { MODE_WORDS, lipInfo, type LipModel, type LipTake, type VoiceTry } from "@/lib/voiceEngine/model";
import { VOICE_WORDS } from "@/lib/studio/voiceEngine";
import { Ago, Elapsed } from "../shared";
import { SaveButton } from "../session/SaveTries";
import { DUB_LANG_OPTIONS, LipPicker } from "./VoiceBar";
import type { VoiceEngineApi } from "./useVoiceEngine";

export function VoiceOutput({ v, herName }: { v: VoiceEngineApi; herName: (id: string | null) => string | null }) {
  if (!v.allowed) return <div className="bp-emptyout"><b>{VOICE_WORDS.off}</b><span>The Voice engine is for the agency&apos;s owners.</span></div>;
  if (v.readErr) return <div className="bp-err">{v.readErr}</div>;
  if (v.tries === null) return <div className="st-infoskel"><span className="rs-skel" /><span className="rs-skel" /></div>;
  if (!v.tries.length)
    return (
      <div className="bp-emptyout">
        <span className="ic">{Icon.film(26)}</span>
        <b>Nothing made yet</b>
        <span>{VOICE_WORDS.empty}</span>
      </div>
    );
  return (
    <div className="ve-list" aria-label="Voice tries">
      {v.tries.map((t, i) => (
        <VoiceTryCard key={t.id} t={t} no={v.tries!.length - i} v={v} her={herName(t.characterId)} />
      ))}
    </div>
  );
}

const stateWord = (s: "working" | "done" | "failed", since: string) => (s === "working" ? <>working · <Elapsed since={Date.parse(since)} /></> : s === "failed" ? "failed" : <Ago at={Date.parse(since)} />);

function VoiceTryCard({ t, no, v, her }: { t: VoiceTry; no: number; v: VoiceEngineApi; her: string | null }) {
  const busy = v.busy[t.id] ?? null;
  const [lipPick, setLipPick] = useState<LipModel>(t.lip);
  const [lang, setLang] = useState<string>(t.voice.kind === "dub" ? t.voice.target : t.ask.target);
  const voice = t.voice;
  const voiceDone = voice.state === "done" && !!voice.audioUrl;
  const canLip = !!t.video && voiceDone && /^https:\/\//.test(voice.audioUrl ?? "");
  const lipWorking = t.lips.some((l) => l.state === "working");
  return (
    <article className="ve-try" aria-label={`Try ${no}`}>
      <header className="ve-tryhd">
        <b>Try {no}</b>
        <span className="st">
          {MODE_WORDS[t.mode].name}
          {her ? ` · ${her}` : ""} · <Ago at={Date.parse(t.created_at)} />
        </span>
        <span className="sp" />
        <button type="button" className="bp-hbtn" onClick={() => void v.remove(t)} title="Take this try out of the list (its files stay in storage)">
          {Icon.x(11)} Remove
        </button>
      </header>
      {t.video ? (
        <div className="ve-orig">
          <span className="k">Original</span>
          <video src={t.video} controls playsInline preload="metadata" />
          {t.text ? <p className="ve-line">“{t.text}”</p> : null}
        </div>
      ) : null}
      <section className={`ve-step${voice.state === "failed" ? " bad" : ""}`} aria-label="Step 1: the voice">
        <div className="ve-stephd">
          <span className="no">1</span>
          <span className="tx">
            <span className="n">{voice.kind === "dub" ? `Dub · ${dubLanguageName(voice.target)}` : `Her line · ${voice.voiceName}`}</span>
            <span className="m">{voice.kind === "dub" ? "ElevenLabs Dubbing · the speaker's own voice" : "ElevenLabs · her voice"} · {stateWord(voice.state, voice.started_at)}</span>
          </span>
          <span className="sp" />
          {voice.kind === "dub" ? <Menu label="Dub into" value={lang} options={DUB_LANG_OPTIONS} onPick={setLang} /> : null}
          <button type="button" className="bp-hbtn" disabled={!!busy || voice.state === "working"} onClick={() => void v.redoVoice(t, voice.kind === "dub" ? { target: lang } : {})} title="Make the voice again (the lip-sync takes so far stay)">
            {Icon.undo(11)} {busy === "voice" ? "Starting…" : "Redo"}
          </button>
        </div>
        {voice.error ? <p className="ve-err">{voice.error}</p> : null}
        {voice.state === "working" ? <p className="ve-wait">{voice.kind === "dub" ? "ElevenLabs is dubbing. A minute of video takes a few minutes." : "Making her line…"}</p> : null}
        {voice.kind === "say" && voice.spoken ? <p className="ve-line">“{voice.spoken}”</p> : null}
        {voiceDone ? (
          <div className="ve-media">
            {voice.kind === "dub" && voice.videoUrl ? <video src={voice.videoUrl} controls playsInline preload="metadata" aria-label="The dubbed video (lips unchanged)" /> : null}
            <audio src={voice.audioUrl!} controls preload="metadata" aria-label="The voice" />
            <span className="ve-acts">
              {voice.kind === "dub" && voice.videoUrl ? <DownloadButton url={voice.videoUrl} /> : <DownloadButton url={voice.audioUrl!} />}
              {voice.kind === "dub" && voice.videoUrl ? <span className="ve-mute">Dubbed video, lips unchanged</span> : null}
            </span>
          </div>
        ) : null}
      </section>
      {t.mode !== "say" ? (
        <section className="ve-step" aria-label="Step 2: the lip-sync">
          <div className="ve-stephd">
            <span className="no">2</span>
            <span className="tx">
              <span className="n">Lip-sync</span>
              <span className="m">{t.lips.length ? `${t.lips.length === 1 ? "1 take" : `${t.lips.length} takes`}` : !voiceDone ? "after the voice" : t.auto && !t.autoClaimed ? "starting…" : "not run yet"}</span>
            </span>
            <span className="sp" />
            <LipPicker value={lipPick} onPick={setLipPick} />
            <button type="button" className="bp-hbtn" disabled={!canLip || !!busy} onClick={() => void v.lip(t, lipPick)} title={canLip ? `Lip-sync the voice onto the original video with ${lipInfo(lipPick).name} (≈ $${lipInfo(lipPick).usdPerSecond}/s)` : "After the voice step"}>
              {Icon.spark(11)} {busy === "lip" ? "Starting…" : t.lips.length || lipWorking ? "Lip-sync again" : "Lip-sync"}
            </button>
          </div>
          {t.lips.map((l, i) => (
            <LipTakeRow key={l.id} l={l} no={t.lips.length - i} />
          ))}
        </section>
      ) : null}
    </article>
  );
}

function LipTakeRow({ l, no }: { l: LipTake; no: number }) {
  const m = lipInfo(l.model);
  return (
    <div className={`ve-take${l.state === "failed" ? " bad" : ""}`}>
      <span className="ve-takehd">
        <b>Take {no}</b>
        <span className="m">
          {m.name} · {m.via}
          {m.temporary ? <span className="ve-temp">Temporary</span> : null} · {stateWord(l.state, l.state === "working" ? l.created_at : (l.finished_at ?? l.created_at))}
        </span>
      </span>
      {l.error ? <p className="ve-err">{l.error}</p> : null}
      {l.state === "working" ? <p className="ve-wait">{l.model === "latentsync" ? "LatentSync on WaveSpeed is slow: a 37 s video took 18 minutes." : "VEED usually takes a minute or two."}</p> : null}
      {l.state === "done" && l.url ? (
        <div className="ve-media">
          <video src={l.url} controls playsInline preload="metadata" aria-label={`Lip-sync take ${no}`} />
          <span className="ve-acts">
            <SaveButton urls={[l.url]} />
            <DownloadButton url={l.url} />
            <a className="bp-hbtn" href={l.url} target="_blank" rel="noreferrer">
              {Icon.open(12)} Original
            </a>
          </span>
        </div>
      ) : null}
    </div>
  );
}
