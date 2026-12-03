"use client";

// SV1 (2026-12-03): the Feed's saved marks — which Saved folders hold each finished output (its ROW, feedItems rowIdOf).
//   - useSavedMarks(rowIds): saved_items (RLS select-own; ≤ 100 ids a read) read straight from the browser, each row
//     once per page visit; `refresh(rows)` reads those rows again (after a save from this page), `add(rows, folder)`
//     marks them at once (the read confirms).
//   - savedInOf: the marks → each row's folder PATHS ("Aria / Generations", sorted) through the Saved tree; a folder
//     the tree does not hold (deleted, in Trash) is left out — a folder this page just made is named by `fresh` until
//     the tree's re-read lands.
//   - savedTagOf: the tile's tag (TileTag's words) — the first path (+N more), the tooltip every path.
//   - quickSaveHomeOf: the folder the tile's quick Save starts on — the Studio's Save's (SS3): "<her folder>/Generations"
//     for the character the output was made with — her folder = the one linked to her (CF1, saved_folders.character_id)
//     — else "Generations". The ONE place the Feed asks for it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { folderNameOf, generationsPathOf, isUuid, rowCharacterOf, type SavedFolderNode } from "@/lib/saved/model";
import type { TileTagValue } from "@/components/ui/TileTag";
import type { Job } from "@/lib/jobs";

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

const READ_MAX = 100;
const NONE: SavedMarks = new Map();

async function readMarks(ids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (let i = 0; i < ids.length; i += READ_MAX) {
    const { data, error } = await createClient().from("saved_items").select("generation_id, folder_id").in("generation_id", ids.slice(i, i + READ_MAX));
    if (error) throw error;
    for (const r of (data ?? []) as { generation_id: string | null; folder_id: string }[]) {
      const at = r.generation_id ? out.get(r.generation_id) : undefined;
      if (at && !at.includes(r.folder_id)) at.push(r.folder_id);
    }
  }
  return out;
}

/** the marks of `rowIds` (finished outputs' rows), each read once per page visit — see the header */
export function useSavedMarks(rowIds: readonly string[]): { marks: SavedMarks; refresh: (rows: readonly string[]) => void; add: (rows: readonly string[], folderId: string) => void } {
  const [marks, setMarks] = useState<SavedMarks>(NONE);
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
  return { marks, refresh, add };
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

/** the tile's saved tag — the first path (+N more); the tooltip names every path (`again`: the tag opens the picker) */
export function savedTagOf(paths: readonly string[], again = false): TileTagValue {
  // the "+N" in the tag's fixed part: a long path's ellipsis never hides that there are more
  const more = paths.length > 1 ? `+${paths.length - 1}` : "";
  return { name: paths[0] ?? "", date: more, tip: `${SAVED_MARK_COPY.savedIn}\n${paths.join("\n")}${again ? `\n${SAVED_MARK_COPY.again}` : ""}` };
}

/** the quick save's start folder (see the header): the output's character → "<her folder>/Generations" — CF1: the
 *  top-level folder linked to her (saved_folders.character_id), else (not made yet: the picker makes it on Save) her
 *  name as her folder would be named; no character → "Generations". `tree` = the Saved tree's top level. */
export function quickSaveHomeOf(job: Pick<Job, "characterId" | "params">, characters: readonly { id: string; name: string }[], tree: readonly Pick<SavedFolderNode, "name" | "character_id">[]): string {
  const c = rowCharacterOf({ character_id: job.characterId ?? null, params: job.params ?? null });
  if (!c) return generationsPathOf(null);
  const linked = tree.find((f) => f.character_id === c);
  if (linked) return generationsPathOf(linked.name);
  const her = characters.find((x) => x.id === c);
  return generationsPathOf(her ? folderNameOf(her.name) : null);
}
