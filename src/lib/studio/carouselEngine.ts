// The Carousel engine of the Image Studio (CB2, 2026-12-01 — the owner: "It was supposed to be Nanobanana 2.0 dev with my
// specific prompts"; "you just put in the picture you want, and that should already be a generated image of the model …
// if you don't have it, you first do a swap … after the swap, you put that picture in the carousel, and then in the
// carousel you select different positions you want"; "For now, just put those that we had before"). PURE: no React, no
// network — StudioPlay (play/carousel/), the /studio/carousel redirect, Trending's hand-offs, History's Open in Studio
// and scripts/character-swap-golden.mts read it.
//
// Carousel = the Nano Banana carousel (CR1's page, removed by CB1, as an engine): ONE picture of her in the bar, her face
// (her ★ Face asset, or another of her face pictures), the positions — the seven styles in CR1's order and words, each
// on / off with its count (1–6, now ≤ 2), DEFAULT_PLAN on start. One press = ONE run of builtin:carousel { photo,
// characterId, faceAssetId, plan } — the recipe, its prompts (lib/carousel/prompts.ts, the owner's) and its model (Nano
// Banana 2 edit-developer, 1k, 3:4) untouched — stamped as a try of the Image Studio (params.studio, model
// "custom:carousel"). The try shows its slides in plan order ("Pro 2"); Download carousel zips the originals.
// CB1 (the Character swap per slide, kept as one set) was not it: its runs (model "custom:carousel" WITH a swap stamp)
// read as Character swap tries (isCarouselRun says no).

import {
  CAROUSEL_READ_USD, CAROUSEL_STYLES, CAROUSEL_USD_PER_SLIDE, NOW_MAX, PER_STYLE, isCarouselStyle, isDeclinedReason, planSlides, readPlan, withCount,
  type CarouselPlan, type CarouselStyle,
} from "@/lib/carousel/types";
import { CAROUSEL_ENGINE, CAROUSEL_NAME } from "@/lib/studio/characterSwap";
import type { StudioPic, StudioValue } from "@/lib/studio/play";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const CAROUSEL_WORKFLOW = "builtin:carousel";
/** the models, as the menu's pane names them (lib/workflows/builtins/carousel.ts) */
export const CAROUSEL_READ_MODEL = "Gemini 3.8 Flash";
export const CAROUSEL_SLIDE_MODEL = "Nano Banana 2";

// ── the words (CR1's, carouselView.ts at 375eb55) ──────────────────────────────────────────────────────────────────────
export const STYLE_COPY: Readonly<Record<CarouselStyle, { name: string; meaning: string; phone: string }>> = {
  now: { name: "Now", meaning: "A small change: the same moment, a breath later.", phone: "The same moment, a breath later." },
  big: { name: "Big", meaning: "A clearly visible pose change.", phone: "A clearly visible pose change." },
  moment: { name: "Moment", meaning: "What she naturally does a few seconds later.", phone: "What she does a few seconds later." },
  pro: { name: "Pro", meaning: "The next pose a confident model would strike.", phone: "The next pose a confident model would strike." },
  // SC1: the scene styles — the same shoot, the camera and her place in it move
  angle: { name: "Angle", meaning: "The same moment from another camera angle: from above, low, from the side, closer.", phone: "Another camera angle on the same moment." },
  spot: { name: "Spot", meaning: "She moves to another place in the same room and poses there.", phone: "Another place in the same room." },
  prop: { name: "Prop", meaning: "She uses something from the scene: the foam, a towel, a glass.", phone: "She uses something from the scene." },
};
export const CAROUSEL_WORDS = {
  name: CAROUSEL_NAME,
  /** the Engine menu's row */
  tag: "Her positions from one picture",
  price: `≈ $${CAROUSEL_USD_PER_SLIDE} a slide`,
  /** the menu's pane */
  paneLine: "Put in a picture of her: a Character swap result or one of her pictures.",
  paneHow: "Gemini 3.8 Flash reads the picture once and writes one position per slide; Nano Banana 2 makes each slide: her, the same place and light, in that position.",
  /** the bar */
  picture: "Her picture",
  pictureNote: "a Character swap result or one of hers",
  pictureEmpty: "Drop her picture",
  pictureTip: "Trending, Saved and your tries on the right: drag one in, or press + on it. A drop replaces it.",
  face: "Her face",
  faceNote: "sent only when her face shows",
  noFace: "She has no face picture yet: add one on her page.",
  positions: "Positions",
  poseGroup: "Her pose",
  poseTip: "The camera and her place stay; she moves",
  sceneGroup: "The scene",
  sceneTip: "The same shoot and place; the camera and her spot in it move",
  reset: "Default · 4 × 2",
  fewer: "One fewer",
  more: "One more",
  count: (n: number) => (n === 1 ? "1 slide" : `${n} slides`),
  /** blocked (Generate's title, the foot's line) */
  noCharacter: "Pick her first",
  noPicture: "Put her picture in first",
  noFaceBlock: "She has no face picture: add one on her page",
  noStyle: "Pick at least one position",
  foot: (n: number) => `${n === 1 ? "1 slide" : `${n} slides`} · ${CAROUSEL_SLIDE_MODEL}`,
  breakdown: (n: number, rate: string) => `${n} ${n === 1 ? "slide" : "slides"} × ${rate} on your Atlas key, plus the read ≈ $${CAROUSEL_READ_USD} (${CAROUSEL_READ_MODEL})`,
  /** the empty Output */
  emptyOut: "Pick her, put her picture in the bar, choose the positions, then Generate.",
} as const;

