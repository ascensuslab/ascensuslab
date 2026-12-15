"use client";

// TU3 / TU3b (2026-12-15) — the Tutorials page (/tutorials; the list and the link rules: src/lib/tutorials/videos.ts;
// docs/changes/2026-12-15-tutorials-tu3.md). The title row (Tutorials · "N of M recorded"), then a section per part of
// the app, a 16:9 tile per tutorial:
// - with a video: a dark frame (our file's still when there is one) and a play button; a press puts the player there,
//   playing (Loom / YouTube embed, or our file in a <video>). The owners' "Edit" sits in its corner.
// - without: the dashed "place to add" frame; the owners' "Add video" opens the dialog; everyone else reads "Not
//   recorded yet". Later's (the Claude connector) shows a clock.
// - the owners also get an "Add tutorial" tile at the end of each section.
// Under each frame: the tick (green = recorded, an empty box = to record), the title, the state word, one line.
// The dialog: Title · One line · Section · Video (a link, or Upload a video → our storage, uploadClient.ts), Save /
// Remove (the row hidden; its file stays). Each answer carries the whole list; the page's server data is refreshed.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { confirm } from "@/components/ui/Dialog";
import { posterUrlOf } from "@/lib/poster";
import { uploadFile } from "@/lib/uploadClient";
import {
  embedOf, playingSrc, recordedOf, sectionsOf, TUTORIAL_LIMITS, TUTORIAL_SECTIONS, TUTORIALS_COPY as C, type Tutorial, type TutorialSectionKey,
} from "@/lib/tutorials/videos";

type Props = { initial: Tutorial[]; readFailed: boolean; canEdit: boolean; storage: string };
type Editing = { tutorial: Tutorial | null; section: TutorialSectionKey };

export default function TutorialsPage({ initial, readFailed, canEdit, storage }: Props) {
  const router = useRouter();
  const [list, setList] = useState<Tutorial[]>(initial);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const { done, total } = recordedOf(list);

  const changed = (next: Tutorial[]) => {
    setList(next);
    setEditing(null);
    setPlaying(null);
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
        {sectionsOf(list).map((sec) =>
          !sec.items.length && !canEdit ? null : (
            <section key={sec.key} className="tu-sec" data-section={sec.key}>
              <h2 className="tu-h">{sec.label}</h2>
              <div className="tu-grid">
                {sec.items.map((t) => (
                  <Tile
                    key={t.id}
                    t={t}
                    storage={storage}
                    canEdit={canEdit}
                    playing={playing === t.id}
                    onEdit={() => setEditing({ tutorial: t, section: t.section })}
                    onPlay={() => setPlaying(t.id)}
                  />
                ))}
                {canEdit && (
                  <article className="tu-slot" data-add-tutorial={sec.key}>
                    <button type="button" className="tu-frame empty tu-new" onClick={() => setEditing({ tutorial: null, section: sec.key })}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                        <path d="M12 5v14 M5 12h14" />
                      </svg>
                      {C.addTutorial}
                    </button>
                  </article>
                )}
              </div>
            </section>
          ),
        )}
      </div>
      {editing && <TutorialDialog editing={editing} storage={storage} onClose={() => setEditing(null)} onChanged={changed} />}
    </div>
  );
}

function Tile({ t, storage, canEdit, playing, onEdit, onPlay }: {
  t: Tutorial;
  storage: string;
  canEdit: boolean;
  playing: boolean;
  onEdit: () => void;
  onPlay: () => void;
}) {
  const embed = t.url ? embedOf(t.url, storage) : null;
  const state = embed ? "recorded" : t.section === "later" ? "later" : "to-record";
  const [still, setStill] = useState(true);
  const poster = embed?.kind === "file" && still ? posterUrlOf(embed.src) : null;
  let frame;
  if (embed && playing) {
    frame = (
      <div className="tu-frame on">
        {embed.kind === "frame" ? (
          <iframe src={playingSrc(embed)} title={t.title} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        ) : (
          <video src={embed.src} controls autoPlay playsInline preload="auto" />
        )}
      </div>
    );
  } else if (embed) {
    frame = (
      <div className="tu-frame on">
        {/* eslint-disable-next-line @next/next/no-img-element -- our own still, shown as stored */}
        {poster && <img className="tu-still" src={poster} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setStill(false)} />}
        <button type="button" className="tu-play" aria-label={C.play(t.title)} title={C.play(t.title)} onClick={onPlay} data-play={t.id}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M8 5.5v13l11-6.5z" />
          </svg>
        </button>
        {canEdit && (
          <button type="button" className="tu-change" onClick={onEdit} data-edit={t.id}>
            {C.edit}
          </button>
        )}
      </div>
    );
  } else {
    frame = (
      <div className="tu-frame empty">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path
            d={
              state === "later"
                ? "M12 2a10 10 0 1 1 0 20a10 10 0 1 1 0-20z M12 6v6l4 2"
                : "M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z M16 13l5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"
            }
          />
        </svg>
        {canEdit ? (
          <button type="button" className="tu-btn" onClick={onEdit} data-add={t.id}>
            {C.addVideo}
          </button>
        ) : state === "to-record" ? (
          <span className="tu-not">{C.notYet}</span>
        ) : null}
      </div>
    );
  }
  return (
    <article className="tu-slot" data-slot={t.id} data-state={state}>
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
        <h3 className="tu-name">{t.title}</h3>
        <span className={`tu-state${state === "recorded" ? " on" : ""}`}>{state === "later" ? C.later : state === "recorded" ? C.recorded : C.toRecord}</span>
      </div>
      {t.sub && <p className="tu-sub">{t.sub}</p>}
    </article>
  );
}

