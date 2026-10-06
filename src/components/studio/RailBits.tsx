"use client";

// Lightbox-rail pieces shared by Studio's and History's rails (R13, Daniel: "displays the actual
// prompt as well, and when clicking on the references it should just open them in new tab").
//   inputWhat(u)    — "Subject 1's body" / "the background" / "“the red bag”" / "the clip"
//   <InputLink>     — one exact-input thumb as a link to its ORIGINAL (full res) in a new tab
//   <ShippedPrompt> — the prompt that went to Wan (params.prompt: the hand edit when
//                     params.promptEdited, else the composed one) in a scrolling box + Copy
// Lit tokens (grid-groups 2026-09-29, the bar's mechanism — PromptText `litTokens`): Studio's rail
// passes `tags` — the prompt's input tags render as TokenChips (@Video1 / @ImageN for Wan, the BFS
// prompt's <imageN> for a swap) — and `lit`, the tag of the input thumb under the pointer
// (InputLink `onHover`), whose every occurrence is lit (.st-tok.lit); the box scrolls its first lit
// tag into view when none shows (the box only — the rail never moves under the pointer). Without
// `tags` (History, Bulk) the text is plain, as before.
//   <WhyFold>       — job notes (2026-10-06, the designer's round 4 "Job notes"; src/lib/jobNotes.ts): a fold under
//                     the shipped-prompt fold (History's side panel and lightbox rail). Closed: "Why: <author>: <note>"
//                     on one line, cut with an ellipsis; open: that line in full, the author line ("agent · mac" /
//                     "you"), then Notes · Extra instruction · Outfit (· Pose) as label / value rows. Absent when
//                     jobNotes has nothing. The fold is .st-lbwritten's (the swap rail's Written prompt).

import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { toast } from "@/components/ui/feedback";
import TokenChip from "@/components/bar/TokenChip";
import { whyLine, type JobNotes } from "@/lib/jobNotes";
import type { WanUpload } from "@/lib/wan/types";

const ROLE: Record<WanUpload["role"], string> = {
  video: "the clip",
  face: "face",
  body: "body",
  expressions: "expression sheet",
  outfit: "outfit",
  background: "the background",
  prop: "prop",
};

/** What an upload is, in words, for a tooltip. */
export function inputWhat(u: Pick<WanUpload, "role" | "char" | "label">): string {
  if (u.role === "prop") return u.label?.trim() ? `“${u.label.trim()}”` : "a prop";
  if (u.char === null || u.char === undefined) return ROLE[u.role];
  return `Subject ${u.char + 1}’s ${ROLE[u.role]}`;
}

/** One exact input as a link to its original (never the thumb) in a new tab. `onHover` hears the
 *  pointer come in (true) and leave (false) — the rail lights the input's tag in the prompt. */
export function InputLink({ url, token, what, className, onHover, children }: {
  url: string;
  token: string;
  what?: string;
  className?: string;
  onHover?: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onMouseEnter={onHover ? () => onHover(true) : undefined}
      onMouseLeave={onHover ? () => onHover(false) : undefined}
      title={`open full size · ${token}${what ? ` · ${what}` : ""}`}
      aria-label={`open ${token}${what ? ` (${what})` : ""} full size in a new tab`}
    >
      {children}
    </a>
  );
}

/** The input tags a prompt names: a Wan prompt's @Video1 / @ImageN, a swap prompt's <imageN>. */
export type PromptTags = "wan" | "swap";
const TAG_RE: Record<PromptTags, RegExp> = { wan: /@(?:Video|Image)\d+/g, swap: /<image\d+>/gi };

/** The text with its tags as chips, the ones equal to `lit` (any case) lit. */
function withChips(text: string, tags: PromptTags, lit: string | null | undefined): ReactNode[] {
  const want = lit?.toLowerCase() ?? null;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TAG_RE[tags])) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(<TokenChip key={at} token={m[0]} lit={want !== null && m[0].toLowerCase() === want} />);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The prompt that shipped, full text, scrollable, with Copy and the hand-edited marker. `tags`: its
 *  input tags as chips, the `lit` one lit (see the header); Copy always copies the plain text. */
export function ShippedPrompt({ params, tags, lit, label = "Prompt" }: {
  params: Record<string, unknown> | null | undefined;
  tags?: PromptTags;
  lit?: string | null;
  /** the box's heading (the Bulk › Photos monitor's detail: "Written prompt") */
  label?: string;
}) {
  const text = typeof params?.prompt === "string" ? params.prompt.replace(/\s+$/, "") : "";
  const box = useRef<HTMLDivElement | null>(null);
  // a lit tag out of sight: scroll the box (only the box) so the first one sits a third of the way
  // down the part of it that shows (the rail's own scroll may cut the box off at the bottom)
  useEffect(() => {
    const el = box.current;
    if (!el || !lit) return;
    const chips = [...el.querySelectorAll<HTMLElement>(".st-tok.lit")];
    if (!chips.length) return;
    let top = el.getBoundingClientRect().top;
    let bottom = top + el.clientHeight;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === "visible") continue;
      const r = p.getBoundingClientRect();
      top = Math.max(top, r.top);
      bottom = Math.min(bottom, r.bottom);
    }
    if (bottom - top < 24) return; // the box is out of sight itself: the rail is not moved
    const seen = chips.some((c) => {
      const r = c.getBoundingClientRect();
      return r.top >= top && r.bottom <= bottom;
    });
    if (seen) return;
    const y = el.scrollTop + chips[0].getBoundingClientRect().top - top - (bottom - top) / 3;
    el.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }, [lit, tags]);
  if (!text) return null;
  const edited = params?.promptEdited === true;
  const copy = () => {
    const fail = () => toast({ title: "Copy failed", detail: "select the text and press ⌘C" });
    try {
      navigator.clipboard.writeText(text).then(() => toast({ kind: "ok", title: "Prompt copied" }), fail);
    } catch {
      fail();
    }
  };
  return (
    <div className="st-lbprompt">
      <div className="hd">
        <span className="k">{label}</span>
        {edited && <span className="ed">hand-edited</span>}
        <span className="st-spacer" />
        <button type="button" className="st-link" onClick={copy}>
          Copy
        </button>
      </div>
      <div ref={box} className="txt" tabIndex={0} aria-label="the prompt that was sent">
        {tags ? withChips(text, tags, lit) : text}
      </div>
    </div>
  );
}

/** The job's "Why" fold (see the header): `notes` = jobNotes(row.params); null = nothing is drawn. */
export function WhyFold({ notes }: { notes: JobNotes | null }) {
  if (!notes) return null;
  return (
    <details className="st-lbwritten st-why" data-why>
      <summary>
        <span className="ln">
          <b>Why:</b> {whyLine(notes)}
        </span>
      </summary>
      <div className="bd">
        <span className="by">{notes.author}</span>
        {notes.pairs.length > 0 && (
          <dl className="st-lbrows">
            {notes.pairs.map((p) => (
              <Fragment key={p.label}>
                <dt>{p.label}</dt>
                <dd>{p.value}</dd>
              </Fragment>
            ))}
          </dl>
        )}
      </div>
    </details>
  );
}
