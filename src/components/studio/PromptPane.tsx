"use client";

// The prompt, readable and editable in place (docs/REDESIGN_2026-09.md §0.2 + §5 R1): the bar's
// pane in Prompt mode (`headless` — BarPane draws the heading line; round 2, 2026-09-26) and the
// gear sheet's right column share this. Reading mode = the composed prompt
// with its legend (dotted = what Gemini filled, chip = an input's token — the hovered input's
// lit —, tinted = the extra instruction); a click edits it (useWanVideo.setPromptText = the
// per-video promptOverride, checked live by checkPromptOverride; Gemini never runs over it);
// Reset returns to the composed prompt. While the edit stands and the composed prompt moved
// on, a note says so. The edit is the user's call: only an empty or over-long text blocks
// Generate; tokens it skips or names without an upload are a quiet hint line, nothing more.

import { useMemo } from "react";
import { toast } from "@/components/ui/feedback";
import PromptText from "@/components/bar/PromptText";
import { normalizeUser } from "@/lib/wan/compose";
import type { WanVideoState } from "@/components/studio/useWanVideo";

/** Copy the prompt; a toast says how it went (the header copy stays as written). */
export function copyPrompt(text: string) {
  const fail = () => toast({ title: "Copy failed", detail: "select the text and press ⌘C" });
  try {
    navigator.clipboard.writeText(text).then(() => toast({ kind: "ok", title: "Prompt copied" }), fail);
  } catch {
    fail();
  }
}

export default function PromptPane({ v, lit, large, headless }: {
  v: WanVideoState;
  lit: string[];
  large?: boolean;
  /** no heading line (the bar's pane has its own) */
  headless?: boolean;
}) {
  const bare = large || headless;
  const marks = useMemo(() => ({ gemini: v.geminiMarks, user: normalizeUser(v.extra) }), [v.geminiMarks, v.extra]);
  const text = v.promptText;
  return (
    <div className="st-promptpane">
      {/* the editor stays mounted while an edit is in progress, even an EMPTY one — the user must
          be able to clear the prompt and type a new one (R6, Daniel: "once its empty i just cant
          type in it"); the reason text only shows before there is any prompt at all */}
      {text || v.promptEdited ? (
        <PromptText
          text={text}
          composed={v.composed || undefined}
          marks={marks}
          litTokens={lit}
          editable
          onChange={v.setPromptText}
          onReset={bare ? undefined : v.resetPrompt}
          onCopy={bare ? undefined : () => copyPrompt(text.replace(/\s+$/, ""))}
          large={large}
          bare={bare}
        />
      ) : (
        <div className={`st-prompt${large ? " lg" : ""}`}>
          {!bare && (
            <div className="st-prompt-head">
              <span className="h">Prompt template</span>
              <span className="s" title="Edits apply to this video only">click to edit · slots fill in when you generate</span>
            </div>
          )}
          <div className="st-prompt-text st-prompt-empty">{v.promptIssue ?? "Add the clip and a character: the prompt fills in from them."}</div>
        </div>
      )}
      {v.promptStale && <span className="st-pnote">the composed prompt changed since (Reset to see it)</span>}
      {v.promptEdited && v.promptIssue && <span className="st-pnote bad">{v.promptIssue}</span>}
      {v.promptEdited && v.promptHint.length > 0 && (
        <span className="st-phint">{v.promptHint.join(" · ")}</span>
      )}
    </div>
  );
}
