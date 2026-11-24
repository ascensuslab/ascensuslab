"use client";

// The blueprint page's tries: each Generate is a one-step run (the Playground's path); its result is the generations
// row whose params.workflow.runId is the try's id. Read straight from the database (RLS select-own) — the run's row
// once it exists, else the run itself (a run that failed before making a row). Re-read every 5 s while one works; the
// minute reconcile catches a missed webhook.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { kindOfUrl } from "@/lib/blueprints/model";

export type TryView = { id: string; status: "working" | "done" | "failed"; url: string | null; kind: "image" | "video"; error: string | null };

const POLL_MS = 5_000;
const RECONCILE_MS = 60_000;

type Row = { id: string; status: string; image_urls: string[] | null; error: string | null; params: { workflow?: { runId?: string } } | null };
type RunRow = { id: string; status: string; error: string | null };

async function readTries(ids: readonly string[]): Promise<Record<string, TryView>> {
  const db = createClient();
  const [rows, runs] = await Promise.all([
    db.from("generations").select("id, status, image_urls, error, params").in("params->workflow->>runId", ids as string[]),
    db.from("workflow_runs").select("id, status, error").in("id", ids as string[]),
  ]);
  if (rows.error) throw new Error(rows.error.message);
  const out: Record<string, TryView> = {};
  for (const r of (runs.data ?? []) as RunRow[]) {
    const ended = r.status === "failed" || r.status === "cancelled";
    out[r.id] = { id: r.id, status: ended ? "failed" : "working", url: null, kind: "image", error: ended ? (r.error ?? "The run failed.") : null };
  }
  for (const r of (rows.data ?? []) as Row[]) {
    const id = r.params?.workflow?.runId;
    if (!id) continue;
    const url = r.image_urls?.find((u) => typeof u === "string" && !!u) ?? null;
    const status = r.status === "completed" && url ? "done" : r.status === "failed" ? "failed" : "working";
    out[id] = { id, status, url, kind: url ? kindOfUrl(url) : "image", error: status === "failed" ? (r.error ?? "The run failed.") : null };
  }
  return out;
}

/** every try's state by its id (a try with nothing read yet is absent: still sending) */
export function useTries(ids: readonly string[]): { byId: Record<string, TryView>; refresh: () => void } {
  const [byId, setById] = useState<Record<string, TryView>>({});
  const key = ids.join(",");
  const lastReconcile = useRef(0);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const round = async () => {
      try {
        const got = await readTries(list);
        if (!live) return;
        setById((prev) => ({ ...prev, ...got }));
        const working = list.some((id) => !got[id] || got[id].status === "working");
        if (working && Date.now() - lastReconcile.current > RECONCILE_MS) {
          lastReconcile.current = Date.now();
          void fetch("/api/reconcile", { method: "POST" }).catch(() => {});
        }
        if (working) timer = setTimeout(round, POLL_MS);
      } catch {
        if (live) timer = setTimeout(round, POLL_MS * 2);
      }
    };
    void round();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [key, tick]);

  return { byId, refresh };
}
