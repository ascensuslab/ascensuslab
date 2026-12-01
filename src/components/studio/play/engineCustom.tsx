"use client";

// The Engine menu's own rows (CSW1, 2026-12-01 — the Character swap handoff, section 3, in the menu's existing look:
// Bartolic, 2026-12-01, "the engine visual should stay the same … it looks better than whats in the designer version").
// Custom (Character swap; later more) and Tools (Keyframe · Cut-out · Depth map · Prompt (Neon)) are rows built like the
// model rows: the mark in the icon slot (a custom engine: the app's mark on a black tile; a tool: its line icon), the
// name, a tag and a price chip. Character swap's detail sits in the right pane like a family's models: its header, one
// real example (Yours → Her: the carousel tutorial's run of 30 Nov), "One press runs" with each step, its model and
// price as rows, and the line. CSW3: the tools are picks of the Image Studio (lib/studio/tools.ts, play/tools/); in the
// Video Studio they are listed with "Soon", as Character swap is until its video recipe is built.

import type { ReactNode } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import { CHARACTER_SWAP, SWAP_NAME, SWAP_PRICES, swapPressUsd, usd } from "@/lib/studio/characterSwap";
import { CAROUSEL_SWAP } from "@/lib/tutorials/carouselSwap";
import { TOOL_NAME, toolId } from "@/lib/studio/tools";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { Icon } from "@/components/blueprints/bits";
import { ToolIcon } from "./toolIcons";

export type EngineKindOf = "image" | "video";
export type ExtraRow = { id: string; name: string; tag: string; price: string; icon: ReactNode; custom: boolean; ready: boolean; why?: string };

/** the icon slot of a menu row (the provider marks' tile): the app's mark on black, or a tool's line icon */
export function ExtraMark({ row, size = 24 }: { row: Pick<ExtraRow, "custom" | "icon">; size?: number }) {
  return (
    <span className={`vp-mark ${row.custom ? "cs-own" : "cs-tool"}`} style={{ width: size, height: size }} aria-hidden>
      {row.custom ? <BrandMark size={Math.round(size * 0.62)} /> : row.icon}
    </span>
  );
}
export const CustomMark = ({ size = 24 }: { size?: number }) => <ExtraMark row={{ custom: true, icon: null }} size={size} />;

const TOOLS_WHERE = "In the Image Studio";
/** Custom: Character swap — the picture engine in the Image Studio; listed, not runnable yet, in the Video Studio */
export const customRows = (kind: EngineKindOf): ExtraRow[] => [
  kind === "image"
    ? { id: CHARACTER_SWAP, name: SWAP_NAME, tag: "Her, in your picture", price: `≈ ${usd(swapPressUsd(1))}`, icon: null, custom: true, ready: true }
    : { id: CHARACTER_SWAP, name: SWAP_NAME, tag: "Her, in your reel", price: "≈ $1.60", icon: null, custom: true, ready: false, why: "Character swap for reels comes next" },
];
/** Tools: picks of the Image Studio (CSW3); listed with "Soon" in the Video Studio */
export const toolRows = (kind: EngineKindOf = "image"): ExtraRow[] => {
  const ready = kind === "image";
  const why = ready ? undefined : TOOLS_WHERE;
  return [
    { id: toolId("keyframe"), name: TOOL_NAME.keyframe, tag: "A frame out of a reel", price: "Free", icon: ToolIcon.keyframe(14), custom: false, ready, why },
    { id: toolId("cutout"), name: TOOL_NAME.cutout, tag: "The background off", price: "$0.02", icon: ToolIcon.cutout(14), custom: false, ready, why },
    { id: toolId("depth"), name: TOOL_NAME.depth, tag: "How near each part is", price: usd(SWAP_PRICES.depth), icon: ToolIcon.depth(14), custom: false, ready, why },
    { id: toolId("neon"), name: TOOL_NAME.neon, tag: "Writes the prompt", price: `≈ ${usd(SWAP_PRICES.neon)}`, icon: Icon.spark(13), custom: false, ready, why },
  ];
};
export const extraMatches = (r: ExtraRow, needle: string) => `${r.name} ${r.tag}`.toLowerCase().includes(needle.toLowerCase());

