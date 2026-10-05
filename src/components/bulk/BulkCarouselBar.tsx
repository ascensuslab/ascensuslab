"use client";

// The Bulk bar in carousels mode (2026-10-04, Bulk › Carousels · Nano Banana — docs/BULK_CAROUSELS.md): Bulk ›
// Photos' bar (BulkPhotoBar) for a batch of carousels — the same 236 px shell under the mode drop-up (BulkTabs) —
// with Studio › Carousel's middle (the designer drew the Studio bar; Bulk is the Photos screen's twin):
//   Left 262: the batch stack — the first four photos as 2×2 minis (a click adds photos), "12 photos" beside them,
//     the character card on top ("In every carousel"): hover = the face peek (Studio's: "Face reference", the face
//     versions — ★ = the default; a click uses that version for THIS batch — and "Sent only when her face shows in
//     the photo."; no on / off), click = pinned (✕ / Esc); the name ▾ = the character picker.
//   Middle: SlidePlan (components/carousel, shared with the Studio bar): "Slide plan · styles · poses per style".
//   Right 196 (Studio › Carousel's run column): the slides per photo in mono 28 ("8 slides") + "per photo · + the
//     original", "$0.028 / slide", the note "12 photos · 96 slides ≈ $2.69 · on your Atlas key" (the total
//     rounded UP to the cent) and under it "+ ≈ $0.004 a photo for the reading"; "Queue 12 photos ⌘⏎".
//     Blocked: the pill at 40 %, the first reason in the note's place (--text), in the designer's order; a click
//     (or ⌘⏎) explains — the file picker · the picker · the face peek · the first style · the Atlas key dialog.
// Keys (only while this bar is mounted): ⌘⏎ queues; Esc closes the topmost layer (picker › pinned face peek ›
// the grid's selection). State is the staging store (useBulk().carousels); this file lays it out.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useBulk } from "@/components/bulk/useBulkStaging";
import {
  CAROUSEL_CHARACTER_BLOCKER,
  CAROUSEL_KEY_BLOCKER,
  CAROUSEL_PHOTOS_BLOCKER,
  CAROUSEL_PHOTO_BLOCKER,
  CAROUSEL_STYLE_BLOCKER,
  ceilUsd,
} from "@/components/bulk/useBulkCarousels";
import BulkTabs from "@/components/bulk/BulkTabs";
import { StackLayout, type StackPerson } from "@/components/bar/Stack";
import { ImageCharacterPicker, pageOf } from "@/components/studio/ImagePanels";
import SlidePlan from "@/components/carousel/SlidePlan";
import { toast } from "@/components/ui/feedback";
import { openAtlasKeyDialog } from "@/components/rail/AccountPopover";
import { characterAvatar, defaultAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { CAROUSEL_READ_USD, CAROUSEL_USD_PER_SLIDE } from "@/lib/carousel/types";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import "@/components/carousel/carousel.css";
import "@/components/bulk/bulkCarousel.css";

const HIDE_MS = 180; // a panel waits this long after the pointer leaves (room to reach it)
const photosWord = (n: number) => (n === 1 ? "photo" : "photos");
/** "$0.028" */
const PER_SLIDE = `$${CAROUSEL_USD_PER_SLIDE.toFixed(3)}`;

export default function BulkCarouselBar({ hasSelection, onClearSelection, onPickPhotos, onQueue }: {
  /** the grid has a selection (Esc's last layer clears it) */
  hasSelection: boolean;
  onClearSelection: () => void;
  /** opens the photo file picker */
  onPickPhotos: () => void;
  /** creates the batch and opens its monitor (only called when nothing blocks) */
  onQueue: () => void;
}) {
  const s = useBulk();
  const ca = s.carousels;
  const c = ca.character;
  const router = useRouter();

  // ── hover / pin / layers ──
  const [hover, setHoverState] = useState(false);
  const hideT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverIn = () => {
    if (hideT.current) clearTimeout(hideT.current);
    hideT.current = null;
    setHoverState(true);
  };
  const hoverOut = () => {
    if (hideT.current) clearTimeout(hideT.current);
    hideT.current = setTimeout(() => setHoverState(false), HIDE_MS);
  };
  useEffect(() => () => {
    if (hideT.current) clearTimeout(hideT.current);
  }, []);
  const [pin, setPin] = useState(false);
  const [picker, setPicker] = useState(false);
  const faceOpen = !!c && !picker && (pin || hover);

  // ── Queue, and why not ──
  const n = ca.photos.length;
  const blocked = ca.blockers[0];
  const explain = (why: string) => {
    if (why === CAROUSEL_PHOTOS_BLOCKER || why === CAROUSEL_PHOTO_BLOCKER) onPickPhotos();
    else if (why === CAROUSEL_CHARACTER_BLOCKER || why.startsWith("Create a character")) setPicker(true);
    else if (c && why.endsWith("has no face picture")) setPin(true); // the peek says where to add one
    else if (why === CAROUSEL_STYLE_BLOCKER) (document.querySelector(".cr-plan .cr-tile-hd") as HTMLElement | null)?.focus();
    else if (why === CAROUSEL_KEY_BLOCKER) openAtlasKeyDialog();
    else if (why.startsWith("Uploading")) toast({ title: "Still uploading", detail: "Queue once the photos are up" });
    else if (why.includes("didn’t upload")) toast({ title: "Some photos didn’t upload", detail: "click “retry” on a red tile, or remove it" });
  };
  const queue = () => {
    if (blocked) explain(blocked);
    else onQueue();
  };

  // ── keys: ⌘⏎ queues; Esc closes the topmost layer ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (document.querySelector(".rs-modal-ov")) return;
        e.preventDefault();
        queue();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".rs-modal-ov")) return;
      if (picker) setPicker(false);
      else if (pin) {
        setPin(false);
        setHoverState(false);
      } else if (hasSelection) onClearSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── the stack: the first four photos + the character ──
  const avatar = c ? characterAvatar(c) : null;
  const person: StackPerson = {
    name: c?.name ?? "Pick a character",
    avatar,
    role: "In every carousel",
    lifted: faceOpen,
    onClick: () => (c ? setPin((p) => !p) : setPicker(true)),
    onMouseEnter: c ? hoverIn : undefined,
    onMouseLeave: c ? hoverOut : undefined,
    onName: () => setPicker((p) => !p),
  };
  const minis = (
    <>
      <div
        className="st-pminis"
        role="button"
        tabIndex={0}
        title={n > 0 ? `${n} ${photosWord(n)} · click to add more` : "Add photos"}
        aria-label="Add photos"
        onClick={onPickPhotos}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPickPhotos();
          }
        }}
      >
        {[0, 1, 2, 3].map((i) => {
          const p = ca.photos[i];
          return p ? (
            <div key={p.id} className={`mini${p.uploading ? " up" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(p.preview, 200)} alt="" onError={thumbFallback} draggable={false} />
            </div>
          ) : (
            <div key={`e${i}`} className="mini empty" />
          );
        })}
      </div>
      <span className="st-psum">
        <span className="num on">{n}</span> {photosWord(n)}
      </span>
    </>
  );
  const stack = <StackLayout width={262} people={[person]} clip={minis} />;

  // ── the run column (Studio › Carousel's) ──
  const cost = ca.cost;
  const note = blocked ?? `${n} ${photosWord(n)} · ${cost.slides} slides ≈ ${ceilUsd(cost.atlasUsd)} · on your Atlas key`;
  const run = (
    <div className="st-run cr-run">
      <div className="cr-count">
        <b className="num">
          {cost.perPhoto} slide{cost.perPhoto === 1 ? "" : "s"}
        </b>
        <span>{cost.perPhoto ? "per photo · + the original" : "pick a style"}</span>
      </div>
      <div className="st-cost">
        <b>
          {PER_SLIDE}
          <small> / slide</small>
        </b>
        <span
          className={blocked ? "why" : undefined}
          title={
            blocked
              ? blocked
              : `Atlas bills your key ${PER_SLIDE} a slide (${cost.slides} × ${PER_SLIDE}). The reading — one Gemini call per photo — is the app's, ≈ ${ceilUsd(cost.readUsd)} in all.`
          }
        >
          {note}
        </span>
        {!blocked && ca.error ? (
          <span className="cr-readnote bad" title={ca.error}>
            {ca.error}
          </span>
        ) : !blocked && n > 0 ? (
          <span className="cr-readnote">+ ≈ ${CAROUSEL_READ_USD.toFixed(3)} a photo for the reading</span>
        ) : null}
      </div>
      <div className="st-go">
        <button
          type="button"
          className="st-primary"
          aria-disabled={blocked ? true : undefined}
          title={blocked}
          data-testid="bulk-carousel-queue"
          onClick={queue}
        >
          {ca.phase === "creating" ? "Creating…" : n > 0 ? `Queue ${n} ${photosWord(n)}` : "Queue photos"}
          {ca.phase !== "creating" && <span className="k">⌘⏎</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {faceOpen && c && (
        <FacePanel
          c={c}
          pinned={pin}
          inUse={ca.face}
          onPick={ca.pickFace}
          onClose={() => {
            setPin(false);
            setHoverState(false);
          }}
          onKeep={hoverIn}
          onLeave={hoverOut}
          onPinned={() => setPin(true)}
          onEdit={() => router.push(`/characters/${c.id}`)}
        />
      )}
      {picker && <ImageCharacterPicker characters={ca.characters} current={ca.characterId} onPick={(id) => ca.pickCharacter(id)} onClose={() => setPicker(false)} />}
      <div className="st-bar-wrap">
        <BulkTabs />
        <div className="st-bar st-bcbar">
          {stack}
          <div className="st-bar-mid">
            <SlidePlan plan={ca.plan} onChange={ca.setPlan} disabled={ca.phase !== "idle"} variant="bar" />
          </div>
          <div className="st-bar-sep" />
          {run}
        </div>
      </div>
    </>
  );
}

/** The face peek above the character card — Studio › Carousel's (CarouselBar's CarouselFacePanel, the same
 *  markup and classes): "Face reference", the face versions (★ = the default, the one in use ringed — a click
 *  uses it for this batch), "Sent only when her face shows in the photo." */
function FacePanel({ c, pinned, inUse, onPick, onClose, onKeep, onLeave, onPinned, onEdit }: {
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
                title={on ? "in use for this batch" : `use this face for this batch${star ? " · ★ default" : ""}`}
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
