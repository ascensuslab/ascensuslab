"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's tries on Output, in the Studio's own
// layout (Character swap's): the try on show — its header, the stage, its steps on the right (the reel, 1 the voice,
// 2 each lip-sync take), the next row under it (redo a step alone, lip-sync, again with the other model) — and the tries
// strip below. An error names the step and the model.

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import VoiceOrb from "@/components/voice/VoiceOrb";
import { DownloadButton, Icon, Menu, Seg } from "@/components/blueprints/bits";
import { dubLanguageName } from "@/lib/dubbing/languages";
import { MODE_WORDS, lipInfo, lipUsdOf, tryResultOf, tryStateOf, type LipModel, type LipTake, type VoiceTry } from "@/lib/voiceEngine/model";
import { VOICE_WORDS } from "@/lib/studio/voiceEngine";
import { Ago, Elapsed, Media, money } from "../shared";
import { SaveButton } from "../session/SaveTries";
import { TileMarks } from "../session/TileMarks";
import { ToolIcon } from "../toolIcons";
import { DUB_LANG_OPTIONS, LIP_OPTIONS } from "./VoiceBar";
import type { VoiceEngineApi } from "./useVoiceEngine";

type StepKey = string; // "reel" | "voice" | "lip" (the waiting row) | "lip:<take id>"
const ms = (iso: string) => Date.parse(iso);

/** the try on show: its header, stage, steps and next row (inside the page's .bp-out) */
export function VoiceTryView({ v, herName }: { v: VoiceEngineApi; herName: (id: string | null) => string | null }) {
  const list = v.tries ?? [];
  const t = list.find((x) => x.id === v.sel) ?? list[0] ?? null;
  if (!t) {
    return (
      <>
        <div className="hd">
          <b>Output</b>
          <span className="st">{v.readErr ?? (v.tries === null && v.allowed ? "Reading your tries…" : "")}</span>
        </div>
        <div className="st-view">
          <div className="stage">
            <div className="bp-emptyout">
              <span className="ic">{Icon.film(26)}</span>
              <b>{v.allowed ? "Nothing generated yet" : VOICE_WORDS.off}</b>
              <span>{v.allowed ? VOICE_WORDS.empty : "The Voice engine is for the agency's owners."}</span>
            </div>
          </div>
        </div>
      </>
    );
  }
  return <TryView key={t.id} t={t} no={list.length - list.indexOf(t)} v={v} her={herName(t.characterId)} />;
}

