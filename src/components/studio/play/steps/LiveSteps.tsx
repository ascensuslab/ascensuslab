"use client";

// CS3 (2026-12-13, the owner: "it's important that you see the progress like when the depth map is generated … when the
// full prompt is generated … once the final generation is done, we also have the option to see all the intermediate
// steps. But not edit them … you can see them, you can copy them"; 12:25Z: "we see all the steps, we see what was used,
// how, the kind of timeline of the event … and it should be in real time"): an engine try's steps as they happen, ONE
// list for every engine (Character swap first; Motion control and Seedance creative map their runs to the same shape).
// Each step: a mark (✓ done, pulsing amber running, grey ring waiting, failed), its name, one line (the model, its price,
// how long it ran or is running, or why it failed), what it used or made (pictures and videos that open in the shared
// Lightbox; a video shows its still with a play mark) and what it wrote (read in place in a small scrolling box, Copy).
// Nothing here changes or runs a step. A PURE view, free of any engine: the engine maps its run to `LiveStep`s.

import { Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { Elapsed, Media } from "../shared";
import { ToolIcon } from "../toolIcons";
import "./liveSteps.css";

export type LiveStepState = "done" | "running" | "waiting" | "failed" | "reused";
export type LiveMedia = { url: string; kind: "image" | "video"; label?: string };
export type LiveStep = {
  key: string;
  name: string;
  /** one line under the name: "Depth Anything V2", "DeepSeek V4.1 Flash · Room only" */
  line?: string | null;
  state: LiveStepState;
  /** what the step used or made (several: a video step's driver and her pictures), in order; each opens big */
  media?: readonly LiveMedia[];
  /** what the step wrote (read in place, copied whole) */
  text?: string | null;
  /** the text's name where it differs from the step's ("Full prompt", "Scene") */
  textLabel?: string;
  usd?: number | null;
  /** ISO times: running = the live time since it started; done = how long it took */
  startedAt?: string | null;
  finishedAt?: string | null;
  /** why it did not work */
  error?: string | null;
};

const MARK_WORDS: Record<LiveStepState, string> = { done: "Done", reused: "Done", running: "Running", waiting: "Waiting", failed: "Didn't work" };
/** "$0.054" · "$0.0055" · "$0.11" (a tenth of a cent below a dime; four places under a cent). Pure. */
export const liveUsd = (v: number): string => (v >= 0.1 ? `$${v.toFixed(2)}` : v > 0 && v < 0.01 ? `$${v.toFixed(4).replace(/0+$/, "")}` : `$${v.toFixed(3).replace(/0$/, "")}`);
/** how long a finished step took: "took 4 s" · "took 1 min 12 s"; null when its times are not known. Pure. */
export function tookOf(startedAt?: string | null, finishedAt?: string | null): string | null {
  const a = startedAt ? Date.parse(startedAt) : NaN;
  const b = finishedAt ? Date.parse(finishedAt) : NaN;
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  const s = Math.round((b - a) / 1000);
  return s < 60 ? `took ${s} s` : `took ${Math.floor(s / 60)} min ${s % 60} s`;
}

/** one step: its mark, name and line, what it used or made, its text under it */
export function LiveStepRow({ s, onZoom, all }: { s: LiveStep; onZoom?: (url: string, all: readonly LiveMedia[]) => void; all: readonly LiveMedia[] }) {
  const done = s.state === "done" || s.state === "reused";
  const media = s.media ?? [];
  const textName = s.textLabel ?? s.name;
  const copy = async () => {
    if (!s.text) return;
    try {
      await navigator.clipboard.writeText(s.text);
      toast({ kind: "ok", title: `${textName} copied` });
    } catch {
      toast({ kind: "err", title: "Not copied", detail: "The browser did not allow it." });
    }
  };
  const started = s.startedAt ? Date.parse(s.startedAt) : NaN;
  const took = done ? tookOf(s.startedAt, s.finishedAt) : null;
  const bits = [s.state === "failed" && s.error ? s.error : s.line, s.usd ? liveUsd(s.usd) : null, took].filter(Boolean) as string[];
  const thumb = (m: LiveMedia, i: number) => (
    <button key={`${m.url}-${i}`} type="button" className="th" onClick={() => onZoom?.(m.url, all)} aria-label={`See ${(m.label ?? s.name).toLowerCase()} bigger`} title={m.label ?? s.name}>
      <Media url={m.url} kind={m.kind} controls={false} />
      {m.kind === "video" ? <span className="pl">{Icon.play(10)}</span> : null}
    </button>
  );
  return (
    <div className={`ls-step${s.state === "waiting" ? " wait" : ""}${s.state === "failed" ? " bad" : ""}`}>
      <div className="r">
        <span className={`mk${done ? " ok" : s.state === "running" ? " run" : s.state === "failed" ? " bad" : ""}`} role="img" aria-label={MARK_WORDS[s.state]}>
          {done ? Icon.check(11) : s.state === "failed" ? "!" : null}
        </span>
        <span className="w">
          <b>{s.name}</b>
          <span>
            {bits.join(" · ") || MARK_WORDS[s.state]}
            {s.state === "running" && Number.isFinite(started) ? (
              <>
                {bits.length ? " · " : " "}
                <Elapsed since={started} />
              </>
            ) : null}
          </span>
        </span>
        {media.length === 1 ? thumb(media[0], 0) : s.text ? (
          <button type="button" className="bp-hbtn ls-copy" onClick={() => void copy()} title={`Copy ${textName.toLowerCase()}`}>
            {ToolIcon.copy(12)} Copy
          </button>
        ) : null}
      </div>
      {media.length > 1 ? <div className="ls-media">{media.map(thumb)}</div> : null}
      {s.text ? (
        <div className="ls-textwrap">
          {media.length === 1 ? (
            <div className="ls-texthd">
              <span>{textName}</span>
              <button type="button" className="bp-hbtn ls-copy" onClick={() => void copy()} title={`Copy ${textName.toLowerCase()}`}>
                {ToolIcon.copy(12)} Copy
              </button>
            </div>
          ) : null}
          <p className="ls-text" tabIndex={0} aria-label={textName}>
            {s.text}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** the list: "Steps" and the cost so far, then every step in the order it runs. `onZoom` gets the media clicked and
 *  every step's media in order (the shared Lightbox walks through them) */
export default function LiveSteps({ steps, total, onZoom }: { steps: readonly LiveStep[]; total?: string | null; onZoom?: (url: string, all: readonly LiveMedia[]) => void }) {
  const all = steps.flatMap((s) => s.media ?? []);
  return (
    <div className="ls-steps" aria-label="Steps">
      <div className="ls-hd">
        <span className="k">Steps</span>
        {total ? <span className="v">{total}</span> : null}
      </div>
      {steps.map((s) => (
        <LiveStepRow key={s.key} s={s} onZoom={onZoom} all={all} />
      ))}
    </div>
  );
}
