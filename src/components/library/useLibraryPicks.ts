"use client";

// The Library as a picker reads it (SL1, 2026-12-02): one kind at a time (Outfits · Backgrounds · Props), filtered by
// whose it is (Bartolic, 2026-11-26: "the outfits/clothes it should be a way to filter with the models") — Everyone,
// then each character with something of this kind (her count); her clean folder first; the Library page's search
// (libraryModel.searchPictures: every word somewhere in the name, tags or description) inside that view. Shared by the Add sheet's
// Library tab (studio/play/PickSheet.tsx) and the Studio's Library source (studio/play/source/SourcePane.tsx).

import { useEffect, useMemo, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { fetchWardrobe, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";
import { LIB_COPY, searchPictures } from "./libraryModel";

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
  const ofKind = useMemo(() => (items ?? []).filter((it) => it.kind === kind), [items, kind]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of ofKind) for (const c of it.characters ?? []) m.set(c, (m.get(c) ?? 0) + 1);
    return m;
  }, [ofKind]);
  const people = useMemo(() => (characters ?? []).filter((c) => counts.has(c.id)), [characters, counts]);
  const cur = who === undefined ? (characterId && counts.has(characterId) ? characterId : null) : who && counts.has(who) ? who : null;
  const list = useMemo(() => {
    const pick = cur ? ofKind.filter((it) => (it.characters ?? []).includes(cur)) : ofKind;
    const rank = (it: WardrobeItem) => (cur && (it.paths?.[cur] ?? "").startsWith("clean") ? 0 : 1);
    const view = [...pick].sort((a, b) => rank(a) - rank(b) || a.folder.localeCompare(b.folder) || a.sort - b.sort);
    return searchPictures(view, q) ?? view;
  }, [ofKind, cur, q]);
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
    /** how many of this kind in all */
    total: ofKind.length,
    list,
  };
}

/** the Library page's search placeholder */
export const LIBRARY_SEARCH = LIB_COPY.search;

/** a Library picture's label */
export const libraryLabel = (it: Pick<WardrobeItem, "description" | "name">): string => it.description || it.name || "Library picture";
