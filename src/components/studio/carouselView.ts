// The Studio · Carousel — the PURE view model (slice ST2, 2026-10-17 — design/handoff-studio-2026-10-17/CHANGES.md §7,
// §9; Studio-Carousel*.dc.html + P-Studio-Carousel*.dc.html, reference-data/carousel-plan.json, prices.md;
// opus5-changes/2026-10-17-studio/st2/BRIEF.md). No React, no network: CarouselMode / useCarousel and
// scripts/studio-ui-golden.mts read it. Every string a user sees is here, verbatim from CHANGES §7 / §9 and the
// prototypes (the few the design does not draw are marked "not drawn").
//   - the photo (§7.1): its lines per source, the mode row's source line
//   - the plan (§7.2, the old SlidePlan kept): the four tiles' state → the engine's CarouselPlan (src/lib/carousel/types.ts
//     — the rules live there: now 1–2, the others 1–6, max 20), the count, the price (§7.4: slides × $0.028 + the read
//     ≈ $0.004 — Fable's call on CHANGES §12.3: the mock's TOTAL, the read is app-paid and said so in Run's tooltip)
//   - the run (§7.5): the run view → the slides in plan order (the plan step's slides + the `edit` map's items by
//     mapIndex), the poses (§7.3: the plan step's sentence per slide), a declined slide, a retried one
//   - what Run sends: ONE run of builtin:carousel — { photo, characterId, faceAssetId, plan }; what a slide's Retry sends:
//     ONE model run of Nano Banana 2 (POST /api/models/run) with the plan step's prompt and pictures for that slide and the
//     edit step's own fixed fields (pinned against the definition in the golden)
//   - the session strip's stacks, the phone's tabs (§9)
//   - CS1 (2026-10-25): the stage as ONE big slide + a strip of the others (the photo first, then every slot in order),
//     which one is big (the photo until the first slide lands, then the newest while the set is made; a click is kept),
//     the "3 / 8" words, the lightbox's items (the photo + the made slides)

