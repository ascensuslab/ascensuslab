"use client";

// The composer's prompt (Create · Studio, 2026-12-01 — handoff section 3): text with chips for the tags (ChipText). A
// chip is a 16 px thumb + "img1"; it stands for whatever picture is in that place NOW, so its thumb follows the grid; a
// tag no ticked picture answers is marked. Typing @ opens the @ menu: the ticked pictures, big, with their numbers, and
// "+ Add a picture". Pasted text turns @imgN / @vidN into chips. The box grows upward with its text to about half the
// window, then scrolls (CSS).
// TG1 (2026-12-03): one way of writing a tag, @img1 / @vid1 — pasted text is read into it first ("image 1", "@image1",
// "img 1", "<image1>"… → normalizeTags), and the @ menu finds a picture by "image", "picture", "pic", "photo" too.
// OP3 / ST-2 (2026-12-07): the text as typed lives HERE and reaches the page (`onChange`) after a 150 ms pause, at once on
// blur and before ⌘↵ / ⌘Z — a keystroke redraws this box, not the whole Studio. A value from outside (a template, Claude,
// Neon's words, Use again) replaces it at once.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { TAG_RE, normalizeTags, tagWordsOf } from "@/lib/studio/tags";
import ChipText, { type ChipGrammar, type ChipMenuItem } from "./ChipText";
import { liveStill, markDeadStill, stillList, stillsOfPic } from "./stills";

/** how long typing rests before the page gets the text */
const PROMPT_PAUSE_MS = 150;

/** a ticked picture's tag; `poster` = a reel's own still when it is not `<file>.poster.jpg` (StudioPic.poster). AU1: a
 *  sound's ("aud1") has no still (its chip draws the sound's bars) */
export type TagRef = { tag: string; url: string; kind: "image" | "video" | "audio"; poster?: string };

/** VT1: a picture's or a reel's stills, best first (stills.ts); none = a reel off our storage (the video icon), a sound */
export const thumbOfPic = (r: Pick<TagRef, "url" | "kind" | "poster">): string[] => (r.kind === "audio" ? [] : stillsOfPic({ url: r.url, kind: r.kind, ...(r.poster ? { poster: r.poster } : {}) }));

/** paint a chip: its still (the first that loads — never a broken picture; a reel with none shows the video icon), its
 *  words, its state */
export function paintChip(c: HTMLElement, words: string, thumb: string | readonly string[] | null, cls: Record<string, boolean>, title: string) {
  const img = c.querySelector("img");
  if (img) {
    const stills = stillList(thumb);
    const live = liveStill(stills);
    if (live) {
      if (img.getAttribute("src") !== live) img.src = live;
      img.onerror = () => {
        markDeadStill(live);
        paintChip(c, words, stills, cls, title);
      };
    } else {
      img.onerror = null;
      img.removeAttribute("src");
    }
  }
  const t = c.querySelector(".t");
  if (t && t.textContent !== words) t.textContent = words;
  for (const [k, on] of Object.entries(cls)) c.classList.toggle(k, on);
  c.title = title;
}

export default function TagPrompt({ value, onChange, refs, placeholder, onAddPicture, marked, onUndo, flushRef, readOnly }: {
  value: string;
  /** the page's handle on `flush` (its Generate calls it first): set while mounted, null after */
  flushRef?: RefObject<(() => void) | null>;
  onChange: (v: string) => void;
  /** the ticked pictures, in order, with their tags */
  refs: readonly TagRef[];
  placeholder: string;
  /** CSW3: Neon's words, marked; ⌘Z handed to the page first */
  marked?: string | null;
  onUndo?: () => boolean;
  /** the @ menu's "+ Add a picture" */
  onAddPicture: () => void;
  /** EP1: shown, not typed in (an engine writing it now) */
  readOnly?: boolean;
}) {
  const grammar = useMemo<ChipGrammar>(
    () => ({
      re: TAG_RE,
      token: (m) => `@${m[1].toLowerCase()}${Number(m[2])}`,
      normalize: normalizeTags,
      paint: (c, token) => {
        const tag = token.slice(1);
        const r = refs.find((x) => x.tag === tag);
        paintChip(c, tag, r ? thumbOfPic(r) : null, { none: !r, vid: r?.kind === "video", aud: r?.kind === "audio" }, r ? `${tag}: the ${r.kind === "audio" ? "sound" : "picture"} in that place now` : `${tag}: no ticked ${tag.startsWith("aud") ? "sound" : "picture"} has this number`);
      },
    }),
    [refs],
  );
  // the text shown; `sent` = the last one handed to the page (its echo back is not "from outside")
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) {
      setText(value);
      setSent(value);
    }
  }
  const commit = (t: string) => {
    if (t === sent) return;
    setSent(t);
    onChange(t);
  };
  // the pause restarts on a keystroke only (not on every redraw of the page)
  const latest = useRef({ text, sent, commit });
  useLayoutEffect(() => {
    latest.current = { text, sent, commit };
  });
  useEffect(() => {
    if (text === sent) return;
    const id = setTimeout(() => latest.current.commit(latest.current.text), PROMPT_PAUSE_MS);
    return () => clearTimeout(id);
  }, [text, sent]);
  const flush = () => {
    if (text !== sent) flushSync(() => commit(text));
  };
  useLayoutEffect(() => {
    if (!flushRef) return;
    flushRef.current = flush;
  });
  useLayoutEffect(() => {
    // unmounting with keys still held: hand them over (no flushSync during a commit), then let go of the page's handle
    return () => {
      const l = latest.current;
      if (l.text !== l.sent) l.commit(l.text);
      if (flushRef) flushRef.current = null;
    };
  }, [flushRef]);
  const items = useMemo<ChipMenuItem[]>(() => refs.map((r) => ({ token: `@${r.tag}`, label: r.tag, words: tagWordsOf(r.tag), thumb: thumbOfPic(r), video: r.kind === "video" ? r.url : null, ...(r.kind === "audio" ? { audio: true } : {}) })), [refs]);
  return (
    <ChipText
      value={text}
      onChange={setText}
      onFlush={flush}
      grammar={grammar}
      paintKey={refs}
      items={items}
      extra={{ label: "Add a picture", onPick: onAddPicture }}
      placeholder={placeholder}
      label="Prompt"
      marked={marked}
      onUndo={onUndo}
      readOnly={readOnly}
    />
  );
}
