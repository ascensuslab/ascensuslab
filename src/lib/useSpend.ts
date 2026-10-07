"use client";

// Live $-spend over a window (usd billing mode): sums real gpuSeconds where
// the webhook captured them, estimates the rest. Powers the top-bar "$ this
// week" chip and the Costs page summary. (The flat per-describe figure went
// with the Describe page — Daniel, 2026-10-06.)
// Refreshes on the same "credits-changed" event the balance uses (fired after
// every submit/refund), so the chip moves as work lands.
// Wan 3.0 videos (params.wan) are BYOK like carousels: Atlas bills the user's
// own key, so their video cost (params.atlasUsd) is counted on its own line
// (wanVideoUsd) and never in totalUsd. Only Gemini's analysis before them
// (params.analysisUsd, the app's OpenRouter key) is app spend.
// 2026-09-26 (Daniel: "'this week' should show the total combined: in-app + all atlas keys"):
// combinedUsd = totalUsd + wanVideoUsd — every key the account has had, deleted ones included
// (the chip shows it; Costs breaks it down per key).
// Models (2026-10-06, docs/MODELS.md §3 D — Daniel: "everything that's available … for the agent, through the
// MCP"): a generic model run (mode "model", params.run) is BYOK like a Wan video — isWanRow takes it (its
// params.atlasUsd on the key's line, never app spend) and isVideoRow knows a video run by params.run.kind.
// RB1 (2026-10-07): a raw run a workflow made (the `model` node) may carry params.analysisUsd — the llm step that wrote
// its prompt (usdOnRow): wanAnalysisUsd reads it as a Wan row's, app spend, counted once (the step's own usd stays 0).

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { isCarouselRow } from "@/lib/carousel/types";
import { readUpscaleParams } from "@/lib/jobs";
import { isModelRunRow, readRunParams } from "@/lib/models/types";
import {
  DEFAULT_IMAGE_GPU_SEC,
  DEFAULT_VIDEO_GPU_SEC,
  gpuUsd,
  rowGpuSeconds,
} from "@/lib/pricing";

export type SpendSummary = {
  totalUsd: number;
  imageCount: number;
  /** app-billed (RunPod) videos — Wan 3.0 videos are counted in wanVideoCount */
  videoCount: number;
  /** finished carousel slides (Atlas, flat-priced — not RunPod rows) */
  carouselCount: number;
  /** finished Wan 3.0 videos (BYOK: billed to the user's own Atlas key) */
  wanVideoCount: number;
  /** their Atlas cost (sum of params.atlasUsd, over ALL the account's keys) — never part of totalUsd */
  wanVideoUsd: number;
  /** app spend + every Atlas key: totalUsd + wanVideoUsd (the "this week" chip, 2026-09-26) */
  combinedUsd: number;
  /** avg captured gpu seconds per completed image (null until any captured) */
  avgImageGpuSec: number | null;
  loaded: boolean;
};

const EMPTY: SpendSummary = {
  totalUsd: 0,
  imageCount: 0,
  videoCount: 0,
  carouselCount: 0,
  wanVideoCount: 0,
  wanVideoUsd: 0,
  combinedUsd: 0,
  avgImageGpuSec: null,
  loaded: false,
};

export type SpendRow = {
  mode: string | null;
  prompt: string | null;
  params: Record<string, unknown> | null;
  image_urls: string[] | null;
};
type Row = SpendRow;

// Every video generation the app has ever written carries a mode starting with
// "video" — today's "video", plus the legacy "video-wan" / "video-scail". Match
// the prefix, not the exact string: a video-wan row that FAILED has no output
// URL and a prompt that doesn't say [video], so exact-matching lost it (it then
// priced as an image, and History's Video filter skipped it).
export const VIDEO_MODE_PREFIX = "video";

export function isVideoRow(r: SpendRow): boolean {
  if (r.mode?.startsWith(VIDEO_MODE_PREFIX) || r.mode === "upscale") return true;
  if (r.prompt?.startsWith("[video]")) return true;
  // a model run says its kind (a pending / failed one has no output to tell it by)
  if (readRunParams(r.params)?.kind === "video") return true;
  const url = r.image_urls?.[0];
  return !!url && /\.(mp4|webm)(\?|$)/i.test(url);
}

type WithParams = { mode?: string | null; params?: Record<string, unknown> | null };
const posUsd = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** A Wan 3.0 generation (/api/video stamps params.wan) — BYOK on Atlas. Also an upscale, (2026-10-04)
 *  a carousel slide (mode "carousel" / params.carousel) and (2026-10-06) a model run (mode "model" /
 *  params.run): params.atlasUsd is its BYOK line, slide 1's params.analysisUsd the reading's app
 *  spend — never priced as RunPod. */