/** one row of Custom or Tools, as a model row: the mark · the name over its tag and chips · a tick on the current pick */
export function ExtraRowView({ row, on, onPick }: { row: ExtraRow; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      aria-disabled={!row.ready}
      className={`bp-mrow vp-ver${on ? " on" : ""}${row.ready ? "" : " cs-soon"}`}
      title={row.ready ? row.name : row.why}
      onClick={() => row.ready && onPick()}
    >
      <ExtraMark row={row} />
      <span className="tx">
        <span className="n">{row.name}</span>
        <span className="vp-chips">
          <span className="md">{row.tag}</span>
          <span className="vp-chip price">{row.price}</span>
          {row.ready ? null : <span className="vp-chip">Soon</span>}
        </span>
      </span>
      <span className="ck">{on ? Icon.check(13) : null}</span>
    </button>
  );
}

const STEPS: Record<EngineKindOf, { icon: ReactNode; name: string; model: string; price: string }[]> = {
  image: [
    { icon: ToolIcon.depth(14), name: "Depth map", model: "Depth Anything V2", price: usd(SWAP_PRICES.depth) },
    { icon: Icon.spark(13), name: "Neon's paragraph", model: "Gemini 4 Neon", price: `≈ ${usd(SWAP_PRICES.neon)}` },
    { icon: ToolIcon.swap(14), name: "Swap", model: "Seedream 5.5 Edit", price: usd(SWAP_PRICES.swap) },
  ],
  video: [
    { icon: ToolIcon.keyframe(14), name: "Keyframe", model: "Gemini 4 Neon", price: "≈ $0.05" },
    { icon: ToolIcon.swap(14), name: "Swap", model: SWAP_NAME, price: `≈ ${usd(swapPressUsd(1))}` },
    { icon: ToolIcon.cutout(14), name: "Cut-out", model: "Bria RMBG 2.0", price: "$0.02" },
    { icon: Icon.spark(13), name: "Motion prompt", model: "Gemini 4 Neon", price: "≈ $0.05" },
    { icon: Icon.film(14), name: "Video", model: "Wan 3.0 Prime", price: "$0.126/s" },
  ],
};

/** Character swap's detail in the right pane (README 3), in the pane's own look */
export function SwapDetail({ kind }: { kind: EngineKindOf }) {
  const pic = (url: string, label: string) => (
    <span className="cs-ex">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed example */}
      <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" />
      <span className="t">{label}</span>
    </span>
  );
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{SWAP_NAME}</span>
          <span className="s">{kind === "image" ? `≈ ${usd(swapPressUsd(1))} a picture` : "≈ $1.60 an 11 s reel"}</span>
        </span>
      </div>
      <div className="cs-exrow" aria-label="An example: yours, then her">
        {pic(CAROUSEL_SWAP.source.url, "Yours")}
        <span className="cs-exgo" aria-hidden>
          {Icon.chevron(13)}
        </span>
        {pic(CAROUSEL_SWAP.result.url, "Her")}
      </div>
      <div className="bp-mgrp">One press runs</div>
      {STEPS[kind].map((x) => (
        <div key={x.name} className="bp-mrow vp-ver cs-step">
          <ExtraMark row={{ custom: false, icon: x.icon }} />
          <span className="tx">
            <span className="n">{x.name}</span>
            <span className="vp-chips">
              <span className="md">{x.model}</span>
              <span className="vp-chip price">{x.price}</span>
            </span>
          </span>
        </div>
      ))}
      <p className="vp-note">
        {kind === "image" ? "Every step stays in the try. Open one, change it, swap again." : "Every step stays in the try. Comes to the Video Studio next."}
      </p>
    </>
  );
}
