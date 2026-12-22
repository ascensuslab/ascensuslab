"use client";

// SV1 (2026-12-03): the Feed's saved marks — which Saved folders hold each finished output (its ROW, feedItems rowIdOf).
//   - useSavedMarks(rowIds): saved_items (RLS select-own; ≤ 100 ids a read) read straight from the browser, each row
//     once per page visit; `refresh(rows)` reads those rows again (after a save from this page), `add(rows, folder)`
//     marks them at once (the read confirms).
//   - savedInOf: the marks → each row's folder PATHS ("Aria / Walking reels", sorted) through the Saved tree; a folder
//     the tree does not hold (deleted, in Trash) is left out — a folder this page just made is named by `fresh` until
//     the tree's re-read lands.
//   - savedTagOf: the tile's tag (TileTag's words) — the first path (+N more), the tooltip every path.
//   - quickSaveHomeOf: the folder the tile's quick Save starts on — the Studio's Save's (SS3): her own folder for the
//     character the output was made with — the one linked to her (CF1, saved_folders.character_id) — else nothing
//     (SL7 2026-12-21: no Generations folder). The ONE place the Feed asks for it.
// SV2 (2026-12-03, the owner: the Studio's session tiles should show the same Saved tag): `useSavedFiles` — the same
//   marks for outputs known by their files (the Studio's tries); every reader re-reads after a save anywhere on the page
//   (useSaved.onOutputsChanged), so a tag shows right after Save, no reload.
// SV3b (2026-12-05, docs/changes/2026-12-05-sv3-saved-minor-fixes.md): the tree these names come from is read FRESH on
//   mount (useSavedTree({ fresh: true }) — de-duplicated by freshSavedTree), as the Saved page's; `savedFolderOf` = the
//   folder an edit of a saved output is filed in (LE1's rule, the Feed's lightbox).
// F2 (2026-12-13): `first` = the marks GET /api/feed/first read beside the Feed's first rows (useJobsFeed firstMarks) —
//   a FIRST PAINT only: shown for a row until this hook's own read of it answered (or a save here marked it); the own
//   reads (every row once, `refresh`, a save anywhere on the page) run exactly as before and replace it (withFirstMarks).
// SV-seed (2026-12-14): useSavedFiles' `seed` = the Studio's views answer's Saved seed (lib/saved/rowsOfFiles.ts — the rows
//   reader moved there): the same first paint, for outputs known by their files.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { readSavedMarks, type MarksReadClient } from "@/lib/saved/marksRead";
import { readRowsOfFiles, type RowsOfFilesClient, type SavedSeed } from "@/lib/saved/rowsOfFiles";
import { folderNameOf, isUuid, rowCharacterOf, type SavedFolderNode } from "@/lib/saved/model";
import type { TileTagValue } from "@/components/ui/TileTag";
import type { Job } from "@/lib/jobs";
import { onOutputsChanged, onOutputsUnsaving, useSavedTree } from "@/components/saved/useSaved";

/** row id → the ids of the folders that hold it (absent = none) */
export type SavedMarks = ReadonlyMap<string, readonly string[]>;
/** row id → the paths of the folders that hold it (absent = not saved) */
export type SavedIn = ReadonlyMap<string, readonly string[]>;

/** The quick save's and the saved tag's words. */
export const SAVED_MARK_COPY = {
  save: "Save to…",
  savedIn: "Saved in",
  /** the tag's line when it opens the picker */
  again: "Click to save it in another folder too",
} as const;

const NONE: SavedMarks = new Map();
const NO_IDS: ReadonlySet<string> = new Set();

/** F2: the marks shown — this hook's own (`marks`: its reads and the saves here), plus the first paint's (`first`) for
 *  each row the own reads have not answered yet (`own`) and that holds none of its own. Pure. */
export function withFirstMarks(marks: SavedMarks, own: ReadonlySet<string>, first: SavedMarks | null): SavedMarks {
  if (!first?.size) return marks;
  let next: Map<string, readonly string[]> | null = null;
  for (const [row, folders] of first) {
    if (own.has(row) || marks.has(row) || !folders.length) continue;
    next ??= new Map(marks);
    next.set(row, folders);
  }
  return next ?? marks;
}

/** F1 (2026-12-13): lib/saved/marksRead.ts — the same reader GET /api/feed/first uses */
const readMarks = (ids: readonly string[]): Promise<Map<string, string[]>> => readSavedMarks(createClient() as unknown as MarksReadClient, ids);

/** the marks of `rowIds` (finished outputs' rows), each read once per page visit — see the header; `first` (F2) = a
 *  first paint until the own reads answer */
