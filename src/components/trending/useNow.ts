"use client";

// Trending (2026-09-30) — a clock for "updated 2 min ago": the time now, re-read every `ms`.

import { useEffect, useState } from "react";

export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
