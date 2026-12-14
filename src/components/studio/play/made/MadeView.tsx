"use client";

// AM1 (2026-12-14): what the bar's "Already made" line opens — the originals' own view (MF1, OriginalFamily): the photo
// in the bar apart, what was made from it beside it, any one in THE Lightbox. On the page's body: the bar is its own
// stacking context. Loaded on the first View. A photo's own mark (AM2) opens the same view with that photo alone.

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import OriginalFamily from "@/components/originals/OriginalFamily";
import { outputsOfRuns, type MadeItem } from "@/components/originals/OriginalBox";
import { plainLbItem } from "@/components/lightbox/compareModel";
import { toast } from "@/components/ui/feedback";
import type { MadeSource } from "@/lib/studio/alreadyMade";

export default function MadeView({ sources, runs, onClose }: { sources: readonly MadeSource[]; runs: readonly string[]; onClose: () => void }) {
  const [outs, setOuts] = useState<MadeItem[] | null>(null);
  // as it was when opened: the line behind may change while a run ends
  const [opened] = useState({ sources, runs });
  const original = useMemo(() => opened.sources.map((s) => plainLbItem({ key: `am:${s.key}`, url: s.url, video: s.video, name: s.label || "Original" })), [opened]);
  useEffect(() => {
    let live = true;
    const one = opened.sources.length === 1 ? opened.sources[0] : null;
    outputsOfRuns(opened.runs, one ? { url: one.url, video: one.video, label: "Original", meta: one.video ? "The reel it was made from" : "The picture it was made from" } : null)
      .then((x) => live && setOuts(x))
      .catch((e: unknown) => {
        if (!live) return;
        setOuts([]);
        toast({ kind: "err", title: "What was made from it could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [opened]);
  return createPortal(<OriginalFamily original={original} outs={outs} where={opened.sources.length === 1 ? opened.sources[0].label : `${opened.sources.length} originals`} onClose={onClose} />, document.body);
}
