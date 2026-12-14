"use client";

// Character swap's tries, read back (CSW1): each press is one run whose steps say everything the try shows (the run view,
// GET /api/workflows/runs/<id> — its steps with what went in and what came out). A run still working is read again every
// 4 s; a finished one once. `start` sends a press or a Swap again (POST /api/studio/swap); a missing key opens its dialog.

import { useCallback, useEffect, useRef, useState } from "react";
import { getRunViews, getRunViewsFirst, WorkflowsApiError } from "@/lib/workflows/client";
import type { SavedSeed } from "@/lib/saved/rowsOfFiles";
import { invalidate } from "@/lib/clientCache";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import type { RunView } from "@/lib/workflows/types";
import type { ProviderId } from "@/lib/providers";
import { withSession } from "@/lib/studio/session";
import { finishedOf, forgetFinished, keepFinished } from "./finishedViews";

const POLL_MS = 4_000;
const MAX_MISSING_TRIES = 6;
// SS1: a run paused before the swap rests too (no reading while it waits); refresh(id) reads it again once it goes on
const ended = (v: RunView | undefined) => v?.status === "done" || v?.status === "failed" || v?.status === "cancelled" || v?.status === "paused";
/** SV-seed (2026-12-14): `saved` = the Saved tags' first paint the hook's FIRST views read brought (getRunViewsFirst —
 *  the only read that asks for it; polls and later reads never do), for useSavedFiles; null until then / when none */
export function useSwapViews(ids: readonly string[]): { byId: Record<string, RunView>; refresh: (id?: string) => void; saved: SavedSeed | null } {
  const [byId, setById] = useState<Record<string, RunView>>(() => finishedOf(ids));
  const seen = useRef<Record<string, RunView>>(byId);
  const missing = useRef<Record<string, number>>({});
  const [saved, setSaved] = useState<SavedSeed | null>(null);
  const firstAsked = useRef(false);
  const [tick, setTick] = useState(0);
  const refresh = useCallback((id?: string) => {
    if (id) {
      delete seen.current[id];
      delete missing.current[id];
      forgetFinished(id);
    } else {
      missing.current = {};
    }
    setTick((t) => t + 1);
  }, []);
  const key = ids.join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (fn: () => void) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fn, POLL_MS);
    };
    // what this tab already holds finished: shown at once, never asked again
    const known = finishedOf(list.filter((id) => !seen.current[id]));
    if (Object.keys(known).length) {
      seen.current = { ...seen.current, ...known };
      queueMicrotask(() => live && setById((m) => ({ ...m, ...known })));
    }
    const round = async () => {
      const want = list.filter((id) => !ended(seen.current[id]) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES);
      if (!want.length) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const got = await readViews(want, firstAsked, setSaved);
      if (!live) return;
      if (got) {
        const next: Record<string, RunView> = {};
        for (const id of want) {
          const v = got[id];
          if (v) {
            next[id] = v;
            delete missing.current[id];
          } else {
            missing.current[id] = (missing.current[id] ?? 0) + 1;
          }
        }
        if (Object.keys(next).length) {
          keepFinished(next);
          seen.current = { ...seen.current, ...next };
          setById((m) => ({ ...m, ...next }));
        }
      }
      if (want.some((id) => !ended(seen.current[id]) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES)) {
        schedule(() => void round());
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void round();
    };
    document.addEventListener("visibilitychange", onVisible);
    void round();
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
    };
  }, [key, tick]);
  return { byId, refresh, saved };
}

/** SV-seed: a views read — the hook's FIRST one (`firstAsked` not set yet; set as it starts) asks for the Saved seed
 *  and keeps it (also when the effect that asked has ended, as under StrictMode: the seed is the hook's, not the
 *  round's); every other read is getRunViews as before. null = the read failed. */
export async function readViews(want: readonly string[], firstAsked: { current: boolean }, keep: (seed: SavedSeed) => void): Promise<Record<string, RunView> | null> {
  if (firstAsked.current) return getRunViews(want).catch(() => null);
  firstAsked.current = true;
  const got = await getRunViewsFirst(want).catch(() => null);
  if (got?.saved) keep(got.saved);
  return got ? got.views : null;
}

/** POST /api/studio/swap (DG1: or Describe & generate's /api/studio/describe) → null when the run is on its way, else why
 *  not (a missing key opens its dialog); `made` false = the route refused it (a 4xx answer: every refusal comes before
 *  the run's row), so no run has that id */
export async function startSwap(body: Record<string, unknown>, route: "/api/studio/swap" | "/api/studio/describe" | "/api/studio/krea2" | "/api/studio/qwen21" = "/api/studio/swap"): Promise<{ why: string; made: boolean } | null> {
  try {
    const res = await fetch(route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(withSession(body)) });
    const b = (await res.json().catch(() => null)) as { error?: string; missing?: unknown; status?: string; steps?: { error?: string | null }[] } | null;
    if (!res.ok) {
      const missing = Array.isArray(b?.missing) ? (b.missing.filter((x) => typeof x === "string") as ProviderId[]) : [];
      if (res.status === 428 && missing[0]) openProviderKeyDialog(missing[0]);
      throw new WorkflowsApiError(res.status, b?.error ?? `HTTP ${res.status}`);
    }
    invalidate("wf:runs");
    if (b?.status === "failed" || b?.status === "cancelled") return { why: b.steps?.find((x) => x.error)?.error ?? "The run failed.", made: true };
    return null;
  } catch (e) {
    const refused = e instanceof WorkflowsApiError && e.status >= 400 && e.status < 500;
    return { why: e instanceof Error ? e.message : String(e), made: !refused };
  }
}
