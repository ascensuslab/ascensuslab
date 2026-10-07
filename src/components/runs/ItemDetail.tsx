"use client";

// One item of a run, in the rail (slice U3, 2026-10-07 — CHANGES.md "Run view › Row click → item detail"; the batch
// monitor's WanItemDetail generalised): "← Run", "c-008 · item 8 of 12" + its status, the source → the output 96×170,
// the file · the length; **Steps** — one card per step that takes time or money with what it gave ("video · 0:13 ·
// 480p · $0.80 · your key"), a free step none unless it failed (FR, 2026-10-07: its error on its card); the
// failure in --bad-soft; "Prompt that shipped" + Copy ("Prompt preview · not sent" before a paid step took it); the
// foot Run again (done) / Retry (failed) · Reuse — both open the Run sheet with this item's values (the engine has no
// retry of a failed run: a run again is a new run). One run: the rail opens on its only item, without "← Run", and
// carries the run's own links (Save as preset · Cancel run while it is live). Phone: a bottom sheet.
// RAW (slice S4a, 2026-10-07 — docs/WORKFLOWS_RAW.md "What a run shows"; Daniel: "we have to see every call exactly how it
// is"): after Steps, per LLM step in order a fold "Who is who · what went in" (the request as sent: the facts, the system
// text, the user message's parts) and "what came out" (the raw answer, "finish stop · 1210 → 14 tokens · $0.0042"); per
// script step "Build the who-message · inputs → outputs" (JSON; its inputs read on demand). Closed, except the step whose
// cell was clicked (`focusStep`). "Prompt that shipped" stays for the paid step (the Wan prompt). Same folds on the phone.

import { useEffect, useState } from "react";
import SidePanel from "@/components/ui/SidePanel";
import { toast } from "@/components/ui/feedback";
import { MediaThumb, WorkingTint } from "@/components/runs/RunRows";
import { CallFold, CallRequest, CallResponse, JsonBlock } from "@/components/runs/CallBlocks";
import { useStepInputs } from "@/components/runs/useRunData";
import {
  fileOf,
  itemCalls,
  itemId,
  itemMoney,
  itemReason,
  itemStatus,
  lengthOf,
  outputOf,
  promptOf,
  sourceOf,
  stepCards,
  type RunItem,
  type RunModel,
} from "@/components/runs/runModel";

export type ItemActions = {
  onBack: (() => void) | null;
  onOpen: (index: number) => void;
  onRunAgain: (it: RunItem) => void;
  onReuse: (it: RunItem) => void;
  /** one run: the run's own links */
  onSavePreset?: () => void;
  onCancel?: (() => void) | null;
  onContinue?: (() => void) | null;
};

/** a step with nothing stored yet, in words */
const callState = (status: string, error: string | null): string =>
  status === "failed" ? (error ? `failed — ${error}` : "failed") : status === "running" ? "running…" : status === "skipped" || status === "cancelled" ? "skipped" : status === "done" ? "nothing stored" : "not reached yet";

