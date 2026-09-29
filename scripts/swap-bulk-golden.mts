// Bulk › Photos golden (docs/BULK_SWAP.md, 2026-09-29): the pure parts the engine, the monitor and
// History read — offline, no React, no network.
//   the batch kinds (isSwapBatch; isVideoBatch stays false for it) · swapGradedUrls (v2 outputs,
//   the batch fallback, the half fallback) · batchCost on a photos fixture (settled with
//   gpuSeconds, completed without, running, not sent, failed, an earlier failed attempt's Gemini
//   cost; cancelled) · swapEtaSec (the estimate before any photo is done, the mean after, lanes) ·
//   swapBatchView / swapSeedOf round trip (the staging's `swap` seed) · History's aggregate
//   (images per completed row, the app's spend so far) · per-photo rows (groupBySource perItem) ·
//   per-photo overrides (bulk-l): the body's shapes (readPhotoLooks) and their ONE-read resolve
//   (resolvePhotoLooks: a foreign outfit → "Photo 2: …", null = none, absent = the batch's), the item's
//   task / clothing winning (swapItemEffective — what submitSwapItem sends), the monitor's view
//   (photoLook, the snapshot a row is completed from), the staging's body and the seed round trip.
//   Cap3 (2026-09-29 — Daniel: "make batch size max 3 — at ×4 the generation exceeded 900 s"): POST
//   /api/bulk/batch-swap's core (createSwapBatch) answers a body with batch 4 with a 400 and the plain reason
//   BEFORE anything is read (a database that throws on any read is never touched), "4" as text with its own
//   400, ×3 goes on; the staging clamps — a batch made at ×4 before the cap comes back into the staging as
//   ×3 (swapSeedOf → toSwapBatch), and the body sends the clamped batch.
//   Settle from R2 (2026-09-29, src/lib/swapSettle.ts): the pure halves of the rescue — the expected files
//   (swapR2Files: only under the row's own …/swaps/<id>, a whole-number batch, graded 0…n−1 then raw) and
//   what a rescue stores (swapR2Plan: every graded file required, raw all-or-none, the worker's outputs
//   shape and order); SWAP_SAVE_NODES = the template's save nodes by filename_prefix.
//   npm run swap:bulk-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSwapBatch } from "@/lib/bulkSwapServer";
import { toSwapBatch } from "@/components/studio/useSwapImage";
import { isSwapBatch, isVideoBatch, isWanBatch } from "@/lib/bulkKind";
import { MAX_SWAP_PHOTOS, SWAP_PROMPT_SEC, swapGradedUrls, swapItemEffective, swapItemOverrides, type SwapBatchParams } from "@/lib/bulkSwap";
import { readPhotoLooks, resolvePhotoLooks } from "@/lib/bulkSwapServer";
import { photoJobOrSnapshot, photoLook } from "@/components/bulk/swapRowView";
import { photoLookOf, photoOverrideBody, seedPhotoOverride, swapBatchBody, type StagedPhoto } from "@/components/bulk/useBulkPhotos";
import { swapOf } from "@/components/studio/studioJobs";
import type { CharacterWithAssets } from "@/lib/characters";
import type { WardrobeItem } from "@/lib/wardrobe";
import { estSwapSeconds, estSwapUsd, gpuUsd } from "@/lib/pricing";
import { batchCost, batchCounts, groupBySource, swapEtaSec } from "@/components/bulk/bulkDerive";
import { aggregateGens, swapBatchView, swapSeedOf, wanBatchView, type AggGen } from "@/components/bulk/batchData";
import type { GenRow, ItemRow } from "@/components/bulk/batchEngineCore";
import { SWAP_SAVE_NODES, swapR2Files, swapR2Plan, type SwapHead } from "@/lib/swapSettle";
import swapTemplate from "@/lib/swap/qwen21_bfs.json";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const near = (a: number | null | undefined, b: number) => typeof a === "number" && Math.abs(a - b) < 1e-9;

