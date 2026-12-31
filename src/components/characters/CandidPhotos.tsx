"use client";

// Her candid photos (CA1, 2026-12-13): the References tab's third view (References · Templates · Candid photos). One
// plain list — no slots, no labels, no tags on a tile: each photo whole on its tile at its own shape, in her order, in
// rows that go edge to edge (CP1, 2026-12-14: characters.css .ch-cands — about 220 high at 1440, 132 on the phone; the
// last row keeps the base height, the dashed tile after its photos); a click / tap opens the shared Lightbox on the set;
// Options (1440 — hover and keyboard focus) → Download original · Remove photo. After them ONE dashed tile, Add photos
// (CP2, 2026-12-14), whose menu asks where they come from: Upload from this device (several files), From her generations
// (her finished pictures, ticked and added — the server copies each into her folder, byte for byte) and, for a person
// connected in Settings › Trend Hub, From Content Tracker (CA2: it opens there, lib/ctExport/photoPick.ts). A photo going up shows at 50 % with the 2 px bar, as a slot's, at its own shape once its
// preview is read (3:4 until then). The head's Upload and a drop of files anywhere on References add photos too while
// this view is on (References.tsx). The words and the lightbox's set: candidsModel.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Lightbox from "@/components/lightbox/Lightbox";
import AnchoredPop from "@/components/ui/AnchoredPop";
import Button from "@/components/ui/Button";
import CrispImg from "@/components/ui/CrispImg";
import { downloadUrl } from "@/lib/download";
import { peopleNames } from "@/lib/team";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useTeam } from "@/lib/useTeam";
import type { CandidPhoto, CharacterWithAssets } from "@/lib/characters";
import { useCtGate } from "@/components/ctExport/useCtStatus";
import Portal from "./Portal";
import { menuKeys, useMenu } from "./refMenu";
import { CANDID_COPY, CANDID_SOURCE_WORDS, candidLightboxItems, candidRatioOf, candidSourcesOf, type CandidSource, type GenerationPick } from "./candidsModel";
import { SLOT_COPY } from "./slotsModel";
import type { PendingUpload } from "./References";

/** her generations for the picker: the pictures read so far (null = still reading) and the older pages */
export type CandidGenerations = { picks: readonly GenerationPick[] | null; hasMore: boolean; loadingMore: boolean; loadMore: () => void };

