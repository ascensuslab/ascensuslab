"use client";

// The inspector (slice U4, 2026-10-07 — the handoff: the rail 360, --raised, "B's card"; v2 2g + v4 4b; RAW, slice S4a
// 2026-10-07 — docs/WORKFLOWS_RAW.md; Daniel: "the point of this is to be able to see the exact prompt that goes into every
// LLM"; "a node would also need to accept some sort of script… the agent can also change the script"). Head: the disc ·
// kind · model · the cost line; the step's Title (its own name — "Who is who", "Build the who-message"). Notes: "runs
// when · Analyze the clip with Gemini is on" (the gating input's label), "waits for · steps 1 · 2", "feeds · steps 3 · 4".
// Sections:
//   Takes   each wired port: "from · Notes" / "from · step 1 · clip" ▾ (a picker of the sources whose type it takes, "a
//           value", "nothing"); a port the model dropped: "gone · was from Clip"; a port nothing gives: "! nothing gives a video"
//   Model   an LLM: the curated LLMs "name · reads text · pictures · video · audio · $0.75 / M ✓" + "price per M tokens in ·
//           app"; a Model node: the Models page's picker ("Search 413 models")
//   The request (an LLM — its fields ARE the request): System (the text, {{key}} chips) · User (the text; its FromChip when
//           wired; "User · from step 3 · parts" when a script builds the message) · Response format (the request field as
//           sent, JSON) · Temperature (0–2, 0.7 when unset) · Reasoning · Max tokens · Seed · Advanced: the cost on the paid row
//   Code + Ports (a Script): the function in a mono field (Tab = two spaces; the validator's syntax words under it) and the
//           declared Inputs · Outputs (key · type · optional · ×) — the board's ports follow them as they change
//   Fields  the unwired ports as the Models form (FieldRow) — "The model’s own fields" on a Model node
//   Gives   name · type
// Under the card, while a run of this workflow is on the board: an LLM's **Request** (what went in, as sent) and
// **Response** (what came out, raw); a Script's **Inputs** / **Outputs** (JSON) — CallBlocks.tsx, the run view's own look.
// An input's card: Type · Label · Required · "Run sheet · shows it as “Angle”". The Output node: each output ← its source.
// A problem on the node: its line ("Nothing before it gives a video.") + its ways out. "Delete this node". A system
// workflow is edited like any other (its first save makes the user's copy — useEditorState).

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from "react";
import type { CatalogEntry, FieldSpec } from "@/lib/models/types";
import { KEY_RE, OUTPUT_TYPES, type InputSpec, type InputType, type OutputType, type StepSpec, type StepView } from "@/lib/workflows/types";
import FieldRow from "@/components/models/FieldRow";
import ModelPicker from "@/components/models/ModelPicker";
import { AdvancedFold } from "@/components/models/SchemaForm";
import { inputsOf, valuesFrom, type FieldValue, type PickerKind } from "@/components/models/modelsView";
import { uploadFile } from "@/lib/uploadClient";
import { toast } from "@/components/ui/feedback";
import { CallFold, CallRequest, CallResponse, JsonBlock } from "@/components/runs/CallBlocks";
import { callView, scriptIo } from "@/components/runs/callView";
import { useStepInputs } from "@/components/runs/useRunData";
import {
  OUT_ID,
  SCRIPT_OWN_KEYS,
  SELECTORS,
  blanksOf,
  connect as gConnect,
  disconnect as gDisconnect,
  editScriptPorts,
  fieldTypeWord,
  feeds,
  fromWords,
  inputCarry,
  inputTypeWord,
  outputCarry,
  outputTypeWord,
  parseNodeId,
  perM,
  readScriptPorts,
  readsWords,
  selectorValue,
  sourceWords,
  stId,
  stepsList,
  waitsFor,
  whenWords,
  wireTakes,
  type EditorProblem,
  type FieldLike,
  type InPort,
  type ProblemAct,
  type ScriptPortSpec,
  type ScriptPorts,
  type Wire,
} from "./graph";
import { INPUT_CHOICES } from "./AddNodePalette";
import type { EditorState, NodeView } from "./useEditorState";

function Lock() {
  return (
    <span className="lock" title="Read only">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
    </span>
  );
}

function Chev() {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** "$0.0612 / s · your key" → the price bold + the rest small */
function CostLine({ rate }: { rate: string | null }) {
  if (!rate) return null;
  const [first, ...rest] = rate.split(" · ");
  return (
    <span className="we-cost">
      <b>{first}</b>
      {rest.length > 0 && <span>· {rest.join(" · ")}</span>}
    </span>
  );
}

/** a FieldLike as a full FieldSpec (the Models form's row) */
const spec = (f: FieldLike): FieldSpec => ({ ...f, label: f.label || f.name, description: f.description ?? "", required: !!f.required }) as FieldSpec;
const unwrap = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) && "$literal" in (v as object) ? (v as { $literal: unknown }).$literal : v);

/** the sources a port may take: every input and every step's output whose type the port takes (never itself, never a
 *  step that already reads this one — a loop) */
function useSources(st: EditorState, nodeId: string, field: FieldLike | null, anyType = false) {
  return useMemo(() => {
    const out: { node: string; port: string; label: string; type: string; mode: "whole" | "append" }[] = [];
    const me = parseNodeId(nodeId);
    for (const i of st.def.inputs) {
      const m = !field || anyType ? "whole" : wireTakes(field, inputCarry(i));
      if (m) out.push({ node: `in:${i.key}`, port: i.key, label: i.label ?? i.key, type: inputTypeWord(i), mode: m });
    }
    const downstream = new Set<string>();
    if (me.role === "step") {
      // the steps that read this one, directly or not
      let grew = true;
      downstream.add(me.key);
      while (grew) {
        grew = false;
        for (const w of st.graph.wires) {
          const a = parseNodeId(w.from.node);
          const b = parseNodeId(w.to.node);
          if (a.role === "step" && b.role === "step" && downstream.has(a.key) && !downstream.has(b.key)) {
            downstream.add(b.key);
            grew = true;
          }
        }
      }
    }
    st.def.steps.forEach((s, k) => {
      if (downstream.has(s.key)) return;
      for (const o of st.shapeOf(s.key)?.outputs ?? []) {
        if (o.key === "*") continue;
        const m = !field || anyType ? "whole" : wireTakes(field, outputCarry(o.type));
        if (m) out.push({ node: stId(s.key), port: o.key, label: `step ${k + 1} · ${o.key}`, type: outputTypeWord(o.type), mode: m });
      }
    });
    return out;
  }, [st, nodeId, field, anyType]);
}

