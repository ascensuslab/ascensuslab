// MCP tools · carousels (2026-10-05, opus5-changes/2026-10-05-mcp-carousel) — Daniel: "make sure the MCP tool has
// everything regarding carousels." The Studio's Carousel mode and Bulk › Carousels as tools, on the SAME server cores
// (never our own HTTP), as the token's user, with the token's guard:
//   plan_carousel           a dry run: the slides in order, the count, the cost — pure, never paid
//   generate_carousel       startCarousel (POST /api/carousel's core) with fresh ids
//   carousel_again          the lightbox's "Make again": the same photo + character + face, a new carousel
//   retry_carousel_slide    retryCarouselSlide, manual (POST /api/carousel/retry's core)
//   get_carousel / list_carousels   the slide rows (mode "carousel"), grouped by params.carousel.id
//   create_carousel_batch   createCarouselBatch (POST /api/bulk/batch-carousel's core)
//   run_carousel_batch      submitCarouselItem (POST /api/bulk/generate-carousel's core), photo by photo, inside the
//                           request's time budget — what the Bulk engine does from the browser
//   get_carousel_batch      a photo's state from its slide rows (carouselRowView's rules, restated here on rows)
//   cancel_carousel_batch   the app's Cancel (PATCH /api/bulk/batch status "cancelled")
// THE ORDER, every paid tool (act.ts's rule: no write and no spend before the guard): reads only (the plan, the photo is
// the user's own picture, the character, its face picture, the active Atlas key) → ctx.guard.assertSlot() +
// assertCanSpend(estimate) → only then the core, whose slide rows are the first write. Every row carries the guard's
// stamp (params.via) through the cores' `extraParams`, so the daily cap sums them: atlasUsd 0.028 per slide (0 once
// failed) + analysisUsd on slide 1 (guard.ts rowSpendUsd's fallback branch reads exactly those).
// The estimate = slides × $0.028 (CAROUSEL_USD_PER_SLIDE, the user's Atlas key) + $0.004 per photo for the reading
// (CAROUSEL_READ_USD, Gemini on the app's key) — what the rows will carry. The in-flight limit counts a carousel as ONE
// job (guard.ts countInFlight, 2026-10-05: slide rows sharing params.carousel.id count once) until its last slide settles.
// `note` (2026-10-06, docs/MCP.md "Sent + notes"): generate_carousel takes why it is made — beside the stamp in
// extraParams, so every slide row carries it (params.note) and History's Why line shows it.

import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { NO_ATLAS_KEY_WORDS, NO_OPENROUTER_KEY_WORDS, noKeyWords } from "@/lib/mcp/keyWords";
import { getActiveProviderKey } from "@/lib/providerKeyStore";
import { createCarouselBatch, submitCarouselItem, type StartCarouselFn } from "@/lib/bulkCarouselServer";
import { isCarouselBatch } from "@/lib/bulkKind";
import { CAROUSEL_WORDS, startCarousel, type StartCarouselResult } from "@/lib/carousel/start";
import { RETRY_WORDS, retryCarouselSlide } from "@/lib/carousel/retry";
import {
  CAROUSEL_MODE,
  CAROUSEL_READ_USD,
  CAROUSEL_STYLES,
  CAROUSEL_USD_PER_SLIDE,
  DEFAULT_PLAN,
  MAX_CAROUSEL_PHOTOS,
  NANO_EDIT_MODEL,
  NOW_MAX,
  PER_STYLE,
  estCarouselReadUsd,
  estCarouselUsd,
  faceLine,
  isDeclinedReason,
  planSlides,
  planSummary,
  readCarouselParams,
  readPlan,
  slideName,
  type CarouselParams,
  type CarouselPlan,
  type CarouselStyle,
} from "@/lib/carousel/types";
import { defaultAsset } from "@/lib/characters";
import { getCharacterForUser, readUuid } from "@/lib/charactersServer";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { VIDEO_URL_RE } from "@/lib/media";
import { after } from "next/server";
import { isSlotRefusal, releaseClaims, releasing } from "@/lib/mcp/guard";
import { answer } from "@/lib/mcp/tools/read";
import { noteInput } from "@/lib/mcp/tools/notes";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { noteParams } from "@/lib/jobNotes";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { ownerSetOf } from "@/lib/storageOwners";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

export const CAROUSEL_TOOL_NAMES = [
  "plan_carousel",
  "generate_carousel",
  "carousel_again",
  "retry_carousel_slide",
  "get_carousel",
  "list_carousels",
  "create_carousel_batch",
  "run_carousel_batch",
  "get_carousel_batch",
  "cancel_carousel_batch",
] as const;

// ── words ────────────────────────────────────────────────────────────────────────────────────────────
/** generate_video's words for a missing key (act.ts activeKey), verbatim (src/lib/mcp/keyWords.ts). */
export const NO_KEY_WORDS = NO_ATLAS_KEY_WORDS;
const PHOTO_WORDS =
  "Not sent: photo_url must be one of your own pictures on our storage — a trending photo after copy_trending_media, " +
  "a file you uploaded (presign_upload → public_url), or a finished picture of yours.";
const PLAN_WORDS = `Not sent: ${CAROUSEL_WORDS.plan} (now takes at most ${NOW_MAX}.)`;
const NO_CHARACTER = "Not sent: no character with that id in your account (list_characters has the ids).";
const NO_CAROUSEL = "No carousel with that id in your account (list_carousels has the ids).";
const NO_BATCH = "No carousels batch with that id in your account (create_carousel_batch answers its id).";
/** E3 (docs/HAIRLINE_2026-10.md §5.5 (14)): a slide the content filter declined twice (the automatic resend included) —
 *  the same photo + prompt will be declined again, so it is never sent again. */
export const KEEP_FAILING_WORDS = "this photo will keep failing";
export const KEEP_FAILING_REFUSAL =
  `Not sent: the content filter declined this slide twice — ${KEEP_FAILING_WORDS}, so it is not sent again (nothing was spent). ` +
  "Use another photo (generate_carousel) or another plan.";
export const CAROUSEL_CONFIRM_WORDS =
  "confirm must be true — set it only after the owner asked to cancel this batch in the chat. Nothing was changed.";

const STYLE_LINES: Record<CarouselStyle, string> = {
  now: "A small change: a hand moves, a slight head tilt.",
  big: "A clearly visible pose change: arms, head, body angle.",
  moment: "What she does a few seconds later: laughs, fixes her hair.",
  pro: "The next pose a confident model would strike.",
};
const STYLES_TEXT = CAROUSEL_STYLES.map((s) => `${s} = "${STYLE_LINES[s]}"`).join("; ");
/** The one-paragraph primer every carousel tool's description starts from. */
export const CAROUSEL_PRIMER =
  "A carousel = one photo of a person turned into several new pictures of one of the owner's characters, each a different " +
  `pose in the same scene (an Instagram carousel). Four pose styles: ${STYLES_TEXT} (now gives at most ${NOW_MAX} slides). ` +
  `Default plan: all four styles × 2 = 8 slides ≈ $0.23 (Nano Banana 2 edit, $${CAROUSEL_USD_PER_SLIDE} a slide on the owner's own ` +
  `key) + ≈ $${CAROUSEL_READ_USD} a photo for the reading (one Gemini call, the app's key). The face rule: the reading decides — ` +
  "the character's face picture is sent along only when the photo's face shows (full or partial); the reference is not sent when the " +
  "face is hidden. Slides take ≈ 1–2 min each and finish out of order.";

// ── the plan (pure) ───────────────────────────────────────────────────────────────────────────────────
const STY = CAROUSEL_STYLES as unknown as [CarouselStyle, ...CarouselStyle[]];
const countField = (style: CarouselStyle) =>
  z
    .number()
    .int()
    .min(PER_STYLE.min)
    .max(style === "now" ? NOW_MAX : PER_STYLE.max)
    .optional()
    .describe(`${style}'s own count, ${PER_STYLE.min}–${style === "now" ? NOW_MAX : PER_STYLE.max}.`);
