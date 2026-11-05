"use client";

// Her pictures, open (round 11 — slice SR2, 2026-10-31; design/2026-10-31-saturday-studio-brief/handoff/studio-round-11
// CHANGES §3.3, Studio-Wan.dc.html; opus5-changes/2026-10-31-studio-round-11/BRIEF.md decision 5). Daniel: "it shouldn't be
// this strict — you need face, you need a body, you need an expression… the defaults are picked by default, but you can
// also uncheck them." ONE grid of all her pictures in her page's order (faces, body, expressions, extras), each a
// role="checkbox" tile — the tick, ★ her default, its @Image token while ticked (SR6: no label under it) — then the add tile
// (Library · or Upload, no "…" — RULE-actions). The line under it: her ★ defaults are in · no face (red: Prepare, Simple
// prompt and Run wait) · before a character is picked. The numbering and the payload are studioView.herNumberingOf (pure);
// this file only draws them. A plain props contract: the single Wan screen uses it, and so does the bulk (SR4).
// Round 12 (SR5, 2026-11-05): the bulk's left pane passes its own words (noFaceLine, addTip); absent, the single screen's.
// SR6 (2026-11-05 — BRIEF-SR6-less-text.md; Daniel: "remove her page … titles of images, 'Katzu face cropped', why do we need
// to show this"): `Her page ↗` is gone (both forms), the header reads `Her pictures` (no `· 3 of 16 in`), no name under a
// tile (★ stays ON the tile, the @Image token too; the label and the name are the tile's title — herGridOf's — and the label
// with its token its aria-label), no line under the grid — only the red no-face line, a state that blocks Run.

import { useRef } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { STUDIO_COPY, herGridOf, type AddedPic } from "@/components/studio/studioView";

export type HerPicturesProps = {
  /** her; null = no character yet (the line "Her pictures show here once you pick her…") */
  character: CharacterWithAssets | null;
  /** the ticked tiles' keys, in grid order (her asset ids; an added picture's URL) */
  ticked: readonly string[];
  /** a ticked tile's @Image token, by its key (herNumberingOf's `tokens`) */
  tokens: Readonly<Record<string, string>>;
  onToggle: (key: string) => void;
  /** the add tile: the Library */
  addLibrary: () => void;
  /** the add tile's "or Upload": the chosen file */
  upload: (file: File) => void;
  /** the pictures added for this run (a Library pick, an upload, a picture an opened run sent) — after hers */
  added?: readonly AddedPic[];
  /** the designer's contract (`theme="dark"`); the app's theme is the page's own (html[data-theme]) and every colour here
   *  is a token, so nothing reads it */
  theme?: "light" | "dark";
  /** round 11 (SR4 — CHANGES §3.6, §6): a bulk reel's own pictures — `Only this reel` beside the count */
  tag?: string | null;
  /** round 12 (SR5 — the bulk's left pane, wan-bulk-round-12 CHANGES §2.1): the red no-face line and the add tile's title.
   *  Absent = the single screen's. */
  noFaceLine?: string;
  addTip?: string;
};

const Check = () => (
  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const Plus = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14 M5 12h14" />
  </svg>
);

export default function HerPictures({ character, ticked, tokens, onToggle, addLibrary, upload, added = [], tag = null, noFaceLine, addTip }: HerPicturesProps) {
  const file = useRef<HTMLInputElement>(null);
  if (!character)
    return (
      <span className="sv-line" data-her-line="nochar">
        {STUDIO_COPY.herNoCharacter}
      </span>
    );
  const grid = herGridOf(character, added);
  const on = new Set(ticked);
  const n = grid.filter((t) => on.has(t.key)).length;
  const noFace = !grid.some((t) => t.kind === "face" && on.has(t.key));
  return (
    <div className="hp" data-her-pictures={n}>
      <div className="hp-hd">
        <span className="c">{STUDIO_COPY.herHd}</span>
        {tag && (
          <span className="sv-own" data-only-this-reel="pics">
            {tag}
          </span>
        )}
      </div>
      <div className="hp-grid">
        {grid.map((t) => {
          const ticked = on.has(t.key);
          const tok = ticked ? tokens[t.key] : undefined;
          return (
            <button key={t.key} type="button" role="checkbox" aria-checked={ticked} aria-label={tok ? `${t.label} · ${tok}` : t.label} title={t.title} className={`hp-t${ticked ? " on" : ""}`} onClick={() => onToggle(t.key)} data-her-pic={t.key} data-kind={t.kind}>
              <span className="pic">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(t.url, 200)} alt="" onError={thumbFallback} draggable={false} />
                <span className="tick" aria-hidden>
                  {ticked && <Check />}
                </span>
                {t.star && (
                  <span className="star" aria-label={STUDIO_COPY.starBadge}>
                    ★
                  </span>
                )}
                {tok && <span className="tok">{tok}</span>}
              </span>
            </button>
          );
        })}
        <div className="hp-add">
          <button type="button" className="tile" title={addTip ?? STUDIO_COPY.addTileTip} onClick={addLibrary} data-her-library>
            <Plus />
            {STUDIO_COPY.library}
          </button>
          <button type="button" className="up" onClick={() => file.current?.click()} data-her-upload>
            {STUDIO_COPY.orUpload}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload(f);
            }}
          />
        </div>
      </div>
      {noFace && (
        <span className="sv-line red" data-her-line="noface">
          {noFaceLine ?? STUDIO_COPY.herNoFace}
        </span>
      )}
    </div>
  );
}
