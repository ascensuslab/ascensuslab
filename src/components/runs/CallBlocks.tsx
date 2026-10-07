"use client";

// What went in / what came out, drawn (slice S4a, 2026-10-07 — docs/WORKFLOWS_RAW.md "What a run shows"; Daniel: "we have
// to see every call exactly how it is — exactly which text gets into Gemini"). One look for the editor's inspector (a
// node while a run is on the board) and the run view's item detail: a fold per block; an llm step's **Request** — the
// facts line in mono ("Gemini 3.8 Flash · temperature 0.2 · reasoning on · response_format wan_replace_analysis"), then
// the messages as sent: "system" (the whole text, mono, pre-wrap, its own scroll ≤ 40% of the viewport) and "user" (the
// parts in order: a text part as text, a file as a chip "image · face.png · 293 B"); its **Response** — the raw answer
// (mono) and "finish stop · 1210 → 14 tokens · $0.0042"; a script step's inputs / outputs as pretty JSON (a string over
// 2 000 characters folded, "… show all"). Copy on each text box. The words come from callView.ts (pure).

import { useState, type ReactNode } from "react";
import { toast } from "@/components/ui/feedback";
import type { CallView, JsonBox } from "@/components/runs/callView";
import "@/components/runs/call.css";

function copy(text: string, what: string) {
  void navigator.clipboard.writeText(text).then(
    () => toast({ kind: "ok", title: `${what} copied` }),
    () => toast({ kind: "err", title: `Could not copy the ${what.toLowerCase()}` }),
  );
}

function CopyLink({ text, what }: { text: string; what: string }) {
  return (
    <button type="button" className="st-link st-call-copy" onClick={() => copy(text, what)}>
      Copy
    </button>
  );
}

/** a fold: the head (▸ title · sub) and its body while open */
export function CallFold({ title, sub, open, onToggle, children, id }: { title: string; sub?: string | null; open: boolean; onToggle: () => void; children: ReactNode; id?: string }) {
  return (
    <div className={`st-call-fold${open ? " open" : ""}`} data-call={id}>
      <button type="button" className="st-call-fh" aria-expanded={open} onClick={onToggle}>
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span className="t">{title}</span>
        {sub && <span className="s">{sub}</span>}
      </button>
      {open && <div className="st-call-fb">{children}</div>}
    </div>
  );
}

function TextBox({ label, text, what }: { label: string; text: string; what: string }) {
  return (
    <div className="st-call-blk">
      <div className="st-call-bh">
        <span className="l">{label}</span>
        <span className="sp" />
        {text && <CopyLink text={text} what={what} />}
      </div>
      <div className="st-call-box" tabIndex={0}>
        {text || <span className="none">(empty)</span>}
      </div>
    </div>
  );
}

/** "what went in": the facts line, the system text, the user message's parts */
export function CallRequest({ cv, json }: { cv: CallView; json?: unknown }) {
  return (
    <div className="st-call">
      <div className="st-call-facts">
        <span className="num">{cv.head}</span>
        {json !== undefined && <CopyLink text={JSON.stringify(json, null, 2)} what="Request" />}
      </div>
      {cv.system !== null && <TextBox label="system" text={cv.system} what="System text" />}
      <div className="st-call-blk">
        <div className="st-call-bh">
          <span className="l">user</span>
          <span className="sp" />
          {cv.userText && <CopyLink text={cv.userText} what="User message" />}
        </div>
        {cv.user.length === 0 && <span className="st-call-none">(no user message)</span>}
        {cv.user.map((p, i) =>
          p.t === "text" ? (
            <div key={i} className="st-call-box" tabIndex={0}>
              {p.text || <span className="none">(empty)</span>}
            </div>
          ) : (
            <span key={i} className="st-call-file num" title={p.url}>
              {p.chip}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

/** "what came out": the raw answer and its line */
export function CallResponse({ cv }: { cv: CallView }) {
  if (!cv.response) return <span className="st-call-none">No answer stored.</span>;
  return (
    <div className="st-call">
      <TextBox label="content" text={cv.response.content} what="Answer" />
      {cv.response.line && <span className="st-call-line num">{cv.response.line}</span>}
    </div>
  );
}

/** a script's inputs / outputs as JSON (long strings folded) */
export function JsonBlock({ label, box, what }: { label: string; box: JsonBox | null; what: string }) {
  const [all, setAll] = useState(false);
  if (!box) return null;
  return (
    <div className="st-call-blk">
      <div className="st-call-bh">
        <span className="l">{label}</span>
        <span className="sp" />
        <CopyLink text={box.full} what={what} />
      </div>
      <div className="st-call-box json" tabIndex={0}>
        {all || !box.folded ? box.full : box.text}
      </div>
      {box.folded && (
        <button type="button" className="st-link st-call-more" onClick={() => setAll(!all)}>
          {all ? "fold long text" : "… show all"}
        </button>
      )}
    </div>
  );
}
