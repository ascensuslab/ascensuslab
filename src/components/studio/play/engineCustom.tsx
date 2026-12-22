"use client";

// The Engine menu's own rows (CSW1, 2026-12-01 — the Character swap handoff, section 3, in the menu's existing look:
// Bartolic, 2026-12-01, "the engine visual should stay the same … it looks better than whats in the designer version").
// Custom (Character swap; later more — Edit too since ED2: the Lightbox's editor) and Tools (Keyframe · Cut-out · Depth map · Prompt · Draw, DT1) are rows built like the
// model rows: the mark in the icon slot (a custom engine: the app's mark on a black tile; a tool: its line icon), the
// name, a tag and a price chip. Character swap's detail sits in the right pane like a family's models: its header, one
// real example (Yours → Her: the carousel tutorial's run of 30 Nov), "One press runs" with each step, its model and
// price as rows, and the line. CSW3: the tools are picks of the Image Studio (lib/studio/tools.ts, play/tools/); in the
// Video Studio they are listed with "In the Image Studio". CSW4: Character swap in the Video Studio is its own engine
// (lib/characterSwap/video.ts): "Her, in your reel", its pane lists the five steps with their prices.
// CB2 (2026-12-01, the owner: "It was supposed to be Nanobanana 2.0 dev with my specific prompts"): Carousel, right after
// Character swap in the Image Studio — "Her positions from one picture", ≈ $0.028 a slide; its pane says what one press
// runs (the read, ≈ $0.004, then one Nano Banana 2 edit per slide) and what goes in (a picture of her: a Character swap
// result or one of her pictures). CB1's Carousel (one swap per slide) is gone.

import type { ReactNode } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import { CAROUSEL_ENGINE, CAROUSEL_NAME, CHARACTER_SWAP, POSE_WRITER_NAME, SWAP_NAME, SWAP_PRICES, swapPressUsd, usd } from "@/lib/studio/characterSwap";
import { CAROUSEL_READ_MODEL, CAROUSEL_SLIDE_MODEL, CAROUSEL_WORDS, ENGINE_STYLES, GRID_COPY, STYLE_COPY } from "@/lib/studio/carouselEngine";
import { CAROUSEL_READ_USD, CAROUSEL_USD_PER_SLIDE } from "@/lib/carousel/types";
import { CAROUSEL_GRID_USD } from "@/lib/carousel/grid";
import { CAROUSEL_SWAP } from "@/lib/tutorials/carouselSwap";
import { DESCRIBE_ENGINE, DESCRIBE_NAME, DESCRIBE_PRICES, DESCRIBE_READER_NAME, DESCRIBE_WORDS, describePressUsd } from "@/lib/studio/describeEngine";
import { KREA2_ENGINE, KREA2_NAME, KREA2_WORDS, krea2PressUsd } from "@/lib/studio/krea2Engine";
import { KREA2_READER_NAME, KREA2_READER_USD } from "@/lib/krea2/template";
import { estKrea2Usd } from "@/lib/krea2/graph";
import { QWEN21_ENGINE, QWEN21_NAME, QWEN21_WORDS, QWEN21_WRITER_NAME, QWEN21_WRITER_USD, qwen21PressUsd } from "@/lib/studio/qwen21Engine";
import { QWEN21_DEFAULT_STEPS } from "@/lib/qwen21/constants";
import { estSwapUsd } from "@/lib/pricing";
import { TOOL_NAME, toolId } from "@/lib/studio/tools";
import { EDIT_WORDS } from "@/lib/studio/edit";
import { SWAP_VIDEO_NAME, VIDEO_PRICES, swapPartUsd } from "@/lib/characterSwap/video";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { VOICE_ENGINE, VOICE_NAME, VOICE_WORDS, voiceMenuPrice } from "@/lib/studio/voiceEngine";
import { LIP_MODELS } from "@/lib/voiceEngine/model";
import { SC_ENGINE, SC_NAME, SC_WORDS } from "@/lib/studio/seedanceCreative";
import { SC_NEON_PRICE } from "@/lib/seedanceCreative/model";
import { HW_ENGINE, HW_NAME, HW_WORDS } from "@/lib/studio/happywanEngine";
import { HW_480_USD_PER_S, HW_CLIP_MAX_S, HW_CONTROLS, controlUsdOf, hwMenuPrice, type HwControl } from "@/lib/happywan/model";

