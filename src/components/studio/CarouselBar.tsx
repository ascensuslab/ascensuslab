"use client";

// Studio › Carousel's generation bar (2026-10-04 — design/handoff-image 4/CAROUSEL.md, prototype Carousel.dc.html
// "01 Bar" / "04 Phone"; opus5-changes/2026-10-04-carousel/PLAN.md Slice B). One photo of a character becomes the
// original plus a few new photos taken a few seconds before or after: the server reads the photo once, then one
// Nano Banana edit per slide on the user's own Atlas key. All state lives in the store (useStudio().carousel —
// useCarousel); StudioNext mounts this bar when the mode is "carousel".
// Uniform (2026-09-29, Daniel: "one shell and one run column … Nothing may differ in geometry"): the Image bar's
// shell to the pixel — the 236 px bar, stack 262 · the middle · line · the run column 196:
//   Stack (StackLayout, Image's): the photo card in the canvas card's place (PhotoCard 118×206, −2°: drop / click /
//     paste a photo → uploads/, the blob preview meanwhile, ✕; ONE photo — a new drop replaces it; empty "+ Add the
//     photo / drop or paste a photo here"; hover = the Peek above the bar, the photo whole). The character card in
//     the person's place (120×166, 3°): hover = the face peek (CarouselFacePanel: "Face reference", her face versions
//     — ★ = the default; a click uses that version for carousels, kept per character in the draft — and "Sent only
//     when her face shows in the photo."; no on/off — components/carousel/CarouselFacePanel, shared with Bulk), click = pinned (✕ / Esc); the name ▾ = the character picker
//     (Image's ImageCharacterPicker).
//   Middle: SlidePlan (components/carousel — shared with Bulk › Carousels): "Slide plan · styles · poses per style",
//     4 equal tiles.
//   Run column 196: the count in mono 28 ("8 slides"), "+ the original" under it, then at the foot "$0.028 / slide",
//     the note "8 slides ≈ $0.23 · on your Atlas key" and Generate (⌘⏎). Blocked: Generate at 40 % and the note says
//     why in --text, in CAROUSEL.md's order; a click explains (the file picker · the picker · her page · the first
//     style · the key dialog).
// Keys (only while this bar is mounted): ⌘⏎ generates; Esc closes the topmost layer (picker › pinned face peek ›
// phone sheet); a pasted picture becomes the photo.
// Phone (≤ 700 px): the sheet path like Image — collapsed = PhoneCarouselSummary (grabber, the mode seg, the photo +
// character minis, "Carousel · 8 slides", the plan summary, "≈ $0.23 · on your Atlas key", Generate 48 px); a tap
// expands it into one column: photo / character / + (96×128), the style rows (60 px, 44 px steppers), the total and
// Generate pinned at the foot. No hover: a tap on the character pins the face peek as a sheet.

