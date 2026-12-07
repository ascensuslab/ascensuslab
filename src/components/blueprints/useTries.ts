"use client";

// The blueprint page's tries: each Generate is a one-step run (the Playground's path); its result is the generations
// row whose params.workflow.runId is the try's id. Read straight from the database (RLS select-own) — the run's row
// once it exists, else the run itself (a run that failed before making a row). Re-read every 5 s while one works; the
// minute reconcile catches a missed webhook. OS2 (2026-12-03): a try may also be an older output with no run (an old Wan
// bar video, a Qwen swap opened in the Studio): its id is the row's own; a run's step rows (FG1 `final: false`) never
// stand for its result.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { tryViewsOf, type TryRow, type TryRunRow, type TryView } from "./triesView";

export type { TryView };

const POLL_MS = 5_000;
const RECONCILE_MS = 60_000;

async function readTries(ids: readonly string[]): Promise<Record<string, TryView>> {
  const db = createClient();
  const [rows, runs, own] = await Promise.all([
    db.from("generations").select("id, status, image_urls, error, run_id:params->workflow->>runId, final:params->workflow->final").in("params->workflow->>runId", ids as string[]),
    db.from("workflow_runs").select("id, status, error").in("id", ids as string[]),
    db.from("generations").select("id, status, image_urls, error").in("id", ids as string[]),
  ]);
  if (rows.error) throw new Error(rows.error.message);
  return tryViewsOf((runs.data ?? []) as TryRunRow[], (own.data ?? []) as TryRow[], (rows.data ?? []) as unknown as TryRow[]);
}

const MAX_MISSING_TRIES = 3;

/** every try's state by its id (a try with nothing read yet is absent: still sending) */
export function useTries(ids: readonly string[]): { byId: Record<string, TryView>; refresh: () => void } {
  const [byId, setById] = useState<Record<string, TryView>>({});
  const settled = useRef<Set<string>>(new Set());
  const missing = useRef<Record<string, number>>({});
  const key = ids.join(",");
  const lastReconcile = useRef(0);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => {
    missing.current = {};
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const round = async () => {
      const want = list.filter((id) => !settled.current.has(id) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES);
      if (!want.length) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const got = await readTries(want);
        if (!live) return;
        for (const id of want) {
          const v = got[id];
          if (!v) {
            missing.current[id] = (missing.current[id] ?? 0) + 1;
          } else {
            delete missing.current[id];
            if (v.status === "done" || v.status === "failed") settled.current.add(id);
          }
        }
        if (Object.keys(got).length) setById((prev) => ({ ...prev, ...got }));
        const working = want.some((id) => !settled.current.has(id) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES);
        if (working && Date.now() - lastReconcile.current > RECONCILE_MS) {
          lastReconcile.current = Date.now();
          void fetch("/api/reconcile", { method: "POST" }).catch(() => {});
        }
        if (working) {
          if (timer) clearTimeout(timer);
          timer = setTimeout(round, POLL_MS);
        }
      } catch {
        if (live) {
          if (timer) clearTimeout(timer);
          timer = setTimeout(round, POLL_MS * 2);
        }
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

  return { byId, refresh };
}
