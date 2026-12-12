// A Carousel try's steps (CB5a, 2026-12-02 — the owner, after trying it live: "I can't see the process, can't know what
// the reference was even used, if it was used correctly"; earlier: "it should show the steps … the same way they show
// with the template, with the other engine … It shows the method"; "I don't like how we name the steps … it should just
// be prompt, or meta prompt"). PURE: no React, no network — play/carousel/CarouselTry.tsx and CarouselSteps.tsx read it,
// scripts/character-swap-golden.mts pins it.
//
// The steps, in run order, named in plain words: To reproduce (her picture) · Meta prompt (Gemini's reading) · Prompts
// (one per slide, written by a script) · Slides (Nano Banana 2, 1K) — and on a run with grids: Grid meta prompt (Gemini's
// four shots) · Grid (Nano Banana 2, one 4K picture per grid) · Cut into 4. Everything a step shows is READ FROM THE RUN
// as stored — the step rows' `inputs` (what each call was sent: a Gemini call's parts, a Nano Banana call's prompt and
// pictures) and `outputs` — never rebuilt from today's code; before a call is claimed, the script step that built it (its
// outputs: the reading's parts, the plan's prompts) stands in. Each picture sent is named by matching it to the run's own
// pictures: "Her picture", "Her face", "Her bust · grey".
//
// The manual step: a slide's prompt (or a grid's) changed → ONE remake, a small run of its own (run-definition, one
// Nano Banana 2 call — 1K 3:4 for a slide; 4K 3:4 + the free cut for a grid — with the pictures that call was sent),
// stamped params.studio { page: "carousel-step", model: "custom:carousel", carousel: { of: <run>, slide | grid } }. The
// try reads its run's remakes back: the newest made one is in the slide's place (or the take picked, kept per try in the
// browser); a remake being made shows as being made in place. Remakes are never tries of their own (the strip and
// isCarouselRun leave them out).
// CM1 (2026-12-12): every model word is the run's (carouselEngine carouselModelsOf: its readerName / makerName /
// gridMakerName inputs, else the defaults'); a remake goes with the models picked in the bar now (RemakeModel →
// lib/carousel/makers.ts carouselCallFields) — none / the defaults = today's exact call.

