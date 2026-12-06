"use client";

// The swap rows' live progress, read where the Feed's poll does not run: the Studio's Image stage (useImage folds ONE
// call into its 3 s run-view tick — no second timer) and History's run view (this hook, every SWAP_POLL_MS while a gpu
// step runs). Both ask GET /api/swap/status — the route settles / refreshes each row against the worker and answers its
// live progress (docs/SWAP_QWEN21.md). The Feed keeps its own poll (useJobsFeed: the same route, merged onto its cards);
// no page mounts two of these for the same row.

import { useEffect, useState } from "react";
import { SWAP_POLL_MS } from "@/lib/jobs";
import { readProgress, type SwapProgress } from "@/lib/progressView";

/** the route's cap */
const MAX_IDS = 20;
/** one call gives up after this (the route's maxDuration is 30 s) */
const TIMEOUT_MS = 35_000;

const NONE: Readonly<Record<string, SwapProgress | null>> = Object.freeze({});

export type SwapLive = { status: string; progress: SwapProgress | null };

/** GET /api/swap/status for these row ids → id → { status, progress } (only the caller's own swap rows come back);
 *  null when the call failed (the next tick asks again). */
export async function fetchSwapProgress(ids: readonly string[]): Promise<Record<string, SwapLive> | null> {
  const list = [...new Set(ids.filter(Boolean))].slice(0, MAX_IDS);
  if (!list.length) return {};
  try {
    const res = await fetch(`/api/swap/status?ids=${list.join(",")}`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { rows?: { id?: unknown; status?: unknown; progress?: unknown }[] } | null;
    const out: Record<string, SwapLive> = {};
    for (const r of Array.isArray(body?.rows) ? body.rows : []) {
      if (typeof r.id !== "string") continue;
      out[r.id.toLowerCase()] = { status: typeof r.status === "string" ? r.status : "", progress: readProgress(r.progress) };
    }
    return out;
  } catch {
    return null;
  }
}

/** History's run view: the live progress of these swap rows (the running gpu steps' generation ids), polled every
 *  3 s while there are any — one call at a time; id → progress (null = in flight, nothing heard yet). */
export function useSwapProgress(ids: readonly string[]): Readonly<Record<string, SwapProgress | null>> {
  const key = [...new Set(ids.map((x) => x.toLowerCase()))].sort().join(",");
  const [got, setGot] = useState<{ key: string; map: Record<string, SwapProgress | null> }>({ key: "", map: {} });
  useEffect(() => {
    if (!key) return;
    let stop = false;
    let busy = false;
    const tick = async () => {
      if (busy || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
      busy = true;
      const r = await fetchSwapProgress(key.split(","));
      busy = false;
      if (stop || !r) return;
      const map: Record<string, SwapProgress | null> = {};
      for (const [id, v] of Object.entries(r)) map[id] = v.progress;
      setGot({ key, map });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    void tick();
    const t = setInterval(tick, SWAP_POLL_MS);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(t);
    };
  }, [key]);
  return got.key === key ? got.map : NONE;
}
