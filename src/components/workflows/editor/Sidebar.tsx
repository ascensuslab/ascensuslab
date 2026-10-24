"use client";

// The Workflows sidebar (slice U3a, 2026-10-12; design/handoff-agent-2026-10-12/CHANGES.md §8.2, the prototypes
// Workflows.dc.html — the Workflows tab — and H-Workflows-Nodes.dc.html — the Nodes tab). 260 px on --m-glass + blur 30,
// a right hairline, padding 12 / 10, scrolls inside with no bar; hidden from the toolbar's toggle.
//   tabs       Workflows | Nodes (30 px, the --m-sel track)
//   Workflows  a REAL search (filters by name) + New (30 × 30 --m-btn: today's New menu — Blank · From a model ·
//              Import — on the popup glass); Yours, then System (the lock); a row = the name (600 when open) + the
//              meta line: the chain ("Gemini × 2 → Wan 3.0") and the price per output ("≈ $0.77 a clip"), the presets
//              nested (28 px, the sliders icon, "open" on the open one, a "…" menu: Rename · Delete — open point 9);
//              the footer note
//   Nodes      the search, the groups and rows of §8.2's table (the socket glyph, the name, the paid price from the real
//              catalog, the description), the legend, the footer note; a click adds the node below the graph, a drag
//              drops it on the board (dataTransfer "application/x-hw-node")
// Every string is §8.2's.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AnchoredPop from "./AnchoredPop";
import ModelPicker from "@/components/models/ModelPicker";
import { pickerLead } from "@/components/playground/catalogView";
import { useModelFavourites } from "@/components/playground/useFavourites";
import type { PickerKind } from "@/components/models/modelsView";
import type { CatalogEntry } from "@/lib/models/types";
import { getWorkflow, type LibraryAnswer, type LibraryCard, type PresetCard } from "@/lib/workflows/client";
import type { RunEstimate } from "@/lib/workflows/types";
import { WORDS, fromModelSub, type Names } from "@/components/workflows/libraryView";
import { LEGEND, NODE_LIBRARY, TYPE_COLOR, WF_WORDS, chainLine, filterLibrary, nodePrice, outputNoun, perOutput, type LibItem } from "./screenView";

export const NODE_DRAG = "application/x-hw-node";

export type SideTab = "wf" | "nodes";

function SearchIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M15.5 15.5L20 20" />
    </svg>
  );
}
export function LockIcon({ size = 10, stroke = 2.4 }: { size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinejoin="round" aria-hidden>
      <path d="M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
    </svg>
  );
}
function SlidersIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M5 7h8 M17 7h2 M5 17h2 M11 17h8 M15 5v4 M9 15v4" />
    </svg>
  );
}

/** a card's presets: by the workflow's id, else its system ref */
export const presetsOf = (card: Pick<LibraryCard, "ref" | "id" | "slug">, presets: readonly PresetCard[]): PresetCard[] =>
  presets.filter((p) => (card.id ? p.workflowId === card.id || p.workflow === card.id : p.workflow === card.ref || (!!card.slug && p.workflow === card.slug)));

/** the price per output of each row: the workflow's own estimate (GET /api/workflows/<ref>, the client cache), read once */
export function useRowEstimates(cards: readonly LibraryCard[]): Record<string, RunEstimate | null> {
  const [est, setEst] = useState<Record<string, RunEstimate | null>>({});
  const refs = cards.map((c) => c.ref).join("|");
  useEffect(() => {
    let alive = true;
    for (const c of cards) {
      void getWorkflow(c.ref)
        .then((a) => alive && setEst((m) => (m[c.ref] === a.estimate ? m : { ...m, [c.ref]: a.estimate })))
        .catch(() => alive && setEst((m) => ({ ...m, [c.ref]: null })));
    }
    return () => {
      alive = false;
    };
    // the cards' refs decide (a new list object with the same rows reads nothing again)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refs]);
  return est;
}

function PresetRow({
  p,
  open,
  onOpen,
  onRename,
  onDelete,
}: {
  p: PresetCard;
  open: boolean;
  onOpen: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  if (edit !== null)
    return (
      <div className="hw-preset on">
        <SlidersIcon />
        <input
          className="hw-rename"
          autoFocus
          value={edit}
          maxLength={80}
          aria-label={WF_WORDS.rename}
          onChange={(e) => setEdit(e.target.value)}
          onBlur={() => {
            if (edit.trim() && edit.trim() !== p.name) onRename(edit.trim());
            setEdit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEdit(null);
          }}
        />
      </div>
    );
  return (
    <div className={`hw-preset${open ? " on" : ""}${menu ? " menu" : ""}`} title={WF_WORDS.presetRowTip} role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()}>
      <SlidersIcon />
      <span className="nm">{p.name}</span>
      {open && <span className="tag">{WF_WORDS.openTag}</span>}
      <button
        ref={more}
        type="button"
        className="more"
        aria-label={`${p.name} …`}
        aria-haspopup="menu"
        aria-expanded={menu}
        onClick={(e) => {
          e.stopPropagation();
          setMenu(!menu);
        }}
      >
        …
      </button>
      <AnchoredPop anchor={more} open={menu} onClose={() => setMenu(false)} align="right">
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            setMenu(false);
            setEdit(p.name);
          }}
        >
          {WF_WORDS.rename}
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            setMenu(false);
            onDelete();
          }}
        >
          {WF_WORDS.delete}
        </button>
      </AnchoredPop>
    </div>
  );
}

