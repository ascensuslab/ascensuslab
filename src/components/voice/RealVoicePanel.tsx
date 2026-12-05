"use client";

// RV1b (2026-12-05, docs/VOICE.md "The UI"; contract docs/changes/2026-12-05-realvoice-rv1.md): "Make her say" — under her
// voices on the Character page, for a login on the RV gate only (VoiceSection asks useVoiceGate; off it, this never mounts).
//   - the head: her voice's orb (its family; livelier while the line is made) · "Make her say" · the voice menu (≥ 2 voices)
//   - the text box and its counter against the engine's cap (1 500)
//   - Output (Voice note · Video voice · Dry) · Place (Auto, then the places by group — the Place menu; off for Dry) ·
//     Engine (Auto · v3 · v4) · Rewrite out loud (on by default)
//   - Generate (the black main action; ElevenLabs is paid by the agency, so no price on it) → POST /api/voice/say → the
//     new line in front of her lines; the route's `error` text under the foot, its `warning` too
//   - her lines (GET /api/voice/history?characterId=), newest first: VoiceLineRow each
import { useMemo, useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import Button from "@/components/ui/Button";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";
import type { VoicePlace } from "@/lib/voice/places";
import VoiceOrb from "./VoiceOrb";
import VoiceLineRow from "./VoiceLineRow";
import { RV_ENGINES, RV_MAX_CHARS, RV_PRESETS, sayLine, useVoiceLines, type RvEngine, type RvPreset } from "./useRealVoice";

const Chevron = () => (
  <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9l6 6 6-6" />
  </svg>
);
const Tick = () => (
  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** the Place menu: Auto, then every place under its group's label */
export function PlaceMenu({ places, value, onPick, disabled }: { places: readonly VoicePlace[]; value: string; onPick: (id: string) => void; disabled?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => {
    const out: { group: string; items: VoicePlace[] }[] = [];
    for (const p of places) {
      const g = out.find((x) => x.group === p.group);
      if (g) g.items.push(p);
      else out.push({ group: p.group, items: [p] });
    }
    return out;
  }, [places]);
  const cur = value === "auto" ? "Auto" : (places.find((p) => p.id === value)?.label ?? value);
  const row = (id: string, label: string, title?: string) => (
    <button
      key={id}
      type="button"
      role="menuitemradio"
      aria-checked={id === value}
      className={`rv-row${id === value ? " on" : ""}`}
      title={title}
      onClick={() => {
        onPick(id);
        setOpen(false);
      }}
    >
      <span className="ck">{id === value ? <Tick /> : null}</span>
      <span className="nm">{label}</span>
    </button>
  );
  return (
    <>
      <button ref={btn} type="button" className="rv-menu" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)} data-rv-place={value}>
        <span className="v">{cur}</span>
        <Chevron />
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="rv-pop" role="menu" label="Place">
        {row("auto", "Auto", "The place is chosen from what she says")}
        {groups.map((g) => (
          <div key={g.group} role="group" aria-label={g.group}>
            <div className="g">{g.group}</div>
            {g.items.map((p) => row(p.id, p.label, p.ready ? undefined : "Only its room echo for now: its background sounds are not imported"))}
          </div>
        ))}
      </AnchoredPop>
    </>
  );
}

