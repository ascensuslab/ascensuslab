"use client";

// The fields on a node (slice U3b, 2026-10-12; CHANGES §8.5 "Fields", the prototype's widgets in Workflows.dc.html).
// Every argument is one of these, 22 px unless a big box; the inspector rail is gone (§8.13) — its value handling lives
// here: a step's field writes its `with` (a definition edit: saved, a system workflow's first one makes the copy), an
// input's field writes the run's value (the preset's — never the definition). A click inside the fields block never
// selects the node (§8.5). The select is a REAL menu on the popup glass, 26 px rows (open point 12), portalled
// (AnchoredPop — a node has its own backdrop blur). The Text big box is editable (a textarea that grows to 200 px,
// committed on blur); the Code big box is read-only (§8.8).

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { characterAvatar, defaultAsset, type CharacterWithAssets } from "@/lib/characters";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { WardrobeItem } from "@/lib/wardrobe";
import { OUTPUT_TYPES, type StepSpec } from "@/lib/workflows/types";
import AnchoredPop from "./AnchoredPop";
import { AGENT_WORDS, stepShown, stepBy, type FieldSrc, type NodeField, type SelectOption } from "./nodeView";
import { readPeople, outfitOf, type PersonValue } from "@/components/run/people";
import { STAR_PATH } from "@/components/playground/catalogView";
import { OWN_CLOTHES } from "@/components/run/RunPopover";

type Obj = Record<string, unknown>;

/** what the fields need from the screen */
export type NodeEnv = {
  readOnly: boolean;
  /** the phone: the stepper's glyphs are SVG chevrons ("◀ ▶" can render as emoji on iOS — CHANGES phone §5) */
  phone?: boolean;
  values: Obj;
  setValue: (key: string, v: unknown) => void;
  setWith: (step: string, port: string, v: unknown) => void;
  stepOf: (key: string) => StepSpec | undefined;
  characters: readonly CharacterWithAssets[];
  outfits: readonly WardrobeItem[];
  /** the Run popover's Change inputs (a clip / picture input is filled there) */
  openInputs: () => void;
  /** the picker's first pick for the clip input (its preview) */
  firstPick: string | null;
  /** the Library (U5's openLibrary): opens in the kind's folder, the current pick ringed; `forLabel` = its context line */
  openFinder: (kind: "outfit" | "background", selectedUrl: string | null, onPick: (item: WardrobeItem | null) => void, forLabel?: string) => void;
  llmOptions: SelectOption[];
  modelOptions: (stepKey: string) => SelectOption[];
  pickModel: (step: string, id: string) => void;
  addScriptPort: (step: string, side: "inputs" | "outputs", key: string, type: string) => void;
};
const Env = createContext<NodeEnv | null>(null);
export const NodeEnvProvider = ({ value, children }: { value: NodeEnv; children: ReactNode }) => <Env.Provider value={value}>{children}</Env.Provider>;
export const useNodeEnv = () => useContext(Env);

const unwrap = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) && "$literal" in (v as object) ? (v as { $literal: unknown }).$literal : v);
/** a field's value (its literal / the run's value, else its default) and its setter */
function useField(src: FieldSrc, def: unknown): [unknown, (v: unknown) => void, boolean] {
  const env = useNodeEnv();
  if (!env) return [def, () => {}, true];
  if (src.t === "value") {
    const v = env.values[src.input];
    return [v === undefined ? def : v, (x) => env.setValue(src.input, x), env.readOnly];
  }
  const raw = unwrap(env.stepOf(src.step)?.with?.[src.port]);
  return [raw === undefined ? def : raw, (x) => env.setWith(src.step, src.port, x), env.readOnly];
}

function Chev() {
  return (
    <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="cv" aria-hidden>
      <path d="M7 10l5 5 5-5" />
    </svg>
  );
}
function Folder() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="cv" aria-hidden>
      <path d="M3.5 6.5h6l2 2h9v10h-17z" />
    </svg>
  );
}
export function Spark({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z" />
    </svg>
  );
}

