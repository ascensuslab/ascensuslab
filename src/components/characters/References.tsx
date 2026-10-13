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

import { useEffect, useRef, useState, type DragEvent } from "react";
import { FOR_USE_ANY, forUseOf, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { CH_COPY, refTiles, type UseNames } from "./characterModel";

export type UseOption = { tag: string; name: string };
export type PendingPic = { uid: number; role: CharacterRole; preview: string };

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
};

export default function References({ c, names, uses, pending, working, phone = false, onAddFiles, onMakeMain, onSetUse, onSetLabel, onRemove }: ReferencesProps) {
  const [over, setOver] = useState<CharacterRole | null>(null);
  const [menu, setMenu] = useState<string | null>(null); // the asset whose menu is open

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
          const empty = tiles.length === 0 && ups.length === 0;
          const input = `ch-file-${role}`;
          return (
            <div key={role} className={over === role ? "ch-group over" : "ch-group"} data-role={role} {...drop(role)}>
              <span className="gl">{label}</span>
              <div className="tiles">
                {tiles.map((t) => (
                  <div key={t.asset.id} className={t.main ? "ch-ref main" : "ch-ref"} data-asset={t.asset.id}>
                    {phone ? (
                      <span className="pic">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(t.asset.url, 400)} alt={t.asset.label ?? t.asset.name ?? label} onError={thumbFallback} />
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="pic"
                        title={t.asset.label ?? t.asset.name ?? label}
                        aria-expanded={menu === t.asset.id}
                        disabled={working.has(t.asset.id)}
                        onClick={() => setMenu((m) => (m === t.asset.id ? null : t.asset.id))}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(t.asset.url, 400)} alt={t.asset.label ?? t.asset.name ?? label} onError={thumbFallback} />
                      </button>
                    )}
                    <span className="tag">{t.tag}</span>
                    {menu === t.asset.id && !phone && (
                      <TileMenu
                        a={t.asset}
                        main={t.main}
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
                  <div key={u.uid} className={tiles.length === 0 && i === 0 ? "ch-ref main up" : "ch-ref up"}>
                    <span className="pic">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u.preview} alt="" />
                    </span>
                    <span className="tag">&nbsp;</span>
                  </div>
                ))}
                <label htmlFor={input} className={empty ? "ch-addref big" : "ch-addref"} title={cta}>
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
    </section>
  );
}

/** A reference tile's menu (desktop; not drawn — see the header). Esc and a click outside close it. */
function TileMenu({ a, main, uses, onClose, onMakeMain, onSetUse, onSetLabel, onRemove }: {
  a: CharacterAsset;
  main: boolean;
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
      {!main && (
        <button type="button" role="menuitem" className="row" onClick={onMakeMain}>
          <span className="n">{REF_MENU.makeMain}</span>
        </button>
      )}
      <span className="sec">{REF_MENU.useFor}</span>
      <div className="uses">
        {row(FOR_USE_ANY, REF_MENU.every)}
        {uses.map((u) => row(u.tag, CH_COPY.forUse(u.name)))}
      </div>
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
      <button type="button" role="menuitem" className="row bad" onClick={onRemove}>
        <span className="n">{REF_MENU.remove}</span>
      </button>
    </div>
  );
}