import {
  CAROUSEL_READ_USD, CAROUSEL_STYLES, CAROUSEL_USD_PER_SLIDE, NANO_EDIT_MODEL, NOW_MAX, PER_STYLE, isCarouselStyle, isDeclinedReason, planSlides, readPlan,
  withCount, type CarouselPlan, type CarouselStyle,
} from "@/lib/carousel/types";
import { runShortId } from "@/lib/displayIds";
import { progressOf } from "@/lib/progressView";
import { STUDIO_COPY, approxUsd, rateText, type PhotoSource } from "@/components/studio/studioView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const STYLE_COPY: Record<CarouselStyle, { name: string; meaning: string; phone: string; cap: string }> = {
  now: { name: "Now", meaning: "A small change: the same moment, a breath later.", phone: "The same moment, a breath later.", cap: "up to 2" },
  big: { name: "Big", meaning: "A clearly visible pose change.", phone: "A clearly visible pose change.", cap: "1–6" },
  moment: { name: "Moment", meaning: "What she naturally does a few seconds later.", phone: "What she does a few seconds later.", cap: "1–6" },
  pro: { name: "Pro", meaning: "The next pose a confident model would strike.", phone: "The next pose a confident model would strike.", cap: "1–6" },
};
export const CAROUSEL_COPY = {
  // §7.1 the photo
  photo: "Photo",
  change: "Change",
  pick: "Pick", // round 11 (RULE-actions): no "…"
  noPhoto: "No photo yet",
  noPhotoLine: "Upload · Library · History · a Trending post",
  rides: "The original rides with the set as its first picture.",
  ridesPhone: "Rides with the set as its first picture.",
  /** not drawn: the photo on its way in (a Trending post is copied onto our storage first) */
  bringing: "Bringing the photo in…",
  /** not drawn */
  photoFailed: (why: string) => `The photo could not be brought in: ${why.replace(/[.\s]+$/, "")}.`,
  /** not drawn: a Trending post whose first picture is a video */
  firstIsVideo: "This post starts with a video — pick one of its photos with Change.",
  metaHistory: (run: string | null) => `From History${run ? ` · run ${run}` : ""}`,
  metaTrending: (n: number | null) => `From Trending${n ? ` · photo ${n}` : ""}`,
  /** not drawn */
  metaLibrary: "From the Library",
  /** not drawn */
  metaUpload: "Uploaded",
  /** not drawn: a History picture whose character we do not know */
  aPicture: "A picture",
  // §2 the mode row's source line
  fromHistory: (run: string | null, forName: string | null) => `From History${run ? ` · run ${run}` : ""}${forName ? ` · for ${forName}` : ""}`,
  fromTrending: (handle: string, forName: string | null) => `From Trending${handle ? ` · ${handle}` : ""}${forName ? ` · for ${forName}` : ""}`,
  /** not drawn */
  fromLibrary: (forName: string | null) => `From the Library${forName ? ` · for ${forName}` : ""}`,
  /** not drawn */
  fromUpload: (forName: string | null) => `Uploaded${forName ? ` · for ${forName}` : ""}`,
  // §7.1 the face
  face: "Face",
  faceLine: "Her face pictures only. Sent only when her face shows in the photo.",
  faceLinePhone: "Sent only when her face shows in the photo.",
  /** not drawn */
  noFace: "She has no face picture yet — add one on Characters.",
  starTip: (name: string, star: boolean) => `${name}${star ? " · ★ her default" : ""}`,
  how: "How it's made",
  how1: "Gemini 3.8 Flash reads the photo once and writes one pose per slide. Nano Banana 2 makes each slide: her, a few seconds before or after the photo, same place, same light.",
  how2: "Slides come out 3:4 at 896 × 1200. A face that isn't in the photo stays out of the slides.",
  howPhone: "Gemini 3.8 Flash reads the photo once and writes a pose per slide; Nano Banana 2 makes each slide, 3:4 at 896 × 1200.",
  // §7.2 the plan
  plan: "Plan",
  count: (n: number) => (n === 1 ? "1 slide" : `${n} slides`),
  reset: "Default · 4 × 2",
  poses: "Poses",
  fewer: "One fewer",
  more: "One more",
  // §7.3 the poses
  thePoses: "The poses",
  posesWait: "Written when you run: Gemini 3.8 Flash reads the photo and writes one line per slide (≈ $0.004, on your key). They show here, next to their slide.",
  posesWaitPhone: "The poses are written when you run (Gemini 3.8 Flash, ≈ $0.004, on your key) and show under each slide on the Stage.",
  /** not drawn: the read still going */
  posesReading: "Gemini 3.8 Flash is reading the photo…",
  posesSubRead: (run: string) => `Gemini 3.8 Flash · read · run ${run}`,
  posesSubDone: (n: number) => `${n} lines · Gemini 3.8 Flash`,
  posesPhone: "The poses · Gemini 3.8 Flash",
  declinedPose: " — declined, retry to try again",
  /** not drawn: a slide that failed for another reason */
  failedPose: " — not made, retry to try again",
  // §7.4 the price and Run
  breakdown: (n: number, rate: string) => `${n} ${n === 1 ? "slide" : "slides"} × ${rate} · Nano Banana 2 · on your key`,
  /** QP1 (2026-10-21): the slide's price quoted on the user's key */
  quotedBreakdown: (n: number, rate: string) => `${n} ${n === 1 ? "slide" : "slides"} × ${rate} · Nano Banana 2 · quoted on your key`,
  quotedRunTip: (n: number, rate: string) => `Run · ⌘⏎ — ${n} × ${rate} quoted on your key, plus the read ≈ $0.004 (Gemini 3.8 Flash, on your key)`,
  pickPhotoPrice: "Pick a photo to see the price.",
  /** not drawn: every tile off */
  noStyle: "Pick at least one style.",
  run: "Run",
  runAgain: "Run again",
  making: (k: number, n: number) => `Making ${k} of ${n}`,
  runTip: (n: number, rate: string) => `Run · ⌘⏎ — ${n} × ${rate} on your key, plus the read ≈ $0.004 (Gemini 3.8 Flash, on your key)`,
  // §7.5 the stage
  stage: "Stage",
  theSet: "The set",
  landSub: (n: number) => `${n} ${n === 1 ? "slide lands" : "slides land"} next to the original`,
  landSubPhone: (n: number) => `${n} ${n === 1 ? "slide lands" : "slides land"} here`,
  runningSub: (run: string, made: number, n: number) => `run ${run} · Nano Banana 2 · ${made} of ${n}`,
  runningSubPhone: (made: number, n: number) => `Nano Banana 2 · ${made} of ${n}`,
  doneSub: (name: string, run: string, ok: number, n: number, usd: string) => `${name ? `${name} · ` : ""}run ${run} · ${ok} of ${n} slides · ${usd}`,
  doneSubPhone: (run: string, ok: number, n: number, usd: string) => `run ${run} · ${ok === n ? `${n} slides` : `${ok} of ${n} slides`} · ${usd}`,
  /** not drawn: a run that stopped before any slide (the read failed, say) */
  failedSub: (run: string) => `run ${run} · Nano Banana 2`,
  notMade: "Not made",
  /** CS1: the photo's entry in the strip, its corner label when big and the header's position */
  photoEntry: "Photo",
  /** CS1: the header's position — "3 / 8" */
  position: (k: number, n: number) => `${k} / ${n}`,
  /** CS1: the big slide's own actions (the set's stay as they were) */
  open: "Open",
  openTip: "Open it full size",
  download: "Download",
  downloadTip: "Download this picture, the original file",
  prev: "Previous",
  next: "Next",
  strip: "The photo and the slides",
  hintFilled: "Change the plan and the slots and the price follow.",
  hintRunning: "You can leave the page: the set lands in Feed and History too.",
  hintRunningPhone: "You can leave: the set lands in Feed and History too.",
  declined: "Declined by Nano Banana 2",
  /** not drawn: a slide that failed for another reason */
  failed: "Not made by Nano Banana 2",
  retry: "Retry · $0.028",
  retryTip: (label: string) => `Makes ${label} alone again: one Nano Banana 2 run with the same prompt and pictures · $0.028 on your key`,
  downloadAll: "Download all",
  openHistory: "Open in History",
  history: "History",
  reuse: "Reuse",
  reuseTip: "Put this run's inputs back on the page",
  dropTitle: "Drop a photo here",
  dropLine: "One photo becomes a set of her, seconds before and after it.",
  sources: ["Upload", "Library", "History", "Trending"] as const,
  // the photo picker (the clip picker's, CHANGES §7.1 "Change ▾ opens the same picker as the clip's")
  pickerTitle: "Photo",
  pickerSub: "newest first",
  pickerFoot: "The original rides with the set as its first picture. Nothing is spent until you press Run.",
  useThis: "Use this photo",
  /** not drawn */
  pickerEmpty: { Upload: "Drop a photo here, or choose one.", Library: "Your Library opens in its own window: pick a picture there.", History: "No pictures in History yet.", Trending: "No carousel posts in Trending right now." } as Record<string, string>,
  libraryOpen: "Open the Library",
  // §9 the phone
  paneLabel: "Studio panes",
  panes: { inputs: "Inputs", plan: "Plan", stage: "Stage" },
  // refused (§4.5's blocks, the carousel's model)
  model: "Nano Banana 2",
} as const;

