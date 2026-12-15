"use client";

// TU3 (2026-12-15) — the Tutorials page (/tutorials; the slots and the link rules: src/lib/tutorials/videos.ts; the
// design he OK'd: docs/changes/2026-12-15-tutorials-tu3.md). The title row (Tutorials · "N of 9 recorded"), then a
// section per part of the app, a 16:9 slot per video:
// - recorded: a dark frame with a play button; a press puts the player there (Loom / YouTube embed, or our file in a
//   <video>), playing. The owners' "Change link" sits in its corner.
// - to record: the dashed "place to add" frame; the owners' "Add video link" opens the field in the frame (Save → POST
//   /api/tutorials, then the page's server data refreshed); everyone else reads "Not recorded yet".
// - later (the Claude connector): the dashed frame with a clock, no link.
// Under each frame: the tick (green = recorded, an empty box = to record), the title, the state word, one line.

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  embedOf, playingSrc, recordedOf, TUTORIAL_SECTIONS, TUTORIALS_COPY as C, type TutorialId, type TutorialSlot, type TutorialVideo, type TutorialVideos,
} from "@/lib/tutorials/videos";

type Props = { initial: TutorialVideos; readFailed: boolean; canEdit: boolean; storage: string };

export default function TutorialsPage({ initial, readFailed, canEdit, storage }: Props) {
  const router = useRouter();
  const [videos, setVideos] = useState<TutorialVideos>(initial);
  const [editing, setEditing] = useState<TutorialId | null>(null);
  const [playing, setPlaying] = useState<TutorialId | null>(null);
  const { done, total } = recordedOf(videos);

  const saved = (id: TutorialId, video: TutorialVideo) => {
    setVideos((v) => ({ ...v, [id]: video }));
    setEditing(null);
    if (playing === id) setPlaying(null);
    router.refresh(); // the next visit's server data (the router keeps a page a while)
  };

  return (
    <div className="tu-page" data-testid="tutorials-page">
      <div className="tu-title">
        <h1 className="t">{C.title}</h1>
        <span className="m tnum" data-tutorials-count>
          {C.count(done, total)}
        </span>
      </div>
      {readFailed && <p className="tu-note">{C.readFailed}</p>}
      <div className="tu-body">
        {TUTORIAL_SECTIONS.map((sec) => (
          <section key={sec.key} className="tu-sec" data-section={sec.key}>
            <h2 className="tu-h">{sec.label}</h2>
            <div className="tu-grid">
              {sec.slots.map((slot) => (
                <Slot
                  key={slot.id}
                  slot={slot}
                  video={videos[slot.id] ?? null}
                  storage={storage}
                  canEdit={canEdit}
                  editing={editing === slot.id}
                  playing={playing === slot.id}
                  onEdit={(on) => setEditing(on ? slot.id : null)}
                  onPlay={() => setPlaying(slot.id)}
                  onSaved={(v) => saved(slot.id, v)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Slot({ slot, video, storage, canEdit, editing, playing, onEdit, onPlay, onSaved }: {
  slot: TutorialSlot;
  video: TutorialVideo | null;
  storage: string;
  canEdit: boolean;
  editing: boolean;
  playing: boolean;
  onEdit: (on: boolean) => void;
  onPlay: () => void;
  onSaved: (v: TutorialVideo) => void;
}) {
  const embed = video ? embedOf(video.url, storage) : null;
  const state = slot.later ? "later" : embed ? "recorded" : "to-record";
  let frame;
  if (editing) frame = <LinkForm slot={slot} initial={video?.url ?? ""} onCancel={() => onEdit(false)} onSaved={onSaved} />;
  else if (slot.later) {
    frame = (
      <div className="tu-frame empty">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 2a10 10 0 1 1 0 20a10 10 0 1 1 0-20z M12 6v6l4 2" />
        </svg>
      </div>
    );
  } else if (embed && playing) {
    frame = (
      <div className="tu-frame on">
        {embed.kind === "frame" ? (
          <iframe src={playingSrc(embed)} title={slot.title} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        ) : (
          <video src={embed.src} controls autoPlay playsInline preload="auto" />
        )}
      </div>
    );
  } else if (embed) {
    frame = (
      <div className="tu-frame on">
        <button type="button" className="tu-play" aria-label={C.play(slot.title)} title={C.play(slot.title)} onClick={onPlay} data-play={slot.id}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M8 5.5v13l11-6.5z" />
          </svg>
        </button>
        {canEdit && (
          <button type="button" className="tu-change" onClick={() => onEdit(true)} data-change={slot.id}>
            {C.change}
          </button>
        )}
      </div>
    );
  } else {
    frame = (
      <div className="tu-frame empty">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z M16 13l5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
        </svg>
        {canEdit ? (
          <button type="button" className="tu-btn" onClick={() => onEdit(true)} data-add={slot.id}>
            {C.add}
          </button>
        ) : (
          <span className="tu-not">{C.notYet}</span>
        )}
      </div>
    );
  }
  return (
    <article className="tu-slot" data-slot={slot.id} data-state={state}>
      {frame}
      <div className="tu-line">
        {state === "recorded" ? (
          <span className="tu-tick on" aria-hidden>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
        ) : state === "to-record" ? (
          <span className="tu-tick" aria-hidden />
        ) : null}
        <h3 className="tu-name">{slot.title}</h3>
        <span className={`tu-state${state === "recorded" ? " on" : ""}`}>{state === "later" ? C.later : state === "recorded" ? C.recorded : C.toRecord}</span>
      </div>
      <p className="tu-sub">{slot.sub}</p>
    </article>
  );
}

function LinkForm({ slot, initial, onCancel, onSaved }: { slot: TutorialSlot; initial: string; onCancel: () => void; onSaved: (v: TutorialVideo) => void }) {
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = `tu-link-${slot.id}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^https:\/\//i.test(url.trim())) return setError(C.badLink); // the server checks the rest (embedOf)
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/tutorials", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: slot.id, url: url.trim() }) });
      const a = (await r.json().catch(() => ({}))) as { video?: TutorialVideo; error?: string };
      if (!r.ok || !a.video) setError(a.error ?? C.badLink);
      else onSaved(a.video);
    } catch {
      setError(C.badLink);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="tu-frame empty form" onSubmit={submit} noValidate data-link-form={slot.id}>
      <div className="tu-form">
        <label htmlFor={fieldId}>{C.field}</label>
        <input
          id={fieldId}
          type="url"
          inputMode="url"
          autoFocus
          autoComplete="off"
          placeholder={C.fieldHint}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onCancel();
          }}
        />
        {error && <p className="tu-err">{error}</p>}
        <div className="tu-acts">
          <button type="button" className="tu-btn" onClick={onCancel} disabled={busy}>
            {C.cancel}
          </button>
          <button type="submit" className="tu-btn main" disabled={busy || !url.trim()}>
            {busy ? C.saving : C.save}
          </button>
        </div>
      </div>
    </form>
  );
}
