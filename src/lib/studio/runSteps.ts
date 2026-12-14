// LS2 (2026-12-13, the owner: "in motion control we have too little information … we should be able to see all the
// prompts, everything that was used in the process … the kind of timeline of the event … in real time, so generations
// don't feel like they're just stagnating"): an engine try's run read as the shared step list (lib/studio/liveSteps.ts)
// — Motion control (HappyWan) and Seedance creative. Each step its state, what it used or made (the clip, the driver,
// the depth map, the 3D previs, her pictures in the order the model got them), what it wrote (the scene, the full
// prompt as sent, Neon's draft and the checker's problems), its settings, model, time and cost; the steps still to come
// wait in order (read from the run's own inputs: the Control, the Scene tick). View only. PURE.

import { HW_BODY_PARTS, HW_REF_NAMES, HW_STEP, hwBodyWordsOf, hwControlOf, hwHasScene, hwImagesOf, hwIsDepth, hwModelName, type HwBody, type HwControl, type HwOutfit, type HwRefs } from "@/lib/happywan/model";
import { SC_STEP } from "@/lib/seedanceCreative/model";
import { HW_ENGINE } from "@/lib/studio/happywanEngine";
import { SC_ENGINE } from "@/lib/studio/seedanceCreative";
import { fieldWords, settingValueOf } from "@/lib/studio/sentView";
import { normalizeTags } from "@/lib/studio/tags";
import type { LiveMedia, LiveRow, LiveStep, LiveStepState } from "@/lib/studio/liveSteps";

type Obj = Record<string, unknown>;
/** a step row as the browser reads it (workflow_steps, RLS select-own) */
export type StepRead = {
  key: string;
  status: string;
  usd: number;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  inputs: Obj | null;
  outputs: Obj | null;
};
/** a step's cost: its row's (an LLM step), else what its outputs say (a model step settles its price there). Pure. */
export function usdOfRow(rowUsd: unknown, outputs: Obj | null): number {
  const a = Number(rowUsd);
  if (Number.isFinite(a) && a > 0) return a;
  const b = Number(outputs?.usd);
  return Number.isFinite(b) && b > 0 ? b : 0;
}
/** RI2 (2026-12-14): the run's wait for the worker — when it was made, when the worker took it (null: not yet), and,
 *  while it waits, the account's runs going and the ones made before it still waiting (the browser's read, RLS) */
export type RunQueue = { createdAt: string | null; startedAt: string | null; going: number; ahead: number };
/** the run as the list reads it: its inputs (what the press asked), its step rows, whether it has ended, its wait */
export type RunRead = { inputs: Obj; steps: readonly StepRead[]; ended: boolean; queue?: RunQueue | null };

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const urls = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isUrl) : []);
const VIDEO_RE = /\.(mp4|mov|webm|m4v|mkv)(\?|$)/i;
const kindOf = (url: string): LiveMedia["kind"] => (VIDEO_RE.test(url) ? "video" : "image");
const out = (r: StepRead | undefined, k: string): unknown => (r?.outputs ? r.outputs[k] : undefined);
const inp = (r: StepRead | undefined, k: string): unknown => (r?.inputs ? r.inputs[k] : undefined);
/** a step's made file: its `url`, else its `video` */
const madeUrl = (r: StepRead | undefined): string | null => {
  const u = out(r, "url");
  if (isUrl(u)) return u;
  const v = out(r, "video");
  return isUrl(v) ? v : null;
};
const one = (url: string | null, label: string): LiveMedia[] => (url ? [{ url, kind: kindOf(url), label }] : []);
/** a model step's `refers` ([{ url, type }]) as the media its prompt names */
const referred = (v: unknown): LiveMedia[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => (isObj(x) && isUrl(x.url) ? [{ url: x.url, kind: x.type === "video" ? ("video" as const) : kindOf(x.url), label: x.type === "video" ? "The clip" : "A picture" }] : []));

