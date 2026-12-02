// Carousels (docs/CAROUSELS.md) — the client-safe contract: the four pose styles, the slide plan (styles × poses per
// style, `now` capped at 2), the per-slide `params.carousel` a generations row carries, the estimates and the
// declined-reason rule. No server imports.
// The slide plan is make_carousels.py's: `per = {s: min(per_style, 2) if s == "now" else per_style}`, slides in the order
// the styles were given, each named `<style>_<n>`. A plan may carry one count per style (`counts`); `perStyle` stays the
// default for a style without its own count, so a plan without `counts` reads the same.

/** The pose styles (now · big · moment · pro: she moves, the camera and her place stay) and, since SC1 (2026-11-29 —
 *  Bartolic: "more modes that will also change the environment … a different angle, a different prop in the same
 *  scene"), the scene styles (angle · spot · prop: the same shoot, the camera and her place in it move). */
export type CarouselStyle = "now" | "big" | "moment" | "pro" | "angle" | "spot" | "prop";
/** The order in the bar and in a plan (the script's default `--styles now,big,moment,pro`, then the scene styles). */
export const CAROUSEL_STYLES: readonly CarouselStyle[] = ["now", "big", "moment", "pro", "angle", "spot", "prop"];
/** The scene styles (SC1): the camera and her place in the location may move; always sent with her face reference. */
export const SCENE_STYLES: readonly CarouselStyle[] = ["angle", "spot", "prop"];
export const isSceneStyle = (s: CarouselStyle): boolean => (SCENE_STYLES as readonly string[]).includes(s);
export const isCarouselStyle = (v: unknown): v is CarouselStyle =>
  typeof v === "string" && (CAROUSEL_STYLES as readonly string[]).includes(v);

/** `now` = the reading's two small changes (left_panel / right_panel) — at most 2 slides. */
export const NOW_MAX = 2;
/** Poses per style (`--per-style`), each a different pose. */
export const PER_STYLE = { min: 1, max: 6 } as const;
export type CarouselCounts = Partial<Record<CarouselStyle, number>>;
/** `perStyle` = the default poses per style; `counts[style]` (when set) = that style's own count. */
export type CarouselPlan = { styles: CarouselStyle[]; perStyle: number; counts?: CarouselCounts };
/** The four pose styles × 2 = 8 slides per photo (the scene styles start off). */
export const DEFAULT_PLAN: CarouselPlan = { styles: ["now", "big", "moment", "pro"], perStyle: 2 };
/** 6 styles × 6 + now × 2. */
export const MAX_CAROUSEL_SLIDES = 38;
/** Photos per batch; the Studio sends one photo per carousel. */
export const MAX_CAROUSEL_PHOTOS = 50;

/** Nano Banana 2 edit, 1K (and 2K), per slide — on the user's own Atlas key. */
export const CAROUSEL_USD_PER_SLIDE = 0.028;
/** The reading (one LLM call per photo) — an estimate, app spend. */
export const CAROUSEL_READ_USD = 0.004;
/** generations.mode of a slide row. */
export const CAROUSEL_MODE = "carousel";
export const NANO_EDIT_MODEL = "google/nano-banana-2/edit-developer";

export type PlannedSlide = { style: CarouselStyle; n: number };

const clampInt = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.max(lo, Math.min(Math.floor(v), hi)) : lo;
/** A style's slide count in a plan: its own count, else `perStyle`, clamped to 1–6 (1–2 for `now`).
 *  (Whether the style is chosen is the caller's question — planSlides only counts the chosen ones.) */
export const countFor = (plan: CarouselPlan, style: CarouselStyle): number =>
  clampInt(plan.counts?.[style] ?? plan.perStyle, PER_STYLE.min, style === "now" ? NOW_MAX : PER_STYLE.max);

/** The slides of a plan, in the plan's style order (duplicates and unknown styles dropped), `n` =
 *  1..countFor(plan, style) — make_carousels.py's `per` and its slide order. CB5b: `own` = the account's own positions'
 *  keys this run carries (lib/carousel/templates.ts), counted as pose styles. */