function NewButton({ curated, all, onBlank, onModel, onImport }: { curated: readonly CatalogEntry[]; all: readonly CatalogEntry[] | null; onBlank: () => void; onModel: (id: string) => void; onImport: (f: File) => void }) {
  const [mode, setMode] = useState<"menu" | "model" | null>(null);
  const [kind, setKind] = useState<PickerKind>("all");
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} type="button" className="hw-new" title={WF_WORDS.newTip} aria-label={WF_WORDS.newTip} aria-haspopup="menu" aria-expanded={mode !== null} onClick={() => setMode(mode ? null : "menu")}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14 M5 12h14" />
        </svg>
      </button>
      <AnchoredPop anchor={btn} open={mode === "menu"} onClose={() => setMode(null)} className="hw-newmenu">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMode(null);
            onBlank();
          }}
        >
          <b>{WORDS.blank}</b>
          <span>{WORDS.blankSub}</span>
        </button>
        <button type="button" role="menuitem" onClick={() => setMode("model")}>
          <b>{WORDS.fromModel}</b>
          <span>{fromModelSub(all?.length ?? null)}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMode(null);
            fileRef.current?.click();
          }}
        >
          <b>{WORDS.importIt}</b>
          <span>{WORDS.importSub}</span>
        </button>
      </AnchoredPop>
      <AnchoredPop anchor={btn} open={mode === "model"} onClose={() => setMode(null)} className="hw-mpick" role="dialog" label={WORDS.fromModel}>
        <ModelPicker
          curated={curated}
          all={all}
          picked={null}
          kind={kind}
          onKind={setKind}
          q={q}
          onQ={setQ}
          showAll={showAll}
          onShowAll={setShowAll}
          onPick={(id) => {
            setMode(null);
            onModel(id);
          }}
        />
      </AnchoredPop>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onImport(f);
        }}
      />
    </>
  );
}

function Glyph({ item }: { item: LibItem }) {
  return (
    <span className="hw-glyph" aria-hidden>
      {item.ins.slice(0, 2).map((t, i) => (
        <span key={i} className="i" style={{ background: TYPE_COLOR[t] }} />
      ))}
      <span className="o" style={{ background: TYPE_COLOR[item.out] }} />
    </span>
  );
}

