// The Studio's name of an engine ("Character swap", "Krea 2", "Carousel", else the model's) — the strip, the try, the live
// state and AM1's line say it, and since AM2 (2026-12-14) each generation in "Made from this" (OriginalBox.tsx loads this
// file only when a run carries a Studio stamp). Moved out of StudioPlay.tsx unchanged. Pure.

import { modelLabel } from "@/lib/blueprints";
import { SWAP_VIDEO_NAME, isCharacterSwapVideo } from "@/lib/characterSwap/video";
import { CAROUSEL_NAME, SWAP_NAME, isCarouselEngine, isCharacterSwap } from "./characterSwap";
import { DESCRIBE_NAME, isDescribeEngine } from "./describeEngine";
import { HW_NAME, isHwEngine } from "./happywanEngine";
import { KREA2_NAME, isKrea2Engine } from "./krea2Engine";
import { QWEN21_NAME, isQwen21Engine } from "./qwen21Engine";
import { SC_NAME, isScEngine } from "./seedanceCreative";
import { TOOL_NAME, toolKeyOf } from "./tools";
import { VOICE_NAME, isVoiceEngine } from "./voiceEngine";

// SB1b: the video Character swap too — without it the Video Studio's live state went out with custom "" and every PUT
// was refused (400 "model or custom: the engine that is open.": a console error per change, Claude saw a stale Studio)
export const engineLabel = (id: string): string => (isCharacterSwap(id) ? SWAP_NAME : isCharacterSwapVideo(id) ? SWAP_VIDEO_NAME : isDescribeEngine(id) ? DESCRIBE_NAME : isKrea2Engine(id) ? KREA2_NAME : isQwen21Engine(id) ? QWEN21_NAME : isVoiceEngine(id) ? VOICE_NAME : isScEngine(id) ? SC_NAME : isHwEngine(id) ? HW_NAME : isCarouselEngine(id) ? CAROUSEL_NAME : toolKeyOf(id) ? (TOOL_NAME[toolKeyOf(id)!] ?? id) : modelLabel(id));