// ── the plan (§7.2) ──────────────────────────────────────────────────────────────────────────────────────────────────
/** the tiles' state: which styles are on, and each tile's stepper (kept while a tile is off) */
export type PlanState = { on: Record<CarouselStyle, boolean>; counts: Record<CarouselStyle, number> };
export const DEFAULT_PLAN_STATE: PlanState = { on: { now: true, big: true, moment: true, pro: true }, counts: { now: 2, big: 2, moment: 2, pro: 2 } };
export const capOf = (s: CarouselStyle): number => (s === "now" ? NOW_MAX : PER_STYLE.max);
const clamp = (s: CarouselStyle, n: number): number => Math.min(capOf(s), Math.max(PER_STYLE.min, Math.round(Number.isFinite(n) ? n : PER_STYLE.min)));
export const copyPlanState = (p: PlanState): PlanState => ({ on: { ...p.on }, counts: { ...p.counts } });
/** a stored / foreign value → a plan state, never null (unknown keys dropped, counts clamped) */
export function loosePlanState(v: unknown): PlanState {
  const o = isObj(v) ? v : {};
  const on = isObj(o.on) ? o.on : {};
  const counts = isObj(o.counts) ? o.counts : {};
  const out = copyPlanState(DEFAULT_PLAN_STATE);
  for (const s of CAROUSEL_STYLES) {
    if (typeof on[s] === "boolean") out.on[s] = on[s] as boolean;
    if (typeof counts[s] === "number") out.counts[s] = clamp(s, counts[s] as number);
  }
  return out;
}
export const togglePlan = (p: PlanState, s: CarouselStyle): PlanState => ({ on: { ...p.on, [s]: !p.on[s] }, counts: { ...p.counts } });
/** − / + (− fades at 1, + at the cap: a press there changes nothing) */
export const stepPlan = (p: PlanState, s: CarouselStyle, by: 1 | -1): PlanState => ({ on: { ...p.on }, counts: { ...p.counts, [s]: clamp(s, p.counts[s] + by) } });
/** the plan the run takes (types.ts's shape: the styles on in the canonical order, perStyle 2, a count only where a tile
 *  differs — withCount's rule); null = every tile off */
export function planOf(p: PlanState): CarouselPlan | null {
  const styles = CAROUSEL_STYLES.filter((s) => p.on[s]);
  if (!styles.length) return null;
  let plan: CarouselPlan = { styles, perStyle: 2 };
  for (const s of styles) plan = withCount(plan, s, p.counts[s]);
  return plan;
}
/** a run's plan back into the tiles (Reuse) — styles off keep the default count */
export function planStateOf(plan: CarouselPlan | null): PlanState {
  const out = copyPlanState(DEFAULT_PLAN_STATE);
  if (!plan) return out;
  for (const s of CAROUSEL_STYLES) out.on[s] = plan.styles.includes(s);
  for (const s of plan.styles) out.counts[s] = clamp(s, plan.counts?.[s] ?? plan.perStyle);
  return out;
}
export const isDefaultPlan = (p: PlanState): boolean => JSON.stringify(p) === JSON.stringify(DEFAULT_PLAN_STATE);
export type PlannedSlot = { style: CarouselStyle; n: number; key: string };
/** the slides in order, keyed `now · 1` (the stage's slot labels, the poses' keys) */
export const slideKey = (style: string, n: number): string => `${style} · ${n}`;
export function plannedOf(plan: CarouselPlan | null): PlannedSlot[] {
  return plan ? planSlides(plan).map((s) => ({ style: s.style, n: s.n, key: slideKey(s.style, s.n) })) : [];
}
export type TileView = {
  style: CarouselStyle; name: string; meaning: string; phone: string; cap: string; on: boolean; n: number;
  /** − fades at 1, + at the cap (§7.2) */
  canDec: boolean; canInc: boolean;
};
export function tilesOf(p: PlanState): TileView[] {
  return CAROUSEL_STYLES.map((s) => ({
    style: s, ...STYLE_COPY[s], on: p.on[s], n: p.counts[s], canDec: p.counts[s] > PER_STYLE.min, canInc: p.counts[s] < capOf(s),
  }));
}

// ── the price (§7.4, prices.md) ──────────────────────────────────────────────────────────────────────────────────────
export type CarouselPrice = { n: number; rate: number; usd: number; breakdown: string; runPrice: string | null; tip: string };
/** `{n} slides × $0.028 · Nano Banana 2 · on your key`; Run ≈ n × the rate + the read ≈ $0.004 (the mock's total —
 *  8 → ≈ $0.23, 11 → ≈ $0.31, 20 → ≈ $0.56). `rate` = the dry run's per slide when it answered, else $0.028. No photo →
 *  "Pick a photo to see the price."; no style → "Pick at least one style." (not drawn) */