/** "from · Notes ▾": the picker of the sources (or a value / nothing) */
function FromChip({
  st,
  nodeId,
  port,
  field,
  wire,
  readOnly,
  nothing,
  anyType,
}: {
  st: EditorState;
  nodeId: string;
  port: string;
  field: FieldLike | null;
  wire: Wire | null;
  readOnly: boolean;
  nothing?: string | null;
  anyType?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const sources = useSources(st, nodeId, field, anyType);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const pick = (s: (typeof sources)[number]) => {
    setOpen(false);
    st.actions.commit((d) => {
      const base = wire ? gDisconnect(d, wire) : d;
      return gConnect(base, { node: s.node, port: s.port }, { node: nodeId, port }, wire && wire.to.at.length ? "append" : s.mode);
    });
  };
  const label = wire ? fromWords(st.def, wire.from) : null;
  return (
    <span ref={ref} style={{ position: "relative", display: "inline-flex", maxWidth: "100%" }}>
      {nothing && !wire ? (
        <button type="button" className="we-from nothing" disabled={readOnly} onClick={() => setOpen(!open)}>
          <span className="b">!</span>
          {nothing}
        </button>
      ) : (
        <button type="button" className="we-from" disabled={readOnly} onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="f">from{label ? " · " : ""}</span>
          {label && <span className="lbl">{label}</span>}
          {!readOnly && <Chev />}
        </button>
      )}
      {open && (
        <span className="we-pop" role="listbox">
          {sources.length > 0 && <span className="g">{field ? `takes ${fieldTypeWord(field)}` : "sources"}</span>}
          {sources.map((s) => (
            <button key={`${s.node}|${s.port}`} type="button" className={`we-prow${wire && wire.from.node === s.node && wire.from.port === s.port ? " on" : ""}`} onClick={() => pick(s)}>
              {s.label}
              <span className="ty">{s.type}</span>
            </button>
          ))}
          {!sources.length && <span className="g">nothing on the board gives {field ? fieldTypeWord(field) : "it"} yet</span>}
          {wire && (
            <button
              type="button"
              className="we-prow"
              onClick={() => {
                setOpen(false);
                st.actions.commit((d) => gDisconnect(d, wire));
              }}
            >
              {nodeId === OUT_ID ? "Remove this output" : "Nothing — a value instead"}
            </button>
          )}
        </span>
      )}
    </span>
  );
}

function Notes({ items }: { items: [string, ReactNode][] }) {
  if (!items.length) return null;
  return (
    <div className="we-cnotes">
      {items.map(([k, v]) => (
        <span key={k} className="we-cnote">
          {k} · <b>{v}</b>
        </span>
      ))}
    </div>
  );
}

function ProblemBlock({ p, onAct, here }: { p: EditorProblem | null; onAct: (a: ProblemAct) => void; here: string }) {
  if (!p) return null;
  const actions = p.actions.filter((a) => !(a.act.t === "goto" && a.act.node === here));
  return (
    <div className="we-actions" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
      <span className="we-cardbad">{p.card ?? p.text}</span>
      {actions.map((a) => (
        <button key={a.label} type="button" className="we-sbtn" onClick={() => onAct(a.act)}>
          {a.label}
        </button>
      ))}
    </div>
  );
}

/** an unwired port's value: the Models form's row (an upload goes to our storage first) */
function Literal({ st, step, f, readOnly }: { st: EditorState; step: StepSpec; f: FieldLike; readOnly: boolean }) {
  const s = spec(f);
  const raw = unwrap(step.with?.[f.name]);
  const values = valuesFrom([s], raw === undefined ? {} : { [f.name]: raw });
  const [uploading, setUploading] = useState(0);
  const set = (v: FieldValue) => {
    if (readOnly) return;
    const { inputs } = inputsOf([s], { [f.name]: v });
    st.actions.setWith(step.key, f.name, f.name in inputs ? inputs[f.name] : undefined);
  };
  return (
    <div style={readOnly ? { pointerEvents: "none", opacity: 0.8 } : undefined}>
      <FieldRow
        f={s}
        value={values[f.name] ?? null}
        onChange={set}
        uploading={uploading}
        onFiles={async (files) => {
          setUploading((n) => n + files.length);
          try {
            const urls = await Promise.all(files.map((x) => uploadFile(x)));
            if (f.kind === "uploads") {
              const cur = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
              set([...cur, ...urls]);
            } else set(urls[0]);
          } catch (e) {
            toast({ kind: "err", title: "Not uploaded", detail: e instanceof Error ? e.message : String(e) });
          } finally {
            setUploading((n) => Math.max(0, n - files.length));
          }
        }}
      />
    </div>
  );
}

// ── text that commits after a pause or on blur (one undo step per pause, not per key) ───────────────────────────────
function useBuffered(value: string, onCommit: (v: string) => void, delay = 600) {
  const [draft, setDraft] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRef = useRef(onCommit);
  useLayoutEffect(() => {
    commitRef.current = onCommit;
  });
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const x = latest.current;
    latest.current = null;
    if (x !== null) commitRef.current(x);
    setDraft(null);
  };
  // leaving the card commits what was typed
  useEffect(() => {
    const t = timer;
    const l = latest;
    const c = commitRef;
    return () => {
      if (t.current) clearTimeout(t.current);
      if (l.current !== null) c.current(l.current);
    };
  }, []);
  const change = (v: string) => {
    setDraft(v);
    latest.current = v;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  };
  return { shown: draft ?? value, change, flush };
}

function TextArea({ value, onCommit, rows, readOnly, label, placeholder, mono }: { value: string; onCommit: (v: string) => void; rows: number; readOnly: boolean; label: string; placeholder?: string; mono?: boolean }) {
  const b = useBuffered(value, onCommit);
  return (
    <textarea
      className={`we-field${mono ? " mono" : ""}`}
      rows={rows}
      value={b.shown}
      readOnly={readOnly}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => b.change(e.target.value)}
      onBlur={b.flush}
      aria-label={label}
    />
  );
}

