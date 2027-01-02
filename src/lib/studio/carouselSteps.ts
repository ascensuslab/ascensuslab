// A Carousel try's steps (CB5a, 2026-12-02 — the owner, after trying it live: "I can't see the process, can't know what
// the reference was even used, if it was used correctly"; earlier: "it should show the steps … the same way they show
// with the template, with the other engine … It shows the method"; "I don't like how we name the steps … it should just
// be prompt, or meta prompt"). PURE: no React, no network — play/carousel/CarouselTry.tsx reads it,
// scripts/character-swap-golden.mts pins it.
//
// The steps, in run order, named in plain words: To reproduce (her picture) · Meta prompt (Gemini's reading) · Prompts
// (one per slide, written by a script) · Slides (Nano Banana 2, 1K) — and on a run with grids: Grid meta prompt (Gemini's
// four shots) · Grid (Nano Banana 2, one 4K picture per grid) · Cut into 4. Everything a step shows is READ FROM THE RUN
// as stored — the step rows' `inputs` (what each call was sent: a Gemini call's parts, a Nano Banana call's prompt and
// pictures) and `outputs` — never rebuilt from today's code; before a call is claimed, the script step that built it (its
// outputs: the reading's parts, the plan's prompts) stands in. Each picture sent is named by matching it to the run's own
// pictures: "Her picture", "Her face", "Her bust · grey".
// CM1 (2026-12-12): every model word is the run's (carouselEngine carouselModelsOf: its readerName / makerName /
// gridMakerName inputs, else the defaults').
// CB6 (2026-12-14 — the owner: "the carousel mode must have the same ui thing as the motion control and character swap
// where we have checkboxes instead not like full control"): a try shows its steps as Motion control's and Character
// swap's do — the shared live list (lib/studio/liveSteps.ts), view and copy only: carouselLiveSteps. Each slide and each
// grid is its own model step (what it got, its prompt, Open in <model> = that call as the plain model). The remakes (a
// prompt changed on the try, made again) are gone; none was ever made.

import { CAROUSEL_READ_USD, CAROUSEL_USD_PER_SLIDE, readPlan } from "@/lib/carousel/types";
import { ownKeysOf, ownNameOf } from "@/lib/carousel/templates";
import { CAROUSEL_GRID_USD, GRID_READ_USD, GRID_SLIDES } from "@/lib/carousel/grid";
import { ENGINE_STYLES, STYLE_COPY, carouselRunOf, modelAt, qualityOfSize, slideTag, type CarouselModelNames } from "@/lib/studio/carouselEngine";
import { CAROUSEL_MAKER, carouselMakerOf, slideModelsOf } from "@/lib/carousel/makers";
import { makerUsd } from "@/lib/describeGenerate/generators";
import type { SwapQuality } from "@/lib/studio/characterSwap";
import type { LiveMedia, LiveStep, LiveStepState } from "@/lib/studio/liveSteps";
import { standaloneOf } from "@/lib/studio/runSteps";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** the step names (the owner: plain words) */
export const STEP_NAMES = {
  source: "To reproduce",
  read: "Meta prompt",
  prompts: "Prompts",
  slides: "Slides",
  gridRead: "Grid meta prompt",
  grid: "Grid",
  split: "Cut into 4",
} as const;
export type CbStepKey = keyof typeof STEP_NAMES;
export type CbState = "done" | "running" | "failed" | "waiting" | "skipped";
/** a picture a call was sent, named */
export type CbPic = { url: string; label: string };
/** the labels of the run's own pictures */
export const PIC_LABELS = { photo: "Her picture", face: "Her face", bust: "Her bust · grey" } as const;
/** the slides' model as the call names it (lib/workflows/builtins/carousel.ts `edit`) */
export const SLIDE_MODEL_ID = "google/nano-banana-2/edit-developer";