export function carouselPriceOf(o: { n: number; hasPhoto: boolean; rate?: number | null; quoted?: boolean }): CarouselPrice {
  const known = !!o.rate && o.rate > 0;
  const rate = known ? (o.rate as number) : CAROUSEL_USD_PER_SLIDE;
  const r = rateText(rate, false);
  if (!o.hasPhoto) return { n: o.n, rate, usd: 0, breakdown: CAROUSEL_COPY.pickPhotoPrice, runPrice: null, tip: STUDIO_COPY.runTip };
  if (o.n <= 0) return { n: 0, rate, usd: 0, breakdown: CAROUSEL_COPY.noStyle, runPrice: null, tip: STUDIO_COPY.runTip };
  const usd = o.n * rate + CAROUSEL_READ_USD;
  // QP1: the dry run's slide price was quoted on the user's key — the same count line, "quoted on your key"
  const q = known && o.quoted === true;
  return {
    n: o.n, rate, usd,
    breakdown: q ? CAROUSEL_COPY.quotedBreakdown(o.n, r) : CAROUSEL_COPY.breakdown(o.n, r),
    runPrice: approxUsd(usd),
    tip: q ? CAROUSEL_COPY.quotedRunTip(o.n, r) : CAROUSEL_COPY.runTip(o.n, r),
  };
}
/** QP1: the dry run's slide step was quoted on the user's key */
export function slideQuotedFromEstimate(est: { steps?: readonly { key?: unknown; kind?: unknown; quoted?: unknown }[] } | null | undefined): boolean {
  const s = (est?.steps ?? []).find((x) => x.key === "edit" || x.kind === "model");
  return s?.quoted === true;
}
/** the dry run's estimate → the per-slide rate (the edit step's usd over the slides it counted); null = not known */
export function slideRateFromEstimate(est: { steps?: readonly { key?: unknown; kind?: unknown; usd?: unknown }[] } | null | undefined, n: number): number | null {
  const s = (est?.steps ?? []).find((x) => x.key === "edit" || x.kind === "model");
  const usd = typeof s?.usd === "number" ? s.usd : 0;
  return n > 0 && usd > 0 ? Math.round((usd / n) * 1e6) / 1e6 : null;
}
/** what came back: made slides × $0.028 + the read (prices.md "Carousel done" / "declined") */
export const setUsdText = (ok: number): string => `$${(ok * CAROUSEL_USD_PER_SLIDE + CAROUSEL_READ_USD).toFixed(2)}`;

// ── the photo (§7.1) ─────────────────────────────────────────────────────────────────────────────────────────────────
export type StudioPhoto = {
  /** on our storage (the original — never re-encoded) */
  url: string;
  source: PhotoSource;
  /** the hand-off's id (a History row "<id>#<n>", a Trending post "<id>#<n>", a Library item) — null for an upload */
  id: string | null;
  /** its name (History: her name; Trending: the handle; Library: the item's; Upload: the file's) */
  title: string;
  /** History: the run the picture came from */
  runId?: string | null;
  /** Trending: the post's handle and which of its pictures */
  handle?: string | null;
  n?: number | null;
  /** the character the picture is of (History), when known */
  characterId?: string | null;
};
export function photoLinesOf(p: StudioPhoto): { title: string; meta: string } {
  const meta =
    p.source === "history" ? CAROUSEL_COPY.metaHistory(p.runId ? runShortId(p.runId) : null)
    : p.source === "trending" ? CAROUSEL_COPY.metaTrending(p.n ?? null)
    : p.source === "library" ? CAROUSEL_COPY.metaLibrary
    : CAROUSEL_COPY.metaUpload;
  return { title: p.title || CAROUSEL_COPY.aPicture, meta };
}
/** the mode row's source line (§2): `From History · run 3c90 · for Elena/Valentine` */
export function carouselSourceLineOf(p: StudioPhoto | null, forName: string | null): string {
  if (!p) return "";
  if (p.source === "history") return CAROUSEL_COPY.fromHistory(p.runId ? runShortId(p.runId) : null, forName);
  if (p.source === "trending") return CAROUSEL_COPY.fromTrending(p.handle ? (p.handle.startsWith("@") ? p.handle : `@${p.handle}`) : "", forName);
  if (p.source === "library") return CAROUSEL_COPY.fromLibrary(forName);
  return CAROUSEL_COPY.fromUpload(forName);
}
/** "<id>#<n>" → the id and the 1-based picture (absent / bad = 1) */
export function splitPick(id: string): { id: string; n: number } {
  const at = id.lastIndexOf("#");
  if (at <= 0) return { id, n: 1 };
  const n = Number(id.slice(at + 1));
  return { id: id.slice(0, at), n: Number.isInteger(n) && n >= 1 && n <= 50 ? n : 1 };
}
/** a Trending copy's file name ("lena.moves-2" / "lena.moves") → the handle */
export const handleOfCopyName = (name: string): string => `@${name.replace(/^@/, "").replace(/-\d+$/, "")}`;

// ── the face (§7.1): her face pictures only, ★ first ──────────────────────────────────────────────────────────────────
export type FaceAsset = { id: string; url: string; is_default: boolean; name?: string | null; label?: string | null; sort?: number; created_at?: string };
export type FaceThumb = { id: string; url: string; star: boolean; on: boolean; title: string };
export function faceThumbsOf(faces: readonly FaceAsset[], selected: string | null): FaceThumb[] {
  const sorted = [...faces].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  const star = sorted.find((a) => a.is_default) ?? null;
  const ordered = star ? [star, ...sorted.filter((a) => a !== star)] : sorted;
  const sel = faceIdOf(faces, selected);
  return ordered.map((a) => ({ id: a.id, url: a.url, star: a.is_default, on: a.id === sel, title: CAROUSEL_COPY.starTip(a.label?.trim() || a.name?.trim() || CAROUSEL_COPY.face, a.is_default) }));
}
/** the face that goes: the chosen one when it is still hers, else her ★ default, else her first; null = none */
export function faceIdOf(faces: readonly FaceAsset[], selected: string | null): string | null {
  if (selected && faces.some((a) => a.id === selected)) return selected;
  return (faces.find((a) => a.is_default) ?? faces[0])?.id ?? null;
}

// ── what Run sends ───────────────────────────────────────────────────────────────────────────────────────────────────
export const CAROUSEL_WORKFLOW = "builtin:carousel";
/** ONE run of builtin:carousel: the four inputs (the photo on our storage, the character, her face's ASSET id — the
 *  run refuses a URL there —, the plan); the page's own run id */