const MENU_W = 200;
/** a photo going up: its tile takes the preview's shape (a 1 × 1 picture = no preview: the tile stays 3:4) */
const shapeOf = (img: HTMLImageElement) => {
  const { naturalWidth: w, naturalHeight: h } = img;
  if (w > 1 && h > 1) img.closest<HTMLElement>(".ch-cand")?.style.setProperty("--r", String(w / h));
};
const Plus = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Dots = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);
const Tick = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export default function CandidPhotos({ c, photos, pending, working, phone = false, generations, ctOn, onAddFiles, onAddFrom, onPickCt, onRemove }: {
  c: Pick<CharacterWithAssets, "id" | "name">;
  photos: readonly CandidPhoto[];
  /** the photos going up / being copied in (PendingUpload with `candid`) */
  pending: readonly PendingUpload[];
  /** the photos with a write in flight (their Options are off) */
  working: ReadonlySet<string>;
  phone?: boolean;
  generations: CandidGenerations;
  /** the golden's: From Content Tracker on (the app reads the person's gate) */
  ctOn?: boolean;
  onAddFiles: (files: File[]) => void;
  onAddFrom: (picks: GenerationPick[]) => void;
  /** CA2: open the Content Tracker to pick from; absent = no such choice */
  onPickCt?: () => void;
  onRemove: (a: CandidPhoto) => void;
}) {
  const [menu, setMenu] = useState<{ id: string; end: boolean } | null>(null);
  const [lb, setLb] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  // the export's gate: the person connected in Settings › Trend Hub, else not among the choices
  const gate = useCtGate();
  const sources = candidSourcesOf({ opens: !!onPickCt, connected: ctOn ?? gate.connected });
  const fileInput = useRef<HTMLInputElement>(null);
  const addTile = useRef<HTMLButtonElement>(null);
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const closeMenu = useCallback(() => setMenu(null), []);
  const closePicker = useCallback(() => setPicking(false), []);
  const closeAdding = useCallback(() => {
    setAdding(false);
    // a press outside on nothing that takes the focus drops it: back to the tile once that press is through
    setTimeout(() => document.activeElement === document.body && addTile.current?.focus({ preventScroll: true }), 0);
  }, []);
  // inside the click itself: a browser opens a file picker or a window only then
  const addFrom = (s: CandidSource) => {
    setAdding(false);
    if (s === "device") fileInput.current?.click();
    else if (s === "generations") setPicking(true);
    else onPickCt?.();
  };
  const asks = sources.length > 1;
  const lbItems = lb ? candidLightboxItems(c, photos, { onRemove, held: (a) => working.has(a.id) }, { mode: team.mode, people }) : [];
  // the open photo left the set (removed): closed, and forgotten
  const lbOpen = lb !== null && lbItems.some((x) => x.key === lb) ? lb : null;
  if (lb !== null && lbOpen === null) setLb(null);

  return (
    <div className={phone ? "ch-cands phone" : "ch-cands"} data-testid="candids">
      {photos.map((a, i) => {
        const open = !phone && menu?.id === a.id;
        return (
          <div key={a.id} className="ch-cand" style={{ ["--r" as string]: String(candidRatioOf(a)) }} data-candid={a.id}>
            <div className={open ? "ch-slot is-menu" : "ch-slot"}>
              <button type="button" className="hit" aria-label={CANDID_COPY.open(i + 1)} data-ref-open="" onClick={() => (setMenu(null), setLb(a.id))} />
              <CrispImg className="pic full" url={a.url} fileWidth={a.width} fileHeight={a.height} eager={i < 8} draggable={false} />
              {!phone && (
                <button
                  type="button"
                  className="opt"
                  title={SLOT_COPY.options}
                  aria-label={CANDID_COPY.options(i + 1)}
                  aria-haspopup="menu"
                  aria-expanded={open}
                  disabled={working.has(a.id)}
                  data-ref-menu=""
                  onClick={(e) => {
                    const tile = e.currentTarget.closest(".ch-cand");
                    const list = tile?.parentElement;
                    // the rows reach the list's right edge: a menu that would pass it opens from the tile's right
                    const end = !!tile && !!list && tile.getBoundingClientRect().left + MENU_W > list.getBoundingClientRect().right;
                    setMenu((m) => (m?.id === a.id ? null : { id: a.id, end }));
                  }}
                >
                  <Dots />
                </button>
              )}
            </div>
            {open && (
              <CandidMenu
                end={!!menu?.end}
                label={CANDID_COPY.options(i + 1)}
                onClose={closeMenu}
                onDownload={() => {
                  setMenu(null);
                  void downloadUrl(a.url);
                }}
                onRemove={() => {
                  setMenu(null);
                  onRemove(a);
                }}
              />
            )}
          </div>
        );
      })}
      {pending.map((u) => (
        <div key={u.uid} className="ch-cand" data-pending={u.uid}>
          <div className="ch-slot is-up" title={u.name}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="pic full up" alt="" src={u.preview} onLoad={(e) => shapeOf(e.currentTarget)} />
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${u.pct}%` }} />
            </span>
          </div>
        </div>
      ))}
      <button
        ref={addTile}
        type="button"
        className="ch-addref ch-cadd"
        aria-haspopup={asks ? "menu" : undefined}
        aria-expanded={asks ? adding : undefined}
        data-add="candid"
        onClick={() => (asks ? setAdding((v) => !v) : addFrom(sources[0]))}
      >
        <Plus size={phone ? 16 : 14} />
        {CANDID_COPY.add}
      </button>
      <AnchoredPop anchor={addTile} open={adding && asks} onClose={closeAdding} keys className={phone ? "ch-tmenu is-add phone" : "ch-tmenu is-add"} label={CANDID_COPY.add}>
        {sources.map((s) => (
          <button key={s} type="button" role="menuitem" className="row" data-add-from={s} onClick={() => addFrom(s)}>
            <span className="n">{CANDID_SOURCE_WORDS[s]}</span>
          </button>
        ))}
      </AnchoredPop>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-candid-input=""
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onAddFiles(files);
        }}
      />
      {picking && (
        <Portal>
          <GenerationPicker
            generations={generations}
            onCancel={closePicker}
            onAdd={(picks) => {
              setPicking(false);
              if (picks.length) onAddFrom(picks);
            }}
          />
        </Portal>
      )}
      <Portal>
        <Lightbox items={lbItems} openKey={lbOpen} onOpen={setLb} back="candid" />
      </Portal>
    </div>
  );
}

/** a photo's menu (1440): Download original · — · Remove photo, under the tile (left-aligned; right-aligned near the edge) */
function CandidMenu({ end, label, onClose, onDownload, onRemove }: { end: boolean; label: string; onClose: () => void; onDownload: () => void; onRemove: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useMenu(ref, onClose);
  return (
    <div className={`ch-tmenu is-candid hl-pop${end ? " end" : ""}`} ref={ref} role="menu" aria-label={label} onKeyDown={menuKeys} data-candid-menu="">
      <button type="button" role="menuitem" className="row" onClick={onDownload}>
        <span className="n">{CANDID_COPY.downloadOriginal}</span>
      </button>
      <span className="sep" role="separator" />
      <button type="button" role="menuitem" className="row bad" onClick={onRemove}>
        <span className="n">{CANDID_COPY.remove}</span>
      </button>
    </div>
  );
}

/** From her generations: her finished pictures (newest first), a tap ticks one (a tick on it, outlined), Add {n} adds the
 *  ticked ones, Cancel / Esc / the scrim closes it; Show older reads her next page. */
export function GenerationPicker({ generations, onCancel, onAdd }: { generations: CandidGenerations; onCancel: () => void; onAdd: (picks: GenerationPick[]) => void }) {
  const [on, setOn] = useState<readonly string[]>([]);
  const picks = generations.picks;
  const toggle = (key: string) => setOn((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  const chosen = (picks ?? []).filter((p) => on.includes(p.key));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="rs-modal-ov" onClick={onCancel}>
      <div className="rs-dialog ch-cpick" role="dialog" aria-modal="true" aria-label={CANDID_COPY.pickTitle} onClick={(e) => e.stopPropagation()} data-candid-picker="">
        <h3>{CANDID_COPY.pickTitle}</h3>
        <div className="grid">
          {picks === null ? (
            <span className="note">{CANDID_COPY.pickReading}</span>
          ) : !picks.length ? (
            <span className="note">{CANDID_COPY.pickNone}</span>
          ) : (
            picks.map((p, i) => {
              const ticked = on.includes(p.key);
              return (
                <button key={p.key} type="button" className={ticked ? "pk on" : "pk"} aria-pressed={ticked} aria-label={CANDID_COPY.pickTile(i + 1, ticked)} onClick={() => toggle(p.key)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img alt="" src={thumbUrl(p.url, 400)} onError={thumbFallback} loading="lazy" decoding="async" draggable={false} />
                  {ticked && (
                    <span className="tk" aria-hidden="true">
                      <Tick />
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
        {generations.hasMore && picks !== null ? (
          <button type="button" className="ch-upload older" disabled={generations.loadingMore} onClick={generations.loadMore}>
            {generations.loadingMore ? CANDID_COPY.pickReading : CANDID_COPY.pickOlder}
          </button>
        ) : null}
        <div className="row">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {CANDID_COPY.pickCancel}
          </Button>
          <Button size="sm" disabled={!chosen.length} onClick={() => onAdd(chosen)} data-candid-add="">
            {CANDID_COPY.pickAdd(chosen.length)}
          </Button>
        </div>
      </div>
    </div>
  );
}