export function useSavedMarks(rowIds: readonly string[], first: SavedMarks | null = null): { marks: SavedMarks; refresh: (rows: readonly string[]) => void; add: (rows: readonly string[], folderId: string) => void } {
  const [marks, setMarks] = useState<SavedMarks>(NONE);
  // F2: the rows the own reads answered (their answer replaces the first paint's)
  const [own, setOwn] = useState<ReadonlySet<string>>(NO_IDS);
  const asked = useRef<Set<string>>(new Set());
  const merge = useCallback((got: ReadonlyMap<string, readonly string[]>) => {
    setMarks((m) => {
      const next = new Map(m);
      for (const [k, v] of got) {
        if (v.length) next.set(k, v);
        else next.delete(k);
      }
      return next;
    });
    setOwn((o) => new Set([...o, ...got.keys()]));
  }, []);
  const want = useMemo(() => [...new Set(rowIds.filter(isUuid))].sort().join(","), [rowIds]);
  useEffect(() => {
    const todo = want ? want.split(",").filter((id) => !asked.current.has(id)) : [];
    if (!todo.length) return;
    todo.forEach((id) => asked.current.add(id));
    readMarks(todo)
      .then(merge)
      .catch(() => {
        // a failed read (or no Saved tables yet): those tiles wear no tag
      });
  }, [want, merge]);
  const refresh = useCallback(
    (rows: readonly string[]) => {
      const ids = [...new Set(rows.filter(isUuid))];
      if (!ids.length) return;
      ids.forEach((id) => asked.current.add(id));
      readMarks(ids)
        .then(merge)
        .catch(() => {
          // kept as marked
        });
    },
    [merge],
  );
  const add = useCallback((rows: readonly string[], folderId: string) => {
    setMarks((m) => {
      const next = new Map(m);
      for (const r of rows) {
        const had = next.get(r) ?? [];
        if (!had.includes(folderId)) next.set(r, [...had, folderId]);
      }
      return next;
    });
  }, []);
  // SV2: a save / move / remove anywhere on the page (the Lightbox, the Studio's Save, the Feed's) reads its rows again
  useEffect(() => onOutputsChanged((rows) => refresh(rows.filter((r) => asked.current.has(r)))), [refresh]);
  // UN1 (2026-12-17): a one-click Unsave (every folder) — the tags go at once; the re-read after the write confirms
  useEffect(
    () =>
      onOutputsUnsaving((rows) => {
        const gone = rows.filter((r) => asked.current.has(r));
        if (!gone.length) return;
        setMarks((m) => {
          if (!gone.some((r) => m.has(r))) return m;
          const next = new Map(m);
          for (const r of gone) next.delete(r);
          return next;
        });
        setOwn((o) => new Set([...o, ...gone]));
      }),
    [],
  );
  const shown = useMemo(() => withFirstMarks(marks, own, first), [marks, own, first]);
  return { marks: shown, refresh, add };
}

// ── SV2 (2026-12-03): the Studio's tries — their outputs are known by their files, not their rows ──
/** lib/saved/rowsOfFiles.ts (SV-seed: moved there unchanged) — the same reader the Studio's views read uses */
const readRows = (urls: readonly string[]): Promise<Map<string, string>> => readRowsOfFiles(createClient() as unknown as RowsOfFilesClient, urls);
const NO_FILES: ReadonlySet<string> = new Set();

/** the saved paths of outputs named by their FILES (the Studio's tries — the Feed's tag, SV1): each file's row is read
 *  once it is found (a file not found yet — its row not written — is asked again when the files change or a save
 *  happens), then its marks as useSavedMarks reads them. Returns `pathsOf`: files → their folders' paths (sorted; [] =
 *  not saved), and UN1's `rowsOf`: files → their rows that sit in a folder (a one-click Unsave's).
 *  SV-seed (2026-12-14): `seed` = the Studio's views answer's `saved` (lib/saved/rowsOfFiles.ts) — a FIRST PAINT only:
 *  a file's seeded row is shown until this hook's own read of that file answered (found or not), the seed's marks go to
 *  useSavedMarks as its F2 `first` (withFirstMarks); the own reads run exactly as before and replace it. */