function TryView({ t, no, v, her }: { t: VoiceTry; no: number; v: VoiceEngineApi; her: string | null }) {
  const voice = t.voice;
  const voiceDone = voice.state === "done" && !!voice.audioUrl;
  const hasLip = t.mode !== "say";
  const autoPending = t.auto && !t.autoClaimed;
  // the step on show: as the try stands (the newest take, else the voice) until one is picked
  const [picked, setPicked] = useState<StepKey | null>(null);
  const known = (k: StepKey) => k === "voice" || (k === "reel" && !!t.video) || (k === "lip" && hasLip && !t.lips.length) || t.lips.some((l) => `lip:${l.id}` === k);
  const pick: StepKey = picked && known(picked) ? picked : t.lips[0] ? `lip:${t.lips[0].id}` : "voice";
  const take = t.lips.find((l) => `lip:${l.id}` === pick) ?? null;
  const [lipPick, setLipPick] = useState<LipModel>(t.lip);
  const [lang, setLang] = useState<string>(voice.kind === "dub" ? voice.target : t.ask.target);
  const busy = v.busy[t.id] ?? null;
  const result = tryResultOf(t);
  const working = tryStateOf(t) === "working";
  const canLip = hasLip && voiceDone && !!t.video;
  const lipUsd = lipUsdOf(lipPick, v.secondsOf(t.video));

  // ── the stage ──
  let stage: ReactNode;
  if (pick === "reel" && t.video) stage = <Single url={t.video} label="The reel" sound />;
  else if (take) {
    if (take.state === "done" && take.url) stage = <Pair original={t.video} url={take.url} />;
    else if (take.state === "failed") stage = <Fail what="This lip-sync didn’t work" why={take.error} />;
    else stage = <Wait url={t.video} word={`${lipInfo(take.model).name} is lip-syncing`} since={take.created_at} note={take.model === "latentsync" ? "LatentSync on WaveSpeed is slow: a 37 s reel took 18 minutes." : null} />;
  } else if (pick === "lip") stage = <Wait url={t.video} word={!voiceDone ? "Waiting for the voice" : autoPending ? "Starting the lip-sync" : "Ready to lip-sync"} since={null} note={null} />;
  else if (voice.state === "failed") stage = <Fail what={voice.kind === "dub" ? "The dub didn’t work" : "Her line didn’t work"} why={voice.error} />;
  else if (voice.state === "working") stage = <Wait url={t.video} word={voice.kind === "dub" ? "ElevenLabs is dubbing" : "Making her line"} since={voice.started_at} note={voice.kind === "dub" ? "A minute of reel takes a few minutes." : null} />;
  else if (voice.kind === "dub" && voice.videoUrl) stage = <Single url={voice.videoUrl} label="Dubbed · lips unchanged" sound />;
  else stage = <AudioStage url={voice.audioUrl ?? ""} seed={voice.kind === "say" ? voice.voiceId || voice.lineId : t.id} words={voice.kind === "say" ? voice.spoken : null} name={voice.kind === "say" ? voice.voiceName : "The dub"} />;

  // ── the steps on the right ──
  const voiceName = voice.kind === "dub" ? `Dub · ${dubLanguageName(voice.target)}` : "Her line";
  const voiceLine = voice.state === "failed" ? (voice.error ?? "Didn’t work") : voice.state === "working" ? "Working" : voice.kind === "dub" ? "ElevenLabs Dubbing · the speaker’s own voice" : `ElevenLabs · ${voice.voiceName}`;
  const rows = (
    <div className="cs-steps">
      <div className="cs-shd">
        <span className="k">{hasLip ? "2 steps" : "1 step"}</span>
        <span className="v">{MODE_WORDS[t.mode].name}</span>
      </div>
      {t.video ? <Row on={pick === "reel"} onPick={() => setPicked("reel")} thumb={<Media url={t.video} kind="video" controls={false} />} name="The reel" line={t.text ? `“${t.text}”` : "What goes in"} dot={null} /> : null}
      <Row
        on={pick === "voice"}
        onPick={() => setPicked("voice")}
        thumb={voice.kind === "dub" && voice.videoUrl ? <Media url={voice.videoUrl} kind="video" controls={false} /> : <span className="tx">{ToolIcon.text(14)}</span>}
        name={`1 · ${voiceName}`}
        line={voiceLine}
        bad={voice.state === "failed"}
        dot={voice.state === "working" ? "run" : voice.state === "failed" ? "bad" : null}
      />
      {hasLip && !t.lips.length ? (
        <Row
          on={pick === "lip"}
          onPick={() => setPicked("lip")}
          thumb={<span className="tx">{Icon.film(14)}</span>}
          name="2 · Lip-sync"
          line={!voiceDone ? "After the voice" : autoPending ? "Starting" : "Stopped here: listen, then lip-sync"}
          dot={voiceDone && !autoPending ? "chk" : null}
          wait={!voiceDone}
        />
      ) : null}
      {t.lips.map((l, i) => (
        <LipRow key={l.id} l={l} no={t.lips.length - i} many={t.lips.length > 1} on={pick === `lip:${l.id}`} onPick={() => setPicked(`lip:${l.id}`)} />
      ))}
    </div>
  );

  // ── the next row ──
  const lipButton = (black: boolean, words: string) => (
    <>
      <Seg label="Lip-sync model" value={lipPick} options={LIP_OPTIONS} onPick={(x) => setLipPick(x as LipModel)} />
      <button type="button" className={black ? "bp-gen cs-go" : "bp-hbtn"} disabled={!canLip || !!busy} onClick={() => void v.lip(t, lipPick)}>
        {Icon.film(13)} {busy === "lip" ? "Sending…" : words}
        {lipUsd !== null ? <span className="pr"> ≈ {money(lipUsd)}</span> : null}
      </button>
    </>
  );
  const firstLip = canLip && !t.lips.length && !autoPending;
  let next: ReactNode = null;
  if (pick === "voice" || pick === "reel" || pick === "lip") {
    next = (
      <div className="ft st-next cs-next">
        {voice.state === "failed" ? <span className="cs-what bad">{voice.error}</span> : firstLip ? (
          <span className="cs-what">
            <span className="cs-dot" title="To check" />
            Listen to the voice, then lip-sync
          </span>
        ) : null}
        {voice.kind === "dub" ? <Menu label="Dub into" value={lang} options={DUB_LANG_OPTIONS} onPick={setLang} /> : null}
        <button type="button" className="bp-hbtn" disabled={!!busy || voice.state === "working"} onClick={() => void v.redoVoice(t, voice.kind === "dub" ? { target: lang } : {})} title="Make the voice again; the lip-sync takes so far stay">
          {ToolIcon.again(13)} {busy === "voice" ? "Sending…" : voice.kind === "dub" ? "Dub again" : "Say again"}
        </button>
        <span className="sp" />
        {firstLip ? lipButton(true, "Lip-sync") : null}
      </div>
    );
  } else if (take) {
    next = (
      <div className="ft st-next cs-next">
        {take.state === "failed" ? <span className="cs-what bad">{take.error}</span> : null}
        <span className="sp" />
        {lipButton(take.state === "failed", "Lip-sync again")}
      </div>
    );
  }

  return (
    <>
      <div className="hd">
        <b>Try {no}</b>
        <span className="st">
          {MODE_WORDS[t.mode].name}
          {her ? ` · ${her}` : ""} ·{" "}
          {working ? (
            <>
              working · <Elapsed since={ms(t.created_at)} />
            </>
          ) : (
            <Ago at={ms(t.created_at)} />
          )}
        </span>
        <span className="sp" />
        {result ? (
          <>
            {result.kind === "video" ? <SaveButton urls={[result.url]} /> : null}
            <DownloadButton url={result.url} />
          </>
        ) : null}
        <button type="button" className="bp-hbtn" onClick={() => v.again(t)} title="Put this try's reel, line and settings back in the bar. Nothing is spent until you press Generate.">
          {Icon.undo(12)} Use again
        </button>
        <button type="button" className="bp-hbtn" onClick={() => void v.remove(t)} title="Take this try out of the list (its files stay)">
          {Icon.x(9)} Remove
        </button>
      </div>
      <div className="st-view with-info">
        <div className="stage">{stage}</div>
        <aside className="st-info cs-side" aria-label={`Try ${no}: its steps`}>
          {rows}
        </aside>
      </div>
      {next}
    </>
  );
}