function TutorialDialog({ editing, storage, onClose, onChanged }: { editing: Editing; storage: string; onClose: () => void; onChanged: (list: Tutorial[]) => void }) {
  const t = editing.tutorial;
  const [title, setTitle] = useState(t?.title ?? "");
  const [sub, setSub] = useState(t?.sub ?? "");
  const [section, setSection] = useState<TutorialSectionKey>(t?.section ?? editing.section);
  const [url, setUrl] = useState(t?.url ?? "");
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<number | "done" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploading = typeof upload === "number";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy && !uploading) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, uploading, onClose]);

  const send = async (r: Promise<Response>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await r;
      const a = (await res.json().catch(() => ({}))) as { tutorials?: Tutorial[]; error?: string };
      if (!res.ok || !a.tutorials) setError(a.error ?? C.notSaved);
      else onChanged(a.tutorials);
    } catch {
      setError(C.notSaved);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || uploading) return;
    if (!title.trim()) return setError(C.needTitle);
    const link = url.trim();
    if (link && !embedOf(link, storage)) return setError(C.badLink);
    void send(fetch("/api/tutorials", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: t?.id, title, sub, section, url: link || null }) }));
  };

  const remove = async () => {
    if (!t || busy) return;
    if (!(await confirm({ title: C.removeAsk(t.title), body: C.removeBody, confirmLabel: C.remove }))) return;
    void send(fetch(`/api/tutorials?id=${encodeURIComponent(t.id)}`, { method: "DELETE" }));
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUpload(0);
    try {
      const at = await uploadFile(file, { onProgress: (f) => setUpload(Math.round(f * 100)), library: false });
      setUrl(at);
      setUpload("done");
    } catch {
      setUpload(null);
      setError(C.uploadFailed);
    }
  };

  return (
    <div className="rs-modal-ov" onClick={() => !busy && !uploading && onClose()}>
      <form className="rs-dialog tu-dlg" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate data-tutorial-dialog={t?.id ?? "new"}>
        <h3>{t ? C.editTitle : C.newTitle}</h3>
        <label className="tu-field">
          <span>{C.fieldTitle}</span>
          <input value={title} maxLength={TUTORIAL_LIMITS.title} autoFocus onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="tu-field">
          <span>{C.fieldSub}</span>
          <input value={sub} maxLength={TUTORIAL_LIMITS.sub} placeholder={C.fieldSubHint} onChange={(e) => setSub(e.target.value)} />
        </label>
        <label className="tu-field">
          <span>{C.fieldSection}</span>
          <select value={section} onChange={(e) => setSection(e.target.value as TutorialSectionKey)}>
            {TUTORIAL_SECTIONS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <div className="tu-field">
          <label htmlFor="tu-video">{C.fieldVideo}</label>
          <input
            id="tu-video"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder={C.fieldVideoHint}
            value={url}
            disabled={uploading}
            onChange={(e) => {
              setUrl(e.target.value);
              setUpload(null);
              setError(null);
            }}
          />
          <div className="tu-up">
            <button type="button" className="tu-btn" disabled={uploading || busy} onClick={() => fileRef.current?.click()} data-upload>
              {uploading ? C.uploading(upload) : C.upload}
            </button>
            {upload === "done" && <span className="tu-ok">{C.uploaded}</span>}
            <input
              ref={fileRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
              hidden
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>
        {error && <p className="tu-err">{error}</p>}
        <div className="tu-acts">
          {t && (
            <button type="button" className="tu-btn danger" onClick={() => void remove()} disabled={busy || uploading} data-remove>
              {C.remove}
            </button>
          )}
          <span className="tu-sp" />
          <button type="button" className="tu-btn" onClick={onClose} disabled={busy || uploading}>
            {C.cancel}
          </button>
          <button type="submit" className="tu-btn main" disabled={busy || uploading || !title.trim()}>
            {busy ? C.saving : C.save}
          </button>
        </div>
      </form>
    </div>
  );
}