/** SC1: Seedance 2.5 Reference-to-video at 720p on Atlas (the catalog, 12-12) */
const SC_VIDEO_PRICE = "720p ≈ $0.25/s";
import { Icon } from "@/components/blueprints/bits";
import { ToolIcon } from "./toolIcons";

export type EngineKindOf = "image" | "video";
/** `chip`: what a row that is not ready says ("Soon" when none); `tip`: the hover of a ready row (its name when none);
 *  `testing`: a custom engine still being tried (TESTING_ENGINES) */
export type ExtraRow = { id: string; name: string; tag: string; price: string; icon: ReactNode; custom: boolean; ready: boolean; why?: string; chip?: string; tip?: string; testing?: boolean; tile?: "edit" };

/** the icon slot of a menu row (the provider marks' tile): the app's mark on black, or a tool's line icon; ED4: Edit's own
 *  tile (`tile: "edit"`) = its sliders on a blue tile (the app's accent) */
export function ExtraMark({ row, size = 24 }: { row: Pick<ExtraRow, "custom" | "icon" | "tile">; size?: number }) {
  if (row.tile === "edit")
    return (
      <span className="vp-mark cs-own cs-edit" style={{ width: size, height: size }} aria-hidden>
        {ToolIcon.edit(Math.round(size * 0.62))}
      </span>
    );
  return (
    <span className={`vp-mark ${row.custom ? "cs-own" : "cs-tool"}`} style={{ width: size, height: size }} aria-hidden>
      {row.custom ? <BrandMark size={Math.round(size * 0.62)} /> : row.icon}
    </span>
  );
}
export const CustomMark = ({ size = 24 }: { size?: number }) => <ExtraMark row={{ custom: true, icon: null }} size={size} />;
/** ED4 (2026-12-21, the owner: "make the edit custom engine a different icon in custom engines and different color") */
export const EditMark = ({ size = 24 }: { size?: number }) => <ExtraMark row={{ custom: true, icon: null, tile: "edit" }} size={size} />;

const TOOLS_WHERE = "In the Image Studio";
/** TT1 (2026-12-14, the owner: "add testing tag on carousel and krea2, and on video add it to dubbing and seedance
 *  creative, whats testing should be lower so whats not testing is shows higher on custom engines"): these custom engines
 *  wear the pickers' "Testing" tag and are listed after the finished ones. An engine that is finished leaves this list. */
export const TESTING_ENGINES: ReadonlySet<string> = new Set([CAROUSEL_ENGINE, KREA2_ENGINE, VOICE_ENGINE, SC_ENGINE]);
/** the finished engines first, then the testing ones, each group in its listed order */
const testingLast = (rows: ExtraRow[]): ExtraRow[] => {
  const marked = rows.map((r) => (TESTING_ENGINES.has(r.id) ? { ...r, testing: true } : r));
  return [...marked.filter((r) => !r.testing), ...marked.filter((r) => r.testing)];
};
/** Custom: Character swap — the picture engine in the Image Studio, the reel engine in the Video Studio (CSW4); CB2: the
 *  Carousel (the Nano Banana carousel) after it in the Image Studio; TT1: the testing ones last */
export const customRows = (kind: EngineKindOf, o: { voice?: boolean } = {}): ExtraRow[] =>
  kind === "image" ? [...imageCustom(), EDIT_ROW] : videoCustom(o);
/** ED2: the Lightbox's editor (body, mesh, skin; a picture or a video) — a custom engine whose id is the tool's; ED4
 *  (2026-12-21, the owner: "show it at the bottom of custom engines always"): always the Image Studio's last row, after
 *  the testing ones, on its own tile */
