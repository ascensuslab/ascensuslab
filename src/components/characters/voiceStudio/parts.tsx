"use client";

// CV1 (2026-12-20): the Voice tab's small pieces, the CRM marketing studio's controls in Lab's kit (characters.css's
// hairline tokens, .rs-btn, .ch-viewseg): the clip player, the engine grid + language + sliders (the CRM's
// VoiceSettingsPanel), the RealVoice effects (the CRM's AudioEffectsPanel, marketing default OFF), the v3 tag chips and
// the debounced "line" read (the CRM's default engine for this voice and line).
import { useEffect, useRef, useState, type ReactNode } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { claimPlayback, releasePlayback } from "@/components/voice/onePlayer";
import { Chevron, Tick } from "@/components/voice/PlaceMenu";
import {
  DEFAULT_SETTINGS,
  ENGINE_CHOICES,
  MAX_NOISES,
  readLine,
  type Choice,
  type CrmOptions,
  type Effects,
  type EngineChoice,
  type EngineId,
  type LineAnswer,
  type VoiceSettings,
} from "@/lib/crmVoices/model";
import { crmVoices } from "./crmClient";

const PLAY = "M8 5.5v13l10.5-6.5z";
const PAUSE = "M7.5 5.5h3v13h-3z M13.5 5.5h3v13h-3z";
export const DOWN = "M12 4v11 M7 10l5 5 5-5 M5 20h14";
export const TRASH = "M4 7h16 M9 7V4.5h6V7 M6.5 7l1 13h9l1-13";
export const REUSE = "M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4";
export const Glyph = ({ d, size = 14, fill = false }: { d: string; size?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const clock = (s: number) => {
  const t = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** One clip: ◯▶ (one plays at a time on the page), the played bar, the time; a download glyph when `onDownload`. */
export function ClipPlayer({ src, label, autoPlay, compact, onDownload }: { src: string; label: string; autoPlay?: boolean; compact?: boolean; onDownload?: () => void }) {
  const a = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = a.current;
    if (!autoPlay || !el) return;
    claimPlayback(el);
    void el.play().catch(() => {});
  }, [autoPlay, src]);
  useEffect(() => () => releasePlayback(a.current), []);
  const toggle = () => {
    const el = a.current;
    if (!el) return;
    if (el.paused) {
      setFailed(false);
      claimPlayback(el);
      void el.play().catch(() => setFailed(true));
    } else el.pause();
  };
  const frac = dur > 0 ? Math.min(1, t / dur) : 0;
  return (
    <div className={`cv-clip${compact ? " compact" : ""}`} data-clip={playing ? "playing" : "idle"}>
      <button type="button" className="cv-play" onClick={toggle} title={playing ? "Pause" : `Play — ${label}`} aria-label={playing ? "Pause" : "Play"}>
        <Glyph d={playing ? PAUSE : PLAY} size={compact ? 11 : 12} fill />
      </button>
      {!compact && (
        <div
          className="cv-bar"
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={Math.round(dur)}
          aria-valuenow={Math.round(t)}
          onClick={(e) => {
            const el = a.current;
            const r = e.currentTarget.getBoundingClientRect();
            if (el && dur > 0 && r.width > 0) el.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur;
          }}
        >
          <i style={{ width: `${frac * 100}%` }} />
        </div>
      )}
      {!compact && <span className="cv-time tnum">{clock(t)} / {clock(dur)}</span>}
      {failed && !compact && <span className="cv-bad">Could not play</span>}
      {onDownload && !compact && (
        <button type="button" className="cv-icon" onClick={onDownload} title="Download the mp3" aria-label="Download">
          <Glyph d={DOWN} />
        </button>
      )}
      <audio
        ref={a}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={(e) => {
          setPlaying(false);
          releasePlayback(e.currentTarget);
        }}
        onEnded={(e) => {
          setPlaying(false);
          setT(0);
          e.currentTarget.currentTime = 0;
          releasePlayback(e.currentTarget);
        }}
        onError={() => {
          setPlaying(false);
          setFailed(true);
        }}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
        onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
      />
    </div>
  );
}

/** A labelled pick in Lab's own menu (VM1 2026-12-20: the Place menu's look — `voice/voice.css` .rv-menu / .rv-pop /
 *  .rv-row on the popup glass, `ui/AnchoredPop` — never the browser's native select). ↓ ↑ open it; in the menu ↑ ↓ Home
 *  End step, Enter picks, Esc / Tab close and the keyboard goes back to the button. Same options, same values. */
export function Pick({ label, value, options, onChange, title, className }: { label?: string; value: string; options: readonly { value: string; label: string }[]; onChange: (v: string) => void; title?: string; className?: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // a value that is not in the list shows the first option, as a native select did
  const cur = options.find((o) => o.value === value) ?? options[0];
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`rv-menu cv-pick${className ? ` ${className}` : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label ? `${label}: ${cur?.label ?? ""}` : undefined}
        title={title ?? cur?.label}
        disabled={!options.length}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        data-cv-pick={label ?? ""}
      >
        <span className="v">{cur?.label ?? ""}</span>
        <Chevron />
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="rv-pop cv-pickpop" role="menu" label={label} fit={320} keys>
        {options.map((o) => {
          const on = o.value === (cur?.value ?? value);
          return (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={on}
              className={`rv-row${on ? " on" : ""}`}
              title={o.label}
              onClick={() => {
                setOpen(false);
                if (o.value !== value) onChange(o.value);
              }}
            >
              <span className="ck">{on ? <Tick /> : null}</span>
              <span className="nm">{o.label}</span>
            </button>
          );
        })}
      </AnchoredPop>
    </>
  );
}

/** The v3 tags as chips; a click inserts "[tag] " at the caret. */
export function TagChips({ tags, onTag }: { tags: readonly string[]; onTag: (t: string) => void }) {
  if (!tags.length) return null;
  return (
    <div className="cv-tags">
      {tags.map((t) => (
        <button key={t} type="button" className="cv-chip" onClick={() => onTag(t)}>
          [{t}]
        </button>
      ))}
    </div>
  );
}

/** "[tag] " inserted at the textarea's caret (or at the end). */
export function insertTagAt(el: HTMLTextAreaElement | null, text: string, tag: string, set: (s: string) => void): void {
  const ins = `[${tag}] `;
  if (!el) return set(`${text}${text.endsWith(" ") || !text ? "" : " "}${ins}`);
  const a = el.selectionStart ?? text.length;
  const b = el.selectionEnd ?? a;
  set(text.slice(0, a) + ins + text.slice(b));
  requestAnimationFrame(() => {
    el.focus();
    el.selectionStart = el.selectionEnd = a + ins.length;
  });
}

function Slider({ label, value, min, max, step, display, ends, onChange }: { label: string; value: number; min: number; max: number; step: number; display: string; ends?: [string, string]; onChange: (v: number) => void }) {
  return (
    <label className="cv-slider">
      <span className="h">
        <span>{label}</span>
        <span className="v tnum">{display}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
      {ends && (
        <span className="ends">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </span>
      )}
    </label>
  );
}

/** The CRM's settings panel: Language · Engine (Auto + v4 / v3 / Multilingual, the voice's default marked) · Voice
 *  settings (v3: Speed hidden, Stability in three steps). */
export function SettingsPanel({ choice, inUse, defaultEngine, onChoice, note, language, onLanguage, languages, settings, onSettings }: {
  choice: EngineChoice;
  inUse: EngineId;
  defaultEngine: EngineId | null;
  onChoice: (c: EngineChoice) => void;
  note: ReactNode;
  language: string;
  onLanguage: (v: string) => void;
  languages: CrmOptions["languages"];
  settings: VoiceSettings;
  onSettings: (patch: Partial<VoiceSettings>) => void;
}) {
  const v3 = inUse === "eleven_v3";
  return (
    <div className="cv-settings" data-engine={inUse}>
      <div className="cv-field">
        <span className="cv-lab">Language</span>
        <Pick label="Language" value={language} onChange={onLanguage} options={[{ value: "", label: "Auto (language of the text)" }, ...languages.map((l) => ({ value: l.code, label: l.label }))]} />
        {language && inUse === "eleven_multilingual_v2" && <span className="cv-small">Multilingual v2 ignores this setting: it reads the language of the text.</span>}
      </div>
      <div className="cv-field">
        <span className="cv-lab">Engine</span>
        <div className="cv-engines" role="radiogroup" aria-label="Engine">
          {ENGINE_CHOICES.map(([id, name, sub]) => {
            const on = choice === id;
            const isDefault = id !== "auto" && defaultEngine === id;
            return (
              <button key={id} type="button" role="radio" aria-checked={on} data-engine-choice={id} data-default-engine={isDefault ? "" : undefined} title={isDefault ? "Best engine for this voice" : undefined} onClick={() => onChoice(id)}>
                <span className="n">
                  {name}
                  {isDefault && <span className="cv-def">Default</span>}
                </span>
                <span className="s">{sub}</span>
              </button>
            );
          })}
        </div>
        <div className="cv-note" data-engine-note="">
          {note}
        </div>
      </div>
      <div className="cv-box">
        <div className="cv-boxh">
          <span className="cv-lab">Voice settings</span>
          <button type="button" className="rs-btn quiet sm" onClick={() => onSettings(DEFAULT_SETTINGS)} title="Reset values">
            Reset
          </button>
        </div>
        {!v3 && <Slider label="Speed" value={settings.speed} min={0.7} max={1.2} step={0.01} display={`${settings.speed.toFixed(2)}×`} ends={["Slower", "Faster"]} onChange={(speed) => onSettings({ speed })} />}
        {v3 ? (
          <Slider
            label="Stability"
            value={Math.round(settings.stability * 2) / 2}
            min={0}
            max={1}
            step={0.5}
            display={settings.stability < 0.25 ? "Creative" : settings.stability > 0.75 ? "Robust" : "Natural"}
            ends={["Creative", "Robust"]}
            onChange={(stability) => onSettings({ stability })}
          />
        ) : (
          <>
            <Slider label="Stability" value={settings.stability} min={0} max={1} step={0.01} display={`${Math.round(settings.stability * 100)} %`} ends={["More variable", "More stable"]} onChange={(stability) => onSettings({ stability })} />
            <Slider label="Similarity" value={settings.similarity} min={0} max={1} step={0.01} display={`${Math.round(settings.similarity * 100)} %`} ends={["Low", "High"]} onChange={(similarity) => onSettings({ similarity })} />
            <Slider label="Style exaggeration" value={settings.style} min={0} max={1} step={0.01} display={`${Math.round(settings.style * 100)} %`} ends={["None", "Exaggerated"]} onChange={(style) => onSettings({ style })} />
            <label className="cv-switch">
              <span>
                <span className="t">Speaker boost</span>
                <span className="cv-small">Closer to the original voice, a bit slower to generate.</span>
              </span>
              <input type="checkbox" checked={settings.speakerBoost} onChange={(e) => onSettings({ speakerBoost: e.target.checked })} />
            </label>
          </>
        )}
        {v3 && <span className="cv-small">Eleven v3 only offers these three stability steps.</span>}
      </div>
    </div>
  );
}

/** RealVoice (the CRM's audio effects): phone filter, up to three background noises, the room, the distance, the level.
 *  Nothing chosen = the clean voice (the marketing default). */
export function EffectsPanel({ options, value, onChange }: { options: NonNullable<CrmOptions["realvoice"]>; value: Effects; onChange: (e: Effects) => void }) {
  const one = (label: string, list: Choice[], cur: string | null, set: (v: string | null) => void) =>
    list.length ? (
      <div className="cv-fxrow">
        <span className="cv-lab">{label}</span>
        <Pick label={label} value={cur ?? ""} onChange={(v) => set(v || null)} options={[{ value: "", label: "None" }, ...list.map((c) => ({ value: c.id, label: c.label }))]} />
      </div>
    ) : null;
  const on = !!(value.filter || value.space || value.distance || value.noises.length);
  return (
    <div className="cv-box cv-fx" data-fx={on ? "on" : "off"}>
      <div className="cv-boxh">
        <span className="cv-lab">RealVoice effects</span>
        {on && (
          <button type="button" className="rs-btn quiet sm" onClick={() => onChange({ filter: null, noises: [], space: null, distance: null, level: "subtle" })}>
            Clean voice
          </button>
        )}
      </div>
      {one("Filter", options.filters, value.filter, (filter) => onChange({ ...value, filter }))}
      {one("Room", options.spaces, value.space, (space) => onChange({ ...value, space }))}
      {one("Distance", options.distances, value.distance, (distance) => onChange({ ...value, distance }))}
      {options.noises.length > 0 && (
        <div className="cv-fxrow">
          <span className="cv-lab">Background · up to {MAX_NOISES}</span>
          <div className="cv-tags">
            {options.noises.map((n) => {
              const sel = value.noises.includes(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  className={`cv-chip${sel ? " on" : ""}`}
                  aria-pressed={sel}
                  disabled={!sel && value.noises.length >= MAX_NOISES}
                  onClick={() => onChange({ ...value, noises: sel ? value.noises.filter((x) => x !== n.id) : [...value.noises, n.id] })}
                >
                  {n.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {on && (
        <div className="cv-fxrow">
          <span className="cv-lab">Level</span>
          <div className="ch-viewseg" role="radiogroup" aria-label="Level">
            {(["subtle", "medium"] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={value.level === l} onClick={() => onChange({ ...value, level: l })}>
                {l === "subtle" ? "Subtle" : "Medium"}
              </button>
            ))}
          </div>
        </div>
      )}
      {!on && <span className="cv-small">Off: the clean voice. Add a filter, a room or a background for a real-phone sound.</span>}
    </div>
  );
}

/** The CRM's default engine for this voice and line, read 400 ms after the last change (null until known). */
export function useLine(voiceId: string | null, text: string, language: string): LineAnswer | null {
  const [line, setLine] = useState<LineAnswer | null>(null);
  useEffect(() => {
    if (!voiceId) return;
    let on = true;
    const t = setTimeout(() => {
      const q = new URLSearchParams({ voice_id: voiceId, text: text.slice(0, 1000), ...(language ? { language } : {}) });
      void crmVoices<unknown>("GET", `/line?${q.toString()}`).then((r) => {
        if (on && r.ok) setLine(readLine(r.data));
      });
    }, 400);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [voiceId, text, language]);
  return voiceId ? line : null;
}