const S = "https://storage.realstagram.ai";
const BATCH = "b0b0b0b0-0000-4000-8000-000000000001";
const params: SwapBatchParams = {
  kind: "swap",
  characterId: "c0c0c0c0-0000-4000-8000-000000000001",
  characterName: "Aria",
  refs: { head: `${S}/f.png`, body: `${S}/b.png`, expressions: `${S}/e.png`, clothing: `${S}/o.png`, extras: [`${S}/x1.png`] },
  refAssets: { face: "f0000000-0000-4000-8000-000000000001", body: "b0000000-0000-4000-8000-000000000001", expressions: "e0000000-0000-4000-8000-000000000001" },
  outfitId: "0f0f0f0f-0000-4000-8000-000000000001",
  task: "soft smile",
  steps: 40,
  batch: 2,
  seed: null,
  lutStrength: 0.3,
  megapixels: 1.4,
  costPerItem: 0,
  photos: 5,
};

// ── the kinds ──
check("isSwapBatch(swap)", isSwapBatch(params), true);
check("isVideoBatch(swap) stays false", isVideoBatch(params), false);
check("isWanBatch(swap) false", isWanBatch(params), false);
check("isSwapBatch(wan / image / junk)", [isSwapBatch({ kind: "wan" }), isSwapBatch({}), isSwapBatch(null), isSwapBatch("swap")], [false, false, false, false]);
check("MAX_SWAP_PHOTOS", MAX_SWAP_PHOTOS, 50);

// ── the graded images ──
const out = (i: number) => `${S}/characters/u/c/swaps/g/output_${i}.png`;
const rawU = (i: number) => `${S}/characters/u/c/swaps/g/raw_${i}.png`;
check(
  "graded: v2 outputs (prefix output)",
  swapGradedUrls({
    image_urls: [out(0), out(1), rawU(0), rawU(1)],
    params: { swapOutputs: [{ node: "683", prefix: "output", url: out(0) }, { node: "683", prefix: "output", url: out(1) }, { node: "461", prefix: "raw", url: rawU(0) }, { node: "461", prefix: "raw", url: rawU(1) }] },
  }),
  [out(0), out(1)],
);
check("graded: no outputs → the first params.swap.batch", swapGradedUrls({ image_urls: [out(0), out(1), out(2), rawU(0), rawU(1), rawU(2)], params: { swap: { batch: 3 } } }), [out(0), out(1), out(2)]);
check("graded: nothing to go on → the first half", swapGradedUrls({ image_urls: [out(0), rawU(0)], params: {} }), [out(0)]);
check("graded: no images", swapGradedUrls({ image_urls: null, params: null }), []);