const EDIT_ROW: ExtraRow = { id: toolId("edit"), name: TOOL_NAME.edit, tag: EDIT_WORDS.tag, price: "Free", icon: null, custom: true, ready: true, tile: "edit" };
const imageCustom = (): ExtraRow[] =>
  testingLast([
        { id: CHARACTER_SWAP, name: SWAP_NAME, tag: "Her, in your picture", price: `≈ ${usd(swapPressUsd(1))}`, icon: null, custom: true, ready: true },
        { id: CAROUSEL_ENGINE, name: CAROUSEL_NAME, tag: CAROUSEL_WORDS.tag, price: CAROUSEL_WORDS.price, icon: null, custom: true, ready: true },
        // DG1: Describe & generate, after the Carousel
        { id: DESCRIBE_ENGINE, name: DESCRIBE_NAME, tag: DESCRIBE_WORDS.tag, price: `≈ ${usd(describePressUsd(1))}`, icon: null, custom: true, ready: true },
        // K2: Self-hosted Krea 2 i2i on RunPod RTX 5090 with dynamic HF LoRAs
        { id: KREA2_ENGINE, name: KREA2_NAME, tag: KREA2_WORDS.tag, price: `≈ ${usd(krea2PressUsd(1))}`, icon: null, custom: true, ready: true },
        // Q21: the Qwen 2.1 BFS head swap on the account's RunPod, after Krea 2
        { id: QWEN21_ENGINE, name: QWEN21_NAME, tag: QWEN21_WORDS.tag, price: `≈ ${usd(qwen21PressUsd(1))}`, icon: null, custom: true, ready: true },
      ]);
const videoCustom = (o: { voice?: boolean }): ExtraRow[] =>
  testingLast([
        // HFD7 (the owner 12-13 06:48Z: "remove character swap please"): the video Character swap (off since PR1, NEON_VIDEO_OFF)
        // is no longer listed in the Video Studio; its old tries still open (StudioPlay: a page never stays on it)
        // VE1: the Dubbing + Lip-sync engine (VE5 name; dub + lip-sync, or her line + lip-sync) — on the RealVoice gate only.
        // VE6: the chip is the true per-second cost of a dub run (dub + lip-sync), its hover the split
        {
          id: VOICE_ENGINE, name: VOICE_NAME, tag: VOICE_WORDS.tag, price: voiceMenuPrice(usd).chip, tip: voiceMenuPrice(usd).tip, icon: null, custom: true,
          ...(o.voice ? { ready: true } : { ready: false, why: VOICE_WORDS.off, chip: VOICE_WORDS.off }),
        },
        // SC1: Seedance creative (Neon watches a clip and writes the prompt; Seedance 2.5 makes an original video)
        { id: SC_ENGINE, name: SC_NAME, tag: SC_WORDS.tag, price: SC_VIDEO_PRICE, icon: null, custom: true, ready: true },
        // HW1: the HappyWan swap (the reel's skeleton over the room → HappyWan from her pictures)
        { id: HW_ENGINE, name: HW_NAME, tag: HW_WORDS.tag, price: hwMenuPrice(usd).chip, tip: hwMenuPrice(usd).tip, icon: null, custom: true, ready: true },
      ]);
/** Tools: picks of the Image Studio (CSW3); in the Video Studio listed, not pickable, with the chip "Image Studio" */
export const toolRows = (kind: EngineKindOf = "image"): ExtraRow[] => {
  const ready = kind === "image";
  const why = ready ? undefined : TOOLS_WHERE;
  return [
    { id: toolId("keyframe"), name: TOOL_NAME.keyframe, tag: "A frame out of a reel", price: "Free", icon: ToolIcon.keyframe(14), custom: false, ready, why },
    { id: toolId("cutout"), name: TOOL_NAME.cutout, tag: "The background off", price: "$0.02", icon: ToolIcon.cutout(14), custom: false, ready, why },
    { id: toolId("depth"), name: TOOL_NAME.depth, tag: "How near each part is", price: usd(SWAP_PRICES.depth), icon: ToolIcon.depth(14), custom: false, ready, why },
    { id: toolId("neon"), name: TOOL_NAME.neon, tag: "Writes the prompt", price: `≈ ${usd(SWAP_PRICES.neon)}`, icon: Icon.spark(13), custom: false, ready, why },
    { id: toolId("draw"), name: TOOL_NAME.draw, tag: "Shapes and marks on a picture", price: "Free", icon: ToolIcon.draw(14), custom: false, ready, why },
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
      title={row.ready ? (row.tip ?? row.name) : row.why}
      onClick={() => row.ready && onPick()}
    >
      <ExtraMark row={row} />
      <span className="tx">
        <span className="n">
          {row.name}
          {row.testing ? <span className="nt">Testing</span> : null}
        </span>
        <span className="vp-chips">
          <span className="md">{row.tag}</span>
          <span className="vp-chip price">{row.price}</span>
          {row.ready ? null : <span className="vp-chip">{row.why === TOOLS_WHERE ? "Image Studio" : (row.chip ?? "Soon")}</span>}
        </span>
      </span>
      <span className="ck">{on ? Icon.check(13) : null}</span>
    </button>
  );
}

