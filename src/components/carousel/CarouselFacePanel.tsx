"use client";

// The carousel's face peek (design/handoff-image 4/CAROUSEL.md "Character peek"), above the character card of the
// Studio's Carousel bar (and free for Bulk › Carousels): "Face reference", the character's face versions (105×140;
// ★ = her default; the one in use ringed — a click uses it for carousels), "Edit on her page", then "Sent only when
// her face shows in the photo." There is no on/off: the server sends it only when the reading sees her face.
// Its classes: .st-pop.above-bar.st-refs (the references peek's place and phone sheet) + carousel.css's .cr-facepop.

import { pageOf } from "@/components/studio/ImagePanels";
import { defaultAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

/** The face peek above the character card (CAROUSEL.md "Character peek"): "Face reference" and her face versions
 *  (105×140; ★ = the character's default, the one in use ringed — a click uses it for carousels), then "Sent only
 *  when her face shows in the photo." No on/off: the server sends it only when the reading sees her face. */
export default function CarouselFacePanel({ c, pinned, inUse, onPick, onClose, onKeep, onLeave, onPinned, onEdit }: {
  c: CharacterWithAssets;
  pinned: boolean;
  inUse: CharacterAsset | null;
  onPick: (assetId: string | null) => void;
  onClose: () => void;
  onKeep: () => void;
  onLeave: () => void;
  onPinned: () => void;
  onEdit: () => void;
}) {
  const faces = c.assets?.face ?? [];
  const def = defaultAsset(c, "face");
  const her = c.gender === "man" ? "his" : "her";
  return (
    <div className="st-pop above-bar st-refs cr-facepop" role="dialog" aria-label={`${c.name} · face reference`} onMouseEnter={onKeep} onMouseLeave={onLeave}>
      <div className="hd">
        <b>Face reference</b>
        <span className="s" />
        <button type="button" className="st-link" onClick={onEdit}>
          Edit on {pageOf(c)}
        </button>
        {pinned && (
          <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        )}
      </div>
      {faces.length ? (
        <div className="cr-faces" role="group" aria-label={`${c.name}'s face versions`}>
          {faces.map((a, i) => {
            const on = a.id === inUse?.id;
            const star = a.id === def?.id;
            return (
              <button
                key={a.id}
                type="button"
                className={`cr-face${on ? " on" : ""}`}
                aria-pressed={on}
                title={on ? "in use for carousels" : `use this face for carousels${star ? " · ★ default" : ""}`}
                onClick={() => {
                  if (!on) onPick(star ? null : a.id);
                  onPinned();
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(a.url, 400)} alt="" draggable={false} onError={thumbFallback} />
                <span className="lb">{star ? "★ face" : `face ${i + 1}`}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <span className="cr-noface">
          {c.name} has no face picture — add one on {her} page.
        </span>
      )}
      <span className="cr-faceline">Sent only when {her} face shows in the photo.</span>
    </div>
  );
}
