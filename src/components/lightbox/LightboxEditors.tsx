"use client";

// LE1 → LE2 (2026-12-05, docs/changes/2026-12-05-lightbox-editors-le1.md): Edit in THE lightbox = a light RETOUCH MODE
// inside it (Adam: "it must really fit the lightbox — the same design — … mainly retouches to modify the body … for
// anything more we'll use the full editor in the agency CRM"). No overlay, no new page: the open lightbox switches to
// retouch on the same item, in the same frame —
//   - the stage keeps its place and size and shows the kind's stage (the photo: usePhotoRetouch, the CRM editor's
//     engine, its Retouch · Body · Reshape tools; a video: the video agent's useVideoRetouch);
//   - the Details panel becomes "Retouch" (the kind's panel), the phone's a bottom sheet under the stage;
//   - the top strip carries Undo · Redo · Before · Download · Cancel · Save as new (the phone's top bar the same);
//   - the neighbours, the arrows, the making rail and the item's other actions are hidden; ← → do nothing; esc = Cancel
//     (with the app's in-app confirm when something changed); ⌘Z / ⇧⌘Z = undo / redo.
// This file: the Edit target (which items get Edit, the file on show, where it came from), the mode's state and keys
// (useLightboxRetouch), the frame's pieces (the strip's actions, the panel, the phone's bar and sheet), the line after a
// save. Lightbox.tsx / PhoneLightbox.tsx place them.
//   - LE4 (Adam, 12-05: "les edits doivent concerner uniquement le contenu qui a été généré … uniquement le contenu que
//     nous créons sur Ascensus Lab"): Edit only on an item the page marks `generated` (an output of a Lab run) whose file
//     is on our storage (used as is: the storage answers CORS for the app's origins). No Edit — no button at all — on a
//     Trending post or its copy, a reference, a picture sent, a frame, a drawing, or the Trending variant.
//   - Save as new = a NEW output (saveEditedMedia: filed in the original's Saved folder when it sits in one), never a
//     replacement: originals are sacred. Download = the retouched file.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { isOwnStorageUrl } from "@/lib/media";
import { displayStillOf } from "@/lib/poster";
import type { EditFrom, SavedEdit } from "@/lib/editedMedia";
import { EDIT_COPY, type EditKind } from "@/lib/editedMediaModel";
import { confirm } from "@/components/ui/Dialog";
import type { LbItem, LbVariant } from "@/components/lightbox/lightboxModel";
import type { RetouchOpts, RetouchSession } from "@/components/lightbox/retouch/types";
import { RT_COPY } from "@/components/lightbox/retouch/retouchModel";
import dynamic from "next/dynamic";

// OP2 (VE-1): the engines (both kinds' session hooks) load on Edit, not with the page — RetouchSessionHost.tsx
const RetouchSessionHost = dynamic(() => import("@/components/lightbox/RetouchSessionHost"), { ssr: false });

/** what the lightbox hands the retouch: the item on show, the file as shown (raw / no-background / original), where it
 *  came from (for the new output), the Saved folder the original sits in */
export type EditTarget = {
  kind: EditKind;
  /** the file on the stage */
  url: string;
  /** the item's name (the file's name falls back on it) */
  note: string;
  poster?: string;
  from: EditFrom;
};

/** LE4: Edit is offered only on what Ascensus Lab made (`item.generated`, set where a page builds its items from a Lab
 *  run's output) with its file on our storage — never on the Trending variant or a reference; default none */
