"use client";

// CV1 (2026-12-20): "Voice note" — the CRM's VoiceNoteStudio (purpose "marketing") in Lab. The person records the line
// their way (WAV 16 kHz mono in the browser), the CRM transcribes it word for word with v3 tags (POST …/transcribe), they
// touch it up, and her voice says it (POST …/voice-note). Engine Auto by default (the CRM's line rule, read through
// …/line), v4 / v3 / Multilingual by hand. Or "type it instead". The result lands in the shared history at once.
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  EFFECTS_NONE,
  defaultVoiceOf,
  downloadName,
  engineInUse,
  engineName,
  engineNote,
  enginePill,
  readRow,
  settingsBody,
  type CrmModel,
  type CrmOptions,
  type Effects,
  type EngineChoice,
  type HistoryRow,
  type VoiceSettings,
} from "@/lib/crmVoices/model";
import { CLIENT_TIMEOUTS, blobBase64, crmVoices, encodeWav, saveAudio } from "./crmClient";
import { ClipPlayer, EffectsPanel, Pick, SettingsPanel, TagChips, insertTagAt, useLine } from "./parts";

export type NoteReuse = { nonce: number; model: string; voiceId: string | null; engine: EngineChoice; language: string; voice: VoiceSettings; effects: Effects };
type Phase = "idle" | "recording" | "transcribing" | "ready" | "speaking";
type Capture = { ctx: AudioContext; node: ScriptProcessorNode; src: MediaStreamAudioSourceNode; stream: MediaStream; chunks: Float32Array[]; timer: number };