export const PLAN_SHAPE = {
  styles: z
    .array(z.enum(STY))
    .min(1)
    .max(4)
    .optional()
    .describe(`Which pose styles, 1–4 different ones, in the order the slides come: ${STYLES_TEXT}. Default: all four (now, big, moment, pro).`),
  per_style: z
    .number()
    .int()
    .min(PER_STYLE.min)
    .max(PER_STYLE.max)
    .optional()
    .describe(`Poses per style, ${PER_STYLE.min}–${PER_STYLE.max} (default 2); now is capped at ${NOW_MAX}.`),
  counts: z
    .object({ now: countField("now"), big: countField("big"), moment: countField("moment"), pro: countField("pro") })
    .optional()
    .describe("Optional: one count per style instead of per_style, e.g. {moment: 4, pro: 1} (a style without one takes per_style)."),
};
export type PlanArgs = { styles?: CarouselStyle[]; per_style?: number; counts?: Partial<Record<CarouselStyle, number>> };

/** The tool's plan args → a CarouselPlan (readPlan's rules: 1–4 distinct styles, 1–6 per style), or null. */
export function planOf(a: PlanArgs): CarouselPlan | null {
  const counts = a.counts ? Object.fromEntries(Object.entries(a.counts).filter(([, n]) => n !== undefined)) : undefined;
  return readPlan({
    styles: a.styles ?? [...DEFAULT_PLAN.styles],
    perStyle: a.per_style ?? DEFAULT_PLAN.perStyle,
    ...(counts && Object.keys(counts).length ? { counts } : {}),
  });
}
const mustPlan = (a: PlanArgs): CarouselPlan => {
  const plan = planOf(a);
  if (!plan) throw new McpRefusal(PLAN_WORDS);
  return plan;
};

/** What a plan costs for `photos` photos: the slides (the owner's key) + the reading (the app's), and the total.
 *  `slideUsd` (QP1): one slide's quote on the owner's key — absent = the list's $0.028. */
export function carouselEstimate(plan: CarouselPlan, photos = 1, slideUsd?: number): { key_usd: number; reading_usd: number; total_usd: number } {
  const atlas = slideUsd !== undefined && slideUsd > 0 ? r6(planSlides(plan).length * slideUsd * photos) : estCarouselUsd(plan, photos);
  const reading = estCarouselReadUsd(photos);
  return { key_usd: atlas, reading_usd: reading, total_usd: r6(atlas + reading) };
}
/** The guard's estimate for one carousel of `plan` (× photos). */
export const estimateCarouselUsd = (plan: CarouselPlan, photos = 1): number => carouselEstimate(plan, photos).total_usd;

/** plan_carousel's answer (pure). `quote` (QP1, 2026-10-21): one slide's quote on the owner's key (null = none: the
 *  list's $0.028, quoted: false) — facts only: quoted, the account's discount. */
export function planView(plan: CarouselPlan, photos = 1, quote: { usd: number; discount: number | null } | null = null): Obj {
  const slides = planSlides(plan);
  const per = quote && quote.usd > 0 ? r6(quote.usd) : CAROUSEL_USD_PER_SLIDE;
  return {
    plan: { styles: plan.styles, per_style: plan.perStyle, ...(plan.counts ? { counts: plan.counts } : {}) },
    summary: planSummary(plan),
    slides: slides.map((s, i) => ({ idx: i + 1, name: slideName(s), style: s.style, n: s.n })),
    slide_count: slides.length,
    per_photo: carouselEstimate(plan, 1, per),
    photos,
    total: carouselEstimate(plan, photos, per),
    usd_per_slide: per,
    quoted: !!quote && quote.usd > 0,
    ...(quote && quote.discount !== null ? { discount: quote.discount } : {}),
    note:
      `Nothing was sent (a dry run). The owner's own key is billed $${per} a slide${quote ? " (quoted on that key)" : ""}; the reading ≈ $${CAROUSEL_READ_USD} ` +
      "a photo is the app's. A declined slide is not billed. get_budget shows what today's cap leaves.",
  };
}

/** One slide's quote on the owner's ACTIVE key (QP1): the slide body's priced fields; no key / no answer → null. */
async function slideQuote(ctx: McpCtx): Promise<{ usd: number; discount: number | null } | null> {
  try {
    const [{ cachedQuote, quoteBodyOf }, { nanoEditRequestBody }] = await Promise.all([import("@/lib/models/quote"), import("@/lib/atlas")]);
    const k = await getActiveAtlasKey(ctx.admin, ctx.userId);
    if (!k) return null;
    const { prompt: _p, images: _i, ...priced } = nanoEditRequestBody("", []);
    void _p;
    void _i;
    const q = await cachedQuote(k.key, quoteBodyOf(NANO_EDIT_MODEL, priced), { keyId: k.id });
    return q && q.usd > 0 ? { usd: q.usd, discount: q.discount } : null;
  } catch {
    return null;
  }
}

// ── the slide rows → what the agent reads (pure) ─────────────────────────────────────────────────────
type SlideRow = GenRow & { batch_id?: string | null };
export type Slide = { row: SlideRow; c: CarouselParams };
const READING_FAILED = "Couldn't read the photo";

const pos = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
export const slidesOf = (rows: readonly SlideRow[]): Slide[] =>
  rows
    .flatMap((row) => {
      const c = readCarouselParams(row.params);
      return c ? [{ row, c }] : [];
    })
    .sort((a, b) => a.c.idx - b.c.idx);

/** A slide's state word: reading the photo / queued / running / done / declined / failed. */
export function slideState(s: Slide): string {
  const st = s.row.status;
  if (st === "completed") return "done";
  if (st === "failed") return isDeclinedReason(s.row.error) ? "declined" : "failed";
  if (st === "processing") return "running";
  return s.c.sentence ? "queued" : "reading the photo";
}

/** Declined twice: the slide is declined now and was already resent once (the settle's automatic resend, or a manual
 *  retry) — E3: "this photo will keep failing", never sent again. Pure. */
export function keepsFailing(s: Slide): boolean {
  return slideState(s) === "declined" && s.c.retried >= 1;
}
/** The done slides' pictures in slide order (E3: list_carousels and the batch answers carry them). Pure. */
export function slideUrls(slides: readonly Slide[]): { idx: number; name: string; url: string }[] {
  return slides.flatMap((s) => {
    const url = s.row.status === "completed" ? (s.row.image_urls?.[0] ?? null) : null;
    return url ? [{ idx: s.c.idx, name: `${s.c.style}_${s.c.n}`, url }] : [];
  });
}

/** The counts and the one line for one carousel's slides. */
export function carouselCounts(slides: readonly Slide[]) {
  const of = Math.max(slides.length, ...slides.map((s) => s.c.of));
  const states = slides.map(slideState);
  const n = (w: string) => states.filter((x) => x === w).length;
  const done = n("done");
  const declined = n("declined");
  const failed = n("failed");
  const inFlight = n("running") + n("queued") + n("reading the photo");
  const reading = slides.length > 0 && slides.every((s) => s.row.status === "pending" && !s.c.sentence);
  const readingFailed =
    slides.length > 0 &&
    slides.every((s) => s.row.status === "failed") &&
    (slides.some((s) => (s.row.error ?? "").startsWith(READING_FAILED)) || slides.every((s) => !s.c.sentence));
  const status = reading ? "reading the photo" : inFlight ? "running" : readingFailed ? "failed" : "done";
  const line = reading
    ? `reading the photo · ${of} slides`
    : readingFailed
      ? `Couldn't read the photo · nothing sent`
      : [
          `${done} of ${of} done`,
          ...(declined ? [`${declined} declined`] : []),
          ...(failed ? [`${failed} failed`] : []),
          ...(inFlight ? [`${inFlight} in flight`] : []),
        ].join(" · ");
  // the Costs page's / the guard's rule: Atlas's price per non-failed slide (billed, or committed while in flight)
  const atlas = r6(slides.reduce((t, s) => t + (s.row.status === "failed" ? 0 : pos(s.row.params?.atlasUsd)), 0));
  const read = r6(slides.reduce((t, s) => t + pos(s.row.params?.analysisUsd), 0));
  return {
    of,
    done,
    declined,
    failed,
    in_flight: inFlight,
    status,
    line,
    cost: { key_usd: atlas, reading_usd: read, total_usd: r6(atlas + read) },
  };
}