export function planSlides(plan: CarouselPlan, own: readonly string[] = []): PlannedSlide[] {
  const styles = [...new Set(plan.styles.filter((s) => isCarouselStyle(s) || own.includes(s)))];
  return styles.flatMap((style) => Array.from({ length: countFor(plan, style) }, (_, i) => ({ style, n: i + 1 })));
}
/** Poses the reading asks for, per pose style, in its ONE call: the largest count among the plan's pose styles
 *  (make_carousels.py: `merged_prompt(need, max(per[s] for s in need))`); each style then uses only its first
 *  countFor(plan, style). A plan without a pose style (now only) asks for none — perStyle. */
export function readCount(plan: CarouselPlan, own: readonly string[] = []): number {
  const pose = [...new Set(plan.styles.filter((s) => (isCarouselStyle(s) || own.includes(s)) && s !== "now"))];
  return pose.length ? Math.max(...pose.map((s) => countFor(plan, s))) : clampInt(plan.perStyle, PER_STYLE.min, PER_STYLE.max);
}
/** The plan with `style` set to `n` poses (rounded, clamped to 1–6, 1–2 for `now`). An entry equal to the default is
 *  dropped, and `counts` with it when none is left, so an untouched plan keeps the `{ styles, perStyle }` shape. Pure. */
export function withCount(plan: CarouselPlan, style: CarouselStyle, n: number): CarouselPlan {
  const set = Math.min(style === "now" ? NOW_MAX : PER_STYLE.max, Math.max(PER_STYLE.min, Math.round(n)));
  const next: CarouselCounts = { ...plan.counts, [style]: set };
  const base: CarouselPlan = { styles: [...plan.styles], perStyle: plan.perStyle };
  const counts: CarouselCounts = {};
  for (const s of CAROUSEL_STYLES) {
    const v = next[s];
    if (v !== undefined && v !== countFor(base, s)) counts[s] = v;
  }
  return Object.keys(counts).length ? { ...base, counts } : base;
}
/** A copy of a plan (counts kept, when there are any). */
export const copyPlan = (plan: CarouselPlan): CarouselPlan => ({
  styles: [...plan.styles],
  perStyle: plan.perStyle,
  ...(plan.counts && Object.keys(plan.counts).length ? { counts: { ...plan.counts } } : {}),
});
/** One line for a plan: "now · big · moment · pro × 2" when the chosen styles share one count (`now` shares
 *  it when its count is min(2, that count)), else "now 2 · big 1 · moment 4 · pro 3"; "no style picked". */
export function planSummary(plan: CarouselPlan): string {
  const styles = CAROUSEL_STYLES.filter((s) => plan.styles.includes(s));
  if (!styles.length) return "no style picked";
  const others = styles.filter((s) => s !== "now");
  const shared = others.length ? countFor(plan, others[0]) : countFor(plan, "now");
  const same =
    others.every((s) => countFor(plan, s) === shared) &&
    (!styles.includes("now") || countFor(plan, "now") === Math.min(NOW_MAX, shared));
  return same ? `${styles.join(" · ")} × ${shared}` : styles.map((s) => `${s} ${countFor(plan, s)}`).join(" · ");
}
export const slideCount = (plan: CarouselPlan, own: readonly string[] = []): number => planSlides(plan, own).length;
/** The script's file stem: "moment_1". */
export const slideName = (s: PlannedSlide): string => `${s.style}_${s.n}`;
/** The designer's copy: "moment 1". */
export const slideLabel = (s: PlannedSlide): string => `${s.style} ${s.n}`;

/** A request body's plan: `styles` 1–7 distinct known styles, `perStyle` an integer 1–6, `counts` (optional;
 *  null = absent) an object of known styles → integers 1–6 (`now` above 2 is capped by countFor); null otherwise.
 *  CB5b: `own` = the account's own positions' keys the run carries (its `templates` input) — they ride in a plan as
 *  styles (typed as one: a key is a plain lower-case word, lib/carousel/templates.ts OWN_KEY_RE). */
