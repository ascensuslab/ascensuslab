"use client";

// CSW3 (2026-12-01): this morning's ChipText (8fbb355), in the old bar's prompt and Prompt's template; it can
// show words marked (Neon's, put in the prompt) and hand ⌘Z to the page first.
// A text box with chips (Create · Studio, 2026-12-01): the composer's prompt (@img2 chips, TagPrompt.tsx) and the
// helper's template box (@1, her look, your note — helper/TemplateText.tsx) are both this. The value is a plain string;
// a chip stands for one token of it (its `data-token`), drawn by the caller's `paint`. The DOM is rebuilt from the value
// only when it changes from outside or after a paste, the caret kept at its place in the string. Typing @ opens the menu
// (the caller's tiles + one extra action) above the box; Enter / Tab / arrows / Escape drive it.
// TG1 (2026-12-03): a key the menu took is not looked at again when it is let go (the arrows' highlight went back to
// the first tile on the key's release); a tile is found by its other words too ("@image2"); a tag typed in full, then a
// space or a stop, becomes its chip; pasted text goes through the grammar's `normalize` ("image 1" → "@img1").

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { liveStill, markDeadStill, stillList } from "./stills";

export type ChipGrammar = {
  /** the tokens (global): every match becomes a chip */
  re: RegExp;
  /** a match → its token as stored ("@img2", "@1", "{{look}}") */
  token: (m: RegExpMatchArray) => string;
  /** draw a chip for its token now (thumb, words, state classes) — called on every rebuild and when `paintKey` changes */
  paint: (chip: HTMLElement, token: string) => void;
  /** TG1: pasted text as the tokens write it ("image 1" → "@img1"); none = as pasted */
  normalize?: (text: string) => string;
};
/** the @ menu's tiles: a picture (or a reel) and the token it puts in; `words` = what else finds it ("image2"); `thumb` =
 *  its stills, tried in turn (stills.ts); `video` = set for a reel, which shows the video icon when it has no still that
 *  loads (the video itself is never read for a tile, VT1) */
export type ChipMenuItem = { token: string; label: string; thumb: string | readonly string[] | null; video?: string | null; words?: readonly string[]; /** AU1: a sound (its bars, no still) */ audio?: boolean };

/** TG1: the words that find a tile (its label, then its other words), lower case */
const wordsOf = (r: ChipMenuItem): string[] => [r.label, ...(r.words ?? [])].map((w) => w.toLowerCase());
/** a key that ends a word typed after @ ("@img2 " → the chip, then the space) */
const ENDS_WORD = /^[\s.,;:!?)\]}]$/;

/** the string the box's DOM holds (a chip → its token; a line break → \n) */
function serialize(el: Node): string {
  let out = "";
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent ?? "";
    else if (n instanceof HTMLElement) {
      if (n.dataset.token) out += n.dataset.token;
      else if (n.tagName === "BR") out += "\n";
      else out += (n.tagName === "DIV" || n.tagName === "P" ? "\n" : "") + serialize(n);
    }
  });
  return out;
}
/** the caret's place in the serialized string */
function caretOf(root: HTMLElement): number | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !root.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0).cloneRange();
  r.selectNodeContents(root);
  r.setEnd(sel.anchorNode!, sel.anchorOffset);
  const box = document.createElement("div");
  box.appendChild(r.cloneContents());
  return serialize(box).length;
}
/** the caret put back at place `at` of the serialized string */
function placeCaret(root: HTMLElement, at: number) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  const set = () => {
    sel.removeAllRanges();
    sel.addRange(range);
  };
  // CSW3: a marked run (<mark>, Neon's words) is walked into, so the caret lands inside it
  const walk = (parent: Node, left: number): number | null => {
    for (const n of Array.from(parent.childNodes)) {
      const mark = n instanceof HTMLElement && !n.dataset.token && n.tagName === "MARK";
      const len = n.nodeType === Node.TEXT_NODE ? (n.textContent ?? "").length : n instanceof HTMLElement && n.dataset.token ? n.dataset.token.length : mark ? serialize(n).length : 1;
      if (mark && left <= len && walk(n, left) === null) return null;
      if (left <= len && n.nodeType === Node.TEXT_NODE) {
        range.setStart(n, left);
        range.collapse(true);
        set();
        return null;
      }
      if (left < len || (left === len && n.nextSibling === null)) {
        range.setStartAfter(n);
        range.collapse(true);
        set();
        return null;
      }
      left -= len;
    }
    return left;
  };
  if (walk(root, at) === null) return;
  range.selectNodeContents(root);
  range.collapse(false);
  set();
}