/** the script's code: mono, Tab = two spaces, no spellcheck; grows from 12 rows to ~60% of the rail */
function CodeArea({ value, onCommit, readOnly }: { value: string; onCommit: (v: string) => void; readOnly: boolean }) {
  const b = useBuffered(value, onCommit, 700);
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rail = el.closest(".we-rail") as HTMLElement | null;
    const max = Math.max(240, Math.round((rail?.clientHeight ?? 700) * 0.6));
    el.style.height = "auto";
    el.style.height = `${Math.min(max, Math.max(el.scrollHeight + 2, 0))}px`;
  }, [b.shown]);
  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey || readOnly) return;
    e.preventDefault();
    const el = e.currentTarget;
    const a = el.selectionStart;
    const z = el.selectionEnd;
    b.change(`${b.shown.slice(0, a)}  ${b.shown.slice(z)}`);
    requestAnimationFrame(() => {
      el.selectionStart = a + 2;
      el.selectionEnd = a + 2;
    });
  };
  return (
    <textarea
      ref={ref}
      className="we-code"
      rows={12}
      value={b.shown}
      readOnly={readOnly}
      spellCheck={false}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      wrap="off"
      onChange={(e) => b.change(e.target.value)}
      onBlur={b.flush}
      onKeyDown={onKey}
      aria-label="Code"
    />
  );
}

/** a JSON field: the value as JSON; a good parse commits, a bad one keeps the last good value */
function JsonArea({ value, readOnly, onChange, placeholder, label, rows = 4 }: { value: unknown; readOnly: boolean; onChange: (v: unknown) => void; placeholder: string; label: string; rows?: number }) {
  const [txt, setTxt] = useState(() => (value === undefined || value === null ? "" : JSON.stringify(value, null, 2)));
  const [bad, setBad] = useState(false);
  return (
    <>
      <textarea
        className="we-field mono"
        rows={rows}
        value={txt}
        readOnly={readOnly}
        spellCheck={false}
        placeholder={placeholder}
        onChange={(e) => {
          setTxt(e.target.value);
          const t = e.target.value.trim();
          if (!t) {
            setBad(false);
            onChange(undefined);
            return;
          }
          try {
            onChange(JSON.parse(t));
            setBad(false);
          } catch {
            setBad(true);
          }
        }}
        aria-label={label}
      />
      {bad && <span className="we-caption">not JSON yet — the last good value stays</span>}
    </>
  );
}

/** a block of the card: its name (and a wire's chip), then its field full width */
function Block({ label, chip, aside, children }: { label: string; chip?: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <div className="we-blk">
      <div className="we-blk-h">
        <b>{label}</b>
        {chip}
        <span className="sp" />
        {aside}
      </div>
      {children}
    </div>
  );
}
function Tokens({ text }: { text: unknown }) {
  const toks = blanksOf(text);
  if (!toks.length) return null;
  return (
    <span className="we-toks">
      {toks.map((t) => (
        <span key={t} className="st-tok">
          {`{{${t}}}`}
        </span>
      ))}
    </span>
  );
}

/** the validator's own words for a port of this node (the server's last answer), without the "step 3 · " lead */
const serverWords = (st: EditorState, node: string, port: string): string | null => {
  const p = st.serverList.find((x) => x.node === node && x.port === port);
  return p ? p.text.replace(/^step \d+ · /, "") : null;
};

// ── an LLM: its fields ARE the request ─────────────────────────────────────────────────────────────────────────────
/** the fields "The request" edits (they never appear under Takes / Fields) */
const LLM_OWN: readonly string[] = ["system", "user", "parts", "response_format", "temperature", "max_tokens", "seed", "reasoning", "usdOnRow", "vars"];
const RF_PLACEHOLDER = '{ "type": "json_schema", "json_schema": { "name": "answer", "strict": true, "schema": { … } } }';
const fmtTemp = (t: number) => String(Number(t.toFixed(2)));

