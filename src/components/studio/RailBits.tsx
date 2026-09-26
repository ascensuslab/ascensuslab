"use client";

// Lightbox-rail pieces shared by Studio's and History's rails (R13, Daniel: "displays the actual
// prompt as well, and when clicking on the references it should just open them in new tab").
//   inputWhat(u)    — "Subject 1's body" / "the background" / "“the red bag”" / "the clip"
//   <InputLink>     — one exact-input thumb as a link to its ORIGINAL (full res) in a new tab
//   <ShippedPrompt> — the prompt that went to Wan (params.prompt: the hand edit when
//                     params.promptEdited, else the composed one) in a scrolling box + Copy

import type { ReactNode } from "react";
import { toast } from "@/components/ui/feedback";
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

/** One exact input as a link to its original (never the thumb) in a new tab. */
export function InputLink({ url, token, what, className, children }: {
  url: string;
  token: string;
  what?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      title={`open full size · ${token}${what ? ` · ${what}` : ""}`}
      aria-label={`open ${token}${what ? ` (${what})` : ""} full size in a new tab`}
    >
      {children}
    </a>
  );
}

/** The prompt that shipped, full text, scrollable, with Copy and the hand-edited marker. */
export function ShippedPrompt({ params }: { params: Record<string, unknown> | null | undefined }) {
  const text = typeof params?.prompt === "string" ? params.prompt.replace(/\s+$/, "") : "";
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
        <span className="k">Prompt</span>
        {edited && <span className="ed">hand-edited</span>}
        <span className="st-spacer" />
        <button type="button" className="st-link" onClick={copy}>
          Copy
        </button>
      </div>
      <div className="txt" tabIndex={0} aria-label="the prompt that was sent">
        {text}
      </div>
    </div>
  );
}