// ── the cost ──
const T0 = "2026-09-29T10:00:00.000Z";
const at = (s: number) => new Date(Date.parse(T0) + s * 1000).toISOString();
const item = (idx: number, generation_id: string | null, error: string | null = null): ItemRow => ({
  id: `i${idx}`, idx, source_url: `${S}/p${idx}.jpg`, width: 1080, height: 1350, prompt: null, status: "captioned", error,
  generation_id, pair_url: null, fps: null, max_seconds: null, params: { name: `p${idx}.jpg` },
});
const gen = (id: string, status: string, extra: Record<string, unknown> = {}, done?: number): GenRow => ({
  id, batch_id: BATCH, status, prompt: null, image_urls: status === "completed" ? [out(0), out(1), rawU(0), rawU(1)] : null, error: null,
  created_at: T0, completed_at: done !== undefined ? at(done) : null, params: { swap: { batch: 2, steps: 40 }, ...extra },
});
const gens: Record<string, GenRow> = {
  g0: gen("g0", "completed", { gpuSeconds: 150, promptMeta: { usd: 0.01 } }, 120),
  g0old: gen("g0old", "failed", { promptMeta: { usd: 0.011 } }), // an earlier attempt of photo 0 (Gemini paid, RunPod failed)
  g1: gen("g1", "completed", { promptMeta: { usd: 0.012 } }, 180), // completed, no seconds reported
  g2: gen("g2", "processing", { promptMeta: { usd: 0.009 } }),
  g4: gen("g4", "failed", { promptMeta: { usd: 0.01 } }),
};
const items = [item(0, "g0"), item(1, "g1"), item(2, "g2"), item(3, null), item(4, "g4")];
const counts = batchCounts(items, gens, {});
check("counts", counts, { done: 2, running: 1, queued: 1, failed: 1, total: 5 });
const est = estSwapUsd(40, 2);
const c = batchCost(items, gens, counts, 100, 1000, false, false, { steps: 40, batch: 2 });
check("cost: no credits", [c.unit, c.spent, c.refunded, c.projected, c.balanceAfter], [0, 0, 0, 0, 1000]);
check("cost: GPU = 150 s exact + 3 estimates (no-seconds, running, not sent); failed = 0", near(c.swapGpuUsd, gpuUsd(150) + 3 * est), true);
check("cost: estimated count", c.swapEstimated, 3);
check("cost: Gemini = every attempt's promptMeta.usd", near(c.swapPromptUsd, 0.01 + 0.011 + 0.012 + 0.009 + 0.01), true);
check("cost: total = GPU + Gemini", near(c.swapUsd, (c.swapGpuUsd ?? 0) + (c.swapPromptUsd ?? 0)), true);
const cc = batchCost(items, gens, counts, 100, null, true, false, { steps: 40, batch: 2 });
check("cost (cancelled): the photo never sent is not priced", [near(cc.swapGpuUsd, gpuUsd(150) + 2 * est), cc.swapEstimated], [true, 2]);
const wanStill = batchCost(items, gens, counts, 100, null, false, true);
check("cost: a Wan call is untouched (no swap fields)", [wanStill.swapUsd, typeof wanStill.atlasUsd], [undefined, "number"]);
check("cost: estSwapUsd(40, 2) = 2 × $0.043", near(est, 0.086), true);

// ── the ETA ──
const basis = { steps: 40, batch: 2 };
const none = [item(0, null), item(1, null), item(2, null)];
const c3 = batchCounts(none, {}, {});
check("eta: nothing done → (estSwapSeconds + 20) × ⌈3 ÷ 8⌉", swapEtaSec(none, {}, c3, basis, 8), (estSwapSeconds(40, 2) + SWAP_PROMPT_SEC) * 1);
check("eta: the estimate value (40 steps ×2 = 120 s + 20)", swapEtaSec(none, {}, c3, basis, 8), 140);
check("eta: mean of done (120, 180 → 150) × ⌈2 ÷ 1⌉ with 1 lane", swapEtaSec(items, gens, counts, basis, 1), 150 * 2);
check("eta: 8 lanes → one round", swapEtaSec(items, gens, counts, basis, 8), 150);
const allDone = [item(0, "g0"), item(1, "g1")];
check("eta: nothing remains → null", swapEtaSec(allDone, gens, batchCounts(allDone, gens, {}), basis, 8), null);

