"use client";

// A run's detail (2026-10-07, docs/MODELS.md §5 "As built — F"; CHANGES.md "Models › Run detail", the look
// Models.dc.html's lightbox): THE lightbox (MediaLightbox — the stage, the strip over this model's runs, ← → esc, D, R),
// its rail written here — the run's name, "status · when · who" (agent · <token> | you), "↗ sent · agent · mac · 6 Oct
// 09:05" when it was marked sent (History's dim line — readSent / sentTitle, src/lib/jobNotes.ts; no Mark button here);
// Cost "$0.48 · on your key" ("$0 · nothing charged" when it failed); Time; Length (a video); the **Why** fold (slice G's
// RailBits.WhyFold over jobNotes — the note and its author; closed one line, open all of it); the **Inputs sent N** fold
// (params.run.inputs as label / value pairs — a file as a 64 px still); Reuse
// (closes, picks the model, fills the form from params.run.inputs — the page does it) · Download (every output).
// A video plays with sound on the stage — the only place (MediaLightbox). A sound's stage is History's (runStageOf: the
// glyph + <audio controls>); a failed run's stage says "failed · nothing charged" and the reason verbatim.

import { useState, type ReactNode } from "react";
import { WhyFold } from "@/components/studio/RailBits";
import { jobNotes, readSent, sentTitle } from "@/lib/jobNotes";
import type { Job } from "@/lib/jobs";
import { readRunParams, type CatalogModel } from "@/lib/models/types";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { runLightboxItem, runStageOf } from "@/components/history/GenerationsScope";
import { downloadUrl } from "@/lib/download";
import { posterUrlOf } from "@/lib/poster";
import { Preview } from "@/components/models/FieldRow";
import { PlugGlyph, rowLikeOf } from "@/components/models/ModelRuns";
import { WORDS, runAgent, runCostText, runFiles, runLength, runStage, runTime, runWhen } from "@/components/models/modelsView";

/** a run as the lightbox's item: done → its output 0 (History's helper: a sound has no strip picture); else its word */
export function runItemOf(j: Job): LightboxItem {
  const stage = runStage(j);
  if (stage === "done") {
    const it = runLightboxItem(rowLikeOf(j));
    if (it) return { ...it, id: j.id, ...(it.video && it.url ? { poster: posterUrlOf(it.url) } : {}) };
  }
  return { id: j.id, statusWord: stage === "failed" ? WORDS.failed : stage };
}

/** "negative_prompt" → "Negative prompt" (a run's input when the model's own label is not at hand) */
const human = (k: string) => {
  const s = k.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** the rail's facts: Cost · Time · Length */
export function runFacts(j: Job): { k: string; v: string }[] {
  const run = readRunParams(j.params);
  const failed = runStage(j) === "failed";
  const out: { k: string; v: string }[] = [{ k: "Cost", v: failed ? `$0 · ${WORDS.nothing}` : `${runCostText(j)} · ${WORDS.onKey}` }];
  const t = runTime(j);
  if (t) out.push({ k: "Time", v: t });
  const len = run?.kind === "video" ? runLength(j) : null;
  if (len) out.push({ k: "Length", v: len });
  return out;
}

/** the rail's status line: "done · 18:41 · agent · mac" / "failed · nothing charged · 16:55 · you" */
export function runStatusLine(j: Job, now: number): string {
  const stage = runStage(j);
  const agent = runAgent(j);
  return [stage === "failed" ? WORDS.failed : stage, runWhen(j.startedAt, now), agent ? `agent · ${agent}` : "you"].join(" · ");
}

function Value({ k, v }: { k: string; v: unknown }): ReactNode {
  const files = runFiles({ [k]: v });
  if (files.length) {
    return (
      <span className="md-insf">
        {files.map((f, i) => (
          <span key={`${f.url}-${i}`} className="pic">
            <Preview url={f.url} width={200} />
          </span>
        ))}
      </span>
    );
  }
  const text = typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v);
  return <span className={`v${typeof v === "string" && /^(prompt|text|negative_prompt)$/.test(k) ? "" : " num"}`}>{text}</span>;
}

