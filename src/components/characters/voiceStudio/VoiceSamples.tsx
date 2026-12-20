"use client";

// CV1 (2026-12-20, Adam: "just listen to what her voice sounds like", as the old Voice tab did): her CRM voices' samples at
// the top of the Voice tab — one tile per voice of her model(s) (GET /api/v1/voices/marketing → CrmVoice.sample_url), the
// default voice first. A tile = the old VoiceTile (origin/main, VO1 / CH1 / VP2 / RV1b) on the CRM's voice:
//   - the voice's ORB (its CRM orb_family, else Lab's assignment over the listing — orbFamilies.ts) is the play / pause
//     button; it moves like speech while the sample plays
//   - the name (+ "Default" on the model's default voice) and its tags; the waveform (48 bars: the voice's seeded pattern,
//     the sample's own peaks when our storage serves it — canDecodeSample) and the time "0:03 / 0:07"
//   - ONE <audio preload="none"> per tile (loads on the first play), the app's one volume, one voice at a time
//     (useSamplePlayer → onePlayer); a failed load says why with a Retry
//   - no sample (sample_url null: not https or none in the CRM): the voice shown, no play button, no <audio>
// Playing a sample is free (a file; no generation).

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { CrmModel, CrmVoice } from "@/lib/crmVoices/model";
import { followVolume } from "@/lib/ui/volume";
import { VOICE_BARS, barHeights, canDecodeSample, peaksOf, seededBars, voiceClock } from "@/lib/voiceWave";
import { useSamplePlayer } from "@/components/voice/useSamplePlayer";
import { orbFamiliesOf } from "@/components/voice/orbFamilies";
import { PLAY_ERROR_TEXT, PLAY_LOADING_TIP, PLAY_RETRY, PLAY_RETRY_TIP } from "@/lib/voice/playback";

const VoiceOrb = dynamic(() => import("@/components/voice/VoiceOrb"), { ssr: false });

export const SAMPLE_COPY = {
  title: "Her voice",
  sub: "Listen to the sample of each of her voices",
  play: "Play the sample",
  pause: "Pause",
  none: "No sample in the CRM",
  default: "Default",
} as const;