function LlmFields({ st, step, readOnly, nodeId }: { st: EditorState; step: StepSpec; readOnly: boolean; nodeId: string }) {
  const w = step.with ?? {};
  const shape = st.shapeOf(step.key);
  const field = (n: string): FieldLike | null => shape?.inputs.find((f) => f.name === n) ?? null;
  const takes = (n: string) => !shape || !shape.exact || !!field(n);
  const wiresOf = (n: string) => st.graph.wires.filter((x) => x.to.node === nodeId && x.to.port === n);
  const set = (n: string, v: unknown) => st.actions.setWith(step.key, n, v);
  const chips = (n: string) => wiresOf(n).map((x) => <FromChip key={x.id} st={st} nodeId={nodeId} port={n} field={field(n)} wire={x} readOnly={readOnly} />);
  const text = (n: string) => {
    const v = unwrap(w[n]);
    return typeof v === "string" ? v : "";
  };
  const num = (n: string) => (typeof unwrap(w[n]) === "number" ? (unwrap(w[n]) as number) : null);
  const temp = num("temperature");
  const max = num("max_tokens");
  const seed = num("seed");
  const reasoning = unwrap(w.reasoning) === true;
  const onRow = unwrap(w.usdOnRow) === true;
  const parts = unwrap(w.parts);
  const partsWired = wiresOf("parts").length > 0;
  const userWired = wiresOf("user").length > 0;
  const [adv, setAdv] = useState(false);
  const rfWired = wiresOf("response_format").length > 0;
  const rfShown = takes("response_format") || w.response_format !== undefined;
  const intField = (n: "max_tokens" | "seed", v: number | null, min: number, ph: string, label: string) => (
    <input
      className="we-field num"
      inputMode="numeric"
      value={v ?? ""}
      placeholder={ph}
      readOnly={readOnly}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d]/g, "");
        const x = Number(raw);
        set(n, raw && Number.isFinite(x) && x >= min ? Math.round(x) : undefined);
      }}
      aria-label={label}
    />
  );
  return (
    <div className="we-own">
      <span className="h">The request</span>
      <Block label="System" chip={chips("system")} aside={<span className="we-caption">{text("system").length ? `${text("system").length.toLocaleString("en-US")} chars` : "none"}</span>}>
        {!wiresOf("system").length && (
          <>
            <TextArea value={text("system")} onCommit={(v) => set("system", v || undefined)} rows={6} readOnly={readOnly} label="System" placeholder="The system message — empty = none" />
            <Tokens text={w.system} />
          </>
        )}
      </Block>
      {partsWired ? (
        <Block label="User" chip={<>{chips("parts")}</>} aside={<span className="we-caption">parts</span>} />
      ) : parts !== undefined ? (
        <Block label="User" aside={<span className="we-caption">parts · as a list</span>}>
          <JsonArea value={parts} readOnly={readOnly} onChange={(v) => set("parts", v)} placeholder='[{ "text": "…" }, { "file": "…" }]' label="Parts" rows={5} />
        </Block>
      ) : (
        <Block label="User" chip={chips("user")}>
          {!userWired && (
            <>
              <TextArea value={text("user")} onCommit={(v) => set("user", v || undefined)} rows={5} readOnly={readOnly} label="User" placeholder="The user message — {{key}} takes a value from the step’s fields" />
              <Tokens text={w.user} />
            </>
          )}
        </Block>
      )}
      {rfShown && (
        <Block label="Response format" chip={chips("response_format")}>
          {!rfWired && (
            <>
              <JsonArea value={unwrap(w.response_format)} readOnly={readOnly} onChange={(v) => set("response_format", v)} placeholder={RF_PLACEHOLDER} label="Response format" rows={4} />
              <span className="we-caption">the request field, as sent — empty = plain text</span>
            </>
          )}
        </Block>
      )}
      <div className="we-grid" style={{ borderTop: 0, paddingTop: 0 }}>
        <span className="k">Temperature</span>
        <span className="v">
          {wiresOf("temperature").length ? (
            chips("temperature")
          ) : (
            <span className="we-range">
              <input type="range" min={0} max={2} step={0.05} value={temp ?? 0.7} disabled={readOnly} onChange={(e) => set("temperature", Number(e.target.value))} aria-label="Temperature" />
              <span className={`num${temp === null ? " dim" : ""}`} title={temp === null ? "not set — the request carries 0.7" : undefined}>
                {fmtTemp(temp ?? 0.7)}
              </span>
            </span>
          )}
        </span>
        {takes("reasoning") && (
          <>
            <span className="k">Reasoning</span>
            <span className="v">
              <button type="button" className={`st-toggle sm${reasoning ? " on" : ""}`} role="switch" aria-checked={reasoning} aria-label="Reasoning" disabled={readOnly} onClick={() => set("reasoning", reasoning ? undefined : true)} />
            </span>
          </>
        )}
        <span className="k">Max tokens</span>
        <span className="v">{wiresOf("max_tokens").length ? chips("max_tokens") : intField("max_tokens", max, 1, "the model’s", "Max tokens")}</span>
        <span className="k">Seed</span>
        <span className="v">{wiresOf("seed").length ? chips("seed") : intField("seed", seed, 0, "none", "Seed")}</span>
      </div>
      <AdvancedFold n={unwrap(w.vars) !== undefined ? 2 : 1} open={adv} onToggle={() => setAdv(!adv)} />
      {adv && (
        <>
          <div className="we-grid" style={{ borderTop: 0, paddingTop: 0 }}>
            <span className="k" title="usdOnRow: the call’s cost rides on the paid step that reads its usd">Cost on the row</span>
            <span className="v">
              <button type="button" className={`st-toggle sm${onRow ? " on" : ""}`} role="switch" aria-checked={onRow} aria-label="Cost on the paid row" disabled={readOnly} onClick={() => set("usdOnRow", onRow ? undefined : true)} />
            </span>
          </div>
          {unwrap(w.vars) !== undefined && (
            <Block label="Values">
              <JsonArea value={unwrap(w.vars)} readOnly={readOnly} onChange={(v) => set("vars", v)} placeholder="{ }" label="Values" rows={3} />
            </Block>
          )}
        </>
      )}
    </div>
  );
}

function LlmPicker({ st, step, readOnly }: { st: EditorState; step: StepSpec; readOnly: boolean }) {
  const list = st.llm?.listLlmModels() ?? [];
  const current = selectorValue(step, "model") ?? (st.unpicked.includes(step.key) ? null : st.defaultLlm);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 700 }}>Model</span>
      <div className="we-llms" role="group" aria-label="Model">
        {list.map((m) => (
          <button key={m.id} type="button" className={`we-llm${m.id === current ? " on" : ""}`} disabled={readOnly} onClick={() => void st.actions.pickModel(step.key, m.id)} aria-pressed={m.id === current}>
            <span className="tx">
              <span className="nm">{m.name}</span>
              <span className="rd">reads {readsWords(m)}</span>
            </span>
            <span className="pr">{perM(m.pricing.prompt)}</span>
            <span className="ck">{m.id === current ? "✓" : ""}</span>
          </button>
        ))}
      </div>
      <span className="we-caption">price per M tokens in · app</span>
    </div>
  );
}

// ── a Script: its code and the ports it declares ───────────────────────────────────────────────────────────────────
const freePortKey = (base: string, used: readonly string[]) => {
  if (!used.includes(base)) return base;
  for (let i = 2; ; i++) if (!used.includes(`${base}${i}`)) return `${base}${i}`;
};