export function editKindOf(item: LbItem, url: string, variant: LbVariant): EditKind | null {
  if (!item.generated || item.reference || variant === "trending") return null;
  if (!url || !isOwnStorageUrl(url)) return null;
  return item.video ? "video" : "image";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resolve the source output's generations UUID: item.key (Feed/Saved), item.dbId, Lightbox resolved id (Studio), or URL path. */
function rowUuidOf(item: LbItem, url: string, resolvedRow?: string | null): string | null {
  for (const cand of [item.key.split("#")[0], item.dbId, resolvedRow]) {
    if (typeof cand === "string" && UUID_RE.test(cand)) return cand.toLowerCase();
  }
  const m = /\/generations\/[^/]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i.exec(url);
  return m ? m[1].toLowerCase() : null;
}

/** the target for an item (Lightbox.tsx): `url` = the file on show, `folder` = the Saved folder the original sits in */
export function editTargetOf(
  item: LbItem,
  url: string,
  variant: LbVariant,
  folder: { id: string; path: string } | null,
  resolvedRow?: string | null,
): EditTarget | null {
  const kind = editKindOf(item, url, variant);
  if (!kind) return null;
  return {
    kind,
    url,
    note: item.name || item.id,
    ...(item.video ? { poster: item.poster ?? displayStillOf(item.url) ?? undefined } : {}),
    from: {
      url,
      row: rowUuidOf(item, url, resolvedRow),
      item: null,
      folder,
    },
  };
}

/** the file's name from its URL (the photo engine picks PNG / JPEG by it) */
const fileNameOf = (url: string, kind: EditKind) => decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || "") || (kind === "image" ? "picture.jpg" : "video.mp4");

/** the line after a save (or a failure): "Saved as a new picture · Open" — Open goes to the folder, else All generations */
export type EditNote = { text: string; href?: string; error?: boolean };
export const editNoteOf = (s: SavedEdit): EditNote => ({
  text: `${s.kind === "image" ? EDIT_COPY.savedPicture : EDIT_COPY.savedVideo}${s.folder ? EDIT_COPY.savedIn(s.folder.path) : ""}${s.resized ? ` (resized to ${s.resized.width} × ${s.resized.height})` : ""}`,
  href: s.href,
});

/** What the lightbox needs to run the retouch mode. */
export type LbRetouch = {
  /** retouching (the frame switches) */
  active: boolean;
  target: EditTarget | null;
  /** the kind's session — null while the kind is loading */
  session: RetouchSession | null;
  /** the engine's host (RetouchSessionHost, loaded on demand) — rendered once at Lightbox root so resizing across 700 px keeps work */
  host: ReactNode;
  /** a save or a download is running (Cancel waits) */
  working: boolean;
  start: (target: EditTarget) => void;
  cancel: () => void;
  save: () => void;
  download: () => void;
  /** the lightbox's key handler hands every key here while retouching (after its Tab trap) */
  onKey: (e: KeyboardEvent, own: () => void, onControl: boolean) => void;
};

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el?.tagName) return false;
  if (el.tagName === "TEXTAREA" || el.isContentEditable) return true;
  return el.tagName === "INPUT" && !/^(range|checkbox|radio|button)$/.test((el as HTMLInputElement).type);
};

/** The retouch mode's state for the open lightbox (one item at a time). `itemKey` = the item on show (the mode ends if it
 *  changes under it); `onNote` = the line to show after a save or a failure; `focusRoot` = back into the dialog. */
