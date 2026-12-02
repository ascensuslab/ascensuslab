"use client";

// MP1 (2026-12-02, the owner on a running Character swap try: "When we are at a meta prompt, I don't know what's
// happening here. There are two text boxes that I can barely see … I still want to have the freedom to go back and maybe
// change the prompt. Maybe even change the meta prompt, right? Like, what goes to the guy."): Character swap's Meta
// prompt step shown on the STAGE as a flow, top to bottom, each block with one plain line —
//   1 Looks at     the pictures Neon is sent, each labelled; the match in words
//   2 Meta prompt  what Neon is told: its Instructions (the system prompt) and its Ask (the user message), large and
//                  editable in place, the changed words marked. MP2 (the owner: "the template should actually be the
//                  instruction, the ask is very simple"): the Template menu sits on the Instructions and replaces
//                  them; the Ask is the small field under them
//   3 Result       what Neon wrote: large, editable in place, its words counted, Copy
// A button only after a change: the meta prompt edited → Write with this (Neon alone, the same pictures; its words land
// in the Result as a draft); the Result edited → the try's Next row (Swap again). Running: 1 and 2 shown, read only; 3
// "Being written". The Swap step's prompt the same way (SwapPromptView, behind the stage's Picture | Prompt switch).
// Used by the picture try (SwapTry) and the video try's swap steps (SwapVideoTry); the Carousel engine reuses it next.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { fillTemplate, lookWords } from "@/lib/studio/helper";
import { SWAP_PRICES, usd, type SwapStepState } from "@/lib/studio/characterSwap";
import type { SwapMatch } from "@/lib/characterSwap/templates";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { Media, zoomProps } from "../shared";
import { ToolIcon } from "../toolIcons";
import { pollCall, startCall } from "../calls";
import { readJson } from "../tools/store";
import { NeonTemplateMenu, PromptTemplateMenu } from "../tools/TemplateMenu";
import { Words } from "./SwapTry";
import { InputsRow, type InputItem } from "./InputsRow";

/** the meta prompt as Neon gets it: its instructions (the system prompt; "" = none) and its ask (the user message) */
export type MetaText = { system: string; ask: string };
/** the meta prompt's draft on a try: the texts as edited, the template picked, and what Write with this last sent */
export type MetaEdit = { system?: string; ask?: string; template?: string | null; wrote?: string };
export const metaOf = (base: MetaText, e: MetaEdit): MetaText => ({ system: e.system ?? base.system, ask: e.ask ?? base.ask });
const keyOf = (m: MetaText): string => `${m.system.trim()}\u0000${m.ask.trim()}`;

/** the match in plain words, under the pictures */
export const MATCH_LINES: Readonly<Record<SwapMatch, string>> = {
  body: "Body match: writes the scene with her own body",
  pose: "Pose match: writes the scene as the picture shows it",
};
/** the labels of the pictures Neon is sent (the picture, then her bust and body for Body match) */
export const LOOK_LABELS = ["The picture", "Her bust", "Her body"] as const;
/** the labels of what Seedream is sent, in order (the first is the room-only map for Body match) */
export const sentLabels = (body: boolean): string[] => [body ? "The room-only depth map" : "The depth map", "Her face", "Her bust", "Her body"];

/** her look as a template writes her in: the words kept for her (Prompt's look editor), else the run's look (hers,
 *  from her page; none = "") */
const lookOf = (characterId: unknown, runLook: unknown): string => {
  const looks = readJson("studio-helper:looks:v1") as Record<string, string> | null;
  return (typeof characterId === "string" && looks?.[characterId]) || lookWords(runLook);
};
const wordCount = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

/** the meta prompt's draft and Write with this: Neon alone with the edited meta prompt (the definition the try builds);
 *  its words → `onText` (the try's Result draft). A failed write lets the button show again. */
