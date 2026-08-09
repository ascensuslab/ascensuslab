"use client";
// Hook side of the carousel engine: subscribe, load once, auto-start once,
// poll every 2.5 s while anything is in flight, 1 s tick for elapsed clocks.
import { useEffect, useState, useSyncExternalStore } from "react";
import { getCarouselEngine } from "./carouselEngineCore";

export function useCarouselEngine(carouselId: string) {
  const engine = getCarouselEngine(carouselId);
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);

  useEffect(() => {
    queueMicrotask(() => {
      void engine.load().then(() => engine.maybeStart());
    });
  }, [engine]);

  const active = snap.analyzing || snap.slides.some((s) => s.status === "generating");
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void engine.poll(), 2500);
    return () => clearInterval(t);
  }, [active, engine]);

  return { engine, snap };
}

/** 1 s clock while a run is visible — the timestamp lives in state so render
 *  never calls Date.now() (react-compiler: no impure calls during render) */
export function useTick(active: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    queueMicrotask(() => setNow(Date.now()));
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}
