"use client";

// A tool try read from its run (CSW3): Cut-out and Depth map give a picture (their step's `url`), Prompt gives
// words (`text`); the run's stamp says what went in (this morning's helper stamps: `input` for a picture tool, `helper`
// for Neon — its pictures, template, model and her look). Read from the person's own rows (RLS select-own), every 2.5 s
// while one is running.

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { readHelperStamp, type HelperStamp } from "@/lib/studio/helper";
import { readToolStamp, type ToolStamp } from "@/lib/studio/helperTools";
import { SAM_CUTOUT_STEP } from "@/lib/studio/samCutout";

export type ToolView = {
  id: string;
  status: "running" | "done" | "failed";
  url: string | null;
  text: string | null;
  error: string | null;
  /** Cut-out, Depth map: the model and the picture in */
  input: ToolStamp | null;
  /** Prompt: what it was sent with */
  helper: HelperStamp | null;
};

const POLL_MS = 2500;
type RunRow = { id: string; status: string; error: string | null; params: { studio?: unknown } | null };
type StepRow = { run_id: string; key: string; status: string; outputs: Record<string, unknown> | null; error: string | null };

async function readViews(ids: readonly string[]): Promise<Record<string, ToolView>> {
  const sb = createClient();
  const [runs, steps] = await Promise.all([
    sb.from("workflow_runs").select("id, status, error, params").in("id", ids as string[]),
    sb.from("workflow_steps").select("run_id, key, status, outputs, error").in("run_id", ids as string[]),
  ]);
  if (runs.error) throw new Error(runs.error.message);
  const out: Record<string, ToolView> = {};
  for (const r of (runs.data ?? []) as RunRow[]) {
    const mine = ((steps.data ?? []) as StepRow[]).filter((s) => s.run_id === r.id);
    // SAM 3's Cut-out (12-02) has two steps: the cut-out is the last one's (`cut`), not the mask; a failure is its step's
    const step = mine.find((s) => s.key === SAM_CUTOUT_STEP) ?? mine[0];
    const failed = mine.find((s) => s.status === "failed") ?? step;
    const o = step?.outputs ?? {};
    const status = r.status === "done" ? "done" : r.status === "failed" || r.status === "cancelled" ? "failed" : "running";
    out[r.id] = {
      id: r.id,
      status,
      url: typeof o.url === "string" ? o.url : null,
      text: typeof o.text === "string" ? o.text.trim() : null,
      error: status === "failed" ? (failed?.error ?? r.error ?? "The run failed.") : null,
      input: readToolStamp(r.params?.studio),
      helper: readHelperStamp((r.params?.studio as { helper?: unknown } | undefined)?.helper),
    };
  }
  return out;
}

const MAX_MISSING_TRIES = 3;

/** every tool try's view by its run id (absent = not read yet) */
export function useToolViews(ids: readonly string[]): Record<string, ToolView> {
  const [byId, setById] = useState<Record<string, ToolView>>({});
  const settled = useRef<Set<string>>(new Set());
  const missing = useRef<Record<string, number>>({});
  const key = ids.join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const round = async () => {
      const want = list.filter((id) => !settled.current.has(id) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES);
      if (!want.length) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      let again = false;
      try {
        const got = await readViews(want);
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
        again = want.some((id) => !settled.current.has(id) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES);
      } catch {
        again = true;
      }
      if (live && again) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void round(), POLL_MS);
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
  }, [key]);
  return byId;
}