/** a row's state; a row still running or waiting when the run has ended was stopped with it */
function stateOf(r: StepRead, ended: boolean): LiveStepState | null {
  if (r.status === "done") return "done";
  if (r.status === "failed") return "failed";
  if (r.status === "skipped") return null;
  return ended ? "failed" : r.status === "running" ? "running" : "waiting";
}

/** what one planned step shows; `null` = nothing to show for it (a step its run skipped) */
type Spec = { key: string; name: string; build: (r: StepRead | undefined) => Omit<LiveStep, "key" | "name" | "state"> };

/** the steps in their planned order: a row's own state (a skipped one left out, unless it failed and was skipped —
 *  then it says so), a planned step with no row yet waits while the run goes on; a row the plan does not name (an older
 *  outline's) after them. Pure. */
function listOf(specs: readonly Spec[], run: RunRead, more: readonly Spec[] = []): LiveStep[] {
  const byKey = new Map(run.steps.map((r) => [r.key, r]));
  const list: LiveStep[] = [];
  const add = (s: Spec, r: StepRead | undefined) => {
    if (!r) {
      if (!run.ended) list.push({ key: s.key, name: s.name, state: "waiting", ...s.build(undefined) });
      return;
    }
    // a skipped step that failed first (the scene with no OpenRouter key): it says why, the run went on without it
    if (r.status === "skipped" && r.error) {
      list.push({ key: s.key, name: s.name, ...s.build(r), state: "failed", error: `Skipped · ${r.error}`, usd: r.usd || null });
      return;
    }
    const state = stateOf(r, run.ended);
    if (!state) return;
    list.push({
      key: s.key, name: s.name, ...s.build(r), state,
      usd: r.usd || null, startedAt: r.startedAt, finishedAt: r.finishedAt,
      error: r.error ?? (state === "failed" && r.status !== "failed" ? "Stopped" : null),
    });
  };
  for (const s of specs) add(s, byKey.get(s.key));
  const named = new Set(specs.map((s) => s.key));
  for (const s of more) {
    const r = byKey.get(s.key);
    if (!named.has(s.key) && r) add(s, r);
  }
  return list;
}

/** a model step's fields that are the run's, not the model's */
const RUN_FIELDS: ReadonlySet<string> = new Set(["model", "characterId", "budget", "note"]);
/** a model step's settings as the model got them (no prompt, files, model or character); seed -1 = Random. Pure. */
export function settingsRowsOf(inputs: Obj | null): LiveRow[] {
  if (!inputs) return [];
  const skip = new Set(["prompt", ...RUN_FIELDS]);
  const rows: LiveRow[] = [];
  for (const [k, v] of Object.entries(inputs)) {
    if (skip.has(k) || isUrl(v) || Array.isArray(v) || isObj(v)) continue;
    const value = settingValueOf(k, v);
    if (value) rows.push({ label: fieldWords(k), value: k === "duration" && /^\d+(\.\d+)?$/.test(value) ? `${value} s` : value });
  }
  return rows;
}

/** the files a video model got, in its own order: its videos (@Video1 …), then its pictures (@Image1 …), each named
 *  where the engine knows what it is (on hover and in the Lightbox; the tiles wear no names). Pure. */
function sentMedia(inputs: Obj | null, names: { videos?: readonly string[]; images?: ReadonlyMap<string, string> } = {}): LiveMedia[] {
  const named = (tag: string, name: string | undefined) => (name ? `${tag} · ${name}` : tag);
  const vids = urls(inputs?.reference_videos).map((url, i) => ({ url, kind: "video" as const, label: named(`@Video${i + 1}`, names.videos?.[i]) }));
  const pics = urls(inputs?.reference_images).map((url, i) => ({ url, kind: "image" as const, label: named(`@Image${i + 1}`, names.images?.get(url)) }));
  return [...vids, ...pics];
}

const AT_ATLAS = "Generating at Atlas";
const lineOf = (...bits: (string | null | undefined | false)[]): string => bits.filter(Boolean).join(" · ");