export function useMetaPrompt(model: string) {
  const [meta, setMeta] = useState<MetaEdit>({});
  const [writing, setWriting] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const write = async (m: MetaText, definition: WorkflowDefinition, onText: (text: string) => void) => {
    if (writing) return;
    const key = keyOf(m);
    const id = crypto.randomUUID();
    const fail = (detail: string) => {
      setMeta((e) => (e.wrote === key ? { ...e, wrote: undefined } : e));
      toast({ kind: "err", title: "Not written", detail });
    };
    setWriting(true);
    setMeta((e) => ({ ...e, wrote: key }));
    const why = await startCall({ id, definition, inputs: {}, note: "Studio · Character swap · Meta prompt again", studio: { v: 1, page: "swap-step", model } }, "openrouter");
    if (why) {
      setWriting(false);
      return fail(why);
    }
    pollCall(id, () => live.current, (c) => {
      setWriting(false);
      const text = typeof c?.outputs?.text === "string" ? c.outputs.text.trim() : "";
      if (text) onText(text);
      else fail(c?.error ?? "Neon gave no words in time.");
    });
  };
  return { meta, setMeta, writing, write };
}

function Head({ no, title, line, children }: { no?: number; title: string; line: string; children?: ReactNode }) {
  return (
    <div className="cs-bhd">
      {no ? <span className="cs-bno">{no}</span> : null}
      <b>{title}</b>
      <span className="m">{line}</span>
      {children ? <span className="ctl">{children}</span> : null}
    </div>
  );
}