import { CAROUSEL_READ_USD, CAROUSEL_USD_PER_SLIDE, readPlan } from "@/lib/carousel/types";
import { ownKeysOf, ownNameOf } from "@/lib/carousel/templates";
import { CAROUSEL_GRID_USD, GRID_ASPECT, GRID_MODEL, GRID_READ_USD, GRID_RESOLUTION, GRID_SLIDES } from "@/lib/carousel/grid";
import { CAROUSEL_ENGINE, CAROUSEL_NAME } from "@/lib/studio/characterSwap";
import {
  CAROUSEL_SLIDE_MODEL, ENGINE_STYLES, STYLE_COPY, carouselRunOf, modelAt, slideTag, type CarouselModelNames, type CarouselRunView, type CarouselSlide,
} from "@/lib/studio/carouselEngine";
import { CAROUSEL_MAKER, carouselCallFields, carouselMakerOf, type CarouselCall } from "@/lib/carousel/makers";
import { makerUsd } from "@/lib/describeGenerate/generators";
import type { SwapQuality } from "@/lib/studio/characterSwap";
import type { WorkflowDefinition } from "@/lib/workflows/types";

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
};
/** one Gemini call: the pictures and the words it was sent, and its answer */
export type CbAsk = { state: CbState; error: string | null; pics: CbPic[]; asked: string; answer: Obj | null; raw: string | null; usd: number };
/** one Nano Banana call: a slide's edit, or a grid's */
export type CbCall = {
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
      const images = Array.isArray(call.images) ? call.images : Array.isArray(p.images) ? p.images : [];
      slides.push({
        i: s.i, tag: s.tag, state: s.state === "made" ? "done" : s.state === "making" ? "running" : s.state === "waiting" ? "waiting" : "failed",
        prompt, pics: labelPics(images, known, [PIC_LABELS.photo, PIC_LABELS.face]), url: s.url, usd: num(it?.usd), error: s.error ?? (typeof p.error === "string" ? p.error : null),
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
    const est = slideUsd > 0 ? 0 : slides.length * slideRate;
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
      const images = Array.isArray(call.images) ? call.images : Array.isArray(p.images) ? p.images : gridImages;
      const url = str(outs(it).image) || null;
      let gs = stateOf(it?.status, ended);
      if (gs === "done" && !url) gs = "failed";
      if (!it && st === "failed") gs = "failed";
      grids.push({
        i: g, tag: `${STEP_NAMES.grid} ${g + 1}`, state: gs, prompt, pics: labelPics(images, known, [PIC_LABELS.photo, PIC_LABELS.face, PIC_LABELS.bust]), url, usd: num(it?.usd),
        error: errOf(it) ?? (gs === "failed" ? gridRead.error : null),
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

// ── the manual step: one prompt changed, made again ─────────────────────────────────────────────────────────────────
export const REMAKE_PAGE = "carousel-step";
/** what a remake is of: a run's slide (0-based, plan order) or grid (0-based) */
export type RemakeTarget = { of: string; slide: number } | { of: string; grid: number };
export const REMAKE_PRICE = { slide: CAROUSEL_USD_PER_SLIDE, grid: CAROUSEL_GRID_USD } as const;
/** a run's params.studio → what it remakes; null = not a remake. Pure. */
export function remakeOf(studio: unknown): RemakeTarget | null {
  if (!isObj(studio) || !isObj(studio.carousel)) return null;
  const c = studio.carousel;
  const of = str(c.of).trim();
  if (!of) return null;
  if (typeof c.slide === "number" && Number.isInteger(c.slide) && c.slide >= 0) return { of, slide: c.slide };
  if (typeof c.grid === "number" && Number.isInteger(c.grid) && c.grid >= 0) return { of, grid: c.grid };
  return null;
}
/** a remake's place: "s3" (slide 3, 0-based), "g0" (grid 1) */
export const slotOf = (t: { slide: number } | { grid: number }): string => ("slide" in t ? `s${t.slide}` : `g${t.grid}`);

/** CM1: the model a remake goes with — the one picked in the bar now (its id, spec when it is not one of the table's,
 *  its size as makerFields reads it, its name for the step's title); null / Nano Banana 2 at the default size = today's */
export type RemakeModel = { maker: string; spec?: string | null; size: string; name: string; quality: SwapQuality | null };
/** the one call, as the run's `edit` / `grid` step sends it (the same keys in the same order; the prompt as changed, the
 *  pictures that call was sent) */
function callWith(model: string, resolution: string, prompt: string, images: readonly string[], characterId: string | null, aspect: string = GRID_ASPECT): Obj {
  return {
    model,
    prompt,
    images: [...images],
    resolution,
    aspect_ratio: aspect,
    seed: -1,
    top_p: 0.95,
    temperature: 1,
    thinking_level: "default",
    enable_web_search: false,
    ...(characterId ? { characterId } : {}),
  };
}
/** a remake's call: Nano Banana 2 → the run's own keys (only its ratio / resolution read from the size); another model →
 *  its fields (carouselCallFields, no reading cost on it). Pure. */
function remakeWith(call: CarouselCall, dflt: { model: string; resolution: string }, prompt: string, images: readonly string[], characterId: string | null, m?: RemakeModel | null): Obj {
  if (!m || m.maker === CAROUSEL_MAKER) {
    if (!m) return callWith(dflt.model, dflt.resolution, prompt, images, characterId);
    const f = carouselCallFields(call, { maker: CAROUSEL_MAKER, size: m.size, prompt, images, characterId, analysisUsd: 0 });
    return callWith(dflt.model, str(f.resolution) || dflt.resolution, prompt, images, characterId, str(f.aspect_ratio) || GRID_ASPECT);
  }
  const { analysisUsd: _a, ...f } = carouselCallFields(call, { maker: m.maker, makerSpec: m.spec ?? undefined, size: m.size, prompt, images: [...images], characterId, analysisUsd: 0 });
  void _a;
  return f;
}
const isPicked = (m?: RemakeModel | null): m is RemakeModel => !!m && m.maker !== CAROUSEL_MAKER;
/** a slide made again: ONE edit — Nano Banana 2 at 1K 3:4 (CM1: or the model picked in the bar) — the definition
 *  run-definition takes. Pure. */
export function slideRemakeDefinition(prompt: string, images: readonly string[], characterId: string | null, m?: RemakeModel | null): WorkflowDefinition {
  return {
    name: `${CAROUSEL_NAME} · Slide again`,
    version: 1,
    inputs: [],
    steps: [{ key: "slide", kind: "model", title: isPicked(m) ? m.name : CAROUSEL_SLIDE_MODEL, with: remakeWith("slide", { model: SLIDE_MODEL_ID, resolution: "1k" }, prompt, images, characterId, m), retry: { on: ["declined", "transient"], times: 1 }, timeoutS: 5400 }],
    outputs: [{ key: "image", from: "$steps.slide.outputs.image" }],
  } as WorkflowDefinition;
}
/** a grid made again: ONE call — Nano Banana 2 at 4K 3:4 (CM1: or the model picked in the bar) — then the free cut into
 *  its four slides (the split writes their rows: the grid is a step on the way, the cut slides the finals). Pure. */
export function gridRemakeDefinition(prompt: string, images: readonly string[], characterId: string | null, m?: RemakeModel | null): WorkflowDefinition {
  return {
    name: `${CAROUSEL_NAME} · Grid again`,
    version: 1,
    inputs: [],
    steps: [
      { key: "grid", kind: "model", title: m ? `${modelAt(isPicked(m) ? m.name : CAROUSEL_SLIDE_MODEL, m.quality)} grid` : `${CAROUSEL_SLIDE_MODEL} · 4K grid`, with: remakeWith("grid", { model: GRID_MODEL, resolution: GRID_RESOLUTION }, prompt, images, characterId, m), retry: { on: ["declined", "transient"], times: 1 }, timeoutS: 5400 },
      { key: "split", kind: "media", title: STEP_NAMES.split, when: "$steps.grid.outputs.image", with: { op: "split", grids: ["$steps.grid.outputs.image"] } },
    ],
    outputs: [
      { key: "grid", from: "$steps.grid.outputs.image" },
      { key: "slides", from: "$steps.split.outputs.urls" },
    ],
  } as WorkflowDefinition;
}
/** the remake's press: POST /api/workflows/run-definition { id, definition, inputs: {}, note, characterId, studio } —
 *  the stamp says what it remakes (page "carousel-step": never a try of its own). CM1: `m` = the bar's model now. Pure. */
export function remakeBody(t: RemakeTarget, call: { prompt: string; images: readonly string[] }, characterId: string | null, id: string, m?: RemakeModel | null): {
  id: string; definition: WorkflowDefinition; inputs: Record<string, never>; note: string; characterId?: string; studio: Obj;
} {
  const grid = "grid" in t;
  return {
    id,
    definition: grid ? gridRemakeDefinition(call.prompt, call.images, characterId, m) : slideRemakeDefinition(call.prompt, call.images, characterId, m),
    inputs: {},
    note: `Studio · ${CAROUSEL_NAME} · ${grid ? "Grid" : "Slide"} again`,
    ...(characterId ? { characterId } : {}),
    studio: { v: 1, page: REMAKE_PAGE, model: CAROUSEL_ENGINE, prompt: "", carousel: grid ? { of: t.of, grid: t.grid } : { of: t.of, slide: t.slide } },
  };
}

// ── the remakes read back: the takes of each place ──────────────────────────────────────────────────────────────────
/** one take of a place: the run's own (`id` "original") or a remake's */
export type Take = {
  id: string;
  /** 1 = the run's own; 2… = the remakes in the order made */
  n: number;
  at: number;
  state: "made" | "making" | "failed";
  /** a slide: its picture; a grid: the 4K grid */
  url: string | null;
  /** a grid: its four cut slides */
  cut: (string | null)[];
  prompt: string;
  error: string | null;
};
export type RemakeRow = { id: string; createdAt: string; studio: unknown; view?: Obj | null };
/** a remake run's view → its take (a grid's: made once cut) */
function takeOfView(row: RemakeRow, grid: boolean, n: number): Take {
  const v = row.view ?? null;
  const steps = v && Array.isArray(v.steps) ? (v.steps as Obj[]) : [];
  const first = steps.find((s) => s.key === (grid ? "grid" : "slide")) ?? null;
  const split = grid ? (steps.find((s) => s.key === "split") ?? null) : null;
  const status = str(v?.status);
  const f = first && isObj(first.outputs) ? first.outputs : {};
  const url = str(f.image) || null;
  const urls = split && isObj(split.outputs) && Array.isArray(split.outputs.urls) ? (split.outputs.urls as unknown[]).map((u) => str(u) || null) : [];
  const made = grid ? !!url && urls.some(Boolean) : !!url;
  const ended = status === "done" || status === "failed" || status === "cancelled";
  const err = (first && typeof first.error === "string" && first.error) || (split && typeof split.error === "string" && split.error) || str(v?.error) || null;
  const prompt = first && isObj(first.inputs) ? str(first.inputs.prompt) : "";
  return {
    id: row.id, n, at: Date.parse(row.createdAt) || 0,
    state: made && (status === "done" || !grid || str(split?.status) === "done") ? "made" : !v || !ended ? "making" : "failed",
    url, cut: grid ? Array.from({ length: GRID_SLIDES }, (_, k) => urls[k] ?? null) : [], prompt, error: made ? null : err,
  };
}
/** the remakes of one run → the takes of each place ("s3", "g0"), oldest first, the run's own first. Pure. */
export function takesOf(runId: string, steps: Pick<CarouselSteps, "slides" | "grids" | "cut">, remakes: readonly RemakeRow[]): Map<string, Take[]> {
  const out = new Map<string, Take[]>();
  const mine = remakes
    .map((row) => ({ row, t: remakeOf(row.studio) }))
    .filter((x): x is { row: RemakeRow; t: RemakeTarget } => !!x.t && x.t.of.toLowerCase() === runId.toLowerCase())
    .sort((a, b) => (Date.parse(a.row.createdAt) || 0) - (Date.parse(b.row.createdAt) || 0));
  for (const { row, t } of mine) {
    const key = slotOf(t);
    let list = out.get(key);
    if (!list) {
      const grid = "grid" in t;
      const own = grid ? steps.grids[t.grid] : steps.slides.find((s) => s.i === t.slide);
      if (!own) continue;
      const cut = grid ? steps.cut.slice(t.grid * GRID_SLIDES, t.grid * GRID_SLIDES + GRID_SLIDES) : [];
      list = [{
        id: "original", n: 1, at: 0, state: own.state === "done" && own.url && (!grid || cut.some(Boolean)) ? "made" : own.state === "failed" || own.state === "skipped" ? "failed" : "making",
        url: own.url, cut, prompt: own.prompt, error: own.error,
      }];
      out.set(key, list);
    }
    list.push(takeOfView(row, "grid" in t, list.length + 1));
  }
  return out;
}
/** the take in a place: the one picked (when it is made), else a remake still being made when it is the newest, else the
 *  newest made, else the run's own. Pure. */
export function takeInPlace(takes: readonly Take[], picked: string | null | undefined): Take | null {
  if (!takes.length) return null;
  const pick = picked ? takes.find((t) => t.id === picked && t.state === "made") : undefined;
  if (pick) return pick;
  const newest = takes[takes.length - 1];
  if (newest.id !== "original" && newest.state === "making") return newest;
  return [...takes].reverse().find((t) => t.state === "made") ?? takes[0];
}
/** the slides as the carousel has them now: each place's take in place (a slide's picture; a grid's four cut slides),
 *  a remake being made shows as being made. `picks` = the take picked per place (kept in the browser). Pure. */
export function slidesInPlace(r: Pick<CarouselRunView, "slides">, takes: ReadonlyMap<string, readonly Take[]>, picks: Readonly<Record<string, string>>): CarouselSlide[] {
  return r.slides.map((s) => {
    const key = s.grid ? `g${s.grid.n - 1}` : `s${s.i}`;
    const list = takes.get(key);
    if (!list || list.length < 2) return s;
    const t = takeInPlace(list, picks[key]);
    if (!t || t.id === "original") return s;
    if (t.state === "making") return { ...s, state: "making", url: null, error: null };
    const url = s.grid ? (t.cut[s.grid.panel - 1] ?? null) : t.url;
    return url ? { ...s, state: "made", url, error: null } : s;
  });
}