const STEPS: Record<EngineKindOf, { icon: ReactNode; name: string; model: string; price: string }[]> = {
  image: [
    // PC1 (2026-12-14, Pose control): one of the three Controls' maps, then Gemini 3.8 Flash writes the prompt
    { icon: ToolIcon.depth(14), name: "Depth map (a Control)", model: "Depth Anything V2", price: usd(SWAP_PRICES.depth) },
    // PC4: Skeleton = the blurred depth map (depth + SAM 3) with her skeleton on it; Previs at 1K
    { icon: ToolIcon.depth(14), name: "Blurred depth map + skeleton (a Control)", model: "Depth Anything V2 + SAM 3 + DWPose", price: usd(SWAP_PRICES.depth + SWAP_PRICES.sam) },
    { icon: ToolIcon.depth(14), name: "Previs (a Control)", model: "Seedream 5.5 Edit · 1K", price: usd(SWAP_PRICES.previs) },
    { icon: Icon.spark(13), name: "Meta prompt", model: POSE_WRITER_NAME, price: `≈ ${usd(SWAP_PRICES.writer)}` },
    // PM1: the model picked under Control ("Generate with"; Seedream 5.5 Edit unless another is picked)
    { icon: ToolIcon.swap(14), name: "Swap", model: "Seedream 5.5 Edit, or the model picked", price: `from ${usd(SWAP_PRICES.swap)}` },
  ],
  video: [
    { icon: ToolIcon.keyframe(14), name: "Keyframe", model: "Gemini 4 Neon", price: `≈ ${usd(VIDEO_PRICES.neon)}` },
    { icon: ToolIcon.swap(14), name: "Swap", model: "Seedream 5.5 Edit", price: `≈ ${usd(swapPartUsd())}` },
    { icon: ToolIcon.cutout(14), name: "Cut-out", model: "Bria RMBG 2.0", price: usd(VIDEO_PRICES.cutout.bria) },
    { icon: Icon.spark(13), name: "Motion prompt", model: "Gemini 4 Neon", price: `≈ ${usd(VIDEO_PRICES.neon)}` },
    { icon: Icon.film(14), name: "Video", model: "Wan 3.0 Prime", price: `$${VIDEO_PRICES.wan["720p"]} a second at 720p, $${VIDEO_PRICES.wan["480p"]} at 480p` },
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
          <span className="n">{kind === "image" ? SWAP_NAME : SWAP_VIDEO_NAME}</span>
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
        {kind === "image" ? "Every step shows in the try as it runs: the Control's map, the prompt and what the model got." : "Every step stays in the try. Stop before the video to check its prompt, or run straight through."}
      </p>
    </>
  );
}

/** CB2: the Carousel's detail in the right pane — what goes in, what one press runs (the read once, then one Nano Banana 2
 *  edit per slide; CB4: the Grid — one 4K picture per grid, cut in four), the positions it offers */