function PortRow({
  p,
  side,
  others,
  readOnly,
  onSet,
  onRename,
  onRemove,
}: {
  p: ScriptPortSpec;
  side: "inputs" | "outputs";
  /** the other keys on this side */
  others: readonly string[];
  readOnly: boolean;
  onSet: (patch: Partial<ScriptPortSpec>) => void;
  onRename: (to: string) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const key = draft ?? p.key;
  const why =
    draft === null || draft === p.key
      ? null
      : !KEY_RE.test(draft)
        ? "a letter or _ first, then letters, digits, _ or -"
        : others.includes(draft)
          ? "declared already"
          : side === "inputs" && SCRIPT_OWN_KEYS.includes(draft)
            ? "the script’s own field"
            : null;
  const done = () => {
    if (draft !== null && draft !== p.key && !why) onRename(draft);
    setDraft(null);
  };
  return (
    <>
      <div className={`we-portrow${side === "outputs" ? " out" : ""}`}>
        <input
          className={`we-field line mono${why ? " bad" : ""}`}
          value={key}
          readOnly={readOnly}
          spellCheck={false}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setDraft(null);
          }}
          aria-label={`${side === "inputs" ? "Input" : "Output"} key`}
        />
        <select className="we-field line" value={p.type} disabled={readOnly} onChange={(e) => onSet({ type: e.target.value as OutputType })} aria-label="Type">
          {OUTPUT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {side === "inputs" && (
          <label className="we-opt" title="optional: the script gets null when nothing is given">
            <input type="checkbox" checked={!!p.optional} disabled={readOnly} onChange={(e) => onSet({ optional: e.target.checked || undefined })} />
            opt
          </label>
        )}
        {!readOnly && (
          <button type="button" className="we-x" title={side === "inputs" ? "Remove — removes its wire" : "Remove"} aria-label={`Remove ${p.key}`} onClick={onRemove}>
            ✕
          </button>
        )}
      </div>
      {why && <span className="we-caption bad">{why}</span>}
    </>
  );
}

function PortsEditor({ st, step, ports, readOnly }: { st: EditorState; step: StepSpec; ports: ScriptPorts; readOnly: boolean }) {
  const edit = (next: ScriptPorts, rename?: { side: "inputs" | "outputs"; from: string; to: string }) => st.actions.commit((d) => editScriptPorts(d, step.key, next, rename));
  const side = (k: "inputs" | "outputs") => {
    const list = ports[k];
    const put = (i: number, patch: Partial<ScriptPortSpec>) => {
      const row = { ...list[i], ...patch } as ScriptPortSpec;
      if (row.optional === undefined) delete row.optional;
      edit({ ...ports, [k]: list.map((x, j) => (j === i ? row : x)) });
    };
    const add = () => {
      const used = [...list.map((x) => x.key), ...(k === "inputs" ? SCRIPT_OWN_KEYS : [])];
      edit({ ...ports, [k]: [...list, { key: freePortKey(k === "inputs" ? "in" : "out", used), type: "text" as OutputType }] });
    };
    return (
      <div className="we-ports">
        <div className="we-ports-h">
          <b>{k === "inputs" ? "Inputs" : "Outputs"}</b>
          <span className="num">{list.length}</span>
          <span className="sp" />
          {!readOnly && list.length < 20 && (
            <button type="button" className="st-link" onClick={add}>
              + {k === "inputs" ? "input" : "output"}
            </button>
          )}
        </div>
        {list.map((p, i) => (
          <PortRow
            key={i}
            p={p}
            side={k}
            others={list.filter((_, j) => j !== i).map((x) => x.key)}
            readOnly={readOnly}
            onSet={(patch) => put(i, patch)}
            onRename={(to) => edit({ ...ports, [k]: list.map((x, j) => (j === i ? { ...x, key: to } : x)) }, { side: k, from: p.key, to })}
            onRemove={() => edit({ ...ports, [k]: list.filter((_, j) => j !== i) })}
          />
        ))}
        {k === "inputs" && list.length > 0 && !readOnly && <span className="we-caption">✕ removes the input and its wire</span>}
        {!list.length && <span className="we-caption">{k === "inputs" ? "none — the script gets {}" : "none — it gives nothing"}</span>}
      </div>
    );
  };
  return (
    <>
      {side("inputs")}
      {side("outputs")}
    </>
  );
}

function ScriptFields({ st, step, readOnly, nodeId }: { st: EditorState; step: StepSpec; readOnly: boolean; nodeId: string }) {
  const w = step.with ?? {};
  const code = unwrap(w.code);
  const wiresOf = (n: string) => st.graph.wires.filter((x) => x.to.node === nodeId && x.to.port === n);
  const chips = (n: string) => wiresOf(n).map((x) => <FromChip key={x.id} st={st} nodeId={nodeId} port={n} field={null} wire={x} readOnly={readOnly} anyType />);
  const r = readScriptPorts(w.ports);
  const codeBad = serverWords(st, nodeId, "code");
  const portsBad = serverWords(st, nodeId, "ports");
  return (
    <div className="we-own">
      <Block label="Code" chip={chips("code")} aside={<span className="we-caption">JavaScript · (inputs) =&gt; outputs</span>}>
        {!wiresOf("code").length && <CodeArea value={typeof code === "string" ? code : ""} onCommit={(v) => st.actions.setWith(step.key, "code", v)} readOnly={readOnly} />}
        {codeBad && <span className="we-codebad">{codeBad}</span>}
      </Block>
      <Block label="Ports" chip={chips("ports")} aside={<span className="we-caption">the board follows them</span>}>
        {r === null ? (
          wiresOf("ports").length ? (
            <span className="we-caption">read when the run reaches this step</span>
          ) : (
            <PortsEditor st={st} step={step} ports={{ inputs: [], outputs: [] }} readOnly={readOnly} />
          )
        ) : r.ok ? (
          <PortsEditor st={st} step={step} ports={r.ports} readOnly={readOnly} />
        ) : (
          <>
            <span className="we-codebad">{r.error}</span>
            <JsonArea value={unwrap(w.ports)} readOnly={readOnly} onChange={(v) => st.actions.setWith(step.key, "ports", v)} placeholder='{ "inputs": [], "outputs": [] }' label="Ports" rows={6} />
          </>
        )}
        {portsBad && <span className="we-codebad">{portsBad}</span>}
      </Block>
    </div>
  );
}

