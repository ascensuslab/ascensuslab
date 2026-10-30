"use client";

// "+ Add a node" (slice U4, 2026-10-07 — the handoff's editor "New": the palette Input · LLM · Script · Model · GPU ·
// Template · Measure · Character · Workflow · Output, each with one line (Script's from the node listing — RAW, slice S4a),
// + "or start from a system workflow"; v2 2g "New") and the
// TYPE-AWARE search (v3 3c "Drag from a port": a wire dropped in empty space opens "Add a node that takes [video] from
// step 1 · clip" — the nodes, models and workflows that take what the port gives, ↑ ↓ pick, ⏎ adds it wired, esc drops
// the wire; "/" opens the same search unfiltered). The rows' words: "Model · BytePlus Video Upscaler" · "video → video ·
// BytePlus" · "$0.003 / s"; a workflow "Workflow · Upscale · BytePlus" · "built-in · measure → upscale". A free node (an
// input, a helper, a script) carries no price (FR, 2026-10-07 — Daniel: "if it's free just don't display").
// Presentational: the candidates come in (searchRows, pure), a pick goes out.

import { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogEntry } from "@/lib/models/types";
import type { InputType } from "@/lib/workflows/types";
import type { LibraryCard } from "@/lib/workflows/client";
import { lowestPrice, vendorName } from "@/components/models/modelsView";
import { carryWords, fieldCarry, kindWord, type Carry, type FieldLike } from "./graph";

export const PALETTE: { kind: string; name: string; line: string }[] = [
  { kind: "input", name: "Input", line: "a declared input, typed" },
  { kind: "llm", name: "LLM", line: "one chat call · its fields are the request" },
  { kind: "script", name: "Script", line: "a JavaScript function, inputs → outputs" },
  { kind: "model", name: "Model", line: "any of the 413" },
  { kind: "gpu", name: "GPU", line: "Qwen 2.1 on our GPU" },
  { kind: "template", name: "Template", line: "text with {{blanks}}" },
  { kind: "measure", name: "Measure", line: "a clip’s length, size, fps" },
  { kind: "character", name: "Character", line: "a saved character’s pictures" },
  { kind: "workflow", name: "Workflow", line: "a system workflow or yours, as a group" },
  { kind: "output", name: "Output", line: "the run’s result" },
];
export const INPUT_CHOICES: { label: string; type: InputType; item?: InputType }[] = [
  { label: "video", type: "video" },
  { label: "image", type: "image" },
  { label: "audio", type: "audio" },
  { label: "text", type: "text" },
  { label: "number", type: "number" },
  { label: "switch", type: "boolean" },
  { label: "choice", type: "select" },
  { label: "character", type: "character" },
  { label: "character list", type: "list", item: "character" },
  { label: "image list", type: "list", item: "image" },
  { label: "video list", type: "list", item: "video" },
  { label: "JSON", type: "json" },
];

export type PaletteChoice =
  | { kind: "input"; type: InputType; item?: InputType }
  | { kind: "workflow"; workflow: string }
  | { kind: "llm" | "script" | "model" | "gpu" | "template" | "measure" | "character" | "output" }
  | { kind: "duplicate"; workflow: string };

/** the node listing's description as one line: its first clause ("A JavaScript function, (inputs) => outputs, written in
 *  the open: …" → "a JavaScript function, (inputs) => outputs, written in the open") */
export function oneLine(description: string | undefined): string | null {
  const t = (description ?? "").split(/[:.]\s/)[0].trim().replace(/[:.]$/, "");
  if (!t) return null;
  const line = t.length > 80 ? `${t.slice(0, 79)}…` : t;
  return line.charAt(0).toLowerCase() + line.slice(1);
}