/** LS3: the model step — what the model got (its prompt, its settings; its files are the engine's to name), and "Open in
 *  <model>" once its inputs are known. Pure. */
function modelStep(r: StepRead | undefined, name: string): Pick<LiveStep, "main" | "text" | "textLabel" | "rows" | "open"> {
  const inputs = r?.inputs ?? null;
  return {
    main: true,
    text: str(inputs?.prompt).trim() || null,
    textLabel: "Prompt",
    rows: settingsRowsOf(inputs),
    ...(standaloneOf(inputs) ? { open: { label: `Open in ${name}`, title: `${name} on its own in the Studio with exactly these inputs. Nothing runs until you press Generate.` } } : {}),
  };
}

/** LS3: a model step's inputs as that model's own call in the Studio: the model, its prompt in the app's tags (@Image1 →
 *  @img1, @Video1 → @vid1: the bar's tags count each kind apart, as the model's do), its files (pictures, then videos,
 *  each kind in the order sent) and its plain settings — never the run's own fields (character, note, budget). Null
 *  without a model. Pure. */
export function standaloneOf(inputs: Obj | null): { model: string; inputs: Obj } | null {
  const model = str(inputs?.model);
  if (!inputs || !model || model.startsWith("custom:")) return null;
  const own: Obj = { prompt: normalizeTags(str(inputs.prompt)) };
  const files = Object.entries(inputs).filter(([k, v]) => k !== "prompt" && (isUrl(v) || (Array.isArray(v) && v.length > 0 && v.every(isUrl))));
  const rank = (k: string) => (/video/i.test(k) ? 1 : /audio|sound/i.test(k) ? 2 : 0);
  for (const [k, v] of [...files].sort((a, b) => rank(a[0]) - rank(b[0]))) own[k] = v;
  for (const [k, v] of Object.entries(inputs)) {
    if (k === "prompt" || k in own || RUN_FIELDS.has(k) || isUrl(v) || Array.isArray(v) || isObj(v)) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") own[k] = v;
  }
  return { model, inputs: own };
}

// ── Motion control (HappyWan) ──────────────────────────────────────────────────────────────────────────────────────
const HW_DRIVER_WORDS: Record<HwControl, string> = { skeleton: "the skeleton driver", depth: "the depth map", depthFace: "the depth map with her face marks", clay: "the 3D previs", none: "the reel" };

/** Motion control's steps, in the order its recipe runs them for this Control and Scene tick. Pure. */
export function hwPlanOf(inputs: Obj): string[] {
  const c = hwControlOf(str(inputs.control));
  const plan: string[] = [HW_STEP.clip];
  if (c === "skeleton") plan.push(HW_STEP.points, HW_STEP.mask, HW_STEP.driver);
  if (hwIsDepth(c)) plan.push(HW_STEP.depth, HW_STEP.fit);
  if (c === "depthFace") plan.push(HW_STEP.marks);
  if (c === "clay") plan.push(HW_STEP.clay, HW_STEP.clayFit);
  // readHwAsk's rule: the tick, a Control that has a scene, and no own prompt without {scene}
  const own = str(inputs.prompt).trim();
  if (inputs.scene === true && hwHasScene(c) && (!own || own.includes("{scene}"))) plan.push(HW_STEP.scene);
  // OF1: Gemini reads her pictures (with one frame of the clip) unless her own prompt was typed into the API
  if (inputs.sort === true && !own) plan.push(HW_STEP.frame, HW_STEP.sort);
  plan.push(HW_STEP.prompt, HW_STEP.video);
  return plan;
}

/** her pictures' names by url (Face, Angle … More of her, Outfit), as the prompt step put them in order (a run from
 *  before OF1 kept its one outfit in refs.outfit). Pure. */
