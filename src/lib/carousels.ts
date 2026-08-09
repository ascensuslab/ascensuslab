// Carousel v2 — shared constants + pure helpers (Addendum-11).
// The four recipes and their labels are PRODUCT COPY: they appear on the
// create recipe list, slide captions, inspector rows, the selected-slide
// header and the run view, and must match everywhere. Change them here only.

export type RecipeKey = "subtle_variation" | "side_profile" | "back_view" | "pose_change";

export const RECIPES: { key: RecipeKey; label: string; desc: string }[] = [
  { key: "subtle_variation", label: "A second later", desc: "Torso turned slightly, small shift in expression." },
  { key: "side_profile", label: "Side profile", desc: "A 45° turn, face still toward camera." },
  { key: "back_view", label: "Looking back", desc: "Turned away, looking back over one shoulder." },
  { key: "pose_change", label: "Different pose", desc: "A clearly different natural pose, same spot." },
];
export const recipeLabel = (key: string): string =>
  RECIPES.find((r) => r.key === key)?.label ?? key;

export type Ratio = "4:5" | "3:4" | "9:16";
export const RATIOS: Record<Ratio, {
  w: number; h: number; tag: string; small: { w: number; h: number }; cls: string;
}> = {
  "4:5": { w: 1280, h: 1600, tag: "feed", small: { w: 1080, h: 1350 }, cls: "r45" },
  "3:4": { w: 1200, h: 1600, tag: "tall feed", small: { w: 1080, h: 1440 }, cls: "r34" },
  "9:16": { w: 1152, h: 2048, tag: "story", small: { w: 1080, h: 1920 }, cls: "r916" },
};
export const isRatio = (v: unknown): v is Ratio =>
  v === "4:5" || v === "3:4" || v === "9:16";

// ── copy that ships verbatim (Addendum-11 §7 + screens) ────────────────────
export const PROMISE_HTML = {
  bold: "Same person, same place, same moment.",
  rest: " All four slides are built from this one photo, with the face, the outfit and the background held fixed.",
};
export const COPY = {
  readingTitle: "Reading the photo",
  readingBody:
    "Working out the light, the setting and how the subject is standing, then writing one edit instruction per slide. The four slides start on their own when it's done.",
  generatingTitle: "Generating four slides",
  generatingBody:
    "Each slide is its own call, so they finish out of order — one to three minutes each. Leaving the page is fine; the run keeps going.",
  analysisFailedTitle: "Couldn't read the photo",
  analysisFailedBody:
    "The reader stopped before it wrote the four instructions, so no slide was started and nothing was charged. This is usually temporary — try again, or start a new carousel from a different photo.",
  declined: "The image provider won't edit this one. Retrying usually clears it.",
  plainFailed: "The image model didn't return in time.",
  noKey: "Carousels run on your own Atlas Cloud key — save it in the key panel on the Carousels page first.",
};

const WORDS = ["zero", "one", "two", "three", "four"];
const word = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Two slides landed, two didn't" — the partial-finish runbar title. */
export function partialTitle(done: number, failed: number): string {
  const slide = done === 1 ? "slide" : "slides";
  return `${cap(word(done))} ${slide} landed, ${word(failed)} didn't`;
}
/** the partial-finish body (§7, count-aware; BYOK — the app charged nothing) */
export function partialBody(done: number, failed: number): string {
  const have = done === 1 ? "the one you have" : `the ${word(done)} you have`;
  const it = failed === 1 ? "it" : "them";
  return `Retry ${it} in place, or export ${have} — a short carousel posts fine, it just has fewer slides.`;
}

/** provider error → the tile's two-line failure copy.
 *  Atlas moderation wording varies ("Content violates platform security
 *  policy and has been blocked…"), so the declined check matches broadly;
 *  and an unknown long error is TRUNCATED, never relabelled as a timeout —
 *  that mislabel sent Daniel chasing a timeout that was a safety block. */
const DECLINED_WORDS = ["safety", "reject", "declined", "moderat", "violat", "block", "polic", "nsfw", "prohibit"];
export function failureCopy(error: string | null): { em: string; text: string } {
  const e = (error ?? "").toLowerCase();
  if (DECLINED_WORDS.some((w) => e.includes(w))) {
    return { em: "declined", text: COPY.declined };
  }
  if (e.includes("time") || e.includes("deadline") || !error) {
    return { em: "failed", text: COPY.plainFailed };
  }
  return { em: "failed", text: error.length > 90 ? `${error.slice(0, 88)}…` : error };
}

// ── naming ─────────────────────────────────────────────────────────────────
export function slugify(name: string): string {
  const s = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return s || "carousel";
}

/** auto-title from the source: generation prompt → first words; upload → stem */
export function autoTitle(src: { prompt?: string | null; url?: string | null }): string {
  const p = (src.prompt ?? "").replace(/\[[^\]]*\]/g, "").trim();
  if (p) return p.split(/\s+/).slice(0, 4).join(" ").replace(/[,.;:]+$/, "");
  const stem = (src.url ?? "").split("/").pop()?.split(".")[0] ?? "";
  if (stem && !/^[0-9a-f-]{20,}$/i.test(stem)) return stem.replace(/[-_]+/g, " ").slice(0, 40);
  return "untitled";
}

/** balcony-late-light-03.jpg — zero-padded, renaming the carousel renames the files */
export function exportName(name: string, pos: number, ext: string): string {
  return `${slugify(name)}-${String(pos).padStart(2, "0")}.${ext}`;
}

export function fmtElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

// ── row types (phase-z2 schema) ────────────────────────────────────────────
export type SlideStatus = "wait" | "generating" | "done" | "failed";
export type SlideRow = {
  id: string;
  carousel_id: string;
  idx: number;
  recipe: RecipeKey;
  status: SlideStatus;
  instruction: string | null;
  provider_job_id: string | null;
  image_url: string | null;
  prev_image_url: string | null;
  nsfw: boolean;
  error: string | null;
  credit_cost: number;
  created_at: string;
  completed_at: string | null;
};
export type CarouselRow = {
  id: string;
  name: string;
  source_url: string;
  ratio: Ratio;
  manifest: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  slides: SlideRow[];
};

/** slides that still cost money to finish (failed → retry) */
export const failedSlides = (slides: SlideRow[]) => slides.filter((s) => s.status === "failed");
export const doneSlides = (slides: SlideRow[]) =>
  [...slides].sort((a, b) => a.idx - b.idx).filter((s) => s.status === "done");