export default function VoiceNoteCard({ models, options, reuse, onCreated }: { models: readonly CrmModel[]; options: CrmOptions; reuse: NoteReuse | null; onCreated: (r: HistoryRow) => void }) {
  const [model, setModel] = useState(models[0]?.model ?? "");
  const [voiceId, setVoiceId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [text, setText] = useState("");
  const [transcript, setTranscript] = useState("");
  const [recordedLang, setRecordedLang] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [choice, setChoice] = useState<EngineChoice>("auto");
  const [language, setLanguage] = useState("");
  const [vs, setVs] = useState<VoiceSettings>(DEFAULT_SETTINGS);
  const [fx, setFx] = useState<Effects>(EFFECTS_NONE);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [result, setResult] = useState<HistoryRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reused, setReused] = useState(false);
  const rec = useRef<Capture | null>(null);
  const area = useRef<HTMLTextAreaElement | null>(null);

  const m = models.find((x) => x.model === model) ?? models[0] ?? null;
  const voice = m?.voices.find((v) => v.voice_id === voiceId) ?? defaultVoiceOf(m);
  const line = useLine(voice?.voice_id ?? null, text, language || recordedLang || "");
  const inUse = engineInUse(choice, line?.engine ?? null);
  const note = engineNote(choice, line, voice?.voice_name ?? model);
  const maxChars = options.limits.voice_note_chars;
  const maxSeconds = options.limits.recording_seconds;

  // "Reuse" from the history: model, voice, engine, language, sliders, effects — the new sentence is said or typed
  useEffect(() => {
    if (!reuse) return;
    queueMicrotask(() => {
      if (models.some((x) => x.model.toLowerCase() === reuse.model.toLowerCase())) setModel(models.find((x) => x.model.toLowerCase() === reuse.model.toLowerCase())!.model);
      setVoiceId(reuse.voiceId);
      setChoice(reuse.engine);
      setLanguage(reuse.language);
      setVs(reuse.voice);
      setFx(reuse.effects);
      setText("");
      setResult(null);
      setReused(true);
      setPhase("ready");
      requestAnimationFrame(() => area.current?.focus());
    });
  }, [reuse?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps -- the nonce stands for the reuse

  const stopCapture = (r: Capture) => {
    window.clearInterval(r.timer);
    try {
      r.node.disconnect();
      r.src.disconnect();
    } catch {
      // already disconnected
    }
    r.stream.getTracks().forEach((t) => t.stop());
    void r.ctx.close().catch(() => {});
  };
  useEffect(() => () => {
    if (rec.current) stopCapture(rec.current);
  }, []);

  async function start() {
    setError(null);
    setResult(null);
    setNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(4096, 1, 1);
      const chunks: Float32Array[] = [];
      node.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(d));
        let peak = 0;
        for (let i = 0; i < d.length; i += 64) peak = Math.max(peak, Math.abs(d[i]));
        setLevel(peak);
      };
      src.connect(node);
      node.connect(ctx.destination);
      const began = Date.now();
      const timer = window.setInterval(() => {
        const s = Math.floor((Date.now() - began) / 1000);
        setSeconds(s);
        if (s >= maxSeconds) void stop();
      }, 250);
      rec.current = { ctx, node, src, stream, chunks, timer };
      setSeconds(0);
      setPhase("recording");
    } catch {
      setError("Microphone unavailable — allow it in your browser, then try again.");
    }
  }

  async function stop() {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    stopCapture(r);
    setLevel(0);
    const wav = encodeWav(r.chunks, r.ctx.sampleRate);
    setPhase("transcribing");
    const res = await crmVoices<{ tagged?: string; transcript?: string; language?: string }>("POST", "/transcribe", { audio: await blobBase64(wav) }, CLIENT_TIMEOUTS.transcribe);
    if (!res.ok) {
      setError(res.error);
      setPhase("idle");
      return;
    }
    setText(String(res.data.tagged ?? ""));
    setTranscript(String(res.data.transcript ?? ""));
    setRecordedLang(typeof res.data.language === "string" && res.data.language ? res.data.language : null);
    setPhase("ready");
  }

  async function speak() {
    if (!m || !text.trim()) return;
    setError(null);
    setNotice(null);
    setPhase("speaking");
    const res = await crmVoices<{ item?: unknown; notice?: { text?: string } | null; realvoice_failed?: boolean }>(
      "POST",
      "/voice-note",
      {
        model: m.model,
        text,
        ...(voice ? { voice_id: voice.voice_id } : {}),
        ...(transcript ? { transcript } : {}),
        ...(recordedLang ? { line_language: recordedLang } : {}),
        ...settingsBody(vs, choice, language, fx),
      },
      CLIENT_TIMEOUTS.generate,
    );
    setPhase("ready");
    if (!res.ok) {
      setError(res.status === 429 ? `${res.error} (the daily limit is ${options.limits.per_member_per_day} per person, CRM and Lab together)` : res.error);
      return;
    }
    const row = readRow(res.data.item);
    if (row) {
      setResult(row);
      onCreated(row);
    }
    if (res.data.notice?.text) setNotice(res.data.notice.text);
    if (res.data.realvoice_failed) setNotice("The realistic render didn't work this time: the voice note was kept with the clean voice. Try again.");
  }

  const reset = () => {
    setText("");
    setTranscript("");
    setRecordedLang(null);
    setResult(null);
    setError(null);
    setNotice(null);
    setReused(false);
    setPhase("idle");
  };

  const recording = phase === "recording";
  const pill = enginePill(choice, line);
  const ready = phase === "ready" || phase === "speaking";
  return (
    <section className="cv-card cv-notecard" data-card="voice-note" data-phase={phase}>
      <div className="cv-cardh">
        <div className="cv-titles">
          <span className="t">Voice note</span>
          <span className="s">Say it your way — it&apos;s rewritten word for word with your tone, then spoken by the model&apos;s voice.</span>
        </div>
        <div className="cv-cardtools">
          <button type="button" className="cv-pill" data-engine-pill="" title={note.byHand ? `${note.byHand} ${note.auto}` : note.auto} onClick={() => ready && setSettingsOpen((o) => !o)} aria-expanded={ready ? settingsOpen : undefined} disabled={!ready}>
            {pill}
          </button>
          {models.length > 1 && (
            <Pick
              label="Model"
              value={model}
              onChange={(v) => {
                setModel(v);
                setVoiceId(null);
                setChoice("auto");
              }}
              options={models.map((x) => ({ value: x.model, label: x.model }))}
            />
          )}
          {m && m.voices.length > 1 && (
            <Pick label="Voice" value={voice?.voice_id ?? ""} onChange={(v) => setVoiceId(v)} options={m.voices.map((v) => ({ value: v.voice_id, label: v.tags.length ? `${v.voice_name} — ${v.tags.join(" · ")}` : v.voice_name }))} />
          )}
        </div>
      </div>

      <div className="cv-rec">
        <button
          type="button"
          className={`cv-recbtn${recording ? " on" : ""}`}
          style={recording ? { boxShadow: `0 0 0 ${4 + Math.round(level * 26)}px color-mix(in oklch, var(--bad) 18%, transparent)` } : undefined}
          disabled={phase === "transcribing" || phase === "speaking"}
          onClick={() => (recording ? void stop() : void start())}
          aria-label={recording ? "Stop" : "Record"}
          title={recording ? "Stop" : "Record"}
          data-record=""
        >
          {recording ? (
            <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="5" y="5" width="14" height="14" rx="3.5" />
            </svg>
          ) : (
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5" />
            </svg>
          )}
        </button>
        <span className="cv-small">
          {recording
            ? `Recording · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} / ${Math.floor(maxSeconds / 60)}:${String(maxSeconds % 60).padStart(2, "0")} — tap to stop`
            : phase === "transcribing"
              ? "Listening to your tone…"
              : phase === "idle"
                ? "Tap to record"
                : "Tap to record again"}
        </span>
        {phase === "idle" && (
          <button
            type="button"
            className="cv-link"
            onClick={() => {
              setText("");
              setTranscript("");
              setRecordedLang(null);
              setPhase("ready");
              requestAnimationFrame(() => area.current?.focus());
            }}
          >
            or type it instead
          </button>
        )}
      </div>

      {ready && (
        <div className="cv-stack">
          <div className="cv-textbox">
            <textarea ref={area} className="cv-text" value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={maxChars} placeholder="What should she say?" />
            <TagChips tags={options.v3_tags} onTag={(t) => insertTagAt(area.current, text, t, setText)} />
          </div>
          <div className="cv-small cv-count">
            <span className="tnum">
              {text.length} / {maxChars} · ≈ {text.length} credits
            </span>
            {transcript && <span className="cv-said">· you said : « {transcript} »</span>}
          </div>
          {options.realvoice && <EffectsPanel options={options.realvoice} value={fx} onChange={setFx} />}
          <div className="cv-actions">
            <button type="button" className="rs-btn sm" disabled={phase === "speaking" || !text.trim()} onClick={() => void speak()} data-generate="voice-note">
              {phase === "speaking" ? "Generating…" : "Generate in her voice"}
            </button>
            <button type="button" className="rs-btn quiet sm" onClick={reset}>
              Start over
            </button>
            <button type="button" className="rs-btn ghost sm" onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen}>
              Settings{choice !== "auto" || language || JSON.stringify(vs) !== JSON.stringify(DEFAULT_SETTINGS) ? " ·" : ""}
            </button>
          </div>
          {settingsOpen && (
            <SettingsPanel
              choice={choice}
              inUse={inUse}
              defaultEngine={line?.engine ?? null}
              onChoice={setChoice}
              note={
                <>
                  <span>{note.auto}</span>
                  {note.byHand && (
                    <span className="cv-byhand">
                      {`Set by hand for ${voice?.voice_name ?? model} (${model}): ${engineName(choice)}.`}{" "}
                      <button type="button" className="cv-link" onClick={() => setChoice("auto")}>
                        Back to Auto
                      </button>
                    </span>
                  )}
                </>
              }
              language={language}
              onLanguage={setLanguage}
              languages={options.languages}
              settings={vs}
              onSettings={(p) => setVs((s) => ({ ...s, ...p }))}
            />
          )}
        </div>
      )}

      {result && <ClipPlayer key={result.id} src={result.url} label={result.text} autoPlay onDownload={() => void saveAudio(result.url, downloadName(result))} />}
      {reused && <p className="cv-info">Same settings as that voice note: model, voice, engine, language, sliders and effects. Say or type the new sentence.</p>}
      {notice && <p className="cv-warn">{notice}</p>}
      {error && (
        <p className="cv-bad" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
