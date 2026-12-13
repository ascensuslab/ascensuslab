// LS1 (2026-12-13, the owner: "we see all the steps, we see what was used, how, the kind of timeline of the event … and it
// should be in real time"): the shape of an engine try's steps, as the shared list (components/studio/play/steps/LiveSteps)
// shows them — Character swap, Motion control and Seedance creative each map their run to it. PURE (no component, no
// CSS: the goldens load it under tsx).

export type LiveStepState = "done" | "running" | "waiting" | "failed" | "reused";
export type LiveMedia = { url: string; kind: "image" | "video"; label?: string };
export type LiveRow = { label: string; value: string };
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
  /** LS3c: the references `text` names, when they are not `media` (the 3D previs shows what it made; its prompt names
   *  the clip it was given). Show <text> lists these, else `media`. */
  refs?: readonly LiveMedia[];
  /** the text's name where it differs from the step's ("Full prompt", "Scene") */
  textLabel?: string;
  /** what it was set to (a video step's settings: Resolution · 720p) */
  rows?: readonly LiveRow[];
  usd?: number | null;
  /** ISO times: running = the live time since it started; done = how long it took */
  startedAt?: string | null;
  finishedAt?: string | null;
  /** why it did not work */
  error?: string | null;
  /** LS3: the step whose model makes the output — it stands out ("what the model got") */
  main?: boolean;
  /** LS3: "Open in HappyWan": that model on its own in the Studio with exactly these inputs (the list's `onOpen(key)`;
   *  nothing runs) */
  open?: { label: string; title?: string };
};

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
