"use client";

// SN1 (2026-12-30, Adam: "attach a note to the content … so that Daniel understands what to do, and also attach an
// outfit, if there is a specific outfit to reproduce … very ergonomic, without really changing how it looks"): the note
// of a save of Trending content. One field and one outfit, the same everywhere:
//   - NoteField in the Save to… picker, one row above its buttons (nothing to open, nothing asked);
//   - OutfitPane in the SAME popover, in place of the folders: the Library's clean outfits (searched, by character), or
//     a picture from the computer (Upload, dropped or pasted anywhere on the note);
//   - NoteRows at the top of the Lightbox's details in Saved (the words, the outfit, Edit; none yet: Add);
//   - NoteEditor from there, from a right-click on saved content (contentMenu/ContentMenu.tsx) and from Select mode's
//     tools (one save: its note, written over; several: the note added to each);
//   - NoteTag on the Saved tile: the note's first words.
// The column, its two parts and its limit: lib/saved/note.ts.

import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Sheet from "@/components/shell/Sheet";
import LibrarySearch from "@/components/library/LibrarySearch";
import { libraryLabel, useLibraryPicks } from "@/components/library/useLibraryPicks";
import { toast } from "@/components/ui/feedback";
import { addSavedNote, setSavedNote } from "@/components/saved/useSaved";
import { useMediaDrop, type MediaDrop } from "@/components/ui/useMediaDrop";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { NOTE_COPY, NOTE_WORDS_MAX, NO_NOTE, hasNote, readNote, writeNote, type SavedNote } from "@/lib/saved/note";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

const svg = (s: number, d: string, sw = 1.8) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const NoteGlyph = {
  note: (s = 13, sw = 1.8) => svg(s, "M5 5h14v10.5L14.5 20H5z M14.5 20v-4.5H19 M8.5 9.5h7 M8.5 13h4", sw),
  /** a hanger */
  outfit: (s = 14, sw = 1.8) => svg(s, "M9.8 7.2a2.2 2.2 0 1 1 3.4 1.9c-.8.5-1.2 1-1.2 1.9 M12 11l8.3 5.6c1.1.8.6 2.4-.8 2.4h-15c-1.4 0-1.9-1.6-.8-2.4z", sw),
  back: (s = 14) => svg(s, "M15 6l-6 6 6 6", 2.2),
  close: (s = 11) => svg(s, "M6 6l12 12 M18 6L6 18", 2.6),
  plus: (s = 14) => svg(s, "M12 5v14 M5 12h14", 2),
};

export type NoteDraft = {
  words: string;
  setWords: (w: string) => void;
  outfit: string | null;
  setOutfit: (url: string | null) => void;
  /** the outfit pane takes the popover's place */
  picking: boolean;
  setPicking: (on: boolean) => void;
  drop: MediaDrop;
  /** the column's text (null = no note) */
  text: () => string | null;
};
/** what is being written: the words, the outfit (picked, uploaded, dropped or pasted) */
export function useNoteDraft(start: SavedNote): NoteDraft {
  const [words, setWords] = useState(start.words);
  const [outfit, setOutfit] = useState(start.outfit);
  const [picking, setPicking] = useState(false);
  const drop = useMediaDrop({
    accept: "image",
    onPics: (pics) => {
      const p = pics.find((x) => x.kind === "image");
      if (!p) return;
      setOutfit(p.url);
      setPicking(false);
    },
  });
  return { words, setWords, outfit, setOutfit, picking, setPicking, drop, text: () => writeNote({ words, outfit }) };
}

/** a picture pasted into the note = the outfit; words paste as words */
const pastePic = (d: NoteDraft) => (e: ClipboardEvent) => {
  const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;
  e.preventDefault();
  d.drop.addFiles(files.slice(0, 1));
};

/** the words, then the outfit's button under them (its picture once there is one): two controls of the window's own size,
 *  so neither is read past (Adam, 2026-12-30: one thin line at the foot was not seen). Grows with its words (`big`: more) */
