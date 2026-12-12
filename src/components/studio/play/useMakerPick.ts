"use client";

// A picture model picked in a bar, and the reading models it may list (DG7c's logic, shared by Describe & generate and,
// CM1 2026-12-12, the Carousel: "we should have freedom to … change the models"). Moved here from useDescribePress
// unchanged:
//   useMakerPick(on, id)  the maker a picked id runs: one of generators' MAKERS (its table entry), else read from the
//                         model's own schema (readModelInfo → studioFieldsOf → makerFromModel); a "W*H" model's sizes
//                         from its schema (useSeedreamSizes); the qualities it offers. `state`: "ok" · "reading" (the
//                         schema not read yet) · "none" (it takes no reference pictures).
//   useLlms(on)           the OpenRouter models that see pictures, read once a visit (the Describe with menu's list)

import { useEffect, useState } from "react";
import { swapQualitiesOf, type SwapQuality } from "@/lib/studio/characterSwap";
import { MAKERS, makerFromModel, makerOf, ratioQualities, type Maker } from "@/lib/describeGenerate/generators";
import { readModelInfo } from "@/lib/models/readInfo";
import type { LlmEntry } from "@/lib/models/types";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { useSeedreamSizes } from "./swap/useSwapPress";

type Opt = { value: string | number; label: string };

/** DG7c: the OpenRouter models that see pictures, read once a visit */
let llmsOnce: Promise<LlmEntry[]> | null = null;
const loadLlms = (): Promise<LlmEntry[]> => {
  llmsOnce ??= fetch("/api/models?providers=openrouter&kind=llm&all=1", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`models: ${r.status}`))))
    .then((a: { models?: LlmEntry[] }) => (a.models ?? []).filter((m) => m.kind === "llm" && m.vision))
    .catch(() => {
      llmsOnce = null;
      return [];
    });
  return llmsOnce;
};

/** the OpenRouter models that see pictures (null = not read yet) */
export function useLlms(on: boolean): LlmEntry[] | null {
  const [llms, setLlms] = useState<LlmEntry[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void loadLlms().then((l) => live && setLlms(l));
    return () => { live = false; };
  }, [on]);
  return llms;
}

export type MakerPick = {
  maker: Maker;
  /** one of MAKERS (no spec to send) */
  tabled: boolean;
  state: "ok" | "reading" | "none";
  /** a "wh" model's sizes (null = being read; not a "wh" model: null too) */
  options: Opt[] | null;
  /** the qualities it offers ([] = it picks its own size) */
  qualities: SwapQuality[];
};

/** the maker of a picked id (DG7c) */
export function useMakerPick(on: boolean, id: string): MakerPick {
  const tabled = MAKERS.some((m) => m.id === id);
  const [read, setRead] = useState<{ id: string; maker: Maker | null } | null>(null);
  useEffect(() => {
    if (!on || tabled || read?.id === id) return;
    let live = true;
    readModelInfo(id)
      // the fields as the Image Studio offers them (free "W*H" sizes and Wan 2.7's 1K / 2K become lists of sizes)
      .then((a) => live && setRead({ id, maker: a?.model ? makerFromModel({ ...a.model, fields: studioFieldsOf(id, a.model.fields, "image") }) : null }))
      .catch(() => live && setRead({ id, maker: null }));
    return () => { live = false; };
  }, [on, tabled, id, read?.id]);
  const readMaker = !tabled && read?.id === id ? read.maker : undefined;
  const maker: Maker = tabled ? makerOf(id) : (readMaker ?? { ...makerOf(""), id, name: id.split("/").slice(1).join(" ") });
  const state: MakerPick["state"] = tabled ? "ok" : readMaker === undefined ? "reading" : readMaker === null ? "none" : "ok";
  const wh = maker.size === "wh";
  const whOptions = useSeedreamSizes(on && wh, maker.id);
  const options = wh ? whOptions : null;
  const qualities: SwapQuality[] = maker.size === "none" ? [] : !wh ? ratioQualities(maker) : whOptions?.length ? swapQualitiesOf(whOptions) : ["1K", "2K", "4K"];
  return { maker, tabled, state, options, qualities };
}