export function useLightboxRetouch({ open, itemKey, phone, onNote, focusRoot }: { open: boolean; itemKey: string | null; phone: boolean; onNote: (key: string, note: EditNote) => void; focusRoot: () => void }): LbRetouch {
  const [rt, setRt] = useState<{ key: string; target: EditTarget; src: string } | null>(null);
  const [working, setWorking] = useState(false);
  // closed, or the item left under the mode (the page's list changed): no retouch
  if (rt && (!open || rt.key !== itemKey)) setRt(null);

  const opts = useMemo<RetouchOpts | null>(
    () => (rt?.src ? { src: rt.src, name: fileNameOf(rt.src, rt.target.kind) || rt.target.note, poster: rt.target.poster, from: rt.target.from, phone } : null),
    [rt, phone],
  );
  // the session the host hands up, tagged with its retouch's key: only this retouch's session is drawn (a new one
  // starts from null, "Preparing"); a late hand-off from a host that went away never clears a newer one
  const [hosted, setHosted] = useState<{ key: string; session: RetouchSession | null } | null>(null);
  const onSession = useCallback(
    (key: string, s: RetouchSession | null) => setHosted((cur) => (s || cur?.key === key ? { key, session: s } : cur)),
    [],
  );
  const rtKey = rt ? `${rt.key}|${rt.src}` : null;
  const session = rtKey && hosted?.key === rtKey ? hosted.session : null;
  const host = rt && rtKey && opts ? <RetouchSessionHost key={rtKey} sessionKey={rtKey} kind={rt.target.kind} opts={opts} onSession={onSession} /> : null;

  const cbs = useRef({ onNote, focusRoot });
  useEffect(() => {
    cbs.current = { onNote, focusRoot };
  });
  const exit = useCallback(() => {
    setRt(null);
    // back in the dialog, on the same item
    requestAnimationFrame(() => cbs.current.focusRoot());
  }, []);

  const start = useCallback(
    (target: EditTarget) => {
      if (!itemKey) return;
      const key = itemKey;
      // the stage's video waits; the button that opened it never takes a key
      document.querySelectorAll<HTMLVideoElement>(".lb-root video, .plb-root video").forEach((v) => v.pause());
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      // LE4: only our own files reach here (editKindOf) — the retouch opens on the file as is
      setRt({ key, target, src: target.url });
    },
    [itemKey],
  );

  // the latest values for the handlers (the key handler is subscribed once per item)
  const live = useRef({ rt, session, working });
  useEffect(() => {
    live.current = { rt, session, working };
  });

  const cancel = useCallback(async () => {
    const { rt: r, session: s, working: w } = live.current;
    if (!r || w) return;
    if (s?.dirty) {
      const ok = await confirm({ title: RT_COPY.discardTitle, body: RT_COPY.discardBody, confirmLabel: RT_COPY.discard, cancelLabel: RT_COPY.keep, danger: true });
      if (!ok) return;
    }
    exit();
  }, [exit]);

  const save = useCallback(async () => {
    const { rt: r, session: s, working: w } = live.current;
    if (!r || !s?.ready || w) return;
    setWorking(true);
    try {
      const saved = await s.save();
      exit();
      cbs.current.onNote(r.key, editNoteOf(saved));
    } catch {
      // the session says it (its `error`, in the strip); the retouch stays open
    } finally {
      setWorking(false);
    }
  }, [exit]);

  const download = useCallback(async () => {
    const { session: s, working: w } = live.current;
    if (!s?.ready || w) return;
    setWorking(true);
    try {
      await s.download();
    } catch {
      // the session says it
    } finally {
      setWorking(false);
    }
  }, []);

  const onKey = useCallback(
    (e: KeyboardEvent, own: () => void, onControl: boolean) => {
      const s = live.current.session;
      const typing = isTyping(e.target);
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key;
      if (mod && !e.altKey && (k === "z" || k === "Z" || ((k === "y" || k === "Y") && !e.shiftKey))) {
        if (typing) return;
        own();
        if (k === "y" || k === "Y" || e.shiftKey) s?.redo?.();
        else s?.undo?.();
        return;
      }
      if (mod || e.altKey) return;
      if (k === "Escape") {
        own();
        void cancel();
        return;
      }
      if (typing) return;
      const t = e.target as HTMLInputElement | null;
      // a slider's arrows are the slider's
      if (t?.tagName === "INPUT" && t.type === "range" && /^Arrow/.test(k)) return;
      // the lightbox's own keys do nothing while retouching (← → i c l g); Enter never reaches the page behind
      if (k === "ArrowLeft" || k === "ArrowRight" || /^[iIcClLgG]$/.test(k) || (k === "Enter" && !onControl)) own();
      // space and \ are the retouch's (pan, before)
    },
    [cancel],
  );

  return { active: !!rt, target: rt?.target ?? null, session, host, working, start, cancel: () => void cancel(), save: () => void save(), download: () => void download(), onKey };
}

// ── the frame's pieces ──────────────────────────────────────────────────────────────────────────────────────────────