export function NoteField({ d, phone, big = false }: { d: NoteDraft; phone: boolean; big?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [d.words]);
  useEffect(() => {
    const el = ref.current;
    if (!big || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [big]);
  return (
    <div className={`svd-note${big ? " big" : ""}${phone ? " ph" : ""}${d.drop.over ? " over" : ""}`} {...d.drop.bind} onPaste={pastePic(d)} data-note-field>
      <textarea ref={ref} rows={big ? 3 : 2} value={d.words} maxLength={NOTE_WORDS_MAX} placeholder={NOTE_COPY.placeholder} aria-label={NOTE_COPY.label} onChange={(e) => d.setWords(e.target.value)} />
      {d.outfit && !d.drop.busy ? (
        <span className="of">
          <button type="button" className="im" title={phone ? undefined : NOTE_COPY.changeTip} aria-label={NOTE_COPY.changeTip} onClick={() => d.setPicking(true)} data-note-outfit>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(d.outfit, 200)} onError={thumbFallback} alt="" />
            <span>{NOTE_COPY.outfit}</span>
          </button>
          <button type="button" className="x" title={phone ? undefined : NOTE_COPY.dropOutfit} aria-label={NOTE_COPY.dropOutfit} onClick={() => d.setOutfit(null)} data-note-outfit-off>
            {NoteGlyph.close(phone ? 14 : 11)}
          </button>
        </span>
      ) : (
        <button type="button" className="at" title={phone ? undefined : NOTE_COPY.attachTip} aria-disabled={!!d.drop.busy || undefined} onClick={() => !d.drop.busy && d.setPicking(true)} data-note-attach>
          {!d.drop.busy && NoteGlyph.outfit(phone ? 17 : 14)}
          {d.drop.busy ? NOTE_COPY.uploading : NOTE_COPY.attach}
        </button>
      )}
    </div>
  );
}

/** the outfit's choice, in the popover's place: Upload first, then the Library's clean outfits (hers first when the
 *  content is for one character) */
export function OutfitPane({ d, phone, characterId }: { d: NoteDraft; phone: boolean; characterId: string | null }) {
  const [chars, setChars] = useState<CharacterWithAssets[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let on = true;
    fetchCharacters()
      .then((c) => on && setChars(c))
      .catch(() => on && setChars([]));
    return () => {
      on = false;
    };
  }, []);
  const lib = useLibraryPicks(chars, characterId);
  return (
    <div className={`svd-picker svd-of${phone ? " ph" : ""}${d.drop.over ? " over" : ""}`} {...d.drop.bind} onPaste={pastePic(d)} data-save-picker="outfit" data-outfit-pane>
      {/* the phone: the sheet's own title and Back */}
      {!phone && (
        <div className="hd">
          <button type="button" className="bk" aria-label={NOTE_COPY.back} title={NOTE_COPY.back} onClick={() => d.setPicking(false)} data-outfit-back>
            {NoteGlyph.back(14)}
            <span className="t">{NOTE_COPY.pickOutfit}</span>
          </button>
        </div>
      )}
      <LibrarySearch className="sr" q={lib.q} onQ={lib.setQ} />
      {lib.people.length > 0 && (
        <div className="who" role="group" aria-label="Whose">
          <button type="button" className={lib.who === null ? "on" : undefined} aria-pressed={lib.who === null} onClick={() => lib.setWho(null)}>
            {NOTE_COPY.everyone}
          </button>
          {lib.people.map((c) => {
            const av = characterAvatar(c);
            return (
              <button key={c.id} type="button" className={lib.who === c.id ? "on" : undefined} aria-pressed={lib.who === c.id} onClick={() => lib.setWho(c.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {av && <img src={thumbUrl(av, 64)} onError={thumbFallback} alt="" />}
                {c.name}
              </button>
            );
          })}
        </div>
      )}
      <div className="gr">
        <button type="button" className="up" title={phone ? undefined : NOTE_COPY.uploadTip} aria-disabled={!!d.drop.busy || undefined} onClick={() => !d.drop.busy && file.current?.click()} data-outfit-upload>
          {!d.drop.busy && NoteGlyph.plus(phone ? 18 : 15)}
          {d.drop.busy ? NOTE_COPY.uploading : NOTE_COPY.upload}
        </button>
        {lib.list.map((it) => (
          <button
            key={it.id}
            type="button"
            className={`im${d.outfit === it.url ? " on" : ""}`}
            title={phone ? undefined : libraryLabel(it)}
            aria-label={libraryLabel(it)}
            onClick={() => {
              d.setOutfit(it.url);
              d.setPicking(false);
            }}
            data-outfit={it.id}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(it.url, 200)} onError={thumbFallback} alt="" loading="lazy" decoding="async" />
          </button>
        ))}
        {!lib.list.length && <span className="em">{!lib.loaded ? NOTE_COPY.reading : lib.q.trim() ? NOTE_COPY.noMatch : NOTE_COPY.none}</span>}
      </div>
      <input
        ref={file}
        type="file"
        hidden
        accept="image/*"
        onChange={(e) => {
          d.drop.addFiles([...(e.target.files ?? [])].slice(0, 1));
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** a save as the editor takes it: its id, its folder's path, its note, the character it is for */
export type LbNote = { id: string; folder: string; note: string | null; characterId: string | null };

/** the toast after a note written from a menu or the selection (the Lightbox shows the note itself) */
export function toastNoted(n: SavedNote, res: { added: number; full: number }): void {
  const title = !res.added ? null : hasNote(n) ? NOTE_COPY.added(res.added) : NOTE_COPY.cleared;
  if (title) toast({ kind: "ok", title, ...(res.full ? { detail: NOTE_COPY.full(res.full) } : {}) });
  else toast({ kind: "err", title: NOTE_COPY.full(res.full) });
}

/** the note of these saves: the same field and the same outfit pane, on their own. One save: its note, written over;
 *  several: an empty field, what is written is added to each */
export function NoteEditor({ targets, anchor, phone, onClose, onSaved }: { targets: readonly LbNote[]; anchor: DOMRect; phone: boolean; onClose: () => void; onSaved: (n: SavedNote, res: { added: number; full: number }) => void }) {
  const many = targets.length > 1;
  const characterId = targets.every((t) => t.characterId === targets[0]?.characterId) ? (targets[0]?.characterId ?? null) : null;
  const title = many ? NOTE_COPY.labelN(targets.length) : NOTE_COPY.label;
  const d = useNoteDraft(many ? NO_NOTE : readNote(targets[0]?.note));
  const nothing = many && !d.text();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { picking, setPicking } = d;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      if (picking) setPicking(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [picking, setPicking, onClose]);
  const save = async () => {
    if (busy || d.drop.busy || nothing || !targets.length) return;
    setBusy(true);
    setError(null);
    const text = d.text();
    try {
      if (many && text) onSaved(readNote(text), await addSavedNote(targets.map((t) => t.id), text));
      else onSaved(readNote((await setSavedNote(targets[0].id, text)).note), { added: 1, full: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const body = d.picking ? (
    <OutfitPane d={d} phone={phone} characterId={characterId} />
  ) : (
    <div className={`svd-picker svd-ned${phone ? " ph" : ""}`} data-save-picker="note" data-note-editor>
      {!phone && (
        <div className="hd">
          <span className="t">{title}</span>
        </div>
      )}
      <NoteField d={d} phone={phone} big />
      <div className="ft">
        <span className="er" role={error ? "alert" : undefined}>
          {error}
        </span>
        {!phone && (
          <button type="button" className="svd-ol" onClick={onClose}>
            {NOTE_COPY.cancel}
          </button>
        )}
        <button type="button" className="svd-pri" aria-disabled={busy || nothing || !!d.drop.busy || undefined} onClick={() => void save()} data-note-save>
          {NOTE_COPY.save}
        </button>
      </div>
    </div>
  );
  if (typeof document === "undefined") return null;
  if (phone)
    return createPortal(
      <div className="svd-nsheet">
        <Sheet title={d.picking ? NOTE_COPY.pickOutfit : title} done={d.picking ? NOTE_COPY.back : NOTE_COPY.cancel} onClose={d.picking ? () => setPicking(false) : onClose} tall={d.picking}>
          {body}
        </Sheet>
      </div>,
      document.body,
    );
  const W = 320;
  const H = d.picking ? 440 : 250;
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - W - 8));
  const top = Math.max(8, Math.min(anchor.bottom + 6, window.innerHeight - H - 8));
  return createPortal(
    <>
      <button type="button" className="svd-pscrim" aria-label="Cancel" onClick={(e) => (e.stopPropagation(), onClose())} />
      <section className="svd-pop hl-pop" role="dialog" aria-label={title} style={{ left, top, width: W, ...(d.picking ? { height: H } : { maxHeight: window.innerHeight - 16 }) }} onClick={(e) => e.stopPropagation()}>
        {body}
      </section>
    </>,
    document.body,
  );
}

type Edited = Record<string, SavedNote>;
/** the notes as just edited here, until the page has read them again */
function useEdited(onEdited?: () => void): [(x: LbNote) => SavedNote, (id: string, n: SavedNote) => void] {
  const [mine, setMine] = useState<Edited>({});
  return [
    (x) => mine[x.id] ?? readNote(x.note),
    (id, n) => {
      setMine((m) => ({ ...m, [id]: n }));
      onEdited?.();
    },
  ];
}

/** the details' top: each note of the open item (its folder named when there are several), its outfit, Edit; none yet →
 *  Add a note or an outfit, on the same ground */
export function NoteRows({ notes, phone = false, onEdited }: { notes: readonly LbNote[]; phone?: boolean; onEdited?: () => void }) {
  const [noteOf, setNote] = useEdited(onEdited);
  const [open, setOpen] = useState<{ x: LbNote; at: DOMRect } | null>(null);
  if (!notes.length) return null;
  const shown = notes.filter((x) => hasNote(noteOf(x)));
  return (
    <>
      {shown.map((x) => {
        const n = noteOf(x);
        return (
          <div key={x.id} className={`svd-nb${phone ? " ph" : ""}`} data-saved-note={x.id}>
            <div className="nh">
              {NoteGlyph.note(phone ? 15 : 13)}
              <span className="l">{shown.length > 1 ? `${NOTE_COPY.label} · ${x.folder}` : NOTE_COPY.label}</span>
              <button type="button" className="ed" title={phone ? undefined : NOTE_COPY.editTip} onClick={(e) => setOpen({ x, at: e.currentTarget.getBoundingClientRect() })} data-note-edit>
                {NOTE_COPY.edit}
              </button>
            </div>
            {n.words && <p>{n.words}</p>}
            {n.outfit && (
              <a className="nf" href={n.outfit} target="_blank" rel="noopener noreferrer" title={phone ? undefined : NOTE_COPY.outfitTip} data-note-open-outfit>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(n.outfit, 400)} onError={thumbFallback} alt={NOTE_COPY.outfit} />
                <span>{NOTE_COPY.outfit}</span>
              </a>
            )}
          </div>
        );
      })}
      {!shown.length && (
        <button type="button" className={`svd-na${phone ? " ph" : ""}`} title={phone ? undefined : NOTE_COPY.addTip} onClick={(e) => setOpen({ x: notes[0], at: e.currentTarget.getBoundingClientRect() })} data-note-add>
          {NoteGlyph.note(phone ? 16 : 13)}
          {NOTE_COPY.add}
        </button>
      )}
      {open && (
        <NoteEditor
          targets={[{ ...open.x, note: writeNote(noteOf(open.x)) }]}
          anchor={open.at}
          phone={phone}
          onClose={() => setOpen(null)}
          onSaved={(n) => {
            setNote(open.x.id, n);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

/** the tile's tag: the note's first words (an outfit alone: "Outfit"); the whole note on hover */
export function NoteTag({ note }: { note: SavedNote }): ReactNode {
  return (
    <span className="tr-nt" title={NOTE_COPY.tileTip(note)} data-tile-note>
      {NoteGlyph.note(10, 2.4)}
      <span className="nm">{note.words || NOTE_COPY.outfitOnly}</span>
      {note.outfit && note.words && NoteGlyph.outfit(11, 2.4)}
    </span>
  );
}