export function carouselRunBodyOf(s: { photo: string; characterId: string; faceAssetId: string | null; plan: CarouselPlan }, id: string): {
  ref: typeof CAROUSEL_WORKFLOW;
  body: { inputs: Record<string, unknown>; characterId: string; id: string };
} {
  const inputs: Record<string, unknown> = { photo: s.photo, characterId: s.characterId, ...(s.faceAssetId ? { faceAssetId: s.faceAssetId } : {}), plan: s.plan };
  return { ref: CAROUSEL_WORKFLOW, body: { inputs, characterId: s.characterId, id } };
}
/** the edit step's own fixed fields (builtins/carousel.ts `edit.with` — the golden pins them to the definition) */
export const EDIT_FIXED = { resolution: "1k", aspect_ratio: "3:4", seed: -1, top_p: 0.95, temperature: 1, thinking_level: "default", enable_web_search: false } as const;
/** a slide's Retry (§7.5): ONE model run of Nano Banana 2 (POST /api/models/run — the Playground's core) with the plan
 *  step's prompt and pictures for that slide and the edit step's fixed fields; the character; a note naming the slide and
 *  the run; the page's own id. Nothing else runs (no read again). */
export function retryBodyOf(s: { prompt: string; images: string[]; characterId: string | null; runId: string; label: string }, id: string): {
  model: string; inputs: Record<string, unknown>; characterId?: string; note: string; id: string;
} {
  return {
    model: NANO_EDIT_MODEL,
    inputs: { prompt: s.prompt, images: [...s.images], ...EDIT_FIXED },
    ...(s.characterId ? { characterId: s.characterId } : {}),
    note: `Retry of ${s.label} · carousel run ${runShortId(s.runId)} (the Studio)`,
    id,
  };
}

// ── the run (§7.5): the run view → the slides ─────────────────────────────────────────────────────────────────────────
export type SlideState = "waiting" | "making" | "made" | "declined" | "failed";
export type Retry = { generationId: string; status: "running" | "done" | "failed"; url: string | null; error: string | null };
export type RunSlide = {
  i: number;
  key: string;
  style: string;
  n: number;
  /** the plan step's pose sentence (§7.3); null before the read */
  sentence: string | null;
  /** the plan step's prompt and pictures for this slide (a Retry sends them) */
  prompt: string | null;
  images: string[] | null;
  state: SlideState;
  url: string | null;
  error: string | null;
  /** made by a Retry */
  retried: boolean;
  /** CS1: when it landed (its edit item's finishedAt, ms); null = not known (a Retry, a view without times) */
  doneAt: number | null;
};
export type CarouselRun = {
  runId: string;
  status: "running" | "done" | "failed";
  /** the read: waiting (not started) · reading · done · failed */
  read: "waiting" | "reading" | "done" | "failed";
  photo: string | null;
  characterId: string | null;
  faceAssetId: string | null;
  plan: CarouselPlan | null;
  slides: RunSlide[];
  made: number;
  error: string | null;
};
const TERMINAL = new Set(["done", "failed", "cancelled"]);
/** a run view (GET /api/workflows/runs/<id>) + the page's retries → the run as the stage draws it. `fallback` = what the
 *  page sent (a run whose view is not read yet) */
export function carouselRunOf(
  runId: string,
  view: Obj | null,
  retries: Record<string, Retry> | null | undefined,
  fallback?: { photo: string | null; characterId: string | null; faceAssetId: string | null; plan: CarouselPlan | null },
): CarouselRun {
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
  const runStatus: CarouselRun["status"] = !view ? "running" : status0 === "done" ? "done" : TERMINAL.has(status0) ? "failed" : "running";
  const read: CarouselRun["read"] = rs === "done" || str(planStep?.status) === "done" ? "done" : rs === "failed" ? "failed" : rs === "running" ? "reading" : runStatus === "failed" ? "failed" : "waiting";
  const planned = planStep && isObj(planStep.outputs) && Array.isArray(planStep.outputs.slides) ? (planStep.outputs.slides as Obj[]) : null;
  const base: { style: string; n: number; sentence: string | null; prompt: string | null; images: string[] | null }[] = planned
    ? planned.map((p) => ({
        style: isCarouselStyle(p.style) ? p.style : str(p.style),
        n: typeof p.n === "number" ? p.n : 1,
        sentence: typeof p.sentence === "string" && p.sentence.trim() ? p.sentence : null,
        prompt: typeof p.prompt === "string" && p.prompt ? p.prompt : null,
        images: Array.isArray(p.images) ? (p.images as unknown[]).filter((x): x is string => typeof x === "string") : null,
      }))
    : plannedOf(plan).map((p) => ({ style: p.style, n: p.n, sentence: null, prompt: null, images: null }));
  const slides: RunSlide[] = base.map((b, i) => {
    const it = items.get(i) ?? null;
    const st = str(it?.status);
    const out = it && isObj(it.outputs) ? it.outputs : {};
    const url = str(out.image) || str(out.url) || (Array.isArray(out.urls) ? str(out.urls[0]) : "") || null;
    const error = it && typeof it.error === "string" && it.error ? it.error : null;
    const fin = typeof it?.finishedAt === "string" ? Date.parse(it.finishedAt) : NaN;
    let state: SlideState;
    if (st === "done" && url) state = "made";
    else if (st === "running") state = "making";
    else if (st === "failed" || st === "cancelled" || st === "skipped" || (st === "done" && !url)) state = isDeclinedReason(error) ? "declined" : "failed";
    else state = runStatus === "running" ? "waiting" : "failed";
    const slide: RunSlide = { i, key: slideKey(b.style, b.n), style: b.style, n: b.n, sentence: b.sentence, prompt: b.prompt, images: b.images, state, url: state === "made" ? url : null, error: state === "failed" && !error && runStatus === "failed" ? str(view?.error) || null : error, retried: false, doneAt: state === "made" && Number.isFinite(fin) ? fin : null };
    const r = retries?.[String(i)];
    if (r && (state === "declined" || state === "failed")) {
      if (r.status === "running") return { ...slide, state: "making", retried: true };
      if (r.status === "done" && r.url) return { ...slide, state: "made", url: r.url, error: null, retried: true, doneAt: null };
      return { ...slide, state: isDeclinedReason(r.error) ? "declined" : "failed", error: r.error ?? slide.error, retried: true };
    }
    return slide;
  });
  return {
    runId,
    status: runStatus,
    read,
    photo: str(inputs.photo) || fallback?.photo || null,
    characterId: str(inputs.characterId) || fallback?.characterId || null,
    faceAssetId: str(inputs.faceAssetId) || fallback?.faceAssetId || null,
    plan,
    slides,
    made: slides.filter((s) => s.state === "made").length,
    error: view && typeof view.error === "string" && view.error ? view.error : null,
  };
}
/** a slide can be retried: it failed, and the plan step wrote its prompt (a slide the reader gave no pose has none) */
export const canRetry = (s: RunSlide): boolean => (s.state === "declined" || s.state === "failed") && !!s.prompt && !!s.images?.length;

