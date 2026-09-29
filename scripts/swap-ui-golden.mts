// Swap UI golden (Studio › Image, 2026-09-29; docs/SWAP_QWEN21.md "The one-click flow"): the pure
// parts the Image card, the gallery and the lightbox read — offline, no React, no network.
//   rowToJob on a swap row (GRADED images only, the seed from params.swap, 0×0), the fallbacks of
//   gradedSwapImages and the Realtime merge without params; swapOf; the ticks (tickState) across
//   every phase — lit counts at 0 / 40 / 80 of 80 steps and on 40-step runs; the price and time
//   estimates at 20 / 40 / 60 / 80 steps; the ETA / tooltip; the 3 s poll's merge; the header
//   filter and chip on a swap row (Subject 1 = character_id, else params.swap.characterName).
//   Ref-pick (2026-09-29): a picked version per role on a character with two body pictures —
//   refPickOf (= the hook's refPick / refUrl), refPickedOf (what the POST sends), buildSwapBody
//   (only the non-default ids), reusedRefPicks (= applyReuseSwap's restore), a stale id ignored.
//   Pending groups (uniform, 2026-09-29): batchCount on a ×2 row in every state (the optimistic card,
//   processing "sampling 2/3", done, failed; ×1 and a short done row = one tile) and batchPieces on a
//   pending ×2 row — whole at a row start, broken 1 + 1 at a row end, the same pieces as the row done
//   (no reflow when it finishes), the cursor after it.
//   Tint-everywhere (2026-09-29): the generation card outside the Studio (GenCard — the character page,
//   History) — the tint's stage off a database row (Wan: in flight = 3, done = 4; swap: writing prompt 0 ·
//   warming up 1 · queued 2 · sampling 3 · done 4) and where its colours are read (a swap's canvas, a
//   Wan row's clip, nothing on an old row).
//   LUT | no LUT (lut-toggle, 2026-09-29): rawSwapImages — the raw decodes paired 1:1 with the graded ones
//   (params.swapOutputs "raw"; else raw_<i>.png; else the URLs after params.swap.batch), [] when none or when
//   the counts differ; rowToJob's rawImages, the Realtime merge without params, the dedupe; rawShown (what
//   the lightbox shows for a pick with the switch on / off).
//   Cap3 + History groups (cap3-history, 2026-09-29 — Daniel: "make batch size max 3 — at ×4 the generation
//   exceeded 900 s and failed at sampling"): SWAP_LIMITS.batch 1–3; swapBatchRefusal's plain words;
//   buildSwapGraph refuses ×4 (and still builds ×3); startSwapJob answers a body with batch 4 with a 400 and
//   the plain reason BEFORE anything is read (a database that throws on any read is never touched), ×3
//   passes that check; the client clamps — SWAP_BATCHES ×1 ×2 ×3, toSwapBatch (4 → 3, junk → 1), a stored
//   draft with batch 4 loads as 3; the failed card's "try a smaller batch" (swapFailHint); the pages'
//   group count (pageBatchCount: a failed ×n row stays one tile) in the row flow; swapFrameOf.
//   Stuck-done (2026-09-29, prod — a ×2 group stayed "done · ≈ 0:00 left"): the events that reach one card
//   (the Realtime INSERT / UPDATE with and without params, the poll, its refetch, a stale select) in named
//   orders and in all 5040 orders of seven — a card its row settled never goes back into flight and ends done
//   with its 2 pictures and no progress; a card's own error is no settle (its row still lands); the dedupe;
//   the self-heal's schedule (swapHealDue: due after 6 s at "done" / pct 100, then every 6 s, ≤ 20 ids).
//   npm run swap:ui-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import type { SupabaseClient } from "@supabase/supabase-js";
import { SWAP_LIMITS, SwapGraphError, buildSwapGraph, swapBatchRefusal } from "@/lib/swapGraph";
import { startSwapJob } from "@/lib/swapStart";
import { pageBatchCount } from "@/components/studio/BatchGroup";
import { swapFrameOf } from "@/components/studio/useSwapStage";
import { dedupeJobs, gradedSwapImages, isSwapJob, isVideoJob, mergeRows, rawSwapImages, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { rawShown } from "@/components/studio/SwapCompare";
import { estSwapSeconds, estSwapUsd } from "@/lib/pricing";
import { SWAP_WRITING_PHASE, swapWritingProgress } from "@/lib/swapProgress";
import {
  characterNames,
  fmtEta,
  galleryOf,
  imagesOf,
  isActive,
  matchesVideoFilter,
  mergeSwapStatus,
  subjectsOf,
  swapEtaSeconds,
  swapFailHint,
  swapFailedAt,
  swapOf,
  swapProgressOf,
  swapTooltip,
  tickState,
  type StudioJob,
} from "@/components/studio/studioJobs";
import type { CharacterAsset, CharacterRole, CharacterWithAssets } from "@/lib/characters";
import { buildSwapBody, type SwapLaunch } from "@/components/studio/useStudioState";
// the self-heal helper is read off the module (stuck-done): this file then also runs — and fails those
// checks — against a tree without it (the failing run before the fix, opus5-changes/…/stuck-done)
import * as studioJobsModule from "@/components/studio/studioJobs";
import { batchCount } from "@/components/studio/SwapTile";
import { batchPieces } from "@/components/studio/VideoGallery";
import { genTintStage, tintSourceOf } from "@/components/studio/GenCard";
import {
  SWAP_BATCHES,
  readDraft,
  refAssetsOf,
  refPickOf,
  refPickedOf,
  restoreRefPicks,
  reusedRefPicks,
  toRefAssets,
  toSwapBatch,
  type SwapRefPicks,
} from "@/components/studio/useSwapImage";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
  } else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
