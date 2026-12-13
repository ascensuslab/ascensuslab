"use client";

// RV1b (2026-12-05, docs/VOICE.md "The UI"): one RealVoice line under "Make her say".
//   - the orb (her voice's family) is the play button; it moves with the line's real level while it plays (our own file:
//     useAudioLevel) — ONE <audio preload="none"> per row, at the app's one volume, one voice at a time on the page
//   - what she says (the rewrite); a click on it shows what was typed (also its tooltip)
//   - the chips: the output, the place ("· Auto" when Auto chose it), the engine (Auto's reason on hover when known)
//   - the time, Download (the MP3, named after her), Use in Seedance (off: today's Video Studio has no voice input yet)
//   - VP2 (2026-12-13): the player's state is useSamplePlayer's (a failed load no longer leaves the orb dead; the error and
//     a Retry show under the line)
import { useCallback, useState } from "react";
import { followVolume } from "@/lib/ui/volume";
import type { VoicePlace } from "@/lib/voice/places";
import { voiceClock } from "@/lib/voiceWave";
import VoiceOrb from "./VoiceOrb";
import { PLAY_ERROR_TEXT, PLAY_RETRY, PLAY_RETRY_TIP } from "@/lib/voice/playback";
import { useAudioLevel } from "./useAudioLevel";
import { useSamplePlayer } from "./useSamplePlayer";
import { engineLabel, presetLabel, type RvLine } from "./useRealVoice";

const DOWN = "M12 4v11 M7 10l5 5 5-5 M5 20h14";

async function saveFile(url: string, file: string) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

const fileName = (name: string, l: RvLine) => `${(name || "voice").replace(/[^A-Za-z0-9 _-]/g, "").trim().replace(/\s+/g, "-") || "voice"}-${l.id}.mp3`;

export default function VoiceLineRow({ line, name, family, places, reason }: {
  line: RvLine;
  name: string;
  family?: string;
  places: readonly VoicePlace[];
  /** the engine's reason, when the line was made on this page */
  reason?: string;
}) {
  const [el, setEl] = useState<HTMLAudioElement | null>(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(line.seconds || 0);
  const [open, setOpen] = useState(false);
  const getEl = useCallback(() => el, [el]);
  const player = useSamplePlayer(getEl);
  const playing = player.status === "playing";
  const level = useAudioLevel(el, playing, line.url);

  const setRef = useCallback((a: HTMLAudioElement | null) => {
    setEl(a);
    if (a) return followVolume(a as unknown as HTMLVideoElement);
  }, []);

  const placeName = line.place ? (places.find((p) => p.id === line.place)?.label ?? line.place) : null;
  const typed = line.text && line.text !== line.spoken ? line.text : null;
  return (
    <div className="rv-line" data-rv-line={line.id}>
      <VoiceOrb seed={line.voiceId} family={family} size={32} playing={playing} active={player.status === "loading"} level={level} label={`${name}: ${line.spoken}`} onPlay={player.toggle} />
      <div className="rv-body">
        <button type="button" className={`rv-spoken${open ? " open" : ""}`} title={typed ? `Typed: ${typed}` : undefined} aria-expanded={typed ? open : undefined} onClick={() => typed && setOpen((o) => !o)}>
          {line.spoken}
        </button>
        {open && typed && <span className="rv-typed">Typed: {typed}</span>}
        <span className="rv-chips">
          <span className="rv-chip">{presetLabel(line.preset)}</span>
          {placeName && <span className="rv-chip">{line.placeAuto ? `${placeName} · Auto` : placeName}</span>}
          <span className="rv-chip" title={reason}>
            {engineLabel(line.engine)}
          </span>
          <span className="rv-tm tnum">{voiceClock(t, dur)}</span>
        </span>
        {player.error && (
          <span className="rv-err" role="alert" data-rv-error={player.error}>
            {PLAY_ERROR_TEXT[player.error]}{" "}
            <button type="button" className="rv-retry" title={PLAY_RETRY_TIP} onClick={player.play}>
              {PLAY_RETRY}
            </button>
          </span>
        )}
      </div>
      <span className="rv-acts">
        <button type="button" className="b" title="Download" aria-label="Download" onClick={() => void saveFile(line.url, fileName(name, line))} data-rv-download="">
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={DOWN} />
          </svg>
        </button>
        <button type="button" className="rv-use" disabled title="Comes when the Video Studio takes a voice" data-rv-seedance="">
          Use in Seedance
        </button>
      </span>
      <audio
        ref={setRef}
        preload="none"
        src={line.url}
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
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onDurationChange={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDur(e.currentTarget.duration);
        }}
      />
    </div>
  );
}