// ── the poses (§7.3) ─────────────────────────────────────────────────────────────────────────────────────────────────
export type PoseRow = { key: string; text: string; tone: "ink" | "mute" | "red" };
export type PosesView = { kind: "wait"; text: string } | { kind: "reading"; sub: string; text: string } | { kind: "lines"; sub: string; rows: PoseRow[] };
export function posesOf(run: CarouselRun | null): PosesView {
  if (!run) return { kind: "wait", text: CAROUSEL_COPY.posesWait };
  const short = runShortId(run.runId);
  if (!run.slides.some((s) => s.sentence)) return run.read === "failed" || run.status === "failed" ? { kind: "wait", text: CAROUSEL_COPY.posesWait } : { kind: "reading", sub: CAROUSEL_COPY.posesSubRead(short), text: CAROUSEL_COPY.posesReading };
  const done = run.status !== "running";
  const rows: PoseRow[] = run.slides.map((s) => {
    const bad = s.state === "declined" || s.state === "failed";
    return {
      key: s.key,
      text: `${s.sentence ?? ""}${bad ? (s.state === "declined" ? CAROUSEL_COPY.declinedPose : CAROUSEL_COPY.failedPose) : ""}`,
      tone: bad ? "red" : s.state === "made" || done ? "ink" : "mute",
    };
  });
  return { kind: "lines", sub: done ? CAROUSEL_COPY.posesSubDone(rows.length) : CAROUSEL_COPY.posesSubRead(short), rows };
}

// ── the stage (§7.5) ─────────────────────────────────────────────────────────────────────────────────────────────────
export type SlotView = { key: string; i: number; state: SlideState; url: string | null; words: string | null; retry: boolean };
export type CarouselStageView = {
  kind: "drop" | "filled" | "running" | "done" | "failed";
  title: string;
  sub: string;
  subPhone: string;
  /** the line under the grid (filled / running); null = the actions (done) */
  hint: string | null;
  hintPhone: string | null;
  slots: SlotView[];
  made: number;
  n: number;
  /** Run's label while running: "Making 4 of 8" */
  making: string | null;
};
export function carouselStageOf(o: { hasPhoto: boolean; planned: readonly PlannedSlot[]; run: CarouselRun | null; characterName: string }): CarouselStageView {
  const r = o.run;
  if (!r) {
    if (!o.hasPhoto) return { kind: "drop", title: CAROUSEL_COPY.stage, sub: "", subPhone: "", hint: null, hintPhone: null, slots: [], made: 0, n: 0, making: null };
    const n = o.planned.length;
    return {
      kind: "filled", title: CAROUSEL_COPY.stage, sub: n ? CAROUSEL_COPY.landSub(n) : "", subPhone: n ? CAROUSEL_COPY.landSubPhone(n) : "",
      hint: CAROUSEL_COPY.hintFilled, hintPhone: null,
      slots: o.planned.map((p, i) => ({ key: p.key, i, state: "waiting", url: null, words: null, retry: false })), made: 0, n, making: null,
    };
  }
  const short = runShortId(r.runId);
  const n = r.slides.length;
  const slots: SlotView[] = r.slides.map((s) => ({
    key: s.key, i: s.i, state: s.state, url: s.url,
    words: s.state === "declined" ? CAROUSEL_COPY.declined : s.state === "failed" ? (s.error ? `${CAROUSEL_COPY.notMade}: ${s.error.replace(/[.\s]+$/, "")}.` : CAROUSEL_COPY.failed) : null,
    retry: canRetry(s),
  }));
  const anyMaking = r.slides.some((s) => s.state === "making");
  if (r.status === "running" || anyMaking) {
    return {
      kind: "running", title: CAROUSEL_COPY.stage, sub: CAROUSEL_COPY.runningSub(short, r.made, n), subPhone: CAROUSEL_COPY.runningSubPhone(r.made, n),
      hint: CAROUSEL_COPY.hintRunning, hintPhone: CAROUSEL_COPY.hintRunningPhone, slots, made: r.made, n, making: CAROUSEL_COPY.making(Math.min(r.made + 1, Math.max(n, 1)), n),
    };
  }
  if (r.made === 0) {
    return { kind: "failed", title: CAROUSEL_COPY.stage, sub: CAROUSEL_COPY.failedSub(short), subPhone: CAROUSEL_COPY.failedSub(short), hint: null, hintPhone: null, slots, made: 0, n, making: null };
  }
  const usd = setUsdText(r.made);
  return {
    kind: "done", title: CAROUSEL_COPY.theSet, sub: CAROUSEL_COPY.doneSub(o.characterName, short, r.made, n, usd), subPhone: CAROUSEL_COPY.doneSubPhone(short, r.made, n, usd),
    hint: null, hintPhone: null, slots, made: r.made, n, making: null,
  };
}
/** the zip's files: the original first, untouched (00-original.<ext>), then 01-now_1.jpg … (the slide's own extension) */
export function setZipFiles(photo: string | null, slides: readonly RunSlide[]): { url: string; name: string }[] {
  const ext = (u: string) => (/\.([a-z0-9]{2,4})$/i.exec(decodeURIComponent(u.split("?")[0].split("/").pop() ?? ""))?.[1] ?? "jpg").toLowerCase();
  const out: { url: string; name: string }[] = [];
  if (photo) out.push({ url: photo, name: `00-original.${ext(photo)}` });
  for (const s of slides) if (s.state === "made" && s.url) out.push({ url: s.url, name: `${String(s.i + 1).padStart(2, "0")}-${s.style}_${s.n}.${ext(s.url)}` });
  return out;
}

