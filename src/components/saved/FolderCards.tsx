"use client";

// SL1 (2026-12-16 — the owner: "when u click on the model folder it doesnt actually shwo subfolders it just shows
// outputs"): a folder opens on its folders, one card each — its newest pictures, its name, what is inside it (its
// subfolders too: the pane's number). A click opens it; on the desktop a card takes what the grid drags, as the pane's
// row does (savedView dropPlanOf, SD1) — SU1: and, with `files`, files from the computer. The Saved page and the Studio's
// Saved source both draw it.
// The pictures: one read per card of the folder's first page with its subfolders (readSavedList, 4 of each kind), the
// newest four kept (savedView previewStillsOf); read again when `tick` changes (a write elsewhere on the page).

import { useEffect, useState } from "react";
import { SAVED_COPY, isGenerationsName, entryMedia, type SavedEntry, type SavedFolderNode, type SavedOutput } from "@/lib/saved/model";
import { tileStillOf } from "@/lib/tileStill";
import { savedOutputTiles } from "@/components/saved/savedOutputs";
import { previewStillsOf } from "@/components/saved/savedView";
import { readSavedList } from "@/components/saved/useSaved";
import { Glyph } from "@/components/saved/SavePicker";
import { DRAG_TYPE } from "@/components/saved/SavedTree";
import { isFileDrag } from "@/lib/saved/upload";

const PICS = 4;
/** the cards' pictures, per folder and re-read count — kept for the page's life (a folder opened again draws at once) */
const kept = new Map<string, string[]>();
const keyOf = (id: string, tick: number) => `${id}|${tick}`;

const stillOfEntry = (e: SavedEntry) => tileStillOf(entryMedia(e));
const stillOfOutput = (o: SavedOutput) => {
  const it = savedOutputTiles([o])[0];
  return it?.url ? tileStillOf({ kind: it.video ? "video" : "image", url: it.url }) : null;
};

export default function FolderCards({ nodes, tick, her = false, onOpen, onDrop, files = false, compact = false }: {
  nodes: readonly SavedFolderNode[];
  tick: number;
  /** the folder open is a character's (CF1): its Generations card says the Studio's Save lands there */
  her?: boolean;
  onOpen: (id: string) => void;
  /** a drag of the grid's tiles dropped on a card (absent = the cards take no drop) */
  onDrop?: (folderId: string, e: React.DragEvent) => void;
  /** SU1: a card takes files from the computer too (onDrop's event carries them) */
  files?: boolean;
  /** the Studio's narrow source pane: smaller cards */
  compact?: boolean;
}) {
  const [, setGot] = useState(0);
  const [over, setOver] = useState<string | null>(null);
  const ids = nodes.map((n) => n.id).join(",");
  useEffect(() => {
    let on = true;
    for (const id of ids ? ids.split(",") : []) {
      if (kept.has(keyOf(id, tick))) continue;
      readSavedList(id, true, { limit: PICS })
        .then((a) => {
          kept.set(keyOf(id, tick), previewStillsOf({ entries: a.entries, outputs: a.outputs ?? [] }, stillOfEntry, stillOfOutput, PICS));
          if (on) setGot((n) => n + 1);
        })
        .catch(() => {
          // no pictures on that card (its name and count still show); the next re-read asks again
        });
    }
    return () => {
      on = false;
    };
  }, [ids, tick]);
  if (!nodes.length) return null;
  return (
    <section className={`svd-cards${compact ? " compact" : ""}`} data-saved-folders>
      <div className="svd-cardh">
        <span className="t">{SAVED_COPY.foldersHead}</span> <span className="f">· {nodes.length}</span>
      </div>
      <div className="svd-cgrid">
        {nodes.map((n) => {
          const pics = kept.get(keyOf(n.id, tick)) ?? kept.get(keyOf(n.id, tick - 1)) ?? null;
          const gen = her && isGenerationsName(n.name);
          return (
            <button
              key={n.id}
              type="button"
              className={`svd-card${over === n.id ? " over" : ""}`}
              onClick={() => onOpen(n.id)}
              title={SAVED_COPY.cardTip(n.total, n.outputs, n.uploads ?? 0)}
              data-folder-card={n.id}
              onDragOver={
                onDrop
                  ? (e) => {
                      const up = files && isFileDrag(e.dataTransfer.types);
                      if (!up && !e.dataTransfer.types.includes(DRAG_TYPE)) return;
                      e.preventDefault();
                      // SU1: over the page's own drop (the grid's), the card is where the files go
                      if (up) e.stopPropagation();
                      e.dataTransfer.dropEffect = up ? "copy" : "move";
                      if (over !== n.id) setOver(n.id);
                    }
                  : undefined
              }
              onDragLeave={(e) => {
                if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                setOver((o) => (o === n.id ? null : o));
              }}
              onDrop={
                onDrop
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setOver(null);
                      onDrop(n.id, e);
                    }
                  : undefined
              }
            >
              <span className="pics" aria-hidden="true">
                {Array.from({ length: PICS }, (_, i) => {
                  const src = pics?.[i];
                  // eslint-disable-next-line @next/next/no-img-element
                  return src ? <img key={i} src={src} alt="" loading="lazy" decoding="async" draggable={false} /> : <span key={i} className={pics ? "none" : "wait"} />;
                })}
              </span>
              <span className="foot">
                {Glyph.folder(14)}
                <span className="n">{n.name}</span>
                {gen && !compact && <span className="lands">{SAVED_COPY.studioLands}</span>}
                <span className="k">{SAVED_COPY.cardWords(n.total, n.outputs, n.uploads ?? 0)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
