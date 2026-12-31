"use client";

// References — her sheet of 18. The model is slotsModel.ts (the 18, the tiles' words and classes, placeFiles, Put in a
// slot, the lightbox's order, the turn's maths); the 18 themselves are src/lib/characterSlots.ts; the look is
// characters.css. One row per slot — nothing is ever "held" in the data; a man has no figure.
//   The head: "References" · "{n} of 18" (her filled slots, never the extras) · References | Templates | Candid photos
//   (radiogroup "Show"; CA1 2026-12-13: "Pictures" renamed References, Candid photos added) · the quiet Upload (several
//   pictures, placed by their names). The phone: the title over the count, Upload at the right, the switch a full-width
//   row under the head.
//   Candid photos (CA1): `candids.view` (CandidPhotos.tsx — CharacterPage mounts it) in place of the sheet AND its group;
//   the count is her photos' ("12 photos"), the head's Upload and a drop of files anywhere on References go to
//   `candids.onFiles` (every file one of her candid photos, by no name), the drop card says so; no 360° videos beside it.
//   The body: her 360° videos (TurnVideos.tsx — VID4: full body then face, beside the sheet when the screen has room, above
//   it otherwise and at 390; none → no panel, the sheet the full width), then the sheet — 1440: the heads row
//   (03 04 01 05 02 · 16 17 14 18 15) and the floor row (06 07 · 10 08 09 11 · 12 13); 390: 5 · 5 · 4 · 4 — then Extras.
//   A slot is a tile holding a full-size button (its title "{nn} · {name}"; "Add …" / "Open …"). Empty: her figure, the
//   add mark (1440); a click / tap opens a picker for ONE picture, for this slot. Filled: her picture whole on the tile
//   floor (the no-background copy, else the original — contained, never cropped); a click / tap opens the lightbox;
//   Options (1440 — hover and keyboard focus) → Replace · Move to Extras · Download original · Remove picture. States: a
//   file over it · uploading / being replaced (the new picture at 50 % with the 2 px bar — the upload 0–70 %, the record
//   100 %) · failed (red until the next try at the slot or its toast closes). The number under each tile, 14–18 with
//   their expression marks.
//   Extras: the label edited in place, its tag, the label asked before a picture goes up, "Add an extra". Its menu: Put
//   in a slot (01–18 — an empty number moves it in, a filled one swaps), Use it for, Remove picture.
//   Files (1440): dropped anywhere on References — the dashed outline and "Drop to add" — each goes by its name (the
//   page's placeFiles); one file on a tile takes that tile. The phone drags nothing: a tap, Upload, Add an extra.
//   Templates: `templatesView` (TemplatesView.tsx — CharacterPage mounts it) in the sheet's place, and in the group under
//   it "Her sheets" — her extras whose label says sheet / template (characters.isTemplateAsset), the same tiles and menu;
//   a picture added there gets "… sheet" on its label (templateLabel). Pictures' Extras lists only the other extras.
//   The lightbox (lightbox/Lightbox.tsx, on document.body): the set = her filled slots in number order, then her extras;
//   its items are slotLightboxItems (slotLightbox.ts). A picture going up to its slot, with a write in flight, or in a
//   slot an extra is being put in is HELD: its sheet offers none of Replace · Move to Extras · Remove. A picture that
//   leaves the set closes it.
//   A slot an extra is being put in takes no drop, no tap, no Options, and its number in another extra's Put in a slot is
//   off, until the read lands; every Replace hands the page the picture the person saw there (`seen`), and the server
//   replaces only that one.
//   In TEAM MODE the lightbox's last Info row is "Added by | daniel" (docs/TEAM.md). Nothing on a tile.