// ── the stage as one big slide + the strip (slice CS1, 2026-10-25 — opus5-changes/2026-10-25-carousel-stage/BRIEF.md) ──
// Daniel: "make the carousels more visible in studio … show bigger and i can like select which one i see and see miniature
// icons of others". The strip: the photo first ("Photo"), then every slot in plan order with its state; one entry is big.
export type StripEntry = {
  /** "photo", or the slide's key ("now · 1") */
  key: string;
  kind: "photo" | "slide";
  /** the slide's index in the plan; -1 = the photo */
  i: number;
  state: "photo" | SlideState;
  /** the ORIGINAL picture (the photo, a made slide) — thumbs derive from it; null = none yet */
  url: string | null;
  /** its corner label when big: "Photo" / "now · 1" */
  label: string;
  /** a declined / failed slide's words */
  words: string | null;
  /** the slide's Retry is offered (carouselView.canRetry) */
  retry: boolean;
  /** when it landed (ms) — the newest is followed while the set is made; null = not known */
  doneAt: number | null;
};
export const PHOTO_KEY = "photo";
/** the stage's entries: the photo first (when there is one), then the slots as the stage view has them. The drop target
 *  (no photo) has none. */
export function carouselStripOf(o: { stage: CarouselStageView; run: CarouselRun | null; photo: string | null }): StripEntry[] {
  if (o.stage.kind === "drop") return [];
  const out: StripEntry[] = [];
  if (o.photo) out.push({ key: PHOTO_KEY, kind: "photo", i: -1, state: "photo", url: o.photo, label: CAROUSEL_COPY.photoEntry, words: null, retry: false, doneAt: null });
  for (const s of o.stage.slots) {
    out.push({ key: s.key, kind: "slide", i: s.i, state: s.state, url: s.url, label: s.key, words: s.words, retry: s.retry, doneAt: o.run?.slides[s.i]?.doneAt ?? null });
  }
  return out;
}
/** the newest slide that landed: the latest `doneAt`; without times, the last made one in plan order. null = none yet */
export function newestSlideOf(entries: readonly StripEntry[]): StripEntry | null {
  let best: StripEntry | null = null;
  for (const e of entries) {
    if (e.kind !== "slide" || e.state !== "made") continue;
    if (!best || (e.doneAt ?? -1) > (best.doneAt ?? -1) || ((e.doneAt ?? -1) === (best.doneAt ?? -1) && e.i > best.i)) best = e;
  }
  return best;
}
/** which entry is big: the run it belongs to, its key, and who chose it ("user" = a click / a key / an arrow / a swipe —
 *  kept while that entry exists; "auto" = the stage's rule) */
export type StageFocus = { run: string | null; key: string; by: "auto" | "user" };
/** the stage's rule (Fable's call ◆ in the brief, plus the done case):
 *   - a run new on the stage (or none yet): while the set is made → the newest slide that landed, else the photo; a set
 *     already made (opened after it finished) → its FIRST made slide, else the photo
 *   - the user's own pick is kept while it exists (no jumping after a click)
 *   - the rule's pick follows the newest slide while the set is made; once it is done it stays where it was (no jump at
 *     the end)
 *  `making` = the run itself works (a Retry of one slide is not "the set being made"). Returns `prev` itself when nothing
 *  changes (the component stores it during render — it settles in one pass); null = no entries (the drop target). */
