"use client";

// The prompt (slice ST1, 2026-10-17 — CHANGES §4.3): ONE plain-text field drawn with its section headings styled, the
// @tokens as chips carrying a 14 px thumb of the picture NOW in their slot (a swap updates the chip in place, never a new
// Prepare), and the text that differs from what Prepare wrote marked with --m-mark. The value stays PLAIN TEXT: copy and
// paste carry the words; a chip is its token.
// How (no dependency): a contenteditable whose markup is drawn from the value (studioView.segmentsOf → HTML; the chips are
// contenteditable=false spans with their token in data-tok), read back by a serializer (text nodes + the chips' tokens),
// and the caret kept by its offset in the plain text across every redraw. Enter and paste insert plain text by offset;
// an IME composition is never redrawn mid-word.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { segmentsOf } from "@/components/studio/studioView";
import type { TokenSlot } from "@/components/studio/prepareView";

export type SlotThumbs = Partial<Record<TokenSlot, { thumb: string | null; title: string }>>;
/** a chip per token TEXT ("@Image5" → the prop in it — the Wan job's @ order with a background and props, ST3's scope
 *  extension); it wins over the static slot of the token */
export type TokenThumbs = Record<string, { thumb: string | null; title: string }>;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** the value → the editor's markup (pure; the golden draws it) */
export function promptHtml(text: string, prepared: string | null, slots: SlotThumbs, emptyTitle: string, byTok?: TokenThumbs | null): string {
  const segs = segmentsOf(text, prepared);
  let html = "";
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.kind === "tok") {
      const slot = byTok?.[s.text] ?? (s.slot ? slots[s.slot] : undefined);
      const empty = !slot || (!slot.thumb && s.slot !== "voice");
      const title = empty ? emptyTitle : slot!.title;
      const img = slot?.thumb ? `<img src="${esc(slot.thumb)}" alt="" draggable="false">` : "";
      html += `<span class="tk${empty ? " empty" : ""}${s.mark ? " mk" : ""}" contenteditable="false" data-tok="${esc(s.text)}" title="${esc(title)}">${img}${esc(s.text)}</span>`;
      continue;
    }
    if (s.head) {
      // the heading on its own line; the one space / line end after its colon kept in the text, not drawn
      html += `<span class="h${s.mark ? " mk" : ""}">${esc(s.text)}</span>`;
      const next = segs[i + 1];
      if (next && next.kind === "text" && !next.head && /^[ \n]/.test(next.text)) {
        html += `<span class="hs">${next.text[0]}</span>`;
        segs[i + 1] = { ...next, text: next.text.slice(1) };
      }
      continue;
    }
    if (!s.text) continue;
    html += s.mark ? `<span class="mk">${esc(s.text)}</span>` : esc(s.text);
  }
  return html;
}

/** the editor's DOM → the plain text (text nodes; a chip = its token; a <br> / a block = a line end) */
export function serialize(root: Node): string {
  let out = "";
  const walk = (n: Node) => {
    n.childNodes.forEach((c) => {
      if (c.nodeType === 3) out += (c as Text).data;
      else if (c.nodeType === 1) {
        const el = c as HTMLElement;
        if (el.dataset?.tok) out += el.dataset.tok;
        else if (el.tagName === "BR") out += "\n";
        else if (el.tagName === "IMG") return;
        else {
          const block = el.tagName === "DIV" || el.tagName === "P";
          if (block && out && !out.endsWith("\n")) out += "\n";
          walk(el);
        }
      }
    });
  };
  walk(root);
  return out === "\n" ? "" : out;
}