const Svg = ({ size, d, sw = 1.8 }: { size: number; d: string; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I_UNDO = "M9 14 4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3";
const I_REDO = "m15 14 5-5-5-5 M20 9H9a5 5 0 0 0 0 10h3";
const I_DOWN = "M12 4v11 M7 10l5 5 5-5 M5 20h14";
// Before: a frame split in two (the original's half, the retouched half)
const I_BEFORE = "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M12 4v16";

/** Before: hold to see the original (the pointer, or Space / Enter on the focused button); `\` does the same on the stage */
function BeforeButton({ c, className, children }: { c: RetouchSession["compare"]; className: string; children: ReactNode }) {
  const on = !!c?.on;
  const set = (v: boolean) => c?.set(v);
  return (
    <button
      type="button"
      className={`${className}${on ? " on" : ""}`}
      title={RT_COPY.beforeTip}
      aria-label={RT_COPY.beforeTip}
      aria-pressed={on}
      disabled={!c}
      onPointerDown={(e) => {
        e.preventDefault();
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerLeave={() => on && set(false)}
      onPointerCancel={() => set(false)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) set(true);
        }
      }}
      onKeyUp={(e) => (e.key === " " || e.key === "Enter") && set(false)}
      onBlur={() => on && set(false)}
      data-rt-before
    >
      {children}
    </button>
  );
}

/** the progress line ("Uploading 42 %") — a working dot, the words */
const Busy = ({ text, phone = false }: { text: string; phone?: boolean }) => (
  <span className={`lb-rt-busy${phone ? " ph" : ""}`} role="status" data-rt-busy>
    <i aria-hidden="true" />
    {text}
  </span>
);

/** the save's hint: where the new picture goes */
const saveHintOf = (t: EditTarget | null) => (t?.from.folder ? EDIT_COPY.saveNewHintIn(t.from.folder.path) : EDIT_COPY.saveNewHintFeed);

/** The desktop top strip's right side while retouching: Undo · Redo · Before | Download · Cancel · Save as new (a
 *  progress line in place of all but Cancel while busy; the error before them). */
export function RetouchStrip({ r }: { r: LbRetouch }) {
  const s = r.session;
  const busy = s?.busy ?? (r.active && !s ? RT_COPY.preparing : null);
  const ready = !!s?.ready && !r.working;
  return (
    <>
      {s?.error && (
        <span className="lb-rt-err" role="alert" title={s.error} data-rt-error>
          {s.error}
        </span>
      )}
      {busy ? (
        <Busy text={busy} />
      ) : (
        <>
          <span className="keys">{RT_COPY.keys}</span>
          <button type="button" className="lb-btn" title={RT_COPY.undo} aria-label={RT_COPY.undo} disabled={!s?.undo} onClick={() => s?.undo?.()} data-rt-undo>
            <Svg size={15} d={I_UNDO} />
          </button>
          <button type="button" className="lb-btn" title={RT_COPY.redo} aria-label={RT_COPY.redo} disabled={!s?.redo} onClick={() => s?.redo?.()} data-rt-redo>
            <Svg size={15} d={I_REDO} />
          </button>
          <BeforeButton c={s?.compare ?? null} className="lb-btn lb-rt-before">
            <Svg size={15} d={I_BEFORE} />
            <span className="w">{RT_COPY.before}</span>
          </BeforeButton>
          <span className="lb-rt-sep" aria-hidden="true" />
          <button type="button" className="lb-btn" title={RT_COPY.download} aria-label={RT_COPY.download} disabled={!ready} onClick={r.download} data-rt-download>
            <Svg size={15} d={I_DOWN} />
          </button>
        </>
      )}
      <button type="button" className="lb-rt-quiet" onClick={r.cancel} disabled={r.working} title={`${RT_COPY.cancel} · esc`} data-rt-cancel>
        {RT_COPY.cancel}
      </button>
      {!busy && (
        <button type="button" className="lb-rt-main" onClick={r.save} disabled={!ready || !s?.dirty} title={saveHintOf(r.target)} data-rt-save>
          {RT_COPY.saveNew}
        </button>
      )}
    </>
  );
}

/** The desktop panel while retouching: the Details panel's chrome, titled Retouch, the kind's tools, one short note. */
export function RetouchPanel({ r }: { r: LbRetouch }) {
  return (
    <aside className="lb-panel lb-rt-panel" onClick={(e) => e.stopPropagation()} aria-label={RT_COPY.title} data-rt-panel>
      <div className="hd">
        <span className="t">{RT_COPY.title}</span>
      </div>
      {r.session ? r.session.panel : <span className="fill" />}
      <span className="note">{RT_COPY.note}</span>
    </aside>
  );
}

/** The stage while retouching: the media's own box (same place, same size); the kind's stage once it has one, the file
 *  on show until then. (r.host is mounted once at Lightbox root so crossing the 700 px breakpoint never drops work.) */
export function RetouchStage({ r, style, poster }: { r: LbRetouch; style?: CSSProperties; poster?: string }) {
  const t = r.target;
  return (
    <div className="lb-media lb-rt-media" style={style} onClick={(e) => e.stopPropagation()} data-rt-stage>
      {r.session ? (
        r.session.stage
      ) : t ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={t.kind === "image" ? t.url : (t.poster ?? poster ?? "")} alt="" className="lb-img" draggable={false} />
      ) : null}
    </div>
  );
}

