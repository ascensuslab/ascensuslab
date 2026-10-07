"use client";

// The Run sheet's list staging (2026-10-07, slice U2; CHANGES.md "A list input": several clips dropped, or a list sent from
// a Trending / History selection). The clip field becomes Bulk's ClipGrid inside the form — 8-up, r12, gap 8, the length
// top-right, the own-outfit 26 px thumb, "own notes" — with the header "Clips · 12 clips · 2:26 total", the add tile "Add
// clips · 12 / 50", the selection as in Bulk (click, ⌘, ⇧, ⌘A, esc — RunSheet owns the keys) and the line "3 selected ·
// Remove 3 · esc clears". Each staged clip is one item of the run (`items[i]` in the run's body): its file on our storage,
// plus what it has of its own (set while it is selected).

import { useRef } from "react";
import ClipGrid, { type ClickMods } from "@/components/bulk/ClipGrid";
import type { StagedVideo, WanClipLook, WanClipOverride } from "@/components/bulk/useBulkStaging";
import type { WardrobeItem } from "@/lib/wardrobe";
import type { InputSpec } from "@/lib/workflows/types";
import { FieldHead } from "@/components/run/RunFields";
import { LIST_MAX, RS_WORDS, cleanLabel, fmtClock, listSummary, selectionLine } from "@/components/run/runSheetView";

/** one staged clip of a list */
export type Staged = {
  id: string;
  /** the file on our storage (null while it uploads) */
  url: string | null;
  /** the dropped file's local picture while it uploads */
  preview: string | null;
  name: string;
  seconds: number;
  /** -1 = not read yet (the tile reads it once) */
  width: number;
  height: number;
  /** its own values, keyed by the workflow's input keys (+ `__outfits`: its own outfit per person) */
  own: Record<string, unknown>;
  busy?: "uploading" | "trimming" | null;
  /** the untrimmed file (a clip over the input's length is cut to its first seconds) */
  original?: string | null;
  error?: string | null;
};

/** what the grid shows of an item's own looks: its own outfit (person 1) and its own background — never the shared ones */
export type ItemLooks = { outfit: WardrobeItem | null; background: WardrobeItem | null; own: boolean };

export default function RunClipList({
  input,
  list,
  selected,
  looks,
  onSelect,
  onRemove,
  onRemoveSelected,
  onMeta,
  onFiles,
}: {
  input: InputSpec;
  list: readonly Staged[];
  selected: ReadonlySet<string>;
  looks: Readonly<Record<string, ItemLooks>>;
  onSelect: (id: string, mods: ClickMods) => void;
  onRemove: (id: string) => void;
  onRemoveSelected: () => void;
  onMeta: (id: string, seconds: number, width: number, height: number) => void;
  onFiles: (files: File[]) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const sum = listSummary(list.map((s) => s.seconds));
  const total = list.reduce((a, s) => a + (s.seconds > 0 ? s.seconds : 0), 0);
  const clips: StagedVideo[] = list.map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url ?? s.preview ?? "",
    duration: s.seconds,
    width: s.width,
    height: s.height,
    remote: !!s.url,
    whole: true, // never Bulk's ingest trim: the sheet trims a long clip itself
    ...(s.busy === "trimming" ? { trim: "trimming" as const } : {}),
  }));
  const overrides: Record<string, WanClipOverride> = {};
  const gridLooks: Record<string, WanClipLook> = {};
  const problems: Record<string, string | null> = {};
  for (const s of list) {
    const ownKeys = Object.keys(s.own).filter((k) => k !== "__outfits");
    if (ownKeys.length) overrides[s.id] = { on: true, notes: "own", extra: "", duration: null };
    const l = looks[s.id];
    if (l && (l.outfit || l.background)) {
      gridLooks[s.id] = { outfit: l.outfit, outfitOwn: true, background: l.background, backgroundOwn: true, miscOwn: false };
    }
    if (s.error) problems[s.id] = s.error;
  }
  const sel = selectionLine(selected.size);
  return (
    <div className="md-f rsh-list" data-field={input.key}>
      <FieldHead
        label={`${cleanLabel(input)}s`}
        required={input.required === true}
        right={
          <span className="rsh-sum">
            <span className="num">{sum.n}</span> {sum.n === 1 ? "clip" : "clips"} · <span className="num">{fmtClock(total)}</span> total
          </span>
        }
        desc={RS_WORDS.listHint}
      />
      <ClipGrid
        clips={clips}
        overrides={overrides}
        looks={gridLooks}
        problems={problems}
        locked={false}
        uploads={{}}
        uploadErrors={{}}
        selected={selected as Set<string>}
        onOpen={(id, _el, mods) => onSelect(id, mods)}
        onRemove={onRemove}
        onMeta={onMeta}
        onRetryTrim={() => {}}
        onAdd={() => fileRef.current?.click()}
        addHint={`mp4 · webm · mov — up to ${LIST_MAX}`}
      />
      {selected.size > 0 && (
        <div className="rsh-selline">
          <span>
            <span className="num">{selected.size}</span> selected
          </span>
          <button type="button" className="st-link" onClick={onRemoveSelected}>
            {sel.remove}
          </button>
          <span className="e">{sel.esc}</span>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        hidden
        accept="video/*"
        multiple
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}