// ── the positions (the plan) ─────────────────────────────────────────────────────────────────────────────────────────
/** which styles are on, and each one's count (kept while a style is off) */
export type PlanState = { on: Record<CarouselStyle, boolean>; counts: Record<CarouselStyle, number> };
/** DEFAULT_PLAN: now · big · moment · pro × 2 on, the scene styles off */
export const DEFAULT_PLAN_STATE: PlanState = {
  on: { now: true, big: true, moment: true, pro: true, angle: false, spot: false, prop: false },
  counts: { now: 2, big: 2, moment: 2, pro: 2, angle: 2, spot: 2, prop: 2 },
};
export const capOf = (s: CarouselStyle): number => (s === "now" ? NOW_MAX : PER_STYLE.max);
const clamp = (s: CarouselStyle, n: number): number => Math.min(capOf(s), Math.max(PER_STYLE.min, Math.round(Number.isFinite(n) ? n : PER_STYLE.min)));
export const copyPlanState = (p: PlanState): PlanState => ({ on: { ...p.on }, counts: { ...p.counts } });
export const togglePlan = (p: PlanState, s: CarouselStyle): PlanState => ({ on: { ...p.on, [s]: !p.on[s] }, counts: { ...p.counts } });
/** − / + (− fades at 1, + at the cap: a press there changes nothing) */
export const stepPlan = (p: PlanState, s: CarouselStyle, by: 1 | -1): PlanState => ({ on: { ...p.on }, counts: { ...p.counts, [s]: clamp(s, p.counts[s] + by) } });
/** the plan the run takes (types.ts's shape: the styles on in the canonical order, perStyle 2, a count only where a style
 *  differs — withCount's rule); null = every style off */
export function planOf(p: PlanState): CarouselPlan | null {
  const styles = CAROUSEL_STYLES.filter((s) => p.on[s]);
  if (!styles.length) return null;
  let plan: CarouselPlan = { styles, perStyle: 2 };
  for (const s of styles) plan = withCount(plan, s, p.counts[s]);
  return plan;
}
/** a run's plan back into the positions — styles off keep the default count */
export function planStateOf(plan: CarouselPlan | null): PlanState {
  const out = copyPlanState(DEFAULT_PLAN_STATE);
  if (!plan) return out;
  for (const s of CAROUSEL_STYLES) out.on[s] = plan.styles.includes(s);
  for (const s of plan.styles) out.counts[s] = clamp(s, plan.counts?.[s] ?? plan.perStyle);
  return out;
}
export const isDefaultPlan = (p: PlanState): boolean => JSON.stringify(p) === JSON.stringify(DEFAULT_PLAN_STATE);
export const slideCountOf = (p: PlanState): number => {
  const plan = planOf(p);
  return plan ? planSlides(plan).length : 0;
};
export type PositionView = { style: CarouselStyle; name: string; meaning: string; phone: string; on: boolean; n: number; canDec: boolean; canInc: boolean; scene: boolean };
const SCENE = new Set<CarouselStyle>(["angle", "spot", "prop"]);
/** the seven rows in CR1's order */
export function positionsOf(p: PlanState): PositionView[] {
  return CAROUSEL_STYLES.map((s) => ({
    style: s, ...STYLE_COPY[s], on: p.on[s], n: p.counts[s], canDec: p.counts[s] > PER_STYLE.min, canInc: p.counts[s] < capOf(s), scene: SCENE.has(s),
  }));
}
/** a slide's name: "Pro 2" */
export const slideTag = (style: string, n: number): string => `${isCarouselStyle(style) ? STYLE_COPY[style].name : style} ${n}`;