function chipNode(token: string): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = "cp-chip";
  s.contentEditable = "false";
  s.dataset.token = token;
  const img = document.createElement("img");
  img.alt = "";
  const t = document.createElement("span");
  t.className = "t";
  s.append(img, t);
  return s;
}
/** text into the box; CSW3: the `marked` words (Neon's, put in the prompt) inside a <mark> */
function addText(root: HTMLElement, text: string, marked: string | null) {
  const at = marked ? text.indexOf(marked) : -1;
  if (!marked || at < 0) return void root.appendChild(document.createTextNode(text));
  if (at > 0) root.appendChild(document.createTextNode(text.slice(0, at)));
  const m = document.createElement("mark");
  m.className = "cp-mark";
  m.textContent = marked;
  root.appendChild(m);
  if (at + marked.length < text.length) root.appendChild(document.createTextNode(text.slice(at + marked.length)));
}
function build(root: HTMLElement, value: string, g: ChipGrammar, marked: string | null = null) {
  root.textContent = "";
  let last = 0;
  for (const m of value.matchAll(g.re)) {
    if (m.index! > last) addText(root, value.slice(last, m.index), marked);
    root.appendChild(chipNode(g.token(m)));
    last = m.index! + m[0].length;
  }
  if (last < value.length) addText(root, value.slice(last), marked);
}
const paintAll = (root: HTMLElement, g: ChipGrammar) => root.querySelectorAll<HTMLElement>(".cp-chip").forEach((c) => g.paint(c, c.dataset.token ?? ""));