function hwImageNames(r: StepRead | undefined): Map<string, string> {
  const refs = inp(r, "refs");
  if (!isObj(refs)) return new Map();
  const extras = urls(inp(r, "extras"));
  const listed = (Array.isArray(inp(r, "outfits")) ? (inp(r, "outfits") as unknown[]) : []).flatMap((o): HwOutfit[] => (isObj(o) && isUrl(o.url) ? [{ url: o.url, words: str(o.words) }] : []));
  const outfits = listed.length ? listed : isUrl(refs.outfit) ? [{ url: refs.outfit, words: "" }] : [];
  // OF3: the props after the outfits
  const props = (Array.isArray(inp(r, "props")) ? (inp(r, "props") as unknown[]) : []).flatMap((o): HwOutfit[] => (isObj(o) && isUrl(o.url) ? [{ url: o.url, words: str(o.words) }] : []));
  // her grey swap pictures as the prompt named them (a run from before OF1 named bust and body grey always)
  const g = inp(r, "grey");
  const grey = { bust: isObj(g) ? g.bust === true : true, body: isObj(g) ? g.body === true : true };
  const nameOf = (k: keyof typeof HW_REF_NAMES) => (k === "bust" || k === "body") && grey[k] ? `${HW_REF_NAMES[k]}, grey` : HW_REF_NAMES[k];
  return new Map(hwImagesOf(refs as HwRefs, extras, outfits, props).map((x) => [x.url, x.key === "extra" ? "More of her" : x.key === "outfit" ? "Outfit" : x.key === "prop" ? "Prop" : nameOf(x.key)]));
}

/** OF1: what Gemini read, in words — her body (its grades' words), how she wears the outfit, each added picture's job,
 *  an outfit's words. Pure. */
function hwReadText(r: StepRead | undefined): string | null {
  const j = out(r, "json");
  if (!isObj(j)) return str(out(r, "text")).trim() || null;
  const lines: string[] = [];
  if (isObj(j.body)) {
    const b = j.body;
    const g = Object.fromEntries(HW_BODY_PARTS.map((k) => [k, Number.isInteger(b[k]) ? Math.min(5, Math.max(0, b[k] as number)) : 0])) as HwBody;
    const words = hwBodyWordsOf(g);
    if (words) lines.push(`Body (${HW_BODY_PARTS.filter((k) => g[k]).map((k) => `${k} ${g[k]}`).join(", ")}): ${words}`);
  }
  if (str(j.wear).trim()) lines.push(`Outfit on her: ${str(j.wear).trim()}`);
  for (const x of Array.isArray(j.her) ? j.her : []) if (isObj(x)) lines.push(`Picture ${x.picture}: ${str(x.shows)}${x.face_visible === true ? ", face in view" : ""} · ${str(x.what)}`);
  for (const x of Array.isArray(j.outfits) ? j.outfits : []) if (isObj(x)) lines.push(`Outfit picture ${x.picture}: ${str(x.clothes)}`);
  // OF3: each prop and what it replaces in the reel
  for (const x of Array.isArray(j.props) ? j.props : []) if (isObj(x)) lines.push(`Prop picture ${x.picture}: ${str(x.what)}${str(x.replaces) ? ` · replaces ${str(x.replaces)}` : " · added to the scene"}`);
  // OF8: what it adds to the prompt's lines
  for (const x of Array.isArray(j.additions) ? j.additions : []) if (isObj(x) && str(x.text).trim()) lines.push(`Added to ${str(x.line)}: ${str(x.text).trim()}`);
  // OF11: its OUTFIT rewrite for the notes (the prompt step shows whether it went in)
  if (str(j.outfit_line).trim()) lines.push(`OUTFIT rewritten for your notes: ${str(j.outfit_line).trim()}`);
  return lines.join("\n") || null;
}