export type CbStep = {
  key: CbStepKey;
  name: string;
  /** one plain line: the model, the count, the price — or why it did not run */
  line: string;
  state: CbState;
  /** what it cost (the rows'), or its estimate when `estimated` */
  usd: number;
  estimated: boolean;
  /** a picture step's picture (the row's thumb) */
  url: string | null;
  /** CB6: when it ran (the cut's: its live line) */
  startedAt?: string | null;
  finishedAt?: string | null;
};
/** when a step ran (ISO; null = not yet) */
type CbTimes = { startedAt: string | null; finishedAt: string | null };
/** one Gemini call: the pictures and the words it was sent, and its answer */
export type CbAsk = CbTimes & { state: CbState; error: string | null; pics: CbPic[]; asked: string; answer: Obj | null; raw: string | null; usd: number };
/** one Nano Banana call: a slide's edit, or a grid's */
export type CbCall = CbTimes & {
  /** a slide: its place among the slides (0-based, plan order); a grid: its number − 1 */
  i: number;
  /** "Pro 2", "Grid 1" */
  tag: string;
  state: CbState;
  /** the exact prompt it was sent ("" = none yet) */
  prompt: string;
  pics: CbPic[];
  /** what it made (a grid: the 4K original) */
  url: string | null;
  usd: number;
  error: string | null;
  /** CB6: the call's own inputs as its step row claimed them (null before the claim) — Open in <model> */
  sent: Obj | null;
  /** CT1: a slide's position (its style key; "" for a grid) */
  style?: string;
};
export type CarouselSteps = {
  steps: CbStep[];
  read: CbAsk | null;
  /** the styles' slides, in plan order (a Grid-alone run: none) */
  slides: CbCall[];
  gridRead: CbAsk | null;
  grids: CbCall[];
  /** the cut: four per grid, in order (null where not made) */
  cut: (string | null)[];
  /** the sum of the rows (estimates where a row has no cost yet) */
  total: number;
  estimated: boolean;
  /** the run's own pictures */
  known: { photo: string | null; face: string | null; bust: string | null };
  /** CM1: the models it ran with, in words */
  models: CarouselModelNames;
};