export function Palette({
  builtins,
  mine,
  modelCount,
  onPick,
  onClose,
  canDuplicate,
  lines = {},
}: {
  builtins: readonly LibraryCard[];
  mine: readonly LibraryCard[];
  modelCount: number | null;
  onPick: (c: PaletteChoice) => void;
  onClose: () => void;
  canDuplicate: boolean;
  /** a kind's one line from the node listing (Script's), over the built-in words */
  lines?: Readonly<Record<string, string>>;
}) {
  const [sub, setSub] = useState<null | "input" | "workflow">(null);
  return (
    <div className="we-pal" role="dialog" aria-label="Add a node" onPointerDown={(e) => e.stopPropagation()}>
      <div className="we-pal-h">
        <b>Add a node</b>
        <span className="sp" />
        <button type="button" className="st-x plain" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <span className="we-pal-sub">Start with an input, or with the step that does the work. Every node has typed ports.</span>
      <div className="we-pal-grid">
        {PALETTE.map((p) => (
          <button
            key={p.kind}
            type="button"
            className={`we-tile${sub === p.kind ? " on" : ""}`}
            onClick={() => {
              if (p.kind === "input" || p.kind === "workflow") setSub(sub === p.kind ? null : p.kind);
              else onPick({ kind: p.kind } as PaletteChoice);
            }}
          >
            <b>{p.name}</b>
            <span>{p.kind === "model" && modelCount ? `any of the ${modelCount.toLocaleString("en-US")}` : (lines[p.kind] ?? p.line)}</span>
          </button>
        ))}
      </div>
      {sub === "input" && (
        <div className="we-pal-sub2">
          <span className="lab">input ·</span>
          {INPUT_CHOICES.map((c) => (
            <button key={c.label} type="button" className="we-chip" onClick={() => onPick({ kind: "input", type: c.type, item: c.item })}>
              {c.label}
            </button>
          ))}
        </div>
      )}
      {sub === "workflow" && (
        <div className="we-pal-sub2">
          <span className="lab">as one step ·</span>
          {[...builtins, ...mine].map((c) => (
            <button key={c.ref} type="button" className="we-chip" onClick={() => onPick({ kind: "workflow", workflow: c.ref })}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      {canDuplicate && builtins.length > 0 && (
        <div className="we-pal-foot">
          <span className="lab">or start from a system workflow</span>
          {builtins.map((c) => (
            <button key={c.ref} type="button" className="we-chip" onClick={() => onPick({ kind: "duplicate", workflow: c.ref })}>
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── the type-aware search ────────────────────────────────────────────────────────────────────────────────────────
export type SearchRow = {
  id: string;
  group: string;
  kind: string;
  name: string | null;
  sub: string;
  price: string;
  /** what to make */
  make: { kind: string; model?: string; workflow?: string; type?: InputType; item?: InputType };
};

/** a model's two sides ("image-to-video" → image, video; "reference-to-video" → reference, video); a tool (an upscaler, a
 *  clean-up) or a video-* task takes its own kind */
const sides = (e: Pick<CatalogEntry, "task" | "kind">): [string, string] => {
  const t = e.task.toLowerCase();
  const m = /^([a-z]+)-to-([a-z0-9]+)/.exec(t);
  if (m) return [m[1], m[2]];
  if (t === "tools") return [e.kind, e.kind];
  if (t.startsWith("video-")) return ["video", e.kind];
  return ["", e.kind];
};
const mediaOf = (c: Carry): string | null => (c.t === "media" || c.t === "mediaList" ? c.media : c.t === "text" || (c.t === "select" && !c.nums) ? "text" : null);

/** the candidates for a wire that GIVES `give` (a link from an out-port), NEEDS `need` (from an in-port), or neither (/) */
export function searchRows(opts: {
  give?: Carry | null;
  need?: FieldLike | null;
  models: readonly CatalogEntry[];
  builtins: readonly LibraryCard[];
  mine: readonly LibraryCard[];
  defaultLlmName: string;
}): SearchRow[] {
  const rows: SearchRow[] = [];
  const give = opts.give ?? null;
  const need = opts.need ? fieldCarry(opts.need) : null;
  const gm = give ? mediaOf(give) : null;
  const nm = need ? mediaOf(need) : null;
  const any = !give && !need;
  const add = (r: Omit<SearchRow, "id">) => rows.push({ ...r, id: `${r.group}|${r.kind}|${r.make.model ?? r.make.workflow ?? r.make.type ?? ""}|${rows.length}` });
  // nodes
  if (need) {
    const t = need.t === "media" ? need.media : need.t === "mediaList" ? need.media : need.t === "entity" ? need.name : need.t === "boolean" ? "boolean" : need.t === "number" ? "number" : need.t === "select" ? "select" : need.t === "text" ? "text" : "json";
    const type = (["image", "video", "audio", "file", "character", "outfit", "background", "boolean", "number", "select", "text", "json"].includes(t) ? t : "json") as InputType;
    add({ group: "Nodes", kind: "input", name: carryWords(need).replace(/^an? /, ""), sub: "a declared input — the Run sheet asks for it", price: "", make: { kind: "input", type, ...(need.t === "mediaList" ? { type: "list" as InputType, item: need.media as InputType } : {}) } });
  }
  const llmTakes = !give || give.t === "text" || give.t === "media" || give.t === "mediaList" || give.t === "select";
  if (any || (give && llmTakes) || (need && (need.t === "text" || need.t === "any"))) add({ group: "Nodes", kind: "llm", name: opts.defaultLlmName, sub: "reads text · pictures · video · audio", price: "≈ $0.01 · your key", make: { kind: "llm" } });
  if (any || (give && give.t === "media" && give.media === "video") || (need && need.t === "number")) add({ group: "Nodes", kind: "measure", name: null, sub: "video → seconds · size · fps", price: "", make: { kind: "measure" } });
  // a script takes and gives anything it declares (its ports are added after it is made)
  add({ group: "Nodes", kind: "script", name: null, sub: "a JavaScript function · declare its inputs and outputs", price: "", make: { kind: "script" } });
  if (any || (give && (give.t === "text" || give.t === "any" || give.t === "job" || give.t === "select")) || (need && (need.t === "text" || need.t === "any" || need.t === "job"))) add({ group: "Nodes", kind: "template", name: null, sub: "text with {{blanks}}", price: "", make: { kind: "template" } });
  if (any || (give && give.t === "entity" && give.name === "character") || (need && ((need.t === "media" && need.media === "image") || need.t === "job"))) add({ group: "Nodes", kind: "character", name: null, sub: "a saved character’s pictures", price: "", make: { kind: "character" } });
  if (any || (give && ((give.t === "media" && give.media === "image") || (give.t === "entity" && give.name === "character"))) || (need && need.t === "mediaList" && need.media === "image")) add({ group: "Nodes", kind: "gpu", name: "Qwen 2.1", sub: "your GPU · photo + character → pictures", price: "≈ $0.064 / picture · your key", make: { kind: "gpu" } });
  if (any || give) add({ group: "Nodes", kind: "output", name: null, sub: "the run’s result", price: "", make: { kind: "output" } });
  // models
  for (const e of opts.models) {
    const [i, o] = sides(e);
    const takes = any || (gm && (i === gm || (i === "reference" && (gm === "image" || gm === "video")))) || (nm && (o === nm || e.kind === nm) && nm !== "text");
    if (!takes) continue;
    add({ group: gm ? `Takes ${carryWords(give!)}` : "Models", kind: "model", name: e.name, sub: [i && o ? `${i} → ${o}` : e.task, vendorName(e.vendor)].filter(Boolean).join(" · "), price: lowestPrice(e), make: { kind: "model", model: e.id } });
  }
  // workflows as a step
  for (const c of [...opts.builtins, ...opts.mine]) {
    const first = c.inputs[0];
    const takes = any || (gm && first && first.type === gm) || (nm && c.outputs.some((o) => (o.type ?? o.key) === nm));
    if (!takes) continue;
    add({ group: "Also as one step", kind: "workflow", name: c.name, sub: `${c.readOnly ? "system" : "yours"} · ${c.steps.map((s) => s.kind).join(" → ")}`, price: "", make: { kind: "workflow", workflow: c.ref } });
  }
  return rows;
}

export function matchRow(r: SearchRow, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return `${kindWord(r.kind)} ${r.name ?? ""} ${r.sub}`.toLowerCase().includes(t);
}

export function TypeSearch({
  at,
  head,
  rows,
  foot,
  onPick,
  onClose,
}: {
  at: { x: number; y: number };
  /** "Add a node that takes [video] from step 1 · clip" / "… that gives [video] to step 3 · clip" */
  head: { verb: "takes" | "gives"; type: string; where: string } | null;
  rows: readonly SearchRow[];
  foot: string | null;
  onPick: (r: SearchRow) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [on, setOn] = useState(0);
  const inRef = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => rows.filter((r) => matchRow(r, q)).slice(0, 60), [rows, q]);
  const heads = useMemo(() => shown.map((r, i) => (i === 0 || shown[i - 1].group !== r.group ? r.group : null)), [shown]);
  const total = rows.length;
  useEffect(() => {
    inRef.current?.focus();
  }, []);
  const pick = (i: number) => {
    const r = shown[i];
    if (r) onPick(r);
  };
  return (
    <div className="we-search" style={{ left: at.x, top: at.y }} role="dialog" aria-label="Add a node" onPointerDown={(e) => e.stopPropagation()}>
      {head && (
        <span className="we-search-h">
          Add a node that {head.verb} <span className="ty">{head.type}</span> {head.verb === "takes" ? "from" : "to"} {head.where}
        </span>
      )}
      <label className="we-search-in">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" />
        </svg>
        <input
          ref={inRef}
          value={q}
          placeholder="Search nodes and models"
          aria-label="Search nodes and models"
          onChange={(e) => {
            setQ(e.target.value);
            setOn(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOn((i) => Math.min(shown.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setOn((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(on);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
        />
        <span className="n">
          {shown.length} of {total}
        </span>
      </label>
      <div className="we-search-list">
        {shown.map((r, i) => {
          const g = heads[i];
          return (
            <div key={r.id} style={{ display: "contents" }}>
              {g && <span className="we-search-g">{g}</span>}
              <button type="button" className={`we-srow${i === on ? " on" : ""}`} onMouseEnter={() => setOn(i)} onClick={() => pick(i)}>
                <span className="tx">
                  <span className="nm">
                    <b>{kindWord(r.kind)}</b>
                    {r.name && <i> · {r.name}</i>}
                  </span>
                  <span className="sb">{r.sub}</span>
                </span>
                {r.price && <span className="pr">{r.price}</span>}
              </button>
            </div>
          );
        })}
        {!shown.length && <span className="we-none">Nothing matches “{q.trim()}”</span>}
      </div>
      {foot && <span className="we-search-foot">{foot}</span>}
    </div>
  );
}
