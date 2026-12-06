"use client";

// The blueprint page's tries: each Generate is a one-step run (the Playground's path); its result is the generations
// row whose params.workflow.runId is the try's id. Read straight from the database (RLS select-own) — the run's row
// once it exists, else the run itself (a run that failed before making a row). Re-read every 5 s while one works; the
// minute reconcile catches a missed webhook. OS2 (2026-12-03): a try may also be an older output with no run (an old Wan
// bar video, a Qwen swap opened in the Studio): its id is the row's own; a run's step rows (FG1 `final: false`) never
// stand for its result.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { kindOfUrl } from "@/lib/blueprints/model";

export type TryView = { id: string; status: "working" | "done" | "failed"; url: string | null; kind: "image" | "video"; error: string | null };

const POLL_MS = 5_000;
const RECONCILE_MS = 60_000;

type Row = { id: string; status: string; image_urls: string[] | null; error: string | null; params: { workflow?: { runId?: string; final?: boolean } } | null };
type RunRow = { id: string; status: string; error: string | null };

async function readTries(ids: readonly string[]): Promise<Record<string, TryView>> {
  const db = createClient();
  const [rows, runs, own] = await Promise.all([
    db.from("generations").select("id, status, image_urls, error, params").in("params->workflow->>runId", ids as string[]),
    db.from("workflow_runs").select("id, status, error").in("id", ids as string[]),
    db.from("generations").select("id, status, image_urls, error, params").in("id", ids as string[]),
  ]);
  if (rows.error) throw new Error(rows.error.message);
  const out: Record<string, TryView> = {};
  for (const r of (runs.data ?? []) as RunRow[]) {
    const ended = r.status === "failed" || r.status === "cancelled";
    out[r.id] = { id: r.id, status: ended ? "failed" : "working", url: null, kind: "image", error: ended ? (r.error ?? "The run failed.") : null };
  }
  const viewOf = (id: string, r: Row): TryView => {
    const url = r.image_urls?.find((u) => typeof u === "string" && !!u) ?? null;
    const status = r.status === "completed" && url ? "done" : r.status === "failed" ? "failed" : "working";
    return { id, status, url, kind: url ? kindOfUrl(url) : "image", error: status === "failed" ? (r.error ?? "The run failed.") : null };
  };
  for (const r of (own.data ?? []) as Row[]) out[r.id] = viewOf(r.id, r);
  for (const r of (rows.data ?? []) as Row[]) {
    const id = r.params?.workflow?.runId;
    if (!id) continue;
    // a step's row stands in only until the result's row exists
    if (r.params?.workflow?.final === false && out[id]?.url) continue;
    out[id] = viewOf(id, r);
  }
  return out;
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
