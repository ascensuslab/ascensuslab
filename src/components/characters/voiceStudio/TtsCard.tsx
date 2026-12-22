"use client";

// CV1 (2026-12-20): "Text to speech" — the CRM marketing studio's generator in Lab. Her voice (model › voice), the text
// (v3 tags when the engine reads them), the engine: Auto = the CRM's default for this voice and line (…/line, marked
// "Default" in the grid), or set by hand ("Use default" goes back); language, sliders, RealVoice effects; Generate →
// POST …/tts. The result plays here and lands in the shared history.
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  EFFECTS_NONE,
  defaultVoiceOf,
  downloadName,
  engineInUse,
  engineNote,
  readRow,
  settingsBody,
  tagsAllowed,
  type CrmModel,
  type CrmOptions,
  type Effects,
  type EngineChoice,
  type HistoryRow,
  type VoiceSettings,
} from "@/lib/crmVoices/model";
import { CLIENT_TIMEOUTS, crmVoices, saveAudio } from "./crmClient";
import { ClipPlayer, EffectsPanel, Pick, SettingsPanel, TagChips, insertTagAt, useLine } from "./parts";
import type { NoteReuse } from "./VoiceNoteCard";

export default function TtsCard({ models, options, reuse, onCreated }: { models: readonly CrmModel[]; options: CrmOptions; reuse: NoteReuse | null; onCreated: (r: HistoryRow) => void }) {
  const first = models[0] ?? null;
  const [key, setKey] = useState(() => (first ? `${first.model}::${defaultVoiceOf(first)?.voice_id ?? ""}` : ""));
  const [text, setText] = useState("");
  const [choice, setChoice] = useState<EngineChoice>("auto");
  const [language, setLanguage] = useState("");
  const [vs, setVs] = useState<VoiceSettings>(DEFAULT_SETTINGS);
  const [fx, setFx] = useState<Effects>(EFFECTS_NONE);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HistoryRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reused, setReused] = useState(false);
  const area = useRef<HTMLTextAreaElement | null>(null);

  const [modelName, voiceId] = key.split("::");
  const m = models.find((x) => x.model === modelName) ?? first;
  const voice = m?.voices.find((v) => v.voice_id === voiceId) ?? defaultVoiceOf(m);
  const line = useLine(voice?.voice_id ?? null, text, language);
  const inUse = engineInUse(choice, line?.engine ?? null);
  const note = engineNote(choice, line, voice?.voice_name ?? modelName);
  const max = options.limits.tts_chars;
  const opts = models.flatMap((x) => x.voices.map((v) => ({ value: `${x.model}::${v.voice_id}`, label: models.length > 1 ? `${x.model} — ${v.voice_name}` : v.voice_name })));

  useEffect(() => {
    if (!reuse) return;
    queueMicrotask(() => {
      const mm = models.find((x) => x.model.toLowerCase() === reuse.model.toLowerCase());
      if (mm) setKey(`${mm.model}::${mm.voices.some((v) => v.voice_id === reuse.voiceId) ? reuse.voiceId : (defaultVoiceOf(mm)?.voice_id ?? "")}`);
      setChoice(reuse.engine);
      setLanguage(reuse.language);
      setVs(reuse.voice);
      setFx(reuse.effects);
      setText("");
      setResult(null);
      setReused(true);
      requestAnimationFrame(() => area.current?.focus());
    });
  }, [reuse?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps -- the nonce stands for the reuse

  async function generate() {
    if (!m || !voice || !text.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await crmVoices<{ item?: unknown; notice?: { text?: string } | null; realvoice_failed?: boolean }>(
      "POST",
      "/tts",
      { model: m.model, voice_id: voice.voice_id, voice_name: voice.voice_name, text, ...settingsBody(vs, choice, language, fx) },
      CLIENT_TIMEOUTS.generate,
    );
    setBusy(false);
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
    if (res.data.realvoice_failed) setNotice("The realistic render didn't work this time: the line was kept with the clean voice. Try again.");
  }

  return (
    <section className="cv-card cv-tts" data-card="tts">
      <div className="cv-cardh">
        <div className="cv-titles">
          <span className="t">Text to speech</span>
        </div>
      </div>
      {reused && <p className="cv-info">Same settings as that generation: voice, engine, language, sliders and effects. Type the new text.</p>}
      <Pick
        label="Voice"
        className="cv-voicepick"
        value={key}
        onChange={(v) => {
          setKey(v);
          setChoice("auto");
        }}
        options={opts}
      />
      <div className="cv-textbox">
        <textarea ref={area} className="cv-text" value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={max} placeholder="Text to say…" />
        {tagsAllowed(inUse, options.tag_engines) ? <TagChips tags={options.v3_tags} onTag={(t) => insertTagAt(area.current, text, t, setText)} /> : <span className="cv-small">Effects like [whispers] or [laughs] need the v4 or v3 engine.</span>}
        <span className="cv-small cv-right tnum">
          {text.length.toLocaleString("en-US")} / {max.toLocaleString("en-US")} · ≈ {text.length.toLocaleString("en-US")} credits
        </span>
      </div>
      <SettingsPanel
        choice={choice}
        inUse={inUse}
        defaultEngine={line?.engine ?? null}
        onChoice={setChoice}
        note={
          note.byHand ? (
            <span>
              {note.byHand}{" "}
              <button type="button" className="cv-link" onClick={() => setChoice("auto")}>
                Use default
              </button>
            </span>
          ) : (
            <span>{note.auto}</span>
          )
        }
        language={language}
        onLanguage={setLanguage}
        languages={options.languages}
        settings={vs}
        onSettings={(p) => setVs((s) => ({ ...s, ...p }))}
      />
      {options.realvoice && <EffectsPanel options={options.realvoice} value={fx} onChange={setFx} />}
      <button type="button" className="rs-btn sm block" disabled={!voice || !text.trim() || busy} onClick={() => void generate()} data-generate="tts">
        {busy ? "Generating…" : "Generate"}
      </button>
      {notice && <p className="cv-warn">{notice}</p>}
      {error && (
        <p className="cv-bad" role="alert">
          {error}
        </p>
      )}
      {result && <ClipPlayer key={result.id} src={result.url} label={result.text} autoPlay onDownload={() => void saveAudio(result.url, downloadName(result))} />}
    </section>
  );
}
