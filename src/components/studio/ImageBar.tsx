"use client";

// Studio › Image's generation bar (2026-09-29 — design/…/handoff-image/IMAGE.md §1 with Daniel's
// overrides: ONE click, no review step, no written-prompt panel, no LUT control; extras are per
// run). The one-click swap of a saved character into a photo (Qwen 2.1 BFS on RunPod,
// docs/SWAP_QWEN21.md "The one-click flow"): Generate lands the card at once and the server writes
// the prompt (Gemini) from the Notes and the pictures. Under the same Video | Image tabs;
// StudioNext mounts one bar or the other. All state lives in the store (useStudio().image —
// useSwapImage).
// Uniform (2026-09-29, Daniel: "The two bars share one shell and one run column. Only the cells that
// differ in function may differ in content. Nothing may differ in geometry."): VideoBar's shell to the
// pixel — the 236 px bar, stack · the middle (inputs · line · the Notes box) · line · RunColumn:
//   Stack 262×208 (StackLayout): the canvas card in the clip card's place (118×206, −2°: drop / click
//     / paste a photo → uploads/, the blob preview meanwhile, "PNG · 1080×1920", ✕; empty = the
//     clip's drop card) — hover = the Peek above the bar, the photo whole in the clip player's box
//     (220×390, 190×338 on short windows, at the photo's own aspect), its file name and pixel size;
//     a click opens the file picker. The character card in the person's place (120×166 at {104, 40,
//     3°}) — hover = the references peek (ImageRefsPanel: Head / Body / Expressions @Image2–4, every
//     version of each as thumbs — a click uses that version for Image runs (image.pickRef), "Edit on
//     her page"), click = pinned (✕ / Esc); the name ▾ = ImageCharacterPicker.
//   Middle: More references (ImageRefsGrid, 330 = Outfit · Background · Props) — Clothing (a wardrobe
//     outfit, its own on / off) and the extras in 102 px slots; the folder button opens the Wardrobe
//     finder in outfit kind · line · "Notes for the prompt" (2026-09-29, Daniel: "notes looks like it
//     won't be appended") — the video pane's Notes box (the `task` Gemini writes the prompt from,
//     "read by prompt enhance" in its corner); it gives first when the bar narrows (1280 floor).
//   RunColumn 196 with `image`: Steps · Batch · Seed in the rows of resolution · length · ratio,
//     the price per image + note, Generate (⌘⏎) = useStudio().generateImage() (no gear: the pill
//     fills the row, its bottom and right edges the video pill's). Blocked: the first reason takes
//     the note's place; a click (or ⌘⏎) explains — the file picker for a missing photo, the picker
//     for a missing character, the references for a missing picture.
// Keys (only while this bar is mounted): ⌘⏎ generates; Esc closes the topmost layer (picker ›
// pinned references › phone sheet); a pasted picture becomes the canvas.
// Phone (≤ 700 px): the same bar as a bottom sheet above the tab bar — collapsed =
// PhoneImageSummary (grabber, Video | Image, "Clothing · Notes", the canvas + character minis, the
// price, Generate); a tap expands it into one scrolling column (canvas + character, More
// references, Prompt, Steps / Batch / Seed as 40–44 px rows, the Clothing switch, the price +
// Generate pinned at the foot). No hover: a tap on the character pins its references as a sheet.

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import RunColumn, { fmtClock } from "@/components/bar/RunColumn";
import ImageRefsGrid, { type ImageRefTile } from "@/components/bar/ImageRefsGrid";
import { PhotoCard, StackLayout, type StackPerson } from "@/components/bar/Stack";
import Peek, { fitIn, peekX, playerBox, type PeekProps } from "@/components/bar/Peek";
import BarTabs, { MODE_MODEL, PhoneModeSeg, takeSheetCarry } from "@/components/studio/BarTabs";
import { ImageCharacterPicker, ImageRefsPanel } from "@/components/studio/ImagePanels";
import { SWAP_BATCHES } from "@/components/studio/useSwapImage";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { toast } from "@/components/ui/feedback";
import { characterAvatar } from "@/lib/characters";
import { fmtUsd } from "@/lib/pricing";
import { thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";

const HIDE_MS = 180; // a panel waits this long after the pointer leaves (room to reach it)
/** a thumbnail URL dragged from the gallery → its original (the swap takes originals only) */
const originalOf = (url: string) => url.trim().replace(/\/cdn-cgi\/image\/[^/]+/, "");

/** "PNG · 1080×1920" from the canvas's file name and its own size (either may be unknown). */
function canvasLabel(name: string | undefined, w?: number, h?: number): string {
  const ext = (name?.match(/\.([a-z0-9]{2,4})$/i)?.[1] ?? "").toUpperCase().replace("JPEG", "JPG");
  return [ext, w && h ? `${w}×${h}` : ""].filter(Boolean).join(" · ");
}

export default function ImageBar() {
  const s = useStudio();
  const im = s.image;
  const c = im.character;
  const canvas = im.canvas;
  const phone = useIsPhone();

  // ── hover / pin / layers ──
  const [hover, setHoverState] = useState<boolean>(false); // the character card (or its panel)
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
  const [pin, setPin] = useState(false); // the references panel, pinned
  const [picker, setPicker] = useState(false);
  const [finder, setFinder] = useState(false);
  const [peek, setPeek] = useState<(PeekProps & { key: string }) | null>(null);
  // the canvas card while hovered (its Peek — size, place, picture — is read at render, so a photo
  // dropped on it meanwhile shows at its own aspect)
  const [canvasHover, setCanvasHover] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState(false); // a file dragged over the canvas card
  const canvasInput = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  // phone: the bar sheet expanded (collapsed = the summary above the tab bar)
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (takeSheetCarry()) queueMicrotask(() => setSheetOpen(true)); // switched here from Video's open sheet
  }, []);
  const refsOpen = !!c && !picker && (pin || hover);

  // ── Generate, and why not ──
  const blocked = im.blocked[0];
  /** a blocked click / ⌘⏎: show where the reason is fixed */
  const explain = (why: string) => {
    if (phone) setSheetOpen(true); // the reason sits in the sheet's footer
    if (why.startsWith("Drop a photo")) canvasInput.current?.click();
    else if (why.startsWith("Pick a character")) setPicker(true);
    else if (why.includes(" needs ")) setPin(true); // the references show the missing picture
    else if (why.startsWith("Uploading")) toast({ title: "Still uploading", detail: "Generate once the pictures are up" });
    else if (why.startsWith("The notes")) notesRef.current?.focus();
  };
  const generate = () => {
    const why = s.generateImage();
    if (why.length) explain(why[0]);
  };

  // ── keys: ⌘⏎ generates; Esc closes the topmost layer; a pasted picture is the canvas ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (s.lightboxId) return; // the lightbox owns the keys while open
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (s.mode !== "image") return;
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
      if (s.lightboxId || finder || document.querySelector(".rs-modal-ov")) return;
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (!f) return; // text pastes into the notes as usual
      e.preventDefault();
      im.setCanvasFile(f);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  // ── the stack: canvas + character ──
  const canvasSrc = canvas ? canvas.preview || canvas.url || null : null;
  const dropCanvas = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = Array.from(e.dataTransfer.files ?? []).find((x) => x.type.startsWith("image/"));
    if (f) return im.setCanvasFile(f);
    const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (url) im.setCanvasUrl(originalOf(url));
  };
  const avatar = c ? characterAvatar(c) : null;
  const person: StackPerson = {
    name: c?.name ?? "Pick a character",
    avatar,
    role: "Character",
    lifted: refsOpen,
    onClick: () => (c ? setPin((p) => !p) : setPicker(true)),
    // phone: no hover — the tap (onClick) pins the references sheet
    onMouseEnter: phone || !c ? undefined : hoverIn,
    onMouseLeave: phone || !c ? undefined : hoverOut,
    onName: () => setPicker((p) => !p),
  };
  const stack = (
    <StackLayout
      people={[person]}
      clip={
        <PhotoCard
          src={canvasSrc}
          label={canvas ? canvasLabel(canvas.name, canvas.width, canvas.height) : undefined}
          title={canvas ? undefined : "Drop a photo, click to pick one, or paste it"}
          busy={canvas?.uploading ? "uploading" : undefined}
          onRemove={
            canvas
              ? () => {
                  setCanvasHover(null); // the card is replaced by the drop card: no leave event comes
                  im.setCanvasFile(null);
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
          onDrop={dropCanvas}
          onClick={() => canvasInput.current?.click()}
          onMouseEnter={canvas && !phone ? (e) => setCanvasHover(e.currentTarget) : undefined}
          onMouseLeave={canvas && !phone ? () => setCanvasHover(null) : undefined}
          // the clip's drop card, word for word in its shape
          emptyTitle={<b>+ Add the photo</b>}
          emptySub={<span>drop or paste a photo here</span>}
        />
      }
    />
  );

  // hover on the canvas card: the Peek above the bar, the photo whole in the clip player's box
  const canvasSize = fitIn(playerBox(), canvas?.width, canvas?.height);
  const canvasPeekX = canvasHover && canvasSrc && !phone ? peekX(canvasHover, canvasHover.closest(".st-panel"), canvasSize.w) : null;

  // ── More references ──
  const clothingToken = im.clothingOn ? "@Image5" : undefined;
  const firstExtra = im.clothingOn ? 6 : 5; // the extras follow the clothing when it is on
  const extras: ImageRefTile[] = im.extras.map((x, i) => ({
    key: x.key,
    src: x.preview || x.url,
    name: x.name || "picture",
    token: `@Image${firstExtra + i}`,
    uploading: x.uploading,
  }));
  const onRefHover = (key: string | null, el?: HTMLElement | null) => {
    if (phone || !key || !el) return setPeek(null);
    const panel = el.closest(".st-panel") as HTMLElement | null;
    if (key === "clothing" && im.clothing) {
      const w = 200;
      setPeek({ key, x: peekX(el, panel, w), title: "Clothing", sub: im.clothing.name || "outfit", src: thumbUrl(im.clothing.url, 400), w, h: 356, token: clothingToken });
      return;
    }
    const x = extras.find((t) => t.key === key);
    if (!x) return setPeek(null);
    const w = 240;
    setPeek({ key, x: peekX(el, panel, w), title: "Extra", sub: x.name, src: thumbUrl(x.src, 400), w, h: 240, token: x.uploading ? undefined : x.token });
  };
  const refs = (
    <ImageRefsGrid
      clothing={im.clothing ? { src: im.clothing.url, name: im.clothing.name || "outfit" } : null}
      clothingOn={im.clothingOn}
      clothingToken={clothingToken}
      onClothingOn={im.setClothingOn}
      onClothingClear={() => im.pickClothing(null)}
      onOpenWardrobe={() => setFinder(true)}
      extras={extras}
      max={im.maxExtras}
      onAddFiles={(files) => files.forEach((f) => im.addExtra(f))}
      onAddUrl={(url) => im.addExtraUrl(originalOf(url))}
      onRemoveExtra={im.removeExtra}
      onHover={onRefHover}
    />
  );

  // ── the prompt: the Notes (the video pane's Notes box, its corner note too) ──
  const prompt = (
    <div className="st-iprompt">
      <div className="st-iprompt-head">
        <label className="st-h" htmlFor="st-image-notes">
          Notes for the prompt
        </label>
      </div>
      <div className="st-barpane-notes">
        <textarea
          id="st-image-notes"
          ref={notesRef}
          className="st-ta grow"
          value={im.task}
          maxLength={im.notesMax}
          placeholder="What should change? e.g. pale skin, no tattoos, looking down"
          onChange={(e) => im.setTask(e.target.value)}
        />
        <label className="cap" htmlFor="st-image-notes">
          read by prompt enhance
        </label>
      </div>
    </div>
  );

  // ── the run column ──
  const eta = fmtClock(im.etaSeconds);
  const costNote: ReactNode = (
    <>
      {im.batch > 1 && (
        <>
          <span className="num">
            ×{im.batch} = {fmtUsd(im.usdTotal)}
          </span>{" "}
          ·{" "}
        </>
      )}
      about <span className="num">{eta}</span> · RunPod
    </>
  );
  const clothingRow = (
    <label className={`st-irun-sw${im.clothing ? "" : " dim"}`}>
      <span className="t">
        Use the clothing reference
        {!im.clothing && <span className="s">pick one in the wardrobe</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={im.clothingOn}
        disabled={!im.clothing}
        className={`st-toggle${im.clothingOn ? " on" : ""}`}
        aria-label="Use the clothing reference"
        onClick={() => im.setClothingOn(!im.clothingOn)}
      />
    </label>
  );
  const run = (
    <RunColumn
      image={{
        steps: { value: im.steps, min: im.stepRange.min, max: im.stepRange.max, step: im.stepRange.step, onChange: im.setSteps },
        batch: { value: im.batch, options: SWAP_BATCHES, onChange: im.setBatch },
        seed: { value: im.seed, onChange: (d) => im.setSeed(d || null), onRoll: im.rollSeed, onClear: im.clearSeed },
      }}
      cost={fmtUsd(im.usd)}
      costUnit="/ image"
      costNote={costNote}
      more={phone ? clothingRow : undefined}
      primary={{ label: "Generate", shortcut: "⌘⏎", onClick: generate, blocked, onBlockedClick: () => blocked && explain(blocked) }}
    />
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
      {/* the panels above the bar */}
      {refsOpen && c && (
        <ImageRefsPanel
          c={c}
          pinned={pin}
          pick={im.refPick}
          onPick={im.pickRef}
          onClose={() => {
            setPin(false);
            setHoverState(false);
          }}
          onKeep={hoverIn}
          onLeave={hoverOut}
          onPinned={() => setPin(true)}
        />
      )}
      {picker && (
        <ImageCharacterPicker characters={s.video.characters} current={im.characterId} onPick={(id) => im.pickCharacter(id)} onClose={() => setPicker(false)} />
      )}
      {peek && <Peek x={peek.x} title={peek.title} sub={peek.sub} src={peek.src} w={peek.w} h={peek.h} token={peek.token} />}
      {canvasPeekX !== null && canvasSrc && (
        <Peek
          x={canvasPeekX}
          title={canvas?.name || "The photo"}
          sub={canvas?.width && canvas.height ? `${canvas.width}×${canvas.height}` : undefined}
          src={canvasSrc}
          w={canvasSize.w}
          h={canvasSize.h}
        />
      )}

      {phone && (sheetOpen || layerOpen) && <div className={`st-pscrim${layerOpen ? " top" : ""}`} onClick={closeTop} aria-hidden />}
      <div className={phone ? `st-bar-wrap st-pbar st-pibar${sheetOpen ? " open" : ""}` : "st-bar-wrap"}>
        {!phone ? (
          <BarTabs />
        ) : sheetOpen ? (
          <div className="st-pbar-head">
            <span className="st-pbar-grab" aria-hidden />
            <PhoneModeSeg open />
            <span className="k">{MODE_MODEL.image}</span>
            <span className="st-spacer" />
            <button type="button" className="st-pbar-chev" title="Close" aria-label="Close the generation bar" onClick={() => setSheetOpen(false)}>
              <Chevron down />
            </button>
          </div>
        ) : (
          <PhoneImageSummary
            canvasSrc={canvasSrc}
            avatar={avatar}
            name={c?.name ?? "Pick a character"}
            cost={fmtUsd(im.usd)}
            note={blocked ?? costNote}
            blocked={!!blocked}
            onOpen={() => setSheetOpen(true)}
            onGenerate={() => (blocked ? explain(blocked) : generate())}
          />
        )}
        <div className="st-bar st-ibar">
          {stack}
          <div className="st-bar-mid">
            {refs}
            <div className="st-bar-sep" />
            {prompt}
          </div>
          <div className="st-bar-sep" />
          {run}
        </div>
      </div>
      <input
        ref={canvasInput}
        type="file"
        accept="image/*"
        hidden
        data-testid="image-canvas-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) im.setCanvasFile(f);
          e.target.value = "";
        }}
      />
      <WardrobeFinder
        kind="outfit"
        open={finder}
        selectedUrl={im.clothing?.url ?? null}
        noneLabel="No clothing · keep the photo’s"
        onPick={(it) => im.pickClothing(it ? { id: it.id, url: it.url, name: it.name, folder: it.folder } : null)}
        onClose={() => setFinder(false)}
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

/** Phone only: the collapsed Image bar — grabber, Video | Image · "Qwen 2.1 … Clothing · Notes ⌃",
 *  the minis (canvas 64×114 −2°, character 62×86 3°), the name, the price + note, Generate. A tap
 *  anywhere but Generate / the seg opens the sheet. */
function PhoneImageSummary({ canvasSrc, avatar, name, cost, note, blocked, onOpen, onGenerate }: {
  canvasSrc: string | null;
  avatar: string | null;
  name: string;
  cost: string;
  note: ReactNode;
  blocked: boolean;
  onOpen: () => void;
  onGenerate: () => void;
}) {
  return (
    <div className="st-pbar-mini" onClick={onOpen}>
      <span className="st-pbar-grab" aria-hidden />
      <div className="st-pbar-hd">
        <PhoneModeSeg />
        <span className="k">{MODE_MODEL.image}</span>
        <span className="st-spacer" />
        <span className="s">Clothing · Notes</span>
        <button type="button" className="st-pbar-chev" title="Open" aria-label="Open the generation bar" aria-expanded={false}>
          <Chevron />
        </button>
      </div>
      <div className="st-pbar-body">
        <div className="st-pbar-stack" aria-hidden>
          <div className={`clip${canvasSrc ? "" : " none"}`}>
            {canvasSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(canvasSrc, 200)} alt="" />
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
            <b title={name}>{name}</b>
            <span className="cost num">
              {cost}
              <small> / image</small>
            </span>
            <span className={`note${blocked ? " why" : ""}`}>{note}</span>
          </div>
          <button
            type="button"
            className="st-primary"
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