import { useCallback, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import Lightbox from "@/components/lightbox/Lightbox";
import CrispImg from "@/components/ui/CrispImg";
import { SLOT_ROWS_PHONE } from "@/lib/characterSlots";
import { downloadUrl } from "@/lib/download";
import { peopleNames } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { FOR_USE_ANY, forUseOf, isTemplateAsset, slotOfAsset, templateLabel, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import type { WanGender } from "@/lib/wan/types";
import { CH_COPY, extraTag, type UseNames } from "./characterModel";
import {
  SHEET_ROWS_DESKTOP,
  SLOT_COPY,
  filledCount,
  herVideos,
  putInSlotGrid,
  slotAssets,
  slotPictureUrl,
  slotTile,
  type PickCell,
} from "./slotsModel";
import Portal from "./Portal";
import { menuKeys, useMenu } from "./refMenu";
import { CANDID_COPY } from "./candidsModel";
import { fitStyle, sheetFits, type SlotFit } from "./sheetFit";
import { useSheetBoxes } from "./useSubjectBoxes";
import { slotLightboxItems } from "./slotLightbox";
import TurnVideos from "./TurnVideos";

export type UseOption = { tag: string; name: string };
/** a picture chosen for Extras, waiting for its label (nothing uploaded yet) */
export type LabelPending = { uid: number; preview: string; name: string };
/** a picture going up — to a slot (1–18), or to Extras (`slot` null) under its label; `pct` 0–100 (the upload fills 0–70,
 *  the record 100); `done` = recorded, it leaves when the page's next read shows it */
export type PendingUpload = { uid: number; slot: number | null; label?: string; preview: string; name: string; pct: number; done?: boolean; candid?: boolean };
export type ReferencesView = "references" | "templates" | "candids";
/** CA1: Candid photos as References draws it — the list (CandidPhotos), her count, where files go */
export type CandidsPart = { view: ReactNode; count: number; onFiles: (files: File[]) => void };

/** An extra's menu words: Use it for · Every model · Remove picture (below Put in a slot). */
export const REF_MENU = {
  useFor: "Use it for",
  every: "Every model",
  remove: "Remove picture",
} as const;

/** the menus' widths (the slot menu 224; an extra's 236) — the side a menu opens to keeps it on screen */
const SLOT_MENU_W = 224;
const EXTRA_MENU_W = 236;
const NO_SLOTS: ReadonlySet<number> = new Set();

const Plus = ({ size, stroke = 2 }: { size: number; stroke?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Tick = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const Dots = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

export type ReferencesProps = {
  c: CharacterWithAssets;
  names: UseNames;
  uses: readonly UseOption[];
  /** the pictures going up, each with its percent */
  pending: readonly PendingUpload[];
  /** the slots whose last upload failed (red until the next try at the slot or its toast closes) */
  failed?: ReadonlySet<number>;
  /** the pictures with a write in flight (their Options are off) */
  working: ReadonlySet<string>;
  /** the slots an extra is being put in (a Put in a slot / swap in flight): the tile takes no Replace, Move, Remove, drop
   *  or tap, its sheet is held and its number in an extra's Put in a slot is off, until the read lands */
  moving?: ReadonlySet<number>;
  phone?: boolean;
  /** pictures to place — several by their names (the section's drop, Upload); ONE on a tile (`tile`: its picker, Replace, a
   *  drop on it) takes that tile. `seen` = the id of the picture the person saw on that tile when they chose (null: an empty
   *  tile) — a Replace replaces only it */
  onAddFiles: (files: File[], tile?: number, seen?: string | null) => void;
  /** the Extras add tile's pictures (each waits for its label) */
  onAddExtras: (files: File[]) => void;
  /** a slot's picture → Extras, under the slot's name */
  onMoveToExtras: (a: CharacterAsset) => void;
  /** an extra → slot n (an empty one: it moves in; a filled one: the two swap) */
  onPutInSlot: (a: CharacterAsset, n: number) => void;
  /** an extra's Use it for (a slot serves every model) */
  onSetUse: (a: CharacterAsset, tag: string) => void;
  /** an extra's label (a slot's name is fixed) */
  onSetLabel: (a: CharacterAsset, label: string | null) => void;
  onRemove: (a: CharacterAsset) => void;
  /** the pictures chosen for Extras, waiting for their labels; Add uploads one with its label, Cancel drops it */
  labelling?: readonly LabelPending[];
  onLabelAdd?: (uid: number, label: string) => void;
  onLabelCancel?: (uid: number) => void;
  /** the Templates view, drawn in the sheet's place while the switch says Templates; absent = the place empty */
  templatesView?: ReactNode;
  /** CA1: Candid photos (the switch's third choice); absent = no such choice */
  candids?: CandidsPart;
  // the golden's first state (the page never sets them)
  view?: ReferencesView;
  /** the picture whose menu is open */
  menu?: string;
  /** the slot a file is over */
  over?: number;
  /** files over References */
  dropping?: boolean;
};

type DropHandlers = {
  onDragOver: (e: DragEvent) => void;
  onDragLeave: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
};
const fileDrag = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
/** how many files a drag carries (the browser tells the count, not the names, before the drop); unknown → 1 */
const fileCount = (e: DragEvent): number => {
  const items = e.dataTransfer?.items;
  if (!items) return 1;
  let k = 0;
  for (const it of Array.from(items)) if (it.kind === "file") k++;
  return k || 1;
};
const leaving = (e: DragEvent) => (e.currentTarget as Node).contains(e.relatedTarget as Node | null);
/** the event happened in the section's own DOM — not in the lightbox it portals onto document.body (React bubbles portal events
 *  up its tree: a file dropped on the open lightbox is no drop on References) */
const inside = (e: DragEvent) => (e.currentTarget as Node).contains(e.target as Node | null);

export default function References({
  c,
  names,
  uses,
  pending,
  failed = NO_SLOTS,
  working,
  moving = NO_SLOTS,
  phone = false,
  onAddFiles,
  onAddExtras,
  onMoveToExtras,
  onPutInSlot,
  onSetUse,
  onSetLabel,
  onRemove,
  labelling = [],
  onLabelAdd,
  onLabelCancel,
  templatesView,
  candids,
  view: firstView = "references",
  menu: firstMenu,
  over: firstOver,
  dropping: firstDropping = false,
}: ReferencesProps) {
  const sa = useMemo(() => slotAssets(c), [c]);
  // SA1: her figures lined up whatever each picture's framing (sheetFit.ts) — the person's box in each tile's picture
  // C3: each group of the sheet lines up once — when its boxes are all in, or at a cap (useSheetBoxes, sheetFit.ts)
  const tileUrls = useMemo(() => {
    const out: Record<number, string> = {};
    for (const [n, a] of Object.entries(sa.bySlot)) if (a) out[Number(n)] = slotPictureUrl(a);
    return out;
  }, [sa]);
  const boxes = useSheetBoxes(tileUrls);
  const fits = useMemo(() => sheetFits(boxes, phone ? "phone" : "desktop"), [boxes, phone]);
  // her 360° videos — the panels left of the sheet (VID4); none → no panel, the sheet the full width
  const videos = useMemo(() => herVideos(c), [c]);
  const [pickedView, setView] = useState<ReferencesView>(firstView);
  const view: ReferencesView = pickedView === "candids" && !candids ? "references" : pickedView;
  const onCandids = view === "candids" && !!candids;
  // References shows her single extras; Templates her extras labelled as sheets (the made templates sit above them)
  const shownExtras = useMemo(() => sa.extras.filter((a) => isTemplateAsset(a) === (view === "templates")), [sa, view]);
  // files for the section (the head's Upload, a drop): her candid photos while that view is on, else placed by their names
  const sectionFiles = (files: File[]) => (onCandids && candids ? candids.onFiles(files) : onAddFiles(files));
  // the picture whose menu is open, and whether it opens to the left (near the screen's right edge)
  const [menu, setMenu] = useState<{ id: string; end: boolean } | null>(firstMenu ? { id: firstMenu, end: false } : null);
  const [over, setOver] = useState<number | null>(firstOver ?? null);
  const [dropping, setDropping] = useState(firstDropping);
  // the open picture (null = closed); the set is all of hers
  const [lb, setLb] = useState<string | null>(null);
  const pickInput = useRef<HTMLInputElement>(null);
  // the slot the picker is for, and the picture the person saw there when they chose (a Replace names it)
  const pickFor = useRef<{ n: number; seen: string | null } | null>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  // who added each picture — team mode only (the people the seed names)
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openPicture = (key: string) => {
    setMenu(null);
    setLb(key);
  };
  /** the picker for ONE picture, for slot n (an empty slot's click / tap, a filled one's Replace — `seen`, its picture) */
  const pick = (n: number, seen: string | null) => {
    setMenu(null);
    pickFor.current = { n, seen };
    const el = pickInput.current;
    if (!el) return;
    el.value = "";
    el.click();
  };
  const toggleMenu = (id: string, opener: HTMLElement, width: number) => {
    const box = opener.closest(".ch-spos, .ch-xref")?.getBoundingClientRect();
    const end = !!box && box.left + width > window.innerWidth - 8;
    setMenu((m) => (m?.id === id ? null : { id, end }));
  };

  const ups = new Map<number, PendingUpload>();
  for (const p of pending) if (p.slot !== null) ups.set(p.slot, p);
  const extrasUp = pending.filter((p) => p.slot === null && !p.candid);
  // the slots a picture is going up to take no Put in a slot (a swap there would put the extra where the Replace lands —
  // the server's replace deletes whoever holds the slot then; an empty one would send the upload to Extras)
  const upSlots: ReadonlySet<number> = new Set(ups.keys());

  // her set in the lightbox's reference mode (slotLightbox.ts) — the no-background copies, the rows, Copy id = the uuid,
  // the phone's (i) actions. Here, after `ups`: `held` reads it while the set is built. Replace gets the file the
  // lightbox's picker chose (the handlers touch no ref: react-hooks/refs) and closes the lightbox, so the tile's bar shows
  // the upload; Move to Extras and Remove leave it open. A held picture's sheet offers none of the three, as its tile's
  // Options are off. No memo: the page's handlers are new arrows on each of its renders (the set is at most 18 + her extras).
  const lbItems = lb
    ? slotLightboxItems(
        c,
        names,
        {
          onReplace: (a, file) => {
            const n = slotOfAsset(a);
            if (n === null || ups.has(n) || moving.has(n)) return;
            setLb(null);
            onAddFiles([file], n, a.id);
          },
          onMoveToExtras,
          onRemove,
          held: (a) => {
            const n = slotOfAsset(a);
            return working.has(a.id) || (n !== null && (ups.has(n) || moving.has(n)));
          },
        },
        { mode: team.mode, people },
      )
    : [];
  // the open picture left the set (removed; replaced — the new picture is a new row): closed, and forgotten, so the next tap
  // is a fresh open (the lightbox resets Original, the panel and the sheet when nothing is drawn)
  const lbOpen = lb !== null && lbItems.some((x) => x.key === lb) ? lb : null;
  if (lb !== null && lbOpen === null) setLb(null);

  // files (1440): one over a tile → that tile; anywhere else on References (or several at once) → the section, by their
  // names. `seen` = the tile's picture as drawn (a drop on a filled tile replaces only it)
  const tileDrop = (n: number, seen: string | null): DropHandlers => ({
    onDragOver: (e) => {
      if (!fileDrag(e) || fileCount(e) > 1) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "copy";
      setOver(n);
      setDropping(false);
    },
    onDragLeave: (e) => {
      if (leaving(e)) return;
      setOver((o) => (o === n ? null : o));
    },
    onDrop: (e) => {
      if (!fileDrag(e)) return;
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length !== 1) return; // several follow their names: the section takes them
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      setDropping(false);
      onAddFiles(files, n, seen);
    },
  });
  const sectionDrop: Partial<DropHandlers> = phone
    ? {}
    : {
        onDragOver: (e) => {
          if (!fileDrag(e) || !inside(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDropping(true);
          setOver(null);
        },
        onDragLeave: (e) => {
          if (leaving(e)) return;
          setDropping(false);
          setOver(null);
        },
        onDrop: (e) => {
          if (!fileDrag(e) || !inside(e)) return;
          e.preventDefault();
          setDropping(false);
          setOver(null);
          const files = Array.from(e.dataTransfer.files ?? []);
          if (files.length) sectionFiles(files);
        },
      };

  const slot = (n: number) => {
    const asset = sa.bySlot[n] ?? null;
    const up = ups.get(n) ?? null;
    // an extra is being put in this slot — the tile takes no drop and no tap until the read lands (a file dropped on it now
    // would be a Replace of the picture moving out)
    const held = moving.has(n);
    const open = !!asset && !up && !phone && menu?.id === asset.id;
    return (
      <SlotPos
        key={n}
        n={n}
        asset={asset}
        fit={fits[n] ?? null}
        up={up}
        held={held}
        fail={failed.has(n)}
        over={over === n && !up}
        menuOpen={open}
        busy={!!asset && (working.has(asset.id) || held)}
        gender={c.gender}
        phone={phone}
        eager={(phone ? SLOT_ROWS_PHONE[0] : SHEET_ROWS_DESKTOP[0].flat()).includes(n)}
        drop={phone || up || held ? null : tileDrop(n, asset?.id ?? null)}
        onHit={() => {
          if (up || held) return;
          if (asset) openPicture(asset.id);
          else pick(n, null);
        }}
        onOptions={(el) => asset && toggleMenu(asset.id, el, SLOT_MENU_W)}
      >
        {open && asset && (
          <SlotMenu
            n={n}
            end={!!menu?.end}
            onClose={closeMenu}
            onReplace={() => pick(n, asset.id)}
            onMove={() => {
              setMenu(null);
              onMoveToExtras(asset);
            }}
            onDownload={() => {
              setMenu(null);
              void downloadUrl(asset.url);
            }}
            onRemove={() => {
              setMenu(null);
              onRemove(asset);
            }}
          />
        )}
      </SlotPos>
    );
  };

  const views: readonly ReferencesView[] = candids ? ["references", "templates", "candids"] : ["references", "templates"];
  const seg = (
    <div className="ch-viewseg" role="radiogroup" aria-label={SLOT_COPY.show}>
      {views.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={view === v} data-view={v} onClick={() => setView(v)}>
          {v === "references" ? SLOT_COPY.references : v === "templates" ? SLOT_COPY.templates : CANDID_COPY.title}
        </button>
      ))}
    </div>
  );

  return (
    <section className="ch-sec ch-slots" data-testid="references" {...sectionDrop}>
      <div className="ch-sech">
        <div className="tt">
          <span className="t">{CH_COPY.references}</span>
          <span className="s tnum">{onCandids && candids ? CANDID_COPY.count(candids.count) : SLOT_COPY.count(filledCount(sa))}</span>
        </div>
        <span className="sp" />
        {!phone && seg}
        <button type="button" className="ch-upload" title={onCandids ? CANDID_COPY.uploadTip : SLOT_COPY.uploadTip} data-ref-upload="" onClick={() => uploadInput.current?.click()}>
          <svg width={phone ? 15 : 14} height={phone ? 15 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 15V4 M7 9l5-5 5 5 M5 20h14" />
          </svg>
          {SLOT_COPY.upload}
        </button>
      </div>
      {phone && seg}
      <div className="ch-slotsbody">
        {onCandids && candids ? (
          candids.view
        ) : (
          <>
            <div className="ch-sheetwrap">
              <TurnVideos videos={videos} />
              {view === "references" ? (
                <div className="ch-sheet" data-sheet="">
                  {phone
                    ? SLOT_ROWS_PHONE.map((row, r) => (
                        <div key={r} className={`ch-sgrid c${row.length}`}>
                          {row.map(slot)}
                        </div>
                      ))
                    : SHEET_ROWS_DESKTOP.map((families, r) => (
                        <div key={r} className={r === SHEET_ROWS_DESKTOP.length - 1 ? "ch-srow floor" : "ch-srow"}>
                          {families.map((fam, f) => (
                            <div key={f} className="ch-sfam">
                              {fam.map(slot)}
                            </div>
                          ))}
                        </div>
                      ))}
                </div>
              ) : (
                (templatesView ?? <div className="ch-sheet" data-templates="" />)
              )}
            </div>
            <div className="ch-group ch-xgroup" data-role={view === "templates" ? "sheet" : "extra"}>
              <span className="gl">{view === "templates" ? CH_COPY.sheets : CH_COPY.extras}</span>
              <div className="tiles">
                {shownExtras.map((a) => {
                  const open = !phone && menu?.id === a.id;
                  return (
                    <ExtraTile
                      key={a.id}
                      a={a}
                      names={names}
                      phone={phone}
                      busy={working.has(a.id)}
                      menuOpen={open}
                      onOpen={() => openPicture(a.id)}
                      onOptions={(el) => toggleMenu(a.id, el, EXTRA_MENU_W)}
                      onSetLabel={(l) => onSetLabel(a, l)}
                    >
                      {open && (
                        <ExtraMenu
                          a={a}
                          grid={putInSlotGrid(sa, a.label)}
                          uploading={upSlots}
                          moving={moving}
                          uses={uses}
                          end={!!menu?.end}
                          onClose={closeMenu}
                          onPut={(n) => {
                            setMenu(null);
                            onPutInSlot(a, n);
                          }}
                          onSetUse={(tag) => {
                            setMenu(null);
                            onSetUse(a, tag);
                          }}
                          onRemove={() => {
                            setMenu(null);
                            onRemove(a);
                          }}
                        />
                      )}
                    </ExtraTile>
                  );
                })}
                {extrasUp.map((u) => (
                  <div key={u.uid} className="ch-xref" data-pending={u.uid}>
                    <div className="ch-slot is-up" title={u.label ?? u.name}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="pic up" alt="" src={u.preview} />
                      <span className="bar" aria-hidden="true">
                        <i style={{ width: `${u.pct}%` }} />
                      </span>
                    </div>
                    <span className="ch-xlbl t">{u.label ?? ""}</span>
                    <span className="tag">&nbsp;</span>
                  </div>
                ))}
                {labelling.map((p, i) => (
                  <LabelAsk key={p.uid} p={p} focus={i === 0} onAdd={(l) => onLabelAdd?.(p.uid, view === "templates" ? templateLabel(l) : l)} onCancel={() => onLabelCancel?.(p.uid)} />
                ))}
                <label htmlFor="ch-file-extra" className="ch-addref" title={view === "templates" ? CH_COPY.sheetsAdd : CH_COPY.extrasAdd} data-add="extra">
                  <Plus size={phone ? 16 : 14} />
                  {view === "templates" ? CH_COPY.sheetsAdd : CH_COPY.extrasAdd}
                </label>
                <input
                  id="ch-file-extra"
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    if (files.length) onAddExtras(files);
                  }}
                />
              </div>
            </div>
          </>
        )}
      </div>
      {/* the head's Upload: several pictures, placed by their names */}
      <input
        ref={uploadInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-ref-upload-input=""
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) sectionFiles(files);
        }}
      />
      {/* a slot's picker: ONE picture, for that slot (photos, camera or files on a phone) */}
      <input
        ref={pickInput}
        type="file"
        accept="image/*"
        hidden
        data-ref-pick-input=""
        onChange={(e) => {
          const file = e.target.files?.[0];
          const p = pickFor.current;
          e.target.value = "";
          pickFor.current = null;
          if (file && p) onAddFiles([file], p.n, p.seen);
        }}
      />
      {dropping && !phone && (
        <div className="ch-dropov" aria-hidden="true" data-drop="">
          <div className="dm hl-pop">
            <span className="t">{SLOT_COPY.dropTitle}</span>
            <span className="d">{onCandids ? CANDID_COPY.dropRule : SLOT_COPY.dropRule}</span>
          </div>
        </div>
      )}
      <Portal>
        <Lightbox items={lbItems} openKey={lbOpen} onOpen={setLb} back="references" />
      </Portal>
    </section>
  );
}

