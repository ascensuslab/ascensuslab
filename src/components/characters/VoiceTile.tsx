"use client";

// One agency voice on the Character page:
//   - the head: the voice's name, and at its right the two small actions (.ch-vact) — Download (<a download>: our storage's
//     file is fetched and saved as a file — downloadUrl, the lightbox's; the agency's host sends no CORS headers, so its
//     file opens in a new tab instead) and Open (a new tab); the note under it
//   - the player: ◯▶ (28 px, the hairline ring; Play / Pause) · the waveform — 48 bars (2 px, 1 px apart, rounded, 28 px
//     box, --m-mute; the played part --m-ink) · the time "0:03 / 0:07" (tabular). A click on the bars seeks (before the
//     sample is loaded it plays from there); ← → seek a second, Home / End the ends (the bars are a slider).
//   - the bars: the sample's own peaks once decoded (fetch → OfflineAudioContext.decodeAudioData → voiceWave.peaksOf — on
//     the first hover or play, once per sample per page), only for a sample our storage serves (canDecodeSample: CORS); else,
//     and until then, the voice's seeded pattern (voiceWave.seededBars — the same for the same voice, never flat).
//   - ONE <audio preload="none"> per tile (no controls; the sample loads on the first play), at the app's one volume
//     (followVolume — the floating control's sound); one voice plays at a time (playing another pauses the first).
//   - a sample the browser may not play (isPlayableSample false): the name + the note, the seeded bars, the play button off
//     with the title "No sample from the agency", no actions.
//   - VP2 (2026-12-13, docs/VOICE.md "Playing a sample"): the player's state is useSamplePlayer's (idle · loading ·
//     playing · error, from the element's events and play()'s promise — a failed load used to leave the button dead until a
//     reload). A click always plays from the gesture (the app's sound back on when muted, a dead <audio> loaded again);
//     loading shows on the button / the orb; a failure says why under the bars with a Retry (its tooltip says what it does).
// Phone: the same tile; the bars fill the width (space-between).
// RV1b (2026-12-05, a login on the RV gate only — `orb` given): the voice's ORB (the Orb Kit, its family: orbFamilies.ts)
//   stands at the tile's left and is the play button (the ◯▶ goes); it moves like speech while the sample plays (the
//   agency's file has no CORS: the kit's synthetic level). Without `orb` the tile is exactly as before.

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { downloadUrl } from "@/lib/download";
import { isOwnStorageUrl } from "@/lib/media";
import { isPlayableSample, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { followVolume } from "@/lib/ui/volume";
import { VOICE_BARS, barHeights, canDecodeSample, peaksOf, seededBars, voiceClock } from "@/lib/voiceWave";
import { useSamplePlayer } from "@/components/voice/useSamplePlayer";
import { PLAY_ERROR_TEXT, PLAY_LOADING_TIP, PLAY_RETRY, PLAY_RETRY_TIP } from "@/lib/voice/playback";
import { CH_COPY } from "./characterModel";

// VE-7 (OP3): the orb is drawn only when the page gives one (the voice preview list) — loaded then
const VoiceOrb = dynamic(() => import("@/components/voice/VoiceOrb"), { ssr: false });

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
        // a fresh copy (the lightbox's download rule: an edge MISS carries the CORS headers)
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

const PLAY = "M8 5.5v13l10.5-6.5z";
const PAUSE = "M7.5 5.5h3v13h-3z M13.5 5.5h3v13h-3z";
const DOWN = "M12 4v11 M7 10l5 5 5-5 M5 20h14";
const EXT = "M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6";
const Glyph = ({ d, size, fill = false }: { d: string; size: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export default function VoiceTile({ voice, orb }: { voice: AgencyVoice; phone?: boolean; orb?: { family?: string } }) {
  const src = isPlayableSample(voice.sample_url) ? voice.sample_url : null;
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
  // the button reads Pause while the sample loads or plays (a click stops it)
  const busy = playing || player.status === "loading";

  // the app's one volume — followed while mounted
  const setRef = useCallback((a: HTMLAudioElement | null) => {
    audio.current = a;
    if (a) return followVolume(a as unknown as HTMLVideoElement);
  }, []);

  /** the sample's own peaks: asked once (the first hover or play), only where the browser may read the file */
  const wave = () => {
    if (asked.current || !src || !canDecodeSample(src)) return;
    asked.current = true;
    void decodeOnce(src).then((p) => {
      if (p) setPeaks(p);
    });
  };

  // the played part follows the sample smoothly while it plays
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
  /** a point of the sample (0…1): loaded → the time moves there (playing or not); not loaded yet → it plays from there */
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
  const onDownload = (e: MouseEvent<HTMLAnchorElement>) => {
    // our storage: the file itself, saved (CORS); the agency's host: the link's own way (a new tab)
    if (!src || !isOwnStorageUrl(src)) return;
    e.preventDefault();
    void downloadUrl(src);
  };

  const frac = dur > 0 ? Math.min(1, t / dur) : 0;
  const words = !src
    ? CH_COPY.voiceNoSample
    : player.error
      ? `${PLAY_RETRY} — ${PLAY_ERROR_TEXT[player.error]}`
      : player.status === "loading"
        ? PLAY_LOADING_TIP
        : playing
          ? CH_COPY.voicePause
          : CH_COPY.voicePlay;
  const body = (
    <>
      <div className="vh">
        <span className="vn">{voice.voice_name}</span>
        {src && (
          <span className="ch-vact">
            <a className="b" href={src} download target="_blank" rel="noopener noreferrer" title={CH_COPY.voiceDownload} aria-label={CH_COPY.voiceDownload} data-voice-download="" onClick={onDownload}>
              <Glyph d={DOWN} size={14} />
            </a>
            <a className="b" href={src} target="_blank" rel="noopener noreferrer" title={CH_COPY.voiceOpen} aria-label={CH_COPY.voiceOpen} data-voice-open="">
              <Glyph d={EXT} size={14} />
            </a>
          </span>
        )}
      </div>
      {voice.note && <span className="vs">{voice.note}</span>}
      <div className="vp">
        {!orb && (
          <button type="button" className={`pl${player.status === "loading" ? " ld" : ""}`} title={words} aria-label={words} aria-busy={player.status === "loading" || undefined} disabled={!src} data-voice-play="" onClick={toggle}>
            <Glyph d={busy ? PAUSE : PLAY} size={12} fill />
          </button>
        )}
        <div
          className="bars"
          role={src ? "slider" : undefined}
          tabIndex={src ? 0 : undefined}
          aria-label={src ? voice.voice_name : undefined}
          aria-valuemin={src ? 0 : undefined}
          aria-valuemax={src ? Math.round(dur) : undefined}
          aria-valuenow={src ? Math.round(t) : undefined}
          aria-valuetext={src ? voiceClock(t, dur) : undefined}
          aria-hidden={src ? undefined : true}
          data-bars={bars.length}
          onClick={src ? onBars : undefined}
          onKeyDown={src ? onKeys : undefined}
        >
          {bars.map((h, i) => (
            <i key={i} className={frac > 0 && (i + 0.5) / bars.length <= frac ? "on" : undefined} style={{ height: h }} />
          ))}
        </div>
        <span className="tm tnum">{voiceClock(t, dur)}</span>
      </div>
      {player.error && (
        <span className="ch-verr" role="alert" data-voice-error={player.error}>
          <span className="w">{PLAY_ERROR_TEXT[player.error]}</span>
          <button type="button" className="ch-vretry" title={PLAY_RETRY_TIP} onClick={retry} data-voice-retry="">
            {PLAY_RETRY}
          </button>
        </span>
      )}
    </>
  );
  return (
    <div className={`ch-voicetile${orb ? " has-orb" : ""}`} data-voice={voice.voice_id} data-wave={peaks ? "peaks" : "seed"} data-play={src ? player.status : undefined} onPointerEnter={src ? wave : undefined}>
      {orb ? (
        <>
          <VoiceOrb seed={voice.voice_id} family={orb.family} size={48} playing={playing} active={player.status === "loading"} label={voice.voice_name} onPlay={src ? toggle : undefined} className="vorb" />
          <div className="vbody">{body}</div>
        </>
      ) : (
        body
      )}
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