export function CarouselDetail() {
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{CAROUSEL_NAME}</span>
          <span className="s">{CAROUSEL_WORDS.price}</span>
        </span>
      </div>
      <p className="vp-note cb-in">{CAROUSEL_WORDS.paneLine}</p>
      <div className="bp-mgrp">One press runs</div>
      <div className="bp-mrow vp-ver cs-step">
        <ExtraMark row={{ custom: false, icon: Icon.spark(13) }} />
        <span className="tx">
          <span className="n">The reading · once</span>
          <span className="vp-chips">
            <span className="md">{CAROUSEL_READ_MODEL}</span>
            <span className="vp-chip price">≈ ${CAROUSEL_READ_USD}</span>
          </span>
        </span>
      </div>
      <div className="bp-mrow vp-ver cs-step">
        <ExtraMark row={{ custom: false, icon: Icon.image(14) }} />
        <span className="tx">
          <span className="n">One edit per slide</span>
          <span className="vp-chips">
            <span className="md">{CAROUSEL_SLIDE_MODEL} · 1K · 3:4</span>
            <span className="vp-chip price">${CAROUSEL_USD_PER_SLIDE} a slide</span>
          </span>
        </span>
      </div>
      <div className="bp-mrow vp-ver cs-step">
        <ExtraMark row={{ custom: false, icon: Icon.image(14) }} />
        <span className="tx">
          <span className="n">The Grid · one picture, cut in four</span>
          <span className="vp-chips">
            <span className="md">{CAROUSEL_SLIDE_MODEL} · 4K · 3:4</span>
            <span className="vp-chip price">${CAROUSEL_GRID_USD} a grid</span>
          </span>
        </span>
      </div>
      <div className="bp-mgrp">Positions</div>
      <p className="vp-note cb-pnote">
        {[...ENGINE_STYLES.map((s) => STYLE_COPY[s].name), GRID_COPY.name].join(" · ")}. Each on or off with its count; 12 slides by default (a grid makes four).
      </p>
      <p className="vp-note">{CAROUSEL_WORDS.paneHow}</p>
    </>
  );
}

/** DG1: Describe & generate's detail in the right pane — what goes in, what one press runs (Neon once, Seedream per try) */
export function DescribeDetail() {
  const row = (icon: ReactNode, name: string, model: string, price: string) => (
    <div className="bp-mrow vp-ver cs-step">
      <ExtraMark row={{ custom: false, icon }} />
      <span className="tx">
        <span className="n">{name}</span>
        <span className="vp-chips">
          <span className="md">{model}</span>
          <span className="vp-chip price">{price}</span>
        </span>
      </span>
    </div>
  );
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{DESCRIBE_NAME}</span>
          <span className="s">≈ {usd(describePressUsd(1))} a picture</span>
        </span>
      </div>
      <p className="vp-note cb-in">{DESCRIBE_WORDS.pane}</p>
      <div className="bp-mgrp">One press runs</div>
      {row(Icon.spark(13), "Meta prompt · describes the original", DESCRIBE_READER_NAME, `≈ ${usd(DESCRIBE_PRICES.neon)}`)}
      {row(Icon.image(14), "Generate · her references and that prompt", "Seedream 5.5 Edit", `${usd(DESCRIBE_PRICES.make)} a try`)}
      <p className="vp-note">Every step stays in the try. Change the instructions, the prompt or her references there, and generate again.</p>
    </>
  );
}

/** VE1: the Voice engine's detail in the right pane — what goes in decides what one press runs */
export function VoiceDetail() {
  const row = (icon: ReactNode, name: string, model: string, price: string) => (
    <div key={name} className="bp-mrow vp-ver cs-step">
      <ExtraMark row={{ custom: false, icon }} />
      <span className="tx">
        <span className="n">{name}</span>
        <span className="vp-chips">
          <span className="md">{model}</span>
          <span className="vp-chip price">{price}</span>
        </span>
      </span>
    </div>
  );
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{VOICE_NAME}</span>
          <span className="s">{VOICE_WORDS.tag}</span>
        </span>
      </div>
      <p className="vp-note cb-in">{VOICE_WORDS.pane}</p>
      <div className="bp-mgrp">1 · The voice</div>
      {row(Icon.film(14), "The reel: dubbed, the speaker's own voice", "ElevenLabs Dubbing v2", "agency plan")}
      {row(Icon.spark(13), "Or your line: said in her CRM voice (or any)", "ElevenLabs", "agency plan")}
      <div className="bp-mgrp">2 · The lip-sync</div>
      {LIP_MODELS.map((m) => row(Icon.film(14), `${m.name} · ${m.via}${m.temporary ? " · temporary" : ""}`, m.temporary ? "Until it is on Atlas" : m.via === "ElevenLabs" ? "agency plan" : "On your Atlas key", `$${m.usdPerSecond}/s`))}
      <p className="vp-note">One press = one try: the voice, then the lip-sync. It lands in your tries and sessions like any engine&apos;s.</p>
    </>
  );
}