// ── the engine's state in the page (draft.settings["custom:carousel"] — values only, so the stored page keeps them) ──
export type CarouselState = {
  /** her picture (on our storage); null = none yet */
  picture: StudioPic | null;
  plan: PlanState;
  /** her face picked (an ASSET id); null = her ★ default */
  face: string | null;
};
export const emptyCarousel = (): CarouselState => ({ picture: null, plan: copyPlanState(DEFAULT_PLAN_STATE), face: null });
/** the page's stored values → the state (unknown keys ignored, counts clamped). Pure. */
export function carouselStateOf(v: Record<string, StudioValue> | undefined | null): CarouselState {
  const o = v ?? {};
  const url = str(o.picture);
  const plan = copyPlanState(DEFAULT_PLAN_STATE);
  if (typeof o.styles === "string") {
    const on = new Set(o.styles.split(",").map((x) => x.trim()));
    for (const s of CAROUSEL_STYLES) plan.on[s] = on.has(s);
  }
  for (const s of CAROUSEL_STYLES) if (typeof o[s] === "number") plan.counts[s] = clamp(s, o[s] as number);
  return {
    picture: /^https?:\/\//.test(url) ? { url, kind: "image", label: str(o.pictureLabel), from: str(o.pictureFrom) } : null,
    plan,
    face: str(o.face) || null,
  };
}
/** the state → the page's stored values. Pure. */
export function carouselSettingsOf(s: CarouselState): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = { styles: CAROUSEL_STYLES.filter((x) => s.plan.on[x]).join(",") };
  for (const x of CAROUSEL_STYLES) out[x] = s.plan.counts[x];
  if (s.picture) Object.assign(out, { picture: s.picture.url, pictureLabel: s.picture.label, pictureFrom: s.picture.from });
  if (s.face) out.face = s.face;
  return out;
}

// ── her face (CR1's: her face pictures only, ★ first) ─────────────────────────────────────────────────────────────────
export type FaceAsset = { id: string; url: string; is_default: boolean; name?: string | null; label?: string | null; sort?: number; created_at?: string };
export type FaceThumb = { id: string; url: string; star: boolean; on: boolean; title: string };
/** the face that goes: the chosen one when it is still hers, else her ★ default, else her first; null = none */
export function faceIdOf(faces: readonly FaceAsset[], selected: string | null): string | null {
  if (selected && faces.some((a) => a.id === selected)) return selected;
  return (faces.find((a) => a.is_default) ?? faces[0])?.id ?? null;
}
export function faceThumbsOf(faces: readonly FaceAsset[], selected: string | null): FaceThumb[] {
  const sorted = [...faces].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  const star = sorted.find((a) => a.is_default) ?? null;
  const ordered = star ? [star, ...sorted.filter((a) => a !== star)] : sorted;
  const sel = faceIdOf(faces, selected);
  return ordered.map((a) => ({ id: a.id, url: a.url, star: a.is_default, on: a.id === sel, title: `${a.label?.trim() || a.name?.trim() || "Face"}${a.is_default ? " · ★ her default" : ""}` }));
}

// ── blocked, the price ───────────────────────────────────────────────────────────────────────────────────────────────
/** why Generate cannot go; null = it can */
export function carouselBlocked(o: { characterId: string | null; picture: StudioPic | null; face: string | null; slides: number }): string | null {
  if (!o.characterId) return CAROUSEL_WORDS.noCharacter;
  if (!o.picture) return CAROUSEL_WORDS.noPicture;
  if (!o.face) return CAROUSEL_WORDS.noFaceBlock;
  if (o.slides <= 0) return CAROUSEL_WORDS.noStyle;
  return null;
}
/** a press's price: slides × the slide's rate (the dry run's when it answered, else $0.028) + the read ≈ $0.004
 *  (8 → ≈ $0.23). Pure. */