const firstOf = (slides: readonly Slide[]): Slide | undefined => slides[0];
const createdOf = (slides: readonly Slide[]): string =>
  slides.reduce((m, s) => (s.row.created_at < m ? s.row.created_at : m), slides[0]?.row.created_at ?? "");
const batchOf = (s: Slide | undefined): string | null => {
  const b = s && isObj(s.row.params?.bulk) ? (s.row.params!.bulk as Obj) : null;
  return b && typeof b.batchId === "string" ? b.batchId : (s?.row.batch_id ?? null);
};

/** list_carousels' entry for one carousel (pure). */
export function carouselSummary(slides: readonly Slide[]): Obj {
  const f = firstOf(slides);
  const c = f?.c;
  const k = carouselCounts(slides);
  const batchId = batchOf(f);
  return {
    carousel_id: c?.id ?? null,
    created_at: createdOf(slides),
    character_id: f?.row.character_id ?? null,
    character_name: c?.characterName ?? "",
    photo_url: c?.photoUrl ?? "",
    plan: c ? planSummary(c.plan) : "",
    status: k.status,
    line: k.line,
    slides: { of: k.of, done: k.done, declined: k.declined, failed: k.failed, in_flight: k.in_flight },
    slide_urls: slideUrls(slides),
    ...(slides.some(keepsFailing) ? { keeps_failing: slides.filter(keepsFailing).map((s) => `${s.c.style}_${s.c.n}`), note: KEEP_FAILING_WORDS } : {}),
    cost: k.cost,
    ...(batchId ? { batch_id: batchId } : {}),
  };
}

/** get_carousel's answer (pure; `face` = the face asset as read, when it still exists). */
export function carouselDetail(slides: readonly Slide[], face: { id: string; url: string; name: string | null } | null): Obj {
  const f = firstOf(slides);
  const c = f!.c;
  const read = slides.find((s) => s.c.analysis)?.c;
  const visible = slides.find((s) => s.c.faceVisible)?.c.faceVisible ?? null;
  const useRef = slides.find((s) => s.c.useRef !== null)?.c.useRef ?? null;
  const k = carouselCounts(slides);
  const batchId = batchOf(f);
  return {
    carousel_id: c.id,
    created_at: createdOf(slides),
    status: k.status,
    line: k.line,
    photo_url: c.photoUrl,
    character: { id: f!.row.character_id ?? null, name: c.characterName },
    face: { asset_id: c.faceAssetId, ...(face ? { url: face.url, name: face.name } : { gone: c.faceAssetId !== null }) },
    plan: { styles: c.plan.styles, per_style: c.plan.perStyle, ...(c.plan.counts ? { counts: c.plan.counts } : {}), summary: planSummary(c.plan) },
    reading: visible
      ? {
          shot: read?.analysis?.shot ?? c.shot ?? null,
          face_visible: visible,
          face_line: faceLine(visible),
          use_ref: useRef,
          face_notes: read?.analysis?.face_notes ?? "",
          holding: read?.analysis?.holding ?? "",
          framing: read?.analysis?.framing ?? "",
          kept: read?.keep ?? read?.analysis?.keep ?? [],
        }
      : null,
    slides: slides.map((s) => {
      const state = slideState(s);
      return {
        id: s.row.id,
        idx: s.c.idx,
        name: `${s.c.style}_${s.c.n}`,
        style: s.c.style,
        n: s.c.n,
        sentence: s.c.sentence,
        status: state,
        url: s.row.status === "completed" ? (s.row.image_urls?.[0] ?? null) : null,
        error: s.row.error ?? null,
        ...(state === "declined" ? { declined: true } : {}),
        ...(keepsFailing(s) ? { keeps_failing: true, note: KEEP_FAILING_WORDS } : {}),
        retried: s.c.retried,
        settled_by: typeof s.row.params?.settledBy === "string" ? s.row.params.settledBy : null,
        completed_at: s.row.completed_at ?? null,
        ...(s.row.status === "failed" ? { can_retry: !!(s.row.prompt ?? "").trim() && !keepsFailing(s) } : {}),
      };
    }),
    counts: { of: k.of, done: k.done, declined: k.declined, failed: k.failed, in_flight: k.in_flight },
    cost: k.cost,
    ...(batchId ? { batch_id: batchId } : {}),
    next:
      k.status === "done"
        ? "Finished. retry_carousel_slide sends a declined / failed slide again; carousel_again makes a new carousel of the same photo."
        : k.status === "failed"
          ? "The photo was not read, nothing was sent: carousel_again tries again (or pick another photo)."
          : "Still making: reconcile asks for news, then get_carousel again (slides take ≈ 1–2 min each, out of order).",
  };
}

/** Rows → carousels, newest first (by the carousel's first insert). Pure. */
export function groupCarousels(rows: readonly SlideRow[]): Slide[][] {
  const by = new Map<string, SlideRow[]>();
  for (const r of rows) {
    const c = readCarouselParams(r.params);
    if (!c) continue;
    const list = by.get(c.id);
    if (list) list.push(r);
    else by.set(c.id, [r]);
  }
  return [...by.values()].map(slidesOf).sort((a, b) => (createdOf(a) < createdOf(b) ? 1 : createdOf(a) > createdOf(b) ? -1 : 0));
}

// ── a batch's photos from its items + slide rows (pure; carouselRowView's rules) ───────────────────────
export type BatchItemRow = {
  id: string;
  idx: number;
  source_url: string;
  status: string;
  error: string | null;
  generation_id: string | null;
  params: Obj | null;
};
const itemIdOf = (r: SlideRow): string | null => {
  const b = isObj(r.params?.bulk) ? (r.params!.bulk as Obj) : null;
  return b && typeof b.itemId === "string" ? b.itemId : null;
};

/** One photo of a batch: the carousel of its linked row, else its newest carousel; no carousel = not sent yet. */
export function batchPhotoView(item: BatchItemRow, rows: readonly SlideRow[], slidesPer: number): Obj {
  const mine = rows.filter((r) => itemIdOf(r) === item.id || r.id === item.generation_id);
  const groups = groupCarousels(mine);
  const linkedId = item.generation_id ? readCarouselParams(mine.find((r) => r.id === item.generation_id)?.params)?.id : undefined;
  const slides = (linkedId ? groups.find((g) => g[0]?.c.id === linkedId) : undefined) ?? groups[0];
  const name = typeof item.params?.name === "string" ? item.params.name : null;
  const base = { item_id: item.id, idx: item.idx + 1, name, photo_url: item.source_url };
  if (!slides) {
    return {
      ...base,
      state: item.error ? "not sent (last try failed)" : "not sent",
      line: `0 of ${slidesPer} slides`,
      ...(item.error ? { error: item.error } : {}),
    };
  }
  const k = carouselCounts(slides);
  const declined = k.declined ? ` · ${k.declined} declined` : "";
  return {
    ...base,
    state: k.status,
    carousel_id: slides[0].c.id,
    line: k.status === "failed" ? k.line : k.status === "reading the photo" ? k.line : `${k.done} of ${k.of} slides${declined}`,
    slides: { of: k.of, done: k.done, declined: k.declined, failed: k.failed, in_flight: k.in_flight },
    slide_urls: slideUrls(slides),
    ...(slides.some(keepsFailing) ? { keeps_failing: slides.filter(keepsFailing).map((s) => `${s.c.style}_${s.c.n}`), note: KEEP_FAILING_WORDS } : {}),
    cost: k.cost,
    ...(item.error ? { error: item.error } : {}),
  };
}

