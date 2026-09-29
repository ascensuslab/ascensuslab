"use client";

// The Bulk bar in photos mode (2026-09-29, Bulk › Photos · Qwen 2.1): Studio › Image's 236 px bar
// (ImageBar) for a batch — under the same Clips | Photos tabs (BulkTabs), the same shell and parts:
//   Left 262: the batch stack — the first four photos as 2×2 minis (57×101, −2°, a click adds
//     photos), "12 photos" beside them, and the character card on top (120×166 at {104, 40, 3°},
//     "In every photo"): hover = the references peek (ImageRefsPanel: Head / Body /
//     Expressions @Image2–4, every version of each — a click uses that version for this batch),
//     click = pinned (✕ / Esc); the name ▾ = ImageCharacterPicker.
//   Middle (uniform, 2026-09-29 — the clips bar's shell: .st-bar-mid, no line after the stack):
//     More references (ImageRefsGrid, 330 = the clips bar's Outfit · Background · Props) — Clothing
//     (a wardrobe outfit, its own on / off) and the extras, the same for every photo; the folder
//     button opens the Wardrobe finder · line · "Notes for the prompt · every photo" (Daniel,
//     2026-09-29: "notes looks like it won't be appended") — the one textarea Gemini writes every
//     photo's prompt from, Studio's Notes box: "read by prompt enhance" in its corner (the long
//     line under the box is gone — it was cut at 1440), or the Queue run's error there (red).
//   Right: RunColumn wide (210, the clips bar's) with `image` — Steps, Batch (×n per photo), Seed;
//     "$0.064 / image", under it the batch's line: "12 photos × 2 = 24 images · $1.66 · about 5:30 ·
//     RunPod" (the tooltip splits RunPod from the prompt writer), then "Queue 12 photos ⌘⏎".
//     Blocked: the first reason takes the line's place; a click (or ⌘⏎) explains — the file picker
//     for no photos, the picker for no character, the references for a missing picture.
// Per photo (bulk-l, 2026-09-29 — R8's per-clip looks): with photos selected in the grid the bar edits
// THE SELECTION — the line under "More references" reads "for p-003" / "for 4 selected photos": a
// clothing pick = their own, ✕ / the finder's None = none for them, "Batch’s" = back to the batch's
// (an inherited picture at 55 % with a "batch’s" badge; a disagreeing selection reads "Mixed · pick to
// set all"); the extras stay batch-wide. ONE selected photo: the stack shows THAT photo as the canvas
// card ("p-003 · name") and the Notes edit its own notes (the batch's in grey as the placeholder; a
// blank field = the batch's; "Batch’s" clears them); several: the 2×2 minis of the selection + "4
// selected", the Notes disabled ("Select one photo to edit its notes"). Nothing selected = the batch.
// Keys (only while this bar is mounted): ⌘⏎ queues; Esc closes the topmost layer (picker › pinned
// references › the selection). State is the staging store (useBulk().photos); this file lays it out.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useBulk } from "@/components/bulk/useBulkStaging";
import { SWAP_CHARACTER_BLOCKER, SWAP_PHOTOS_BLOCKER, type PhotoOverride } from "@/components/bulk/useBulkPhotos";
import BulkTabs from "@/components/bulk/BulkTabs";
import RunColumn, { fmtClock } from "@/components/bar/RunColumn";
import ImageRefsGrid, { type ImageRefTile } from "@/components/bar/ImageRefsGrid";
import { PhotoCard, StackLayout, type StackPerson } from "@/components/bar/Stack";
import type { WardrobePic } from "@/components/bar/WardrobeRow";
import Peek, { peekX, type PeekProps } from "@/components/bar/Peek";
import { ImageCharacterPicker, ImageRefsPanel } from "@/components/studio/ImagePanels";
import { SWAP_BATCHES } from "@/components/studio/useSwapImage";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { toast } from "@/components/ui/feedback";
import { characterAvatar } from "@/lib/characters";
import { fmtUsd } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