function checkNear(name: string, got: number, want: number) {
  if (near(got, want)) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${got}\n  want ${want}`);
  }
}

// ── the fixture: a completed one-click swap, batch 2, clothing + one extra ────────────────
const S = "https://storage.realstagram.ai";
const USER = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
const CHAR = "0b7c6a9e-1111-4222-8333-444455556666";
const ID = "5d0f5c2a-aaaa-4bbb-8ccc-dddd00001111";
const PREFIX = `${S}/characters/${USER}/${CHAR}/swaps/${ID}`;
const swapParams = {
  swap: {
    canvasUrl: `${S}/uploads/${USER}/canvas.webp`,
    refs: {
      head: `${S}/characters/${USER}/${CHAR}/refs/head.png`,
      body: `${S}/characters/${USER}/${CHAR}/refs/body.png`,
      expressions: `${S}/characters/${USER}/${CHAR}/refs/expr.png`,
      clothing: `${S}/wardrobe/${USER}/outfit/dress.jpeg`,
      extras: [`${S}/uploads/${USER}/bag.png`],
    },
    seed: 23,
    batch: 2,
    steps: 80,
    lutStrength: 0.3,
    outfitId: "77777777-8888-4999-8aaa-bbbbccccdddd",
    task: "soft smile, she is looking down",
    characterName: "Aria",
  },
  promptMeta: { geminiOutput: "head_swap: …", usd: 0.0102, model: "google/gemini-3.8-flash" },
  creditCost: 0,
  swapOutputs: [
    { node: "683", prefix: "output", url: `${PREFIX}/output_0.png` },
    { node: "683", prefix: "output", url: `${PREFIX}/output_1.png` },
    { node: "461", prefix: "raw", url: `${PREFIX}/raw_0.png` },
    { node: "461", prefix: "raw", url: `${PREFIX}/raw_1.png` },
  ],
  gpuSeconds: 301.2,
  settledBy: "webhook",
  settledAt: "2026-09-29T10:03:00.000Z",
};
const allUrls = [`${PREFIX}/output_0.png`, `${PREFIX}/output_1.png`, `${PREFIX}/raw_0.png`, `${PREFIX}/raw_1.png`];
const row: GenRow = {
  id: ID,
  provider_job_id: "ep123:job-abc",
  status: "completed",
  prompt: "Candid iPhone photo … head_swap: …",
  mode: "swap",
  model: "qwen21-bfs",
  params: swapParams,
  image_urls: allUrls,
  error: null,
  created_at: "2026-09-29T10:00:00.000Z",
  completed_at: "2026-09-29T10:03:00.000Z",
  character_id: CHAR,
};

// ── rowToJob ─────────────────────────────────────────────────────────────────────────────
const job = rowToJob(row);
check("rowToJob: graded images only", job.images, [`${PREFIX}/output_0.png`, `${PREFIX}/output_1.png`]);
check("rowToJob: seed from params.swap", job.seed, 23);
check("rowToJob: 0×0 (the tile is 9:16)", [job.width, job.height], [0, 0]);
check("rowToJob: done, swap, character", [job.status, job.mode, job.characterId], ["done", "swap", CHAR]);
check("rowToJob: params kept whole", job.params === swapParams, true);
check("isSwapJob / isVideoJob", [isSwapJob(job), isVideoJob(job)], [true, false]);
// fallbacks: no swapOutputs → the output_<i>.png names; no names → the first params.swap.batch
check(
  "gradedSwapImages: by file name",
  gradedSwapImages(allUrls, { swap: { batch: 2 } }),
  [`${PREFIX}/output_0.png`, `${PREFIX}/output_1.png`],
);
check("gradedSwapImages: first batch", gradedSwapImages([`${S}/a.png`, `${S}/b.png`, `${S}/c.png`, `${S}/d.png`], { swap: { batch: 2 } }), [
  `${S}/a.png`,
  `${S}/b.png`,
]);
// a Realtime UPDATE without params (TOASTed jsonb): the card's params pick the graded ones
const pendingRow: GenRow = {
  ...row,
  status: "processing",
  image_urls: null,
  completed_at: null,
  params: { swap: swapParams.swap, creditCost: 0 }, // in flight: no swapOutputs yet
};
const merged = mergeRows([rowToJob(pendingRow)], [{ ...row, params: null, image_urls: [`${S}/x/a.png`, `${S}/x/b.png`, `${S}/x/c.png`, `${S}/x/d.png`] }]);
check("mergeRows: UPDATE without params keeps the graded pick", merged[0].images, [`${S}/x/a.png`, `${S}/x/b.png`]);
check("mergeRows: one card", merged.length, 1);
// a video row stays a video row
const video = rowToJob({ ...row, id: "v1", mode: "video", params: { seed: 5, width: 480, height: 854 }, image_urls: [`${S}/v.mp4`] });
check("rowToJob: a video row unchanged", [video.seed, video.width, video.height, video.images], [5, 480, 854, [`${S}/v.mp4`]]);

// ── the raw decodes (lut-toggle): paired 1:1 with the graded ones, [] when they don't pair up ──
const RAW = [`${PREFIX}/raw_0.png`, `${PREFIX}/raw_1.png`];
check("rawSwapImages: params.swapOutputs 'raw', in order", rawSwapImages(allUrls, swapParams), RAW);
check("rowToJob: rawImages beside the graded images", [job.images, job.rawImages], [[`${PREFIX}/output_0.png`, `${PREFIX}/output_1.png`], RAW]);
check("rawSwapImages: no swapOutputs → the raw_<i>.png names", rawSwapImages(allUrls, { swap: { batch: 2 } }), RAW);
check("rawSwapImages: no swapOutputs, the names only (no batch)", rawSwapImages(allUrls, null), RAW);
check(
  "rawSwapImages: no names → the URLs after params.swap.batch (graded first)",
  rawSwapImages([`${S}/a.png`, `${S}/b.png`, `${S}/c.png`, `${S}/d.png`], { swap: { batch: 2 } }),
  [`${S}/c.png`, `${S}/d.png`],
);
check("rawSwapImages: no names, no batch → none (every URL is graded)", rawSwapImages([`${S}/a.png`, `${S}/b.png`], {}), []);
check("rawSwapImages: graded only (batch 2, 2 URLs) → none", rawSwapImages([`${S}/a.png`, `${S}/b.png`], { swap: { batch: 2 } }), []);
check(
  "rawSwapImages: mismatched — swapOutputs 2 graded + 1 raw → none",
  rawSwapImages(allUrls.slice(0, 3), { ...swapParams, swapOutputs: swapParams.swapOutputs.slice(0, 3) }),
  [],
);
check("rawSwapImages: mismatched — 2 output_ names + 1 raw_ name → none", rawSwapImages(allUrls.slice(0, 3), { swap: { batch: 2 } }), []);
check(
  "rawSwapImages: mismatched — batch 2, 3 unnamed URLs → none",
  rawSwapImages([`${S}/a.png`, `${S}/b.png`, `${S}/c.png`], { swap: { batch: 2 } }),
  [],
);
check("rawSwapImages: no URLs → none", [rawSwapImages(null, swapParams.swap), rawSwapImages([], {})], [[], []]);
check("rowToJob: a row in flight / a video row → no rawImages", ["rawImages" in rowToJob(pendingRow), "rawImages" in video], [false, false]);
// the Realtime UPDATE without params: the card's params pick the raw ones too (after the batch)
check("mergeRows: UPDATE without params keeps the raw pick", merged[0].rawImages, [`${S}/x/c.png`, `${S}/x/d.png`]);
// one card from an optimistic card + its done row (either order): the raws come with the done row's images
const optimistic: Job = { ...rowToJob(pendingRow), id: "local-card", status: "submitting" };
const d1 = dedupeJobs([optimistic, job]);
const d2 = dedupeJobs([job, optimistic]);
check(
  "dedupeJobs: the card + its done row → one card with the images and their raws (either order)",
  [d1.length, d1[0].id, d1[0].images?.length, d1[0].rawImages, d2.length, d2[0].rawImages],
  [1, "local-card", 2, RAW, 1, RAW],
);
// what the lightbox shows (rawShown): "" = the graded file
check(
  "rawShown: LUT on · off on output 1 / 2 · off on the original · off without raws · off past the end",
  [rawShown(RAW, 1, true), rawShown(RAW, 1, false), rawShown(RAW, 2, false), rawShown(RAW, 0, false), rawShown([], 1, false), rawShown(undefined, 1, false), rawShown(RAW, 3, false)],
  ["", RAW[0], RAW[1], "", "", "", ""],
);
check("galleryOf / imagesOf", [galleryOf([job, video]).length, imagesOf([job, video]).length], [2, 1]);

// ── swapOf ───────────────────────────────────────────────────────────────────────────────
check("swapOf: the fixture", swapOf(job), {
  task: "soft smile, she is looking down",
  canvasUrl: `${S}/uploads/${USER}/canvas.webp`,
  steps: 80,
  batch: 2,
  seed: 23,
  seedRandom: false,
  refs: swapParams.swap.refs,
  lutStrength: 0.3,
  outfitId: "77777777-8888-4999-8aaa-bbbbccccdddd",
  characterName: "Aria",
});
check("swapOf: a video row", swapOf(video), null);

// ── tickState ────────────────────────────────────────────────────────────────────────────
const P = (phase: string, done = 0, total = 80) => ({ phase, steps_done: done, steps_total: total });
check("ticks: queued (nothing heard)", tickState(null), { lit: 0, mode: "dim" });
check("ticks: writing prompt", tickState(swapWritingProgress(80)), { lit: 0, mode: "sweep-fast" });
check("ticks: loading", tickState(P("loading")), { lit: 0, mode: "sweep-slow" });
check("ticks: encoding", tickState(P("encoding")), { lit: 0, mode: "sweep-slow" });
check("ticks: extracting LUT", tickState(P("extracting LUT")), { lit: 0, mode: "sweep-slow" });
check("ticks: sampling 0/80", tickState(P("sampling", 0, 80)), { lit: 0, mode: "steps" });
check("ticks: sampling 1/80", tickState(P("sampling", 1, 80)), { lit: 0, mode: "steps" });
check("ticks: sampling 2/80", tickState(P("sampling", 2, 80)), { lit: 1, mode: "steps" });
check("ticks: sampling 40/80", tickState(P("sampling", 40, 80)), { lit: 20, mode: "steps" });
check("ticks: sampling 79/80", tickState(P("sampling", 79, 80)), { lit: 39, mode: "steps" });
check("ticks: sampling 80/80", tickState(P("sampling", 80, 80)), { lit: 40, mode: "steps" });
check("ticks: 40-step run 1/40", tickState(P("sampling", 1, 40)), { lit: 1, mode: "steps" });
check("ticks: 40-step run 20/40", tickState(P("sampling", 20, 40)), { lit: 20, mode: "steps" });
check("ticks: 40-step run 40/40", tickState(P("sampling", 40, 40)), { lit: 40, mode: "steps" });
check("ticks: 20 ticks, 40/80", tickState(P("sampling", 40, 80), 20), { lit: 10, mode: "steps" });
check("ticks: steps_total 0", tickState(P("sampling", 5, 0)), { lit: 0, mode: "steps" });
check("ticks: decoding", tickState(P("decoding", 80)), { lit: 40, mode: "all-breathing" });
check("ticks: grading", tickState(P("grading", 80)), { lit: 40, mode: "all-breathing" });
check("ticks: saving", tickState(P("saving", 80)), { lit: 40, mode: "all-breathing" });
check("ticks: done", tickState(P("done", 80)), { lit: 40, mode: "done" });
check("ticks: an unknown phase (still working)", tickState(P("warming")), { lit: 0, mode: "sweep-slow" });

// ── the estimates ────────────────────────────────────────────────────────────────────────
check("estSwapSeconds 20/40/60/80 ×1", [20, 40, 60, 80].map((s) => estSwapSeconds(s, 1)), [35, 60, 85, 110]);
check("estSwapSeconds 80 ×2 (about 3:40)", [estSwapSeconds(80, 2), fmtEta(estSwapSeconds(80, 2))], [220, "3:40"]);
checkNear("estSwapUsd 20", estSwapUsd(20, 1), 0.032);
checkNear("estSwapUsd 40", estSwapUsd(40, 1), 0.043);
checkNear("estSwapUsd 60", estSwapUsd(60, 1), 0.054);
checkNear("estSwapUsd 80", estSwapUsd(80, 1), 0.064);
checkNear("estSwapUsd 50 (interpolated)", estSwapUsd(50, 1), 0.0485);
checkNear("estSwapUsd 80 ×3", estSwapUsd(80, 3), 0.192);
checkNear("estSwapUsd clamps 10 → 20", estSwapUsd(10, 1), 0.032);
checkNear("estSwapUsd clamps 120 → 80", estSwapUsd(120, 1), 0.064);

// ── ETA + tooltip (a running card) ───────────────────────────────────────────────────────
const T0 = Date.parse("2026-09-29T10:00:00.000Z");
const running = (progress: unknown, batch = 1): Job => ({
  ...rowToJob({ ...row, status: "processing", image_urls: null, completed_at: null }),
  startedAt: T0,
  params: { ...swapParams, swap: { ...swapParams.swap, batch }, progress },
});
const sampling = { phase: "sampling", stage: 2, stages: 3, step: 13, stage_steps: 42, steps_done: 41, steps_total: 80, pct: 51, elapsed: 70 };
check("eta: sampling 41/80 ×1", swapEtaSeconds(running(sampling), T0 + 80_000), 53);
check("tooltip: sampling", swapTooltip(running(sampling), T0 + 80_000), "sampling 2/3 · step 41/80 · ≈ 0:53 left");
check("eta: queued ×2 = the whole run", swapEtaSeconds(running(undefined, 2), T0), 220);
check("tooltip: queued", swapTooltip(running(undefined), T0), "queued · ≈ 1:50 left");
check("eta: writing prompt, 5 s in", swapEtaSeconds(running(swapWritingProgress(80)), T0 + 5_000), 125);
check("tooltip: writing prompt", swapTooltip(running(swapWritingProgress(80)), T0 + 5_000), "writing prompt · ≈ 2:05 left");
check("eta: grading", swapEtaSeconds(running({ ...sampling, phase: "grading", stage: null, steps_done: 80 }), T0), 4);
check("eta: a finished row", swapEtaSeconds(job), null);
check("swapProgressOf: the writing phase", swapProgressOf(running(swapWritingProgress(60)))?.phase, SWAP_WRITING_PHASE);

// ── the 3 s poll's merge ─────────────────────────────────────────────────────────────────
const card: StudioJob = { ...running(swapWritingProgress(80)), status: "submitting", stage: "sending" };
const other = video;
const m1 = mergeSwapStatus([card, other], [{ id: ID, status: "processing", progress: sampling }]);
const c1 = m1.jobs[0] as StudioJob;
check("poll: progress replaced", c1.params?.progress, sampling);
check("poll: stage ends, lastPhase kept", [c1.stage, c1.lastPhase, c1.status], [undefined, "sampling", "submitting"]);
check("poll: other jobs untouched", m1.jobs[1] === other, true);
const m2 = mergeSwapStatus([c1], [{ id: ID, status: "pending" }]);
check("poll: no progress → none (queued)", [m2.jobs[0].params?.progress, (m2.jobs[0] as StudioJob).lastPhase], [undefined, "sampling"]);
const m3 = mergeSwapStatus(m2.jobs, [{ id: ID, status: "pending" }]);
check("poll: nothing new → the same list", m3.jobs === m2.jobs, true);
const m4 = mergeSwapStatus([c1], [{ id: ID, status: "failed", error: "RunPod job FAILED" }]);
check("poll: failed → the error tile, settled", [m4.jobs[0].status, m4.jobs[0].error, m4.settled], ["error", "RunPod job FAILED", [ID]]);
check("poll: failed at", swapFailedAt(m4.jobs[0]), "sampling");
const m5 = mergeSwapStatus([c1], [{ id: ID, status: "completed" }]);
check("poll: completed → refetch, card unchanged", [m5.jobs[0] === c1, m5.settled], [true, [ID]]);
check(
  "failed at: writing prompt (no prompt written, no phase seen)",
  swapFailedAt({ ...job, status: "error", prompt: "" }),
  SWAP_WRITING_PHASE,
);

// ── pending groups: a ×n swap row is n joined cards from the moment its card exists ─────────
const x2Sampling = running(sampling, 2); // processing, "sampling 2/3 · step 41/80", batch 2
const x2Card: StudioJob = { ...running(undefined, 2), id: "c-x2", status: "submitting", stage: "sending" }; // the optimistic card
check("batchCount: ×2 optimistic card = 2", batchCount(x2Card), 2);
check("batchCount: ×2 processing (sampling 2/3) = 2", batchCount(x2Sampling), 2);
check("batchCount: ×2 done with 2 pictures = 2", batchCount(job), 2);
check("batchCount: ×2 failed = 2 (the red card + a plain one)", batchCount({ ...x2Sampling, status: "error" }), 2);
check("batchCount: ×1 processing / a video = 0 (one tile)", [batchCount(running(sampling, 1)), batchCount(video)], [0, 0]);
check("batchCount: done with 1 picture of 2 = 0 (one tile)", batchCount({ ...job, images: [`${PREFIX}/output_0.png`] }), 0);
check("batchCount: an absurd batch is capped at 8", batchCount(running(sampling, 40)), 8);
const vid = (k: number): Job => ({ ...video, id: `v${k}` });
const pend = { ...x2Sampling, id: "x2" };
const doneX2 = { ...job, id: "x2" };
check("batchPieces: pending ×2 first in the grid → [2]", [...batchPieces([pend, vid(1)], 7).entries()], [["x2", [2]]]);
check("batchPieces: pending ×2 after 6 videos → [1, 1] (row end, next row start)", batchPieces([...[1, 2, 3, 4, 5, 6].map(vid), pend], 7).get("x2"), [1, 1]);
check("batchPieces: pending ×2 after 5 videos → [2] (fits the row)", batchPieces([...[1, 2, 3, 4, 5].map(vid), pend], 7).get("x2"), [2]);
const flowPending = [...[1, 2, 3, 4, 5, 6].map(vid), pend, { ...job, id: "d2" }, vid(7)];
const flowDone = [...[1, 2, 3, 4, 5, 6].map(vid), doneX2, { ...job, id: "d2" }, vid(7)];
check(
  "batchPieces: the pending ×2 takes the pieces it will have done (no reflow on done)",
  [...batchPieces(flowPending, 7).entries()],
  [...batchPieces(flowDone, 7).entries()],
);
check("batchPieces: the next batch follows at row 2, columns 2–3", batchPieces(flowPending, 7).get("d2"), [2]);
check("batchPieces: the optimistic ×2 card on the phone's 3 columns after 2 videos → [1, 1]", batchPieces([vid(1), vid(2), x2Card], 3).get("c-x2"), [1, 1]);

// ── the generation card outside the Studio (tint-everywhere, GenCard): a database row's stage + source ──
const CLIP = `${S}/uploads/${USER}/clip.mp4`;
const wanRow = (status: string): GenRow => ({
  ...row,
  id: "w1",
  mode: "video",
  status,
  image_urls: status === "completed" ? [`${S}/v.mp4`] : null,
  params: { wan: true, job: { clip: { url: CLIP, name: "IMG_3649" } }, settings: { duration: 9 } },
});
check(
  "genTintStage: a Wan row in flight (pending · processing → generating) = 3, done = 4 (loading)",
  ["pending", "processing", "completed"].map((st) => genTintStage(rowToJob(wanRow(st)))),
  [3, 3, 4],
);
check(
  "genTintStage: a swap row — writing prompt 0 · warming up 1 · queued 2 · sampling 3 · done 4",
  [running(swapWritingProgress(80)), running({ ...sampling, phase: "loading" }), running(undefined), running(sampling), job].map(genTintStage),
  [0, 1, 2, 3, 4],
);
check("tintSourceOf: a Wan row → its clip's first frame", tintSourceOf(rowToJob(wanRow("processing"))), { src: CLIP, still: false });
check("tintSourceOf: a swap row → its canvas photo", tintSourceOf(running(sampling)), { src: swapParams.swap.canvasUrl, still: true });
check("tintSourceOf: an old row → nothing (the neutral tones)", tintSourceOf(rowToJob({ ...row, mode: "image", params: { seed: 1 } })), { src: "", still: false });

// ── the header filter and the chip on swap rows ──────────────────────────────────────────
const aria = { id: CHAR, name: "Aria", avatar_url: `${S}/characters/${USER}/${CHAR}/avatar.png`, assets: { face: [], body: [], expressions: [] } } as unknown as CharacterWithAssets;
check("subjectsOf: Subject 1 = character_id", subjectsOf(job, [aria]), [{ name: "Aria", face: aria.avatar_url, named: true }]);
const orphan = { ...job, characterId: null };
check("subjectsOf: a deleted character keeps its name + head", subjectsOf(orphan, []), [
  { name: "Aria", face: swapParams.swap.refs.head, named: true },
]);
check("characterNames sees swap rows", characterNames([job, video], [aria]), ["Aria"]);
check("matchesVideoFilter: character", matchesVideoFilter(job, { kind: "character", name: "aria" }, [aria]), true);
check("matchesVideoFilter: failed", matchesVideoFilter(job, { kind: "failed" }, [aria]), false);

// ── ref-pick: a version per role for Image runs (the ★ defaults stay Wan's) ─────────────────
const ELENA = "e1e1e1e1-0000-4000-8000-000000000001";
const asset = (id: string, role: CharacterRole, file: string, is_default: boolean, sort: number): CharacterAsset => ({
  id,
  character_id: ELENA,
  role,
  url: `${S}/characters/${USER}/${ELENA}/refs/${file}`,
  name: null,
  width: null,
  height: null,
  is_default,
  sort,
  created_at: `2026-09-2${sort}T10:00:00.000Z`,
});
const F1 = asset("f0000000-0000-4000-8000-000000000001", "face", "face.png", true, 0);
const B1 = asset("b0000000-0000-4000-8000-000000000001", "body", "body-1.png", true, 0);
const B2 = asset("b0000000-0000-4000-8000-000000000002", "body", "body-2.png", false, 1);
const E1 = asset("e0000000-0000-4000-8000-000000000001", "expressions", "expr.png", true, 0);
const elena = {
  id: ELENA,
  name: "Elena/Valentine",
  gender: "woman",
  avatar_url: null,
  assets: { face: [F1], body: [B1, B2], expressions: [E1] },
  default_outfit: null,
} as unknown as CharacterWithAssets;
const STALE = "b0000000-0000-4000-8000-00000000dead";
const none: SwapRefPicks = {};
const pickB2: SwapRefPicks = { [ELENA]: { body: B2.id } };
const url = (c: CharacterWithAssets, picks: SwapRefPicks, role: CharacterRole) => refPickOf(c, picks, role)?.url ?? "";

check("refPick: no pick = the ★ defaults", (["face", "body", "expressions"] as const).map((r) => refPickOf(elena, none, r)?.id), [F1.id, B1.id, E1.id]);
check("refPick: body 2 picked", [refPickOf(elena, pickB2, "body")?.id, refPickOf(elena, pickB2, "face")?.id], [B2.id, F1.id]);
check("refUrl: body 2 picked", [url(elena, pickB2, "body"), url(elena, pickB2, "expressions")], [B2.url, E1.url]);
check("refPick: another character's pick does not apply", refPickOf(elena, { [CHAR]: { body: B2.id } }, "body")?.id, B1.id);
check("refPick: a stale id is ignored (the ★ default)", refPickOf(elena, { [ELENA]: { body: STALE } }, "body")?.id, B1.id);
check("refPick: an id of another role is ignored", refPickOf(elena, { [ELENA]: { face: B2.id } }, "face")?.id, F1.id);
check("refPick: no character", refPickOf(null, pickB2, "body"), null);
check("refPicked: only the non-default", refPickedOf(elena, { [ELENA]: { body: B2.id, face: F1.id } }), { body: B2.id });
check("refPicked: a stale id is not sent", refPickedOf(elena, { [ELENA]: { body: STALE } }), {});
check("refPicked: none", refPickedOf(elena, none), {});
// the default moves on the character page: a pick of the old default is now a real pick, and the
// new default is no pick
const moved = { ...elena, assets: { ...elena.assets, body: [{ ...B1, is_default: false }, { ...B2, is_default: true }] } } as CharacterWithAssets;
check("refPicked: the ★ moved to body 2 → picking body 1 is sent", [refPickedOf(moved, { [ELENA]: { body: B1.id } }), refPickedOf(moved, pickB2)], [{ body: B1.id }, {}]);

// the POST body: only the non-default ids; none → no refAssets key at all
const launch = (picks: SwapRefPicks): SwapLaunch => ({
  characterId: ELENA,
  characterName: "Elena/Valentine",
  canvasUrl: `${S}/uploads/${USER}/canvas.webp`,
  task: "",
  outfitId: null,
  extraUrls: [],
  seed: null,
  batch: 1,
  steps: 80,
  refs: { head: url(elena, picks, "face"), body: url(elena, picks, "body"), expressions: url(elena, picks, "expressions") },
  refAssets: refPickedOf(elena, picks),
  refAssetIds: { face: F1.id, body: refPickOf(elena, picks, "body")!.id, expressions: E1.id },
});
const POST_ID = "c0000000-0000-4000-8000-000000000001";
check("POST body: body 2 picked → refAssets {body} only", buildSwapBody(POST_ID, launch(pickB2)).refAssets, { body: B2.id });
check("POST body: no pick → no refAssets", "refAssets" in buildSwapBody(POST_ID, launch(none)), false);
check("POST body: a stale pick → no refAssets", "refAssets" in buildSwapBody(POST_ID, launch({ [ELENA]: { body: STALE } })), false);
check("snapshot refs: the picked body's URL", launch(pickB2).refs.body, B2.url);

// Reuse ("Run again"): params.swap.refAssets (always all three on a row) → the character's picks
const ranRow = (refAssets: unknown, body = B2.url) => ({
  id: ID,
  character_id: ELENA,
  params: { swap: { ...swapParams.swap, characterName: "Elena/Valentine", refs: { head: F1.url, body, expressions: E1.url }, ...(refAssets ? { refAssets } : {}) } },
});
check("reuse: body 2 restored, defaults are no pick", reusedRefPicks(none, [elena], ranRow({ face: F1.id, body: B2.id, expressions: E1.id })), pickB2);
check("reuse: the row ran the defaults → the pick is cleared", reusedRefPicks(pickB2, [elena], ranRow({ face: F1.id, body: B1.id, expressions: E1.id }, B1.url)), {});
check("reuse: a stale id is dropped (the ★ default)", reusedRefPicks(none, [elena], ranRow({ face: F1.id, body: STALE, expressions: E1.id }, `${S}/gone.png`)), {});
check("reuse: other characters' picks stay", reusedRefPicks({ [CHAR]: { body: B2.id } }, [elena], ranRow({ body: B2.id })), { [CHAR]: { body: B2.id }, [ELENA]: { body: B2.id } });
check("reuse: a row without refAssets matches by URL", reusedRefPicks(none, [elena], ranRow(null, B2.url)), pickB2);
check("reuse: character not loaded → the ids kept as they are", reusedRefPicks(none, [], ranRow({ body: B2.id })), { [ELENA]: { body: B2.id } });
check("reuse: not a swap → unchanged", reusedRefPicks(pickB2, [elena], { character_id: ELENA, params: { seed: 1 } }) === pickB2, true);
check("restoreRefPicks: stale + default + picked", restoreRefPicks(elena, { face: STALE, body: B2.id, expressions: E1.id }), { body: B2.id });
check("refAssetsOf: a row's params", refAssetsOf(ranRow({ face: F1.id, body: B2.id, expressions: E1.id }).params), { face: F1.id, body: B2.id, expressions: E1.id });
check("toRefAssets: junk dropped", toRefAssets({ body: "not-an-id", face: F1.id.toUpperCase(), head: B2.id, expressions: 7 }), { face: F1.id });

// ── cap3 (2026-09-29): batch 1–3 — the server refuses ×4 with the plain reason, the client clamps ──
const CAP_MSG = "Batch takes 1 to 3 images — ×4 runs past the worker's 900 s limit and fails.";
check("SWAP_LIMITS.batch = 1–3", SWAP_LIMITS.batch, { min: 1, max: 3 });
check("swapBatchRefusal: 1 · 2 · 3 = fine", [1, 2, 3].map(swapBatchRefusal), [null, null, null]);
check("swapBatchRefusal: 4 = the plain reason", swapBatchRefusal(4), CAP_MSG);
check(
  "swapBatchRefusal: 0 · 2.5 · \"2\" · null = a whole number 1–3",
  [0, 2.5, "2", null].map(swapBatchRefusal),
  Array(4).fill("Batch must be a whole number from 1 to 3."),
);
const graphIn = {
  canvasUrl: `${S}/uploads/${USER}/canvas.webp`,
  headUrl: `${S}/h.png`,
  bodyUrl: `${S}/b.png`,
  expressionsUrl: `${S}/e.png`,
  prompt: "head_swap: golden",
  seed: 1,
};
const graphErr = (batch: number): string => {
  try {
    buildSwapGraph({ ...graphIn, batch });
    return "built";
  } catch (e) {
    return e instanceof SwapGraphError ? e.message : `other: ${String(e)}`;
  }
};
check("buildSwapGraph: ×4 refused (the backstop)", graphErr(4), "batch must be a whole number from 1 to 3");
check("buildSwapGraph: ×3 builds, batch_size 3", (buildSwapGraph({ ...graphIn, batch: 3 })["613"] as { inputs: { batch_size: number } }).inputs.batch_size, 3);
// startSwapJob — a database that throws on any read: the ×4 refusal comes before the first one
const ENV_STUBS = { RUNPOD_API_KEY: "golden-stub", RUNPOD_SWAP_ENDPOINT: "goldenstub" } as const;
const envWas = Object.fromEntries(Object.keys(ENV_STUBS).map((k) => [k, process.env[k]]));
Object.assign(process.env, ENV_STUBS);
const touched: string[] = [];
const noDb = {
  from: (t: string) => {
    touched.push(t);
    throw new Error("golden: no database");
  },
} as unknown as SupabaseClient;
const startWith = (batch: number) =>
  startSwapJob(noDb, USER, { characterId: CHAR, canvasUrl: `${S}/uploads/${USER}/canvas.webp`, prompt: "head_swap: golden", batch });
check("startSwapJob: batch 4 → 400 with the plain reason", await startWith(4), { ok: false, status: 400, error: CAP_MSG });
check("startSwapJob: batch 4 → nothing read", touched, []);
check("startSwapJob: batch 0 → 400 (a whole number 1–3), nothing read", [await startWith(0), touched], [{ ok: false, status: 400, error: "Batch must be a whole number from 1 to 3." }, []]);
const x3 = await startWith(3);
check("startSwapJob: batch 3 passes the batch check (goes on to read the character)", [x3.ok, !x3.ok && x3.status, touched.length > 0], [false, 500, true]);
for (const [k, v] of Object.entries(envWas)) {
  if (v === undefined) delete process.env[k];
  else process.env[k] = v;
}
// the client
check("SWAP_BATCHES = ×1 ×2 ×3", SWAP_BATCHES, [1, 2, 3]);
check("toSwapBatch: 1 · 2 · 3 kept, 4 · 8 → 3, 0 · −2 → 1, 2.4 → 2", [1, 2, 3, 4, 8, 0, -2, 2.4].map(toSwapBatch), [1, 2, 3, 3, 3, 1, 1, 2]);
check("toSwapBatch: junk → 1", ["3", null, undefined, Number.NaN, Infinity].map(toSwapBatch), [1, 1, 1, 1, 1]);
const store: Record<string, string> = {};
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) };
const draftWith = (batch: unknown) => {
  store["rs.image.draft"] = JSON.stringify({ version: 1, task: "soft smile", steps: 60, batch, seed: null });
  return readDraft()?.batch;
};
check("draft: a stored ×4 loads as ×3; ×2 stays; junk → ×1", [draftWith(4), draftWith(2), draftWith("x")], [3, 2, 1]);
delete (globalThis as { localStorage?: unknown }).localStorage;
// the failed card's second line
const EXCEEDED = "RunPod job FAILED: execution exceeded 900 s (sampling)";
check("swapFailHint: past the worker's 900 s → try a smaller batch", swapFailHint(EXCEEDED), "try a smaller batch");
check("swapFailHint: any other reason / none → nothing", [swapFailHint("RunPod job FAILED"), swapFailHint(undefined), swapFailHint("")], [undefined, undefined, undefined]);

// ── History / the character page (cap3-history): the same group, a failed ×n row one tile ──
check("pageBatchCount: ×2 done = 2 · ×2 working = 2 · ×2 failed = 0 · a video = 0", [
  pageBatchCount(job),
  pageBatchCount(x2Sampling),
  pageBatchCount({ ...x2Sampling, status: "error" }),
  pageBatchCount(video),
], [2, 2, 0, 0]);
check(
  "batchPieces (pages): a failed ×2 takes one column, the next ×2 fits the row's end",
  [...batchPieces([...[1, 2, 3, 4].map(vid), { ...x2Sampling, id: "f2", status: "error" }, { ...job, id: "d2" }], 7, pageBatchCount).entries()],
  [["d2", [2]]],
);
check(
  "batchPieces (pages): History's 7-up day, a ×2 after 6 rows → [1, 1]",
  batchPieces([...[1, 2, 3, 4, 5, 6].map(vid), { ...job, id: "d2" }], 7, pageBatchCount).get("d2"),
  [1, 1],
);
check("swapFrameOf: a done ×2 row → 2 graded, 2 raw, its canvas", swapFrameOf(job), {
  results: [`${PREFIX}/output_0.png`, `${PREFIX}/output_1.png`],
  raws: [`${PREFIX}/raw_0.png`, `${PREFIX}/raw_1.png`],
  original: swapParams.swap.canvasUrl,
});
check("swapFrameOf: a row in flight → no pictures yet", swapFrameOf(x2Sampling).results, []);

// ── stuck-done (2026-09-29, prod): a ×2 group stayed pending — "done · ≈ 0:00 left", no pictures ──────
// The events that reach one Studio card, as the real merges see them: the Realtime INSERT (a Bulk ›
// Photos row, or the Studio's optimistic card), the 3 s poll (mergeSwapStatus), the poll's refetch of a
// settled id, a Realtime UPDATE (a progress write, the completion — with or without params), and a
// STALE select (the 12 s fallback / hydrate: read before the webhook settled the row, landing after
// Realtime delivered the completion). Rule: once the ROW said final, nothing older moves the card back.
const DONE_P = { phase: "done", stage: null, stages: 3, step: null, stage_steps: null, steps_done: 80, steps_total: 80, pct: 100, elapsed: 273.6 };
const inFlightParams = (progress?: unknown) => ({
  swap: swapParams.swap,
  promptMeta: swapParams.promptMeta,
  creditCost: 0,
  ...(progress ? { progress } : {}),
});
const inFlightRow = (progress?: unknown): GenRow => ({
  ...row,
  status: "processing",
  image_urls: null,
  completed_at: null,
  params: inFlightParams(progress),
});
const insertRow: GenRow = { ...inFlightRow(swapWritingProgress(80)), status: "pending", provider_job_id: null };
const failedRow: GenRow = {
  ...inFlightRow(),
  status: "failed",
  error: "RunPod job FAILED",
  completed_at: "2026-09-29T10:03:00.000Z",
  params: { ...inFlightParams(), settledBy: "webhook", settledAt: "2026-09-29T10:03:00.000Z" },
};
type Ev = { name: string; apply: (l: Job[]) => Job[] };
const onRow = (name: string, r: GenRow): Ev => ({ name, apply: (l) => mergeRows(l, [r]) });
const poll = (status: string, progress?: typeof sampling | typeof DONE_P): Ev => ({
  name: `poll(${status}${progress ? `, ${progress.phase}` : ""})`,
  apply: (l) => mergeSwapStatus(l, [{ id: ID, status, ...(progress ? { progress } : {}) }]).jobs,
});
const E = {
  insert: onRow("Realtime INSERT", insertRow),
  pollSampling: poll("processing", sampling),
  pollDone: poll("processing", DONE_P), // the worker's last phase, the row not settled yet
  rtProgDone: onRow("Realtime UPDATE(processing, done)", inFlightRow(DONE_P)),
  rtDone: onRow("Realtime UPDATE(completed)", row),
  rtDoneNoParams: onRow("Realtime UPDATE(completed, no params)", { ...row, params: null }),
  rtFailed: onRow("Realtime UPDATE(failed)", failedRow),
  stale: onRow("stale select(processing, done)", inFlightRow(DONE_P)),
  staleSampling: onRow("stale select(processing, sampling)", inFlightRow(sampling)),
  // the poll tick when the route answers completed: mergeSwapStatus, then the settled id read whole
  tick: {
    name: "poll(completed) + refetch",
    apply: (l: Job[]) => {
      const m = mergeSwapStatus(l, [{ id: ID, status: "completed" }]);
      return m.settled.length ? mergeRows(m.jobs, [row]) : m.jobs;
    },
  } as Ev,
};
const card0 = (l: Job[]) => l.find((j) => j.dbId === ID) as StudioJob;
/** The card after each event, and the first event that moved a card the ROW had settled back into flight. */
function play(start: Job[], evs: Ev[]): { card: StudioJob; broke: string | null; n: number } {
  let l = start;
  let settled = false;
  let broke: string | null = null;
  for (const ev of evs) {
    l = ev.apply(l);
    const c = card0(l);
    if (settled && c && isActive(c) && !broke) broke = ev.name;
    if (c && (c.status === "done" || (c.status === "error" && c.completedAt !== undefined))) settled = true;
  }
  return { card: card0(l), broke, n: l.filter((j) => j.dbId === ID).length };
}
const view = (c: Job) => ({
  status: c.status,
  images: c.images?.length ?? 0,
  progress: c.params?.progress === undefined ? null : ((c.params.progress as { phase?: string }).phase ?? "?"),
  title: swapTooltip(c, T0),
});
const DONE_VIEW = { status: "done", images: 2, progress: null, title: "" };
const seqs: [string, Ev[], unknown][] = [
  ["S1 stale select after the Realtime completion", [E.insert, E.pollSampling, E.rtProgDone, E.rtDone, E.stale], DONE_VIEW],
  ["S2 Realtime progress delivered after the completion", [E.insert, E.pollSampling, E.rtDone, E.rtProgDone], DONE_VIEW],
  ["S3 completion without params, then a stale select", [E.insert, E.rtProgDone, E.rtDoneNoParams, E.stale], DONE_VIEW],
  ["S4 late poll answer (processing, done) after the completion", [E.insert, E.rtProgDone, E.rtDone, E.pollDone], DONE_VIEW],
  ["S5 poll path only (Realtime silent)", [E.insert, E.pollSampling, E.pollDone, E.tick], DONE_VIEW],
  ["S6 the refetch lands, then the stale fallback select, then a late poll", [E.insert, E.pollDone, E.tick, E.stale, E.pollDone], DONE_VIEW],
  ["S7 completion without params onto a card at 'done' (progress goes with the settle)", [E.insert, E.rtProgDone, E.rtDoneNoParams], DONE_VIEW],
  [
    "S8 failed, then a stale select",
    [E.insert, E.pollSampling, E.rtFailed, E.staleSampling],
    { status: "error", images: 0, progress: null, title: "" },
  ],
];
for (const [name, evs, want] of seqs) {
  const r = play([], evs);
  check(`stuck-done ${name}: ${evs.map((e) => e.name).join(" → ")}`, { ...view(r.card), broke: r.broke, cards: r.n }, { ...(want as object), broke: null, cards: 1 });
}
// the Studio's own card (the click): optimistic, then the same stale order
const clickCard: StudioJob = {
  ...rowToJob(insertRow),
  status: "submitting",
  stage: "sending",
  images: undefined,
  completedAt: undefined,
  palette: ["#111111", "#222222", "#333333", "#444444"],
};
{
  const r = play([clickCard], [E.pollSampling, E.insert, E.rtProgDone, E.rtDone, E.stale]);
  check("stuck-done S9 the Studio's click card: INSERT late, completion, stale select", { ...view(r.card), broke: r.broke, cards: r.n, palette: r.card.palette?.length ?? 0 }, { ...DONE_VIEW, broke: null, cards: 1, palette: 4 });
}
// a card that failed HERE (the POST lost — no row said so): the row still runs and completes → it lands
{
  const lost: StudioJob = { ...clickCard, status: "error", error: "Failed to fetch", unsent: true, stage: undefined };
  const r1 = play([lost], [E.staleSampling]);
  check("stuck-done S10 a local error is no settle: the running row revives the card", [r1.card.status, r1.card.params?.progress !== undefined], ["generating", true]);
  const r2 = play([lost], [E.staleSampling, E.rtDone]);
  check("stuck-done S10 … then its completion shows the pictures", view(r2.card), DONE_VIEW);
}
// every order of the events that can reach one card after its INSERT (5040): once the row said
// completed, the card never goes back into flight, and it ends done with its 2 pictures, no progress
{
  const pool = [E.pollSampling, E.rtProgDone, E.pollDone, E.rtDone, E.rtDoneNoParams, E.stale, E.tick];
  let orders = 0;
  let back = 0;
  let notDone = 0;
  const firstBad: string[] = [];
  const perm = (rest: Ev[], acc: Ev[]) => {
    if (!rest.length) {
      orders++;
      const r = play([], [E.insert, ...acc]);
      const v = view(r.card);
      const ended = JSON.stringify(v) === JSON.stringify(DONE_VIEW) && r.n === 1;
      if (r.broke) back++;
      if (!ended) notDone++;
      if (!ended && firstBad.length < 1) firstBad.push(`${acc.map((e) => e.name).join(" → ")} ⇒ ${JSON.stringify(v)}`);
      return;
    }
    rest.forEach((e, i) => perm([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, e]));
  };
  perm(pool, []);
  check("stuck-done: every order of 7 events (5040) — none moves a settled card back into flight", { orders, back }, { orders: 5040, back: 0 });
  check("stuck-done: every order ends done, 2 pictures, no progress, one card", { orders, notDone, example: firstBad[0] ?? null }, { orders: 5040, notDone: 0, example: null });
}
// the dedupe (one generation = one card): the row's settle beats a card's own error, whatever the order
{
  const rowDone = rowToJob(row);
  const localErr: StudioJob = { ...clickCard, id: "local", status: "error", error: "Failed to fetch", unsent: true };
  check(
    "stuck-done dedupe: the row's done beats a local error, either order",
    [dedupeJobs([rowDone, localErr])[0].status, dedupeJobs([localErr, rowDone])[0].status],
    ["done", "done"],
  );
  const stale = rowToJob(inFlightRow(DONE_P));
  check("stuck-done dedupe: a stale in-flight copy never wins", [dedupeJobs([rowDone, stale])[0].status, dedupeJobs([stale, rowDone])[0].status], ["done", "done"]);
}
// the self-heal: a card at the worker's "done" (or pct 100) for more than 6 s reads its row again every 6 s
{
  const swapHealDue = (studioJobsModule as Partial<typeof studioJobsModule>).swapHealDue;
  const atDone = rowToJob(inFlightRow(DONE_P));
  const saving100 = rowToJob(inFlightRow({ ...DONE_P, phase: "saving" }));
  const samplingCard = { ...rowToJob(inFlightRow(sampling)), id: "s", dbId: "5d0f5c2a-aaaa-4bbb-8ccc-dddd00002222" };
  if (!swapHealDue) {
    check("stuck-done heal: swapHealDue exists", "missing", "a function");
  } else {
    let st = { since: {}, asked: {} } as Parameters<typeof swapHealDue>[1];
    const at = (jobs: Job[], t: number) => {
      const r = swapHealDue(jobs, st, T0 + t);
      st = r.state;
      return r.due;
    };
    check(
      "stuck-done heal: at 'done' → due after 6 s, then every 6 s (0 · 5.9 · 6 · 7 · 11.9 · 12 s)",
      [at([atDone], 0), at([atDone], 5_900), at([atDone], 6_000), at([atDone], 7_000), at([atDone], 11_900), at([atDone], 12_000)],
      [[], [], [ID], [], [], [ID]],
    );
    check("stuck-done heal: settled → never again, forgotten", [at([rowToJob(row)], 18_000), Object.keys(st.since).length, Object.keys(st.asked).length], [[], 0, 0]);
    st = { since: {}, asked: {} };
    check("stuck-done heal: pct 100 (saving) counts as done", [at([saving100], 0), at([saving100], 6_000)], [[], [ID]]);
    st = { since: {}, asked: {} };
    check("stuck-done heal: a card still sampling is never due", [at([samplingCard], 0), at([samplingCard], 60_000)], [[], []]);
    st = { since: {}, asked: {} };
    const noDb = { ...atDone, dbId: undefined, id: "local-x" };
    check("stuck-done heal: a card without a row id is never due", [at([noDb], 0), at([noDb], 60_000)], [[], []]);
    st = { since: {}, asked: {} };
    const many = Array.from({ length: 25 }, (_, k) => ({ ...atDone, id: `m${k}`, dbId: `5d0f5c2a-aaaa-4bbb-8ccc-${String(k).padStart(12, "0")}` }));
    at(many, 0);
    check("stuck-done heal: ≤ 20 ids a read", at(many, 6_000).length, 20);
    check("stuck-done heal: a video / no progress is never due", at([video, rowToJob(inFlightRow())], 90_000), []);
  }
}

const total = pass + fail;
console.log(fail ? `${pass}/${total} OK — ${fail} failed` : `${pass}/${total} OK`);
process.exit(fail ? 1 : 0);