// ── the cores, injectable (the golden runs fakes; the server passes nothing) ──────────────────────────
export type CarouselDeps = {
  startCarousel: (
    admin: SupabaseClient,
    userId: string,
    /** OF1: `ownerIds` = the account's owner-id set the photo is checked against (storageOwners) */
    input: { body: unknown; deadlineMs?: number; bulk?: { batchId: string; itemId: string; idx: number }; extraParams?: Obj; ownerIds?: readonly string[] },
  ) => Promise<StartCarouselResult | { ok: true; carouselId: string; generationIds: string[]; usd: number; jobs: readonly unknown[] }>;
  retryCarouselSlide: typeof retryCarouselSlide;
  createCarouselBatch: typeof createCarouselBatch;
  submitCarouselItem: typeof submitCarouselItem;
  now: () => number;
  freshId: () => string;
  /** E3: run_carousel_batch's work after the answer (absent = next/server after()) */
  background?: (work: () => Promise<unknown>) => void;
  /** E3: the wait between two looks for a free job slot in the background run */
  sleep?: (ms: number) => Promise<void>;
};
const DEFAULTS: CarouselDeps = {
  startCarousel,
  retryCarouselSlide,
  createCarouselBatch,
  submitCarouselItem,
  now: () => Date.now(),
  freshId: () => randomUUID(),
};
/** E3: a run of more photos than this answers at once (the batch id) and sends them in the background */
export const RUN_SYNC_MAX_PHOTOS = 3;
/** E3: the background run looks for a free job slot this often (a carousel holds one until its last slide settles) */
export const SLOT_WAIT_MS = 15_000;
/** ctx.deadlineMs absent: the route's own budget (maxDuration 300 less a margin) */
const DEFAULT_BUDGET_MS = 280_000;
/** run_carousel_batch starts a photo only with this much of the request left (the reading ≈ 10–40 s, the uploads,
 *  up to 20 submits 4 at a time) */
export const PHOTO_RESERVE_MS = 120_000;
export const RUN_MAX_PHOTOS = 10;
const deadlineOf = (ctx: McpCtx, d: CarouselDeps): number => ctx.deadlineMs ?? d.now() + DEFAULT_BUDGET_MS;

// ── shared reads ─────────────────────────────────────────────────────────────────────────────────────
/** The Atlas key (the slides) and — when the photo is read — the OpenRouter key (the reading, PK1 2026-10-30). */
async function requireKey(ctx: McpCtx, reading = true): Promise<void> {
  if (!(await getActiveAtlasKey(ctx.admin, ctx.userId))) throw new McpRefusal(NO_KEY_WORDS);
  if (reading && !(await getActiveProviderKey(ctx.admin, ctx.userId, "openrouter"))) throw new McpRefusal(NO_OPENROUTER_KEY_WORDS);
}
function checkPhoto(ctx: McpCtx, url: string): void {
  // OF1: the account's owner-id set (a photo moved into the team keeps its former account's id in its key)
  if (ownStoragePathError(url, ownerSetOf(ctx))) throw new McpRefusal(PHOTO_WORDS);
  if (VIDEO_URL_RE.test(url)) throw new McpRefusal(`Not sent: ${CAROUSEL_WORDS.notPicture}`);
}
/** The character and the face picture a carousel would use (startCarousel's rules, before the guard). */
async function characterAndFace(ctx: McpCtx, characterId: string, faceAssetId?: string | null) {
  const character = readUuid(characterId) ? await getCharacterForUser(ctx.admin, ctx.userId, characterId) : null;
  if (!character) throw new McpRefusal(NO_CHARACTER);
  const faces = character.assets?.face ?? [];
  const want = faceAssetId ? faceAssetId.toLowerCase() : null;
  const face = want ? (faces.find((a) => a.id.toLowerCase() === want) ?? null) : defaultAsset(character, "face");
  if (!face) {
    throw new McpRefusal(
      want
        ? `Not sent: that face picture isn't ${character.name}'s (list_characters → assets.face has her face pictures).`
        : `Not sent: ${character.name} has no face picture yet — the owner adds one on the character's page (or character_asset_add).`,
    );
  }
  return { character, face };
}
async function readCarouselRows(ctx: McpCtx, carouselId: string): Promise<Slide[]> {
  const id = readUuid(carouselId);
  if (!id) throw new McpRefusal("carousel_id must be a UUID (a list_carousels / generate_carousel carousel_id).");
  const { data, error } = await ctx.admin
    .from("generations")
    .select(`${ROW_COLUMNS}, batch_id`)
    .eq("user_id", ctx.userId)
    .eq("mode", CAROUSEL_MODE)
    .eq("params->carousel->>id", id)
    .is("archived_at", null)
    .limit(200);
  if (error) throw new Error(`generations read: ${error.message}`);
  const slides = slidesOf((data ?? []) as unknown as SlideRow[]);
  if (!slides.length) throw new McpRefusal(NO_CAROUSEL);
  return slides;
}
async function readBatch(ctx: McpCtx, batchId: string): Promise<{ id: string; name: string | null; total: number; status: string; params: Obj; created_at: string }> {
  const id = readUuid(batchId);
  if (!id) throw new McpRefusal("batch_id must be a UUID (create_carousel_batch answers it; list_carousels shows batch_id).");
  const { data, error } = await ctx.admin
    .from("bulk_batches")
    .select("id, name, total, status, params, created_at")
    .eq("id", id)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error) throw new Error(`bulk_batches read: ${error.message}`);
  if (!data || !isCarouselBatch((data as { params?: unknown }).params)) throw new McpRefusal(NO_BATCH);
  return data as { id: string; name: string | null; total: number; status: string; params: Obj; created_at: string };
}
async function readItems(ctx: McpCtx, batchId: string): Promise<BatchItemRow[]> {
  const { data, error } = await ctx.admin
    .from("bulk_items")
    .select("id, idx, source_url, status, error, generation_id, params")
    .eq("batch_id", batchId)
    .eq("user_id", ctx.userId)
    .order("idx", { ascending: true });
  if (error) throw new Error(`bulk_items read: ${error.message}`);
  return (data ?? []) as BatchItemRow[];
}
async function readBatchRows(ctx: McpCtx, batchId: string): Promise<SlideRow[]> {
  const { data, error } = await ctx.admin
    .from("generations")
    .select(`${ROW_COLUMNS}, batch_id`)
    .eq("user_id", ctx.userId)
    .eq("batch_id", batchId)
    .eq("mode", CAROUSEL_MODE)
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) throw new Error(`generations read: ${error.message}`);
  return (data ?? []) as unknown as SlideRow[];
}

/** The guard, both checks, before anything is written or spent (act.ts's order). */
async function guard(ctx: McpCtx, estUsd: number, what: string): Promise<void> {
  await ctx.guard.assertSlot();
  await ctx.guard.assertCanSpend(estUsd, what);
}