// a sample's peaks, decoded once per page (null = it could not be read: the seeded bars stay)
const decoded = new Map<string, Promise<number[] | null>>();
function decodeOnce(url: string): Promise<number[] | null> {
  let p = decoded.get(url);
  if (!p) {
    p = (async () => {
      try {
        const w = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
        const Ctx = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
        if (!Ctx) return null;
        const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}cors=${Date.now()}`, { mode: "cors", credentials: "omit", cache: "reload" });
        if (!res.ok) return null;
        const audio = await new Ctx(1, 1, 44100).decodeAudioData(await res.arrayBuffer());
        const peaks = peaksOf(
          Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)),
          VOICE_BARS,
        );
        return peaks.some((v) => v > 0) ? peaks : null;
      } catch {
        return null;
      }
    })();
    decoded.set(url, p);
  }
  return p;
}

/** her voices in the order shown: each model's default voice first, then the CRM's order */
export function sampleVoices(models: readonly CrmModel[]): { model: string; voice: CrmVoice; isDefault: boolean }[] {
  const out: { model: string; voice: CrmVoice; isDefault: boolean }[] = [];
  for (const m of models) {
    const def = m.voices.find((v) => v.voice_id === m.default_voice_id);
    for (const v of def ? [def, ...m.voices.filter((x) => x !== def)] : m.voices) out.push({ model: m.model, voice: v, isDefault: v === def });
  }
  return out;
}

export default function VoiceSamples({ models, allVoiceIds }: { models: readonly CrmModel[]; allVoiceIds: readonly string[] }) {
  const list = sampleVoices(models);
  const several = models.length > 1;
  const families = useMemo(() => orbFamiliesOf(allVoiceIds), [allVoiceIds]);
  if (!list.length) return null;
  return (
    <section className="cv-card cv-samples" data-card="samples">
      <div className="cv-titles">
        <span className="t">{SAMPLE_COPY.title}</span>
        <span className="s">{SAMPLE_COPY.sub}</span>
      </div>
      <div className="cv-sampletiles">
        {list.map(({ model, voice, isDefault }) => (
          <SampleTile key={`${model}|${voice.voice_id}`} voice={voice} model={several ? model : null} isDefault={isDefault} family={voice.orb_family ?? families[voice.voice_id]} />
        ))}
      </div>
    </section>
  );
}

function SampleTile({ voice, model, isDefault, family }: { voice: CrmVoice; model: string | null; isDefault: boolean; family?: string }) {
  const src = voice.sample_url;
  const seededPattern = useMemo(() => seededBars(voice.voice_id, VOICE_BARS), [voice.voice_id]);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const seekTo = useRef<number | null>(null);
  const asked = useRef(false);
  const bars = barHeights(peaks ?? seededPattern);
  const getAudio = useCallback(() => audio.current, []);
  const player = useSamplePlayer(getAudio);
  const playing = player.status === "playing";

  const setRef = useCallback((a: HTMLAudioElement | null) => {
    audio.current = a;
    if (a) return followVolume(a as unknown as HTMLVideoElement);
  }, []);

  const wave = () => {
    if (asked.current || !src || !canDecodeSample(src)) return;
    asked.current = true;
    void decodeOnce(src).then((p) => {
      if (p) setPeaks(p);
    });
  };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (audio.current) setT(audio.current.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toggle = () => {
    wave();
    player.toggle();
  };
  const retry = () => {
    wave();
    player.play();
  };
  const seekFraction = (f: number) => {
    const a = audio.current;
    if (!a) return;
    const x = Math.max(0, Math.min(1, f));
    if (Number.isFinite(a.duration) && a.duration > 0) {
      a.currentTime = x * a.duration;
      setT(a.currentTime);
    } else {
      seekTo.current = x;
      retry();
    }
  };
  const onBars = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width > 0) seekFraction((e.clientX - r.left) / r.width);
  };
  const onKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    const a = audio.current;
    if (!a) return;
    const d = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
    const at = (s: number) => (d ? seekFraction(s / d) : undefined);
    if (e.key === "ArrowRight") at(a.currentTime + 1);
    else if (e.key === "ArrowLeft") at(a.currentTime - 1);
    else if (e.key === "Home") at(0);
    else if (e.key === "End") at(d);
    else if (e.key === " " || e.key === "Enter") toggle();
    else return;
    e.preventDefault();
  };

  const frac = dur > 0 ? Math.min(1, t / dur) : 0;
  const words = !src
    ? SAMPLE_COPY.none
    : player.error
      ? `${PLAY_RETRY} — ${PLAY_ERROR_TEXT[player.error]}`
      : player.status === "loading"
        ? PLAY_LOADING_TIP
        : playing
          ? SAMPLE_COPY.pause
          : SAMPLE_COPY.play;
  const note = [model, ...voice.tags].filter(Boolean).join(" · ");
  return (
    <div className="cv-sample" data-voice={voice.voice_id} data-wave={peaks ? "peaks" : "seed"} data-play={src ? player.status : "none"} title={words} onPointerEnter={src ? wave : undefined}>
      <VoiceOrb seed={voice.voice_id} family={family} size={48} playing={playing} active={player.status === "loading"} label={voice.voice_name} onPlay={src ? toggle : undefined} className="vorb" />
      <div className="vbody">
        <div className="vh">
          <span className="vn">{voice.voice_name}</span>
          {isDefault && <span className="cv-def">{SAMPLE_COPY.default}</span>}
        </div>
        {note && <span className="vs">{note}</span>}
        {src ? (
          <div className="vp">
            <div
              className="bars"
              role="slider"
              tabIndex={0}
              aria-label={voice.voice_name}
              aria-valuemin={0}
              aria-valuemax={Math.round(dur)}
              aria-valuenow={Math.round(t)}
              aria-valuetext={voiceClock(t, dur)}
              data-bars={bars.length}
              onClick={onBars}
              onKeyDown={onKeys}
            >
              {bars.map((h, i) => (
                <i key={i} className={frac > 0 && (i + 0.5) / bars.length <= frac ? "on" : undefined} style={{ height: h }} />
              ))}
            </div>
            <span className="tm tnum">{voiceClock(t, dur)}</span>
          </div>
        ) : (
          <span className="vs" data-no-sample="">
            {SAMPLE_COPY.none}
          </span>
        )}
        {player.error && (
          <span className="cv-verr" role="alert" data-voice-error={player.error}>
            <span className="w">{PLAY_ERROR_TEXT[player.error]}</span>
            <button type="button" className="cv-link" title={PLAY_RETRY_TIP} onClick={retry} data-voice-retry="">
              {PLAY_RETRY}
            </button>
          </span>
        )}
      </div>
      {src && (
        <audio
          ref={setRef}
          preload="none"
          src={src}
          onPlay={(e) => player.note("play", e.currentTarget)}
          onPlaying={(e) => player.note("playing", e.currentTarget)}
          onWaiting={(e) => player.note("waiting", e.currentTarget)}
          onPause={(e) => {
            setT(e.currentTarget.currentTime);
            player.note("pause", e.currentTarget);
          }}
          onEnded={(e) => {
            e.currentTarget.currentTime = 0;
            setT(0);
            player.note("ended", e.currentTarget);
          }}
          onError={(e) => player.note("error", e.currentTarget)}
          onLoadedMetadata={(e) => {
            const a = e.currentTarget;
            if (Number.isFinite(a.duration)) setDur(a.duration);
            if (seekTo.current !== null && Number.isFinite(a.duration)) {
              a.currentTime = seekTo.current * a.duration;
              seekTo.current = null;
            }
          }}
          onDurationChange={(e) => {
            if (Number.isFinite(e.currentTarget.duration)) setDur(e.currentTarget.duration);
          }}
          onTimeUpdate={(e) => {
            if (!playing) setT(e.currentTarget.currentTime);
          }}
        />
      )}
    </div>
  );
}