/** a select: 22 px, label · value · chevron; the menu on the popup glass (26 px rows) */
function SelectRow({ label, value, options, onPick, readOnly, current }: { label: string; value: string; options: SelectOption[]; onPick: (v: SelectOption["value"]) => void; readOnly: boolean; current: unknown }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" className="hw-f sel" disabled={readOnly || !options.length} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="l">{label}</span>
        <span className="v">{value}</span>
        <Chev />
      </button>
      <AnchoredPop anchor={ref} open={open} onClose={() => setOpen(false)} className="hw-fmenu">
        {options.map((o, i) => [
          // AR4: a model menu's group words where the group changes (Favourites · Important · Others)
          o.group && o.group !== options[i - 1]?.group ? (
            <span key={`g:${o.group}`} className="hw-fgroup" role="presentation">
              {o.group}
            </span>
          ) : null,
          <button
            key={String(o.value)}
            type="button"
            role="menuitemradio"
            aria-checked={o.value === current}
            className={`${o.value === current ? "on" : ""}${o.sub ? " two" : ""}`.trim()}
            onClick={() => {
              setOpen(false);
              if (o.value !== current) onPick(o.value);
            }}
          >
            {o.sub || o.star ? (
              <>
                <b className="nm">
                  {o.star && (
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-label="Favourite" className="fv">
                      <path d={STAR_PATH} />
                    </svg>
                  )}
                  {o.label}
                </b>
                {o.sub && <span className="sub">{o.sub}</span>}
              </>
            ) : (
              o.label
            )}
          </button>,
        ])}
      </AnchoredPop>
    </>
  );
}

function SelectField({ f, stepKey }: { f: Extract<NodeField, { k: "select" }>; stepKey: string | null }) {
  const env = useNodeEnv();
  const [v, set, ro] = useField(f.src, f.def);
  const options = f.selector === "llm" ? (env?.llmOptions ?? []) : f.selector === "model" && stepKey ? (env?.modelOptions(stepKey) ?? []) : f.options;
  const cur = options.find((o) => o.value === v);
  const shown = cur?.label ?? (v === undefined || v === null || v === "" ? "—" : String(v));
  const pick = (x: SelectOption["value"]) => {
    if (f.selector && stepKey) env?.pickModel(stepKey, String(x));
    else set(x);
  };
  return <SelectRow label={f.label} value={shown} options={options} onPick={pick} readOnly={ro} current={v} />;
}