export default function ItemDetail({
  m,
  it,
  noun,
  names,
  now,
  a,
  phone,
  focusStep = null,
}: {
  m: RunModel;
  it: RunItem;
  noun: string;
  names: Readonly<Record<string, string>>;
  now: number;
  a: ItemActions;
  phone: boolean;
  /** a step cell was clicked: its folds open (and come into view) */
  focusStep?: { key: string; at: number } | null;
}) {
  const st = itemStatus(it);
  const src = sourceOf(m.def, it.values, it.own);
  const out = it.status === "done" ? outputOf(m.def, it) : null;
  const working = it.status === "running" || it.status === "queued" || it.status === "paused";
  const failed = it.status === "failed";
  const reason = itemReason(it);
  const len = lengthOf(it);
  const prompt = promptOf(it);
  const cards = stepCards(it, m.def, { now, names });
  const charged = itemMoney(it).keyUsd > 0;
  const id = itemId(it.index, noun);
  // the folds: closed, except the clicked step's
  const foldsOf = (key: string | null) => new Set(key ? [`${key}:in`, `${key}:out`, `${key}:io`] : []);
  const [open, setOpen] = useState<Set<string>>(() => foldsOf(focusStep?.key ?? null));
  const [seen, setSeen] = useState(focusStep);
  if (focusStep !== seen) {
    setSeen(focusStep);
    if (focusStep) setOpen((o) => new Set([...o, ...foldsOf(focusStep.key)]));
  }
  useEffect(() => {
    if (!focusStep) return;
    const t = setTimeout(() => document.querySelector(`.st-rv-item [data-call="${CSS.escape(focusStep.key)}:in"], .st-rv-item [data-call="${CSS.escape(focusStep.key)}:io"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
    return () => clearTimeout(t);
  }, [focusStep]);
  const toggle = (k: string) => setOpen((o) => {
    const n = new Set(o);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });
  // a script's inputs: the run view carries them (StepView.inputs — Fable glue, 2026-10-07); an older view without them
  // is read on demand when the fold opens
  const scriptKeys = it.steps.filter((s) => s.kind === "script" && s.mapIndex === null && open.has(`${s.key}:io`) && !("inputs" in s)).map((s) => s.key);
  const fetched = useStepInputs(it.runId, scriptKeys, it.steps.map((s) => s.status).join(""));
  const fromView = Object.fromEntries(it.steps.filter((s) => s.kind === "script" && s.mapIndex === null && "inputs" in s).map((s) => [s.key, (s as { inputs?: Record<string, unknown> | null }).inputs ?? null]));
  const calls = itemCalls(it, m.def, names, { ...fromView, ...fetched });
  const copy = () => {
    if (!prompt) return;
    void navigator.clipboard.writeText(prompt.text).then(
      () => toast({ kind: "ok", title: "Prompt copied" }),
      () => toast({ kind: "err", title: "Could not copy the prompt" }),
    );
  };
  return (
    <SidePanel bare className="st-mrail st-rv-item" phone={phone ? { open: true, onClose: a.onBack ?? (() => {}) } : undefined}>
      <div className="st-rv-railbody">
        {a.onBack && !phone && (
          <button type="button" className="st-link back" onClick={a.onBack} title="back to the run · esc">
            ← Run
          </button>
        )}
        <div className="hd">
          <span className="id num">{id}</span>
          <span className="of">
            item {it.index + 1} of {m.items.length}
          </span>
          <span className="st-spacer" />
          <span className={`st ${st.tone}`}>● {st.word}</span>
        </div>
        <div className="pair">
          <span className="t">{src && <MediaThumb m={src} />}</span>
          <span className="arr" aria-hidden>
            →
          </span>
          <span
            className={`t${out ? " done" : ""}${working ? " run" : ""}`}
            role={out ? "button" : undefined}
            tabIndex={out ? 0 : undefined}
            onClick={() => out && a.onOpen(it.index)}
          >
            {out ? (
              <>
                <MediaThumb m={out} hover />
                {out.video && <span className="play">▶</span>}
              </>
            ) : failed ? (
              <span className="wash" />
            ) : working ? (
              <WorkingTint it={it} src={src} />
            ) : null}
          </span>
        </div>
        {src && (
          <span className="file num" title={src.url}>
            {fileOf(src.url)}
            {len ? ` · ${len}` : ""}
          </span>
        )}
        <div className="steps">
          <span className="st-h">Steps</span>
          {cards.map((c) => (
            <div key={c.key} className={`card ${c.tone}`}>
              <div className="r1">
                <span className="n">{c.name}</span>
                {c.time && <span className="num t">{c.time}</span>}
              </div>
              {c.out && <span className="o">{c.out}</span>}
            </div>
          ))}
        </div>
        {calls.length > 0 && (
          <div className="calls">
            {calls.map((c) =>
              c.kind === "llm" ? (
                <div key={c.key} className="calls">
                  <CallFold id={`${c.key}:in`} title={c.inLabel} open={open.has(`${c.key}:in`)} onToggle={() => toggle(`${c.key}:in`)}>
                    {c.call ? <CallRequest cv={c.call} json={it.steps.find((s) => s.key === c.key && s.mapIndex === null)?.outputs?.request} /> : <span className="st-call-none">{callState(c.status, c.error)}</span>}
                  </CallFold>
                  <CallFold id={`${c.key}:out`} title={c.outLabel} sub={c.title} open={open.has(`${c.key}:out`)} onToggle={() => toggle(`${c.key}:out`)}>
                    {c.call ? <CallResponse cv={c.call} /> : <span className="st-call-none">{callState(c.status, c.error)}</span>}
                  </CallFold>
                </div>
              ) : (
                <CallFold key={c.key} id={`${c.key}:io`} title={c.ioLabel} open={open.has(`${c.key}:io`)} onToggle={() => toggle(`${c.key}:io`)}>
                  {c.io?.inputs && <JsonBlock label="inputs" box={c.io.inputs} what="Inputs" />}
                  {c.io?.outputs ? <JsonBlock label="outputs" box={c.io.outputs} what="Outputs" /> : <span className="st-call-none">{callState(c.status, c.error)}</span>}
                </CallFold>
              ),
            )}
          </div>
        )}
        {failed && reason && (
          <div className="whybox">
            {charged ? "failed" : "failed · nothing charged"} — {reason}
          </div>
        )}
        {prompt && (
          <div className="prompt">
            <div className="ph">
              <span className="st-h">{prompt.shipped ? "Prompt that shipped" : "Prompt preview · not sent"}</span>
              <span className="st-spacer" />
              <button type="button" className="st-link" onClick={copy}>
                Copy
              </button>
            </div>
            <div className="txt" tabIndex={0}>
              {prompt.text}
            </div>
          </div>
        )}
      </div>
      <div className="st-rv-railfoot">
        <div className="row">
          <button type="button" className="st-mbtn primary" onClick={() => a.onRunAgain(it)}>
            {failed ? "Retry" : "Run again"}
          </button>
          <button type="button" className="st-mbtn" onClick={() => a.onReuse(it)}>
            Reuse
          </button>
        </div>
        {a.onContinue && (
          <button type="button" className="st-mbtn" onClick={a.onContinue}>
            Continue
          </button>
        )}
        {(a.onSavePreset || a.onCancel) && (
          <div className="links">
            {a.onSavePreset && (
              <button type="button" className="st-link" onClick={a.onSavePreset}>
                Save as preset
              </button>
            )}
            {a.onCancel && (
              <button type="button" className="st-link" onClick={a.onCancel}>
                Cancel run
              </button>
            )}
          </div>
        )}
      </div>
    </SidePanel>
  );
}