export function useSavedFiles(urls: readonly string[], seed: SavedSeed | null = null): { pathsOf: (files: readonly string[]) => readonly string[]; rowsOf: (files: readonly string[]) => readonly string[] } {
  const [rowOf, setRowOf] = useState<ReadonlyMap<string, string>>(() => new Map());
  // SV-seed: the files the own reads answered (a row found or not) — the seed's row is shown only for the others
  const [answered, setAnswered] = useState<ReadonlySet<string>>(NO_FILES);
  const known = useRef(rowOf);
  const checked = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    known.current = rowOf;
  }, [rowOf]);
  const want = useMemo(() => [...new Set(urls.filter((u) => /^https?:\/\//.test(u)))].sort().join("\n"), [urls]);
  const look = useCallback((files: readonly string[], force = false) => {
    const todo = files.filter((u) => !known.current.has(u) && (force || !checked.current.has(u)));
    if (!todo.length) return;
    for (const u of todo) checked.current.add(u);
    readRows(todo)
      .then((got) => {
        if (got.size) setRowOf((m) => new Map([...m, ...got]));
        setAnswered((a) => (todo.every((u) => a.has(u)) ? a : new Set([...a, ...todo])));
      })
      .catch(() => {
        for (const u of todo) checked.current.delete(u);
      });
  }, []);
  useEffect(() => {
    if (want) look(want.split("\n"));
  }, [want, look]);
  // a save of a file whose row was not found yet (a try that just finished): look for it again
  useEffect(() => onOutputsChanged(() => want && look(want.split("\n"), true)), [want, look]);
  // SV-seed: the rows shown — the own reads', plus the seed's for a file of `urls` the own reads have not answered
  const shownRowOf = useMemo(() => {
    if (!seed || !want) return rowOf;
    let next: Map<string, string> | null = null;
    for (const f of want.split("\n")) {
      const r = seed.rows[f];
      if (!r || rowOf.has(f) || answered.has(f)) continue;
      next ??= new Map(rowOf);
      next.set(f, r);
    }
    return next ?? rowOf;
  }, [rowOf, answered, seed, want]);
  const firstMarks = useMemo<SavedMarks | null>(() => (seed ? new Map(Object.entries(seed.marks)) : null), [seed]);
  const rows = useMemo(() => [...new Set(shownRowOf.values())], [shownRowOf]);
  const { marks } = useSavedMarks(rows, firstMarks);
  const tree = useSavedTree({ fresh: true });
  const savedIn = useMemo(() => savedInOf(marks, tree.folders), [marks, tree.folders]);
  const pathsOf = useCallback(
    (files: readonly string[]) => {
      const paths = new Set<string>();
      for (const f of files) for (const p of savedIn.get(shownRowOf.get(f) ?? "") ?? []) paths.add(p);
      return [...paths].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
    },
    [savedIn, shownRowOf],
  );
  // UN1: the rows of these files that sit in a folder (what a one-click Unsave takes out)
  const rowsOf = useCallback(
    (files: readonly string[]) => {
      const rows = new Set<string>();
      for (const f of files) {
        const r = shownRowOf.get(f);
        if (r && savedIn.has(r)) rows.add(r);
      }
      return [...rows];
    },
    [savedIn, shownRowOf],
  );
  return useMemo(() => ({ pathsOf, rowsOf }), [pathsOf, rowsOf]);
}

/** every folder of the tree → its path */
function pathsById(nodes: readonly SavedFolderNode[], into: Map<string, string> = new Map()): Map<string, string> {
  for (const n of nodes) {
    into.set(n.id, n.path);
    pathsById(n.children, into);
  }
  return into;
}

/** the marks → each row's folder paths, sorted (see the header); `fresh` = folders this page just saved into */
export function savedInOf(marks: SavedMarks, folders: readonly SavedFolderNode[] | null, fresh: ReadonlyMap<string, string> = new Map()): SavedIn {
  const out = new Map<string, string[]>();
  if (!marks.size) return out;
  const byId = pathsById(folders ?? []);
  for (const [row, ids] of marks) {
    const paths = [...new Set(ids.map((id) => byId.get(id) ?? fresh.get(id)).filter((p): p is string => !!p))].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
    if (paths.length) out.set(row, paths);
  }
  return out;
}

/** SV3b (B8): the folder an edit of `row` is filed in (LE1: "the edit is saved in the SAME folder" as the original) —
 *  the first of its folders in the saved tag's order (by path); null = the original sits in no folder (nothing filed) */
export function savedFolderOf(row: string, marks: SavedMarks, folders: readonly SavedFolderNode[] | null, fresh: ReadonlyMap<string, string> = new Map()): { folderId: string; path: string } | null {
  const byId = pathsById(folders ?? []);
  const named = (marks.get(row) ?? []).map((id) => ({ folderId: id, path: byId.get(id) ?? fresh.get(id) ?? "" })).filter((f) => !!f.path);
  return named.sort((a, b) => a.path.localeCompare(b.path, "en", { sensitivity: "base" }))[0] ?? null;
}

/** the tile's saved tag — the first path (+N more); the tooltip names every path (`again`: the tag opens the picker) */
export function savedTagOf(paths: readonly string[], again = false): TileTagValue {
  // the "+N" in the tag's fixed part: a long path's ellipsis never hides that there are more
  const more = paths.length > 1 ? `+${paths.length - 1}` : "";
  return { name: paths[0] ?? "", date: more, tip: `${SAVED_MARK_COPY.savedIn}\n${paths.join("\n")}${again ? `\n${SAVED_MARK_COPY.again}` : ""}` };
}

/** the quick save's start folder (see the header): the output's character → her own folder — CF1: the top-level folder
 *  linked to her (saved_folders.character_id), else her name as her folder would be named (picked only when it is there —
 *  SP3); no character → "" (nothing picked). SL7 (2026-12-21): no Generations folder; the server's answer
 *  (store.homeInside) moves it to her content folder when it can tell. `tree` = the Saved tree's top level. */
export function quickSaveHomeOf(job: Pick<Job, "characterId" | "params">, characters: readonly { id: string; name: string }[], tree: readonly Pick<SavedFolderNode, "name" | "character_id">[]): string {
  const c = rowCharacterOf({ character_id: job.characterId ?? null, params: job.params ?? null });
  if (!c) return "";
  const linked = tree.find((f) => f.character_id === c);
  if (linked) return linked.name;
  const her = characters.find((x) => x.id === c);
  return her ? folderNameOf(her.name) : "";
}