export default function Sidebar({
  tab,
  setTab,
  lib,
  openRef,
  presetId,
  names,
  catalog,
  llmCallUsd,
  onOpen,
  onOpenPreset,
  onRenamePreset,
  onDeletePreset,
  onAdd,
  newMenu,
}: {
  tab: SideTab;
  setTab: (t: SideTab) => void;
  lib: LibraryAnswer | null;
  /** the open workflow (a card's ref or id) */
  openRef: string | null;
  presetId: string | null;
  names: Names;
  catalog: { all: readonly CatalogEntry[] | null; curated: readonly CatalogEntry[] };
  llmCallUsd: number | null;
  onOpen: (card: LibraryCard) => void;
  onOpenPreset: (card: LibraryCard, p: PresetCard) => void;
  onRenamePreset: (p: PresetCard, name: string) => void;
  onDeletePreset: (p: PresetCard) => void;
  onAdd: (item: LibItem) => void;
  newMenu: { onBlank: () => void; onModel: (id: string) => void; onImport: (f: File) => void };
}) {
  const [q, setQ] = useState("");
  const [nq, setNq] = useState("");
  // AR4 (2026-10-24): "New from a model" lists the user's favourites first, then the important set, then the curated
  const fav = useModelFavourites();
  const lead = useMemo(() => pickerLead(catalog.curated, catalog.all, fav.ids), [catalog.curated, catalog.all, fav.ids]);
  const yours = useMemo(() => lib?.workflows ?? [], [lib]);
  const system = useMemo(() => lib?.builtins ?? [], [lib]);
  const est = useRowEstimates(useMemo(() => [...yours, ...system], [yours, system]));
  const match = (c: LibraryCard) => !q.trim() || q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => c.name.toLowerCase().includes(w));
  const isOpen = (c: LibraryCard) => !!openRef && (c.ref === openRef || c.id === openRef);

  const row = (c: LibraryCard): ReactNode => {
    const chain = chainLine(c.steps, names);
    const per = perOutput(est[c.ref], c.steps, outputNoun(c as never, names));
    const presets = presetsOf(c, lib?.presets ?? []);
    const open = isOpen(c);
    return (
      <div key={c.ref} className="hw-wfgroup">
        <div className={`hw-wfrow${open ? " on" : ""}`} role="button" tabIndex={0} onClick={() => onOpen(c)} onKeyDown={(e) => e.key === "Enter" && onOpen(c)}>
          <span className="nm">{c.name}</span>
          <span className="meta">
            <span className="ch">{chain}</span>
            {per && <span className="pr">{per}</span>}
          </span>
        </div>
        {presets.map((p) => (
          <PresetRow key={p.id} p={p} open={open && presetId === p.id} onOpen={() => onOpenPreset(c, p)} onRename={(n) => onRenamePreset(p, n)} onDelete={() => onDeletePreset(p)} />
        ))}
      </div>
    );
  };

  const groups = filterLibrary(nq);
  return (
    <aside className="hw-side" data-flush="1" aria-label="Library">
      <div className="hw-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "wf"} className={tab === "wf" ? "on" : ""} onClick={() => setTab("wf")}>
          {WF_WORDS.tabWorkflows}
        </button>
        <button type="button" role="tab" aria-selected={tab === "nodes"} className={tab === "nodes" ? "on" : ""} onClick={() => setTab("nodes")}>
          {WF_WORDS.tabNodes}
        </button>
      </div>
      {tab === "wf" ? (
        <>
          <div className="hw-searchrow">
            <label className="hw-search">
              <SearchIcon />
              <input value={q} placeholder={WF_WORDS.searchWorkflows} aria-label={WF_WORDS.searchWorkflows} onChange={(e) => setQ(e.target.value)} />
            </label>
            <NewButton curated={lead} all={catalog.all} {...newMenu} />
          </div>
          <span className="hw-sec">{WF_WORDS.yours}</span>
          {yours.filter(match).map(row)}
          <span className="hw-sec sys">
            {WF_WORDS.system}
            <LockIcon />
          </span>
          {system.filter(match).map(row)}
          <span className="hw-fill" />
          <span className="hw-foot">{WF_WORDS.footWorkflows}</span>
        </>
      ) : (
        <>
          <label className="hw-search nodes">
            <SearchIcon />
            <input value={nq} placeholder={WF_WORDS.searchNodes} aria-label={WF_WORDS.searchNodes} onChange={(e) => setNq(e.target.value)} />
          </label>
          {groups.map((g) => (
            <div key={g.label} className="hw-ngroup">
              <span className="hw-glabel">{g.label}</span>
              {g.items.map((it) => {
                const price = nodePrice(it, { catalog: catalog.all, llmCallUsd });
                return (
                  <div
                    key={it.id}
                    className="hw-nrow"
                    title={WF_WORDS.nodeRowTip}
                    role="button"
                    tabIndex={0}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(NODE_DRAG, it.id);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => onAdd(it)}
                    onKeyDown={(e) => e.key === "Enter" && onAdd(it)}
                  >
                    <Glyph item={it} />
                    <span className="tx">
                      <span className="l1">
                        <span className="nm">{it.name}</span>
                        {price && <span className="pr">{price}</span>}
                      </span>
                      <span className="ds">{it.desc}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
          <div className="hw-legend">
            {LEGEND.map((t) => (
              <span key={t.t}>
                <span className="d" style={{ background: TYPE_COLOR[t.t] }} />
                {t.label}
              </span>
            ))}
          </div>
          <span className="hw-fill" />
          <span className="hw-foot">{WF_WORDS.footNodes}</span>
        </>
      )}
    </aside>
  );
}

export { NODE_LIBRARY };
