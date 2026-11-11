"use client";

// References — her sheet of 18 (UI2, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md; the handoff
// design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md §1–§6 and §11, direction D · Sheet, picked
// by Daniel; DECISIONS.md: one row per slot — nothing is ever "held" —, a man has no figure, the Extras explainer line cut).
// The model is slotsModel.ts (the 18, the tiles' words and classes, placeFiles, Put in a slot, the lightbox's order, the turn's
// maths); the 18 themselves are src/lib/characterSlots.ts; the look is characters.css's UI1 block.
//   The head: "References" 15/600 · "{n} of 18" (her filled slots, never the extras) · Pictures | Templates (radiogroup "Show")
//   · the quiet Upload (several pictures, placed by their names). The phone: the title over the count, Upload at the right,
//   the switch a full-width row under the head.
//   The body: her turn (TurnStage.tsx — beside the sheet at 1440, above it at 390), then the sheet — 1440: the heads row
//   (03 04 01 05 02 · 16 17 14 18 15) and the floor row (06 07 · 10 08 09 11 · 12 13); 390: 5 · 5 · 4 · 4 — then Extras.
//   A slot is a tile holding a full-size button (its title "{nn} · {name}"; "Add …" / "Open …"). Empty: her figure (two masks;
//   none for a man), the add mark (1440); a click / tap opens a picker for ONE picture, for this slot. Filled: her picture
//   whole on the tile floor (the no-background copy, else the original — contained, never cropped); a click / tap opens the
//   lightbox; Options (1440 — hover and keyboard focus) → Replace · Move to Extras · Download original · Remove picture. The
//   states: a file over it (one file: it takes this slot, a filled one is replaced) · uploading / being replaced (the new
//   picture at 50 % with the 2 px bar — the upload 0–70 %, the record 100 %) · failed (red until the next try at the slot or its
//   toast closes). The number under each tile, 14–18 with their expression marks; no other word on the sheet.
//   Extras as built (EX1): the label edited in place, its tag, the label asked before a picture goes up (its tile outlined in
//   ink while it asks), "Add an extra"; pictures whole on the tile floor like a slot's. Its menu: Put in a slot (01–18 — an
//   empty number moves it in, a filled one swaps; the number its label names in ink), Use it for, Remove picture.
//   Files (1440): dropped anywhere on References — the dashed outline and "Drop to add" — each goes by its name (the page's
//   placeFiles); one file on a tile takes that tile. The phone drags nothing: a tap, Upload, Add an extra.
//   Templates: `templatesView` (TemplatesView.tsx — CharacterPage mounts it) in the sheet's place.
//   The lightbox (lightbox/Lightbox.tsx, on document.body — CH1 §1b): a filled slot or an extra opens it; the set = her filled
//   slots in number order, then her extras. INT1 (2026-11-11): its items are UI3's slotLightboxItems (slotLightbox.ts — the
//   no-background copy first with the switch, the rows Slot · Size · File · Added, Copy id = the uuid, the phone's (i) sheet
//   with Replace · Move to Extras · Remove picture bound to the page's handlers; a picture going up to its slot, with a write in
//   flight or in a slot an extra is being put in is HELD: its sheet offers none of the three). A picture that leaves the set
//   (removed; replaced — the new one is a new row) closes it, and the next tap opens fresh.
//   INT1 repair (the review): a slot an extra is being put in takes no drop, no tap, no Options, and its number in another
//   extra's Put in a slot is off, until the read lands; every Replace (Options, a drop on the tile, the sheet) hands the page the
//   picture the person saw there (`seen`), and the server replaces only that one.
//   WD1 (2026-11-06 — docs/TEAM.md "Who did it"): in TEAM MODE the lightbox's last Info row is "Added by | daniel" (the Added
//   row says when — slotLightboxItems with the team). Nothing on a tile, its number, a tag or the head; an individual
//   account's lightbox has no such row.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import Lightbox from "@/components/lightbox/Lightbox";
import { SLOT_ROWS_PHONE } from "@/lib/characterSlots";
import { downloadUrl } from "@/lib/download";
import { peopleNames } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { FOR_USE_ANY, forUseOf, slotOfAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { WanGender } from "@/lib/wan/types";
import { CH_COPY, extraTag, type UseNames } from "./characterModel";
import {
  SHEET_ROWS_DESKTOP,
  SLOT_COPY,
  filledCount,
  putInSlotGrid,
  slotAssets,
  slotPictureUrl,
  slotTile,
  turnNeeds,
  turnOf,
  type PickCell,
} from "./slotsModel";
import Portal from "./Portal";
import { slotLightboxItems } from "./slotLightbox";
import TurnStage from "./TurnStage";

export type UseOption = { tag: string; name: string };
/** EX1: a picture chosen for Extras, waiting for its label (nothing uploaded yet) */
export type LabelPending = { uid: number; preview: string; name: string };
/** UI2: a picture going up — to a slot (1–18), or to Extras (`slot` null) under its label; `pct` 0–100 (the upload fills
 *  0–70, the record 100 — CHANGES §2 "Uploading"; no no-background copy is made yet); `done` = recorded, it leaves when the
 *  page's next read shows it */
export type PendingUpload = { uid: number; slot: number | null; label?: string; preview: string; name: string; pct: number; done?: boolean };
export type ReferencesView = "pictures" | "templates";

/** An extra's menu words (U5's): Use it for · Every model · Remove picture (CHANGES §3: below Put in a slot, unchanged). */
export const REF_MENU = {
  useFor: "Use it for",
  every: "Every model",
  remove: "Remove picture",
} as const;

/** the menus' widths (CHANGES §4: the slot menu 224; §3: an extra's 236) — the side a menu opens to keeps it on screen */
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
  /** UI2: the pictures going up, each with its percent */
  pending: readonly PendingUpload[];
  /** UI2: the slots whose last upload failed (red until the next try at the slot or its toast closes) */
  failed?: ReadonlySet<number>;
  /** the pictures with a write in flight (their Options are off) */
  working: ReadonlySet<string>;
  /** INT1: the slots an extra is being put in (a Put in a slot / swap in flight): the tile takes no Replace, Move, Remove, drop
   *  or tap, its sheet is held and its number in an extra's Put in a slot is off, until the read lands */
  moving?: ReadonlySet<number>;
  phone?: boolean;
  /** UI2: pictures to place — several by their names (the section's drop, Upload); ONE on a tile (`tile`: its picker,
   *  Replace, a drop on it) takes that tile. INT1 (the review): `seen` = the id of the picture the person saw on that tile when
   *  they chose (null: an empty tile) — a Replace replaces only it */
  onAddFiles: (files: File[], tile?: number, seen?: string | null) => void;
  /** EX1: the Extras add tile's pictures (each waits for its label) */
  onAddExtras: (files: File[]) => void;
  /** UI2: a slot's picture → Extras, under the slot's name */
  onMoveToExtras: (a: CharacterAsset) => void;
  /** UI2: an extra → slot n (an empty one: it moves in; a filled one: the two swap) */
  onPutInSlot: (a: CharacterAsset, n: number) => void;
  /** an extra's Use it for (a slot serves every model) */
  onSetUse: (a: CharacterAsset, tag: string) => void;
  /** an extra's label (a slot's name is fixed) */
  onSetLabel: (a: CharacterAsset, label: string | null) => void;
  onRemove: (a: CharacterAsset) => void;
  /** EX1: the pictures chosen for Extras, waiting for their labels; Add uploads one with its label, Cancel drops it */
  labelling?: readonly LabelPending[];
  onLabelAdd?: (uid: number, label: string) => void;
  onLabelCancel?: (uid: number) => void;
  /** UI2 → the Templates slice: its view, drawn in the sheet's place while the switch says Templates; absent = the place
   *  empty (nothing else) */
  templatesView?: ReactNode;
  // the golden's first state (the page never sets them)
  view?: ReferencesView;
  /** the picture whose menu is open */
  menu?: string;
  /** the slot a file is over */
  over?: number;
  /** files over References */
  dropping?: boolean;
  /** her turn's frame shown first (no play-once) */
  turnFrame?: number;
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
  view: firstView = "pictures",
  menu: firstMenu,
  over: firstOver,
  dropping: firstDropping = false,
  turnFrame,
}: ReferencesProps) {
  const sa = useMemo(() => slotAssets(c), [c]);
  const turn = turnOf(c);
  const [view, setView] = useState<ReferencesView>(firstView);
  // the picture whose menu is open, and whether it opens to the left (near the screen's right edge)
  const [menu, setMenu] = useState<{ id: string; end: boolean } | null>(firstMenu ? { id: firstMenu, end: false } : null);
  const [over, setOver] = useState<number | null>(firstOver ?? null);
  const [dropping, setDropping] = useState(firstDropping);
  // CH1 §1b: the open picture (null = closed); the set is all of hers
  const [lb, setLb] = useState<string | null>(null);
  const pickInput = useRef<HTMLInputElement>(null);
  // the slot the picker is for, and the picture the person saw there when they chose (INT1: a Replace names it)
  const pickFor = useRef<{ n: number; seen: string | null } | null>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  // WD1: who added each picture — team mode only (the people the seed names)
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
  const extrasUp = pending.filter((p) => p.slot === null);
  // UI2 repair: the slots a picture is going up to take no Put in a slot (a swap there would put the extra where the Replace
  // lands — the server's replace deletes whoever holds the slot then; an empty one would send the upload to Extras)
  const upSlots: ReadonlySet<number> = new Set(ups.keys());

  // UI3 → INT1: her set in the lightbox's reference mode (slotLightbox.ts) — the no-background copies, the rows, Copy id = the
  // uuid, the phone's (i) actions. Here, after `ups`: `held` reads it while the set is built. Replace gets the file the
  // lightbox's picker chose (the handlers touch no ref: react-hooks/refs) and closes the lightbox, so the tile's bar shows the
  // upload; Move to Extras and Remove leave it open. A picture going up to its slot, with a write in flight, or in a slot an
  // extra is being put in is held: its sheet offers none of the three, as its tile's Options are off. No memo: the page's
  // handlers are new arrows on each of its renders (the set is at most 18 + her extras).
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

  // files (1440): one over a tile → that tile; anywhere else on References (or several at once) → the section, by their names.
  // `seen` = the tile's picture as drawn (INT1: a drop on a filled tile replaces only it)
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
          if (files.length) onAddFiles(files);
        },
      };

  const slot = (n: number) => {
    const asset = sa.bySlot[n] ?? null;
    const up = ups.get(n) ?? null;
    // INT1 (the review): an extra is being put in this slot — the tile takes no drop and no tap until the read lands (a file
    // dropped on it now would be a Replace of the picture moving out)
    const held = moving.has(n);
    const open = !!asset && !up && !phone && menu?.id === asset.id;
    return (
      <SlotPos
        key={n}
        n={n}
        asset={asset}
        up={up}
        held={held}
        fail={failed.has(n)}
        over={over === n && !up}
        menuOpen={open}
        busy={!!asset && (working.has(asset.id) || held)}
        gender={c.gender}
        phone={phone}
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

  const seg = (
    <div className="ch-viewseg" role="radiogroup" aria-label={SLOT_COPY.show}>
      {(["pictures", "templates"] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={view === v} data-view={v} onClick={() => setView(v)}>
          {v === "pictures" ? SLOT_COPY.pictures : SLOT_COPY.templates}
        </button>
      ))}
    </div>
  );

  return (
    <section className="ch-sec ch-slots" data-testid="references" {...sectionDrop}>
      <div className="ch-sech">
        <div className="tt">
          <span className="t">{CH_COPY.references}</span>
          <span className="s tnum">{SLOT_COPY.count(filledCount(sa))}</span>
        </div>
        <span className="sp" />
        {!phone && seg}
        <button type="button" className="ch-upload" title={SLOT_COPY.uploadTip} data-ref-upload="" onClick={() => uploadInput.current?.click()}>
          <svg width={phone ? 15 : 14} height={phone ? 15 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 15V4 M7 9l5-5 5 5 M5 20h14" />
          </svg>
          {SLOT_COPY.upload}
        </button>
      </div>
      {phone && seg}
      <div className="ch-slotsbody">
        <div className="ch-sheetwrap">
          <TurnStage key={turn?.base ?? "none"} turn={turn} needs={turnNeeds(sa)} gender={c.gender} phone={phone} frame={turnFrame} />
          {view === "pictures" ? (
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
        <div className="ch-group ch-xgroup" data-role="extra">
          <span className="gl">{CH_COPY.extras}</span>
          <div className="tiles">
            {sa.extras.map((a) => {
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
              <LabelAsk key={p.uid} p={p} focus={i === 0} onAdd={(l) => onLabelAdd?.(p.uid, l)} onCancel={() => onLabelCancel?.(p.uid)} />
            ))}
            <label htmlFor="ch-file-extra" className="ch-addref" title={CH_COPY.extrasAdd} data-add="extra">
              <Plus size={phone ? 16 : 14} />
              {CH_COPY.extrasAdd}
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
          if (files.length) onAddFiles(files);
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
            <span className="d">{SLOT_COPY.dropRule}</span>
          </div>
        </div>
      )}
      <Portal>
        <Lightbox items={lbItems} openKey={lbOpen} onOpen={setLb} />
      </Portal>
    </section>
  );
}

/** One slot (CHANGES §2): the tile with its button, the picture or the figure and the add mark, Options (1440), the bar while
 *  a picture goes up; the number under it (14–18 with their marks); its menu (`children`). */
function SlotPos({ n, asset, up, held, fail, over, menuOpen, busy, gender, phone, drop, onHit, onOptions, children }: {
  n: number;
  asset: CharacterAsset | null;
  up: PendingUpload | null;
  /** INT1: an extra is being put in it — its button is off (aria-disabled) as while a picture goes up */
  held: boolean;
  fail: boolean;
  over: boolean;
  menuOpen: boolean;
  busy: boolean;
  gender: WanGender;
  phone: boolean;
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
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="pic" alt="" src={thumbUrl(t.src, 400)} onError={thumbFallback} draggable={false} />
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

/** A menu's Esc and click outside (both close it; Esc gives the focus back to its Options), its first row focused on open,
 *  ↑ ↓ between its rows. */
function useMenu(ref: RefObject<HTMLDivElement | null>, onClose: () => void) {
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true });
  }, [ref]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      const opener = ref.current?.parentElement?.querySelector<HTMLElement>("[data-ref-menu]");
      onClose();
      opener?.focus({ preventScroll: true });
    };
    const onDown = (e: MouseEvent) => {
      const host = ref.current?.parentElement;
      if (host && !host.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
    };
  }, [ref, onClose]);
}
const menuKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)'));
  if (!rows.length) return;
  e.preventDefault();
  const i = rows.indexOf(document.activeElement as HTMLElement);
  rows[(i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length].focus();
};

