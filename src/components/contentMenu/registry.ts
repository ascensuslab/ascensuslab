"use client";

// CX1 · the content menu's sources: every mounted Lightbox registers its items (open or not — a page keeps its Lightbox
// mounted with no key while closed), so a right-click on any tile whose file one of them holds knows the item exactly:
// its original, its Trending post, its row, Edit, Open. A page can add its own bar item (Trending's and Saved's posts are
// brought over by a TrendingDrop) and its Select mode's picks. Read at the right-click only: nothing is built per render.

import { useEffect, useRef } from "react";
import type { LbItem, LbVariant } from "@/components/lightbox/lightboxModel";
import type { LbNote } from "@/components/saved/SavedNote";
import type { BarItem } from "@/lib/studio/source";
import { itemKeysOf, type ClipItem } from "./contentModel";

/** what a page adds to its Lightbox's registration (Lightbox's `content` prop) */
export type LbContent = {
  /** an item as the Studio's bar takes it (Trending / Saved posts: their TrendingDrop); null = it cannot go there;
   *  absent = the file itself when it is ours and not Trending's */
  barOf?: (item: LbItem) => BarItem | null;
  /** Select mode's picks in the grid's order, as the clip takes them; null = the mode is off */
  picked?: () => readonly ClipItem[] | null;
  /** UA1: the output rows Select mode holds (Saved: the menu's Count N selected as …); null = none */
  pickedRows?: () => readonly string[] | null;
  /** SN1: the item's saves in this view, each with its note (Saved); absent = the menu reads them */
  notesOf?: (item: LbItem) => readonly LbNote[];
  /** SN1: the saves Select mode holds, one per picked item; null = the mode is off */
  pickedNotes?: () => readonly LbNote[] | null;
  /** SN1: after a note was written from the menu (the page re-reads) */
  onNoted?: () => void;
};

export type ContentSource = LbContent & {
  items: readonly LbItem[];
  openKey: string | null;
  onOpen: (key: string | null) => void;
  variant: LbVariant;
  characterHint: string | null;
};

type Entry = { seq: number; get: () => ContentSource };
const sources = new Set<Entry>();
let seq = 0;

/** a Lightbox's registration, kept current every render (read only at a right-click) */
export function useContentSource(src: ContentSource): void {
  const ref = useRef(src);
  useEffect(() => {
    ref.current = src;
  });
  useEffect(() => {
    const e: Entry = { seq: ++seq, get: () => ref.current };
    sources.add(e);
    return () => {
      sources.delete(e);
    };
  }, []);
}

/** the sources, the open Lightbox first, then the newest (a page's own above a shared one it was mounted beside) */
function ordered(): ContentSource[] {
  return [...sources]
    .sort((a, b) => b.seq - a.seq)
    .map((e) => e.get())
    .sort((a, b) => Number(!!b.openKey && b.items.some((x) => x.key === b.openKey)) - Number(!!a.openKey && a.items.some((x) => x.key === a.openKey)));
}

/** the item one of these file keys belongs to (the first source that holds one), and its source */
export function findItem(keys: readonly string[]): { src: ContentSource; item: LbItem } | null {
  if (!keys.length) return null;
  const want = new Set(keys);
  for (const src of ordered()) {
    for (const item of src.items) {
      if (itemKeysOf(item).some((k) => want.has(k))) return { src, item };
    }
  }
  return null;
}

/** the picks of a page in Select mode (the first source that has some); null = none */
export function pickedNow(): readonly ClipItem[] | null {
  for (const src of ordered()) {
    const p = src.picked?.();
    if (p && p.length) return p;
  }
  return null;
}

/** UA1: the output rows a page's Select mode holds (the first source that has some); null = none */
export function pickedRowsNow(): readonly string[] | null {
  for (const src of ordered()) {
    const p = src.pickedRows?.();
    if (p && p.length) return p;
  }
  return null;
}

/** SN1: the saves a page's Select mode holds (the first source that has some); null = none */
export function pickedNotesNow(): readonly LbNote[] | null {
  for (const src of ordered()) {
    const p = src.pickedNotes?.();
    if (p && p.length) return p;
  }
  return null;
}

/** SN1: a note was written from the menu: every page that shows notes reads them again */
export const notedNow = (): void => ordered().forEach((src) => src.onNoted?.());