/** what a model is sent, labelled: a picture opens THE lightbox at it on a click; a clip plays in place (its controls) */
export type LookItem = { url: string; label: string; kind?: "image" | "video" };
function Pictures({ list, onZoom, onRemove }: { list: readonly LookItem[]; onZoom?: (url: string) => void; onRemove?: (i: number) => void }) {
  return (
    <div className="cs-looks">
      {list.map((l, i) => (
        <figure key={`${l.url}-${i}`} className={`cs-lk${l.kind === "video" ? " vid" : ""}`}>
          {l.kind === "video" ? (
            <span className="pic">
              <Media url={l.url} kind="video" big />
            </span>
          ) : (
            <span className="pic" {...(onZoom ? zoomProps(() => onZoom(l.url), l.label) : {})}>
              <Media url={l.url} kind="image" />
            </span>
          )}
          {onRemove ? (
            <button type="button" className="cs-lkx" onClick={() => onRemove(i)} aria-label={`Remove ${l.label}`} title="Leave it out">
              {Icon.x(9)}
            </button>
          ) : null}
          <figcaption>{l.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="bp-hbtn"
      onClick={() => {
        void navigator.clipboard?.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
    >
      {copied ? Icon.check(11) : ToolIcon.copy(12)} {copied ? "Copied" : "Copy"}
    </button>
  );
}

export type MetaPromptProps = {
  /** what Neon is sent, labelled (pictures; the Motion prompt's clip) */
  looks: readonly LookItem[];
  /** the blocks' lines where they differ from the swap's (the Motion prompt: "The clip …", "Goes to Wan …") */
  lines?: { looks?: string; result?: string };
  /** a picture clicked → THE lightbox at it */
  onZoom?: (url: string) => void;
  /** the match in plain words (null = none to say) */
  matchLine: string | null;
  /** the meta prompt as the try sent it */
  base: MetaText;
  /** the template the try's words are, on the menu until another is picked ("Body match") */
  template: string | null;
  characterId: unknown;
  /** the run's look (inputs.look: hers from her page, none = absent) */
  runLook: unknown;
  meta: MetaEdit;
  onMeta: (f: (e: MetaEdit) => MetaEdit) => void;
  writing: boolean;
  onWrite: (m: MetaText) => void;
  /** the step's state; `line` = its row's words (a failed step's reason, "Not used: …", "Cancelled") */
  state: SwapStepState;
  /** the try is running: a step still waiting will be written (a cancelled or held try's waiting step will not) */
  live: boolean;
  line: string;
  /** what Neon wrote (the try's) and its draft */
  result: { base: string; value: string; onChange: (v: string) => void };
};

/** the Meta prompt step on the stage: Looks at · Meta prompt · Result */
export function MetaPromptStep(p: MetaPromptProps) {
  const busy = p.state === "running" || (p.state === "waiting" && p.live);
  const cur = metaOf(p.base, p.meta);
  const changed = keyOf(cur) !== keyOf(p.base);
  const look = lookOf(p.characterId, p.runLook);
  // the meta prompt changed: its buttons show under it, and come into sight when they sit just below the view (typing in
  // the Ask) — never a jump away from words being typed higher up (the Instructions)
  const foot = changed && !busy;
  const draft = keyOf(cur);
  const footRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = footRef.current;
    if (!foot || !el) return;
    let sc = el.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    const below = el.getBoundingClientRect().bottom - (sc ? sc.getBoundingClientRect().bottom : window.innerHeight);
    if (below > 0 && below < 160) el.scrollIntoView({ block: "nearest" });
  }, [foot, draft]);
  const hasResult = !!(p.result.base || p.result.value);
  return (
    <div className="cs-flow">
      <div className="cs-flowin">
        <section className="cs-blk" aria-label="Looks at">
          <Head no={1} title="Looks at" line={p.lines?.looks ?? "The pictures Gemini 4 Neon is sent"} />
          <div className="cs-lkrow">
            <Pictures list={p.looks} onZoom={p.onZoom} />
            {p.matchLine ? <p className="cs-bnote">{p.matchLine}</p> : null}
          </div>
        </section>

        <section className="cs-blk" aria-label="Meta prompt">
          <Head no={2} title="Meta prompt" line="What Gemini 4 Neon is told to do with them" />
          <div className="cs-mpanel">
            <div className="cs-mpart">
              <div className="cs-mlab">
                <span>Instructions</span>
                <span className="n">{wordCount(cur.system)} words</span>
                {busy ? null : (
                  <span className="ctl">
                    <NeonTemplateMenu
                      value={p.meta.template !== undefined ? p.meta.template : p.template}
                      onPick={(x) => p.onMeta((e) => (x ? { ...e, template: x.name, system: fillTemplate(x.text, { look, note: "" }) } : { ...e, template: null, system: undefined }))}
                    />
                  </span>
                )}
              </div>
              <Words grow base={p.base.system} value={cur.system} readOnly={busy} label="Instructions: what Neon is told" onChange={(v) => p.onMeta((e) => ({ ...e, system: v }))} />
            </div>
            <div className="cs-mpart cs-mask">
              <div className="cs-mlab">
                <span>Ask</span>
                <span className="n">the short request sent with the pictures</span>
              </div>
              <Words grow base={p.base.ask} value={cur.ask} readOnly={busy} label="Ask: what Neon is asked" onChange={(v) => p.onMeta((e) => ({ ...e, ask: v }))} />
            </div>
          </div>
          {foot ? (
            <div ref={footRef} className="cs-bft">
              <button type="button" className="bp-hbtn" onClick={() => p.onMeta(() => ({}))}>
                Put it back
              </button>
              {keyOf(cur) !== p.meta.wrote || p.writing ? (
                <button type="button" className="bp-gen cs-write" disabled={p.writing} onClick={() => p.onWrite(cur)} title="Gemini 4 Neon writes the Result again with this meta prompt and the same inputs; you read it, then run it again">
                  {ToolIcon.again(13)} {p.writing ? "Writing…" : "Write with this"} <span className="pr">≈ {usd(SWAP_PRICES.neon)}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="cs-blk" aria-label="Result">
          <Head no={3} title="Result" line={p.lines?.result ?? "Goes into the Swap prompt as the scene"}>
            {hasResult && !busy ? (
              <>
                <span className="m">{p.writing ? "Writing…" : `${wordCount(p.result.value)} words`}</span>
                <CopyButton text={p.result.value} />
              </>
            ) : null}
          </Head>
          {busy ? (
            <div className="cs-wskel">
              <span className="rs-skel" />
              <span className="t">Being written</span>
            </div>
          ) : hasResult ? (
            <div className={`cs-res${p.writing ? " busy" : ""}`}>
              <Words grow base={p.result.base} value={p.result.value} readOnly={p.writing} label="Result: what Neon wrote" onChange={p.result.onChange} />
            </div>
          ) : (
            <p className="cs-bnote">{p.line}</p>
          )}
        </section>
      </div>
    </div>
  );
}

/** the Swap step's prompt on the stage: what Seedream is sent, then the prompt, large and editable (edited → Swap
 *  again in the Next row); the Template menu puts a prompt template in */
export function SwapPromptView(p: {
  sent: readonly LookItem[];
  onZoom?: (url: string) => void;
  /** SS1: the pictures editable (InputsRow: numbered, drop to replace or add, × to remove, drag to move) — the row's
   *  id on the page and the new list; absent = shown as they are */
  inputs?: { id: string; onChange: (items: InputItem[]) => void; readOnly?: boolean };
  base: string;
  value: string;
  onChange: (v: string) => void;
  template: string | null;
  /** a template picked; null = None (the try's own prompt back) */
  onTemplate: (t: { name: string; prompt: string } | null) => void;
  /** words over the blocks (the try stopped before the swap: what to do here) */
  note?: string | null;
}) {
  return (
    <div className="cs-flow">
      <div className="cs-flowin">
        {p.note ? <p className="cs-stopnote">{p.note}</p> : null}
        {p.sent.length || p.inputs ? (
          <section className="cs-blk" aria-label="Sent with it">
            <Head title="Sent with it" line={p.inputs && !p.inputs.readOnly ? "The pictures Seedream 5.5 Edit is sent, in order: the prompt's Image 1, 2 …" : "The pictures Seedream 5.5 Edit is sent"} />
            {p.inputs ? <InputsRow id={p.inputs.id} items={p.sent} onChange={p.inputs.onChange} readOnly={p.inputs.readOnly} onZoom={p.onZoom} /> : <Pictures list={p.sent} onZoom={p.onZoom} />}
          </section>
        ) : null}
        <section className="cs-blk" aria-label="Prompt">
          <Head title="Prompt" line="What Seedream 5.5 Edit is told">
            <PromptTemplateMenu value={p.template} onPick={p.onTemplate} />
            <CopyButton text={p.value} />
          </Head>
          <Words grow base={p.base} value={p.value} label="The swap prompt" onChange={p.onChange} />
        </section>
      </div>
    </div>
  );
}

/** the Video step's Prompt (12-02, the owner: "in the final video i need to see also the wan 3.0 inputs … same way it does
 *  with normal swapping"): what Wan 3.0 Prime was sent, read from the run — its pictures and clip, labelled; the prompt
 *  word for word (read only, Copy); the settings it was given */
export function WanPromptView(p: {
  sent: readonly LookItem[];
  onZoom?: (url: string) => void;
  prompt: string;
  /** the prompt as the run wrote it (changed words marked against it) */
  base?: string;
  settings: readonly { k: string; v: string }[];
  /** KP3: editable (stopped before the video, or made): the prompt, the inputs (remove; the shared input row once it lands) */
  onPrompt?: (v: string) => void;
  onInputs?: (list: LookItem[]) => void;
}) {
  const edit = p.onInputs;
  return (
    <div className="cs-flow">
      <div className="cs-flowin">
        {p.sent.length ? (
          <section className="cs-blk" aria-label="Sent with it">
            <Head title="Sent with it" line="What Wan 3.0 Prime is sent" />
            <Pictures list={p.sent} onZoom={p.onZoom} onRemove={edit ? (i) => edit(p.sent.filter((_, j) => j !== i)) : undefined} />
          </section>
        ) : null}
        <section className="cs-blk" aria-label="Prompt">
          <Head title="Prompt" line="What Wan 3.0 Prime is told">
            <CopyButton text={p.prompt} />
          </Head>
          <Words grow readOnly={!p.onPrompt} base={p.base ?? p.prompt} value={p.prompt} label="The video prompt" onChange={p.onPrompt ?? (() => {})} />
        </section>
        {p.settings.length ? (
          <section className="cs-blk" aria-label="Settings">
            <Head title="Settings" line="What else it was given" />
            <dl className="cs-wanset">
              {p.settings.map((x) => (
                <div key={x.k}>
                  <dt>{x.k}</dt>
                  <dd>{x.v}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** the Swap step's stage: Picture | Prompt on top, then the one picked (the Video step: Video | Prompt — `first`) */
export function StageSwitch({ prompt, onPick, children, first = "Picture" }: { prompt: boolean; onPick: (prompt: boolean) => void; children: ReactNode; first?: string }) {
  return (
    <div className="cs-swst">
      <Seg
        label="On the stage"
        value={prompt ? "prompt" : "picture"}
        options={[
          { value: "picture", label: first },
          { value: "prompt", label: "Prompt" },
        ]}
        onPick={(v) => onPick(v === "prompt")}
      />
      {children}
    </div>
  );
}
