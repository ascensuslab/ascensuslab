"use client";
// While a list surface shows in-flight slides, sweep-settle them: one batched
// POST /api/carousels/settle per tick, then refetch the caller's rows. This is
// what fills bulk-fired sets in WITHOUT opening each one — webhooks do it
// instantly on prod, the sweep covers local dev and expired webhook retries.
// Stops itself on 428 (no Atlas key — the page already shows the key panel).

import { useEffect, useRef } from "react";

const TICK_MS = 5000;

export function useSettleSweep(active: boolean, refetch: () => void) {
  const noKeyRef = useRef(false);
  const busyRef = useRef(false);
  useEffect(() => {
    if (!active || noKeyRef.current) return;
    let stopped = false;
    const sweep = async () => {
      if (busyRef.current) return; // a slow sweep skips the next tick, never stacks
      busyRef.current = true;
      try {
        const res = await fetch("/api/carousels/settle", { method: "POST" });
        if (res.status === 428) { noKeyRef.current = true; return; }
        if (res.ok) refetch();
      } catch { /* transient — next tick */ } finally {
        busyRef.current = false;
      }
    };
    void sweep();
    const t = setInterval(() => { if (!stopped) void sweep(); }, TICK_MS);
    return () => { stopped = true; clearInterval(t); };
  }, [active, refetch]);
}