// ── one carousel: generate_carousel / carousel_again ─────────────────────────────────────────────────
async function makeCarousel(
  ctx: McpCtx,
  d: CarouselDeps,
  a: { photoUrl: string; characterId: string; faceAssetId?: string | null; plan: CarouselPlan; again?: string; note?: string },
): Promise<Obj> {
  const deadline = deadlineOf(ctx, d);
  // ── 1. reads only ──
  const photoUrl = a.photoUrl.trim();
  checkPhoto(ctx, photoUrl);
  const { character, face } = await characterAndFace(ctx, a.characterId, a.faceAssetId);
  await requireKey(ctx);
  const planned = planSlides(a.plan);
  const est = estimateCarouselUsd(a.plan);
  // ── 2. the guard ──
  await guard(ctx, est, `carousel (${planned.length} slides)`);
  // ── 3. the core: the slide rows first, the reading, the submits ──
  const ids = planned.map(() => d.freshId());
  const r = await d.startCarousel(ctx.admin, ctx.userId, {
    body: {
      ids,
      photoUrl,
      characterId: character.id,
      faceAssetId: face.id,
      styles: a.plan.styles,
      perStyle: a.plan.perStyle,
      ...(a.plan.counts ? { counts: a.plan.counts } : {}),
    },
    deadlineMs: deadline,
    extraParams: { ...ctx.guard.stamp(), ...noteParams(a.note) },
    ownerIds: ownerSetOf(ctx),
  });
  if (!r.ok) throw await refusalOf(ctx, r);
  const jobs = new Map(
    (r.jobs as readonly unknown[]).flatMap((j) => (isObj(j) && typeof j.id === "string" ? [[j.id, j] as const] : [])),
  );
  const STATUS: Record<string, string> = { pending: "queued", processing: "running", completed: "done", failed: "failed" };
  return {
    carousel_id: r.carouselId,
    ...(a.again ? { again_of: a.again } : {}),
    character: { id: character.id, name: character.name },
    face_asset_id: face.id,
    photo_url: photoUrl,
    plan: planSummary(a.plan),
    slides: r.generationIds.map((id, i) => {
      const j = jobs.get(id);
      return {
        id,
        idx: i + 1,
        name: slideName(planned[i]),
        style: planned[i].style,
        n: planned[i].n,
        status: STATUS[String(j?.status ?? "processing")] ?? String(j?.status),
        ...(j && typeof j.error === "string" && j.error ? { error: j.error } : {}),
      };
    }),
    slide_count: planned.length,
    usd: { key_usd: r.usd, reading_usd_est: CAROUSEL_READ_USD },
    next: "Slides take ≈ 1–2 min each and finish out of order. reconcile, then get_carousel(carousel_id).",
  };
}

/** startCarousel's refusal → the agent's words (and the carousel id when rows were written). */
async function refusalOf(ctx: McpCtx, r: { status: number; error: string; generationIds?: string[] }): Promise<McpRefusal> {
  if (r.status === 428) return new McpRefusal(noKeyWords(r.error));
  let where = "";
  const first = r.generationIds?.[0];
  if (first) {
    const { data } = await ctx.admin.from("generations").select("params").eq("id", first).eq("user_id", ctx.userId).maybeSingle();
    const cid = readCarouselParams((data as { params?: unknown } | null)?.params)?.id;
    where = cid ? ` (carousel ${cid} — every slide row failed with this; see get_carousel)` : ` (slide ${first})`;
  }
  if (r.status === 422) {
    return new McpRefusal(
      `Not made: ${r.error}${where}. The reader declined this photo, so no slide was sent (the reading ≈ $${CAROUSEL_READ_USD} was spent). Try another photo.`,
    );
  }
  if (r.status === 409 || r.status === 400 || r.status === 404) return new McpRefusal(`Not sent: ${r.error}`);
  return new McpRefusal(`Not made: ${r.error}${where}`);
}

// ── the tools ────────────────────────────────────────────────────────────────────────────────────────
const uuid = (what: string) =>
  z.string().regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/, `${what} must be a UUID`);
const photoUrlField = z
  .string()
  .min(1)
  .max(2048)
  .describe(
    "The photo (a picture, not a video) — one of YOUR files on our storage: a trending photo after copy_trending_media, " +
      "a local file uploaded with presign_upload (PUT it, then pass its public_url), or a finished picture of yours.",
  );
const characterField = uuid("character_id").describe("The character the slides show: an id from list_characters (it needs a face picture).");
const faceField = uuid("face_asset_id")
  .optional()
  .describe("Which of the character's face pictures to send (list_characters → assets.face ids); omit = the ★ default face.");

export const CAROUSEL_SHAPES = {
  plan_carousel: {
    ...PLAN_SHAPE,
    photos: z.number().int().min(1).max(MAX_CAROUSEL_PHOTOS).optional().describe(`How many photos (1–${MAX_CAROUSEL_PHOTOS}, default 1): the total for a batch.`),
  },
  generate_carousel: { photo_url: photoUrlField, character_id: characterField, face_asset_id: faceField, ...PLAN_SHAPE, note: noteInput("Every slide keeps it.") },
  carousel_again: {
    carousel_id: uuid("carousel_id").describe("The carousel to make again (get_carousel / list_carousels carousel_id)."),
    ...PLAN_SHAPE,
  },
  retry_carousel_slide: {
    generation_id: uuid("generation_id").describe("The slide to send again: a slide's `id` from get_carousel (a declined or failed one)."),
  },
  get_carousel: { carousel_id: uuid("carousel_id").describe("The carousel: carousel_id from generate_carousel or list_carousels.") },
  list_carousels: {
    character_id: uuid("character_id").optional().describe("Only this character's carousels (an id from list_characters)."),
    status: z
      .enum(["running", "done", "failed", "all"])
      .default("all")
      .describe('"running" = a slide still reading / rendering, "done" = every slide settled, "failed" = the photo was not read, "all" (default).'),
    limit: z.number().int().min(1).max(50).default(10).describe("How many carousels, newest first: 1–50 (default 10)."),
  },
  create_carousel_batch: {
    photo_urls: z
      .array(z.string().min(1).max(2048))
      .min(1)
      .max(MAX_CAROUSEL_PHOTOS)
      .optional()
      .describe(`1–${MAX_CAROUSEL_PHOTOS} photos, each once — your own pictures on our storage (copy_trending_media / presign_upload). Send this OR photos.`),
    photos: z
      .array(
        z.object({
          url: z.string().min(1).max(2048).describe("A picture of yours on our storage."),
          name: z.string().max(200).optional().describe("Its display name in the Bulk monitor."),
        }),
      )
      .min(1)
      .max(MAX_CAROUSEL_PHOTOS)
      .optional()
      .describe("Or the photos with a display name each: [{url, name?}]. Send this OR photo_urls."),
    character_id: characterField,
    face_asset_id: faceField,
    ...PLAN_SHAPE,
  },
  run_carousel_batch: {
    batch_id: uuid("batch_id").describe("The batch from create_carousel_batch."),
    max_photos: z
      .number()
      .int()
      .min(1)
      .max(MAX_CAROUSEL_PHOTOS)
      .optional()
      .describe(
        `How many photos to send, 1–${MAX_CAROUSEL_PHOTOS} (default: every photo not sent yet). Up to ${RUN_SYNC_MAX_PHOTOS} are sent in this call ` +
          `(≈ 10–40 s each); more answer at once with job_id and are sent in the background — follow with get_carousel_batch.`,
      ),
  },
  get_carousel_batch: { batch_id: uuid("batch_id").describe("The batch from create_carousel_batch (or a carousel's batch_id).") },
  cancel_carousel_batch: {
    batch_id: uuid("batch_id").describe("The batch to cancel."),
    confirm: z
      .literal(true, { errorMap: () => ({ message: CAROUSEL_CONFIRM_WORDS }) })
      .describe("Must be true: set it only after the owner asked to cancel this batch in the chat."),
  },
} as const;