function hwSpecs(run: RunRead): Record<string, Spec> {
  const inputs = run.inputs;
  const c = hwControlOf(str(inputs.control));
  const res = str(inputs.resolution) || "480p";
  // MP1: HappyWan or HappyWan Prime (a run from before MP1 = HappyWan)
  const hw = hwModelName(inputs.model);
  const promptRow = run.steps.find((r) => r.key === HW_STEP.prompt);
  // her 360° videos after the driver (@Video2 …): their role
  const herVideos = (Array.isArray(inputs.videos) ? inputs.videos : []).map((v) => (isObj(v) && typeof v.role === "string" ? `her ${v.role === "her" ? "video" : `${v.role} video`}` : "her video"));
  return {
    [HW_STEP.clip]: {
      key: HW_STEP.clip, name: "Clip cut",
      build: (r) => {
        const cut = out(r, "cut");
        return { line: typeof cut === "number" ? `First ${cut} s · 30 fps` : "The reel's first seconds", media: one(madeUrl(r), "The clip") };
      },
    },
    [HW_STEP.points]: {
      key: HW_STEP.points, name: "Her pose found",
      build: (r) => {
        const n = Array.isArray(out(r, "points")) ? (out(r, "points") as unknown[]).length : null;
        return { line: n === null ? "MediaPipe on the first frame" : n ? `${n} points on the first frame` : "Not found · SAM 3 tracks by words" };
      },
    },
    [HW_STEP.mask]: { key: HW_STEP.mask, name: "Her mask", build: (r) => ({ line: "SAM 3", media: one(madeUrl(r), "Her mask") }) },
    [HW_STEP.driver]: { key: HW_STEP.driver, name: "Skeleton driver", build: (r) => ({ line: "Her skeleton over the room", media: one(madeUrl(r), "The skeleton driver") }) },
    [HW_STEP.depth]: { key: HW_STEP.depth, name: "Depth map", build: (r) => ({ line: "Depth Anything V3", media: one(madeUrl(r), "The depth map") }) },
    [HW_STEP.fit]: { key: HW_STEP.fit, name: "Depth map fitted", build: (r) => ({ line: "Clip size · 30 fps", media: one(madeUrl(r), "The depth map, fitted") }) },
    [HW_STEP.marks]: {
      key: HW_STEP.marks, name: "Face marks",
      build: (r) => {
        const faces = out(r, "faces");
        return { line: typeof faces === "number" ? `On ${faces} frames` : "Lips, eyes, brows", media: one(madeUrl(r), "The depth map with her face marks") };
      },
    },
    [HW_STEP.clay]: {
      key: HW_STEP.clay, name: "3D previs",
      build: (r) => {
        const secs = inp(r, "duration");
        return {
          line: r?.status === "running" ? lineOf("Wan 3.0 480p", AT_ATLAS) : lineOf("Wan 3.0 480p", typeof secs === "number" && `${secs} s`),
          media: one(madeUrl(r), "The 3D previs"),
          text: str(inp(r, "prompt")) || null,
          textLabel: "Prompt",
          // LS3c: its prompt's @Video1 is the clip it was given, not the previs it made
          refs: referred(inp(r, "refers")),
        };
      },
    },
    [HW_STEP.clayFit]: { key: HW_STEP.clayFit, name: "3D previs fitted", build: (r) => ({ line: "Clip size · 30 fps", media: one(madeUrl(r), "The 3D previs, fitted") }) },
    [HW_STEP.scene]: { key: HW_STEP.scene, name: "Scene description", build: (r) => ({ line: "Gemini 3.8 Flash", text: str(out(r, "text")).trim() || null, textLabel: "Scene" }) },
    [HW_STEP.frame]: { key: HW_STEP.frame, name: "Reel frame", build: (r) => ({ line: "For the read only", media: one(madeUrl(r), "One frame of the clip") }) },
    [HW_STEP.sort]: {
      key: HW_STEP.sort, name: "Her pictures read",
      build: (r) => {
        const frame = madeUrl(run.steps.find((x) => x.key === HW_STEP.frame));
        return {
          line: "Gemini 3.8 Flash",
          text: hwReadText(r),
          textLabel: "What it read",
          media: urls(inp(r, "images")).map((u, i) => ({ url: u, kind: kindOf(u), label: u === frame ? "The reel frame (context only)" : `Picture ${i + 1}` })),
        };
      },
    },
    [HW_STEP.prompt]: { key: HW_STEP.prompt, name: "Full prompt", build: (r) => ({ line: str(inputs.prompt).trim() ? "Your prompt" : "The engine's", text: str(out(r, "prompt")).trim() || null }) },
    [HW_STEP.video]: {
      key: HW_STEP.video, name: hw,
      build: (r) => ({
        line: r?.status === "running" ? lineOf(res, AT_ATLAS) : lineOf("Reference-to-video", res),
        ...modelStep(r, hw),
        media: sentMedia(r?.inputs ?? null, { videos: [HW_DRIVER_WORDS[c], ...herVideos], images: hwImageNames(promptRow) }),
      }),
    },
  };
}

