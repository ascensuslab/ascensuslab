"use client";

// A step's prompt with @ to reference its pictures (2026-11-26, Bartolic: "it should have @ and show which image you can
// reference from selected reference"). Typing @ opens the step's ticked pictures in their order, each with its picture
// and the words the model reads for it: a video model's @Image1 … / @Video1, an image model's "image 1" … (Seedream and
// Nano read plain "image N"). ↑ ↓ to move, Enter or Tab to put it in, Esc to close. The tags are the same numbers as
// the tiles above, i.e. exactly what is sent. The list is placed fixed (under the box, or over it near the screen's
// bottom) so a scrolling side panel never clips it.
// CSW1 (2026-12-01): the Studio drops the line under the box (`hint` false: the tags are on the pictures) and gives the
// empty box its words (`placeholder`).

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";

export type PromptRef = { tag: string; label: string; url: string; kind: "image" | "video" };

/** the ticked pictures → their tags, numbered as they are sent (images and videos counted apart). Pure. */
export function promptRefs(pics: readonly { url: string; kind: "image" | "video"; label: string }[], step: "image" | "video"): PromptRef[] {
  let img = 0;
  let vid = 0;
  return pics.map((p) => {
    const n = p.kind === "video" ? ++vid : ++img;
    const tag = step === "video" ? `@${p.kind === "video" ? "Video" : "Image"}${n}` : `${p.kind === "video" ? "video" : "image"} ${n}`;
    return { tag, label: p.label, url: p.url, kind: p.kind };
  });
}

/** the "@word" being typed right before the caret, if any */
function atBefore(text: string, caret: number): { start: number; q: string } | null {
  const m = /(^|[\s(“"'])@([\w]*)$/.exec(text.slice(0, caret));
  return m ? { start: caret - m[2].length - 1, q: m[2].toLowerCase() } : null;
}

export default function PromptBox({ value, onChange, refs, rows = 11, hint = true, placeholder }: {
  value: string;
  onChange: (v: string) => void;
  refs: readonly PromptRef[];
  rows?: number;
  /** the "Type @ to reference a picture: …" line under the box (default on) */
  hint?: boolean;
  /** the empty box's words */
  placeholder?: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [at, setAt] = useState<{ start: number; q: string } | null>(null);
  const [hi, setHi] = useState(0);
  const list = at ? refs.filter((r) => !at.q || `${r.tag} ${r.label}`.toLowerCase().replace(/[@\s]/g, "").includes(at.q)) : [];
  const open = !!at && list.length > 0;
  const [pos, setPos] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const room = Math.min(300, 44 + list.length * 50);
    setPos({ position: "fixed", left: r.left + 8, width: r.width - 16, right: "auto", ...(below >= room + 12 || below > r.top ? { top: r.bottom - 6, bottom: "auto" } : { bottom: window.innerHeight - r.top - 6, top: "auto" }) });
  }, [open, list.length]);

  const look = (el: HTMLTextAreaElement) => {
    const a = el.selectionStart === el.selectionEnd ? atBefore(el.value, el.selectionStart) : null;
    setAt(a);
    setHi(0);
  };
  const put = (r: PromptRef) => {
    const el = box.current;
    if (!el || !at) return;
    const end = el.selectionStart;
    const after = value.slice(end);
    const text = `${value.slice(0, at.start)}${r.tag}${/^[\s.,;:)]/.test(after) ? "" : " "}`;
    onChange(text + after);
    setAt(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  };

  return (
    <div className="bp-pbox">
      <textarea
        ref={box}
        className="bp-prompt"
        value={value}
        rows={rows}
        placeholder={placeholder}
        spellCheck={false}
        aria-label="Prompt"
        aria-autocomplete="list"
        aria-expanded={open}
        onChange={(e) => {
          onChange(e.target.value);
          look(e.target);
        }}
        onClick={(e) => look(e.currentTarget)}
        onBlur={() => setTimeout(() => setAt(null), 150)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setHi((h) => (h + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            put(list[Math.min(hi, list.length - 1)]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            setAt(null);
          }
        }}
      />
      {open ? (
        <div className="bp-atlist" role="listbox" aria-label="Reference a picture" style={pos ?? undefined}>
          <div className="hd">Reference a picture · the ticked ones, in order</div>
          {list.map((r, i) => (
            <button
              key={r.tag}
              type="button"
              role="option"
              aria-selected={i === hi}
              className={i === hi ? "on" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHi(i)}
              onClick={() => put(r)}
            >
              <span className="th" style={{ position: "relative" }}>{r.kind === "video" ? <VideoStill src={r.url} thumbWidth={200} hoverPlay={false} /> : <img src={thumbUrl(r.url, 200)} onError={thumbFallback} alt="" loading="lazy" />}</span>
              <span className="tg">{r.tag}</span>
              <span className="lb">{r.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {hint && refs.length ? (
        <div className="bp-athint">
          Type @ to reference a picture:{" "}
          {refs.map((r, i) => (
            <span key={r.tag}>
              {i ? " · " : ""}
              <b>{r.tag}</b> {r.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