/** the caret's (or a selection's) offsets in the plain text */
function offsetsOf(root: HTMLElement): [number, number] | null {
  const sel = typeof window !== "undefined" ? window.getSelection() : null;
  if (!sel || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;
  const at = (node: Node, off: number) => {
    const pre = document.createRange();
    pre.selectNodeContents(root);
    pre.setEnd(node, off);
    const box = document.createElement("div");
    box.appendChild(pre.cloneContents());
    const s = serialize(box);
    return s.length;
  };
  return [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
}
/** put the caret at a plain-text offset (a chip is atomic: an offset inside it lands after it) */
function placeCaret(root: HTMLElement, offset: number): void {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  let acc = 0;
  let placed = false;
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (placed) return;
      if (c.nodeType === 3) {
        const len = (c as Text).data.length;
        if (offset <= acc + len) {
          range.setStart(c, Math.max(0, offset - acc));
          placed = true;
          return;
        }
        acc += len;
      } else if (c.nodeType === 1) {
        const el = c as HTMLElement;
        if (el.dataset?.tok) {
          acc += el.dataset.tok.length;
          if (offset <= acc) {
            range.setStartAfter(el);
            placed = true;
            return;
          }
        } else if (el.tagName !== "IMG") walk(el);
      }
    }
  };
  walk(root);
  if (!placed) {
    range.selectNodeContents(root);
    range.collapse(false);
  } else range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

export default function PromptEditor({ value, prepared, slots, byTok = null, placeholder, emptyTitle, disabled, phone = false, onChange }: {
  value: string;
  /** the chips by token text (Wan with a background / props — the job's @ order); null = by slot only */
  byTok?: TokenThumbs | null;
  /** the prepared text (the marks are against it); null = typed by hand, nothing marked */
  prepared: string | null;
  slots: SlotThumbs;
  placeholder: string;
  emptyTitle: string;
  /** running / preparing: read only */
  disabled: boolean;
  phone?: boolean;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const caretAfter = useRef<number | null>(null);
  const html = useMemo(() => promptHtml(value, prepared, slots, emptyTitle, byTok), [value, prepared, slots, emptyTitle, byTok]);

  // draw the markup when it differs from what is there (after typing, the browser's own DOM is replaced by the
  // canonical one, the caret kept by its offset)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || composing.current) return;
    if (el.innerHTML === html) {
      if (caretAfter.current !== null && document.activeElement === el) placeCaret(el, caretAfter.current);
      caretAfter.current = null;
      return;
    }
    const focused = document.activeElement === el;
    const at = caretAfter.current ?? (focused ? (offsetsOf(el)?.[1] ?? null) : null);
    el.innerHTML = html;
    if (focused && at !== null) placeCaret(el, at);
    caretAfter.current = null;
  }, [html]);

  const read = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const next = serialize(el);
    if (next !== value) {
      caretAfter.current = offsetsOf(el)?.[1] ?? null;
      onChange(next);
    }
  }, [value, onChange]);

  const insert = useCallback(
    (s: string) => {
      const el = ref.current;
      if (!el) return;
      const o = offsetsOf(el) ?? [value.length, value.length];
      const [a, b] = o[0] <= o[1] ? o : [o[1], o[0]];
      caretAfter.current = a + s.length;
      onChange(value.slice(0, a) + s + value.slice(b));
    },
    [value, onChange],
  );

  // the field never scrolls the page on a redraw; the scroll position of its pane stays
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const end = () => {
      composing.current = false;
      read();
    };
    const start = () => {
      composing.current = true;
    };
    el.addEventListener("compositionstart", start);
    el.addEventListener("compositionend", end);
    return () => {
      el.removeEventListener("compositionstart", start);
      el.removeEventListener("compositionend", end);
    };
  }, [read]);

  return (
    <div
      ref={ref}
      className={`sv-prompt${phone ? " phone" : ""}${disabled ? " off" : ""}`}
      role="textbox"
      aria-multiline="true"
      aria-label="Prompt"
      aria-readonly={disabled}
      contentEditable={!disabled}
      suppressContentEditableWarning
      spellCheck={false}
      data-empty={value ? undefined : "true"}
      data-placeholder={placeholder}
      data-prompt
      onInput={() => !composing.current && read()}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !composing.current) {
          e.preventDefault();
          insert("\n");
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        insert(e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"));
      }}
      onCopy={(e) => {
        const el = ref.current;
        const o = el ? offsetsOf(el) : null;
        if (!o) return;
        e.preventDefault();
        const [a, b] = o[0] <= o[1] ? o : [o[1], o[0]];
        e.clipboardData.setData("text/plain", value.slice(a, b));
      }}
      onCut={(e) => {
        const el = ref.current;
        const o = el ? offsetsOf(el) : null;
        if (!o || disabled) return;
        e.preventDefault();
        const [a, b] = o[0] <= o[1] ? o : [o[1], o[0]];
        e.clipboardData.setData("text/plain", value.slice(a, b));
        caretAfter.current = a;
        onChange(value.slice(0, a) + value.slice(b));
      }}
      onDrop={(e) => e.preventDefault()}
    />
  );
}
