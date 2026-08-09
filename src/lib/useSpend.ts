"use client";

// Live $-spend over a window (usd billing mode): sums real gpuSeconds where
// the webhook captured them, estimates the rest, adds a flat per-describe
// figure. Powers the top-bar "$ this week" chip and the Costs page summary.
// Refreshes on the same "credits-changed" event the balance uses (fired after
// every submit/refund), so the chip moves as work lands.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import {
  DEFAULT_IMAGE_GPU_SEC,
  DEFAULT_VIDEO_GPU_SEC,
  EST_DESCRIBE_USD,
  gpuUsd,
  rowGpuSeconds,
} from "@/lib/pricing";

export type SpendSummary = {
  totalUsd: number;
  imageCount: number;
  videoCount: number;
  describeCount: number;
  /** finished carousel slides (Atlas, flat-priced — not RunPod rows) */
  carouselCount: number;
  /** avg captured gpu seconds per completed image (null until any captured) */
  avgImageGpuSec: number | null;
  loaded: boolean;
};

const EMPTY: SpendSummary = {
  totalUsd: 0,
  imageCount: 0,
  videoCount: 0,
  describeCount: 0,
  carouselCount: 0,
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
  if (r.mode?.startsWith(VIDEO_MODE_PREFIX)) return true;
  if (r.prompt?.startsWith("[video]")) return true;
  const url = r.image_urls?.[0];
  return !!url && /\.(mp4|webm)(\?|$)/i.test(url);
}

/** one row's $: exact when the webhook captured gpuSeconds, estimated otherwise */
export function rowUsd(r: SpendRow): number {
  const sec = rowGpuSeconds(r.params);
  if (sec != null) return gpuUsd(sec);
  return gpuUsd(isVideoRow(r) ? DEFAULT_VIDEO_GPU_SEC : DEFAULT_IMAGE_GPU_SEC);
}

export function summarizeSpend(
  rows: Row[],
  describeCount: number,
  carouselCount = 0,
): SpendSummary {
  let totalUsd = 0;
  let imageCount = 0;
  let videoCount = 0;
  let capturedSec = 0;
  let capturedN = 0;
  for (const r of rows) {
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
  totalUsd += describeCount * EST_DESCRIBE_USD;
  // carousels are BYOK (Phase Z3): Atlas bills the user's own key directly,
  // so slides are NOT app spend — carouselCount stays for context only
  return {
    totalUsd,
    imageCount,
    videoCount,
    describeCount,
    carouselCount,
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
      // an unpaged read silently halved the spend figure
      const [gens, { count: dCount }, carouselRes] = await Promise.all([
        pageAll<Row>((from, to) =>
          supabase
            .from("generations")
            .select("mode, prompt, params, image_urls")
            .eq("status", "completed")
            .gte("created_at", since)
            .order("created_at")
            .range(from, to),
        ),
        supabase
          .from("describes")
          .select("id", { count: "exact", head: true })
          .gte("created_at", since),
        // pre-migration safe: a missing carousel_slides table just counts 0
        supabase
          .from("carousel_slides")
          .select("id", { count: "exact", head: true })
          .eq("status", "done")
          .gte("completed_at", since)
          .then((r) => r, () => ({ count: 0 })),
      ]);
      setSum(summarizeSpend(gens, dCount ?? 0, (carouselRes as { count: number | null }).count ?? 0));
    })();
  }, [days]);

  useEffect(() => {
    refresh();
    window.addEventListener("credits-changed", refresh);
    return () => window.removeEventListener("credits-changed", refresh);
  }, [refresh]);

  return { ...sum, refresh };
}
