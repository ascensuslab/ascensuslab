"use client";

// VC1 · the Studio's side of the bar's video cut: the videos of its bar that the content menu may cut (registered while
// the Studio is mounted — contentMenu/inputCut.ts), the cut editor open on one (CutPick.tsx), and where its cut goes.
// The page hands the list (StudioPlay: the bar's own pictures in every engine, Seedance creative's reference videos);
// the cut is put through the list as it is THEN, so a video taken out of the bar while it was being cut is not put back.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { fileKeyOf } from "@/components/contentMenu/contentModel";
import { useInputCut } from "@/components/contentMenu/inputCut";
import type { StudioPic } from "@/lib/studio/play";
import { CutPick, type CutAsk } from "./CutPick";

/** one video of the bar that can be cut: the input, its place's limit (seconds; null = none), where its cut goes */
export type CutInput = { pic: StudioPic; limit: number | null; put: (cut: StudioPic) => void };

/** the cut editor (null while closed) — the page draws it */
export function useCutInputs(inputs: readonly CutInput[]): ReactNode {
  const [ask, setAsk] = useState<CutAsk | null>(null);
  const now = useRef(inputs);
  useEffect(() => {
    now.current = inputs;
  }, [inputs]);
  useInputCut((url) => {
    const key = fileKeyOf(url);
    const it = key ? now.current.find((i) => i.pic.kind === "video" && fileKeyOf(i.pic.url) === key) : undefined;
    if (!it) return null;
    const from = it.pic.url;
    return () =>
      setAsk({
        pic: it.pic,
        limit: it.limit,
        put: (cut) => {
          const here = now.current.find((i) => i.pic.url === from);
          if (!here) return false;
          here.put(cut);
          return true;
        },
      });
  });
  const close = useCallback(() => setAsk(null), []);
  return ask ? <CutPick key={ask.pic.url} ask={ask} onClose={close} /> : null;
}