/** a Motion control run as the step list. Pure. */
export function hwLiveSteps(run: RunRead): LiveStep[] {
  const specs = hwSpecs(run);
  return listOf(hwPlanOf(run.inputs).map((k) => specs[k]), run, Object.values(specs));
}

// ── Seedance creative ──────────────────────────────────────────────────────────────────────────────────────────────
type Issue = { message?: unknown };
/** the checker's verdict in a line, and its problems one per line. Pure. */
function checkWords(r: StepRead | undefined): { line: string; text: string | null } {
  const rep = out(r, "report");
  if (!isObj(rep)) return { line: "His checker", text: null };
  const words = typeof rep.wordCount === "number" ? `${rep.wordCount} words` : null;
  const errs = (Array.isArray(rep.errors) ? rep.errors : []) as Issue[];
  const warns = (Array.isArray(rep.warnings) ? rep.warnings : []) as Issue[];
  const said = [...errs, ...warns].map((x) => str(x?.message)).filter(Boolean);
  const verdict = out(r, "ok") === true ? "Passed" : `${errs.length} ${errs.length === 1 ? "problem" : "problems"}`;
  return { line: lineOf(verdict, words, warns.length ? `${warns.length} ${warns.length === 1 ? "warning" : "warnings"}` : null), text: said.length ? said.join("\n") : null };
}
/** what Neon was given: the clip it watched and every picture, in the order it saw them (each after its label). Pure. */
function neonMedia(r: StepRead | undefined): LiveMedia[] {
  const parts = Array.isArray(inp(r, "parts")) ? (inp(r, "parts") as unknown[]) : [];
  const list: LiveMedia[] = [];
  let label = "";
  for (const p of parts) {
    if (!isObj(p)) continue;
    if (typeof p.text === "string") label = p.text.replace(/^\[ATTACHMENT\s*/, "").replace(/\]$/, "").trim();
    else if (isUrl(p.file)) list.push({ url: p.file, kind: p.kind === "video" ? "video" : "image", label: label || undefined });
  }
  return list;
}

const scSpecs = (run: RunRead): Spec[] => {
  const byKey = new Map(run.steps.map((r) => [r.key, r]));
  const repaired = byKey.get(SC_STEP.repair)?.status === "done";
  return [
    // the plan (his slot planner) shows only when it fails (a bad request): it is instant and its pictures are Neon's
    { key: SC_STEP.plan, name: "Plan", build: () => ({ line: "His slot planner" }) },
    {
      key: SC_STEP.write, name: "Prompt written",
      // Neon's own words show only when the checker sent them back (else the full prompt below is them, tidied)
      build: (r) => ({ line: "Gemini 4 Neon", media: neonMedia(r), text: repaired ? str(out(r, "text")).trim() || null : null, textLabel: "First prompt" }),
    },
    { key: SC_STEP.check, name: "Checked", build: (r) => ({ ...checkWords(r), textLabel: "Problems" }) },
    { key: SC_STEP.repair, name: "Repaired", build: () => ({ line: "Gemini 4 Neon, with the checker's problems" }) },
    { key: SC_STEP.final, name: "Full prompt", build: (r) => ({ line: out(r, "repaired") === true ? "After the repair" : "As written", text: str(out(r, "prompt")).trim() || null }) },
    {
      key: SC_STEP.video, name: "Seedance 2.5",
      build: (r) => ({ line: r?.status === "running" ? AT_ATLAS : "Reference-to-video", ...modelStep(r, "Seedance 2.5"), media: sentMedia(r?.inputs ?? null) }),
    },
  ];
};

