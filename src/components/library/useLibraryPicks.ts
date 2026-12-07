"use client";

// The Library as a picker reads it (SL1, 2026-12-02): one kind at a time (Outfits · Backgrounds · Props), filtered by
// whose it is (Bartolic, 2026-11-26: "the outfits/clothes it should be a way to filter with the models") — Everyone,
// then each character with something of this kind (her count); her clean folder first; the Library page's search
// (libraryModel.searchPictures: every word somewhere in the name, tags or description) inside that view. Shared by the Add sheet's
// Library tab (studio/play/PickSheet.tsx) and the Studio's Library source (studio/play/source/SourcePane.tsx).
// SL3 (Bartolic, 2026-12-03: "only clean images … not the raw variants"): the Studio's Library is CLEAN only — a picture
// shows when it sits in a character's Clean (or a folder under it); Raw links and unlinked pictures stay on the Library page.
// SL4 (Adam, 2026-12-06: a RAW outfit could not be picked in the Studio to clean it): the Studio's Library source has the
// Library page's folder rail too (useLibraryFolders below — the page's tree, libraryModel.libraryTree): "All clean" (this
// hook's view, the default) first, then each character's folders (Raw, Clean, hers under them) and Pictures — a folder
// shows its pictures as the page does, Raw included (libraryModel.folderPicks). The Add sheet's Library tab stays clean only.

import { useEffect, useMemo, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { peek, subscribe } from "@/lib/clientCache";
import { LIBRARY_KEY, fetchLibrary, linkRootOf, type LibraryData, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";
import { LIB_COPY, libraryTree, searchPictures, type LibCharacter } from "./libraryModel";

/** the characters whose Clean this picture sits in (her Raw never counts) */
const cleanFor = (it: WardrobeItem): string[] => (it.characters ?? []).filter((c) => it.paths?.[c] != null && linkRootOf(it.paths[c]) === "clean");

/** LIB-9 (OP7): the Studio's Library source and the Add sheet read the Library ONCE — the page's read (fetchLibrary, the
 *  client cache's LIBRARY_KEY; both hooks below share the request) — and show a read that lands later (LIB-6: an outfit
 *  saved while the source is open, a write's read again). null = still reading. */
function useLibraryRead(): LibraryData | null {
  const [data, setData] = useState<LibraryData | null>(null);
  useEffect(() => {
    let live = true;
    fetchLibrary()
      .then((d) => live && setData(d))
      .catch(() => live && setData((x) => x ?? { items: [], folders: [] }));
    const off = subscribe(LIBRARY_KEY, () => {
      const v = peek<LibraryData>(LIBRARY_KEY);
      if (live && v) setData({ items: v.items.slice(), folders: v.folders.slice() });
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  return data;
}

export const LIBRARY_KIND_LABEL: Readonly<Record<WardrobeKind, string>> = { outfit: "Outfits", background: "Backgrounds", misc: "Props" };

export function useLibraryPicks(characters: readonly CharacterWithAssets[] | null, characterId: string | null) {
  const items = useLibraryRead()?.items ?? null;
  const [kind, setKind] = useState<WardrobeKind>("outfit");
  /** undefined = not picked yet (the page's character when she has some, else everyone); null = everyone */
  const [who, setWho] = useState<string | null | undefined>(undefined);
  const [q, setQ] = useState("");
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

/** SL4: the Library page's tree for the Studio's folder rail — the whole Library and its folder rows (fetchLibrary, the
 *  page's read, through the same cache), the characters in the Studio's order (the page's: /api/characters). */
export function useLibraryFolders(characters: readonly CharacterWithAssets[] | null) {
  const data = useLibraryRead();
  const roster = useMemo<LibCharacter[]>(() => (characters ?? []).map((c) => ({ id: c.id, name: c.name })), [characters]);
  // the tree waits for the characters too (her rows need them)
  const tree = useMemo(() => (data && characters ? libraryTree(data.items, data.folders, roster) : null), [data, characters, roster]);
  return {
    /** null = still reading */
    tree,
    items: data?.items ?? null,
    roster,
  };
}

/** the Library page's search placeholder */
export const LIBRARY_SEARCH = LIB_COPY.search;

/** a Library picture's label */
export const libraryLabel = (it: Pick<WardrobeItem, "description" | "name">): string => it.description || it.name || "Library picture";