function Row({ on, onPick, thumb, name, line, dot, bad, wait }: { on: boolean; onPick: () => void; thumb: ReactNode; name: string; line: string; dot: "run" | "bad" | "chk" | null; bad?: boolean; wait?: boolean }) {
  return (
    <button type="button" className={`cs-stp${on ? " on" : ""}${wait ? " wait" : ""}`} onClick={onPick} aria-pressed={on}>
      <span className="th">{thumb}</span>
      <span className="w">
        <b>{name}</b>
        <span className={bad ? "bad" : undefined}>{line}</span>
      </span>
      {dot ? <span className={`cs-dot ${dot}`} title={dot === "run" ? "Running" : dot === "bad" ? "Didn’t work" : "To check"} /> : null}
    </button>
  );
}

function LipRow({ l, no, many, on, onPick }: { l: LipTake; no: number; many: boolean; on: boolean; onPick: () => void }) {
  const m = lipInfo(l.model);
  const line = l.state === "failed" ? (l.error ?? "Didn’t work") : `${m.name} · ${m.temporary ? "WaveSpeed, temporary" : "Atlas"}${l.state === "working" ? " · working" : ""}`;
  return (
    <Row
      on={on}
      onPick={onPick}
      thumb={l.url ? <Media url={l.url} kind="video" controls={false} /> : <span className="tx">{Icon.film(14)}</span>}
      name={many ? `2 · Lip-sync · take ${no}` : "2 · Lip-sync"}
      line={line}
      bad={l.state === "failed"}
      dot={l.state === "working" ? "run" : l.state === "failed" ? "bad" : null}
    />
  );
}

const AR = { "--ar": String(9 / 16) } as CSSProperties;

function Single({ url, label, sound }: { url: string; label: string; sound?: boolean }) {
  return (
    <div className="st-fit">
      <span className="bp-media st-true vid" style={AR}>
        {sound ? <video key={url} src={url} controls playsInline preload="metadata" /> : <Media key={url} url={url} kind="video" big />}
        <span className="cs-tag csv-side">{label}</span>
      </span>
    </div>
  );
}

/** the lip-synced reel beside the original at the same height; the new one plays with its sound, the original follows
 *  its time, muted */