/** A filled slot's menu (CHANGES §4, 1440): Replace · Move to Extras · Download original · — · Remove picture, 4 below the tile
 *  (left-aligned; right-aligned near the screen's edge). Built on .ch-tmenu + the app's .hl-pop, as the tile menu was. */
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

/** An extra (EX1, as built; UI2: its picture whole on the tile floor, Options on the tile's corner like a slot's). */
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="pic" alt="" src={thumbUrl(slotPictureUrl(a), 400)} onError={thumbFallback} draggable={false} />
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

/** An extra's menu (CHANGES §3, 1440): Put in a slot (the 6 × 3 grid of 01–18: an empty number moves it in, a filled one swaps —
 *  the slot's picture becomes an extra under the slot's name), then Use it for (the tick on the current), then Remove picture.
 *  A number with a picture going up to it (`uploading`) is off: aria-disabled, " · uploading" in its title, a click does nothing;
 *  INT1 (the review): so is one an extra is being put in (`moving` — its title as it is). Esc and a click outside close it. */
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

/** EX1: an extra's label, edited in place under its tile (the E2 PATCH on blur / Enter; an empty one is not saved — the
 *  label comes back: an extra needs one). The phone shows it as text. */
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

/** EX1: a picture chosen for Extras, before it goes up: its preview (whole, on the tile — outlined in ink while it asks), the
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