export function isWanRow(r: WithParams): boolean {
  return (
    !!r.params?.wan ||
    readUpscaleParams(r.params) !== null ||
    isCarouselRow({ mode: r.mode, params: r.params }) ||
    isModelRunRow({ mode: r.mode, params: r.params })
  );
}
/** Atlas's estimate for a Wan row's video: the user's own key, never app spend. */
export const wanAtlasUsd = (r: WithParams): number => posUsd(r.params?.atlasUsd);
/** Gemini's analysis before a Wan row (the app's OpenRouter key): app spend. */
export const wanAnalysisUsd = (r: WithParams): number => posUsd(r.params?.analysisUsd);

/** one row's APP $: exact when the webhook captured gpuSeconds, estimated
 *  otherwise. A Wan 3.0 row's video is $0 here (BYOK, like carousels) — its
 *  app spend is only the Gemini analysis that came before it, so History, the
 *  Costs ledger and totalUsd agree. */
export function rowUsd(r: SpendRow): number {
  if (isWanRow(r)) return wanAnalysisUsd(r);
  const sec = rowGpuSeconds(r.params);
  if (sec != null) return gpuUsd(sec);
  return gpuUsd(isVideoRow(r) ? DEFAULT_VIDEO_GPU_SEC : DEFAULT_IMAGE_GPU_SEC);
}

function summarizeSpend(rows: Row[], carouselCount = 0): SpendSummary {
  let totalUsd = 0;
  let imageCount = 0;
  let videoCount = 0;
  let wanVideoCount = 0;
  let wanVideoUsd = 0;
  let capturedSec = 0;
  let capturedN = 0;
  for (const r of rows) {
    if (isWanRow(r)) {
      wanVideoCount++;
      wanVideoUsd += wanAtlasUsd(r); // the user's Atlas key — its own line
      totalUsd += wanAnalysisUsd(r); // Gemini, on the app's key
      continue;
    }
    const video = isVideoRow(r);
    if (video) videoCount++;
    else imageCount++;
    const sec = rowGpuSeconds(r.params);
    if (sec != null) {
      totalUsd += gpuUsd(sec);
      if (!video) {
        capturedSec += sec;
        capturedN++;
      }
    } else {
      totalUsd += gpuUsd(video ? DEFAULT_VIDEO_GPU_SEC : DEFAULT_IMAGE_GPU_SEC);
    }
  }
  // carousels are BYOK (Phase Z3): Atlas bills the user's own key directly,
  // so slides are NOT app spend — carouselCount stays for context only
  return {
    totalUsd,
    imageCount,
    videoCount,
    carouselCount,
    wanVideoCount,
    wanVideoUsd,
    combinedUsd: totalUsd + wanVideoUsd,
    avgImageGpuSec: capturedN > 0 ? capturedSec / capturedN : null,
    loaded: true,
  };
}

export function useSpend(days = 7): SpendSummary & { refresh: () => void } {
  const [sum, setSum] = useState<SpendSummary>(EMPTY);

  const refresh = useCallback(() => {
    (async () => {
      const supabase = createClient();
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      // paged: PostgREST clamps at 1,000 rows and busy weeks exceed that —
      // an unpaged read silently halved the spend figure. Archived rows are not
      // counted (phase-ag, 2026-09-26): their spend is recorded once in
      // archive/image-pipeline/ARCHIVED_SPEND_2026-09-26.md, not in the app.
      const [gens, carouselRes] = await Promise.all([
        pageAll<Row>((from, to) =>
          supabase
            .from("generations")
            .select("mode, prompt, params, image_urls")
            .eq("status", "completed")
            .is("archived_at", null)
            .gte("created_at", since)
            .order("created_at")
            .range(from, to),
        ),
        // pre-migration safe: a missing carousel_slides table just counts 0
        supabase
          .from("carousel_slides")
          .select("id", { count: "exact", head: true })
          .eq("status", "done")
          .gte("completed_at", since)
          .then((r) => r, () => ({ count: 0 })),
      ]);
      setSum(summarizeSpend(gens, (carouselRes as { count: number | null }).count ?? 0));
    })();
  }, [days]);

  useEffect(() => {
    refresh();
    window.addEventListener("credits-changed", refresh);
    return () => window.removeEventListener("credits-changed", refresh);
  }, [refresh]);

  return { ...sum, refresh };
}