function Pair({ original, url }: { original: string | null; url: string }) {
  const orig = useRef<HTMLVideoElement>(null);
  const follow = (lead: HTMLVideoElement) => {
    const o = orig.current;
    if (!o) return;
    if (Math.abs(o.currentTime - lead.currentTime) > 0.15) o.currentTime = lead.currentTime;
    if (lead.paused && !o.paused) o.pause();
    else if (!lead.paused && o.paused) void o.play().catch(() => {});
  };
  return (
    <div className={`st-fit${original ? " csv-pair" : ""}`}>
      {original ? (
        <span className="bp-media st-true vid" style={AR}>
          <video ref={orig} src={original} muted playsInline preload="metadata" />
          <span className="cs-tag csv-side">Original</span>
        </span>
      ) : null}
      <span className="bp-media st-true vid" style={AR}>
        <video key={url} src={url} controls playsInline preload="metadata" onPlay={(e) => follow(e.currentTarget)} onPause={(e) => follow(e.currentTarget)} onSeeked={(e) => follow(e.currentTarget)} onTimeUpdate={(e) => follow(e.currentTarget)} />
        {original ? <span className="cs-tag csv-side">New</span> : null}
      </span>
    </div>
  );
}

function AudioStage({ url, seed, words, name }: { url: string; seed: string; words: string | null; name: string }) {
  return (
    <div className="st-fit">
      <div className="ve-audio">
        <VoiceOrb seed={seed} size={132} label={name} />
        <b>{name}</b>
        {words ? <p>“{words}”</p> : null}
        {url ? <audio key={url} src={url} controls preload="metadata" /> : null}
      </div>
    </div>
  );
}

function Wait({ url, word, since, note }: { url: string | null; word: string; since: string | null; note: string | null }) {
  return (
    <div className="st-fit">
      <span className="bp-media st-true vid wait ve-wait" style={AR}>
        {url ? <Media url={url} kind="video" controls={false} /> : null}
        <span className="ve-waitw">
          <b>
            {word}
            {since ? (
              <>
                {" · "}
                <Elapsed since={ms(since)} />
              </>
            ) : null}
          </b>
          {note ? <span>{note}</span> : null}
        </span>
      </span>
    </div>
  );
}

function Fail({ what, why }: { what: string; why: string | null }) {
  return (
    <div className="bp-media wait bad">
      <span className="fail">
        <b>{what}</b>
        <span>{why ?? "It failed."}</span>
      </span>
    </div>
  );
}

/** the tries: the strip of tiles under the try on show (the page's .bp-runs) */
export function VoiceStrip({ v }: { v: VoiceEngineApi }) {
  const list = v.tries ?? [];
  if (!list.length) return null;
  const shown = list.find((x) => x.id === v.sel) ?? list[0];
  return (
    <div className="bp-runs" aria-label="Your tries">
      <div className="hd">
        <b>Tries</b>
        <span className="sp" />
        <span className="m">{list.length === 1 ? "1 try" : `${list.length} tries`}</span>
      </div>
      <div className="bp-strip">
        {list.map((t, i) => {
          const no = list.length - i;
          const state = tryStateOf(t);
          const r = tryResultOf(t);
          const progress = t.voice.state !== "done" ? 0.25 : t.mode === "say" ? 1 : 0.65;
          return (
            <button key={t.id} type="button" className={`bp-try ${state}${shown.id === t.id ? " on" : ""}`} onClick={() => v.setSel(t.id)} title={`Try ${no} · ${MODE_WORDS[t.mode].name}`} aria-label={`Try ${no}`}>
              {state === "failed" ? (
                <>
                  {t.video ? (
                    <span className="cs-tryw">
                      <Media url={t.video} kind="video" controls={false} />
                    </span>
                  ) : null}
                  <span className="x">Didn’t work</span>
                </>
              ) : state === "working" ? (
                <>
                  {t.video ? (
                    <span className="cs-tryw">
                      <Media url={t.video} kind="video" controls={false} />
                    </span>
                  ) : null}
                  <span className="cs-bar" aria-hidden>
                    <span style={{ width: `${Math.round(progress * 100)}%` }} />
                  </span>
                </>
              ) : r?.kind === "video" ? (
                <Media url={r.url} kind="video" controls={false} />
              ) : (
                <span className="ve-tileorb">
                  <VoiceOrb seed={t.voice.kind === "say" ? t.voice.voiceId || t.voice.lineId : t.id} size={44} label="Audio" />
                </span>
              )}
              <TileMarks k={t.id} no={no} maker={null} picked={null} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
