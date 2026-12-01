"use client";

// The helper box (Create · Studio slices 2–3): open or folded (folded on a phone until opened), which tool shows, and
// every tool's state — Prompt (useHelper), Keyframe (useKeyframe), Cut-out and Depth (useImageTool). A tool filled from
// elsewhere (Try this example, a result's inputs, a call opened from History) opens the box on itself. `openCall` is how
// the composer hands over a helper run opened from History.

import { useCallback, useEffect, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { readHelperStamp } from "@/lib/studio/helper";
import { CUTOUT, DEPTH, isHelperToolKey, readToolStamp, type HelperToolKey } from "@/lib/studio/helperTools";
import type { StudioKind } from "@/lib/studio/play";
import { useHelper } from "./useHelper";
import { useImageTool } from "./useImageTool";
import { useKeyframe } from "./useKeyframe";
import { readJson, writeJson } from "./store";

const OPEN_KEY = "studio-helper:open";
const TOOL_KEY = "studio-helper:tool";

export function useHelperBox(kind: StudioKind, ctx: { characters: CharacterWithAssets[] | null; characterId: string | null; phone: boolean }) {
  const [open, setOpenState] = useState(true);
  const [tool, setToolState] = useState<HelperToolKey>("prompt");
  useEffect(() => {
    queueMicrotask(() => {
      const o = readJson(OPEN_KEY);
      setOpenState(typeof o === "boolean" ? o : !ctx.phone);
      const t = readJson(TOOL_KEY);
      if (isHelperToolKey(t)) setToolState(t);
    });
    // ctx.phone: read once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setOpen = useCallback((v: boolean) => {
    setOpenState(v);
    writeJson(OPEN_KEY, v);
  }, []);
  const setTool = useCallback((t: HelperToolKey) => {
    setToolState(t);
    writeJson(TOOL_KEY, t);
  }, []);
  const showPrompt = useCallback(() => {
    setOpen(true);
    setTool("prompt");
  }, [setOpen, setTool]);
  const showCutout = useCallback(() => {
    setOpen(true);
    setTool("cutout");
  }, [setOpen, setTool]);
  const showDepth = useCallback(() => {
    setOpen(true);
    setTool("depth");
  }, [setOpen, setTool]);

  const prompt = useHelper(kind, { characters: ctx.characters, characterId: ctx.characterId, show: showPrompt });
  const kf = useKeyframe(kind);
  const cut = useImageTool(kind, CUTOUT, { show: showCutout });
  const depth = useImageTool(kind, DEPTH, { show: showDepth });

  /** a helper run opened from History (its params.studio) → shown in its tool; the toast's words */
  const openCall = (st: Record<string, unknown>, runId: string): string => {
    const t = readToolStamp(st);
    if (t) {
      (t.tool === "cutout" ? cut : depth).restore(t, runId);
      return "In the helper box: its picture and what came out.";
    }
    const h = readHelperStamp(st.helper);
    if (!h) throw new Error("That call does not hold what was sent.");
    prompt.restore(h, runId);
    return "In the helper box: its model, template, pictures and answer.";
  };

  return { open, setOpen, tool, setTool, prompt, kf, cut, depth, openCall };
}
export type HelperBoxApi = ReturnType<typeof useHelperBox>;
