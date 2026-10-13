"use client";

// The composer's attachments + the conversation menu (Hairline A3 follow-up, Daniel 2026-10-13: "I just need the
// attachment functionality" · "there should be a way to compact or start a new conversation too"; docs/AGENT.md
// "Attachments and sight", "Conversations"):
//   - useAttachments: the files the owner adds (the + button's picker, a drop on the composer, a pasted picture) —
//     checked (≤ 4, pictures jpg / png / webp ≤ 25 MB, videos mp4 / mov / webm ≤ 500 MB; the refusals in words), each
//     uploaded at once to OUR storage (uploadClient's direct-to-R2 PUT, scope "agent" → uploads/{user}/agent/; a video
//     gets its poster beside it there), a video measured (its length) from the file itself. Send waits for the uploads.
//   - AttachChips: the chips above the field (phone package CHANGES §2 "Chip": 56 tall, the 48 px thumb at its shape,
//     title / sub / origin, × "Remove {title}"); "Uploading" while the PUT runs (no spinner, no percentage).
//   - UserAttachments: the owner's files in his turn — stills 56 px tall, a click opens the file in a new tab.
//   - ConversationMenu: ⋯ → New conversation · Compact now · Conversations (newest first, "current" marked).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/agent/parts";
import { PopoverMenu } from "@/components/shell/Sheet";
import { uploadFile } from "@/lib/uploadClient";
import { thumbUrl } from "@/lib/thumb";
import { ATTACH_ACCEPT, ATTACH_WORDS, checkFiles, fmtClock, thumbOf, type Attachment, type AttachmentKind } from "@/lib/agent/attachments";
import { AGENT_COPY } from "@/lib/agent/copy";
import type { ThreadItem } from "@/lib/agent/client";

export type Pending = {
  key: string;
  name: string;
  kind: AttachmentKind;
  bytes: number;
  seconds?: number;
  /** the file's own blob URL (the chip's thumb before the upload is done) */
  preview: string;
  /** set once the file is on our storage */
  url?: string;
  failed?: boolean;
  origin: keyof typeof ATTACH_WORDS.origin;
};

const mb = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** a video file's length from its own metadata (a detached <video>; 0 when it cannot be read) */
function measure(blobUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const done = (s: number) => {
      v.removeAttribute("src");
      resolve(Number.isFinite(s) && s > 0 ? s : 0);
    };
    v.muted = true;
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    v.src = blobUrl;
  });
}

export function useAttachments() {
  const [atts, setAtts] = useState<Pending[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const live = useRef(atts);
  useEffect(() => {
    live.current = atts;
  });
  useEffect(() => () => live.current.forEach((a) => URL.revokeObjectURL(a.preview)), []);
  const patch = (key: string, p: Partial<Pending>) => setAtts((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const add = useCallback((files: File[], origin: Pending["origin"]) => {
    if (!files.length) return;
    const { take, refused } = checkFiles(files, live.current.length);
    setNote(refused.length ? refused.join(" ") : null);
    for (const { file, kind } of take) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const preview = URL.createObjectURL(file);
      const p: Pending = { key, name: file.name || (kind === "image" ? "pasted picture.png" : "clip.mp4"), kind, bytes: file.size, preview, origin };
      setAtts((xs) => [...xs, p]);
      if (kind === "video") void measure(preview).then((s) => s && patch(key, { seconds: Math.round(s * 100) / 100 }));
      uploadFile(file, { scope: { kind: "agent" } })
        .then((url) => patch(key, { url }))
        .catch(() => {
          patch(key, { failed: true });
          setNote(ATTACH_WORDS.uploadFailed(p.name));
        });
    }
  }, []);
  const remove = useCallback((key: string) => {
    setAtts((xs) => {
      const gone = xs.find((x) => x.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return xs.filter((x) => x.key !== key);
    });
    setNote(null);
  }, []);
  /** the message's attachments, or null while one is still uploading / failed (Send waits) */
  const ready = (): Attachment[] | null =>
    atts.some((a) => !a.url || a.failed)
      ? null
      : atts.map((a) => ({ url: a.url!, kind: a.kind, name: a.name, bytes: a.bytes, ...(a.seconds ? { seconds: a.seconds } : {}) }));
  const clear = useCallback(() => {
    setAtts((xs) => {
      xs.forEach((a) => URL.revokeObjectURL(a.preview));
      return [];
    });
    setNote(null);
  }, []);
  return { atts, note, add, remove, ready, clear, uploading: atts.some((a) => !a.url && !a.failed) };
}

/** the chips row above the field */
export function AttachChips({ atts, note, onRemove }: { atts: readonly Pending[]; note: string | null; onRemove: (key: string) => void }) {
  if (!atts.length && !note) return null;
  return (
    <div className="ag-atts" data-attachments>
      {atts.map((a) => (
        <div key={a.key} className={`ag-att${a.failed ? " failed" : ""}`} data-att={a.kind} data-ready={a.url ? "1" : undefined}>
          <span className="th">
            {/* no <video> at rest (docs/INSTANT.md): a clip shows its poster once it is on our storage (the upload puts the
                still beside it), a plain tile with ▶ until then; a picture its own file */}
            {a.kind === "video" ? (
              a.url ? <img src={thumbOf({ url: a.url, kind: "video" })} alt="" /> : <span className="ph">{Icon.play(10)}</span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.preview} alt="" />
            )}
          </span>
          <span className="tx">
            <b>{a.name}</b>
            <span className="s">{a.failed ? ATTACH_WORDS.uploadFailed(a.name) : !a.url ? ATTACH_WORDS.uploading : a.kind === "video" ? `Video${a.seconds ? ` · ${fmtClock(a.seconds)}` : ""} · ${mb(a.bytes)}` : `Picture · ${mb(a.bytes)}`}</span>
            <span className="o">{ATTACH_WORDS.origin[a.origin]}</span>
          </span>
          <button type="button" className="x" aria-label={ATTACH_WORDS.remove(a.name)} onClick={() => onRemove(a.key)}>{Icon.cross(11, 2.6)}</button>
        </div>
      ))}
      {note && <p className="ag-attnote ag-red" data-attnote>{note}</p>}
    </div>
  );
}

/** the hidden file picker the + button opens */
export function FilePicker({ inputRef, onFiles }: { inputRef: React.RefObject<HTMLInputElement | null>; onFiles: (f: File[]) => void }) {
  return (
    <input ref={inputRef} type="file" accept={ATTACH_ACCEPT} multiple hidden data-file-input
      onChange={(e) => {
        onFiles(Array.from(e.target.files ?? []));
        e.target.value = "";
      }} />
  );
}

/** the owner's files in his turn: stills 56 px tall; a click opens the file in a new tab */
export function UserAttachments({ atts }: { atts: readonly Attachment[] }) {
  if (!atts.length) return null;
  return (
    <div className="ag-uatts" data-user-attachments>
      {atts.map((a, i) => (
        <a key={i} href={a.url} target="_blank" rel="noreferrer" title={a.name} data-uatt={a.kind}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(thumbOf(a), 200)} alt={a.name} loading="lazy" />
          {a.kind === "video" && <span className="pl">{Icon.play(9)}</span>}
        </a>
      ))}
    </div>
  );
}

const dayWord = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
};