// ── the view and the seed (Reuse → the staging) ──
const v = swapBatchView(params);
check("view", v, {
  characterId: params.characterId, characterName: "Aria", task: "soft smile", steps: 40, batch: 2, seed: null, photos: 5,
  refs: params.refs, refAssets: params.refAssets, outfitId: params.outfitId, lutStrength: 0.3, megapixels: 1.4,
});
check("view: not a swap batch → null", [swapBatchView({ kind: "wan" }), swapBatchView(null), wanBatchView(params)], [null, null, null]);
check("view: a fixed seed", swapBatchView({ ...params, seed: 23 })?.seed, 23);
check("view: a malformed row reads safely", swapBatchView({ kind: "swap" }), {
  characterId: null, characterName: "", task: "", steps: 80, batch: 1, seed: null, photos: 0,
  refs: { head: "", body: "", expressions: "" }, refAssets: {}, outfitId: null, lutStrength: 0.3, megapixels: 1.4,
});
const seed = swapSeedOf(v!, [
  { source_url: `${S}/p0.jpg`, width: 1080, height: 1350, params: { name: "p0.jpg" } },
  { source_url: `${S}/p1.jpg`, width: null, height: null, params: { name: "p1.jpg", width: 800, height: 1000 } },
  { source_url: `${S}/p0.jpg`, params: {} }, // the same photo twice stays twice
]);
check("seed: the staging's swap shape", seed, {
  swap: {
    characterId: params.characterId,
    photos: [
      { url: `${S}/p0.jpg`, name: "p0.jpg", width: 1080, height: 1350 },
      { url: `${S}/p1.jpg`, name: "p1.jpg", width: 800, height: 1000 },
      { url: `${S}/p0.jpg` },
    ],
    task: "soft smile", steps: 40, batch: 2, seed: null, outfitId: params.outfitId, outfitUrl: `${S}/o.png`,
    extraUrls: [`${S}/x1.png`], refAssets: params.refAssets,
  },
});
// round trip: the seed → a batch-swap body (what the staging will POST) carries the same inputs
const body = {
  characterId: seed.swap.characterId, photos: seed.swap.photos, task: seed.swap.task, steps: seed.swap.steps,
  batch: seed.swap.batch, seed: seed.swap.seed, outfitId: seed.swap.outfitId, extraUrls: seed.swap.extraUrls, refAssets: seed.swap.refAssets,
};
check("seed → body → the same inputs as the view", [body.task, body.steps, body.batch, body.seed, body.outfitId, body.extraUrls, body.refAssets], [v!.task, v!.steps, v!.batch, v!.seed, v!.outfitId, v!.refs.extras, v!.refAssets]);

// ── History's aggregate ──
const agg: AggGen[] = [
  { batch_id: BATCH, status: "completed", image_urls: [out(0), out(1), rawU(0), rawU(1)], swapBatch: 2, swapOutputs: [{ prefix: "output", url: out(0) }, { prefix: "output", url: out(1) }, { prefix: "raw", url: rawU(0) }, { prefix: "raw", url: rawU(1) }], gpuSeconds: 150, promptUsd: 0.01 },
  { batch_id: BATCH, status: "completed", image_urls: [out(0), out(1), out(2), rawU(0), rawU(1), rawU(2)], swapBatch: 3, swapOutputs: null, gpuSeconds: null, promptUsd: 0.012 },
  { batch_id: BATCH, status: "processing", image_urls: null, swapBatch: 2, swapOutputs: null, gpuSeconds: null, promptUsd: 0.009 },
  { batch_id: BATCH, status: "failed", image_urls: null, swapBatch: 2, swapOutputs: null, gpuSeconds: null, promptUsd: 0.011 },
  { batch_id: "wan-batch", status: "completed", image_urls: [`${S}/v.mp4`], atlasUsd: 0.6, analysisUsd: 0.01, swapBatch: null, swapOutputs: null, gpuSeconds: null, promptUsd: null },
];
const a = aggregateGens(agg).get(BATCH)!;
check("agg: counts", [a.done, a.running, a.failed], [2, 1, 1]);
check("agg: images = 2 (outputs) + 3 (params.swap.batch)", a.images, 5);
check("agg: the app's spend so far = 150 s + every attempt's Gemini", near(a.swapUsd, gpuUsd(150) + 0.01 + 0.012 + 0.009 + 0.011), true);
check("agg: thumbs = the first graded image of each done row", a.thumbs, [out(0), out(0)]);
const w = aggregateGens(agg).get("wan-batch")!;
check("agg: a Wan batch counts no images, no swap spend", [w.images, w.swapUsd, w.atlasUsd, w.analysisUsd], [0, 0, 0.6, 0.01]);

