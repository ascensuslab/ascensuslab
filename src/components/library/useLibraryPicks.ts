"use client";

// The Library as a picker reads it (SL1, 2026-12-02): one kind at a time (Outfits · Backgrounds · Props), filtered by
// whose it is (Bartolic, 2026-11-26: "the outfits/clothes it should be a way to filter with the models") — Everyone,
// then each character with something of this kind (her count); her clean folder first; the Library page's search
// (libraryModel.searchPictures: every word somewhere in the name, tags or description) inside that view. Shared by the Add sheet's
// Library tab (studio/play/PickSheet.tsx) and the Studio's Library source (studio/play/source/SourcePane.tsx).
// SL3 (Bartolic, 2026-12-03: "only clean images … not the raw variants"): the Studio's Library is CLEAN only — a picture
// shows when it sits in a character's Clean (or a folder under it); Raw links and unlinked pictures stay on the Library page.

import { useEffect, useMemo, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { fetchWardrobe, linkRootOf, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";
import { LIB_COPY, searchPictures } from "./libraryModel";

/** the characters whose Clean this picture sits in (her Raw never counts) */
const cleanFor = (it: WardrobeItem): string[] => (it.characters ?? []).filter((c) => it.paths?.[c] != null && linkRootOf(it.paths[c]) === "clean");

export const LIBRARY_KIND_LABEL: Readonly<Record<WardrobeKind, string>> = { outfit: "Outfits", background: "Backgrounds", misc: "Props" };

export function useLibraryPicks(characters: readonly CharacterWithAssets[] | null, characterId: string | null) {
  const [items, setItems] = useState<WardrobeItem[] | null>(null);
  const [kind, setKind] = useState<WardrobeKind>("outfit");
  /** undefined = not picked yet (the page's character when she has some, else everyone); null = everyone */
  const [who, setWho] = useState<string | null | undefined>(undefined);
  const [q, setQ] = useState("");
  useEffect(() => {
    let live = true;
    fetchWardrobe()
      .then((a) => live && setItems(a))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, []);
  const clean = useMemo(() => (items ?? []).flatMap((it) => (it.kind === kind ? [{ it, who: cleanFor(it) }] : [])).filter((x) => x.who.length), [items, kind]);
  const ofKind = useMemo(() => clean.map((x) => x.it), [clean]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of clean) for (const c of x.who) m.set(c, (m.get(c) ?? 0) + 1);
    return m;
  }, [clean]);
  const people = useMemo(() => (characters ?? []).filter((c) => counts.has(c.id)), [characters, counts]);
  const cur = who === undefined ? (characterId && counts.has(characterId) ? characterId : null) : who && counts.has(who) ? who : null;
  const list = useMemo(() => {
    const pick = cur ? clean.filter((x) => x.who.includes(cur)).map((x) => x.it) : ofKind;
    const view = [...pick].sort((a, b) => a.folder.localeCompare(b.folder) || a.sort - b.sort);
    return searchPictures(view, q) ?? view;
  }, [clean, ofKind, cur, q]);
  return {
    /** null = still reading */
    loaded: items !== null,
    kind,
    setKind,
    /** the character filtered on (null = everyone) */
    who: cur,
    setWho: setWho as (id: string | null) => void,
    /** the characters with something of this kind, and how many each */
    people,
    counts,
    /** the search box's words ("" = no search) */
    q,
    setQ,
    /** how many clean pictures of this kind in all */
    total: ofKind.length,
    list,
  };
}

/** the Library page's search placeholder */
export const LIBRARY_SEARCH = LIB_COPY.search;

/** a Library picture's label */
export const libraryLabel = (it: Pick<WardrobeItem, "description" | "name">): string => it.description || it.name || "Library picture";