function Chevron({ dir }: { dir: "l" | "r" }) {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === "l" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
function StepperField({ f }: { f: Extract<NodeField, { k: "stepper" }> }) {
  const env = useNodeEnv();
  const [v, set, ro] = useField(f.src, f.def);
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  return (
    <div className="hw-f step">
      <button type="button" className="ar" disabled={ro} aria-label={env?.phone ? "Less" : `${f.label} −`} onClick={() => set(stepBy(n, f.step, -1, f.min, f.max))}>
        {env?.phone ? <Chevron dir="l" /> : "◀"}
      </button>
      <span className="l">{f.label}</span>
      <span className="v">{stepShown(n, f.step)}</span>
      <button type="button" className="ar" disabled={ro} aria-label={env?.phone ? "More" : `${f.label} +`} onClick={() => set(stepBy(n, f.step, 1, f.min, f.max))}>
        {env?.phone ? <Chevron dir="r" /> : "▶"}
      </button>
    </div>
  );
}

function ToggleField({ f }: { f: Extract<NodeField, { k: "toggle" }> }) {
  const [v, set, ro] = useField(f.src, f.def);
  const on = v === true;
  return (
    <button type="button" className="hw-f tog" role="switch" aria-checked={on} disabled={ro} onClick={() => set(!on)}>
      <span className="l">{f.label}</span>
      <span className={`box${on ? " on" : ""}`} aria-hidden>
        {on && (
          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
    </button>
  );
}

function LineField({ f }: { f: Extract<NodeField, { k: "line" }> }) {
  const [v, set, ro] = useField(f.src, f.def);
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));
  return (
    <label className="hw-f line">
      <span className="l">{f.label}</span>
      <input
        value={shown}
        readOnly={ro}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== null && text !== (typeof v === "string" ? v : "")) set(text);
          setText(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
    </label>
  );
}

/** the Text big box: 11 / 1.45, a textarea that grows to 200 px; committed on blur (one edit, one save) */
function TextField({ f }: { f: Extract<NodeField, { k: "text" }> }) {
  const [v, set, ro] = useField(f.src, f.def);
  const [text, setText] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const shown = text ?? (typeof v === "string" ? v : "");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(200, el.scrollHeight)}px`;
  }, [shown]);
  return (
    <textarea
      ref={ref}
      className="hw-f text hw-scroll"
      value={shown}
      readOnly={ro}
      rows={1}
      aria-label={f.label}
      placeholder={f.placeholder ?? "Write here…"}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== null && text !== (typeof v === "string" ? v : "")) set(text);
        setText(null);
      }}
    />
  );
}

/** the Code big box (read-only, §8.8); while the agent writes, the code streams in with the caret */
export function CodeBox({ text, streaming }: { text: string; streaming?: boolean }) {
  const [n, setN] = useState(streaming ? 0 : text.length);
  useEffect(() => {
    if (!streaming) return;
    // the prototype's pacing: 3 characters every 45 ms
    const t = setInterval(() => setN((x) => (x >= text.length ? x : x + 3)), 45);
    return () => clearInterval(t);
  }, [streaming, text]);
  const shown = streaming ? text.slice(0, n) : text;
  return (
    <div className="hw-f code hw-scroll" style={streaming ? { minHeight: Math.min(200, Math.round(text.split("\n").length * 15.75 + 14)) } : undefined}>
      {shown}
      {streaming && <span className="hw-caret" aria-hidden />}
    </div>
  );
}

const fileName = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").pop() ?? url);
  } catch {
    return url.split("/").pop() ?? url;
  }
};

function MediaInputField({ f }: { f: Extract<NodeField, { k: "media" }> }) {
  const env = useNodeEnv();
  const v = env?.values[f.input];
  const url = typeof v === "string" && v ? v : null;
  const pic = f.what === "clip" ? (url ? posterUrlOf(url) : env?.firstPick ?? null) : url;
  return (
    <>
      <button type="button" className="hw-f sel" disabled={env?.readOnly} onClick={() => env?.openInputs()}>
        <span className="l">{f.label}</span>
        <span className="v">{url ? fileName(url) : f.what === "clip" ? "Choose a clip…" : "Choose a picture…"}</span>
        <Chev />
      </button>
      {pic && (
        <span className="hw-f preview" style={{ width: 90, height: 160 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(pic, 200)} onError={thumbFallback} alt="" draggable={false} />
        </span>
      )}
    </>
  );
}

function LibButton({ label, value, tip, onClick, readOnly }: { label: string; value: string; tip: string; onClick: () => void; readOnly: boolean }) {
  return (
    <button type="button" className="hw-f sel lib" title={tip} disabled={readOnly} onClick={onClick}>
      <span className="l">{label}</span>
      <span className="v">{value}</span>
      <Folder />
    </button>
  );
}

function LibField({ f }: { f: Extract<NodeField, { k: "lib" }> }) {
  const env = useNodeEnv();
  const [v, set, ro] = useField(f.src, null);
  const item = typeof v === "string" ? (env?.outfits.find((o) => o.id === v) ?? null) : null;
  return (
    <LibButton
      label={f.label}
      value={item?.name ?? (v ? "picked" : "none")}
      tip={f.tip}
      readOnly={ro}
      onClick={() => env?.openFinder(f.what, item?.url ?? null, (it) => set(it ? it.id : null))}
    />
  );
}

/** the people input (the Video's characters): character · outfit (the Library) · the face / body / outfit thumbnails */
function PeopleField({ f }: { f: Extract<NodeField, { k: "people" }> }) {
  const env = useNodeEnv();
  if (!env) return null;
  const people = readPeople(env.values[f.input]);
  const p0 = people[0];
  const ch = p0 ? env.characters.find((c) => c.id === p0.characterId) : undefined;
  const outfit = outfitOf(p0, ch, env.outfits);
  const setPeople = (next: PersonValue[]) => env.setValue(f.input, next);
  const options = env.characters.map((c) => ({ value: c.id, label: c.name }));
  const thumbs = ch ? [defaultAsset(ch, "face")?.url, defaultAsset(ch, "body")?.url, outfit?.url].filter((x): x is string => !!x) : [];
  return (
    <>
      <SelectRow
        label="character"
        value={ch?.name ?? "—"}
        options={options}
        current={p0?.characterId}
        readOnly={env.readOnly}
        onPick={(id) => setPeople(people.length ? people.map((x, k) => (k === 0 ? { characterId: String(id) } : x)) : [{ characterId: String(id) }])}
      />
      {ch && (
        <LibButton
          label="outfit"
          value={outfit?.name ?? OWN_CLOTHES}
          tip="Pick in the Library · opens in “outfits”"
          readOnly={env.readOnly}
          onClick={() => env.openFinder("outfit", outfit?.url ?? null, (it) => setPeople(people.map((x, k) => (k === 0 ? { ...x, outfitId: it ? it.id : null } : x))), ch.name)}
        />
      )}
      {thumbs.length > 0 && (
        <span className="hw-f thumbs">
          {thumbs.map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={thumbUrl(u, 200)} onError={thumbFallback} alt="" draggable={false} />
          ))}
        </span>
      )}
    </>
  );
}

function CharacterField({ f }: { f: Extract<NodeField, { k: "character" }> }) {
  const env = useNodeEnv();
  if (!env) return null;
  const v = env.values[f.input];
  const ch = typeof v === "string" ? env.characters.find((c) => c.id === v) : undefined;
  const av = ch ? characterAvatar(ch) : null;
  return (
    <>
      <SelectRow label="character" value={ch?.name ?? "—"} options={env.characters.map((c) => ({ value: c.id, label: c.name }))} current={v} readOnly={env.readOnly} onPick={(id) => env.setValue(f.input, String(id))} />
      {av && (
        <span className="hw-f thumbs">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(av, 200)} onError={thumbFallback} alt="" draggable={false} />
        </span>
      )}
    </>
  );
}

/** + input / + output (§8.8): a small inline form — a name and a type — that adds a port to the script's declaration */
function AdaptRow({ step }: { step: string }) {
  const env = useNodeEnv();
  const [form, setForm] = useState<null | { side: "inputs" | "outputs"; key: string; type: string }>(null);
  if (form)
    return (
      <form
        className="hw-adapt form"
        onSubmit={(e) => {
          e.preventDefault();
          const key = form.key.trim();
          if (key) env?.addScriptPort(step, form.side, key, form.type);
          setForm(null);
        }}
      >
        <input autoFocus value={form.key} placeholder={form.side === "inputs" ? "input name" : "output name"} aria-label="name" maxLength={40} onChange={(e) => setForm({ ...form, key: e.target.value.replace(/[^\w-]/g, "_") })} onKeyDown={(e) => e.key === "Escape" && setForm(null)} />
        <select value={form.type} aria-label="type" onChange={(e) => setForm({ ...form, type: e.target.value })}>
          {OUTPUT_TYPES.filter((t) => t !== "job" && t !== "any").map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button type="submit" className="chip">
          Add
        </button>
      </form>
    );
  return (
    <div className="hw-adapt">
      {!env?.readOnly && (
        <>
          <button type="button" className="chip" title={AGENT_WORDS.addInputTip} onClick={() => setForm({ side: "inputs", key: "", type: "text" })}>
            {AGENT_WORDS.addInput}
          </button>
          <button type="button" className="chip" title={AGENT_WORDS.addOutputTip} onClick={() => setForm({ side: "outputs", key: "", type: "text" })}>
            {AGENT_WORDS.addOutput}
          </button>
        </>
      )}
      <span className="sp" />
      <span className="by">
        <Spark />
        {AGENT_WORDS.byAgent}
      </span>
    </div>
  );
}

export function Field({ f, stepKey, onMore }: { f: NodeField; stepKey: string | null; onMore?: () => void }) {
  switch (f.k) {
    case "select":
      return <SelectField f={f} stepKey={stepKey} />;
    case "stepper":
      return <StepperField f={f} />;
    case "toggle":
      return <ToggleField f={f} />;
    case "line":
      return <LineField f={f} />;
    case "text":
      return <TextField f={f} />;
    case "code":
      return <CodeBox text={f.text} />;
    case "value":
      return (
        <div className="hw-f val">
          <span className="l">{f.label}</span>
          <span className="v">{f.text}</span>
        </div>
      );
    case "lib":
      return <LibField f={f} />;
    case "media":
      return <MediaInputField f={f} />;
    case "people":
      return <PeopleField f={f} />;
    case "character":
      return <CharacterField f={f} />;
    case "preview":
      return (
        <span className="hw-f preview" style={{ width: f.w, height: f.h }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(f.url, 400)} onError={thumbFallback} alt="" draggable={false} />
        </span>
      );
    case "thumbs":
      return (
        <span className="hw-f thumbs">
          {f.srcs.map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={thumbUrl(u, 200)} onError={thumbFallback} alt="" draggable={false} />
          ))}
        </span>
      );
    case "note":
      return <span className="hw-f note">{f.text}</span>;
    case "adapt":
      return <AdaptRow step={f.step} />;
    case "more":
      return (
        <button type="button" className="hw-f more" onClick={onMore}>
          {f.open ? "fewer" : `+ ${f.n} more`}
        </button>
      );
  }
}