// ── the run on the board: what went in, what came out ──────────────────────────────────────────────────────────────
const shortId = (id: string) => id.slice(0, 4);
function stateWords(row: StepView): string {
  switch (row.status) {
    case "running":
      return "running…";
    case "failed":
      return row.error ? `failed — ${row.error}` : "failed";
    case "skipped":
      return "skipped in this run";
    case "cancelled":
      return "cancelled";
    case "done":
      return "done — nothing stored";
    default:
      return "not reached yet";
  }
}
function LlmRunFolds({ st, row, runId }: { st: EditorState; row: StepView; runId: string }) {
  const [open, setOpen] = useState<{ req: boolean; res: boolean }>({ req: true, res: true });
  const cv = callView(row, (id) => st.llm?.getLlmModel(id)?.name ?? null);
  const sub = `run ${shortId(runId)}`;
  if (!cv) return <span className="we-runnote">{sub} · {stateWords(row)}</span>;
  return (
    <div className="we-runfolds">
      <CallFold title="Request" sub={`${sub} · what went in`} open={open.req} onToggle={() => setOpen((o) => ({ ...o, req: !o.req }))}>
        <CallRequest cv={cv} json={row.outputs?.request} />
      </CallFold>
      <CallFold title="Response" sub="what came out" open={open.res} onToggle={() => setOpen((o) => ({ ...o, res: !o.res }))}>
        <CallResponse cv={cv} />
        {row.status === "failed" && row.error && <span className="we-codebad">{row.error}</span>}
      </CallFold>
    </div>
  );
}
function ScriptRunFolds({ row, runId }: { row: StepView; runId: string }) {
  const [open, setOpen] = useState<{ i: boolean; o: boolean }>({ i: true, o: true });
  const got = useStepInputs(runId, [row.key], `${row.status}:${row.attempt}`);
  const io = scriptIo(row, got[row.key]);
  const sub = `run ${shortId(runId)}`;
  if (!io.inputs && !io.outputs) return <span className="we-runnote">{sub} · {row.error ? `failed — ${row.error}` : stateWords(row)}</span>;
  return (
    <div className="we-runfolds">
      {io.inputs && (
        <CallFold title="Inputs" sub={`${sub} · what it was given`} open={open.i} onToggle={() => setOpen((x) => ({ ...x, i: !x.i }))}>
          <JsonBlock label="inputs" box={io.inputs} what="Inputs" />
        </CallFold>
      )}
      <CallFold title="Outputs" sub={io.inputs ? "what it gave" : `${sub} · what it gave`} open={open.o} onToggle={() => setOpen((x) => ({ ...x, o: !x.o }))}>
        {io.outputs ? <JsonBlock label="outputs" box={io.outputs} what="Outputs" /> : <span className="st-call-none">{row.error ? `failed — ${row.error}` : stateWords(row)}</span>}
      </CallFold>
    </div>
  );
}
function RunFolds({ st, step }: { st: EditorState; step: StepSpec }) {
  const run = st.boardRun;
  if (!run || (step.kind !== "llm" && step.kind !== "script")) return null;
  const row = run.steps.find((s) => s.key === step.key && s.mapIndex === null) ?? run.steps.find((s) => s.key === step.key) ?? null;
  if (!row) return null;
  return step.kind === "llm" ? <LlmRunFolds key={`${run.id}:${row.key}`} st={st} row={row} runId={run.id} /> : <ScriptRunFolds key={`${run.id}:${row.key}`} row={row} runId={run.id} />;
}

/** the step's own name (the run view's cells and chips print it: "Who is who · Gemini 3.8 Flash") */
function TitleRow({ st, step, readOnly }: { st: EditorState; step: StepSpec; readOnly: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const v = draft ?? step.title ?? "";
  return (
    <div className="we-grid" style={{ borderTop: 0, paddingTop: 0 }}>
      <span className="k">Title</span>
      <span className="v">
        <input
          className="we-field line"
          value={v}
          placeholder={step.key}
          maxLength={80}
          readOnly={readOnly}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft !== null && draft.trim() !== (step.title ?? "")) st.actions.patchStep(step.key, { title: draft.trim() || undefined });
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setDraft(null);
          }}
          aria-label="Title"
        />
      </span>
    </div>
  );
}

function ModelSelect({ st, step, readOnly }: { st: EditorState; step: StepSpec; readOnly: boolean }) {
  const current = selectorValue(step, "model");
  const [open, setOpen] = useState(!current);
  const [kind, setKind] = useState<PickerKind>("all");
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  const entry: CatalogEntry | null = current ? (st.catalog.all?.find((e) => e.id === current) ?? st.catalog.curated.find((e) => e.id === current) ?? null) : null;
  if (!open && current)
    return (
      <div className="we-grid">
        <span className="k">Model</span>
        <span className="v">
          <button type="button" className="we-from" disabled={readOnly} onClick={() => setOpen(true)}>
            <span className="lbl">{entry?.name ?? st.nodes.find((n) => n.key === step.key && n.role === "step")?.head.model ?? "this model"}</span>
            {!readOnly && <Chev />}
          </button>
        </span>
      </div>
    );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 700 }}>Model</span>
      <div className="we-modelbox">
        <ModelPicker
          curated={st.catalog.curated}
          all={st.catalog.all}
          picked={current}
          kind={kind}
          onKind={setKind}
          q={q}
          onQ={setQ}
          showAll={showAll}
          onShowAll={setShowAll}
          onPick={(id) => {
            if (readOnly) return;
            void st.actions.pickModel(step.key, id);
            setOpen(false);
          }}
        />
      </div>
      {current && (
        <button type="button" className="st-link" style={{ alignSelf: "flex-start", fontSize: 12 }} onClick={() => setOpen(false)}>
          Keep {entry?.name ?? "this model"}
        </button>
      )}
    </div>
  );
}