/** ⋯ → New conversation · Compact now · Conversations */
export function ConversationMenu({ phone, busy, empty, onNew, onCompact, list, onOpen }: {
  phone: boolean;
  busy: boolean;
  empty: boolean;
  onNew: () => void;
  onCompact: () => void;
  list: () => Promise<ThreadItem[]>;
  onOpen: (id: string) => void;
}) {
  const [at, setAt] = useState<DOMRect | null>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ThreadItem[] | null>(null);
  const close = useCallback(() => {
    setOpen(false);
    setAt(null);
  }, []);
  useEffect(() => {
    if (!open) return;
    let off = false;
    void list().then((xs) => !off && setItems(xs), () => !off && setItems([]));
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => {
      off = true;
      window.removeEventListener("keydown", k);
    };
  }, [open, list, close]);
  const body = (
    <div className="ag-conv" data-conversation-menu>
      <button type="button" disabled={busy} onClick={() => { close(); onNew(); }} data-new>{AGENT_COPY.newConversation}</button>
      <button type="button" disabled={busy || empty} onClick={() => { close(); onCompact(); }} data-compact>{AGENT_COPY.compactNow}</button>
      <div className="lbl">{AGENT_COPY.conversations}</div>
      <div className="list">
        {(items ?? []).map((t) => (
          <button key={t.id} type="button" className={t.current ? "on" : undefined} disabled={busy || t.current} data-thread={t.id}
            onClick={() => { close(); onOpen(t.id); }}>
            <span className="tt">{t.title || AGENT_COPY.untitled}</span>
            <span className="dt">{t.current ? AGENT_COPY.current : dayWord(t.last_message_at ?? t.created_at)}</span>
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <>
      <button type="button" className={phone ? "ag-pmore" : `ag-outline ag-more${open ? " open" : ""}`} aria-label={AGENT_COPY.menu} title={AGENT_COPY.menu} data-more
        onClick={(e) => { setOpen(true); setAt(e.currentTarget.getBoundingClientRect()); }}>
        {phone ? <span>{Icon.dots(18)}</span> : Icon.dots(14)}
      </button>
      {open && phone && <PopoverMenu label={AGENT_COPY.menu} closeLabel={AGENT_COPY.closeMenu} onClose={close}>{body}</PopoverMenu>}
      {open && !phone && at &&
        createPortal(
          <>
            <button type="button" className="ag-scrim" aria-label={AGENT_COPY.closeMenu} onClick={close} />
            <div className="ag-menu hl-pop ag-convmenu" role="menu" style={{ top: at.bottom + 6, right: Math.max(8, window.innerWidth - at.right) }}>{body}</div>
          </>,
          document.body,
        )}
    </>
  );
}