/** a Seedance creative run as the step list: the plan only when it failed; the repair only when it ran. Pure. */
export function scLiveSteps(run: RunRead): LiveStep[] {
  const specs = scSpecs(run);
  const byKey = new Map(run.steps.map((r) => [r.key, r]));
  const plan = byKey.get(SC_STEP.plan);
  const repair = byKey.get(SC_STEP.repair);
  const keep = specs.filter((s) => {
    if (s.key === SC_STEP.plan) return plan?.status === "failed";
    // the repair runs only when the check fails: it waits only then
    if (s.key === SC_STEP.repair) return !!repair || byKey.get(SC_STEP.check)?.outputs?.ok === false;
    return true;
  });
  return listOf(keep, run);
}

// ── RI2: the wait for the worker ─────────────────────────────────────────────────────────────────────────────────
/** how many of one account's runs the worker runs at once (src/trigger/workflowRun.ts concurrency.perKey) */
export const ACCOUNT_RUNS_AT_ONCE = 10;
/** a wait shorter than this is not kept as a row once the run has started (the worker's usual start) */
export const QUEUE_KEPT_MS = 30_000;
/** what the run is waiting behind, in words. Pure. */
export function queueWords(going: number, ahead: number): string {
  const at = `${ACCOUNT_RUNS_AT_ONCE} at a time`;
  if (ahead > 0) return `${ahead} of your runs ahead of it · ${going} going, ${at}`;
  if (going >= ACCOUNT_RUNS_AT_ONCE) return `${going} of your runs going, ${at}`;
  return "The worker is starting it";
}
/** The wait as the list's first row: running ("Waiting in line", its live time from the press) until the worker takes
 *  the run; after, a wait of QUEUE_KEPT_MS or more stays as a done row ("Waited in line", how long). A run that ended
 *  without starting, or a run not read with its times, has none. Pure. */
export function queueStepOf(run: RunRead): LiveStep | null {
  const q = run.queue;
  if (!q?.createdAt) return null;
  if (!q.startedAt) return run.ended ? null : { key: "queue", name: "Waiting in line", line: queueWords(q.going, q.ahead), state: "running", startedAt: q.createdAt };
  const waited = Date.parse(q.startedAt) - Date.parse(q.createdAt);
  return Number.isFinite(waited) && waited >= QUEUE_KEPT_MS ? { key: "queue", name: "Waited in line", state: "done", startedAt: q.createdAt, finishedAt: q.startedAt } : null;
}

/** the engines whose tries show their steps */
export const hasLiveSteps = (model: string | null | undefined): boolean => model === HW_ENGINE || model === SC_ENGINE;
/** an engine try's run as the step list, its wait first (null: an engine that shows none). Pure. */
export function liveStepsOf(model: string | null | undefined, run: RunRead): LiveStep[] | null {
  const list = model === HW_ENGINE ? hwLiveSteps(run) : model === SC_ENGINE ? scLiveSteps(run) : null;
  if (!list) return null;
  const q = queueStepOf(run);
  return q ? [q, ...list] : list;
}
/** what the steps have cost so far (null: nothing billed yet). Pure. */
export function liveTotalOf(steps: readonly StepRead[]): number | null {
  const usd = steps.reduce((sum, r) => sum + (Number.isFinite(r.usd) ? r.usd : 0), 0);
  return usd > 0 ? Math.round(usd * 10000) / 10000 : null;
}