function StepCard({ st, view, onAct, problem }: { st: EditorState; view: NodeView; onAct: (a: ProblemAct) => void; problem: EditorProblem | null }) {
  const step = view.step!;
  const readOnly = st.meta.readOnly;
  const shape = st.shapeOf(step.key);
  const allPorts = view.allIns;
  const waits = waitsFor(st.def, step.key);
  const fed = feeds(st.def, step.key);
  const when = whenWords(st.def, step);
  const notes: [string, ReactNode][] = [];
  if (when) notes.push(["runs when", when]);
  if (step.map) notes.push(["for each", `${step.map.startsWith("$steps.") ? fromWords(st.def, { node: stId(step.map.split(".")[1]), port: step.map.split(".")[3] ?? "", tail: "" }) : step.map}${typeof step.expect === "number" ? ` · × ${step.expect}` : ""}`]);
  if (waits.length) notes.push(["waits for", stepsList(waits)]);
  if (fed.length) notes.push(["feeds", stepsList(fed)]);
  // the explanation after a model switch (4b)
  const gone = allPorts.filter((p) => p.state === "gone" && p.wires.length);
  const explain = gone.length && view.head.model ? `The ports follow the model. ${view.head.model} ${view.head.sub.replace(/ · ([^·]+)$/, " and $1").replace(/ · /g, ", ")}, so the ${gone[0].label} port is gone and ${sourceWords(st.def, gone[0].wires[0].from)} wire has nowhere to go.` : null;
  const sel = SELECTORS[step.kind] ?? [];
  // the fields a kind's own section edits (an LLM's request, a script's code and ports) stay out of Takes / Fields
  const ownSection = step.kind === "llm" ? LLM_OWN : step.kind === "script" ? SCRIPT_OWN_KEYS : [];
  const takes = allPorts.filter((p) => !ownSection.includes(p.name) && (p.state === "wired" || p.state === "gone" || view.notes[p.name] || (p.required && p.state === "empty")));
  // the unwired ports as fields: the ones the step asks for and the ones set already
  const literalPorts = allPorts.filter((p) => p.state !== "wired" && p.state !== "gone" && p.field && !sel.includes(p.name) && p.name !== "$map" && p.name !== "$when" && (p.relevant || p.state === "set" || !!p.field.advanced));
  const [adv, setAdv] = useState(false);
  const own = literalPorts.filter((p) => !ownSection.includes(p.name));
  const ownBasic = own.filter((p) => !p.field?.advanced);
  const ownAdv = own.filter((p) => p.field?.advanced);
  return (
    <>
      <div className={`we-card${view.bad ? " bad" : ""}`}>
        <div className="we-chead">
          <span className="disc">{view.n}</span>
          <span className="k">{view.head.kind}</span>
          {view.head.model && <span className="m">· {view.head.model}</span>}
          {readOnly && <Lock />}
        </div>
        {!view.head.selector && <CostLine rate={view.head.rate} />}
        <TitleRow key={step.title ?? ""} st={st} step={step} readOnly={readOnly} />
        {explain && <span className="we-explain">{explain}</span>}
        <Notes items={notes} />
        {step.kind === "llm" && <LlmPicker st={st} step={step} readOnly={readOnly} />}
        {step.kind === "model" && <ModelSelect key={selectorValue(step, "model") ?? "none"} st={st} step={step} readOnly={readOnly} />}
        {step.kind === "workflow" && <WorkflowSelect st={st} step={step} readOnly={readOnly} />}
        {takes.length > 0 && (
          <div className="we-grid">
            <span className="h">Takes</span>
            {takes.map((p) =>
              p.state === "gone" ? (
                <Row key={p.name} k={p.label} gone>
                  <span className="v gone">gone{p.wires[0] ? ` · was from ${fromWords(st.def, p.wires[0].from).split(" · ")[0]}` : ""}</span>
                </Row>
              ) : (
                <Row key={p.name} k={p.label} t={p.type !== p.label ? p.type : null}>
                  <span className="v">
                    {p.wires.length
                      ? p.wires.map((w) => <FromChip key={w.id} st={st} nodeId={view.id} port={p.name} field={p.field} wire={w} readOnly={readOnly} anyType={!p.field} />)
                      : <FromChip st={st} nodeId={view.id} port={p.name} field={p.field} wire={null} readOnly={readOnly} nothing={view.notes[p.name] === "nothing gives one" && p.field ? `nothing gives ${fieldTypeWord(p.field)}` : null} />}
                  </span>
                </Row>
              ),
            )}
          </div>
        )}
        {step.kind === "llm" && <LlmFields st={st} step={step} readOnly={readOnly} nodeId={view.id} />}
        {step.kind === "script" && <ScriptFields st={st} step={step} readOnly={readOnly} nodeId={view.id} />}
        {own.length > 0 && (
          <div className="we-own">
            <span className="h">{step.kind === "model" ? "The model’s own fields" : step.kind === "script" ? "Values" : "Fields"}</span>
            {ownBasic.map((p) => (
              <FieldWithFrom key={p.name} st={st} step={step} p={p} nodeId={view.id} readOnly={readOnly} />
            ))}
            {ownAdv.length > 0 && <AdvancedFold n={ownAdv.length} open={adv} onToggle={() => setAdv(!adv)} />}
            {adv && ownAdv.map((p) => <FieldWithFrom key={p.name} st={st} step={step} p={p} nodeId={view.id} readOnly={readOnly} />)}
          </div>
        )}
        {shape && shape.outputs.length > 0 && (
          <div className="we-grid">
            <span className="h">Gives</span>
            {shape.outputs
              .filter((o) => o.key !== "*")
              .map((o) => (
                <Row key={o.key} k={o.key}>
                  <span className="v" style={{ color: "var(--text-3)" }}>
                    {outputTypeWord(o.type)}
                  </span>
                </Row>
              ))}
          </div>
        )}
        <ProblemBlock p={problem} onAct={onAct} here={view.id} />
      </div>
      <RunFolds st={st} step={step} />
      {!readOnly && (
        <button type="button" className="st-link we-del" onClick={() => st.actions.removeNode(view.id)}>
          Delete this node
        </button>
      )}
    </>
  );
}

function Row({ k, t, gone, children }: { k: string; t?: string | null; gone?: boolean; children: ReactNode }) {
  return (
    <>
      <span className={`k${gone ? " gone" : ""}`}>
        {k}
        {t && <span className="t">{t}</span>}
      </span>
      {children}
    </>
  );
}

function FieldWithFrom({ st, step, p, nodeId, readOnly }: { st: EditorState; step: StepSpec; p: InPort; nodeId: string; readOnly: boolean }) {
  if (readOnly)
    return (
      <div className="we-grid" style={{ borderTop: 0, paddingTop: 0 }}>
        <span className="k">{p.field?.label || p.label}</span>
        <span className="v">
          <span className="we-lit">{p.value ?? "—"}</span>
        </span>
      </div>
    );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <Literal st={st} step={step} f={p.field!} readOnly={readOnly} />
      {!readOnly && (
        <span>
          <FromChip st={st} nodeId={nodeId} port={p.name} field={p.field} wire={null} readOnly={readOnly} />
        </span>
      )}
    </div>
  );
}