/** SC1: Seedance creative's detail in the right pane — the two presses */
export function ScDetail() {
  const row = (icon: ReactNode, name: string, model: string, price: string) => (
    <div key={name} className="bp-mrow vp-ver cs-step">
      <ExtraMark row={{ custom: false, icon }} />
      <span className="tx">
        <span className="n">{name}</span>
        <span className="vp-chips">
          <span className="md">{model}</span>
          <span className="vp-chip price">{price}</span>
        </span>
      </span>
    </div>
  );
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{SC_NAME}</span>
          <span className="s">{SC_WORDS.tag}</span>
        </span>
      </div>
      <p className="vp-note cb-in">{SC_WORDS.pane}</p>
      <div className="bp-mgrp">1 · Write</div>
      {row(Icon.spark(13), "Watches the clip and writes the prompt", "Gemini 4 Neon · OpenRouter", `$${SC_NEON_PRICE.prompt}/$${SC_NEON_PRICE.completion} per M`)}
      <div className="bp-mgrp">2 · Generate</div>
      {row(Icon.film(14), "Makes the video from her pictures", "Seedance 2.5 Reference-to-video", SC_VIDEO_PRICE)}
      <p className="vp-note">One Generate = one try. It lands in your tries and sessions like any engine&apos;s.</p>
    </>
  );
}

/** HW1: what each Control runs, in the right pane (HFD9: its label, order and tag come from HW_CONTROLS; OF2: its ★ too) */
const HW_CONTROL_ROWS: Record<HwControl, { icon: ReactNode; name: string; model: string }> = {
  skeleton: { icon: ToolIcon.cutout(14), name: "Skeleton: her skeleton over the room", model: "SAM 3 video · Atlas + DWPose" },
  depth: { icon: Icon.film(14), name: "Depth map of the reel", model: "Depth Anything V3 · WaveSpeed" },
  depthFace: { icon: Icon.film(14), name: "Depth map + face: her lip, eye and brow marks on it", model: "Depth Anything V3 · WaveSpeed" },
  clay: { icon: Icon.film(14), name: "3D previs: a grey clay dummy", model: "Wan 3.0 480p · Atlas" },
  none: { icon: Icon.film(14), name: "None: the reel itself", model: "No extra step" },
};

/** HW1: the HappyWan swap's detail in the right pane — what one press runs */
export function HwDetail() {
  const row = (icon: ReactNode, name: string, model: string, price: string, tag?: string) => (
    <div key={name} className="bp-mrow vp-ver cs-step">
      <ExtraMark row={{ custom: false, icon }} />
      <span className="tx">
        <span className="n">{name}</span>
        <span className="vp-chips">
          <span className="md">{model}</span>
          <span className="vp-chip price">{price}</span>
          {tag ? <span className="vp-chip">{tag}</span> : null}
        </span>
      </span>
    </div>
  );
  const per = `/ ${HW_CLIP_MAX_S} s`;
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{HW_NAME}</span>
          <span className="s">{HW_WORDS.tag}</span>
        </span>
      </div>
      <p className="vp-note cb-in">{HW_WORDS.pane}</p>
      <div className="bp-mgrp">1 · Control: one of</div>
      {HW_CONTROLS.map((c) => {
        const r = HW_CONTROL_ROWS[c.key];
        const price = controlUsdOf(HW_CLIP_MAX_S, c.key);
        return row(r.icon, r.name, r.model, price ? `${usd(price)} ${per}` : "Free", c.tag ?? (c.star ? "★" : undefined));
      })}
      <div className="bp-mgrp">2 · The video</div>
      {row(Icon.film(14), "Her, from her pictures + outfit", "HappyWan Reference-to-video", `480p ${usd(HW_480_USD_PER_S)}/s × 2`)}
      <p className="vp-note">One press = one try. It lands in your tries and sessions like any engine&apos;s.</p>
    </>
  );
}

