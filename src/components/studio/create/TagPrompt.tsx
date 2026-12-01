"use client";

// The composer's prompt (Create · Studio, 2026-12-01 — handoff section 3): text with chips for the tags. A chip is a
// 16 px thumb + "img1"; it stands for whatever picture is in that place NOW, so its thumb follows the grid. Typing @
// opens the @ menu: the ticked pictures, big, with their numbers, and "+ Add a picture". Pasted text turns @imgN / @vidN
// into chips. The box grows upward with its text to about half the window, then scrolls (CSS).
//
// The value is a plain string ("@img2 is her face…"); the DOM is rebuilt from it only when it changes from outside
// (a template, Use these inputs) or after a paste, with the caret kept at its place in the string.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { TAG_RE } from "@/lib/studio/tags";
import { thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";

export type TagRef = { tag: string; url: string; kind: "image" | "video" };

/** a picture's thumb; a reel's poster (none for a reel off our storage: the chip shows ▶) */
const thumbOf = (r: TagRef): string | null => (r.kind === "video" ? posterUrlOf(r.url) : thumbUrl(r.url, 200));

/** the string the box's DOM holds (a chip → @img2; a line break → \n) */
function serialize(el: Node): string {
  let out = "";
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent ?? "";
    else if (n instanceof HTMLElement) {
      if (n.dataset.tag) out += `@${n.dataset.tag}`;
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
  const frag = r.cloneContents();
  const box = document.createElement("div");
  box.appendChild(frag);
  return serialize(box).length;
}
/** the caret put back at place `at` of the serialized string */
function placeCaret(root: HTMLElement, at: number) {
  let left = at;
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  for (const n of Array.from(root.childNodes)) {
    const len = n.nodeType === Node.TEXT_NODE ? (n.textContent ?? "").length : n instanceof HTMLElement && n.dataset.tag ? n.dataset.tag.length + 1 : 1;
    if (left <= len && n.nodeType === Node.TEXT_NODE) {
      range.setStart(n, left);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    if (left < len || (left === len && n.nextSibling === null)) {
      range.setStartAfter(n);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    left -= len;
  }
  range.selectNodeContents(root);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

function chipNode(tag: string): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = "cs-chip";
  s.contentEditable = "false";
  s.dataset.tag = tag;
  const img = document.createElement("img");
  img.alt = "";
  s.appendChild(img);
  s.appendChild(document.createTextNode(tag));
  return s;
}
/** the box's DOM from a string: text + chips */
function build(root: HTMLElement, value: string) {
  root.textContent = "";
  let last = 0;
  for (const m of value.matchAll(TAG_RE)) {
    if (m.index! > last) root.appendChild(document.createTextNode(value.slice(last, m.index)));
    root.appendChild(chipNode(`${m[1].toLowerCase()}${Number(m[2])}`));
    last = m.index! + m[0].length;
  }
  if (last < value.length) root.appendChild(document.createTextNode(value.slice(last)));
}
/** each chip's thumb from the picture now in its place; a tag no ticked picture answers is marked */
function paintChips(root: HTMLElement, refs: readonly TagRef[]) {
  root.querySelectorAll<HTMLElement>(".cs-chip").forEach((c) => {
    const r = refs.find((x) => x.tag === c.dataset.tag);
    const img = c.querySelector("img");
    const src = r ? thumbOf(r) : null;
    if (img) {
      if (src) img.src = src;
      else img.removeAttribute("src");
    }
    c.classList.toggle("none", !r);
    c.classList.toggle("vid", r?.kind === "video");
    c.title = r ? `${c.dataset.tag}: the picture in that place now` : `${c.dataset.tag}: no ticked picture has this number`;
  });
}

/** the "@word" typed right before the caret, if any */
function atBefore(): { node: Text; start: number; q: string } | null {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== Node.TEXT_NODE) return null;
  const node = sel.anchorNode as Text;
  const m = /(^|[\s(“"'])@(\w*)$/.exec((node.textContent ?? "").slice(0, sel.anchorOffset));
  return m ? { node, start: sel.anchorOffset - m[2].length - 1, q: m[2].toLowerCase() } : null;
}

export default function TagPrompt({ value, onChange, refs, placeholder, onAddPicture }: {
  value: string;
  onChange: (v: string) => void;
  /** the ticked pictures, in order, with their tags */
  refs: readonly TagRef[];
  placeholder: string;
  /** the @ menu's "+ Add a picture" */
  onAddPicture: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** the last string this box sent (a value that differs came from outside → rebuild) */
  const mine = useRef<string | null>(null);
  const [at, setAt] = useState<{ start: number; q: string } | null>(null);
  const atNode = useRef<Text | null>(null);
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const list = at ? refs.filter((r) => !at.q || r.tag.includes(at.q)) : [];
  const items = at ? list.length + 1 : 0;

  // a value from outside: the DOM again from it
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || value === mine.current) return;
    const keepCaret = document.activeElement === el ? caretOf(el) : null;
    build(el, value);
    mine.current = value;
    paintChips(el, refs);
    if (keepCaret !== null) placeCaret(el, Math.min(keepCaret, value.length));
    // refs: painted by the effect below too
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  useEffect(() => {
    if (box.current) paintChips(box.current, refs);
  }, [refs]);

  const emit = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const v = serialize(el);
    mine.current = v;
    onChange(v);
  }, [onChange]);

  const look = () => {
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

  const put = (r: TagRef) => {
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
    node.after(chipNode(r.tag), after);
    paintChips(el, refs);
    const range = document.createRange();
    range.setStart(after, gap ? 1 : 0);
    range.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(range);
    setAt(null);
    emit();
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (at && items) {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") return e.preventDefault(), setHi((h) => (h + 1) % items);
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") return e.preventDefault(), setHi((h) => (h - 1 + items) % items);
      if (e.key === "Escape") return e.preventDefault(), setAt(null);
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        if (hi < list.length) put(list[hi]);
        else {
          setAt(null);
          onAddPicture();
        }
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
    <div className="cs-prompt">
      <div
        ref={box}
        className="cs-pbox"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Prompt"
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
        onClick={look}
        onBlur={() => setTimeout(() => setAt(null), 150)}
        onPaste={(e) => {
          // plain text only; its @imgN / @vidN become chips
          e.preventDefault();
          const t = e.clipboardData.getData("text/plain");
          document.execCommand("insertText", false, t);
          const el = box.current;
          if (!el) return;
          const c = caretOf(el);
          const v = serialize(el);
          build(el, v);
          paintChips(el, refs);
          if (c !== null) placeCaret(el, c);
          mine.current = v;
          onChange(v);
        }}
      />
      {at && pos ? (
        <div className="cs-atmenu" role="listbox" aria-label="Tag a picture" style={pos} onMouseDown={(e) => e.preventDefault()}>
          {list.map((r, i) => (
            <button key={r.tag} type="button" role="option" aria-selected={i === hi} className={i === hi ? "on" : undefined} onMouseEnter={() => setHi(i)} onClick={() => put(r)}>
              {r.kind === "video" && !thumbOf(r) ? (
                <video src={`${r.url}#t=0.1`} muted playsInline preload="metadata" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbOf(r) ?? undefined} alt="" />
              )}
              <span className="n">{r.tag}</span>
            </button>
          ))}
          <button
            type="button"
            role="option"
            aria-selected={hi === list.length}
            className={`add${hi === list.length ? " on" : ""}`}
            onMouseEnter={() => setHi(list.length)}
            onClick={() => {
              setAt(null);
              onAddPicture();
            }}
          >
            <span className="p">+</span>
            <span className="n">Add a picture</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