export function stageFocusOf(prev: StageFocus | null, o: { runId: string | null; entries: readonly StripEntry[]; making: boolean }): StageFocus | null {
  const es = o.entries;
  if (!es.length) return null;
  const has = (k: string) => es.some((e) => e.key === k);
  const first = es.find((e) => e.kind === "photo") ?? es[0];
  const auto = (key: string): StageFocus => (prev && prev.run === o.runId && prev.by === "auto" && prev.key === key ? prev : { run: o.runId, key, by: "auto" });
  const fresh = (): StageFocus => {
    if (o.making) return auto((newestSlideOf(es) ?? first).key);
    return auto((es.find((e) => e.kind === "slide" && e.state === "made") ?? first).key);
  };
  if (!prev || prev.run !== o.runId || !has(prev.key)) return fresh();
  if (prev.by === "user") return prev;
  return o.making ? auto((newestSlideOf(es) ?? first).key) : prev;
}
/** a click / a key / an arrow / a swipe: that entry is big, and stays */
export const pickFocus = (runId: string | null, key: string): StageFocus => ({ run: runId, key, by: "user" });
/** ← / → (and the arrows, the swipe): the neighbour's key, clamped at the ends (the lightbox's rule); null = none there */
export function stepKeyOf(entries: readonly StripEntry[], key: string | null, d: 1 | -1): string | null {
  const at = entries.findIndex((e) => e.key === key);
  if (at < 0) return null;
  const to = entries[at + d];
  return to ? to.key : null;
}
/** the header's position: "Photo" for the photo, else "3 / 8" (the slide's place among the slides) */
export function positionOf(entries: readonly StripEntry[], key: string | null): string {
  const e = entries.find((x) => x.key === key);
  if (!e) return "";
  if (e.kind === "photo") return CAROUSEL_COPY.photoEntry;
  const slides = entries.filter((x) => x.kind === "slide");
  return CAROUSEL_COPY.position(slides.indexOf(e) + 1, slides.length);
}
const RATIOS: [number, number][] = [[1, 1], [4, 5], [3, 4], [2, 3], [9, 16], [5, 4], [4, 3], [3, 2], [16, 9]];
/** a shape in words ("4:5"); an odd one as "0.82:1" */
export function ratioWords(ar: number): string {
  const r = RATIOS.find(([w, h]) => Math.abs(w / h - ar) < 0.01);
  return r ? `${r[0]}:${r[1]}` : `${ar.toFixed(2)}:1`;
}
/** Open → the lightbox (Video's, unchanged): the photo + the made slides in the strip's order; a slide carries the photo as
 *  its "Made from" (Side by side there). `photoAr` = the photo's measured shape (the slides are 3:4) */
export function carouselLightboxItemsOf(o: { entries: readonly StripEntry[]; run: CarouselRun | null; name: string; photoAr?: number | null }): {
  key: string; url: string; video: false; ar: number; ratio: string; id: string; name: string; seconds: 0;
  sources: { label: string; meta: string; thumb: string | null; video: false; url: string }[]; info: { label: string; value: string }[]; file: { type: string; bytes: null }; thumb: string;
}[] {
  const ext = (u: string) => (/\.([a-z0-9]{2,4})$/i.exec(u.split("?")[0].split("#")[0])?.[1] ?? "jpg").toUpperCase();
  const fileName = (u: string) => (u.split("?")[0].split("/").pop() ?? "").replace(/\.[a-z0-9]{2,5}$/i, "");
  const photo = o.entries.find((e) => e.kind === "photo")?.url ?? null;
  const short = o.run ? runShortId(o.run.runId) : null;
  const slides = o.entries.filter((e) => e.kind === "slide");
  const pa = o.photoAr && o.photoAr > 0 ? o.photoAr : 3 / 4;
  const out: ReturnType<typeof carouselLightboxItemsOf> = [];
  for (const e of o.entries) {
    if (!e.url) continue;
    if (e.kind === "photo") {
      out.push({
        key: e.key, url: e.url, video: false, ar: pa, ratio: ratioWords(pa), id: fileName(e.url), name: CAROUSEL_COPY.photoEntry, seconds: 0,
        sources: [], info: short ? [{ label: "Run", value: short }] : [], file: { type: ext(e.url), bytes: null }, thumb: e.url,
      });
      continue;
    }
    if (e.state !== "made") continue;
    out.push({
      key: e.key, url: e.url, video: false, ar: 3 / 4, ratio: "3:4", id: short ? `${short} · ${e.key}` : e.key, name: `${o.name ? `${o.name} · ` : ""}${CAROUSEL_COPY.model}`, seconds: 0,
      sources: photo ? [{ label: CAROUSEL_COPY.photoEntry, meta: fileName(photo), thumb: photo, video: false, url: photo }] : [],
      info: [...(short ? [{ label: "Run", value: short }] : []), { label: "Slide", value: `${e.key} · ${slides.indexOf(e) + 1} of ${slides.length}` }],
      file: { type: ext(e.url), bytes: null }, thumb: e.url,
    });
  }
  return out;
}

// ── the session strip: a carousel run as a small stack with its count ───────────────────────────────────────────────
export type SessionRun = { runId: string; startedAt: number; run: CarouselRun };
export type StackTile = { runId: string; a: string | null; b: string | null; count: string; current: boolean; running: boolean; title: string; /** PG1: a running stack's bar — slides made of planned; null = not running */ pct: number | null };
export function carouselSessionOf(runs: readonly SessionRun[], currentId: string | null): { head: string; tiles: StackTile[] } {
  const sorted = [...runs].sort((x, y) => y.startedAt - x.startedAt);
  const running = sorted.filter((x) => x.run.status === "running").length;
  return {
    head: STUDIO_COPY.session(sorted.length, running),
    tiles: sorted.map(({ runId, run }) => {
      const made = run.slides.filter((s) => s.state === "made" && s.url).map((s) => s.url as string);
      return {
        runId,
        a: made[0] ?? run.photo,
        b: made[1] ?? run.photo,
        count: String(run.slides.length),
        current: runId === currentId,
        running: run.status === "running",
        title: `run ${runShortId(runId)} · ${run.made} of ${run.slides.length} slides`,
        pct: run.status === "running" ? progressOf({ done: run.made, total: run.slides.length }).pct : null,
      };
    }),
  };
}

// ── the phone (§9) ───────────────────────────────────────────────────────────────────────────────────────────────────
export type CarouselPane = "inputs" | "plan" | "stage";
export const CAROUSEL_PANES: readonly CarouselPane[] = ["inputs", "plan", "stage"];
export function carouselTabsOf(active: CarouselPane, stageNews: boolean): { key: CarouselPane; label: string; on: boolean; dot: boolean }[] {
  return CAROUSEL_PANES.map((k) => ({ key: k, label: CAROUSEL_COPY.panes[k], on: k === active, dot: k === "stage" && stageNews && active !== "stage" }));
}