export function readPlan(v: unknown, own: readonly string[] = []): CarouselPlan | null {
  if (!isObj(v)) return null;
  const { styles, perStyle, counts } = v;
  const known = (x: unknown): x is CarouselStyle => isCarouselStyle(x) || (typeof x === "string" && own.includes(x));
  if (!Array.isArray(styles) || styles.length < 1 || styles.length > CAROUSEL_STYLES.length + own.length) return null;
  if (!styles.every(known) || new Set(styles).size !== styles.length) return null;
  if (!isPerStyle(perStyle)) return null;
  if (counts === undefined || counts === null) return { styles: [...styles], perStyle };
  if (!isObj(counts)) return null;
  const out: CarouselCounts = {};
  for (const [k, n] of Object.entries(counts)) {
    if (!known(k) || !isPerStyle(n)) return null;
    out[k] = n;
  }
  return Object.keys(out).length ? { styles: [...styles], perStyle, counts: out } : { styles: [...styles], perStyle };
}
const isPerStyle = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= PER_STYLE.min && n <= PER_STYLE.max;
/** A plan from untrusted stored JSON (a draft, a seed), never null: known styles in the canonical order
 *  (none allowed — the bar says "Pick at least one style"), perStyle rounded into 1–6 (else the default),
 *  counts kept for known styles, rounded into 1–6, others dropped. */
export function loosePlan(v: unknown): CarouselPlan {
  const o = isObj(v) ? v : {};
  const styles = Array.isArray(o.styles) ? CAROUSEL_STYLES.filter((s) => (o.styles as unknown[]).includes(s)) : [...DEFAULT_PLAN.styles];
  const round = (x: unknown): number | undefined =>
    typeof x === "number" && Number.isFinite(x) ? Math.min(PER_STYLE.max, Math.max(PER_STYLE.min, Math.round(x))) : undefined;
  const perStyle = round(o.perStyle) ?? DEFAULT_PLAN.perStyle;
  const counts: CarouselCounts = {};
  if (isObj(o.counts)) for (const s of CAROUSEL_STYLES) {
    const n = round(o.counts[s]);
    if (n !== undefined) counts[s] = n;
  }
  return Object.keys(counts).length ? { styles, perStyle, counts } : { styles, perStyle };
}

const usd6 = (x: number) => Math.round(x * 1e6) / 1e6;
/** The Atlas side only (BYOK): slides × $0.028 × photos. The reading is app spend — estCarouselReadUsd. */
export function estCarouselUsd(plan: CarouselPlan, photos = 1): number {
  return usd6(slideCount(plan) * CAROUSEL_USD_PER_SLIDE * photos);
}
/** The reading's estimate (one LLM call per photo, app spend). */
export const estCarouselReadUsd = (photos = 1): number => usd6(CAROUSEL_READ_USD * photos);

export type FaceVisible = "full" | "partial" | "hidden";
export const FACE_VISIBLE: readonly FaceVisible[] = ["full", "partial", "hidden"];
export const isFaceVisible = (v: unknown): v is FaceVisible =>
  typeof v === "string" && (FACE_VISIBLE as readonly string[]).includes(v);
/** The line under a slide. */
export const faceLine = (fv: FaceVisible): string =>
  fv === "full"
    ? "face reference sent · face fully visible"
    : fv === "partial"
      ? "face reference sent · face partly visible"
      : "no face reference — face hidden";

/** The reader's facts a row keeps (the §1 fields minus the panels / reveals). */
export type CarouselReading = {
  shot: string;
  face_visible: FaceVisible;
  face_notes: string;
  holding: string;
  framing: string;
  keep: string[];
};

/** A slide row's `params.carousel`. The fields marked "null until the reading" are written when the reading lands, just
 *  before the slide is submitted. */
