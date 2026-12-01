"use client";

// A text box with chips (Create · Studio, 2026-12-01): the composer's prompt (@img2 chips, TagPrompt.tsx) and the
// helper's template box (@1, her look, your note — helper/TemplateText.tsx) are both this. The value is a plain string;
// a chip stands for one token of it (its `data-token`), drawn by the caller's `paint`. The DOM is rebuilt from the value
// only when it changes from outside or after a paste, the caret kept at its place in the string. Typing @ opens the menu
// (the caller's tiles + one extra action) above the box; Enter / Tab / arrows / Escape drive it.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

export type ChipGrammar = {
  /** the tokens (global): every match becomes a chip */
  re: RegExp;
  /** a match → its token as stored ("@img2", "@1", "{{look}}") */
  token: (m: RegExpMatchArray) => string;
  /** draw a chip for its token now (thumb, words, state classes) — called on every rebuild and when `paintKey` changes */
  paint: (chip: HTMLElement, token: string) => void;
};
/** the @ menu's tiles: a picture (or a reel) and the token it puts in */
export type ChipMenuItem = { token: string; label: string; thumb: string | null; video?: string | null };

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
  let left = at;
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  const set = () => {
    sel.removeAllRanges();
    sel.addRange(range);
  };
  for (const n of Array.from(root.childNodes)) {
    const len = n.nodeType === Node.TEXT_NODE ? (n.textContent ?? "").length : n instanceof HTMLElement && n.dataset.token ? n.dataset.token.length : 1;
    if (left <= len && n.nodeType === Node.TEXT_NODE) {
      range.setStart(n, left);
      range.collapse(true);
      return set();
    }
    if (left < len || (left === len && n.nextSibling === null)) {
      range.setStartAfter(n);
      range.collapse(true);
      return set();
    }
    left -= len;
  }
  range.selectNodeContents(root);
  range.collapse(false);
  set();
}

function chipNode(token: string): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = "cs-chip";
  s.contentEditable = "false";
  s.dataset.token = token;
  const img = document.createElement("img");
  img.alt = "";
  const t = document.createElement("span");
  t.className = "t";
  s.append(img, t);
  return s;
}
function build(root: HTMLElement, value: string, g: ChipGrammar) {
  root.textContent = "";
  let last = 0;
  for (const m of value.matchAll(g.re)) {
    if (m.index! > last) root.appendChild(document.createTextNode(value.slice(last, m.index)));
    root.appendChild(chipNode(g.token(m)));
    last = m.index! + m[0].length;
  }
  if (last < value.length) root.appendChild(document.createTextNode(value.slice(last)));
}
const paintAll = (root: HTMLElement, g: ChipGrammar) => root.querySelectorAll<HTMLElement>(".cs-chip").forEach((c) => g.paint(c, c.dataset.token ?? ""));

/** the "@word" typed right before the caret, if any */
function atBefore(): { node: Text; start: number; q: string } | null {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== Node.TEXT_NODE) return null;
  const node = sel.anchorNode as Text;
  const m = /(^|[\s(“"'])@(\w*)$/.exec((node.textContent ?? "").slice(0, sel.anchorOffset));
  return m ? { node, start: sel.anchorOffset - m[2].length - 1, q: m[2].toLowerCase() } : null;
}

export default function ChipText({ value, onChange, grammar, paintKey, items, extra, placeholder, label, className, onChipClick, onFocus }: {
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
}) {
  const box = useRef<HTMLDivElement>(null);
  /** the last string this box sent (a value that differs came from outside → rebuild) */
  const mine = useRef<string | null>(null);
  const [at, setAt] = useState<{ start: number; q: string } | null>(null);
  const atNode = useRef<Text | null>(null);
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const g = useRef(grammar);
  useLayoutEffect(() => {
    g.current = grammar;
  });
  const list = at && items ? items.filter((r) => !at.q || r.label.toLowerCase().includes(at.q)) : [];
  const count = at && items ? list.length + (extra ? 1 : 0) : 0;

  // a value from outside: the DOM again from it
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || value === mine.current) return;
    const keep = document.activeElement === el ? caretOf(el) : null;
    build(el, value, g.current);
    mine.current = value;
    paintAll(el, g.current);
    if (keep !== null) placeCaret(el, Math.min(keep, value.length));
  }, [value]);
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

  const put = (token: string) => {
    const el = box.current;
    const node = atNode.current;
    if (!el || !node || !at) return;
    const sel = window.getSelection();
    const end = sel && sel.anchorNode === node ? sel.anchorOffset : at.start + 1 + at.q.length;
    const text = node.textContent ?? "";
    const rest = text.slice(end);
    const gap = !/^[\s.,;:)]/.test(rest);
    const after = document.createTextNode(`${gap ? " " : ""}${rest}`);
    node.textContent = text.slice(0, at.start);
    node.after(chipNode(token), after);
    paintAll(el, g.current);
    const range = document.createRange();
    range.setStart(after, gap ? 1 : 0);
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
    if (at && count) {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") return e.preventDefault(), setHi((h) => (h + 1) % count);
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") return e.preventDefault(), setHi((h) => (h - 1 + count) % count);
      if (e.key === "Escape") return e.preventDefault(), setAt(null);
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        if (hi < list.length) put(list[hi].token);
        else pickExtra();
        return;
      }
    }
    if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
      // a line break as text (never a <div>), so the string is what was typed
      e.preventDefault();
      document.execCommand("insertText", false, "\n");
    }
  };

  return (
    <div className={`cs-prompt${className ? ` ${className}` : ""}`}>
      <div
        ref={box}
        className="cs-pbox"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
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
          if (!["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) look();
        }}
        onClick={(e) => {
          const chip = (e.target as HTMLElement).closest<HTMLElement>(".cs-chip");
          if (chip?.dataset.token && onChipClick) onChipClick(chip.dataset.token);
          look();
        }}
        onFocus={onFocus}
        onBlur={() => setTimeout(() => setAt(null), 150)}
        onPaste={(e) => {
          // plain text only; its tokens become chips
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          const el = box.current;
          if (!el) return;
          const c = caretOf(el);
          const v = serialize(el);
          build(el, v, g.current);
          paintAll(el, g.current);
          if (c !== null) placeCaret(el, c);
          mine.current = v;
          onChange(v);
        }}
      />
      {at && pos && count ? (
        <div className="cs-atmenu" role="listbox" aria-label={label} style={pos} onMouseDown={(e) => e.preventDefault()}>
          {list.map((r, i) => (
            <button key={r.token} type="button" role="option" aria-selected={i === hi} className={i === hi ? "on" : undefined} onMouseEnter={() => setHi(i)} onClick={() => put(r.token)}>
              {r.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.thumb} alt="" />
              ) : r.video ? (
                <video src={`${r.video}#t=0.1`} muted playsInline preload="metadata" />
              ) : null}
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
