"use client";

// The bar's Wardrobe view (docs/REDESIGN_2026-09.md §5 R1; R6 — Daniel 2026-09-26: outfit and
// background get the SAME UX, and the bar's proportions are cleaned up): three groups side by
// side, one heading line — Outfit and Background are the same `WardrobeRow` (the picked picture
// or the clip's own, the folder chip, a search across that kind, "All" → the Wardrobe finder on
// that kind, one row of that kind's pictures ending in "+ Upload" = into the wardrobe of that
// kind, in the folder shown, and picked for this job) and split the width equally; Props keeps
// its 176 px (labelled references: a label per file BEFORE its upload, tokens after the
// background). Outfits are per person: with 2+ people the avatars on the slot switch whose.
// Hovering a picture peeks it above the bar (the parent owns the Peek). Everything writes
// through useWanVideo (pickOutfit / pickBackground / uploadOutfit / uploadBackground / addProp /
// removeProp).

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import WardrobeRow, { type FolderCount, type WardrobePic } from "@/components/bar/WardrobeRow";
import PropsGrid, { PropLabelDialog } from "@/components/bar/PropsGrid";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { useWardrobe } from "@/lib/useWardrobe";
import { characterAvatar } from "@/lib/characters";
import { folderLeaf, folderTree, itemsIn, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";
import type { WanSlot, WanVideoState } from "@/components/studio/useWanVideo";

export type PeekAsk = { key: string; el: HTMLElement; title: string; sub: string; src: string; w: number; h: number } | null;

/** One kind's row state: the folder shown (null = follow the picked picture) and the search. */
function useKindRow(items: readonly WardrobeItem[], picked: WanSlot | null) {
  const [folderPick, setFolderPick] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const selected = picked ? (items.find((o) => o.url === picked.url) ?? null) : null;
  const folder = folderPick ?? selected?.folder ?? "";
  const folders: FolderCount[] = useMemo(
    () => [
      { path: "", n: items.length, label: "All" },
      ...folderTree(items).map((path) => ({ path, n: itemsIn(items, path, true).length })),
    ],
    [items],
  );
  const needle = q.trim().toLowerCase();
  const shown: WardrobeItem[] = needle
    ? itemsIn(items, "", true).filter((o) => `${o.name ?? ""} ${o.folder}`.toLowerCase().includes(needle))
    : itemsIn(items, folder, true);
  const slot: WardrobePic | null = picked
    ? {
        id: selected?.id ?? "picked",
        url: picked.preview || picked.url,
        name: picked.name ?? selected?.name ?? null,
        folder: selected?.folder ?? "",
      }
    : null;
  return {
    selected,
    folder,
    folders,
    shown,
    slot,
    setQ,
    onFolder: (p: string) => {
      setFolderPick(p);
      setQ("");
    },
  };
}

export default function WardrobeView({ v, who, onWho, onPeek }: {
  v: WanVideoState;
  /** the person whose outfit is shown */
  who: number;
  onWho: (i: number) => void;
  onPeek: (p: PeekAsk) => void;
}) {
  const lib = useWardrobe();
  const outfits = useMemo(() => lib.items.filter((x) => x.kind === "outfit"), [lib.items]);
  const backgrounds = useMemo(() => lib.items.filter((x) => x.kind === "background"), [lib.items]);
  const [finder, setFinder] = useState<{ kind: WardrobeKind; i: number } | null>(null);
  const [labelQueue, setLabelQueue] = useState<File[]>([]);
  const [labelTotal, setLabelTotal] = useState(0);

  const people = v.job.characters;
  const many = people.length > 1;
  const i = Math.min(who, people.length - 1);
  const person = people[i];
  const nameOf = (k: number) => v.characterOf(k)?.name || people[k]?.name?.trim() || `Person ${k + 1}`;
  // the who chips: the character's avatar (R12) while its default face is in use, else the face slot
  const whoAvatar = (k: number): string | null => {
    const ch = v.characterOf(k);
    const face = people[k]?.face?.preview || people[k]?.face?.url || null;
    return ch && (!people[k]?.face || v.isDefaultRef(k, "face")) ? (characterAvatar(ch) ?? face) : face;
  };

  const outfit = useKindRow(outfits, person?.outfit ?? null);
  const bg = useKindRow(backgrounds, v.job.background);
  const outfitToken = v.order.find((u) => u.char === i && u.role === "outfit")?.token;
  const bgToken = v.order.find((u) => u.role === "background")?.token;
  const defaultId = v.characterOf(i)?.default_outfit_id ?? null;

  // ── props ──
  const propTiles = v.props.map((p, k) => ({
    url: p.slot.preview || p.slot.url,
    label: p.label,
    token: v.order.find((u) => u.role === "prop" && u.index === k)?.token,
    uploading: !!p.slot.uploading,
  }));

  const finderUrl = finder
    ? ((finder.kind === "outfit" ? people[finder.i]?.outfit : v.job.background)?.url ?? null)
    : null;
  const peek = (key: string, kind: "outfit" | "background", it: WardrobePic | null, el: HTMLElement | null | undefined, token?: string, pickedId?: string) =>
    onPeek(
      it && el
        ? {
            key,
            el,
            title: it.name?.trim() || kind,
            sub: `${kind} · ${it.folder ? folderLeaf(it.folder) : "wardrobe"}${kind === "outfit" ? ` · for ${nameOf(i)}` : ""}${token && it.id === pickedId ? ` · ${token}` : ""}`,
            src: it.url,
            w: 160,
            h: 284,
          }
        : null,
    );

  return (
    <div className="st-wardrobe">
      <WardrobeRow
        kind="outfit"
        who={many ? people.map((_, k) => ({ id: String(k), name: nameOf(k), avatar: whoAvatar(k) })) : undefined}
        activeWho={String(i)}
        onWho={(id) => onWho(Number(id))}
        slot={outfit.slot}
        onClear={() => v.pickOutfit(i, null)}
        folders={outfit.folders}
        folder={outfit.folder}
        onFolder={outfit.onFolder}
        items={outfit.shown}
        selectedId={outfit.selected?.id ?? null}
        defaultId={defaultId}
        onPick={(it) => {
          const item = outfits.find((o) => o.id === it.id);
          if (item) v.pickOutfit(i, item);
        }}
        onSearch={outfit.setQ}
        onAll={() => setFinder({ kind: "outfit", i })}
        onUpload={(files) => v.uploadOutfit(i, files[0], () => void lib.refresh(), outfit.folder)}
        onHover={(it, el) => peek(it ? `o:${it.id}` : "", "outfit", it, el, outfitToken, outfit.slot?.id)}
      />
      <div className="st-bar-sep" />
      <WardrobeRow
        kind="background"
        slot={bg.slot}
        onClear={() => v.pickBackground(null)}
        folders={bg.folders}
        folder={bg.folder}
        onFolder={bg.onFolder}
        items={bg.shown}
        selectedId={bg.selected?.id ?? null}
        onPick={(it) => {
          const item = backgrounds.find((o) => o.id === it.id);
          if (item) v.pickBackground(item);
        }}
        onSearch={bg.setQ}
        onAll={() => setFinder({ kind: "background", i: -1 })}
        onUpload={(files) => v.uploadBackground(files[0], () => void lib.refresh(), bg.folder)}
        onHover={(it, el) => peek("bg", "background", it, el, bgToken, bg.slot?.id)}
      />
      <div className="st-bar-sep" />
      <PropsGrid
        props={propTiles}
        max={v.maxProps}
        onAdd={(files) => {
          const room = v.maxProps - v.props.length - labelQueue.length;
          const take = files.slice(0, Math.max(0, room));
          if (!take.length) return;
          setLabelQueue((qq) => [...qq, ...take]);
          setLabelTotal((n) => (labelQueue.length ? n : 0) + take.length);
        }}
        onRemove={(k) => v.removeProp(k)}
        onHover={(k, el) => {
          const p = k === null ? null : propTiles[k];
          onPeek(
            p && el && k !== null
              ? { key: `r:${k}`, el, title: p.label, sub: `prop${p.token ? ` · ${p.token}` : " · uploading"}`, src: p.url, w: 220, h: 220 }
              : null,
          );
        }}
      />
      {labelQueue.length > 0 &&
        createPortal(
          <PropLabelDialog
            key={`${labelQueue[0].name}-${labelQueue.length}`}
            file={labelQueue[0]}
            index={labelTotal - labelQueue.length + 1}
            total={labelTotal}
            onCancel={() => setLabelQueue((qq) => qq.slice(1))}
            onAdd={(label) => {
              const f = labelQueue[0];
              setLabelQueue((qq) => qq.slice(1));
              v.addProp(f, label);
            }}
          />,
          document.body,
        )}
      <WardrobeFinder
        kind={finder?.kind ?? "outfit"}
        open={!!finder}
        initialFolder={finder?.kind === "outfit" ? outfit.folder : bg.folder}
        selectedUrl={finderUrl}
        noneLabel={finder?.kind === "background" ? "Keep the clip’s background" : "Use the clip’s outfit"}
        onPick={(item) => {
          if (!finder) return;
          if (finder.kind === "outfit") v.pickOutfit(finder.i, item);
          else v.pickBackground(item);
        }}
        // a removed picture may have been a character's default outfit: read both again
        onChange={() => {
          void lib.refresh();
          void v.refreshCharacters();
        }}
        onClose={() => setFinder(null)}
      />
    </div>
  );
}