const NOT_MADE = new Set(["failed", "cancelled", "skipped"]);
const stateOf = (status: unknown, ended: boolean): CbState => {
  const s = str(status);
  if (s === "done") return "done";
  if (s === "running") return "running";
  if (s === "failed" || s === "cancelled") return "failed";
  if (s === "skipped") return "skipped";
  return ended ? "skipped" : "waiting";
};
const money = (v: number): string => {
  if (v >= 0.1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(3).replace(/0$/, "")}`;
};
/** "$0.004" or "≈ $0.004" */
export const priceWords = (usd: number, estimated: boolean): string => `${estimated ? "≈ " : ""}${money(usd)}`;
const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();

/** a picture sent, named by what it is in the run (her picture, her face, her bust); else by its place in the call */
export function labelPics(urls: readonly unknown[], known: CarouselSteps["known"], order: readonly string[]): CbPic[] {
  return urls
    .map((u) => str(u))
    .filter(Boolean)
    .map((url, i) => ({
      url,
      label: url === known.photo ? PIC_LABELS.photo : url === known.face ? PIC_LABELS.face : url === known.bust ? PIC_LABELS.bust : (order[i] ?? `Picture ${i + 1}`),
    }));
}
/** a Gemini call's parts → its pictures (the `file` parts) and its words (the `text` parts) */
function partsOf(parts: unknown): { files: string[]; text: string } {
  const list = Array.isArray(parts) ? parts : [];
  return {
    files: list.filter(isObj).map((p) => str(p.file)).filter(Boolean),
    text: list
      .filter(isObj)
      .map((p) => str(p.text))
      .filter(Boolean)
      .join("\n\n"),
  };
}

/** a run view (GET /api/workflows/runs/<id>) → its steps and what each call was sent. Pure. */
export function carouselStepsOf(view: Obj | null | undefined): CarouselSteps {
  const r = carouselRunOf(view);
  const inputs = view && isObj(view.inputs) ? view.inputs : {};
  const steps = view && Array.isArray(view.steps) ? (view.steps as Obj[]) : [];
  const ended = r.status !== "running";
  const top = (k: string) => steps.find((s) => s.key === k && (s.mapIndex === null || s.mapIndex === undefined)) ?? null;
  const items = (k: string) => {
    const m = new Map<number, Obj>();
    for (const s of steps) if (s.key === k && typeof s.mapIndex === "number") m.set(s.mapIndex, s);
    return m;
  };
  const ins = (s: Obj | null): Obj => (s && isObj(s.inputs) ? s.inputs : {});
  const outs = (s: Obj | null): Obj => (s && isObj(s.outputs) ? s.outputs : {});
  const errOf = (s: Obj | null): string | null => (s && typeof s.error === "string" && s.error ? s.error : null);
  const timesOf = (s: Obj | null): CbTimes => ({ startedAt: str(s?.startedAt) || null, finishedAt: str(s?.finishedAt) || null });
  // a model step settles its price in its outputs (its row's usd stays 0); an LLM step on its row
  const paidOf = (s: Obj | null): number => num(s?.usd) || num(outs(s).usd);
  /** the pictures a call was sent: its file list as the model takes it (images, reference_images, image_urls …) */
  const filesOf = (call: Obj): unknown[] | null => {
    for (const v of Object.values(call)) if (Array.isArray(v) && v.length && v.every((u) => typeof u === "string" && /^https?:\/\//.test(u))) return v;
    return null;
  };

  // the run's own pictures: her picture (the run's input), her face (the character step's answer, or what a script was
  // given), her bust (the grid's pictures, or the extras the grid's character step answered)
  const photo = str(inputs.photo) || null;
  const faceOf = (s: Obj | null): string => {
    const job = outs(s).job;
    const c0 = isObj(job) && Array.isArray(job.characters) && isObj(job.characters[0]) ? job.characters[0] : null;
    return c0 && isObj(c0.face) ? str(c0.face.url) : "";
  };
  const gridReading = top("gridReading");
  const gridImages = Array.isArray(outs(gridReading).images) ? (outs(gridReading).images as unknown[]) : [];
  const extras = Array.isArray(outs(top("gridRefs")).extras) ? (outs(top("gridRefs")).extras as unknown[]) : [];
  const bustExtra = extras.filter(isObj).find((x) => /bust/i.test(str(x.label)) && str(x.url));
  const face = faceOf(top("who")) || faceOf(top("gridRefs")) || str(ins(top("plan")).face) || str(ins(gridReading).face) || str(gridImages[1]) || null;
  const bust = str(gridImages[2]) || (bustExtra ? str(bustExtra.url) : "") || null;
  const known = { photo, face, bust };

  // CM1: the models it ran with (words, and the estimates' rates while a call has no cost yet)
  const m = r.models;
  const picked = (k: "maker" | "gridMaker") => !!str(inputs[k]) && str(inputs[k]) !== CAROUSEL_MAKER;
  const rateOf = (k: "maker" | "gridMaker", spec: "makerSpec" | "gridMakerSpec", q: SwapQuality | null, dflt: number) =>
    picked(k) || (q && q !== (k === "maker" ? "1K" : "4K")) ? makerUsd(carouselMakerOf(inputs[k], inputs[spec]), q ?? "2K") : dflt;
  const slideRate = rateOf("maker", "makerSpec", m.slideQuality, CAROUSEL_USD_PER_SLIDE);
  // CT1: a position on its own model has its model's rate
  const ownModels = slideModelsOf(inputs.slideModels);
  const rateFor = (style: string): number => {
    const o = ownModels[style];
    return o ? makerUsd(carouselMakerOf(o.maker, o.makerSpec), qualityOfSize(o.size) ?? "2K") : slideRate;
  };
  const gridRate = rateOf("gridMaker", "gridMakerSpec", m.gridQuality, CAROUSEL_GRID_USD);
  const out: CbStep[] = [];
  const styled = r.plan !== null && r.plan.styles.length > 0;
  out.push({ key: "source", name: STEP_NAMES.source, line: PIC_LABELS.photo, state: "done", usd: 0, estimated: false, url: photo });

  // ── the slides' branch: the reading (Gemini), the prompts (a script), the slides (Nano Banana 2) ──
  let read: CbAsk | null = null;
  const slides: CbCall[] = [];
  if (styled) {
    const rs = top("read");
    const reading = top("reading");
    const sent = partsOf(ins(rs).parts ?? outs(reading).parts);
    const ro = outs(rs);
    const usd = num(ro.usd) || num(rs?.usd);
    let st = stateOf(rs?.status, ended);
    const readingErr = NOT_MADE.has(str(reading?.status)) ? errOf(reading) : null;
    if (readingErr && st !== "done") st = "failed";
    const answer = isObj(ro.json) ? ro.json : null;
    read = {
      state: st,
      error: errOf(rs) ?? readingErr,
      pics: labelPics(sent.files, known, [PIC_LABELS.photo]),
      asked: sent.text || str(outs(reading).text),
      answer,
      raw: answer ? JSON.stringify(answer, null, 2) : str(ro.text) || null,
      usd: usd || CAROUSEL_READ_USD,
      ...timesOf(rs),
    };
    out.push({
      key: "read", name: STEP_NAMES.read, state: st, usd: usd || CAROUSEL_READ_USD, estimated: !usd, url: null,
      line: st === "failed" ? oneLine(read.error ?? "Not read") : `${m.reader} · ${priceWords(usd || CAROUSEL_READ_USD, !usd)}`,
    });

    // the prompts: each edit's own inputs (what it was sent), else the plan step's slide (what it will be sent)
    const plan = top("plan");
    const planned = Array.isArray(outs(plan).slides) ? (outs(plan).slides as unknown[]).filter(isObj) : [];
    const edits = items("edit");
    for (const s of r.slides.filter((x) => !x.grid)) {
      const it = edits.get(s.i) ?? null;
      const p = planned[s.i] ?? {};
      const call = ins(it);
      const prompt = str(call.prompt) || str(p.prompt);
      const images = filesOf(call) ?? (Array.isArray(p.images) ? p.images : []);
      slides.push({
        i: s.i, tag: s.tag, state: s.state === "made" ? "done" : s.state === "making" ? "running" : s.state === "waiting" ? "waiting" : "failed",
        prompt, pics: labelPics(images, known, [PIC_LABELS.photo, PIC_LABELS.face]), url: s.url, usd: paidOf(it), error: s.error ?? (typeof p.error === "string" ? p.error : null),
        sent: it && isObj(it.inputs) ? it.inputs : null, style: s.style, ...timesOf(it),
      });
    }
    const pst = stateOf(plan?.status, ended);
    const nPrompts = slides.filter((x) => x.prompt).length;
    out.push({
      key: "prompts", name: STEP_NAMES.prompts, state: pst, usd: 0, estimated: false, url: null,
      line: pst === "failed" ? oneLine(errOf(plan) ?? "Not written") : pst === "done" ? `${nPrompts} · one per slide · free` : pst === "skipped" ? "Not written" : "Written after the reading · free",
    });

    const madeN = slides.filter((x) => x.state === "done").length;
    const slideUsd = slides.reduce((a, x) => a + x.usd, 0);
    const edit = top("edit");
    const est = slideUsd > 0 ? 0 : slides.reduce((a, x) => a + rateFor(x.style ?? ""), 0);
    const anyRun = slides.some((x) => x.state === "running");
    let sst: CbState = anyRun ? "running" : stateOf(edit?.status, ended);
    if (sst === "done" && !madeN && slides.length) sst = "failed";
    out.push({
      key: "slides", name: STEP_NAMES.slides, state: sst, usd: slideUsd || est, estimated: !slideUsd, url: slides.find((x) => x.url)?.url ?? null,
      line: sst === "failed" && !madeN ? oneLine(errOf(edit) ?? slides.find((x) => x.error)?.error ?? "Not made")
        : [m.slides, sst === "running" || (madeN < slides.length && madeN > 0) ? `${madeN}/${slides.length}` : slides.length, m.slideQuality, priceWords(slideUsd || est, !slideUsd)].filter((x) => x !== null).join(" · "),
    });
  }

  // ── the grid's branch: the grid's reading (Gemini), the grid (Nano Banana 2 at 4K), the cut ──
  let gridRead: CbAsk | null = null;
  const grids: CbCall[] = [];
  let cut: (string | null)[] = [];
  if (r.grids > 0) {
    const gr = top("gridRead");
    const before = ["gridRefs", "gridReading"].map(top).find((s) => s && NOT_MADE.has(str(s.status)) && errOf(s)) ?? null;
    const sent = partsOf(ins(gr).parts ?? outs(gridReading).parts);
    const go = outs(gr);
    const usd = num(go.usd) || num(gr?.usd);
    let st = stateOf(gr?.status, ended);
    if (before && st !== "done") st = "failed";
    const answer = isObj(go.json) ? go.json : null;
    gridRead = {
      state: st,
      error: errOf(gr) ?? (before ? errOf(before) : null),
      pics: labelPics(sent.files, known, [PIC_LABELS.photo]),
      asked: sent.text || str(outs(gridReading).text),
      answer,
      raw: answer ? JSON.stringify(answer, null, 2) : str(go.text) || null,
      usd: usd || GRID_READ_USD,
      ...timesOf(gr),
    };
    out.push({
      key: "gridRead", name: STEP_NAMES.gridRead, state: st, usd: usd || GRID_READ_USD, estimated: !usd, url: null,
      line: st === "failed" ? oneLine(gridRead.error ?? "Not read") : `${m.reader} · ${priceWords(usd || GRID_READ_USD, !usd)}`,
    });

    const gp = top("gridPlan");
    const plannedGrids = Array.isArray(outs(gp).grids) ? (outs(gp).grids as unknown[]).filter(isObj) : [];
    const gridItems = items("grid");
    for (let g = 0; g < r.grids; g++) {
      const it = gridItems.get(g) ?? null;
      const p = plannedGrids[g] ?? {};
      const call = ins(it);
      const prompt = str(call.prompt) || str(p.prompt) || str(outs(gp).prompt);
      const images = filesOf(call) ?? (Array.isArray(p.images) ? p.images : gridImages);
      const url = str(outs(it).image) || null;
      let gs = stateOf(it?.status, ended);
      if (gs === "done" && !url) gs = "failed";
      if (!it && st === "failed") gs = "failed";
      grids.push({
        i: g, tag: `${STEP_NAMES.grid} ${g + 1}`, state: gs, prompt, pics: labelPics(images, known, [PIC_LABELS.photo, PIC_LABELS.face, PIC_LABELS.bust]), url, usd: paidOf(it),
        error: errOf(it) ?? (gs === "failed" ? gridRead.error : null), sent: it && isObj(it.inputs) ? it.inputs : null, ...timesOf(it),
      });
    }
    const gridUsd = grids.reduce((a, x) => a + x.usd, 0);
    const est = gridUsd > 0 ? 0 : r.grids * gridRate;
    const gtop = top("grid");
    const anyRun = grids.some((x) => x.state === "running");
    const madeG = grids.filter((x) => x.url).length;
    let gst: CbState = anyRun ? "running" : stateOf(gtop?.status, ended);
    if (gst === "skipped" && st === "failed") gst = "failed";
    if (gst === "done" && !madeG) gst = "failed";
    out.push({
      key: "grid", name: STEP_NAMES.grid, state: gst, usd: gridUsd || est, estimated: !gridUsd, url: grids.find((x) => x.url)?.url ?? null,
      line: gst === "failed" && !madeG ? oneLine(errOf(gtop) ?? grids.find((x) => x.error)?.error ?? "Not made")
        : [m.grid, `${r.grids > 1 ? `${r.grids} × ` : ""}${m.gridQuality ?? "its own size"}`, priceWords(gridUsd || est, !gridUsd)].join(" · "),
    });

    const split = top("split");
    const urls = Array.isArray(outs(split).urls) ? (outs(split).urls as unknown[]) : [];
    cut = Array.from({ length: r.grids * GRID_SLIDES }, (_, k) => str(urls[k]) || null);
    const cst = stateOf(split?.status, ended);
    out.push({
      key: "split", name: STEP_NAMES.split, state: cst === "skipped" && gst === "failed" ? "skipped" : cst, usd: 0, estimated: false, url: cut.find(Boolean) ?? null,
      line: cst === "failed" ? oneLine(errOf(split) ?? "Not cut") : cst === "skipped" ? "Not cut" : `${r.grids * GRID_SLIDES} slides · free`,
      ...timesOf(split),
    });
  }
  const paid = out.filter((s) => s.usd > 0);
  return {
    steps: out, read, slides, gridRead, grids, cut,
    total: paid.reduce((a, s) => a + s.usd, 0),
    estimated: paid.some((s) => s.estimated),
    known,
    models: m,
  };
}

// ── Gemini's answer in plain words ──────────────────────────────────────────────────────────────────────────────────
export type PlainReading = {
  /** "The shot" · "Framing" · "Her face" · "She holds" (the slides') or "The shot" · "The place" · "Framing" (the grid's) */
  facts: { k: string; v: string }[];
  /** what must stay */
  keep: string[];
  /** "Her positions" (per position, the sentences it wrote) or "The four shots" */
  title: string;
  lines: { tag: string; text: string }[];
};
const FACE_WORDS: Record<string, string> = { full: "Shows fully", partial: "Shows partly", hidden: "Hidden" };
export const PANEL_NAMES = ["Top left", "Top right", "Bottom left", "Bottom right"] as const;
/** the slides' reading (read.ts's fields) → plain words; `styles` = the run's plan (Now's two panels only when Now is in
 *  it); `templates` = the run's templates input (an own position's name: "Pool 1"). Pure. */
export function slidesReadingWords(answer: Obj | null, styles: readonly string[], templates?: unknown): PlainReading | null {
  if (!answer) return null;
  const facts: PlainReading["facts"] = [];
  if (str(answer.shot).trim()) facts.push({ k: "The shot", v: str(answer.shot).trim() });
  if (str(answer.framing).trim()) facts.push({ k: "Framing", v: str(answer.framing).trim() });
  const fv = FACE_WORDS[str(answer.face_visible)] ?? "";
  const notes = str(answer.face_notes).trim();
  if (fv || notes) facts.push({ k: "Her face", v: [fv, notes].filter(Boolean).join(" — ") });
  if (str(answer.holding).trim()) facts.push({ k: "She holds", v: str(answer.holding).trim() });
  const keep = Array.isArray(answer.keep) ? answer.keep.map(str).map((x) => x.trim()).filter(Boolean) : [];
  const lines: PlainReading["lines"] = [];
  if (styles.includes("now")) {
    if (str(answer.left_panel).trim()) lines.push({ tag: slideTag("now", 1), text: str(answer.left_panel).trim() });
    if (str(answer.right_panel).trim()) lines.push({ tag: slideTag("now", 2), text: str(answer.right_panel).trim() });
  }
  const poses = isObj(answer.poses) ? answer.poses : {};
  const order = [...ENGINE_STYLES, ...Object.keys(STYLE_COPY).filter((k) => !(ENGINE_STYLES as readonly string[]).includes(k))].filter((k) => k !== "now");
  for (const s of [...order, ...Object.keys(poses).filter((k) => !order.includes(k as never))]) {
    const list = Array.isArray(poses[s]) ? (poses[s] as unknown[]) : [];
    const own = ownNameOf(templates, s);
    list.forEach((x, i) => str(x).trim() && lines.push({ tag: own ? `${own} ${i + 1}` : slideTag(s, i + 1), text: str(x).trim() }));
  }
  return { facts, keep, title: "Her positions", lines };
}
/** the grid's reading (grid.ts's fields) → plain words. Pure. */
export function gridReadingWords(answer: Obj | null): PlainReading | null {
  if (!answer) return null;
  const facts: PlainReading["facts"] = [];
  for (const [k, key] of [["The shot", "shot"], ["The place", "place"], ["Framing", "framing"]] as const) if (str(answer[key]).trim()) facts.push({ k, v: str(answer[key]).trim() });
  const keep = Array.isArray(answer.keep) ? answer.keep.map(str).map((x) => x.trim()).filter(Boolean) : [];
  const shots = Array.isArray(answer.shots) ? answer.shots.map(str) : [];
  return { facts, keep, title: "The four shots", lines: shots.map((t, i) => ({ tag: PANEL_NAMES[i] ?? `Shot ${i + 1}`, text: t.trim() })).filter((l) => l.text) };
}
/** the run's plan's styles (for the reading's words) */
export const planStylesOf = (view: Obj | null | undefined): string[] => {
  const inputs = view && isObj(view.inputs) ? view.inputs : {};
  return (readPlan(inputs.plan, ownKeysOf(inputs.templates))?.styles ?? []).slice();
};

// ── CB6: the try's steps as the shared live list shows them (Motion control's, Character swap's) ─────────────────────
/** a call's inputs without the run's own figure (the reading's share of the price rides on each call) */
const ownOf = (sent: Obj | null): Obj | null => {
  if (!sent) return null;
  const { analysisUsd: _a, ...own } = sent;
  void _a;
  return own;
};
/** "Open in <model>": a slide's or a grid's call ("s0", "g0") as that model's own call in the Studio — its model, its
 *  prompt, its pictures, its settings (lib/studio/runSteps standaloneOf); null before the call is claimed. Pure. */
export function carouselCallOpen(view: Obj | null | undefined, key: string): { model: string; inputs: Obj } | null {
  const st = carouselStepsOf(view);
  const n = Number(key.slice(1));
  const c = key.startsWith("s") ? st.slides.find((x) => x.i === n) : key.startsWith("g") ? st.grids.find((x) => x.i === n) : undefined;
  return c ? standaloneOf(ownOf(c.sent)) : null;
}
const LIVE_STATE: Record<CbState, LiveStepState> = { done: "done", running: "running", waiting: "waiting", failed: "failed", skipped: "failed" };
/** a reading in plain words as one text: its lines first (the two-line preview shows them), then what it saw and what
 *  must stay. Pure. */
export function readingText(r: PlainReading | null): string | null {
  if (!r) return null;
  const parts: string[] = [];
  // the step's own name says what they are ("Her positions" / "The four shots"): the lines alone, one a line
  if (r.lines.length) parts.push(r.lines.map((l) => `${l.tag}: ${l.text}`).join("\n"));
  if (r.facts.length) parts.push(r.facts.map((f) => `${f.k}: ${f.v}`).join("\n"));
  if (r.keep.length) parts.push(`Keep: ${r.keep.join("; ")}`);
  return parts.join("\n\n") || null;
}
export type CarouselLive = {
  steps: LiveStep[];
  /** what it cost so far (the rows'; the estimates where a call has no cost yet) */
  total: number;
  estimated: boolean;
  /** the pictures Lab made (the slides, the grids, the cut): the Lightbox's Edit (LE4) */
  made: ReadonlySet<string>;
};
/** a run view → its steps in run order, each as it stands now: the meta prompt Gemini was given and its reading, then
 *  every slide (its model with what it got — her picture, her face —, its prompt, what it made), and on a run with
 *  grids the grid's meta prompt and reading, each grid and the cut. A slide's or grid's step opens as its model on its
 *  own (`open`, its key "s0" / "g0") once its call is claimed. Pure. */
export function carouselLiveSteps(view: Obj | null | undefined): CarouselLive {
  const st = carouselStepsOf(view);
  const m = st.models;
  const steps: LiveStep[] = [];
  const pics = (list: readonly CbPic[]): LiveMedia[] => list.map((p) => ({ url: p.url, kind: "image", label: p.label }));
  const reading = (key: "read" | "gridRead", a: CbAsk, words: PlainReading | null) => {
    const grid = key === "gridRead";
    // the meta prompt it was given (DS1's "Meta prompt" step: the words, written before the call), then its reading
    if (a.asked) steps.push({ key: `${key}Ask`, name: grid ? STEP_NAMES.gridRead : STEP_NAMES.read, line: `What ${m.reader} is asked`, state: "done", text: a.asked, textLabel: "Meta prompt" });
    steps.push({
      key, name: grid ? "The four shots" : "Her positions", line: m.reader, state: LIVE_STATE[a.state], usd: a.state === "done" ? a.usd : null,
      startedAt: a.startedAt, finishedAt: a.finishedAt, error: a.error, media: pics(a.pics), text: readingText(words), textLabel: grid ? "The four shots" : "Her positions",
    });
  };
  const call = (key: string, c: CbCall, model: string, at: string, made: readonly LiveMedia[]): LiveStep => ({
    key, name: c.tag, line: `${at} · 3:4`, state: LIVE_STATE[c.state], usd: c.usd || null, startedAt: c.startedAt, finishedAt: c.finishedAt, error: c.error,
    // what it got (her picture, her face …) and what it made; its prompt names the pictures it got (img1, img2 …)
    media: [...pics(c.pics), ...made], refs: pics(c.pics), text: c.prompt || null, textLabel: "Prompt", main: true,
    ...(standaloneOf(ownOf(c.sent)) ? { open: { label: `Open in ${model}`, title: `${model} on its own in the Studio with exactly what this ${c.tag.startsWith(STEP_NAMES.grid) ? "grid" : "slide"} got: the prompt, the pictures, the settings. Nothing runs until you press Generate.` } } : {}),
  });
  const inputs = view && isObj(view.inputs) ? view.inputs : {};
  if (st.read) reading("read", st.read, slidesReadingWords(st.read.answer, planStylesOf(view), inputs.templates));
  // CT1: each slide named by its position's model (a run of several)
  const slideAt = (c: CbCall) => m.positions?.[c.style ?? ""] ?? modelAt(m.slides, m.slideQuality);
  const slideName = (c: CbCall) => (m.positions?.[c.style ?? ""] ?? m.slides).replace(/ · [124]K$/, "");
  for (const c of st.slides) steps.push(call(`s${c.i}`, c, slideName(c), slideAt(c), c.url ? [{ url: c.url, kind: "image", label: `Made · ${c.tag}` }] : []));
  if (st.gridRead) reading("gridRead", st.gridRead, gridReadingWords(st.gridRead.answer));
  for (const c of st.grids) steps.push(call(`g${c.i}`, c, m.grid, modelAt(m.grid, m.gridQuality), c.url ? [{ url: c.url, kind: "image", label: `Made · ${c.tag}` }] : []));
  const split = st.steps.find((x) => x.key === "split");
  if (split) {
    const cut: LiveMedia[] = st.cut.flatMap((url, k) => (url ? [{ url, kind: "image" as const, label: `${STEP_NAMES.grid} ${Math.floor(k / GRID_SLIDES) + 1} · ${(k % GRID_SLIDES) + 1}/${GRID_SLIDES}` }] : []));
    steps.push({ key: "split", name: STEP_NAMES.split, line: split.state === "failed" || split.state === "skipped" ? split.line : "A plain crop · lossless PNG · free", state: LIVE_STATE[split.state], startedAt: split.startedAt, finishedAt: split.finishedAt, media: cut });
  }
  const made = new Set([...st.slides.map((c) => c.url), ...st.grids.map((c) => c.url), ...st.cut].filter((u): u is string => !!u));
  return { steps, total: st.total, estimated: st.estimated, made };
}
