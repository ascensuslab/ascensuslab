"use client";

// Every saved version of one character role, under its picture in a references panel (refpick
// 2026-09-30; extracted from Studio › Image's peek so the Image and Video panels stay identical):
// 44 px thumbs in the character page's order (c.assets[role]), the one in use ringed, the ★ on the
// character's default. A click on another version asks for it (onPick(asset)); any click also calls
// onPinned (a click while peeking pins the panel). "Use her ★ default" (the role is off its ★
// default) asks for the default back (onPick(null)). Pure: what is in use, and what a pick does,
// belong to the caller (ImageRefsPanel: image.pickRef · RefsPanel: useWanVideo.pickVersion).
// Renders the strip and the foot as siblings (a fragment) inside the caller's .st-refcol.

import type { CSSProperties } from "react";
import type { CharacterAsset } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export default function RefVersions({ versions, inUse, defaultId, label, target, her, onPick, onPinned, style }: {
  /** the role's saved versions, in the character page's order */
  versions: readonly CharacterAsset[];
  /** the version in use (ringed); null = none of them (a dropped picture, or none) */
  inUse: string | null;
  /** the character's ★ default of the role (null = none) */
  defaultId: string | null;
  /** the role's name in the thumbs' words: "Head" → "Head 2 · ★ default" */
  label: string;
  /** what a pick is for: "Image" · "this video" */
  target: string;
  /** "her" / "his" — "Use her ★ default" */
  her: string;
  /** use this version (never called for the one in use); null = back to the ★ default */
  onPick: (asset: CharacterAsset | null) => void;
  /** any click on a version (a pick made while peeking pins the panel) */
  onPinned?: () => void;
  /** the strip's box (Video: as wide as its picture) */
  style?: CSSProperties;
}) {
  const off = defaultId !== null && inUse !== defaultId;
  return (
    <>
      {versions.length > 0 && (
        <div className="st-irefvers" role="group" aria-label={`${label} versions`} style={style}>
          {versions.map((v, i) => {
            const on = v.id === inUse;
            const star = v.id === defaultId;
            const what = `${label} ${i + 1}${star ? " · ★ default" : ""}`;
            return (
              <button
                key={v.id}
                type="button"
                className={`st-irefver${on ? " on" : ""}`}
                aria-pressed={on}
                title={on ? `${what} · in use for ${target}` : `${what} · use it for ${target}`}
                aria-label={on ? `${what}, in use` : `use ${what} for ${target}`}
                onClick={() => {
                  if (!on) onPick(v);
                  onPinned?.();
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(v.url, 64)} alt="" draggable={false} loading="lazy" onError={thumbFallback} />
                {star && <span className="st">★</span>}
              </button>
            );
          })}
        </div>
      )}
      {off && (
        <button type="button" className="st-link st-irefdef" onClick={() => onPick(null)}>
          Use {her} ★ default
        </button>
      )}
    </>
  );
}