function WorkflowSelect({ st, step, readOnly }: { st: EditorState; step: StepSpec; readOnly: boolean }) {
  const cur = selectorValue(step, "workflow");
  const cards = [...(st.lib?.builtins ?? []), ...(st.lib?.workflows ?? []).filter((c) => c.id !== st.meta.id)];
  return (
    <div className="we-grid">
      <span className="k">Workflow</span>
      <span className="v">
        <select className="we-field line" value={cur ?? ""} disabled={readOnly} onChange={(e) => st.actions.setWith(step.key, "workflow", e.target.value)} aria-label="Workflow">
          {cur && !cards.some((c) => c.ref === cur) && <option value={cur}>{cur}</option>}
          {cards.map((c) => (
            <option key={c.ref} value={c.ref}>
              {c.name}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}

function InputCard({ st, view }: { st: EditorState; view: NodeView }) {
  const i = view.input!;
  const readOnly = st.meta.readOnly;
  const fed = st.graph.wires.filter((w) => w.from.node === view.id).map((w) => parseNodeId(w.to.node)).filter((x) => x.role === "step").map((x) => st.def.steps.findIndex((s) => s.key === x.key) + 1);
  const uniq = [...new Set(fed)].sort((a, b) => a - b);
  const choice = INPUT_CHOICES.find((c) => c.type === i.type && (c.item ?? null) === (i.item ?? null));
  const setType = (label: string) => {
    const c = INPUT_CHOICES.find((x) => x.label === label);
    if (!c) return;
    const patch: Partial<InputSpec> = { type: c.type as InputType, item: c.item, ...(c.type === "select" && !i.options?.length ? { options: ["a", "b"] } : {}) };
    st.actions.patchInput(i.key, patch);
  };
  return (
    <>
      <div className={`we-card${view.bad ? " bad" : ""}`}>
        <div className="we-chead">
          <span className="k">input</span>
          <span className="m">· {inputTypeWord(i)}</span>
        </div>
        <div className="we-grid">
          <span className="k">Type</span>
          <span className="v">
            <select className="we-field line" value={choice?.label ?? inputTypeWord(i)} disabled={readOnly} onChange={(e) => setType(e.target.value)} aria-label="Type">
              {!choice && <option value={inputTypeWord(i)}>{inputTypeWord(i)}</option>}
              {INPUT_CHOICES.map((c) => (
                <option key={c.label} value={c.label}>
                  {c.label}
                </option>
              ))}
            </select>
          </span>
          <span className="k">Label</span>
          <span className="v">
            <input className="we-field line" value={i.label ?? ""} placeholder={i.key} readOnly={readOnly} maxLength={80} onChange={(e) => st.actions.patchInput(i.key, { label: e.target.value || undefined })} aria-label="Label" />
          </span>
          <span className="k">Required</span>
          <span className="v">
            <button type="button" className={`st-toggle sm${i.required ? " on" : ""}`} role="switch" aria-checked={!!i.required} disabled={readOnly} onClick={() => st.actions.patchInput(i.key, { required: !i.required || undefined })} />
          </span>
          {i.type === "select" && (
            <>
              <span className="k">Options</span>
              <span className="v">
                <input
                  className="we-field line"
                  defaultValue={(i.options ?? []).join(", ")}
                  readOnly={readOnly}
                  onBlur={(e) => {
                    const opts = e.target.value
                      .split(",")
                      .map((x) => x.trim())
                      .filter(Boolean)
                      .map((x) => (/^-?\d+(\.\d+)?$/.test(x) ? Number(x) : x));
                    if (opts.length) st.actions.patchInput(i.key, { options: opts });
                  }}
                  aria-label="Options"
                />
              </span>
            </>
          )}
          <span className="k">Key</span>
          <span className="v">
            <span className="we-lit">{i.key}</span>
          </span>
        </div>
        <Notes items={[["Run sheet", `shows it as “${i.label ?? i.key}”`], ...(uniq.length ? ([["feeds", stepsList(uniq)]] as [string, ReactNode][]) : [])]} />
      </div>
      {!readOnly && (
        <button type="button" className="st-link we-del" onClick={() => st.actions.removeNode(view.id)}>
          Delete this node
        </button>
      )}
    </>
  );
}

function OutputCard({ st, view }: { st: EditorState; view: NodeView }) {
  const readOnly = st.meta.readOnly;
  return (
    <div className={`we-card${view.bad ? " bad" : ""}`}>
      <div className="we-chead">
        <span className="k">Output</span>
      </div>
      <Notes items={[["is", "the run’s result"], ["the Feed shows", st.def.outputs[0] ? `its first port · ${st.def.outputs[0].key}` : "its first port"]]} />
      <div className="we-grid">
        <span className="h">Takes</span>
        {st.def.outputs.length === 0 && <span className="full we-caption">Drag a port onto the Output node to make it a result.</span>}
        {st.def.outputs.map((o) => {
          const w = st.graph.wires.find((x) => x.to.node === OUT_ID && x.to.port === o.key) ?? null;
          return (
            <Row key={o.key} k={o.key}>
              <span className="v">
                <FromChip st={st} nodeId={OUT_ID} port={o.key} field={null} wire={w} readOnly={readOnly} anyType />
              </span>
            </Row>
          );
        })}
      </div>
    </div>
  );
}

export default function Inspector({ st, onAct }: { st: EditorState; onAct: (a: ProblemAct) => void }) {
  const view = st.selected ? st.nodes.find((n) => n.id === st.selected) : null;
  const problem = view ? ([...st.problems, ...(st.serverBanner?.tone === "problem" ? [st.serverBanner.problem] : []), ...st.serverList].find((p) => p.node === view.id) ?? null) : null;
  return (
    <aside className="we-rail" aria-label="The node’s card">
      {!view ? (
        <span className="we-rail-empty">Nothing selected. Add a node to start; its fields show here.</span>
      ) : view.role === "input" ? (
        <InputCard key={view.id} st={st} view={view} />
      ) : view.role === "output" ? (
        <OutputCard st={st} view={view} />
      ) : (
        <StepCard key={view.id} st={st} view={view} onAct={onAct} problem={problem} />
      )}
    </aside>
  );
}
