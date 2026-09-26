"use client";

// The Studio bar's inputs (round 2 "4b", 2026-09-26 — design handoff-2026-09-26 CHANGES.md §3–§6;
// replaces the Wardrobe view): Outfit 102 · Background 102 · Props 94, side by side, always shown
// (no Wardrobe | Prompt toggle any more — the prompt pane sits right of them). Outfit and
// Background are the slot-only `WardrobeRow`: the pick (or the clip's own), the folder button /
// a slot click → the Wardrobe finder on that kind, a picture dropped on the slot → uploaded into
// the wardrobe and picked (the upload that lived on the old row's "+ Upload" tile). Outfits are per
// person: the slot shows the SELECTED person's (VideoBar owns the selection; with 2+ people the
// avatar pill on the slot moves it to the next person). Props keep the labelled-reference flow
// (a label per file BEFORE its upload). Hovering an input peeks it above the bar (the parent owns
// the Peek): outfit / background 200×356 (the clip's frame when the clip's own is kept), prop
// 240×240. Everything writes through useWanVideo.

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import WardrobeRow, { type WardrobePic } from "@/components/bar/WardrobeRow";
import PropsGrid, { PropLabelDialog } from "@/components/bar/PropsGrid";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { useWardrobe } from "@/lib/useWardrobe";
import { characterAvatar } from "@/lib/characters";
import type { WardrobeItem, WardrobeKind } from "@/lib/wardrobe";
import type { WanSlot, WanVideoState } from "@/components/studio/useWanVideo";
import { useIsPhone } from "@/lib/useIsPhone";

export type PeekAsk = {
  key: string;
  el: HTMLElement;
  title: string;
  sub: string;
  src: string;
  w: number;
  h: number;
  token?: string;
  /** src is a video: show its still */
  frame?: boolean;
} | null;

const stripExt = (s: string) => s.replace(/\.(jpe?g|png|webp|avif|heic|gif)$/i, "");

/** The picked slot as the bar shows it, with its wardrobe item when the library has it. */
function picked(items: readonly WardrobeItem[], slot: WanSlot | null): { pic: WardrobePic | null; item: WardrobeItem | null } {
  if (!slot) return { pic: null, item: null };
  const item = items.find((o) => o.url === slot.url) ?? null;
  return {
    item,
    pic: { id: item?.id ?? "picked", url: slot.preview || slot.url, name: slot.name ?? item?.name ?? null, folder: item?.folder ?? "" },
  };
}

export default function BarSlots({ v, who, onNextWho, onPeek }: {
  v: WanVideoState;
  /** the selected person (whose outfit the slot shows) */
  who: number;
  /** 2+ people: the pill on the outfit slot → the next person */
  onNextWho: () => void;
  onPeek: (p: PeekAsk) => void;
}) {
  const lib = useWardrobe();
  const outfits = useMemo(() => lib.items.filter((x) => x.kind === "outfit"), [lib.items]);
  const backgrounds = useMemo(() => lib.items.filter((x) => x.kind === "background"), [lib.items]);
  const [finder, setFinder] = useState<{ kind: WardrobeKind; i: number } | null>(null);
  const [labelQueue, setLabelQueue] = useState<File[]>([]);
  const [labelTotal, setLabelTotal] = useState(0);
  // phone (2026-09-27): no hover, so no Peek — a slot tap opens the finder as it does on desktop
  const phone = useIsPhone();

  const people = v.job.characters;
  const many = people.length > 1;
  const i = Math.max(0, Math.min(who, people.length - 1));
  const person = people[i];
  const nameOf = (k: number) => v.characterOf(k)?.name || people[k]?.name?.trim() || `Person ${k + 1}`;
  const first = (k: number) => nameOf(k).trim().split(/[\s/]+/)[0]; // splits on "/" too
  // the pill's avatar: the character's avatar (R12) while its default face is in use, else the face slot
  const whoAvatar = (k: number): string | null => {
    const ch = v.characterOf(k);
    const face = people[k]?.face?.preview || people[k]?.face?.url || null;
    return ch && (!people[k]?.face || v.isDefaultRef(k, "face")) ? (characterAvatar(ch) ?? face) : face;
  };

  const outfit = picked(outfits, person?.outfit ?? null);
  const bg = picked(backgrounds, v.job.background);
  const outfitToken = v.order.find((u) => u.char === i && u.role === "outfit")?.token;
  const bgToken = v.order.find((u) => u.role === "background")?.token;
  const clip = v.job.clip;
  const clipSrc = clip ? clip.preview || clip.url || "" : "";

  // ── props ──
  const propTiles = v.props.map((p, k) => ({
    url: p.slot.preview || p.slot.url,
    label: p.label,
    token: v.order.find((u) => u.role === "prop" && u.index === k)?.token,
    uploading: !!p.slot.uploading,
  }));

  const finderUrl = finder ? ((finder.kind === "outfit" ? people[finder.i]?.outfit : v.job.background)?.url ?? null) : null;
  const finderFolder = finder ? ((finder.kind === "outfit" ? picked(outfits, people[finder.i]?.outfit ?? null) : bg).item?.folder ?? "") : "";

  /** outfit / background: the pick at 200×356 with its token, or the clip's frame */
  const peekSlot = (kind: "outfit" | "background", hovering: boolean, el: HTMLElement | null | undefined) => {
    if (!hovering || !el) return onPeek(null);
    const pic = kind === "outfit" ? outfit.pic : bg.pic;
    const forWho = kind === "outfit" && many ? `for ${first(i)} · ` : "";
    const title = kind === "outfit" ? "Outfit" : "Background";
    const key = kind === "outfit" ? `o:${i}` : "bg";
    if (pic) {
      onPeek({
        key,
        el,
        title,
        sub: `${forWho}${stripExt(pic.name?.trim() || "picture")}`,
        src: pic.url,
        w: 200,
        h: 356,
        token: kind === "outfit" ? outfitToken : bgToken,
      });
    } else if (clipSrc) {
      onPeek({ key, el, title, sub: `${forWho}the clip’s`, src: clipSrc, w: 200, h: 356, frame: true });
    } else onPeek(null);
  };

  return (
    <div className="st-slots">
      <WardrobeRow
        kind="outfit"
        slot={outfit.pic}
        badge={outfitToken}
        who={many ? { name: nameOf(i), avatar: whoAvatar(i) } : undefined}
        onWho={onNextWho}
        onOpen={() => setFinder({ kind: "outfit", i })}
        onClear={() => v.pickOutfit(i, null)}
        onHover={phone ? undefined : (h, el) => peekSlot("outfit", h, el)}
        onDropFile={(f) => v.uploadOutfit(i, f, () => void lib.refresh(), outfit.item?.folder ?? "")}
      />
      <WardrobeRow
        kind="background"
        slot={bg.pic}
        badge={bgToken}
        onOpen={() => setFinder({ kind: "background", i: -1 })}
        onClear={() => v.pickBackground(null)}
        onHover={phone ? undefined : (h, el) => peekSlot("background", h, el)}
        onDropFile={(f) => v.uploadBackground(f, () => void lib.refresh(), bg.item?.folder ?? "")}
      />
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
        onRemove={(k) => {
          onPeek(null);
          v.removeProp(k);
        }}
        onHover={phone ? undefined : (k, el) => {
          const p = k === null ? null : propTiles[k];
          onPeek(
            p && el && k !== null
              ? { key: `r:${k}`, el, title: "Prop", sub: p.label, src: p.url, w: 240, h: 240, token: p.uploading ? undefined : p.token }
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
        initialFolder={finderFolder}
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
