"use client";

// Trending · Done by (2026-09-30, Daniel + Adam's UI): which models a trend is assigned to and which have done
// it. The panel shows both lists (DoneByRows): **Assigned** — `models`, outline chips, read-only (Adam
// assigns; empty = "any model") — and **Done by** — `models_done`, filled chips; a click on one undoes it,
// "+ model" lists every model not done yet (the assigned ones first) and a pick adds it. ModelPicker is the
// shared Popover: "add" = one click adds one model; "pick" = tick several, Save → one change (the foot's
// "Done by…", the multi-select's "Done by n…"). Every change is one PATCH of the whole list (useTrending).

import { useState, type CSSProperties } from "react";
import { Popover, PopoverHeader } from "@/components/ui/Popover";
import type { TrendingItem } from "@/lib/trending/types";

/** Every model name worth offering: the agency's list (/meta), then any name the items carry that it lacks. */
export function modelNames(meta: string[], ...lists: string[][]): string[] {
  const out = [...meta];
  for (const l of lists) for (const n of l) if (!out.includes(n)) out.push(n);
  return out;
}

export function ModelPicker({
  open,
  onClose,
  mode,
  names,
  initial = [],
  title,
  style,
  onAdd,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  /** "add": a click adds that model and closes · "pick": tick several, Save */
  mode: "add" | "pick";
  names: string[];
  initial?: string[];
  title: string;
  style?: CSSProperties;
  onAdd?: (name: string) => void;
  onSave?: (names: string[]) => void;
}) {
  const [ticked, setTicked] = useState<string[]>(initial);
  if (!open) return null;
  return (
    <Popover open={open} onClose={onClose} style={{ minWidth: 200, maxHeight: 340, overflowY: "auto", ...style }}>
      <div className="st-tr-mpick" data-mode={mode}>
        <PopoverHeader>
          <span className="t">{title}</span>
        </PopoverHeader>
        {names.length === 0 && <div className="st-tr-popnote">No other model to add.</div>}
        {names.map((n) =>
          mode === "add" ? (
            <button
              key={n}
              type="button"
              className="row"
              onClick={() => {
                onClose();
                onAdd?.(n);
              }}
            >
              {n}
            </button>
          ) : (
            <button
              key={n}
              type="button"
              role="checkbox"
              aria-checked={ticked.includes(n)}
              className={`row st-check${ticked.includes(n) ? " on" : ""}`}
              onClick={() => setTicked((t) => (t.includes(n) ? t.filter((x) => x !== n) : [...t, n]))}
            >
              <i />
              {n}
            </button>
          ),
        )}
        {mode === "pick" && (
          <div className="ft">
            <span className="n">{ticked.length} ticked</span>
            <button
              type="button"
              className="st-btn primary"
              onClick={() => {
                onClose();
                onSave?.(names.filter((n) => ticked.includes(n)));
              }}
            >
              Save
            </button>
          </div>
        )}
      </div>
    </Popover>
  );
}

/** the panel's two rows: Assigned (read-only) and Done by (toggles + "+ model") */
export function DoneByRows({ item, allModels, onSave }: { item: TrendingItem; allModels: string[]; onSave: (names: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const done = item.models_done;
  // not done yet: the assigned ones first, then the rest of the agency's models
  const addable = modelNames(item.models, allModels).filter((n) => !done.includes(n));
  return (
    <div className="st-tr-models">
      <div className="row" data-row="assigned">
        <span className="k">Assigned</span>
        <span className="v">
          {item.models.length ? (
            item.models.map((m) => (
              <span key={m} className={`st-tr-mchip out${done.includes(m) ? " did" : ""}`} title={done.includes(m) ? `${m} — done` : `${m} — assigned, not done yet`}>
                {m}
              </span>
            ))
          ) : (
            <span className="any">any model</span>
          )}
        </span>
      </div>
      <div className="row" data-row="done">
        <span className="k">Done by</span>
        <span className="v">
          {done.map((m) => (
            <button key={m} type="button" className="st-tr-mchip on" title={`done by ${m} — click to undo`} onClick={() => onSave(done.filter((x) => x !== m))}>
              {m}
            </button>
          ))}
          {done.length === 0 && <span className="any">nobody yet</span>}
          <span className="st-tr-fwrap">
            <button type="button" className="st-tr-mchip add" aria-haspopup="listbox" aria-expanded={adding} onMouseDown={(e) => e.stopPropagation()} onClick={() => setAdding((o) => !o)}>
              + model
            </button>
            <ModelPicker
              key={adding ? "open" : "shut"}
              open={adding}
              onClose={() => setAdding(false)}
              mode="add"
              names={addable}
              title="Done by…"
              onAdd={(n) => onSave([...done, n])}
            />
          </span>
        </span>
      </div>
    </div>
  );
}