export type CarouselParams = {
  /** the carousel's id — every slide row of one carousel shares it (the feed's group key) */
  id: string;
  /** this slide's place in the carousel, 1-based (the original is 0, not a row) */
  idx: number;
  /** the carousel's slide count */
  of: number;
  style: CarouselStyle;
  /** the n-th pose of its style, 1-based ("moment 2") */
  n: number;
  plan: CarouselPlan;
  /** the source photo, on our storage */
  photoUrl: string;
  characterName: string;
  /** the character's face asset used as the reference (sent only when the face shows) */
  faceAssetId: string | null;
  /** null until the reading */
  faceVisible: FaceVisible | null;
  /** null until the reading */
  shot: string | null;
  /** this slide's pose sentence — null until the reading */
  sentence: string | null;
  /** whether the face reference went with this slide (full | partial) — null until the reading */
  useRef: boolean | null;
  /** automatic content-filter retries done (0 or 1) */
  retried: number;
  /** the Atlas upload URLs (for the retry) — absent until the uploads */
  inputs?: { photo: string; face?: string };
  /** the reader's facts — absent until the reading */
  analysis?: CarouselReading;
  /** the reading's "keep" details — absent until the reading */
  keep?: string[];
};

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}
const posInt = (v: unknown): number | undefined => {
  const n = num(v);
  return n !== undefined && Number.isInteger(n) && n >= 1 ? n : undefined;
};
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : [];

function readReading(v: unknown): CarouselReading | undefined {
  if (!isObj(v) || !isFaceVisible(v.face_visible)) return undefined;
  const txt = (x: unknown) => (typeof x === "string" ? x : "");
  return {
    shot: txt(v.shot),
    face_visible: v.face_visible,
    face_notes: txt(v.face_notes),
    holding: txt(v.holding),
    framing: txt(v.framing),
    keep: strList(v.keep),
  };
}

/** params.carousel → CarouselParams, or null when the params carry none (not a carousel slide, or a
 *  row heard without its params). Defensive like readUpscaleParams: the identity (a non-empty `id`, a
 *  known `style`, a 1-based `idx`) is required; every other field typed, a missing one defaulted. */
export function readCarouselParams(params: unknown): CarouselParams | null {
  const c = isObj(params) && isObj(params.carousel) ? params.carousel : null;
  if (!c) return null;
  const id = strOrNull(c.id);
  const idx = posInt(c.idx);
  if (!id || !idx || !isCarouselStyle(c.style)) return null;
  const retried = num(c.retried);
  const inputs =
    isObj(c.inputs) && typeof c.inputs.photo === "string" && c.inputs.photo
      ? { photo: c.inputs.photo, ...(typeof c.inputs.face === "string" && c.inputs.face ? { face: c.inputs.face } : {}) }
      : undefined;
  const analysis = readReading(c.analysis);
  const out: CarouselParams = {
    id,
    idx,
    of: Math.max(posInt(c.of) ?? idx, idx),
    style: c.style,
    n: posInt(c.n) ?? 1,
    plan: readPlan(c.plan) ?? { ...DEFAULT_PLAN, styles: [...DEFAULT_PLAN.styles] },
    photoUrl: typeof c.photoUrl === "string" ? c.photoUrl : "",
    characterName: typeof c.characterName === "string" ? c.characterName : "",
    faceAssetId: strOrNull(c.faceAssetId),
    faceVisible: isFaceVisible(c.faceVisible) ? c.faceVisible : null,
    shot: strOrNull(c.shot),
    sentence: strOrNull(c.sentence),
    useRef: typeof c.useRef === "boolean" ? c.useRef : null,
    retried: retried !== undefined && retried > 0 ? Math.floor(retried) : 0,
  };
  if (inputs) out.inputs = inputs;
  if (analysis) out.analysis = analysis;
  if (Array.isArray(c.keep)) out.keep = strList(c.keep);
  return out;
}

/** A carousel slide row or card: mode "carousel", or params.carousel (one heard without its mode). */
export const isCarouselRow = (row: { mode?: string | null; params?: unknown }): boolean =>
  row.mode === CAROUSEL_MODE || readCarouselParams(row.params) !== null;

/** Atlas's content-filter wording — matched broadly: "Content violates platform security policy and has been blocked…". */
export const DECLINED_WORDS = ["safety", "reject", "declined", "moderat", "violat", "block", "polic", "nsfw", "prohibit"] as const;
export const isDeclinedReason = (error: string | null | undefined): boolean => {
  const e = (error ?? "").toLowerCase();
  return !!e && DECLINED_WORDS.some((w) => e.includes(w));
};
export const DECLINED_COPY = "The image provider won't edit this one. Retrying usually clears it.";