export function carouselPriceOf(o: { n: number; rate?: number | null }): { usd: number; rate: number; tip: string } {
  const rate = o.rate && o.rate > 0 ? o.rate : CAROUSEL_USD_PER_SLIDE;
  const r = `$${rate < 0.1 ? rate.toFixed(3).replace(/0$/, "") : rate.toFixed(2)}`;
  return { usd: Math.max(0, o.n) * rate + CAROUSEL_READ_USD, rate, tip: CAROUSEL_WORDS.breakdown(Math.max(0, o.n), r) };
}
/** the dry run's estimate → the per-slide rate (the edit step's usd over the slides it counted); null = not known */
export function slideRateFromEstimate(est: { steps?: readonly { key?: unknown; kind?: unknown; usd?: unknown }[] } | null | undefined, n: number): number | null {
  const s = (est?.steps ?? []).find((x) => x.key === "edit" || x.kind === "model");
  const usd = typeof s?.usd === "number" ? s.usd : 0;
  return n > 0 && usd > 0 ? Math.round((usd / n) * 1e6) / 1e6 : null;
}

// ── the press ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type CarouselPress = { picture: StudioPic; characterId: string; faceAssetId: string; plan: CarouselPlan };
/** ONE run of builtin:carousel (POST /api/workflows/builtin:carousel/run): the four inputs CR1 sent, byte for byte (the
 *  picture on our storage, her, her face's ASSET id, the plan), and the Studio's stamp so it is a try of the Image Studio
 *  (params.source "studio", params.studio: model "custom:carousel", the picture, settings { plan }). Pure. */
export function carouselRunBody(p: CarouselPress, id: string): {
  ref: typeof CAROUSEL_WORKFLOW;
  body: { inputs: Record<string, unknown>; characterId: string; id: string; note: string; studio: Record<string, unknown> };
} {
  return {
    ref: CAROUSEL_WORKFLOW,
    body: {
      inputs: { photo: p.picture.url, characterId: p.characterId, faceAssetId: p.faceAssetId, plan: p.plan },
      characterId: p.characterId,
      id,
      note: `Studio · ${CAROUSEL_NAME}`,
      studio: {
        v: 1,
        model: CAROUSEL_ENGINE,
        prompt: "",
        pictures: [{ url: p.picture.url, kind: "image", label: p.picture.label, from: p.picture.from }],
        settings: { plan: p.plan },
        characterId: p.characterId,
        template: null,
        edited: false,
      },
    },
  };
}
/** a run's params.studio is a Carousel try (the Nano Banana carousel): its model is the Carousel's and it carries NO
 *  swap part (CB1's one-swap-per-slide runs carry one: they are Character swap tries). Pure. */
