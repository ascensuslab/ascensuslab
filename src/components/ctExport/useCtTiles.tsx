"use client";

// CT2a — the feature over a page's output tiles (the Feed's FeedItem: the Saved page's outputs now, the Feed next):
// the gate, the states of the tiles on screen, their marks, what a tile / a selected row stands for, and the send.
//   tiles        the page's output tiles (a finished one with its file on the row counts)
//   filesOf      row id → the row's image_urls (the CT's media_index is the file's place there, not the shown order)
//   characterOf  row id → the character the generation was made with (the "Save for her and send" start), else null
// Stable `filesOf` / `characterOf` (useCallback) keep the reads to one per new set of tiles.

import { useCallback, useMemo } from "react";
import type { FeedItem } from "@/components/feed/feedItems";
import { rowIdOf } from "@/components/feed/feedItems";
import { ctMarkOf, ctRowMarkOf, fileIndexOf, labIdOfSend, type CtCharacter, type CtMarkState, type CtSendTarget } from "@/lib/ctExport/ui";
import { useCtGate, useCtStatus } from "@/components/ctExport/useCtStatus";
import { useCtSend, type CtSend } from "@/components/ctExport/useCtSend";

export type CtTiles = CtSend & {
  /** false → render nothing of the feature */
  connected: boolean;
  /** tile key → its mark (absent = none) — FeedGrid's `ctMarks` */
  marks: ReadonlyMap<string, CtMarkState>;
  /** a tile (or a lightbox item keyed as its tile) → the one file it shows */
  targetOfTile: (key: string) => CtSendTarget | null;
  /** selected rows → every file each shows (a saved row's pointer is the whole row) */
  targetsOfRows: (rowIds: Iterable<string>) => CtSendTarget[];
  /** the marks of a set of targets together: sending while any is, done when all are */
  markOf: (targets: readonly CtSendTarget[]) => CtMarkState;
};

export function useCtTiles({ tiles, filesOf, characterOf, characters }: {
  tiles: readonly FeedItem[];
  filesOf: (rowId: string) => readonly (string | null)[] | null;
  characterOf: (rowId: string) => CtCharacter | null;
  characters: readonly CtCharacter[];
}): CtTiles {
  const gate = useCtGate();
  const byKey = useMemo(() => {
    const m = new Map<string, CtSendTarget>();
    if (!gate.connected) return m;
    for (const it of tiles) {
      if (it.status !== "done" || !it.url || !it.job.dbId) continue;
      const row = rowIdOf(it);
      const i = fileIndexOf(filesOf(row), it.url);
      if (i >= 0) m.set(it.key, { generation_id: row, media_index: i, character: characterOf(row) });
    }
    return m;
  }, [gate.connected, tiles, filesOf, characterOf]);
  const list = useMemo(() => [...byKey.values()], [byKey]);
  const states = useCtStatus(list);
  const marks = useMemo(() => {
    const m = new Map<string, CtMarkState>();
    for (const [k, t] of byKey) {
      const s = ctMarkOf(states.get(labIdOfSend(t)));
      if (s) m.set(k, s);
    }
    return m;
  }, [byKey, states]);
  const targetOfTile = useCallback((key: string) => byKey.get(key) ?? null, [byKey]);
  const targetsOfRows = useCallback(
    (rowIds: Iterable<string>) => {
      const want = new Set(rowIds);
      return list.filter((t) => want.has(t.generation_id));
    },
    [list],
  );
  const markOf = useCallback((targets: readonly CtSendTarget[]) => ctRowMarkOf(targets.map((t) => states.get(labIdOfSend(t)))), [states]);
  const s = useCtSend({ characters });
  return { ...s, ui: gate.connected ? s.ui : null, connected: gate.connected, marks, targetOfTile, targetsOfRows, markOf };
}