// ── per-photo overrides (bulk-l) ──
const OUT2 = "0f0f0f0f-0000-4000-8000-000000000002";
const BG = "0b0b0b0b-0000-4000-8000-000000000001";
const RED = `${S}/wardrobe/u/outfit/red.png`;
const wItem = (id: string, kind: "outfit" | "background", url: string): WardrobeItem => ({
  id, user_id: "u", kind, folder: "", url, name: "red", width: null, height: null, sort: 0, created_at: T0,
});
const lib = [wItem(OUT2, "outfit", RED), wItem(BG, "background", `${S}/wardrobe/u/background/beach.png`)];
// the body's shapes
const lr = readPhotoLooks([{}, { overrides: null }, { overrides: { outfitId: null } }, { overrides: { outfitId: OUT2.toUpperCase(), task: "wet hair" } }, { overrides: { task: "" } }]);
check("overrides: read (absent / null = none; null outfit; an id + notes; empty notes kept)", lr, {
  ok: true, looks: [{}, {}, { outfitId: null }, { outfitId: OUT2.toUpperCase(), task: "wet hair" }, { task: "" }],
});
check(
  "overrides: bad shapes → 400 words, named by photo",
  [
    readPhotoLooks([{}, { overrides: [] }]),
    readPhotoLooks([{}, { overrides: { outfitId: 5 } }]),
    readPhotoLooks([{ overrides: { outfitId: "" } }]),
    readPhotoLooks([{ overrides: { task: 3 } }]),
    readPhotoLooks([{}, { overrides: { task: "x".repeat(2001) } }]),
  ].map((r) => (r.ok ? "ok" : r.error)),
  [
    "Photo 2: the overrides must be an object.",
    "Photo 2: that outfit must be a wardrobe id or null.",
    "Photo 1: that outfit must be a wardrobe id or null.",
    "Photo 1: the notes must be text.",
    "Photo 2: the notes are 2,001 characters; swap takes at most 2,000.",
  ],
);
check("overrides: 2 000 characters of notes are fine", readPhotoLooks([{ overrides: { task: "x".repeat(2000) } }]).ok, true);
// the resolve against ONE wardrobe read
if (lr.ok) {
  check("overrides: resolve (absent = the batch's, null = none, an id → its picture as a snapshot, the notes)", resolvePhotoLooks(lr.looks, lib), {
    ok: true, overrides: [undefined, undefined, { outfitId: null }, { outfitId: OUT2, clothingUrl: RED, task: "wet hair" }, { task: "" }],
  });
}
check("overrides: a foreign outfit → 400 'Photo 2: …'", resolvePhotoLooks([{}, { outfitId: "99999999-0000-4000-8000-000000000009" }], lib), { ok: false, error: "Photo 2: That outfit is not in your wardrobe." });
check("overrides: a background is not an outfit", resolvePhotoLooks([{ outfitId: BG }], lib), { ok: false, error: "Photo 1: That outfit is not in your wardrobe." });
check("overrides: an outfit off our storage", resolvePhotoLooks([{ outfitId: OUT2 }], [wItem(OUT2, "outfit", "https://evil.example/x.png")]), { ok: false, error: "Photo 1: The outfit picture is not in our storage." });
// the item's own wins (what submitSwapItem sends: task + refsOverride.clothing / outfitId)
const bb = { task: "soft smile", clothing: `${S}/o.png`, outfitId: params.outfitId };
check("effective: no overrides → the batch's task and clothing", swapItemEffective({ name: "p.jpg" }, bb), { task: "soft smile", taskOwn: false, clothing: `${S}/o.png`, outfitId: params.outfitId, clothingOwn: false });
check("effective: the item's task and clothing win", swapItemEffective({ overrides: { outfitId: OUT2, clothingUrl: RED, task: "wet hair" } }, bb), { task: "wet hair", taskOwn: true, clothing: RED, outfitId: OUT2, clothingOwn: true });
check("effective: null = no clothing for this photo; the batch's notes", swapItemEffective({ overrides: { outfitId: null } }, bb), { task: "soft smile", taskOwn: false, clothing: null, outfitId: null, clothingOwn: true });
check("effective: own empty notes are its own", swapItemEffective({ overrides: { task: "" } }, bb), { task: "", taskOwn: true, clothing: `${S}/o.png`, outfitId: params.outfitId, clothingOwn: false });
check("effective: an id without its picture reads as the batch's", [swapItemOverrides({ overrides: { outfitId: OUT2 } }), swapItemEffective({ overrides: { outfitId: OUT2 } }, bb).clothingOwn], [null, false]);
// the monitor: what a row runs with, and the snapshot an unsent / optimistic row is completed from
const ovItem: ItemRow = { ...item(5, null), params: { name: "p5.jpg", overrides: { outfitId: OUT2, clothingUrl: RED, task: "wet hair" } } };
const noneItem: ItemRow = { ...item(6, null), params: { name: "p6.jpg", overrides: { outfitId: null } } };
const plainItem = item(7, null);
check("monitor: photoLook (own / none / the batch's)", [photoLook(ovItem, v!), photoLook(noneItem, v!), photoLook(plainItem, v!)], [
  { task: "wet hair", taskOwn: true, clothing: RED, outfitId: OUT2, clothingOwn: true },
  { task: "soft smile", taskOwn: false, clothing: null, outfitId: null, clothingOwn: true },
  { task: "soft smile", taskOwn: false, clothing: `${S}/o.png`, outfitId: params.outfitId, clothingOwn: false },
]);
const snapOf = (it: ItemRow) => swapOf(photoJobOrSnapshot(groupBySource([it], {}, {}, true)[0].slots[0], undefined, v!, 0));
check("monitor: an unsent photo's inputs = its own notes + clothing", [snapOf(ovItem)?.task, snapOf(ovItem)?.refs.clothing, snapOf(ovItem)?.outfitId], ["wet hair", RED, OUT2]);
check("monitor: none for a photo → no clothing in its inputs; the extras stay", [snapOf(noneItem)?.refs.clothing ?? null, snapOf(noneItem)?.refs.extras], [null, [`${S}/x1.png`]]);
const ran: GenRow = { ...gen("g9", "completed", {}, 60), params: { swap: { batch: 2, steps: 40, task: "ran", refs: { head: "h", body: "b", expressions: "e" } } } };
check("monitor: a row that ran keeps what it ran (params.swap wins)", [swapOf(photoJobOrSnapshot({ state: "done", item: ovItem, gen: ran }, ran, v!, 0))?.task, swapOf(photoJobOrSnapshot({ state: "done", item: ovItem, gen: ran }, ran, v!, 0))?.refs.clothing ?? null], ["ran", null]);
// the seed: the overrides ride along and come back as the same body
const seedOv = swapSeedOf(v!, [ovItem, noneItem, plainItem, { source_url: `${S}/p8.jpg`, params: { overrides: { task: "" } } }]);
check("seed: the overrides ride along (only the keys the photo had)", seedOv.swap.photos.map((p) => p.overrides ?? null), [
  { outfitId: OUT2, outfitUrl: RED, task: "wet hair" },
  { outfitId: null },
  null,
  { task: "" },
]);
const back = seedOv.swap.photos.map((p) => photoOverrideBody(seedPhotoOverride(p.overrides, [])));
check("seed → the staging → the body: the same overrides (blank notes = the batch's)", back, [{ outfitId: OUT2, task: "wet hair" }, { outfitId: null }, null, null]);
check("seed: an outfit the library has → its picture; else the seed's", [seedPhotoOverride({ outfitId: OUT2 }, lib)?.outfit?.url, seedPhotoOverride({ outfitId: OUT2, outfitUrl: RED }, [])?.outfit?.url, seedPhotoOverride({ outfitId: OUT2, outfitUrl: "https://evil.example/r.png" }, [])?.outfit?.url], [RED, RED, ""]);
// the staging: a photo's look, and the body sends overrides only when set
const redPic = { id: OUT2, url: RED, name: "red", folder: "" };
const batchForm = { clothing: { id: params.outfitId!, url: `${S}/o.png`, name: "o", folder: "" }, clothingOn: true, task: "soft smile" };
check("staging: looks (own / none / blank notes = the batch's / the batch's clothing off)", [
  photoLookOf({ outfit: redPic, task: "wet hair" }, batchForm),
  photoLookOf({ outfit: null, task: "   " }, batchForm),
  photoLookOf(undefined, { ...batchForm, clothingOn: false }),
], [
  { clothing: redPic, clothingOwn: true, task: "wet hair", taskOwn: true },
  { clothing: null, clothingOwn: true, task: "soft smile", taskOwn: false },
  { clothing: null, clothingOwn: false, task: "soft smile", taskOwn: false },
]);
const aria = { id: params.characterId, name: "Aria", assets: { face: [], body: [], expressions: [] } } as unknown as CharacterWithAssets;
const staged: StagedPhoto[] = ["a", "b", "c"].map((id, i) => ({ id, url: `${S}/s${i}.jpg`, preview: `${S}/s${i}.jpg`, name: `s${i}.jpg` }));
const sb = swapBatchBody({
  character: aria,
  photos: staged,
  form: { characterId: null, refPicks: {}, clothing: null, clothingOn: false, extras: [], task: "soft smile", steps: 40, batch: 2, seed: null },
  overrides: { a: { outfit: redPic }, b: { outfit: null, task: "wet hair" }, c: { task: "  " } },
});
check("staging: the body's photos carry overrides only when set", sb.photos.map((p) => p.overrides ?? null), [{ outfitId: OUT2 }, { outfitId: null, task: "wet hair" }, null]);