/** K2: Krea 2's detail in the right pane */
export function Krea2Detail() {
  const row = (icon: ReactNode, name: string, model: string, price: string) => (
    <div className="bp-mrow vp-ver cs-step">
      <ExtraMark row={{ custom: false, icon }} />
      <span className="tx">
        <span className="n">{name}</span>
        <span className="vp-chips">
          <span className="md">{model}</span>
          <span className="vp-chip price">{price}</span>
        </span>
      </span>
    </div>
  );
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{KREA2_NAME}</span>
          <span className="s">≈ {usd(krea2PressUsd(1))} a picture</span>
        </span>
      </div>
      <p className="vp-note cb-in">{KREA2_WORDS.pane}</p>
      <div className="bp-mgrp">One press runs</div>
      {row(Icon.spark(13), "Meta prompt · off-GPU", KREA2_READER_NAME, `≈ ${usd(KREA2_READER_USD)}`)}
      {row(Icon.image(14), "Krea 2 i2i · dynamic HF LoRAs", "RunPod RTX 5090 · 20 steps · denoise 0.67", `≈ ${usd(estKrea2Usd(20))} a try`)}
      <p className="vp-note">Predefined LoRAs come from each Character page. Chain extra Hugging Face LoRAs or switch to manual prompt in Settings.</p>
    </>
  );
}

/** Q21: Qwen 2.1's detail in the right pane */
export function Qwen21Detail() {
  const row = (icon: ReactNode, name: string, model: string, price: string) => (
    <div className="bp-mrow vp-ver cs-step">
      <ExtraMark row={{ custom: false, icon }} />
      <span className="tx">
        <span className="n">{name}</span>
        <span className="vp-chips">
          <span className="md">{model}</span>
          <span className="vp-chip price">{price}</span>
        </span>
      </span>
    </div>
  );
  return (
    <>
      <div className="vp-sidehd">
        <CustomMark />
        <span className="tx">
          <span className="n">{QWEN21_NAME}</span>
          <span className="s">≈ {usd(qwen21PressUsd(1))} a picture</span>
        </span>
      </div>
      <p className="vp-note cb-in">{QWEN21_WORDS.pane}</p>
      <div className="bp-mgrp">One press runs</div>
      {row(Icon.spark(13), "The swap prompt", QWEN21_WRITER_NAME, `≈ ${usd(QWEN21_WRITER_USD)}`)}
      {row(Icon.image(14), "Qwen 2.1 · BFS head swap", `RunPod · ${QWEN21_DEFAULT_STEPS} steps`, `≈ ${usd(estSwapUsd(QWEN21_DEFAULT_STEPS, 1))} a try`)}
    </>
  );
}

/** ED2: Edit's detail (the right pane): what the editor does with a picture and with a video, and what Save as new keeps */
export function EditDetail() {
  const row = (icon: ReactNode, name: string, what: string, price: string) => (
    <div className="bp-mrow vp-ver cs-step">
      <ExtraMark row={{ custom: false, icon }} />
      <span className="tx">
        <span className="n">{name}</span>
        <span className="vp-chips">
          <span className="md">{what}</span>
          <span className="vp-chip price">{price}</span>
        </span>
      </span>
    </div>
  );
  return (
    <>
      <div className="vp-sidehd">
        <EditMark />
        <span className="tx">
          <span className="n">{TOOL_NAME.edit}</span>
          <span className="s">Free</span>
        </span>
      </div>
      <p className="vp-note cb-in">{EDIT_WORDS.pane}</p>
      <div className="bp-mgrp">What it edits</div>
      {row(Icon.image(14), "A picture", "Body · Mesh · Skin · Steps", "Free")}
      {row(Icon.film(14), "A video", "Body · Face · Skin · Steps", "Free")}
    </>
  );
}