/** One slot: the tile with its button, the picture or the figure and the add mark, Options (1440), the bar while a
 *  picture goes up; the number under it (14–18 with their marks); its menu (`children`). */
function SlotPos({ n, asset, fit, up, held, fail, over, menuOpen, busy, gender, phone, eager, drop, onHit, onOptions, children }: {
  n: number;
  asset: CharacterAsset | null;
  /** SA1: where its picture goes in the tile (lined up with its row), else null = the plain fit */
  fit: SlotFit | null;
  up: PendingUpload | null;
  /** an extra is being put in it — its button is off (aria-disabled) as while a picture goes up */
  held: boolean;
  fail: boolean;
  over: boolean;
  menuOpen: boolean;
  busy: boolean;
  gender: WanGender;
  phone: boolean;
  /** IMG1: in the sheet's first row — its sharp picture loads first (CrispImg eager) */
  eager: boolean;
  drop: DropHandlers | null;
  onHit: () => void;
  onOptions: (opener: HTMLElement) => void;
  children?: ReactNode;
}) {
  const failed = fail && !up;
  const t = slotTile(n, asset, { state: up ? "uploading" : failed ? "failed" : "rest", gender });
  const cls = `${t.cls}${over ? " is-over" : ""}${menuOpen ? " is-menu" : ""}`;
  return (
    <div className="ch-spos" data-slot={t.nn}>
      <div className={cls} title={t.title} {...(drop ?? {})}>
        <button type="button" className="hit" aria-label={t.aria} aria-disabled={up || held ? true : undefined} data-ref-open={asset && !up ? "" : undefined} onClick={onHit} />
        {up ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="pic up" alt="" src={up.preview} />
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${up.pct}%` }} />
            </span>
          </>
        ) : t.src ? (
          <>
            {/* IMG1: the 400 px thumb at once, then the same picture resized for the tile's real width × the screen's density */}
            {/* SA1: lined up with its row, the picture sits in a box placed by the person in it (sheetFit.ts) */}
            <FitBox fit={fit}>
              <CrispImg className="pic" url={t.src} {...fileSize(asset, t.src)} eager={eager} draggable={false} />
            </FitBox>
            {!phone && (
              <button
                type="button"
                className="opt"
                title={SLOT_COPY.options}
                aria-label={t.optAria ?? SLOT_COPY.options}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                disabled={busy}
                data-ref-menu=""
                onClick={(e) => onOptions(e.currentTarget)}
              >
                <Dots />
              </button>
            )}
          </>
        ) : (
          <>
            {t.figure && (
              <span className={t.figure} aria-hidden="true">
                <i />
                <b />
              </span>
            )}
            {!phone && (
              <span className="add" aria-hidden="true">
                <Plus size={12} stroke={2.2} />
              </span>
            )}
          </>
        )}
      </div>
      <span className={failed ? "ch-dno fail" : "ch-dno"} aria-hidden="true">
        {t.nn}
        {t.mark && (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d={t.mark} />
          </svg>
        )}
      </span>
      {children}
    </div>
  );
}

/** SA1: the picture's box placed by the person in it (sheetFit.ts), or the picture as it is (the plain fit) */
function FitBox({ fit, children }: { fit: SlotFit | null; children: ReactNode }) {
  return fit ? (
    <span className="fit" style={fitStyle(fit)}>
      {children}
    </span>
  ) : (
    <>{children}</>
  );
}

/** A filled slot's menu (1440): Replace · Move to Extras · Download original · — · Remove picture, 4 below the tile
 *  (left-aligned; right-aligned near the screen's edge). Built on .ch-tmenu + the app's .hl-pop. */
function SlotMenu({ n, end, onClose, onReplace, onMove, onDownload, onRemove }: {
  n: number;
  end: boolean;
  onClose: () => void;
  onReplace: () => void;
  onMove: () => void;
  onDownload: () => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useMenu(ref, onClose);
  return (
    <div className={`ch-tmenu is-slot hl-pop${end ? " end" : ""}`} ref={ref} role="menu" aria-label={SLOT_COPY.optionsAria(n)} onKeyDown={menuKeys} data-slot-menu="">
      <button type="button" role="menuitem" className="row" onClick={onReplace}>
        <span className="n">{SLOT_COPY.replace}</span>
      </button>
      <button type="button" role="menuitem" className="row" onClick={onMove}>
        <span className="n">{SLOT_COPY.moveToExtras}</span>
      </button>
      <button type="button" role="menuitem" className="row" onClick={onDownload}>
        <span className="n">{SLOT_COPY.downloadOriginal}</span>
      </button>
      <span className="sep" role="separator" />
      <button type="button" role="menuitem" className="row bad" onClick={onRemove}>
        <span className="n">{SLOT_COPY.removePicture}</span>
      </button>
    </div>
  );
}

/** IMG1: the file's own pixels for CrispImg — only when the tile draws the original (a no-background copy may be cropped:
 *  its ratio then comes from its thumb) */
function fileSize(a: CharacterAsset | null, src: string): { fileWidth: number | null; fileHeight: number | null } {
  return a && src === a.url ? { fileWidth: a.width, fileHeight: a.height } : { fileWidth: null, fileHeight: null };
}

/** An extra (its picture whole on the tile floor, Options on the tile's corner like a slot's). */
function ExtraTile({ a, names, phone, busy, menuOpen, onOpen, onOptions, onSetLabel, children }: {
  a: CharacterAsset;
  names: UseNames;
  phone: boolean;
  busy: boolean;
  menuOpen: boolean;
  onOpen: () => void;
  onOptions: (opener: HTMLElement) => void;
  onSetLabel: (label: string) => void;
  children?: ReactNode;
}) {
  const label = a.label?.trim() || a.name || CH_COPY.extras;
  return (
    <div className="ch-xref" data-asset={a.id}>
      <div className={menuOpen ? "ch-slot is-menu" : "ch-slot"} title={label}>
        <button type="button" className="hit" aria-label={CH_COPY.extraOpen(label)} data-ref-open="" onClick={onOpen} />
        {/* IMG1: the 400 px thumb at once, then sharp at the tile's real width × the screen's density */}
        <CrispImg className="pic" url={slotPictureUrl(a)} {...fileSize(a, slotPictureUrl(a))} draggable={false} />
        {!phone && (
          <button
            type="button"
            className="opt"
            title={SLOT_COPY.options}
            aria-label={CH_COPY.extraOptions(label)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={busy}
            data-ref-menu=""
            onClick={(e) => onOptions(e.currentTarget)}
          >
            <Dots />
          </button>
        )}
      </div>
      <ExtraLabel a={a} phone={phone} busy={busy} onSave={onSetLabel} />
      <span className="tag">{extraTag(a, names)}</span>
      {children}
    </div>
  );
}

/** An extra's menu (1440): Put in a slot (the 6 × 3 grid of 01–18: an empty number moves it in, a filled one swaps — the
 *  slot's picture becomes an extra under the slot's name), then Use it for (the tick on the current), then Remove
 *  picture. A number with a picture going up to it (`uploading`) is off: aria-disabled, " · uploading" in its title, a
 *  click does nothing; so is one an extra is being put in (`moving`). Esc and a click outside close it. */
function ExtraMenu({ a, grid, uploading, moving, uses, end, onClose, onPut, onSetUse, onRemove }: {
  a: CharacterAsset;
  grid: readonly PickCell[];
  uploading: ReadonlySet<number>;
  moving: ReadonlySet<number>;
  uses: readonly UseOption[];
  end: boolean;
  onClose: () => void;
  onPut: (n: number) => void;
  onSetUse: (tag: string) => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useMenu(ref, onClose);
  const cur = forUseOf(a);
  const row = (tag: string, name: string) => (
    <button key={tag} type="button" role="menuitemradio" aria-checked={cur.toLowerCase() === tag.toLowerCase()} className="row" onClick={() => onSetUse(tag)}>
      <span className="n">{name}</span>
      {cur.toLowerCase() === tag.toLowerCase() && <Tick />}
    </button>
  );
  return (
    <div
      className={`ch-tmenu is-extra hl-pop${end ? " end" : ""}`}
      ref={ref}
      role="menu"
      aria-label={CH_COPY.extraOptions(a.label?.trim() || a.name || CH_COPY.extras)}
      onKeyDown={menuKeys}
      data-extra-menu=""
    >
      <span className="sec">{SLOT_COPY.putInSlot}</span>
      <div className="pick">
        {grid.map((p) => {
          const up = uploading.has(p.n);
          const off = up || moving.has(p.n);
          return (
            <button
              key={p.n}
              type="button"
              role="menuitem"
              className={p.cls}
              title={up ? p.title + SLOT_COPY.uploadingTip : p.title}
              aria-label={p.aria}
              aria-disabled={off ? true : undefined}
              onClick={off ? undefined : () => onPut(p.n)}
            >
              {p.nn}
            </button>
          );
        })}
      </div>
      <span className="sep" role="separator" />
      <span className="sec">{REF_MENU.useFor}</span>
      <div className="uses">
        {row(FOR_USE_ANY, REF_MENU.every)}
        {uses.map((u) => row(u.tag, CH_COPY.forUse(u.name)))}
      </div>
      <span className="sep" role="separator" />
      <button type="button" role="menuitem" className="row bad" onClick={onRemove}>
        <span className="n">{REF_MENU.remove}</span>
      </button>
    </div>
  );
}

/** an extra's label, edited in place under its tile (PATCH on blur / Enter; an empty one is not saved — the label comes
 *  back: an extra needs one). The phone shows it as text. */
function ExtraLabel({ a, phone, busy, onSave }: { a: CharacterAsset; phone: boolean; busy: boolean; onSave: (label: string) => void }) {
  const saved = a.label?.trim() ?? "";
  const [v, setV] = useState(saved);
  const [was, setWas] = useState(saved);
  if (was !== saved) {
    // the stored label changed (a save landed, another tab): show it
    setWas(saved);
    setV(saved);
  }
  if (phone) return <span className="ch-xlbl t">{saved}</span>;
  const save = () => {
    const l = v.trim();
    if (!l) {
      setV(saved);
      return;
    }
    if (l !== saved) onSave(l);
  };
  return (
    <input
      className="ch-xlbl"
      value={v}
      maxLength={80}
      disabled={busy}
      placeholder={CH_COPY.extraLabelHint}
      aria-label={`${CH_COPY.extraLabel} · ${saved}`}
      title={CH_COPY.extraLabel}
      onChange={(e) => setV(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setV(saved);
          (e.target as HTMLInputElement).blur();
        }
      }}
      data-extra-label={a.id}
    />
  );
}

/** a picture chosen for Extras, before it goes up: its preview (whole, on the tile — outlined in ink while it asks), the
 *  label field (required — Add waits for it), Add · Cancel */
function LabelAsk({ p, focus, onAdd, onCancel }: { p: LabelPending; focus: boolean; onAdd: (label: string) => void; onCancel: () => void }) {
  const [v, setV] = useState("");
  const ok = v.trim().length > 0;
  return (
    <div className="ch-xref ask ch-ask" data-label-ask={p.uid}>
      <div className="ch-slot" title={p.name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="pic full" alt={p.name} src={p.preview} />
      </div>
      <input
        className="ch-xlbl"
        autoFocus={focus}
        value={v}
        maxLength={80}
        placeholder={CH_COPY.extraLabelAsk}
        aria-label={`${CH_COPY.extraLabel} · ${p.name}`}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && ok) onAdd(v.trim());
          if (e.key === "Escape") onCancel();
        }}
      />
      <span className="acts">
        <button type="button" className="ch-xbtn ink" aria-disabled={!ok} title={ok ? undefined : CH_COPY.extraNeedsLabel} onClick={() => ok && onAdd(v.trim())} data-label-add>
          {CH_COPY.extraAdd}
        </button>
        <button type="button" className="ch-xbtn" onClick={onCancel} data-label-cancel>
          {CH_COPY.extraCancel}
        </button>
      </span>
    </div>
  );
}
