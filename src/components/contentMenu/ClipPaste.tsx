"use client";

// CX1 · the Studio's side of the clip: its bar is the paste target (clip.ts useClipTarget — the content menu's « Put in the
// bar » lands there too), ⌘V / Ctrl+V outside a field puts the clip in the bar (where each fits, as a drag would:
// useBar landAll), and the title row shows what the clip holds with Paste and × (desktop; nothing to show when it is empty).

import { useCallback, useEffect } from "react";
import { useBar } from "@/components/studio/play/source/useBar";
import { thumbUrl } from "@/lib/thumb";
import { clearClip, clipNow, useClip, useClipTarget } from "./clip";
import { clipWords } from "./contentModel";

const WORDS = {
  paste: "Paste",
  tip: (what: string) => `Put the copied ${what} in the bar (⌘V)`,
  clear: "Clear the clip",
};

/** a key press that belongs to a field (typing, its own paste) */
const inField = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.matches("input, textarea, select") || !!t.closest("[contenteditable='true']"));

export default function ClipPaste() {
  const clip = useClip();
  const { landAll, phone } = useBar();
  useClipTarget(landAll);
  const paste = useCallback(() => {
    const c = clipNow();
    if (c) void landAll(c.items.map((it) => it.bar));
  }, [landAll]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "v") return;
      // a field keeps its paste; a layer over the Studio (the Lightbox, a dialog) keeps its keys
      if (inField(e.target) || document.querySelector("[aria-modal='true']")) return;
      if (!clipNow()) return;
      e.preventDefault();
      paste();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paste]);
  if (!clip || phone) return null;
  const what = clipWords(clip.items);
  const shown = clip.items.slice(0, 3);
  return (
    <span className="cm-clip" data-clip={clip.items.length}>
      <button type="button" className="go" title={WORDS.tip(what)} onClick={paste} data-clip-paste>
        <span className="ths" aria-hidden>
          {shown.map((it, i) =>
            it.still ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={thumbUrl(it.still, 64)} alt="" />
            ) : (
              <span key={i} />
            ),
          )}
        </span>
        {WORDS.paste}
        <span className="w">{what}</span>
      </button>
      <button type="button" className="x" title={WORDS.clear} aria-label={WORDS.clear} onClick={clearClip} data-clip-clear>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </span>
  );
}
