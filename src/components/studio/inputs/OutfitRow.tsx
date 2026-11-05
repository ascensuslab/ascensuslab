"use client";

// The outfit, one row (round 11 — slice SR2, 2026-10-31; handoff studio-round-11 CHANGES §3.4, Studio-Wan.dc.html;
// BRIEF decision 6). Daniel: "there's too many options here… just put the library in and that's it." Her ★ default (or
// the one picked in the Library) · `Library` (a quiet button — RULE-actions, no "…") · × (no outfit picture). Round 10's
// Own clothes and None were one state on the wire (`outfitId: null`); they are one state here: "No outfit picture" (she
// wears what the woman in the clip wears, or what the note says — the Wan template's null-outfit wording is untouched).
// Before a character: "Her ★ default outfit · It comes with her when you pick her." A plain props contract: the single
// Wan screen and the bulk (SR4) both draw it.
// SR6 (2026-11-05 — BRIEF-SR6-less-text.md): no name and no `★ her default` beside the picture (they are its title); the
// empty states keep their one word (`No outfit picture`, `Her ★ default outfit`), their explaining line is its title.

import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { CS_COPY } from "@/components/trending/copy/copyModel";
import { STUDIO_COPY } from "@/components/studio/studioView";

export type OutfitRowProps = {
  /** a character is picked (else the before-a-character state; Library waits) */
  hasCharacter: boolean;
  /** the outfit worn: her ★ default or a Library pick; null = no outfit picture */
  outfit: { url: string; name: string } | null;
  /** the outfit worn is her ★ default (SR6: "★ her default" in the picture's title, after its name) */
  isDefault: boolean;
  /** its @Image token now (the grid's numbering), shown on the header's right */
  token: string | null;
  /** `Library`: the Library on its outfits (a pick takes the row) */
  onLibrary: () => void;
  /** ×: no outfit picture */
  onNone: () => void;
  /** the designer's contract (`theme="dark"`); every colour is a token, the page's theme rules */
  theme?: "light" | "dark";
  /** round 11 (SR4 — CHANGES §3.6, §6): a bulk reel's own outfit — `Only this reel` on the header */
  tag?: string | null;
};

const X = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M6 6l12 12 M18 6L6 18" />
  </svg>
);

export default function OutfitRow({ hasCharacter, outfit, isDefault, token, onLibrary, onNone, tag = null }: OutfitRowProps) {
  const state = outfit ? (isDefault ? "default" : "picked") : hasCharacter ? "none" : "before";
  return (
    <section className="sv-sec" data-section="outfit" data-outfit={state}>
      <div className="sv-hd">
        <span className="l">{STUDIO_COPY.outfit}</span>
        {tag && (
          <span className="sv-own" data-only-this-reel="outfit">
            {tag}
          </span>
        )}
        {outfit && token && <span className="tok">{token}</span>}
      </div>
      <div className="or-row">
        {outfit ? (
          <>
            <span className="or-pic on" title={`${outfit.name} · ${isDefault ? CS_COPY.defaultLine : STUDIO_COPY.outfitByHandLine}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(outfit.url, 200)} alt={outfit.name} onError={thumbFallback} />
            </span>
            <span className="sp" aria-hidden />
            <button type="button" className="sv-ol q" onClick={onLibrary} data-open-library>
              {STUDIO_COPY.library}
            </button>
            <button type="button" className="or-x" aria-label={STUDIO_COPY.outfitNoPicture} title={STUDIO_COPY.outfitNoPicture} onClick={onNone} data-outfit-none>
              <X />
            </button>
          </>
        ) : (
          <>
            <span className="or-pic" aria-hidden />
            <span className="tx" title={hasCharacter ? STUDIO_COPY.outfitNoPictureLine : STUDIO_COPY.outfitBeforeLine}>
              <span className="h">{hasCharacter ? STUDIO_COPY.outfitNoPicture : STUDIO_COPY.outfitBefore}</span>
            </span>
            <button type="button" className="sv-ol q" disabled={!hasCharacter} onClick={onLibrary} data-open-library>
              {STUDIO_COPY.library}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
