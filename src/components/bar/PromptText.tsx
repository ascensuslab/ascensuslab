"use client";

// The composed prompt, readable and editable in place (REDESIGN_2026-09 §4; Studio's Prompt
// view and the gear sheet's right column). Reading mode renders the text with its @Video1 /
// @ImageN tokens as chips (the hovered input's tokens lit), every Gemini-filled string
// underlined dotted, the user's extra instruction tinted, and the section heads ("Task:",
// "References:", … — a paragraph's opening words up to its first ":") in 600 --text.
// A click swaps in a <textarea> with the same text. Marks are cosmetic: a substring search
// on the composed text — a hand-edited text renders plain (tokens still chips).
// Pure and props-driven: the parent owns the text, the composed original and the edit path
// (promptOverride — docs/REDESIGN_2026-09.md §0.2).

import { useMemo, useState, type ReactNode } from "react";
import TokenChip from "./TokenChip";

export const PROMPT_MAX = 20_000;

export type PromptMarks = {
  /** strings Gemini filled in (Replaces / Keeps / Notes / Changes / Body…) */
  gemini: string[];
  /** the user's extra instruction, verbatim */
  user: string;
};

export type PromptTextProps = {
  text: string;
  /** the composed prompt; when `text` differs the prompt is hand-edited */
  composed?: string;
  marks?: PromptMarks;
  /** tokens to light (the hovered input's) */
  litTokens?: string[];
  editable?: boolean;
  onChange?: (text: string) => void;
  onReset?: () => void;
  onCopy?: () => void;
  /** the character count shown (defaults to text.length) */
  count?: number;
  /** header title / sub — the Studio defaults are the design's copy */
  title?: ReactNode;
  sub?: ReactNode;
  /** bigger type (the gear sheet) */
  large?: boolean;
  /** no header row (the sheet draws its own) */
  bare?: boolean;
};

const TOKEN_RE = /@(?:Video|Image)\d+/g;
// a paragraph's opening words up to its first ":" — no @, no ".", ≤ 100 characters
const HEAD_RE = /^[A-Z][^:\n@.]{0,100}:/;

// 0 = plain
const HEAD = 1;
const GEM = 2;
const MINE = 3;

function paint(style: Uint8Array, text: string, needle: string, kind: number) {
  const n = needle.trim();
  if (n.length < 3) return;
  for (let i = text.indexOf(n); i !== -1; i = text.indexOf(n, i + n.length)) {
    style.fill(kind, i, i + n.length);
  }
}

/** Split the text into styled runs; tokens inside any run become chips. */
function renderRuns(text: string, marks: PromptMarks | undefined, lit: Set<string>, plain: boolean): ReactNode[] {
  const style = new Uint8Array(text.length);
  // section heads: at the start of the text or after a blank line / newline
  for (let i = 0; i < text.length; i = text.indexOf("\n", i) + 1 || text.length) {
    const m = HEAD_RE.exec(text.slice(i, i + 110));
    if (m) style.fill(HEAD, i, i + m[0].length);
  }
  if (!plain && marks) {
    for (const g of marks.gemini) paint(style, text, g, GEM);
    if (marks.user) paint(style, text, marks.user, MINE);
  }
  const out: ReactNode[] = [];
  let k = 0;
  for (let i = 0; i < text.length; ) {
    let j = i + 1;
    while (j < text.length && style[j] === style[i]) j++;
    const run = text.slice(i, j);
    const parts: ReactNode[] = [];
    let last = 0;
    for (const m of run.matchAll(TOKEN_RE)) {
      const at = m.index ?? 0;
      if (at > last) parts.push(run.slice(last, at));
      parts.push(<TokenChip key={`t${k++}`} token={m[0]} lit={lit.has(m[0])} />);
      last = at + m[0].length;
    }
    if (last < run.length) parts.push(run.slice(last));
    const cls = style[i] === HEAD ? "hd" : style[i] === GEM ? "gm" : style[i] === MINE ? "me" : null;
    out.push(cls ? <span key={`r${k++}`} className={cls}>{parts}</span> : <span key={`r${k++}`}>{parts}</span>);
    i = j;
  }
  return out;
}

export default function PromptText({
  text,
  composed,
  marks,
  litTokens,
  editable,
  onChange,
  onReset,
  onCopy,
  count,
  title = "Prompt template",
  sub = "click to edit · slots fill in when you generate",
  large,
  bare,
}: PromptTextProps) {
  const [editing, setEditing] = useState(false);
  const edited = composed !== undefined && text !== composed;
  const lit = useMemo(() => new Set(litTokens ?? []), [litTokens]);
  const runs = useMemo(
    () => (editing ? null : renderRuns(text, marks, lit, edited)),
    [editing, text, marks, lit, edited],
  );
  const n = count ?? text.length;

  return (
    <div className={`st-prompt${large ? " lg" : ""}`}>
      {!bare && (
        <div className="st-prompt-head">
          <span className="h">{title}</span>
          <span className="s" title="Edits apply to this video only">{sub}</span>
          {edited && <span className="ed">hand-edited · this video only</span>}
          <span className="st-spacer" />
          <span className="st-count">
            {n.toLocaleString("en-US")} / {PROMPT_MAX.toLocaleString("en-US")}
          </span>
          {onReset && (
            <button type="button" className="st-link" onClick={onReset} disabled={!edited && composed !== undefined}>
              Reset
            </button>
          )}
          {onCopy && (
            <button type="button" className="st-link" onClick={onCopy}>
              Copy
            </button>
          )}
        </div>
      )}
      {editing && editable ? (
        <textarea
          className="st-prompt-text"
          value={text}
          spellCheck={false}
          autoFocus
          maxLength={PROMPT_MAX}
          aria-label="Prompt"
          onChange={(e) => onChange?.(e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setEditing(false);
            }
          }}
        />
      ) : (
        <div
          className="st-prompt-text"
          role={editable ? "button" : undefined}
          tabIndex={editable ? 0 : undefined}
          title={editable ? "Click to edit · edits apply to this video only" : undefined}
          onClick={() => editable && setEditing(true)}
          onKeyDown={(e) => {
            if (editable && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              setEditing(true);
            }
          }}
        >
          {runs}
        </div>
      )}
    </div>
  );
}
