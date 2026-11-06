"use client";

// References (Hairline U5, 2026-10-12 — README §6 "References"; Characters.dc.html; D8 "Reference versions per model";
// E2's `for_use` + `label` and pickAsset; the phone package CHANGES §6 "Reference group" / "Reference tile" / "Add
// tile").
//   "References" 15/600 + "Each one can have a second version for the models it suits better" 12.5 --m-mute; three
//   groups side by side (gap 32): Face · Body · Expression sheet (12.5/600). In a group: the main tile 132 × 176 (the
//   role's ★ — what pickAsset falls back to), each other version 99 × 132, radius 3, --m-tile + the edge, cover; the
//   tag under each (11 / 1.3 --m-mute) from refTag ("Main · every model", "For Qwen 2.1", …); the dashed add tile
//   last (99 × 132, 132 × 176 when the group is empty) with the spec's words. A file dropped on a group adds it there;
//   the add tile opens the file picker (the old page's upload: R2 under the character's folder, then the asset row).
//   Desktop: a click on a tile opens its menu on the popup glass (not drawn — U5's): make it the main one, what it is
//   for (Every model · videos · pictures · the GPU workers · the curated model families; the tick on the current), its
//   name (E2's label), remove it.
//   Phone: the groups stack, each a sideways row (padding 0 16, gap 8); the tiles are not tappable; captions 12 px.
//   EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md): a fourth group, Extras — any number of her other
//   pictures, each with a LABEL (required: asked before the file goes up — a card with the picture and its label field;
//   edited in place under its tile, never emptied), no ★ (no "Main", no "Make it the main one"), all at the version
//   size, in sort order; its line under the group's name.
//   CH1 §1b (2026-11-05 — opus5-changes/2026-11-05-character-library-voices-ch1/BRIEF.md; Daniel: "all the references on the
//   character, when you click on them, they should show in full. So they should be displayed in full in Lightbox, just like
//   everything else"): a click on a tile's picture opens it in the app's lightbox (lightbox/Lightbox.tsx — the one the Feed,
//   Saved and Made with mount; on document.body through Portal), the ORIGINAL file full size, the group's pictures the set
//   (← → move between them, the strip under them; refLightboxItems below), Details · Download original · Open original ↗ ·
//   Copy id (the picture's id). The tile's menu is unchanged and moved to a "…" on the tile's corner (desktop: shown on hover,
//   on focus and while open; a refresh in progress turns it off); the phone's tiles are tappable now and open the same
//   lightbox (its full-screen layer) — the menu stays desktop-only there, as before.
//   WD1 (2026-11-06 — docs/TEAM.md "Who did it"; Daniel: "if somebody adds an image … if you click on it on the lightbox … it
//   should show who added that image"): in TEAM MODE the lightbox's last Info row is "Added by | daniel · 5 Nov" (the asset's
//   added_by — phase-cd — and its created_at; withAddedBy + team.ts whoRowOf; the phone's details sheet draws it as a line).
//   Nothing on a tile, its tag or the group's header; an individual account's lightbox is exactly as before.

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { ratioWords } from "@/components/feed/feedItems";
import Lightbox from "@/components/lightbox/Lightbox";
import { withWhoRow, type LbItem } from "@/components/lightbox/lightboxModel";
import { TEAM_COPY, peopleNames, whoRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { EXTRA_ROLE, FOR_USE_ANY, forUseOf, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { CH_COPY, refTiles, type UseNames } from "./characterModel";
import Portal from "./Portal";

export type UseOption = { tag: string; name: string };
export type PendingPic = { uid: number; role: CharacterRole; preview: string };
/** EX1: a picture chosen for Extras, waiting for its label (nothing uploaded yet) */
export type LabelPending = { uid: number; preview: string; name: string };

/** The tile menu's words (not drawn: U5's, NOTES). */
export const REF_MENU = {
  makeMain: "Make it the main one",
  useFor: "Use it for",
  every: "Every model",
  label: "Name",
  labelHint: "e.g. 28 Sep sheet",
  remove: "Remove picture",
} as const;

const Plus = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Tick = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

const fileNameOf = (url: string): string => {
  try {
    return decodeURIComponent(url.split("#")[0].split("?")[0].split("/").pop() ?? "");
  } catch {
    return url.split("/").pop() ?? "";
  }
};

/** CH1 §1b — a reference group as the lightbox's set (refTiles' order: the main first): each picture's ORIGINAL (`url`,
 *  never a thumb), its shape, the asset's id (the top bar's mono id and Copy id — what the agent's tools address), the line
 *  "Anna · Face" with the tile's tag under it ("Main · every model"), Info (Kind · Label for an extra · Use · Size · File),
 *  Download original (the file) and Open original ↗ (the file in a new tab); no Made from (nothing compares). */
export function refLightboxItems(c: Pick<CharacterWithAssets, "name" | "assets">, role: CharacterRole, names: UseNames): LbItem[] {
  const group = CH_COPY.groups.find(([r]) => r === role)?.[1] ?? role;
  return refTiles(c, role, names).map((t) => {
    const a = t.asset;
    const w = a.width ?? 0;
    const h = a.height ?? 0;
    const sized = w > 0 && h > 0;
    const ar = sized ? w / h : 3 / 4;
    const file = fileNameOf(a.url);
    const ext = (file.split(".").pop() ?? "").toUpperCase();
    const label = a.label?.trim() ?? "";
    return {
      key: a.id,
      url: a.url,
      video: false,
      ar,
      ratio: sized ? ratioWords(ar) : "",
      // the lightbox's title bar shows `id` (a generation's id elsewhere): a reference reads "Face · Main · every model", not a uuid
      id: role === EXTRA_ROLE && label ? `${group} · ${label}` : `${group} · ${t.tag}`,
      name: `${c.name} · ${group}`,
      sub: role === EXTRA_ROLE && label ? `${label} · ${t.tag}` : t.tag,
      seconds: 0,
      sources: [],
      info: [
        { label: "Kind", value: group },
        ...(role === EXTRA_ROLE && label ? [{ label: CH_COPY.extraLabel, value: label }] : []),
        { label: "Use", value: t.tag },
        ...(sized ? [{ label: "Size", value: `${w} × ${h}` }] : []),
        ...(file ? [{ label: "File", value: file }] : []),
      ],
      file: { type: ext && ext.length <= 5 ? ext : "PNG", bytes: null },
      link: { href: a.url, external: true },
      thumb: a.url,
    };
  });
}

/** WD1: the group's lightbox items with who added each picture as its last Info row — "Added by | daniel · 5 Nov"
 *  (`addedByOf`: team.ts whoRowOf over the asset's added_by and created_at; null — an individual account, nothing recorded —
 *  leaves the item as it is) */
export function withAddedBy(items: readonly LbItem[], c: Pick<CharacterWithAssets, "assets">, addedByOf: (a: CharacterAsset) => string | null): LbItem[] {
  const byId = new Map(Object.values(c.assets).flat().map((a) => [a.id, a]));
  return items.map((x) => {
    const a = byId.get(x.key);
    return a ? withWhoRow(x, TEAM_COPY.addedBy, addedByOf(a)) : x;
  });
}

export type ReferencesProps = {
  c: CharacterWithAssets;
  names: UseNames;
  uses: readonly UseOption[];
  pending: readonly PendingPic[];
  working: ReadonlySet<string>;
  phone?: boolean;
  onAddFiles: (role: CharacterRole, files: File[]) => void;
  onMakeMain: (a: CharacterAsset) => void;
  onSetUse: (a: CharacterAsset, tag: string) => void;
  onSetLabel: (a: CharacterAsset, label: string | null) => void;
  onRemove: (a: CharacterAsset) => void;
  /** EX1: the pictures chosen for Extras, waiting for their labels; Add uploads one with its label, Cancel drops it */
  labelling?: readonly LabelPending[];
  onLabelAdd?: (uid: number, label: string) => void;
  onLabelCancel?: (uid: number) => void;
};

export default function References({ c, names, uses, pending, working, phone = false, onAddFiles, onMakeMain, onSetUse, onSetLabel, onRemove, labelling = [], onLabelAdd, onLabelCancel }: ReferencesProps) {
  const [over, setOver] = useState<CharacterRole | null>(null);
  const [menu, setMenu] = useState<string | null>(null); // the asset whose menu is open
  // CH1 §1b: the lightbox — the group whose pictures are the set, the open one (null = closed)
  const [lb, setLb] = useState<{ role: CharacterRole; key: string } | null>(null);
  // WD1: who added each picture — team mode only (the people the seed names)
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const lbItems = useMemo(
    () => (lb ? withAddedBy(refLightboxItems(c, lb.role, names), c, (a) => whoRowOf(team.mode, a.added_by, people, a.created_at)) : []),
    [lb, c, names, team.mode, people],
  );
  const openPicture = (role: CharacterRole, key: string) => {
    setMenu(null);
    setLb({ role, key });
  };

  const fileDrag = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
  const drop = (role: CharacterRole) => ({
    onDragOver: (e: DragEvent) => {
      if (!fileDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setOver(role);
    },
    onDragLeave: (e: DragEvent) => {
      if ((e.currentTarget as Node).contains(e.relatedTarget as Node | null)) return;
      setOver((o) => (o === role ? null : o));
    },
    onDrop: (e: DragEvent) => {
      if (!fileDrag(e)) return;
      e.preventDefault();
      setOver(null);
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length) onAddFiles(role, files);
    },
  });

  return (
    <section className="ch-sec ch-refs" data-testid="references">
      <div className="ch-sech">
        <span className="t">{CH_COPY.references}</span>
        <span className="s">{CH_COPY.referencesSub}</span>
      </div>
      <div className="ch-groups">
        {CH_COPY.groups.map(([role, label, cta]) => {
          const tiles = refTiles(c, role, names);
          const ups = pending.filter((p) => p.role === role);
          const extra = role === EXTRA_ROLE;
          const asking = extra ? labelling : [];
          const empty = tiles.length === 0 && ups.length === 0 && asking.length === 0;
          const input = `ch-file-${role}`;
          return (
            <div key={role} className={`ch-group${over === role ? " over" : ""}${extra ? " ch-xgroup" : ""}`} data-role={role} {...drop(role)}>
              <span className="gl">{label}</span>
              {extra && <span className="gs">{CH_COPY.extrasSub}</span>}
              <div className="tiles">
                {tiles.map((t) => (
                  <div key={t.asset.id} className={t.main ? "ch-ref main" : "ch-ref"} data-asset={t.asset.id}>
                    {/* CH1 §1b: the picture opens full size in the lightbox (desktop and phone) */}
                    <button type="button" className="pic" title={t.asset.label ?? t.asset.name ?? label} data-ref-open="" onClick={() => openPicture(role, t.asset.id)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumbUrl(t.asset.url, 400)} alt={t.asset.label ?? t.asset.name ?? label} onError={thumbFallback} />
                    </button>
                    {!phone && (
                      // the tile's menu (make it the main one, what it is for, its name, remove) on its "…"
                      <button
                        type="button"
                        className="ch-rmore"
                        title={CH_COPY.refMore}
                        aria-label={CH_COPY.refMore}
                        aria-haspopup="menu"
                        aria-expanded={menu === t.asset.id}
                        disabled={working.has(t.asset.id)}
                        data-ref-menu=""
                        onClick={() => setMenu((m) => (m === t.asset.id ? null : t.asset.id))}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <circle cx="5" cy="12" r="1.8" />
                          <circle cx="12" cy="12" r="1.8" />
                          <circle cx="19" cy="12" r="1.8" />
                        </svg>
                      </button>
                    )}
                    {extra && <ExtraLabel a={t.asset} phone={phone} busy={working.has(t.asset.id)} onSave={(l) => onSetLabel(t.asset, l)} />}
                    <span className="tag">{t.tag}</span>
                    {menu === t.asset.id && !phone && (
                      <TileMenu
                        a={t.asset}
                        main={t.main}
                        extra={extra}
                        uses={uses}
                        onClose={() => setMenu(null)}
                        onMakeMain={() => {
                          setMenu(null);
                          onMakeMain(t.asset);
                        }}
                        onSetUse={(tag) => {
                          setMenu(null);
                          onSetUse(t.asset, tag);
                        }}
                        onSetLabel={(l) => onSetLabel(t.asset, l)}
                        onRemove={() => {
                          setMenu(null);
                          onRemove(t.asset);
                        }}
                      />
                    )}
                  </div>
                ))}
                {ups.map((u, i) => (
                  <div key={u.uid} className={tiles.length === 0 && i === 0 && !extra ? "ch-ref main up" : "ch-ref up"}>
                    <span className="pic">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u.preview} alt="" />
                    </span>
                    <span className="tag">&nbsp;</span>
                  </div>
                ))}
                {asking.map((p, i) => (
                  <LabelAsk key={p.uid} p={p} focus={i === 0} onAdd={(l) => onLabelAdd?.(p.uid, l)} onCancel={() => onLabelCancel?.(p.uid)} />
                ))}
                <label htmlFor={input} className={empty && !extra ? "ch-addref big" : "ch-addref"} title={cta} data-add={role}>
                  <Plus size={phone ? 16 : 14} />
                  {cta}
                </label>
                <input
                  id={input}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    if (files.length) onAddFiles(role, files);
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <Portal>
        <Lightbox items={lbItems} openKey={lb?.key ?? null} onOpen={(key) => setLb((x) => (key && x ? { ...x, key } : null))} />
      </Portal>
    </section>
  );
}

/** A reference tile's menu (desktop; not drawn — see the header). Esc and a click outside close it. */
function TileMenu({ a, main, extra = false, uses, onClose, onMakeMain, onSetUse, onSetLabel, onRemove }: {
  a: CharacterAsset;
  main: boolean;
  /** EX1: an extra — no ★ ("Make it the main one" not offered); its label is edited under its tile */
  extra?: boolean;
  uses: readonly UseOption[];
  onClose: () => void;
  onMakeMain: () => void;
  onSetUse: (tag: string) => void;
  onSetLabel: (label: string | null) => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [label, setLabel] = useState(a.label ?? "");
  const cur = forUseOf(a);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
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
  }, [onClose]);
  const saveLabel = () => {
    const l = label.trim();
    if (l !== (a.label ?? "")) onSetLabel(l || null);
  };
  const row = (tag: string, name: string) => (
    <button key={tag} type="button" role="menuitemradio" aria-checked={cur.toLowerCase() === tag.toLowerCase()} className="row" onClick={() => onSetUse(tag)}>
      <span className="n">{name}</span>
      {cur.toLowerCase() === tag.toLowerCase() && <Tick />}
    </button>
  );
  return (
    <div className="ch-tmenu hl-pop" ref={ref} role="menu" aria-label={REF_MENU.useFor}>
      {!main && !extra && (
        <button type="button" role="menuitem" className="row" onClick={onMakeMain}>
          <span className="n">{REF_MENU.makeMain}</span>
        </button>
      )}
      <span className="sec">{REF_MENU.useFor}</span>
      <div className="uses">
        {row(FOR_USE_ANY, REF_MENU.every)}
        {uses.map((u) => row(u.tag, CH_COPY.forUse(u.name)))}
      </div>
      {!extra && (
        <>
          <span className="sec">{REF_MENU.label}</span>
          <input
            className="lbl"
            value={label}
            maxLength={80}
            placeholder={REF_MENU.labelHint}
            aria-label={REF_MENU.label}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={saveLabel}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                saveLabel();
                onClose();
              }
            }}
          />
        </>
      )}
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

/** EX1: a picture chosen for Extras, before it goes up: its preview, the label field (required — Add waits for it),
 *  Add · Cancel */
function LabelAsk({ p, focus, onAdd, onCancel }: { p: LabelPending; focus: boolean; onAdd: (label: string) => void; onCancel: () => void }) {
  const [v, setV] = useState("");
  const ok = v.trim().length > 0;
  return (
    <div className="ch-ref ch-ask" data-label-ask={p.uid}>
      <span className="pic">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.preview} alt={p.name} />
      </span>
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