/** The phone while retouching: its own screen in PhoneLightbox's style — the top bar (Cancel · Undo · Redo · Before ·
 *  Download · Save), the stage, the Retouch sheet under it. */
export function PhoneRetouch({ r, rootRef, label }: { r: LbRetouch; rootRef?: (el: HTMLElement | null) => void; label: string }) {
  const s = r.session;
  const t = r.target;
  const busy = s?.busy ?? (r.active && !s ? RT_COPY.preparing : null);
  const ready = !!s?.ready && !r.working;
  return (
    <section ref={rootRef} className="plb-root plb-rt" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} data-lightbox data-phone data-retouch>
      <span className="plb-ground" aria-hidden="true" />
      <div className="plb-top">
        <button type="button" className="plb-rt-cancel" onClick={r.cancel} disabled={r.working} data-rt-cancel>
          {RT_COPY.cancel}
        </button>
        <span className="sp" />
        {busy ? (
          <Busy text={busy} phone />
        ) : (
          <>
            <button type="button" className="plb-44" aria-label={RT_COPY.undo} disabled={!s?.undo} onClick={() => s?.undo?.()} data-rt-undo>
              <span className="v">
                <Svg size={19} d={I_UNDO} />
              </span>
            </button>
            <button type="button" className="plb-44" aria-label={RT_COPY.redo} disabled={!s?.redo} onClick={() => s?.redo?.()} data-rt-redo>
              <span className="v">
                <Svg size={19} d={I_REDO} />
              </span>
            </button>
            <BeforeButton c={s?.compare ?? null} className="plb-44 plb-rt-before">
              <span className="v">
                <Svg size={19} d={I_BEFORE} />
              </span>
            </BeforeButton>
            <button type="button" className="plb-44" aria-label={RT_COPY.download} disabled={!ready} onClick={r.download} data-rt-download>
              <span className="v">
                <Svg size={19} d={I_DOWN} />
              </span>
            </button>
            <button type="button" className="plb-rt-save" onClick={r.save} disabled={!ready || !s?.dirty} data-rt-save>
              {RT_COPY.save}
            </button>
          </>
        )}
      </div>
      {s?.error && (
        <div className="plb-rt-err" role="alert" data-rt-error>
          {s.error}
        </div>
      )}
      <div className="plb-media plb-rt-media" data-rt-stage>
        <div className="plb-rt-box">
          {s ? (
            s.stage
          ) : t ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={t.kind === "image" ? t.url : (t.poster ?? "")} alt="" className="plb-img" draggable={false} />
          ) : null}
        </div>
      </div>
      <div className="plb-rt-sheet" data-rt-panel>
        <span className="grab" aria-hidden="true" />
        <div className="hd">
          <span className="a">{RT_COPY.title}</span>
        </div>
        {s ? s.panel : null}
      </div>
    </section>
  );
}

export function EditDone({ note, phone = false, onOpen }: { note: EditNote; phone?: boolean; onOpen: () => void }) {
  return (
    <span className={`lb-edit-done${phone ? " ph" : ""}${note.error ? " err" : ""}`} role="status" onClick={(e) => e.stopPropagation()} data-edit-done="">
      {note.text}
      {note.href && (
        <>
          {" · "}
          <Link href={note.href} onClick={onOpen}>
            {EDIT_COPY.open}
          </Link>
        </>
      )}
    </span>
  );
}

/** the Edit glyph: a pencil */
export const EditGlyph = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z M13.5 6.5l4 4" />
  </svg>
);