// ── one row per photo ──
const twice = [item(0, "g0"), { ...item(1, null), source_url: `${S}/p0.jpg` }];
check("groups: the same photo twice = two rows (perItem)", groupBySource(twice, gens, {}, true).length, 2);

// ── cap3 (2026-09-29): batch 1–3 per photo — the server refuses ×4 before anything is read ──
const CAP_MSG = "Batch takes 1 to 3 images — ×4 runs past the worker's 900 s limit and fails.";
const ENV_STUBS = { RUNPOD_API_KEY: "golden-stub", RUNPOD_SWAP_ENDPOINT: "goldenstub", OPENROUTER_API_KEY: "golden-stub" } as const;
const envWas = Object.fromEntries(Object.keys(ENV_STUBS).map((k) => [k, process.env[k]]));
Object.assign(process.env, ENV_STUBS);
const touched: string[] = [];
const noDb = {
  from: (t: string) => {
    touched.push(t);
    throw new Error("golden: no database");
  },
} as unknown as SupabaseClient;
const USER_ID = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
const create = (batch: unknown) =>
  createSwapBatch(noDb, USER_ID, { characterId: params.characterId, photos: [{ url: `${S}/p0.jpg` }], task: "soft smile", batch }).then(
    (a) => a,
    (e: unknown) => (e instanceof Error ? e.message : String(e)),
  );