const HIDE_MS = 180; // a panel waits this long after the pointer leaves (room to reach it)
/** a thumbnail URL dragged in → its original (the swap takes originals only) */
const originalOf = (url: string) => url.trim().replace(/\/cdn-cgi\/image\/[^/]+/, "");
const photosWord = (n: number) => (n === 1 ? "photo" : "photos");

/** The selection's clothing: all the batch's, all none, all the same own picture, or mixed. */
type SelCloth = { mode: "batch" | "none" | "own" | "mixed"; pic: WardrobePic | null };
function selCloth(ovs: readonly (PhotoOverride | undefined)[]): SelCloth {
  const key = (o: PhotoOverride | undefined) => (o?.outfit === undefined ? "batch" : o.outfit === null ? "none" : `own:${o.outfit.id}`);
  const k = key(ovs[0]);
  if (ovs.some((o) => key(o) !== k)) return { mode: "mixed", pic: null };
  return k === "batch" ? { mode: "batch", pic: null } : k === "none" ? { mode: "none", pic: null } : { mode: "own", pic: ovs[0]?.outfit ?? null };
}

export default function BulkPhotoBar({ selection, onClearSelection, onPickPhotos, onQueue }: {
  /** the photos selected in the grid (ids in grid order + "p-003" / "4 selected photos"); null = none */
  selection: { ids: string[]; label: string } | null;
  /** Esc / "Batch’s" in the stack: back to the batch view */
  onClearSelection: () => void;
  /** opens the photo file picker */
  onPickPhotos: () => void;
  /** creates the batch and opens its monitor (only called when nothing blocks) */
  onQueue: () => void;
}) {
  const s = useBulk();
  const ph = s.photos;
  const c = ph.character;
  // ── the selection (bulk-l) ──
  const sel = selection && selection.ids.length > 0 ? selection : null;
  const selPhotos = sel ? ph.photos.filter((p) => sel.ids.includes(p.id)) : [];
  const onePhoto = selPhotos.length === 1 ? selPhotos[0] : null;
  const scope = sel ? `for ${sel.label}` : "every photo";
  const sc = sel ? selCloth(sel.ids.map((id) => ph.overrides[id])) : null;
  // what the Clothing tile shows: the selection's (own / the batch's / none / mixed), else the batch's
  const batchCloth = ph.clothingOn ? ph.clothing : null;
  const shownCloth: WardrobePic | null = sc ? (sc.mode === "own" ? sc.pic : sc.mode === "batch" ? batchCloth : null) : ph.clothing;
  const shownOn = sc ? !!shownCloth : ph.clothingOn;
  const inherited = sc?.mode === "batch" && !!shownCloth;
  const ownClothes = ph.photos.filter((p) => ph.looks[p.id]?.clothingOwn).length;
  const ownNotes = ph.photos.filter((p) => ph.looks[p.id]?.taskOwn).length;
  const oneOv = onePhoto ? ph.overrides[onePhoto.id] : undefined;
  const pickCloth = (pic: WardrobePic | null) => (sel ? ph.setPhotoClothing(sel.ids, pic) : ph.pickClothing(pic));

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
  const [pin, setPin] = useState(false); // the references panel, pinned
  const [picker, setPicker] = useState(false);
  const [finder, setFinder] = useState(false);
  const [peek, setPeek] = useState<(PeekProps & { key: string }) | null>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const refsOpen = !!c && !picker && (pin || hover);

  // ── Queue, and why not ──
  const n = ph.photos.length;
  const blocked = ph.blockers[0];
  /** a blocked click / ⌘⏎: show where the reason is fixed */
  const explain = (why: string) => {
    if (why === SWAP_PHOTOS_BLOCKER) onPickPhotos();
    else if (why === SWAP_CHARACTER_BLOCKER || why.startsWith("Create a character")) setPicker(true);
    else if (why.includes(" needs ")) setPin(true); // the references show the missing picture
    else if (why.startsWith("Uploading")) toast({ title: "Still uploading", detail: "Queue once the photos are up" });
    else if (why.includes("didn’t upload")) toast({ title: "Some photos didn’t upload", detail: "click “retry” on a red tile, or remove it" });
    else if (why.startsWith("The notes")) notesRef.current?.focus();
  };
  const queue = () => {
    if (blocked) explain(blocked);
    else onQueue();
  };

  // ── keys: ⌘⏎ queues; Esc closes the topmost layer ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (document.querySelector(".rs-modal-ov, .st-wf-ov, .st-wf")) return; // a dialog / the finder is open
        e.preventDefault();
        queue();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".rs-modal-ov")) return; // a dialog is up: it closes itself
      if (picker) setPicker(false);
      else if (pin) {
        setPin(false);
        setHoverState(false);
      } else if (sel) onClearSelection(); // also from the notes field: esc always drops the selection
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── the stack: the first four photos + the character ──
  const avatar = c ? characterAvatar(c) : null;
  const person: StackPerson = {
    name: c?.name ?? "Pick a character",
    avatar,
    role: "In every photo",
    lifted: refsOpen,
    onClick: () => (c ? setPin((p) => !p) : setPicker(true)),
    onMouseEnter: c ? hoverIn : undefined,
    onMouseLeave: c ? hoverOut : undefined,
    onName: () => setPicker((p) => !p),
  };
  const selNote = sel && (
    <span className="st-psum st-psel">
      <span className="num on">{selPhotos.length}</span> selected ·{" "}
      <button type="button" className="st-link" title="Back to the batch · esc" onClick={onClearSelection}>
        Batch’s
      </button>
    </span>
  );
  const minis = onePhoto ? (
    <>
      <PhotoCard
        src={onePhoto.preview}
        tag="Photo"
        label={`${sel!.label} · ${onePhoto.name}`}
        title={`${sel!.label} · ${onePhoto.name} — its own clothing and notes are edited here · esc = the batch`}
        busy={onePhoto.uploading ? "uploading" : undefined}
      />
      {selNote}
    </>
  ) : sel ? (
    <>
      <div className="st-pminis sel" aria-label={`${selPhotos.length} selected photos`}>
        {[0, 1, 2, 3].map((i) => {
          const p = selPhotos[i];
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
      {selNote}
    </>
  ) : (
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
          const p = ph.photos[i];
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

  // ── More references (the Clothing tile: the selection's, else the batch's; the extras: every photo) ──
  const clothingToken = shownOn ? "@Image5" : undefined;
  const firstExtra = shownOn ? 6 : 5; // the extras follow the clothing when it is on
  const extras: ImageRefTile[] = ph.extras.map((x, i) => ({
    key: x.key,
    src: x.preview || x.url,
    name: x.name || "picture",
    token: `@Image${firstExtra + i}`,
    uploading: x.uploading,
  }));
  const onRefHover = (key: string | null, el?: HTMLElement | null) => {
    if (!key || !el) return setPeek(null);
    const panel = el.closest(".st-panel") as HTMLElement | null;
    if (key === "clothing" && shownCloth) {
      const w = 200;
      const whose = inherited ? `the batch’s · ${scope}` : scope;
      setPeek({ key, x: peekX(el, panel, w), title: "Clothing", sub: `${shownCloth.name || "outfit"} · ${whose}`, src: thumbUrl(shownCloth.url, 400), w, h: 356, token: clothingToken });
      return;
    }
    const x = extras.find((t) => t.key === key);
    if (!x) return setPeek(null);
    const w = 240;
    setPeek({ key, x: peekX(el, panel, w), title: "Extra", sub: x.name, src: thumbUrl(x.src, 400), w, h: 240, token: x.uploading ? undefined : x.token });
  };
  const refs = (
    <ImageRefsGrid
      clothing={shownCloth ? { src: shownCloth.url, name: shownCloth.name || "outfit" } : null}
      clothingOn={shownOn}
      clothingToken={clothingToken}
      onClothingOn={ph.setClothingOn}
      onClothingClear={() => pickCloth(null)}
      onOpenWardrobe={() => setFinder(true)}
      scope={scope}
      scopeSel={!!sel}
      scopeNote={!sel && ownClothes > 0 ? `${ownClothes} ${ownClothes === 1 ? "uses its" : "use their"} own` : undefined}
      onBatch={sc && sc.mode !== "batch" ? () => ph.setPhotoClothing(sel!.ids, undefined) : undefined}
      clothingInherited={inherited}
      clothingSwitch={!sel}
      clothingEmpty={
        !sc
          ? undefined
          : sc.mode === "mixed"
            ? { label: "Mixed", sub: "pick to set all", title: "The selected photos differ · pick one outfit for all of them" }
            : sc.mode === "none"
              ? { label: "No clothing", sub: "+ pick", title: `No clothing ${scope} — the photo’s own clothes stay · click to pick one` }
              : { label: "+ clothing", sub: "batch’s: none", title: `The batch has no clothing · pick one ${scope}` }
      }
      extras={extras}
      max={ph.maxExtras}
      onAddFiles={(files) => files.forEach((f) => ph.addExtra(f))}
      onAddUrl={(url) => ph.addExtraUrl(originalOf(url))}
      onRemoveExtra={ph.removeExtra}
      onHover={onRefHover}
    />
  );

  // ── Notes for the prompt (every photo · one selected photo's own · disabled for several) ──
  const batchTask = ph.task.trim().replace(/\s+/g, " ");
  const notesScope = sel ? (onePhoto ? sel.label : `${selPhotos.length} selected`) : "every photo";
  const notes = (
    <div className="st-iprompt st-bpnotes">
      <div className="st-iprompt-head">
        <label className="st-h" htmlFor="st-bp-notes">
          Notes for the prompt <span className={`sc${sel ? " on" : ""}`}>· {notesScope}</span>
        </label>
        <span className="st-spacer" />
        {onePhoto && typeof oneOv?.task === "string" ? (
          <button type="button" className="st-link st-bpnotes-batch" title="Back to the batch’s notes" onClick={() => ph.setPhotoTask(onePhoto.id, undefined)}>
            Batch’s
          </button>
        ) : !sel && ownNotes > 0 ? (
          <span className="st-bpnotes-own" title={`${ownNotes} ${ownNotes === 1 ? "photo uses its" : "photos use their"} own notes — select one to see them`}>
            <span className="num">{ownNotes}</span> own
          </span>
        ) : null}
      </div>
      <div className="st-barpane-notes">
        {onePhoto ? (
          <textarea
            id="st-bp-notes"
            ref={notesRef}
            key={onePhoto.id}
            className="st-ta grow"
            value={oneOv?.task ?? ""}
            maxLength={ph.notesMax}
            placeholder={batchTask ? `Batch’s: ${batchTask}` : "This photo’s notes — the batch has none. e.g. pale skin, looking down"}
            onChange={(e) => ph.setPhotoTask(onePhoto.id, e.target.value)}
          />
        ) : sel ? (
          <textarea id="st-bp-notes" ref={notesRef} className="st-ta grow" value="" disabled placeholder="Select one photo to edit its notes" />
        ) : (
          <textarea
            id="st-bp-notes"
            ref={notesRef}
            className="st-ta grow"
            value={ph.task}
            maxLength={ph.notesMax}
            placeholder="What should change in every photo? e.g. pale skin, no tattoos, looking down"
            onChange={(e) => ph.setTask(e.target.value)}
          />
        )}
        {/* Studio's corner note (the box keeps its size); a failed Queue's error takes the corner, red */}
        {ph.error ? (
          <label className="cap bad" htmlFor="st-bp-notes" title={ph.error}>
            {ph.error}
          </label>
        ) : (
          <label className="cap" htmlFor="st-bp-notes">
            read by prompt enhance
          </label>
        )}
      </div>
    </div>
  );

  // ── the run column ──
  const cost = ph.cost;
  const costNote: ReactNode = (
    <span
      title={`RunPod ≈ ${fmtUsd(cost.runpodUsd)} (${cost.images} × ${fmtUsd(cost.perImageUsd)}) + the prompt writer ≈ ${fmtUsd(cost.writerUsd)} (≈ $0.01 a photo) — app spend. The time assumes warm workers, 8 photos at once.`}
    >
      {ph.batch > 1 ? (
        <>
          <span className="num">{n}</span> {photosWord(n)} × <span className="num">{ph.batch}</span> = <span className="num">{cost.images}</span> images
        </>
      ) : (
        <>
          <span className="num">{n}</span> {photosWord(n)}
        </>
      )}
      {" · "}
      <span className="num">{fmtUsd(cost.totalUsd)}</span> · about <span className="num">{fmtClock(ph.etaSeconds)}</span> · RunPod
    </span>
  );
  const run = (
    <RunColumn
      wide
      image={{
        steps: { value: ph.steps, min: ph.stepRange.min, max: ph.stepRange.max, step: ph.stepRange.step, onChange: ph.setSteps },
        batch: { value: ph.batch, options: SWAP_BATCHES, onChange: ph.setBatch, per: "photo" },
        seed: { value: ph.seed, onChange: (d) => ph.setSeed(d || null), onRoll: ph.rollSeed, onClear: ph.clearSeed },
      }}
      cost={fmtUsd(cost.perImageUsd)}
      costUnit="/ image"
      costNote={costNote}
      primary={{
        label: ph.phase === "creating" ? "Creating…" : n > 0 ? `Queue ${n} ${photosWord(n)}` : "Queue photos",
        shortcut: ph.phase === "creating" ? undefined : "⌘⏎",
        onClick: queue,
        blocked,
        onBlockedClick: () => blocked && explain(blocked),
      }}
    />
  );

  return (
    <>
      {/* the panels above the bar */}
      {refsOpen && c && (
        <ImageRefsPanel
          c={c}
          pinned={pin}
          pick={ph.refPick}
          onPick={ph.pickRef}
          sub="references for every photo"
          pickNote={`This batch uses this pick · ${c.gender === "man" ? "his" : "her"} ★ default stays as it is`}
          onClose={() => {
            setPin(false);
            setHoverState(false);
          }}
          onKeep={hoverIn}
          onLeave={hoverOut}
          onPinned={() => setPin(true)}
        />
      )}
      {picker && <ImageCharacterPicker characters={ph.characters} current={ph.characterId} onPick={(id) => ph.pickCharacter(id)} onClose={() => setPicker(false)} />}
      {peek && <Peek x={peek.x} title={peek.title} sub={peek.sub} src={peek.src} w={peek.w} h={peek.h} token={peek.token} />}

      <div className="st-bar-wrap">
        <BulkTabs />
        <div className="st-bar st-ibar st-bpbar">
          {stack}
          <div className="st-bar-mid">
            {refs}
            <div className="st-bar-sep" />
            {notes}
          </div>
          <div className="st-bar-sep" />
          {run}
        </div>
      </div>
      <WardrobeFinder
        kind="outfit"
        open={finder}
        selectedUrl={shownCloth?.url ?? null}
        noneLabel={onePhoto ? "No clothing · keep the photo’s" : "No clothing · keep each photo’s"}
        onPick={(it) => pickCloth(it ? { id: it.id, url: it.url, name: it.name, folder: it.folder } : null)}
        onChange={() => void s.wan.refreshWardrobe()}
        onClose={() => setFinder(false)}
      />
    </>
  );
}
