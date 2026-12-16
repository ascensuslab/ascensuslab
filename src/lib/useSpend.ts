"use client";

// Live $-spend over a window (usd billing mode): sums real gpuSeconds where the webhook captured them, estimates the
// rest. Powers the top-bar "$ this week" chip and the Costs page summary. Refreshes on the "credits-changed" event
// (fired after every submit / refund), so the chip moves as work lands.
// Atlas rows (Wan videos, upscales, carousel slides, model runs) bill the user's own key: their params.atlasUsd is counted
// on its own line (wanVideoUsd), never in totalUsd. Only the Gemini analysis before them (params.analysisUsd, the app's
// OpenRouter key — also an llm step's figure on a workflow's model run) is app spend, counted once.
// combinedUsd = totalUsd + wanVideoUsd — every key the account has had, deleted ones included (the chip shows it; Costs
// breaks it down per key).

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { isEditRow } from "@/lib/editedMediaModel";
import {
  DEFAULT_IMAGE_GPU_SEC,
  DEFAULT_VIDEO_GPU_SEC,
  gpuUsd,
  rowGpuSeconds,
} from "@/lib/pricing";
import { isVideoRow, isWanRow, wanAnalysisUsd, wanAtlasUsd, type SpendRow } from "@/lib/costLedger";
// The row rules live in lib/costLedger.ts (pure — the server's activity export reads them too, SR3); re-exported here
// for every reader that imports them from this file.
export { VIDEO_MODE_PREFIX, isVideoRow, isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd, type SpendRow } from "@/lib/costLedger";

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
  /** app spend + every Atlas key: totalUsd + wanVideoUsd (the "this week" chip) */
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

type Row = SpendRow;

function summarizeSpend(rows: Row[], carouselCount = 0): SpendSummary {
  let totalUsd = 0;
  let imageCount = 0;
  let videoCount = 0;
  let wanVideoCount = 0;
  let wanVideoUsd = 0;
  let capturedSec = 0;
  let capturedN = 0;
  for (const r of rows) {
    // LE5: an edit is no generation and spent nothing
    if (isEditRow(r)) continue;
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
  // carousels bill the user's own Atlas key, so slides are NOT app spend — carouselCount is for context only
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
      // paged: PostgREST clamps at 1,000 rows and busy weeks exceed that. Archived rows are not counted (their spend is
      // recorded once under archive/image-pipeline/).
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