check("batch-swap: ×4 → 400 with the plain reason", await create(4), { status: 400, body: { error: CAP_MSG } });
check("batch-swap: ×4 → nothing read", touched, []);
check("batch-swap: \"4\" as text → 400, nothing read", [await create("4"), touched], [{ status: 400, body: { error: "batch must be a number." } }, []]);
check("batch-swap: 0 → 400 (a whole number 1–3)", await create(0), { status: 400, body: { error: "Batch must be a whole number from 1 to 3." } });
check("batch-swap: ×3 passes the batch check (goes on to read the character)", [await create(3), touched.length > 0], ["golden: no database", true]);
for (const [k, val] of Object.entries(envWas)) {
  if (val === undefined) delete process.env[k];
  else process.env[k] = val;
}
// the staging: a batch made at ×4 before the cap comes back as ×3; the body sends what the staging holds
const v4 = swapBatchView({ ...params, batch: 4 });
check("view: a ×4 batch from before the cap reads as it ran", v4?.batch, 4);
check("seed → the staging: ×4 loads as ×3", toSwapBatch(swapSeedOf(v4!, []).swap.batch), 3);
check(
  "staging body: batch 3 as picked",
  swapBatchBody({
    character: aria,
    photos: staged,
    form: { characterId: null, refPicks: {}, clothing: null, clothingOn: false, extras: [], task: "", steps: 40, batch: 3, seed: null },
  }).batch,
  3,
);