export function RunRail({ j, model, now }: { j: Job; model: CatalogModel | null; now: number }) {
  const run = readRunParams(j.params);
  const [inOpen, setInOpen] = useState(false);
  const agent = runAgent(j);
  const sent = readSent(j.params);
  const inputs = Object.entries(run?.inputs ?? {});
  const label = (k: string) => (model && run && model.id === run.model ? model.fields.find((f) => f.name === k)?.label : undefined) ?? human(k);
  return (
    <div className="md-lbr">
      <div className="hd">
        <b>{run?.name ?? model?.name ?? "Run"}</b>
        <span>
          {runStatusLine(j, now)}
          {agent && <PlugGlyph />}
        </span>
        {sent && (
          <span className="sent" data-run-sent>
            ↗ {sentTitle(sent)}
          </span>
        )}
      </div>
      <div className="facts">
        {runFacts(j).map((x) => (
          <div key={x.k}>
            <span>{x.k}</span>
            <b className="num">{x.v}</b>
          </div>
        ))}
      </div>
      {runStage(j) === "failed" && j.error && <p className="md-lberr">{j.error}</p>}
      <WhyFold notes={jobNotes(j.params)} />
      <button type="button" className={`md-insbtn${inOpen ? " open" : ""}`} aria-expanded={inOpen} onClick={() => setInOpen((o) => !o)}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M9 6l6 6-6 6" />
        </svg>
        Inputs sent <span className="n num">{inputs.length}</span>
      </button>
      {inOpen && (
        <div className="md-ins">
          {inputs.map(([k, v]) => (
            <div key={k}>
              <span className="k">{label(k)}</span>
              <Value k={k} v={v} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** every output of a run (image_urls, else params.run.outputs) */
export function runOutputs(j: Job): string[] {
  const urls = (j.images ?? []).filter((u): u is string => typeof u === "string" && !!u);
  if (urls.length) return urls;
  return (readRunParams(j.params)?.outputs ?? []).map((o) => o.url);
}

export default function ModelLightbox({
  runs,
  openId,
  onOpen,
  model,
  now,
  onReuse,
}: {
  runs: readonly Job[];
  openId: string | null;
  onOpen: (id: string | null) => void;
  model: CatalogModel | null;
  now: number;
  onReuse: (j: Job) => void;
}) {
  const items = runs.map(runItemOf);
  const byId = new Map(runs.map((j) => [j.id, j]));
  const reuse = (it: LightboxItem) => {
    const j = byId.get(it.id);
    if (j && readRunParams(j.params)) onReuse(j);
  };
  const download = async (j: Job) => {
    for (const u of runOutputs(j)) await downloadUrl(u);
  };
  return (
    <MediaLightbox
      items={items}
      openId={openId}
      onOpen={onOpen}
      kindLabel={(it) => readRunParams(byId.get(it.id)?.params)?.kind ?? "run"}
      keysLine="← → · R reuse · esc"
      renderMedia={(it) => {
        const j = byId.get(it.id);
        if (!j) return null;
        const stage = runStage(j);
        if (stage === "failed") {
          return (
            <div className="rs-lb-media md-lbfail" data-run-stage="failed">
              <b>{WORDS.failed}</b>
              {j.error && <span>{j.error}</span>}
            </div>
          );
        }
        return stage === "done" ? runStageOf(rowLikeOf(j)) : null;
      }}
      renderRail={(it) => {
        const j = byId.get(it.id);
        return j ? <RunRail key={j.id} j={j} model={model} now={now} /> : null;
      }}
      railFoot={(it) => {
        const j = byId.get(it.id);
        if (!j) return null;
        const outs = runOutputs(j);
        return (
          <div className="md-lbgo">
            <button type="button" className="reuse" onClick={() => reuse(it)} title="fill the form with this run’s inputs · R">
              Reuse
            </button>
            <button
              type="button"
              className="dl"
              disabled={!outs.length}
              onClick={() => void download(j)}
              title={outs.length > 1 ? `download all ${outs.length} outputs` : "download the original"}
            >
              Download
            </button>
          </div>
        );
      }}
      onReuse={reuse}
    />
  );
}