export function registerCarousel(server: McpServer, ctx: McpCtx, deps: Partial<CarouselDeps> = {}): void {
  const d: CarouselDeps = { ...DEFAULTS, ...deps };
  /** answer() + the guard's claims closed when the call ends (phase-aw, Hairline E3 — guard.ts releasing) */
  const paid = releasing(ctx.guard, answer);

  server.registerTool(
    "plan_carousel",
    {
      title: "Plan a carousel (dry run)",
      description:
        `${CAROUSEL_PRIMER} This tool is a DRY RUN — free, nothing is sent: the slides a plan makes, in order (<style>_<n>), ` +
        "their count and the cost per photo and in total (the slides on the owner's key + the reading on the app's).",
      inputSchema: CAROUSEL_SHAPES.plan_carousel,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("plan_carousel", async () => {
      const plan = mustPlan(args);
      return planView(plan, args.photos ?? 1, await slideQuote(ctx));
    }),
  );

  server.registerTool(
    "generate_carousel",
    {
      title: "Generate a carousel",
      description:
        `${CAROUSEL_PRIMER} Makes ONE carousel of one photo for one character — the Studio's Carousel mode. The checks come first (the photo is ` +
        "your own picture, the character and its face picture, the owner's active key — refused in words, nothing written), then the " +
        "budget and in-flight guard (slides × $0.028 + $0.004 counted against today's cap BEFORE anything; the whole carousel is ONE job in flight until its last slide settles), then " +
        "the slide rows go in, Gemini reads the photo (≈ 10–40 s) and every slide is sent. Answers the carousel_id and its slides " +
        "(id, style, n, status). Follow with reconcile + get_carousel. The same photo + character already being made is refused (wait for it). " +
        'Example — "make a carousel of this photo for Elena, moment and pro, 3 each": {photo_url, character_id: <Elena\'s id>, ' +
        'styles: ["moment", "pro"], per_style: 3} → 6 slides ≈ $0.17 + $0.004.',
      inputSchema: CAROUSEL_SHAPES.generate_carousel,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("generate_carousel", async () =>
        makeCarousel(ctx, d, { photoUrl: args.photo_url, characterId: args.character_id, faceAssetId: args.face_asset_id, plan: mustPlan(args), note: args.note }),
      ),
  );

  server.registerTool(
    "carousel_again",
    {
      title: "Make a carousel again",
      description:
        "The lightbox's \"Make again\": a NEW carousel of the same photo, character and face picture as an earlier one (its own new poses — the " +
        "photo is read again). The plan is the earlier carousel's unless you pass styles / per_style / counts. Paid and guarded exactly as " +
        "generate_carousel (slides × $0.028 + $0.004 on today's cap first). Refused while the earlier one of that photo + character is still " +
        `being made. ${CAROUSEL_PRIMER}`,
      inputSchema: CAROUSEL_SHAPES.carousel_again,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("carousel_again", async () => {
        const slides = await readCarouselRows(ctx, args.carousel_id);
        const f = slides[0];
        if (!f.row.character_id) throw new McpRefusal("Not sent: that carousel's character was deleted — use generate_carousel with another character.");
        const given = args.styles !== undefined || args.per_style !== undefined || args.counts !== undefined;
        const plan = given
          ? mustPlan({
              styles: args.styles ?? f.c.plan.styles,
              per_style: args.per_style ?? f.c.plan.perStyle,
              counts: args.counts ?? (args.per_style === undefined ? f.c.plan.counts : undefined),
            })
          : f.c.plan;
        return makeCarousel(ctx, d, { photoUrl: f.c.photoUrl, characterId: f.row.character_id, faceAssetId: f.c.faceAssetId, plan, again: f.c.id });
      }),
  );

  server.registerTool(
    "retry_carousel_slide",
    {
      title: "Retry a carousel slide",
      description:
        "Send ONE declined or failed carousel slide again (the slide's ↺ Retry): the same prompt and pictures, no new reading, on the owner's " +
        `ACTIVE key ($${CAROUSEL_USD_PER_SLIDE}; a declined slide was not billed). A slide the content filter declines is resent once ` +
        `automatically; declined twice (that resend or a retry included) it is refused here — "${KEEP_FAILING_WORDS}" — and never sent again. ` +
        "Guarded like the other paid tools (one slide on today's cap, the in-flight limit — its carousel counts as one job). " +
        "A slide that never got its prompt (the photo was not read) cannot be resent: use carousel_again. Follow with get_carousel.",
      inputSchema: CAROUSEL_SHAPES.retry_carousel_slide,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("retry_carousel_slide", async () => {
        // ── 1. reads only ──
        const id = args.generation_id.toLowerCase();
        const { data, error } = await ctx.admin.from("generations").select(ROW_COLUMNS).eq("id", id).eq("user_id", ctx.userId).maybeSingle();
        if (error) throw new Error(`generations read: ${error.message}`);
        const row = data as unknown as GenRow | null;
        const c = row ? readCarouselParams(row.params) : null;
        if (!row || !c) throw new McpRefusal("Not sent: no carousel slide with that id in your account (get_carousel lists the slides' ids).");
        if (row.status === "pending" || row.status === "processing") throw new McpRefusal(`Not sent: ${RETRY_WORDS.inFlight}`);
        if (row.status === "completed") throw new McpRefusal(`Not sent: ${RETRY_WORDS.done}`);
        if (!(row.prompt ?? "").trim()) throw new McpRefusal(`Not sent: ${RETRY_WORDS.noPrompt} (carousel_again with carousel_id ${c.id}.)`);
        // E3: declined twice → never again (before the key and the guard: nothing is spent)
        if (row.status === "failed" && isDeclinedReason(row.error) && c.retried >= 1) throw new McpRefusal(KEEP_FAILING_REFUSAL);
        await requireKey(ctx, false); // a retry sends the stored reading's slide again: no reading
        // ── 2. the guard ──
        await guard(ctx, CAROUSEL_USD_PER_SLIDE, "carousel slide");
        // ── 3. the core ──
        const r = await d.retryCarouselSlide(ctx.admin, ctx.userId, { id }, { source: "manual", deadlineMs: deadlineOf(ctx, d), extraParams: ctx.guard.stamp(), ownerIds: ownerSetOf(ctx) });
        if (!r.ok) {
          if (r.status === 428) throw new McpRefusal(NO_KEY_WORDS);
          if (r.status === 400 && r.error === RETRY_WORDS.noPrompt) throw new McpRefusal(`Not sent: ${r.error} (carousel_again with carousel_id ${c.id}.)`);
          throw new McpRefusal(r.status === 502 ? `Not sent: ${r.error} (the slide is failed again)` : `Not sent: ${r.error}`);
        }
        return {
          generation_id: r.generationId,
          carousel_id: c.id,
          slide: `${c.style}_${c.n}`,
          status: "running",
          job_ref: r.jobRef,
          usd: CAROUSEL_USD_PER_SLIDE,
          next: "Sent again (≈ 1–2 min). reconcile, then get_carousel(carousel_id).",
        };
      }),
  );

  server.registerTool(
    "get_carousel",
    {
      title: "Get a carousel",
      description:
        "Everything on one carousel: the photo, the character, the face picture used, the reading (shot, face full / partial / hidden, " +
        "use_ref = whether the face picture went along, what was kept), every slide (idx, style, n, its pose sentence, status: reading the photo | " +
        "queued | running | done | declined | failed, the slide's url when done, error, retried, settled_by), the cost so far (key_usd on the " +
        "owner's key — non-failed slides; reading_usd = the app's Gemini) and a one-line status (\"5 of 8 done · 1 declined · 2 in flight\"). " +
        "Status is as stored: call reconcile first for news.",
      inputSchema: CAROUSEL_SHAPES.get_carousel,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("get_carousel", async () => {
        const slides = await readCarouselRows(ctx, args.carousel_id);
        const faceId = slides[0].c.faceAssetId;
        let face: { id: string; url: string; name: string | null } | null = null;
        if (faceId) {
          const { data } = await ctx.admin.from("character_assets").select("id, url, name").eq("id", faceId).eq("user_id", ctx.userId).maybeSingle();
          if (data) face = data as { id: string; url: string; name: string | null };
        }
        return carouselDetail(slides, face);
      }),
  );

  server.registerTool(
    "list_carousels",
    {
      title: "List carousels",
      description:
        "The owner's carousels, newest first (Studio and Bulk alike), each grouped from its slide rows: carousel_id, created_at, character, " +
        "photo_url, plan, status (reading the photo | running | done | failed), line, slides {of, done, declined, failed, in_flight}, " +
        "slide_urls [{idx, name, url}] (the done slides' pictures), cost, and batch_id when it came from a Bulk batch. A slide the content filter " +
        `declined twice is listed in keeps_failing with the note "${KEEP_FAILING_WORDS}" — it is never sent again. get_carousel has the slides themselves.`,
      inputSchema: CAROUSEL_SHAPES.list_carousels,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("list_carousels", async () => {
        let q = ctx.admin
          .from("generations")
          .select(`${ROW_COLUMNS}, batch_id`)
          .eq("user_id", ctx.userId)
          .eq("mode", CAROUSEL_MODE)
          .is("archived_at", null);
        if (args.character_id) q = q.eq("character_id", args.character_id.toLowerCase());
        const { data, error } = await q.order("created_at", { ascending: false }).limit(1000);
        if (error) throw new Error(`generations read: ${error.message}`);
        const want = args.status ?? "all";
        const all = groupCarousels((data ?? []) as unknown as SlideRow[]).map(carouselSummary);
        const pick = all.filter((s) => want === "all" || (want === "running" ? s.status === "running" || s.status === "reading the photo" : s.status === want));
        const list = pick.slice(0, args.limit ?? 10);
        return { carousels: list, count: list.length, ...(pick.length > list.length ? { more: pick.length - list.length } : {}) };
      }),
  );

  server.registerTool(
    "create_carousel_batch",
    {
      title: "Create a carousels batch (Bulk)",
      description:
        `Bulk › Carousels: many photos × ONE character, each photo one carousel (${MAX_CAROUSEL_PHOTOS} photos at most). This creates the batch only — ` +
        "nothing is sent and nothing spent yet; run_carousel_batch sends the photos. The checks first (the plan, the character and its face picture, " +
        "every photo your own picture and each only once, the active key), then today's cap is checked for the WHOLE batch (photos × " +
        "(slides × $0.028 + $0.004)) before the batch is written. Answers batch_id, the photos and the planned cost. The owner sees the same batch in " +
        `the app (Bulk › the batches) and can watch / download it there. ${CAROUSEL_PRIMER}`,
      inputSchema: CAROUSEL_SHAPES.create_carousel_batch,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      paid("create_carousel_batch", async () => {
        if (!!args.photo_urls === !!args.photos) throw new McpRefusal("Not created: send photo_urls OR photos (one of the two).");
        const photos = args.photos ?? (args.photo_urls ?? []).map((url) => ({ url }));
        const plan = mustPlan(args);
        const list = photos.map((p) => ({ url: p.url.trim(), ...(("name" in p && p.name) ? { name: p.name } : {}) }));
        for (const [i, p] of list.entries()) {
          if (VIDEO_URL_RE.test(p.url)) throw new McpRefusal(`Not created: photo ${i + 1} is a video — carousels take pictures.`);
        }
        const est = estimateCarouselUsd(plan, list.length);
        // the reads that refuse in words before the guard (createCarouselBatch repeats them; no write before its last check)
        await characterAndFace(ctx, args.character_id, args.face_asset_id);
        await requireKey(ctx);
        // the guard: the whole batch against today's cap (no slot: nothing is in flight until run_carousel_batch)
        await ctx.guard.assertCanSpend(est, `carousels batch (${list.length} photos × ${planSlides(plan).length} slides)`);
        const r = await d.createCarouselBatch(ctx.admin, ctx.userId, {
          characterId: args.character_id.toLowerCase(),
          ...(args.face_asset_id ? { faceAssetId: args.face_asset_id.toLowerCase() } : {}),
          plan: { styles: plan.styles, perStyle: plan.perStyle, ...(plan.counts ? { counts: plan.counts } : {}) },
          photos: list,
        }, ownerSetOf(ctx));
        if (r.status === 428) throw new McpRefusal(noKeyWords(r.body.error));
        if (r.status !== 200) throw new McpRefusal(`Not created: ${String(r.body.error ?? "the batch was refused")}`);
        return {
          batch_id: r.body.batchId,
          total: r.body.total,
          photos: list.map((p, i) => ({ idx: i + 1, url: p.url, ...(p.name ? { name: p.name } : {}) })),
          plan: planSummary(plan),
          slides_per_photo: planSlides(plan).length,
          planned: carouselEstimate(plan, list.length),
          next: `Nothing sent yet. run_carousel_batch(batch_id) sends the photos a few at a time; call it again until nothing is left.`,
        };
      }),
  );

  server.registerTool(
    "run_carousel_batch",
    {
      title: "Run a carousels batch (Bulk)",
      description:
        "Send the unsent photos of a carousels batch, one by one (each = one carousel: the reading + sending its slides, ≈ 10–40 s), up to " +
        `max_photos (default: all of them). Up to ${RUN_SYNC_MAX_PHOTOS} photos are sent in this call and the answer says what was submitted, ` +
        "skipped (already sent), failed and how many are left; MORE than that answers at once {job_id (= the batch id), status \"sending\"} and " +
        "the photos are sent in the background while the request's time lasts (≈ 4 min) — follow with get_carousel_batch. Before EACH photo the " +
        "guard runs (slides × $0.028 + $0.004 against today's cap; the in-flight limit — each carousel is one job until its last slide settles: in " +
        "this call a full limit stops the run with its words, in the background the photo waits for a free slot). The app's Bulk monitor shows the same batch; if the owner " +
        "has it open, the app may send remaining photos too (each photo is only ever sent once). Follow with get_carousel_batch.",
      inputSchema: CAROUSEL_SHAPES.run_carousel_batch,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paid("run_carousel_batch", async () => {
        const deadline = deadlineOf(ctx, d);
        const batch = await readBatch(ctx, args.batch_id);
        if (batch.status === "cancelled") throw new McpRefusal("Not sent: this batch was cancelled.");
        const plan = readPlan(batch.params.plan) ?? DEFAULT_PLAN;
        const per = estimateCarouselUsd(plan);
        const what = `carousel (${planSlides(plan).length} slides)`;
        const due = (await readItems(ctx, batch.id)).filter((it) => !it.generation_id);
        if (!due.length) {
          return { batch_id: batch.id, submitted: [], left: 0, done: true, next: "Every photo was sent. get_carousel_batch(batch_id) shows how they are doing." };
        }
        await requireKey(ctx);
        const max = Math.min(args.max_photos ?? due.length, due.length);
        // each photo's row carries ITS claim: the stamp is taken when the core starts, right after that photo's guard
        const start: StartCarouselFn = (admin, userId, input) =>
          d.startCarousel(admin, userId, { ...input, extraParams: ctx.guard.stamp() }) as ReturnType<StartCarouselFn>;

        /** Send up to `n` of the due photos one by one (the guard before each). `waitForSlot`: a refused slot is waited for
         *  (SLOT_WAIT_MS) while time is left, instead of stopping — the background run. */
        const send = async (n: number, waitForSlot: boolean) => {
          const submitted: Obj[] = [];
          const skipped: Obj[] = [];
          const failed: Obj[] = [];
          let stopped: string | null = null;
          let tried = 0;
          for (const it of due) {
            if (tried >= n) break;
            if (deadline - d.now() < PHOTO_RESERVE_MS) {
              stopped = "This request's time is used up (each photo needs up to ≈ 2 min of it).";
              break;
            }
            let refused: string | null = null;
            for (;;) {
              try {
                await guard(ctx, per, what);
                refused = null;
                break;
              } catch (e) {
                if (!(e instanceof McpRefusal)) throw e;
                refused = e.message;
                if (!waitForSlot || !isSlotRefusal(refused) || deadline - d.now() < PHOTO_RESERVE_MS + SLOT_WAIT_MS) break;
                await (d.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms))))(SLOT_WAIT_MS);
              }
            }
            if (refused !== null) {
              if (!waitForSlot && !submitted.length && !skipped.length && !failed.length) throw new McpRefusal(refused);
              stopped = refused;
              break;
            }
            tried++;
            const r = await d.submitCarouselItem(ctx.admin, ctx.userId, { itemId: it.id }, { budgetMs: Math.max(0, deadline - d.now() - 10_000), start, ownerIds: ownerSetOf(ctx) });
            await releaseClaims(ctx.guard); // this photo's rows carry its claim (or it wrote none): the next photo is counted afresh
            const b = r.body;
            const name = typeof it.params?.name === "string" ? it.params.name : null;
            const who = { idx: it.idx + 1, ...(name ? { name } : {}), photo_url: it.source_url };
            if (r.status === 200 && typeof b.carouselId === "string") {
              submitted.push({ ...who, carousel_id: b.carouselId, slides: Array.isArray(b.generationIds) ? b.generationIds.length : null, usd: b.usd });
            } else if (r.status === 200) {
              skipped.push({ ...who, why: b.claimed ? "another request is sending it right now" : "already sent", ...(b.generationId ? { first_slide: b.generationId } : {}) });
            } else if (r.status === 428 || b.noKey) {
              stopped = noKeyWords(b.error);
              break;
            } else if (b.keyRefused || r.status === 409) {
              stopped = r.status === 409 ? "The batch was cancelled meanwhile." : String(b.error);
              break;
            } else {
              failed.push({ ...who, error: String(b.error ?? `HTTP ${r.status}`) });
            }
          }
          return { submitted, skipped, failed, stopped };
        };

        // E3: more than RUN_SYNC_MAX_PHOTOS → answer at once; the photos go in the background (progress: get_carousel_batch)
        if (max > RUN_SYNC_MAX_PHOTOS) {
          const work = async () => {
            try {
              const r = await send(max, true);
              if (r.stopped || r.failed.length) {
                console.warn(`mcp run_carousel_batch ${batch.id}: background run sent ${r.submitted.length}, failed ${r.failed.length}${r.stopped ? `, stopped: ${r.stopped}` : ""}`);
              }
            } catch (e) {
              console.error(`mcp run_carousel_batch ${batch.id}: background run failed: ${e instanceof Error ? e.message : String(e)}`);
            } finally {
              await releaseClaims(ctx.guard);
            }
          };
          (d.background ?? ((w: () => Promise<unknown>) => after(w)))(work);
          return {
            batch_id: batch.id,
            job_id: batch.id,
            status: "sending",
            sending: max,
            left: due.length,
            note:
              `${max} photos are being sent in the background, one at a time (each waits for a free job slot under this token's ` +
              "in-flight limit), while this request's time lasts (≈ 4 min).",
            next: `get_carousel_batch {"batch_id": "${batch.id}"} shows each photo as it goes; photos still "not sent" after ≈ 5 min → call run_carousel_batch again.`,
          };
        }

        const { submitted, skipped, failed, stopped } = await send(max, false);
        const left = (await readItems(ctx, batch.id)).filter((it) => !it.generation_id).length;
        return {
          batch_id: batch.id,
          submitted,
          ...(skipped.length ? { skipped } : {}),
          ...(failed.length ? { failed } : {}),
          ...(stopped ? { stopped } : {}),
          left,
          usd: { key_usd: r6(submitted.reduce((t, s) => t + pos(s.usd), 0)), reading_usd_est: r6(submitted.length * CAROUSEL_READ_USD) },
          next: left
            ? `${left} photo${left === 1 ? "" : "s"} not sent yet — call run_carousel_batch again to continue.`
            : "Every photo is sent. Slides take ≈ 1–2 min each, out of order: reconcile, then get_carousel_batch(batch_id).",
        };
      }),
  );

  server.registerTool(
    "get_carousel_batch",
    {
      title: "Get a carousels batch (Bulk)",
      description:
        "One carousels batch, per photo from its slide rows: state (not sent | reading the photo | running | done | failed), \"6 of 8 slides · " +
        "1 declined\", its carousel_id (get_carousel has the slides), slide_urls [{idx, name, url}] (the done slides' pictures), keeps_failing " +
        `(slides declined twice: "${KEEP_FAILING_WORDS}"), the error of a photo that could not be sent; the totals; the cost so far ` +
        "(key_usd on the owner's key, reading_usd the app's) + what the unsent photos would add. The zip (originals + slides) is downloaded in " +
        "the app: Bulk › this batch › Download · zip.",
      inputSchema: CAROUSEL_SHAPES.get_carousel_batch,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answer("get_carousel_batch", async () => {
        const batch = await readBatch(ctx, args.batch_id);
        const plan = readPlan(batch.params.plan) ?? DEFAULT_PLAN;
        const per = planSlides(plan).length;
        const [items, rows] = await Promise.all([readItems(ctx, batch.id), readBatchRows(ctx, batch.id)]);
        const photos = items.map((it) => batchPhotoView(it, rows, per));
        const count = (w: (p: Obj) => boolean) => photos.filter(w).length;
        const unsent = count((p) => String(p.state).startsWith("not sent"));
        const sum = (k: "key_usd" | "reading_usd") => r6(photos.reduce((t, p) => t + pos(isObj(p.cost) ? p.cost[k] : 0), 0));
        const slideSum = (k: string) => photos.reduce((t, p) => t + pos(isObj(p.slides) ? p.slides[k] : 0), 0);
        const planned = batch.status === "cancelled" ? 0 : r6(unsent * per * CAROUSEL_USD_PER_SLIDE);
        return {
          batch_id: batch.id,
          name: batch.name,
          status: batch.status,
          created_at: batch.created_at,
          character: { id: batch.params.characterId ?? null, name: batch.params.characterName ?? "" },
          face_asset_id: batch.params.faceAssetId ?? null,
          plan: planSummary(plan),
          slides_per_photo: per,
          photos,
          totals: {
            photos: items.length,
            done: count((p) => p.state === "done"),
            running: count((p) => p.state === "running" || p.state === "reading the photo"),
            failed: count((p) => p.state === "failed"),
            not_sent: unsent,
            slides_done: slideSum("done"),
            slides_declined: slideSum("declined"),
            slides_failed: slideSum("failed"),
            slides_in_flight: slideSum("in_flight"),
          },
          cost: { key_usd: sum("key_usd"), reading_usd: sum("reading_usd"), unsent_key_usd: planned, total_usd: r6(sum("key_usd") + sum("reading_usd")) },
          zip: "The zip (each original + its slides) is the app's: Bulk › this batch › Download · zip.",
          next: unsent && batch.status !== "cancelled" ? "run_carousel_batch(batch_id) sends the photos not sent yet." : "reconcile asks for news on running slides.",
        };
      }),
  );

  server.registerTool(
    "cancel_carousel_batch",
    {
      title: "Cancel a carousels batch (Bulk)",
      description:
        "The app's Cancel on a carousels batch: no further photo is sent (run_carousel_batch and the app's monitor both stop). Slides already sent " +
        "finish and are billed (they cannot be stopped). Only after the owner asked for it in the chat (confirm: true). Free; works even " +
        "while the agent is switched off.",
      inputSchema: CAROUSEL_SHAPES.cancel_carousel_batch,
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("cancel_carousel_batch", async () => {
        if (args.confirm !== true) throw new McpRefusal(CAROUSEL_CONFIRM_WORDS);
        const batch = await readBatch(ctx, args.batch_id);
        if (batch.status === "cancelled" || batch.status === "done") {
          return { batch_id: batch.id, status: batch.status, changed: false, note: `The batch is already ${batch.status}; nothing changed.` };
        }
        const { error } = await ctx.admin
          .from("bulk_batches")
          .update({ status: "cancelled" })
          .eq("id", batch.id)
          .eq("user_id", ctx.userId)
          .in("status", ["preparing", "running"]);
        if (error) throw new Error(`bulk_batches update: ${error.message}`);
        const [items, rows] = await Promise.all([readItems(ctx, batch.id), readBatchRows(ctx, batch.id)]);
        const inFlight = rows.filter((r) => r.status === "pending" || r.status === "processing").length;
        return {
          batch_id: batch.id,
          status: "cancelled",
          changed: true,
          not_sent: items.filter((it) => !it.generation_id).length,
          slides_in_flight: inFlight,
          note: inFlight
            ? `${inFlight} slide${inFlight === 1 ? " is" : "s are"} already sent: they finish and are billed. No further photo is sent.`
            : "No further photo is sent.",
        };
      }),
  );
}