import { useEffect, useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "@/components/studio/useStudioState";
import { PhotoCard, StackLayout, type StackPerson } from "@/components/bar/Stack";
import Peek, { fitIn, peekX, playerBox } from "@/components/bar/Peek";
import BarTabs, { MODE_MODEL, PhoneModeSeg, takeSheetCarry } from "@/components/studio/BarTabs";
import { ImageCharacterPicker } from "@/components/studio/ImagePanels";
import CarouselFacePanel from "@/components/carousel/CarouselFacePanel";
import SlidePlan from "@/components/carousel/SlidePlan";
import { fmtSlidesNote, fmtSlidesUsd, planSummary } from "@/components/carousel/carouselJobs";
import { toast } from "@/components/ui/feedback";
import { characterAvatar } from "@/lib/characters";
import { CAROUSEL_USD_PER_SLIDE } from "@/lib/carousel/types";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";

const HIDE_MS = 180; // a panel waits this long after the pointer leaves (room to reach it)
/** a thumbnail URL dragged from the gallery → its original */
const originalOf = (url: string) => url.trim().replace(/\/cdn-cgi\/image\/[^/]+/, "");
/** "$0.028" */
const PER_SLIDE = `$${CAROUSEL_USD_PER_SLIDE.toFixed(3)}`;

/** "JPG · 1080×1350" from the photo's file name and its own size. */
function photoLabel(name: string | undefined, w?: number, h?: number): string {
  const ext = (name?.match(/\.([a-z0-9]{2,4})$/i)?.[1] ?? "").toUpperCase().replace("JPEG", "JPG");
  return [ext, w && h ? `${w}×${h}` : ""].filter(Boolean).join(" · ");
}

export default function CarouselBar() {
  const s = useStudio();
  const cr = s.carousel;
  const c = cr.character;
  const photo = cr.photo;
  const phone = useIsPhone();
  const router = useRouter();

  // ── hover / pin / layers ──
  const [hover, setHoverState] = useState(false); // the character card (or its panel)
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
  const [pin, setPin] = useState(false); // the face peek, pinned
  const [picker, setPicker] = useState(false);
  const [photoHover, setPhotoHover] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState(false); // a file dragged over the photo card
  const photoInput = useRef<HTMLInputElement>(null);
  const planRef = useRef<HTMLDivElement>(null);
  // phone: the bar sheet expanded (collapsed = the summary above the tab bar)
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (takeSheetCarry()) queueMicrotask(() => setSheetOpen(true)); // switched here from an open sheet
  }, []);
  const faceOpen = !!c && !picker && (pin || hover);

  // ── Generate, and why not ──
  const blocked = cr.blocked[0];
  /** a blocked click / ⌘⏎: show where the reason is fixed */
  const explain = (why: string) => {
    if (phone) setSheetOpen(true); // the reason sits in the sheet's footer
    if (why === "Add a photo") photoInput.current?.click();
    else if (why.startsWith("Uploading")) toast({ title: "Still uploading", detail: "Generate once the photo is up" });
    else if (why === "Pick a character") setPicker(true);
    else if (why.endsWith("has no face picture")) {
      if (c) router.push(`/characters/${c.id}`);
    } else if (why === "Pick at least one style") planRef.current?.querySelector<HTMLButtonElement>("[role=checkbox]")?.focus();
    else if (why.startsWith("Add your Atlas key")) s.video.openKeyPanel();
  };
  const generate = () => {
    const why = cr.generate();
    if (why.length) explain(why[0]);
  };

  // ── keys: ⌘⏎ generates; Esc closes the topmost layer; a pasted picture is the photo ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (s.lightboxId) return; // the lightbox owns the keys while open
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (s.mode !== "carousel") return;
        e.preventDefault();
        generate();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".rs-modal-ov")) return; // a dialog is up: it closes itself
      if (picker) setPicker(false);
      else if (pin) {
        setPin(false);
        setHoverState(false);
      } else if (sheetOpen) setSheetOpen(false); // phone only (never open on desktop)
    };
    const onPaste = (e: ClipboardEvent) => {
      if (s.lightboxId || document.querySelector(".rs-modal-ov")) return;
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (!f) return;
      e.preventDefault();
      cr.setPhotoFile(f);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  // ── the stack: the photo + the character ──
  const photoSrc = photo ? photo.preview || photo.url || null : null;
  const dropPhoto = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = Array.from(e.dataTransfer.files ?? []).find((x) => x.type.startsWith("image/"));
    if (f) return cr.setPhotoFile(f);
    const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (url) cr.setPhotoUrl(originalOf(url));
  };
  const avatar = c ? characterAvatar(c) : null;
  const person: StackPerson = {
    name: c?.name ?? "Pick a character",
    avatar,
    role: "Character",
    lifted: faceOpen,
    onClick: () => (c ? setPin((p) => !p) : setPicker(true)),
    onMouseEnter: phone || !c ? undefined : hoverIn,
    onMouseLeave: phone || !c ? undefined : hoverOut,
    onName: () => setPicker((p) => !p),
  };
  const photoCard = (
    <PhotoCard
      src={photoSrc}
      tag="Photo"
      label={photo ? photoLabel(photo.name, photo.width, photo.height) : undefined}
      title={photo ? undefined : "Drop a photo, click to pick one, or paste it"}
      busy={photo?.uploading ? "uploading" : undefined}
      onRemove={
        photo
          ? () => {
              setPhotoHover(null); // the card is replaced by the drop card: no leave event comes
              cr.setPhotoFile(null);
            }
          : undefined
      }
      removeTitle="Remove the photo"
      over={over}
      onDragOver={(e) => {
        e.preventDefault();
        if (!over) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={dropPhoto}
      onClick={() => photoInput.current?.click()}
      onMouseEnter={photo && !phone ? (e) => setPhotoHover(e.currentTarget) : undefined}
      onMouseLeave={photo && !phone ? () => setPhotoHover(null) : undefined}
      emptyTitle={<b>+ Add the photo</b>}
      emptySub={<span>drop or paste a photo here</span>}
    />
  );
  const stack = <StackLayout people={[person]} clip={photoCard} />;

  // hover on the photo card: the Peek above the bar, the photo whole in the clip player's box
  const photoSize = fitIn(playerBox(), photo?.width, photo?.height);
  const photoPeekX = photoHover && photoSrc && !phone ? peekX(photoHover, photoHover.closest(".st-panel"), photoSize.w) : null;

  // ── the run column ──
  const note = blocked ?? fmtSlidesNote(cr.slides);
  const run = (
    <div className="st-run cr-run">
      <div className="cr-count">
        <b className="num">
          {cr.slides} slide{cr.slides === 1 ? "" : "s"}
        </b>
        <span>{cr.slides ? "+ the original" : "pick a style"}</span>
      </div>
      <div className="st-cost">
        <b>
          {PER_SLIDE}
          <small> / slide</small>
        </b>
        <span className={blocked ? "why" : undefined}>{note}</span>
      </div>
      <div className="st-go">
        <button
          type="button"
          className="st-primary"
          aria-disabled={blocked ? true : undefined}
          title={blocked}
          data-testid="carousel-generate"
          onClick={() => (blocked ? explain(blocked) : generate())}
        >
          Generate
          <span className="k">⌘⏎</span>
        </button>
      </div>
    </div>
  );

  // phone, expanded: photo / character / + (96×128) in place of the stack
  const phoneStack = (
    <div className="cr-pstack">
      <button type="button" className={`cr-pcard${photoSrc ? "" : " none"}`} onClick={() => photoInput.current?.click()} aria-label={photo ? "Replace the photo" : "Add the photo"}>
        {photoSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(photoSrc, 200)} alt="" onError={thumbFallback} />
        ) : (
          <span>+ photo</span>
        )}
        {photoSrc && <span className="lb">{photo?.uploading ? "uploading" : "Photo"}</span>}
      </button>
      <button type="button" className={`cr-pcard${avatar ? "" : " none"}`} onClick={() => (c ? setPin(true) : setPicker(true))} aria-label={c ? `${c.name} · face reference` : "Pick a character"}>
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(avatar, 200)} alt="" onError={thumbFallback} />
        ) : (
          <span>+ character</span>
        )}
        <span
          className="lb"
          role="button"
          onClick={(e) => {
            e.stopPropagation();
            setPicker(true);
          }}
        >
          {c?.name ?? "Character"} ▾
        </span>
      </button>
      <button type="button" className="cr-pcard add" onClick={() => photoInput.current?.click()} aria-label="Pick another photo">
        +
      </button>
    </div>
  );
  const phoneFoot = (
    <>
      <div className="st-cost cr-pcost">
        <b className="num">
          {cr.slides} slides · ≈ {fmtSlidesUsd(cr.slides)}
        </b>
        <span className={blocked ? "why" : undefined}>{blocked ?? `${PER_SLIDE} / slide · on your Atlas key`}</span>
      </div>
      <div className="st-go">
        <button type="button" className="st-primary cr-go48" aria-disabled={blocked ? true : undefined} onClick={() => (blocked ? explain(blocked) : generate())}>
          Generate
        </button>
      </div>
    </>
  );

  // ── phone: what a tap on the click-catcher closes ──
  const layerOpen = picker || (pin && !!c);
  const closeTop = () => {
    if (picker) setPicker(false);
    else if (pin) {
      setPin(false);
      setHoverState(false);
    } else setSheetOpen(false);
  };

  return (
    <>
      {faceOpen && c && (
        <CarouselFacePanel
          c={c}
          pinned={pin}
          inUse={cr.face}
          onPick={cr.pickFace}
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
      {picker && <ImageCharacterPicker characters={s.video.characters} current={cr.characterId} onPick={(id) => cr.pickCharacter(id)} onClose={() => setPicker(false)} />}
      {photoPeekX !== null && photoSrc && (
        <Peek
          x={photoPeekX}
          title={photo?.name || "The photo"}
          sub={photo?.width && photo.height ? `${photo.width}×${photo.height}` : undefined}
          src={photoSrc}
          w={photoSize.w}
          h={photoSize.h}
        />
      )}

      {phone && (sheetOpen || layerOpen) && <div className={`st-pscrim${layerOpen ? " top" : ""}`} onClick={closeTop} aria-hidden />}
      <div className={phone ? `st-bar-wrap st-pbar st-pcbar${sheetOpen ? " open" : ""}` : "st-bar-wrap"}>
        {!phone ? (
          <BarTabs />
        ) : sheetOpen ? (
          <div className="st-pbar-head">
            <span className="st-pbar-grab" aria-hidden />
            <PhoneModeSeg open />
            <span className="k">{MODE_MODEL.carousel}</span>
            <span className="st-spacer" />
            <button type="button" className="st-pbar-chev" title="Close" aria-label="Close the generation bar" onClick={() => setSheetOpen(false)}>
              <Chevron down />
            </button>
          </div>
        ) : (
          <PhoneCarouselSummary
            photoSrc={photoSrc}
            avatar={avatar}
            slides={cr.slides}
            summary={planSummary(cr.plan)}
            note={blocked ?? `≈ ${fmtSlidesUsd(cr.slides)} · on your Atlas key`}
            blocked={!!blocked}
            onOpen={() => setSheetOpen(true)}
            onGenerate={() => (blocked ? explain(blocked) : generate())}
          />
        )}
        <div className="st-bar st-crbar">
          {phone ? phoneStack : stack}
          <div className="st-bar-mid" ref={planRef}>
            <SlidePlan plan={cr.plan} onChange={cr.setPlan} variant={phone ? "phone" : "bar"} />
          </div>
          <div className="st-bar-sep" />
          {phone ? phoneFoot : run}
        </div>
      </div>
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        hidden
        data-testid="carousel-photo-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) cr.setPhotoFile(f);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** The chevron of the phone bar's header (up = open, down = close). */
function Chevron({ down }: { down?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={down ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"} />
    </svg>
  );
}

/** Phone only: the collapsed Carousel bar (CAROUSEL.md "Collapsed sheet") — grabber, the mode seg · "Nano Banana ⌃",
 *  the minis (photo 64×114 −2°, character 62×86 3°), "Carousel · 8 slides", the plan summary, "≈ $0.23 · on your
 *  Atlas key" (or why not), Generate 48 px. A tap anywhere but Generate / the seg opens the sheet. */
function PhoneCarouselSummary({ photoSrc, avatar, slides, summary, note, blocked, onOpen, onGenerate }: {
  photoSrc: string | null;
  avatar: string | null;
  slides: number;
  summary: string;
  note: string;
  blocked: boolean;
  onOpen: () => void;
  onGenerate: () => void;
}) {
  return (
    <div className="st-pbar-mini" onClick={onOpen}>
      <span className="st-pbar-grab" aria-hidden />
      <div className="st-pbar-hd">
        <PhoneModeSeg />
        <span className="st-spacer" />
        <button type="button" className="st-pbar-chev" title="Open" aria-label="Open the generation bar" aria-expanded={false}>
          <Chevron />
        </button>
      </div>
      <div className="st-pbar-body">
        <div className="st-pbar-stack" aria-hidden>
          <div className={`clip${photoSrc ? "" : " none"}`}>
            {photoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(photoSrc, 200)} alt="" />
            ) : (
              <span>+ photo</span>
            )}
          </div>
          {avatar ? (
            <div className="person">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(avatar, 200)} alt="" />
            </div>
          ) : (
            <div className="person none">
              <span>+ character</span>
            </div>
          )}
        </div>
        <div className="st-pbar-info">
          <div className="m">
            <b>
              Carousel · {slides} slide{slides === 1 ? "" : "s"}
            </b>
            <span className="cr-psum">{summary}</span>
            <span className={`note${blocked ? " why" : ""}`}>{note}</span>
          </div>
          <button
            type="button"
            className="st-primary cr-go48"
            aria-disabled={blocked || undefined}
            onClick={(e) => {
              e.stopPropagation();
              onGenerate();
            }}
          >
            Generate
          </button>
        </div>
      </div>
    </div>
  );
}