/** the "@word" typed right before the caret, if any */
function atBefore(): { node: Text; start: number; q: string } | null {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== Node.TEXT_NODE) return null;
  const node = sel.anchorNode as Text;
  const m = /(^|[\s(“"'])@(\w*)$/.exec((node.textContent ?? "").slice(0, sel.anchorOffset));
  return m ? { node, start: sel.anchorOffset - m[2].length - 1, q: m[2].toLowerCase() } : null;
}

/** VT1: an @ menu tile's picture — its stills in turn (never a broken picture); a reel with none that loads → the video
 *  icon, as on its chip (no frame is read from the video) */
function MenuStill({ thumb, video, audio = false }: { thumb: string | readonly string[] | null; video: string | null; audio?: boolean }) {
  const [, again] = useState(0);
  const live = liveStill(stillList(thumb));
  if (live)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={live}
        alt=""
        onError={() => {
          markDeadStill(live);
          again((n) => n + 1);
        }}
      />
    );
  return audio ? <span className="cp-aicon" aria-hidden="true" /> : video ? <span className="cp-vicon" aria-hidden="true" /> : null;
}

export default function ChipText({ value, onChange, grammar, paintKey, items, extra, placeholder, label, className, onChipClick, onFocus, onFlush, marked = null, onUndo, readOnly = false }: {
  value: string;
  onChange: (v: string) => void;
  grammar: ChipGrammar;
  /** a change repaints the chips (the pictures moved, the note changed) */
  paintKey: unknown;
  /** the @ menu's tiles (none = no @ menu) */
  items?: readonly ChipMenuItem[];
  /** the @ menu's last tile ("+ Add a picture") */
  extra?: { label: string; onPick: () => void };
  placeholder: string;
  label: string;
  className?: string;
  /** a click on a chip (the note: write it) */
  onChipClick?: (token: string) => void;
  onFocus?: () => void;
  /** OP3 (ST-2): the owner keeps the typed text to itself for a moment — hand it over NOW (on blur, and before ⌘↵ / ⌘Z,
   *  which the page acts on with the text it holds) */
  onFlush?: () => void;
  /** CSW3: words shown marked (Neon's, put in the prompt) */
  marked?: string | null;
  /** CSW3: ⌘Z first asks the page (Neon's words out, the old text back); true = it did */
  onUndo?: () => boolean;
  /** EP1: shown, not typed in (Seedance creative while Neon writes the prompt) */
  readOnly?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** the last string this box sent (a value that differs came from outside → rebuild) */
  const mine = useRef<string | null>(null);
  const markedRef = useRef(marked);
  const [at, setAt] = useState<{ start: number; q: string } | null>(null);
  const atNode = useRef<Text | null>(null);
  const [hi, setHi] = useState(0);
  /** TG1: the key down now was the menu's (its release changes nothing) */
  const menuKey = useRef(false);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const g = useRef(grammar);
  useLayoutEffect(() => {
    g.current = grammar;
  });
  const list = at && items ? items.filter((r) => !at.q || wordsOf(r).some((w) => w.includes(at.q))) : [];
  const count = at && items ? list.length + (extra ? 1 : 0) : 0;

  // a value from outside: the DOM again from it
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || value === mine.current) return;
    const keep = document.activeElement === el ? caretOf(el) : null;
    build(el, value, g.current, markedRef.current);
    mine.current = value;
    paintAll(el, g.current);
    if (keep !== null) placeCaret(el, Math.min(keep, value.length));
  }, [value]);
  // CSW3: the marked words changed (put in, or taken out): the DOM again, the caret kept
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || markedRef.current === marked) return;
    markedRef.current = marked;
    const keep = document.activeElement === el ? caretOf(el) : null;
    build(el, mine.current ?? "", g.current, marked);
    paintAll(el, g.current);
    if (keep !== null) placeCaret(el, keep);
  }, [marked]);
  useEffect(() => {
    if (box.current) paintAll(box.current, g.current);
  }, [paintKey]);

  const emit = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const v = serialize(el);
    mine.current = v;
    onChange(v);
  }, [onChange]);

  const look = () => {
    if (!items) return;
    const a = atBefore();
    atNode.current = a?.node ?? null;
    setAt(a ? { start: a.start, q: a.q } : null);
    setHi(0);
  };
  useLayoutEffect(() => {
    if (!at || !box.current) return;
    const r = box.current.getBoundingClientRect();
    // the dock sits at the window's foot: the menu opens above the box
    setPos({ position: "fixed", left: r.left, bottom: window.innerHeight - r.top + 6, maxWidth: Math.max(260, r.width) });
  }, [at]);

  /** the @word → the chip; `typed` = the key that ended the word (TG1), put after it instead of the gap */
  const put = (token: string, typed?: string) => {
    const el = box.current;
    const node = atNode.current;
    if (!el || !node || !at) return;
    const sel = window.getSelection();
    const end = sel && sel.anchorNode === node ? sel.anchorOffset : at.start + 1 + at.q.length;
    const text = node.textContent ?? "";
    const rest = text.slice(end);
    const lead = typed ?? (/^[\s.,;:)]/.test(rest) ? "" : " ");
    const after = document.createTextNode(`${lead}${rest}`);
    node.textContent = text.slice(0, at.start);
    node.after(chipNode(token), after);
    paintAll(el, g.current);
    const range = document.createRange();
    range.setStart(after, lead.length);
    range.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(range);
    setAt(null);
    emit();
  };
  const pickExtra = () => {
    setAt(null);
    extra?.onPick();
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && (e.key === "Enter" || e.key.toLowerCase() === "z")) onFlush?.();
    if (onUndo && e.key.toLowerCase() === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey && onUndo()) return e.preventDefault();
    if (at && count) {
      const took = () => (e.preventDefault(), (menuKey.current = true));
      if (e.key === "ArrowDown" || e.key === "ArrowRight") return took(), setHi((h) => (h + 1) % count);
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") return took(), setHi((h) => (h - 1 + count) % count);
      if (e.key === "Escape") return took(), setAt(null);
      if (e.key === "Enter" || e.key === "Tab") {
        took();
        if (hi < list.length) put(list[hi].token);
        else pickExtra();
        return;
      }
      // TG1: "@img2" or "@image2" typed in full, then a space or a stop → its chip, then that key
      const whole = at.q && ENDS_WORD.test(e.key) && !e.metaKey && !e.ctrlKey ? list.find((r) => wordsOf(r).includes(at.q)) : undefined;
      if (whole) return took(), put(whole.token, e.key);
    }
    if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
      // a line break as text (never a <div>), so the string is what was typed
      e.preventDefault();
      document.execCommand("insertText", false, "\n");
    }
  };

  return (
    <div className={`cp-prompt${className ? ` ${className}` : ""}`}>
      <div
        ref={box}
        className="cp-pbox"
        contentEditable={!readOnly}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-readonly={readOnly || undefined}
        aria-label={label}
        data-empty={value ? undefined : ""}
        data-placeholder={placeholder}
        spellCheck={false}
        onInput={() => {
          emit();
          look();
        }}
        onKeyDown={onKey}
        onKeyUp={(e) => {
          // TG1: a key the menu took changes nothing on its release (the arrows' highlight stays where they moved it)
          if (menuKey.current) return void (menuKey.current = false);
          if (!["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) look();
        }}
        onClick={(e) => {
          const chip = (e.target as HTMLElement).closest<HTMLElement>(".cp-chip");
          if (chip?.dataset.token && onChipClick) onChipClick(chip.dataset.token);
          look();
        }}
        onFocus={onFocus}
        onBlur={() => {
          onFlush?.();
          setTimeout(() => setAt(null), 150);
        }}
        onPaste={(e) => {
          // plain text only, in the grammar's words (TG1: "image 1" → "@img1"); its tokens become chips
          e.preventDefault();
          const text = e.clipboardData.getData("text/plain");
          document.execCommand("insertText", false, g.current.normalize ? g.current.normalize(text) : text);
          const el = box.current;
          if (!el) return;
          const c = caretOf(el);
          const v = serialize(el);
          build(el, v, g.current, markedRef.current);
          paintAll(el, g.current);
          if (c !== null) placeCaret(el, c);
          mine.current = v;
          onChange(v);
        }}
      />
      {at && pos && count ? (
        <div className="cp-atmenu" role="listbox" aria-label={label} style={pos} onMouseDown={(e) => e.preventDefault()}>
          {list.map((r, i) => (
            <button key={r.token} type="button" role="option" aria-selected={i === hi} className={i === hi ? "on" : undefined} onMouseEnter={() => setHi(i)} onClick={() => put(r.token)}>
              <MenuStill thumb={r.thumb} video={r.video ?? null} audio={r.audio === true} />
              <span className="n">{r.label}</span>
            </button>
          ))}
          {extra ? (
            <button type="button" role="option" aria-selected={hi === list.length} className={`add${hi === list.length ? " on" : ""}`} onMouseEnter={() => setHi(list.length)} onClick={pickExtra}>
              <span className="p">+</span>
              <span className="n">{extra.label}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