export function isCarouselRun(studio: unknown): boolean {
  return isObj(studio) && studio.model === CAROUSEL_ENGINE && !isObj(studio.swap);
}
/** a carousel run (its view: inputs + stamp) back in the bar — her picture, the plan, her face, her. Pure. */
export function carouselOfRun(view: { inputs?: unknown; studio?: unknown }): { state: CarouselState; characterId: string | null } | null {
  const inputs = isObj(view.inputs) ? view.inputs : {};
  const st = isObj(view.studio) ? view.studio : {};
  const url = str(inputs.photo);
  if (!/^https?:\/\//.test(url)) return null;
  const pic0 = Array.isArray(st.pictures) && isObj(st.pictures[0]) && str(st.pictures[0].url) === url ? (st.pictures[0] as Obj) : null;
  const plan = readPlan(inputs.plan) ?? (isObj(st.settings) ? readPlan(st.settings.plan) : null);
  return {
    state: {
      picture: { url, kind: "image", label: str(pic0?.label) || "From the run", from: str(pic0?.from) || CAROUSEL_NAME },
      plan: planStateOf(plan),
      face: str(inputs.faceAssetId) || null,
    },
    characterId: str(inputs.characterId) || str(st.characterId) || null,
  };
}

// ── the run read back: its slides in plan order ──────────────────────────────────────────────────────────────────────
export type SlideState = "waiting" | "making" | "made" | "declined" | "failed";
export type CarouselSlide = {
  i: number;
  style: string;
  n: number;
  /** "Pro 2" */
  tag: string;
  /** the read's position sentence; null before the read */
  sentence: string | null;
  state: SlideState;
  /** the slide's original file (made) */
  url: string | null;
  error: string | null;
};
export type CarouselRunView = {
  status: "running" | "done" | "failed";
  /** the read: waiting (not started) · reading · done · failed */
  read: "waiting" | "reading" | "done" | "failed";
  photo: string | null;
  characterId: string | null;
  plan: CarouselPlan | null;
  slides: CarouselSlide[];
  made: number;
  error: string | null;
};
const TERMINAL = new Set(["done", "failed", "cancelled"]);
/** a run view (GET /api/workflows/runs/<id>) → the slides in plan order (the plan step's slides, then the `edit` map's
 *  items by mapIndex); before the plan step, the plan's slots waiting. `fallback` = what the press sent (a run not read
 *  yet). Pure. */
export function carouselRunOf(view: Obj | null | undefined, fallback?: { photo: string | null; plan: CarouselPlan | null }): CarouselRunView {
  const inputs = view && isObj(view.inputs) ? view.inputs : {};
  const plan = readPlan(inputs.plan) ?? fallback?.plan ?? null;
  const steps = view && Array.isArray(view.steps) ? (view.steps as Obj[]) : [];
  const top = (k: string) => steps.find((s) => s.key === k && (s.mapIndex === null || s.mapIndex === undefined)) ?? null;
  const items = new Map<number, Obj>();
  for (const s of steps) if (s.key === "edit" && typeof s.mapIndex === "number") items.set(s.mapIndex, s);
  const readStep = top("read");
  const planStep = top("plan");
  const rs = str(readStep?.status);
  const status0 = str(view?.status);
  const status: CarouselRunView["status"] = !view ? "running" : status0 === "done" ? "done" : TERMINAL.has(status0) ? "failed" : "running";
  const read: CarouselRunView["read"] = rs === "done" || str(planStep?.status) === "done" ? "done" : rs === "failed" ? "failed" : rs === "running" ? "reading" : status === "failed" ? "failed" : "waiting";
  const planned = planStep && isObj(planStep.outputs) && Array.isArray(planStep.outputs.slides) ? (planStep.outputs.slides as Obj[]) : null;
  const base: { style: string; n: number; sentence: string | null }[] = planned
    ? planned.map((p) => ({ style: str(p.style), n: typeof p.n === "number" ? p.n : 1, sentence: typeof p.sentence === "string" && p.sentence.trim() ? p.sentence : null }))
    : (plan ? planSlides(plan) : []).map((p) => ({ style: p.style, n: p.n, sentence: null }));
  const slides: CarouselSlide[] = base.map((b, i) => {
    const it = items.get(i) ?? null;
    const st = str(it?.status);
    const out = it && isObj(it.outputs) ? it.outputs : {};
    const url = str(out.image) || str(out.url) || (Array.isArray(out.urls) ? str(out.urls[0]) : "") || null;
    const error = it && typeof it.error === "string" && it.error ? it.error : null;
    let state: SlideState;
    if (st === "done" && url) state = "made";
    else if (st === "running") state = "making";
    else if (st === "failed" || st === "cancelled" || st === "skipped" || (st === "done" && !url)) state = isDeclinedReason(error) ? "declined" : "failed";
    else state = status === "running" ? "waiting" : "failed";
    const why = state === "failed" && !error && status === "failed" ? str(view?.error) || null : error;
    return { i, style: b.style, n: b.n, tag: slideTag(b.style, b.n), sentence: b.sentence, state, url: state === "made" ? url : null, error: state === "made" ? null : why };
  });
  return {
    status,
    read,
    photo: str(inputs.photo) || fallback?.photo || null,
    characterId: str(inputs.characterId) || null,
    plan,
    slides,
    made: slides.filter((s) => s.state === "made").length,
    error: view && typeof view.error === "string" && view.error ? view.error : null,
  };
}
/** a slide's words on the stage when it is not made */
export function slideWords(s: Pick<CarouselSlide, "state" | "error">, read: CarouselRunView["read"]): string {
  if (s.state === "declined") return "Declined by Nano Banana 2";
  if (s.state === "failed") return s.error ? `Not made: ${s.error.replace(/[.\s]+$/, "")}.` : "Not made by Nano Banana 2";
  if (s.state === "making") return "Nano Banana 2 is making it";
  return read === "reading" || read === "waiting" ? `${CAROUSEL_READ_MODEL} is reading the picture` : "Waiting its turn";
}

/** the zip's files (CR1's setZipFiles): her picture first, untouched (00-original.<ext>), then the made slides in plan
 *  order, slide-01.<ext>… numbered as they will be posted (the original files, never re-encoded). Pure. */
export function carouselZipFiles(photo: string | null, slides: readonly Pick<CarouselSlide, "state" | "url">[]): { url: string; name: string }[] {
  const ext = (u: string) => (/\.([a-z0-9]{2,5})$/i.exec(decodeURIComponent(u.split(/[?#]/)[0].split("/").pop() ?? ""))?.[1] ?? "jpg").toLowerCase();
  const out: { url: string; name: string }[] = [];
  if (photo) out.push({ url: photo, name: `00-original.${ext(photo)}` });
  let k = 0;
  for (const s of slides) if (s.state === "made" && s.url) out.push({ url: s.url, name: `slide-${String(++k).padStart(2, "0")}.${ext(s.url)}` });
  return out;
}

// ── the hand-offs ────────────────────────────────────────────────────────────────────────────────────────────────────
const ITEM_ID_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/;
/** a Trending carousel's id handed over (`?carousel=`): its id, without a picture's "#n"; null = not one */
export function handedCarousel(raw: string | null | undefined): string | null {
  const id = (raw ?? "").trim().split("#")[0];
  return id && ITEM_ID_RE.test(id) ? id : null;
}
/** CB2: a Trending carousel's "make it with her" → Character swap with the post's slides in its place, in order (swap
 *  first, then a Carousel from a swap result): /studio/images?engine=character-swap&carousel=<id>&for=<character> */
export function swapCarouselHref(trendingId: string | null, forId?: string | null): string {
  const q = new URLSearchParams({ engine: "character-swap" });
  const id = handedCarousel(trendingId);
  if (id) q.set("carousel", id);
  if (forId?.trim()) q.set("for", forId.trim());
  return `/studio/images?${q}`;
}
/** the Carousel engine, maybe with her picture (our own file) and her: /studio/images?engine=carousel[&photo=][&for=] */
export function carouselEngineHref(photo?: string | null, forId?: string | null): string {
  const q = new URLSearchParams({ engine: "carousel" });
  if (photo) q.set("photo", photo);
  if (forId?.trim()) q.set("for", forId.trim());
  return `/studio/images?${q}`;
}
/** /studio/carousel (old links) → a Trending post (`photo=trending:<id>[#n]`) is Character swap's hand-off (swap first);
 *  an upload of our own file (`photo=upload:<url>`) lands in the Carousel's place; anything else → the Carousel engine.
 *  `isOwn` = lib/media isOwnStorageUrl (passed in: this file stays free of the brand settings). Pure. */
export function carouselRedirectOf(q: Record<string, string | string[] | undefined>, isOwn: (u: string) => boolean): string {
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const photo = one("photo").trim();
  const forId = one("for").trim();
  if (/^trending:/i.test(photo)) return swapCarouselHref(photo.slice("trending:".length), forId);
  let url = /^upload:/i.test(photo) ? photo.slice("upload:".length) : "";
  try {
    url = decodeURIComponent(url);
  } catch {
    url = "";
  }
  return carouselEngineHref(url && isOwn(url) ? url : null, forId);
}
/** the slides a copy of the whole post brought over (POST /api/trending/copy { id, media: "all" } → files in the post's
 *  order): its pictures, in order, at most `max`, each labelled by its place ("Slide 2/7"). Pure. */
export function slidesOfCopy(files: readonly { url?: unknown; kind?: unknown }[], max: number, from = "Trending"): { pics: StudioPic[]; left: number } {
  const imgs = files.filter((f) => typeof f.url === "string" && f.url && f.kind !== "video").map((f) => f.url as string);
  const kept = imgs.slice(0, Math.max(0, max));
  return { pics: kept.map((url, i) => ({ url, kind: "image", label: `Slide ${i + 1}/${kept.length}`, from })), left: imgs.length - kept.length };
}