// ── Settle from R2: the pure halves ─────────────────────────────────────────────────────────────
{
  const RID = "aaaaaaaa-0000-4000-8000-000000000042";
  const pre = `characters/u/c/swaps/${RID}`;
  const base = `https://storage.realstagram.ai/${pre}`;
  const rowOf = (o: { prefix?: string | null; batch?: unknown }) => ({
    id: RID,
    r2_prefix: o.prefix === undefined ? pre : o.prefix,
    params: { swap: { batch: o.batch === undefined ? 2 : o.batch } },
  });
  check("r2 files: ×2 → graded 0,1 + raw 0,1 under the row's folder", swapR2Files(rowOf({})), {
    graded: [`${base}/output_0.png`, `${base}/output_1.png`],
    raw: [`${base}/raw_0.png`, `${base}/raw_1.png`],
  });
  check("r2 files: ×3 → 3 + 3", swapR2Files(rowOf({ batch: 3 }))?.graded.length, 3);
  check("r2 files: another row's folder → null", swapR2Files(rowOf({ prefix: "characters/u/c/swaps/bbbbbbbb-0000-4000-8000-000000000001" })), null);
  check("r2 files: a folder not ending in the id → null", swapR2Files(rowOf({ prefix: `${pre}/x` })), null);
  check("r2 files: '..' in the folder → null", swapR2Files(rowOf({ prefix: `characters/../swaps/${RID}` })), null);
  check("r2 files: no folder → null", swapR2Files(rowOf({ prefix: null })), null);
  check("r2 files: batch '2' / 0 / 1.5 / missing → null", [swapR2Files(rowOf({ batch: "2" })), swapR2Files(rowOf({ batch: 0 })), swapR2Files(rowOf({ batch: 1.5 })), swapR2Files({ id: RID, r2_prefix: pre, params: {} })], [null, null, null, null]);
  const h = (url: string, ok = true): SwapHead => ({ url, status: ok ? 200 : 404, bytes: ok ? 2_000_000 : 0, type: ok ? "image/png" : "text/plain", ok });
  const G = [`${base}/output_0.png`, `${base}/output_1.png`];
  const R = [`${base}/raw_0.png`, `${base}/raw_1.png`];
  check("r2 plan: all four → graded then raw, the worker's outputs", swapR2Plan(G.map((u) => h(u)), R.map((u) => h(u))), {
    images: [...G, ...R],
    outputs: [
      { node: "683", prefix: "output", url: G[0] },
      { node: "683", prefix: "output", url: G[1] },
      { node: "461", prefix: "raw", url: R[0] },
      { node: "461", prefix: "raw", url: R[1] },
    ],
  });
  check("r2 plan: a raw missing → the graded only", swapR2Plan(G.map((u) => h(u)), [h(R[0]), h(R[1], false)])?.images, G);
  check("r2 plan: no raw at all → the graded only", swapR2Plan(G.map((u) => h(u)), [])?.images, G);
  check("r2 plan: a graded missing → null", swapR2Plan([h(G[0]), h(G[1], false)], R.map((u) => h(u))), null);
  check("r2 plan: nothing → null", swapR2Plan([], []), null);
  const saves = Object.fromEntries(
    Object.entries(swapTemplate as Record<string, { inputs?: { filename_prefix?: unknown } }>).flatMap(([nid, node]) =>
      typeof node.inputs?.filename_prefix === "string" ? [[node.inputs.filename_prefix, nid]] : [],
    ),
  );
  check("r2 plan: SWAP_SAVE_NODES = the template's save nodes by filename_prefix", [SWAP_SAVE_NODES.output, SWAP_SAVE_NODES.raw, Object.keys(saves).length], [saves.output, saves.raw, 2]);
}

const total = pass + fail;
console.log(fail ? `${pass}/${total} OK — ${fail} failed` : `${pass}/${total} OK`);
process.exit(fail ? 1 : 0);