/** the voice menu (she has two voices or more): each voice with its small orb */
function VoiceMenu({ voices, value, families, onPick }: { voices: readonly AgencyVoice[]; value: string; families: Record<string, string>; onPick: (id: string) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const cur = voices.find((v) => v.voice_id === value);
  return (
    <>
      <button ref={btn} type="button" className="rv-menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Her voice" data-rv-voice={value}>
        <span className="v">{cur?.voice_name ?? "Voice"}</span>
        <Chevron />
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="rv-pop" role="menu" label="Voice" align="right">
        {voices.map((v) => (
          <button
            key={v.voice_id}
            type="button"
            role="menuitemradio"
            aria-checked={v.voice_id === value}
            className={`rv-row${v.voice_id === value ? " on" : ""}`}
            onClick={() => {
              onPick(v.voice_id);
              setOpen(false);
            }}
          >
            <span className="ck">{v.voice_id === value ? <Tick /> : null}</span>
            <VoiceOrb seed={v.voice_id} family={families[v.voice_id]} size={16} />
            <span className="nm">{v.voice_name}</span>
          </button>
        ))}
      </AnchoredPop>
    </>
  );
}

export default function RealVoicePanel({ characterId, name, voices, families, places }: {
  characterId: string;
  /** her name (the downloaded file's) */
  name: string;
  voices: readonly AgencyVoice[];
  families: Record<string, string>;
  places: readonly VoicePlace[];
}) {
  const [voiceId, setVoiceId] = useState(voices[0]?.voice_id ?? "");
  const voice = voices.find((v) => v.voice_id === voiceId) ?? voices[0];
  const [text, setText] = useState("");
  const [preset, setPreset] = useState<RvPreset>("voice_note");
  const [place, setPlace] = useState("auto");
  const [engine, setEngine] = useState<RvEngine>("auto");
  const [spoken, setSpoken] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  /** the engine's reason for a line made here (Auto's choice; the history doesn't keep it) */
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const { lines, error: linesError, add } = useVoiceLines(characterId);

  const n = text.length;
  const over = n > RV_MAX_CHARS;
  const canGo = !!voice && !!text.trim() && !over && !busy;

  const generate = async () => {
    if (!canGo || !voice) return;
    setBusy(true);
    setError(null);
    setWarning(null);
    const body = { characterId, voiceId: voice.voice_id, text: text.trim(), preset, place: preset === "dry" ? "auto" : place, engine, spoken };
    try {
      const r = await sayLine(body);
      add({
        id: r.id, url: r.url, characterId, voiceId: body.voiceId, text: body.text, spoken: r.spoken, preset, place: r.place, placeAuto: r.placeAuto,
        engine: r.engine, chars: r.chars, seconds: r.seconds, created_at: r.created_at, by: "",
      });
      if (r.engineReason) setReasons((m) => ({ ...m, [r.id]: r.engineReason! }));
      if (r.warning) setWarning(r.warning);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!voice) return null;
  return (
    <div className="rv" data-rv="" data-rv-busy={busy ? "1" : undefined}>
      <div className="rv-say">
        <div className="rv-head">
          <VoiceOrb seed={voice.voice_id} family={families[voice.voice_id]} size={40} active={busy} label={voice.voice_name} />
          <div className="rv-title">
            <span className="t">Make her say</span>
            <span className="s">{busy ? "Making her line" : spoken ? "Rewritten the way she would say it out loud" : "Said as typed"}</span>
          </div>
          {voices.length >= 2 && <VoiceMenu voices={voices} value={voice.voice_id} families={families} onPick={setVoiceId} />}
        </div>
        <div className="rv-text">
          <textarea
            className="rv-ta"
            value={text}
            placeholder="What she says"
            aria-label="What she says"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void generate();
              }
            }}
          />
          <span className={`rv-count tnum${over ? " over" : ""}`}>
            {n} / {RV_MAX_CHARS}
          </span>
        </div>
        <div className="rv-opts">
          <span className="rv-opt">
            <span className="l">Output</span>
            <span className="hl-seg" role="radiogroup" aria-label="Output">
              {RV_PRESETS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} className={preset === p.id ? "on" : undefined} onClick={() => setPreset(p.id)}>
                  {p.label}
                </button>
              ))}
            </span>
          </span>
          <span className="rv-opt" title={preset === "dry" ? "Dry is the clean voice: no place" : undefined}>
            <span className="l">Place</span>
            <PlaceMenu places={places} value={place} onPick={setPlace} disabled={preset === "dry"} />
          </span>
          <span className="rv-opt">
            <span className="l">Engine</span>
            <span className="hl-seg" role="radiogroup" aria-label="Engine">
              {RV_ENGINES.map((x) => (
                <button key={x.id} type="button" role="radio" aria-checked={engine === x.id} title={x.title} className={engine === x.id ? "on" : undefined} onClick={() => setEngine(x.id)}>
                  {x.label}
                </button>
              ))}
            </span>
          </span>
          <label className="rv-opt rv-switch">
            <button type="button" role="switch" aria-checked={spoken} className={`rv-tog${spoken ? " on" : ""}`} onClick={() => setSpoken((s) => !s)} aria-label="Rewrite out loud" />
            <span className="l ink">Rewrite out loud</span>
          </label>
        </div>
        <div className="rv-foot">
          {error ? <span className="rv-err">{error}</span> : warning ? <span className="rv-warn">{warning}</span> : <span className="rv-hint">⌘ Enter</span>}
          <span className="sp" />
          <Button onClick={() => void generate()} disabled={!canGo} data-rv-generate="">
            {busy ? "Generating" : "Generate"}
          </Button>
        </div>
      </div>

      {linesError ? (
        <span className="rv-err">{linesError}</span>
      ) : lines && lines.length ? (
        <div className="rv-lines" data-rv-lines={lines.length}>
          {lines.map((l) => (
            <VoiceLineRow key={l.id} line={l} name={name} family={families[l.voiceId]} places={places} reason={reasons[l.id]} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
