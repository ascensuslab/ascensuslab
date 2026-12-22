"use client";

// The Studio (ST1, 2026-11-26 — Bartolic: "redesign studio to basically be playground but with easily selectable stuff
// from trending and our models"): the Playground's generator with the team's own things one tap away. The left side:
// the model, her (a character) and her reference pictures, the newest Trending reels, the pictures in order, one prompt
// sent exactly as typed (@ names a picture), the model's settings, the tries per press and Generate. The right side:
// the try on show and every Studio try below it. A Generate is the Playground's one-step run with the page stamped on
// it (src/lib/studio/play.ts), so its results show "Open in Studio" and open here again (?open=<run>).
// CSW1 (2026-12-01, the Character swap handoff): no numbered headings in the bar (each block keeps its aria-label), no
// line under the prompt; Character swap is an engine (lib/studio/characterSwap.ts): its own block and foot in the bar
// (swap/SwapBar.tsx), its tries one per take of its run, shown with their steps (swap/SwapTry.tsx).
// CSW3 (2026-12-01, the handoff's sections 6 and 7): the tools are engines (tools/: the bar asks for what the tool needs,
// its one button fills the foot, what it makes is a try of Your tries with a Next row that sends it on); a plain model's
// bar is this morning's composer stood up in it (composer/: the pictures grid with tags, the prompt with tag chips, the
// Template menu as wide as the bar, the settings as open rows). "Add pictures" and its tabs leave the bar.
// CB2 (2026-12-01, the owner: "It was supposed to be Nanobanana 2.0 dev with my specific prompts"; "after the swap, you
// put that picture in the carousel, and then in the carousel you select different positions you want"): the Carousel
// engine is the Nano Banana carousel (lib/studio/carouselEngine.ts, play/carousel/): ONE picture of her in the bar, her
// face, the positions (CR1's seven styles and counts); one press = one builtin:carousel run, a try of the strip whose
// slides show in plan order with the Carousel section (Download carousel, Again). The tries' Next row (Use as a picture · Use in Carousel · Cut-out · Make a video) is
// gone (the owner, 12-02: "nobody will use this"). A Trending carousel's hand-off (?engine=character-swap&
// carousel=<id>&for=) puts the post's slides in Character swap's place, in order (swap first, then Carousel). CB1's
// Carousel (one swap per slide) is gone; its runs read as Character swap tries.

import { NEON_VIDEO_OFF } from "@/lib/reels/definition";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type SetStateAction } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { modelLabel } from "@/lib/blueprints";
import { mediaFieldsOf, placeMedia } from "@/lib/blueprints/model";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { candidsOf, characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { readModelInfo } from "@/lib/models/readInfo";
import type { FieldSpec, ModelInfoAnswer } from "@/lib/models/types";
import { runShortId } from "@/lib/displayIds";
import { draftOfGeneration, genRunOf, genShapeOf } from "@/lib/studio/fromGeneration";
import { loadFrom } from "@/components/studio/openFrom";
import { OPEN_COPY } from "@/components/studio/fromRow";
import {
  REF_VIDEO_MAX_S, autoDurationOf, withAutoDuration, triesByTemplate, characterOfMedia, newDraft, openedDraft, readDraft, countsReset, readStudioStamp, SMART_DURATION, ratioOf, sentSettings, stampOf, studioDefaults, studioStarts, fittingSettings, studioNoteOf, picUsed, usedPictures, withPicture, LAST_STUDIO_KEY, STUDIO_DEFAULT_MODEL, studioKindOf,
  type StudioDraft, type StudioKind, type StudioPic,
} from "@/lib/studio/play";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { thumbUrl } from "@/lib/thumb";
import { WorkflowsApiError, cancelRun, continueRun, getRun, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { CAROUSEL_ENGINE, CAROUSEL_NAME, CHARACTER_SWAP, SWAP_BULK_MAX, SWAP_NAME, controlNameOf, countOf, isCarouselEngine, isCharacterSwap, swapModelDraftOf, swapSettingsValue, swapTryOf, usd, type SwapOpenFrom, type SwapReuse, type SwapSettings } from "@/lib/studio/characterSwap";
import { CAROUSEL_SLIDE_MODEL, CAROUSEL_WORDS, carouselRunOf, carouselStateOf, carouselSettingsOf, handedCarousel, isCarouselRun, slidesOfCopy } from "@/lib/studio/carouselEngine";
// LB1: the output's media in THE lightbox
import { carouselItems, originalIndexOf, outSized, plainTryItems, recordedOriginalOf, stepItems, swapSteps, toolItems, videoSwapSteps, withRecordedOriginal } from "@/lib/studio/outputLightbox";
import { VIDEO_URL_RE, isOwnStorageUrl } from "@/lib/media";
// CB2: the Carousel engine (the Nano Banana carousel)
import { carouselDraftOf, useCarousel } from "./carousel/useCarousel";
import { carouselCallOpen } from "@/lib/studio/carouselSteps";
import { CarouselBlock, CarouselFoot } from "./carousel/CarouselBar";
import CarouselTry, { carouselSlidesOf, carouselTileOf } from "./carousel/CarouselTry";
import type { RunView } from "@/lib/workflows/types";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { useAmbient } from "@/components/shell/Ambient";
// RV1c: "Use her voice" (the RV gate only)
import { perSecondOf, useHerVoice } from "./herVoice/useHerVoice";

import { useVoicePass } from "./herVoice/useVoicePass";
import { useAccount } from "@/components/shell/AppShell";
import { LIPSYNC_ENGINES, herVoicePriceOf, herVoicePriceText, type HerVoiceStamp } from "@/lib/voice/herVoice";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { InputsPickerProvider } from "./swap/InputsRow";
import { toast } from "@/components/ui/feedback";
import { lowResOk } from "@/components/ui/lowResConfirm";
import { ask, confirm } from "@/components/ui/Dialog";
import HoverTips, { tipAttrs } from "@/components/ui/HoverTips"; // RV1c: Her voice's settings explain themselves on hover (Video Studio)
import { ProgressBar } from "@/components/ui/ProgressBar";
import { DownloadButton, Icon, Menu, Seg } from "@/components/blueprints/bits";
import { SetBarFrame } from "@/components/trending/TrendingSelect";
// the strip's Select mode (the set bar: .tr-setbar / .ln / .tr-copyset / .tr-select) and the tiles' marks (.tr-chk / .tr-sv)
// are Trending's parts: their sheet comes with the Studio, not with the lazy Trending tab (OP3 made that tab lazy, 2026-12-07)
import "@/components/trending/trending.css";
import { SetCompareButton, SetDownloadButton } from "@/components/saved/SetButtons";
import { Glyph } from "@/components/saved/SavePicker";
import EnginePicker from "./EnginePicker";
import { familyOf } from "@/lib/models/videoPicker";
import { imageFamilyOf } from "@/lib/models/imagePicker";
import { useTries } from "@/components/blueprints/useTries";
import { tryFilesOf } from "@/components/blueprints/triesView";
import CharacterMenu, { type CharacterMenuHandle } from "./CharacterMenu";
import { stampRefsOf, tryOfRun, useStudioRuns } from "./useStudioRuns";
import { plainTryIds, usedViewOf } from "@/lib/studio/stripRead";
import { useTemplates } from "./useTemplates";
import { handedDraft, readLibraryHandoff } from "@/lib/studio/libraryHandoff"; // RD1j: the Library → Studio hand-off
import { editedByTemplate, templateGroupOf, templateStanding } from "@/lib/studio/templatePrompts";
import Lightbox from "@/components/lightbox/Lightbox";
import CompareLightbox from "@/components/lightbox/CompareLightbox";
import { plainLbItem } from "@/components/lightbox/compareModel";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { useIsPhone } from "@/lib/useIsPhone";
import { mediaReads, useMediaSize } from "./useMediaSize";
import { usePromptGrow } from "./usePromptGrow";
import { settingsLineOf } from "@/lib/studio/settingsLine";
import { lineRowsOf, picturesOf } from "@/lib/studio/settingsLayout";
import { useTeam } from "@/lib/useTeam";
import { peopleNames, saverName } from "@/lib/team";
import { TileMarks } from "./session/TileMarks";
import { zipFiles, namePart } from "@/lib/zip";
import { downloadUrl } from "@/lib/download";
import { moved } from "@/components/ui/useReorder";
import { useAreaPaint } from "@/lib/ui/useHold";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import { Ago, Elapsed, Media, SentZoomProvider, ThumbWidthContext, buildStudioInputs, money, zoomProps, type SentPic } from "./shared";
import { SwapFoot, SwapNotes } from "./swap/SwapBar";
import { SWAP_OUTFIT_PLACE, SwapPics, outfitOfSpot, useHerDrops, type SwapOutfitSlots } from "./swap/SwapPics";
import SwapTry from "./swap/SwapTry";
import { useSwapPress } from "./swap/useSwapPress";
// DG1: Describe & generate (an original described by Neon, a new picture of her from her picked references)
import { DESCRIBE_ENGINE, DESCRIBE_NAME, DESCRIBE_WORDS, isDescribeEngine, isReferencePic } from "@/lib/studio/describeEngine";
import { useDescribePress } from "./describe/useDescribePress";
import { DESCRIBE_CLOTHING_PLACE, DESCRIBE_REFS_PLACE, DescribeBlock, DescribeFoot, clothingOfSpot } from "./describe/DescribeBar";
import { DESCRIBE_MAX_REFS } from "@/lib/describeGenerate/definition";
// K2: Krea 2 i2i on RunPod RTX 5090 with dynamic Hugging Face LoRAs
import { KREA2_ENGINE, KREA2_NAME, KREA2_WORDS, isKrea2Engine } from "@/lib/studio/krea2Engine";
import { useKrea2Press } from "./krea2/useKrea2Press";
import { Krea2Block, Krea2Foot } from "./krea2/Krea2Bar";
import { QWEN21_ENGINE, QWEN21_NAME, QWEN21_WORDS, isQwen21Engine } from "@/lib/studio/qwen21Engine";
import { useQwen21Press } from "./qwen21/useQwen21Press";
import { Qwen21Block, Qwen21Foot } from "./qwen21/Qwen21Bar";
// VE1: the Voice engine (dub + lip-sync, Make her say)
import { VOICE_ENGINE, VOICE_NAME, isVoiceEngine, voiceTryRows } from "@/lib/studio/voiceEngine";
import { useVoiceEngine } from "./voice/useVoiceEngine";
import { useVoiceResume } from "./voice/useVoiceResume";
import { VoiceRelip, VoiceResume } from "./voice/VoiceResume";
import { VOICE_PLACE, VoiceBlock, VoiceFoot } from "./voice/VoiceBar";
import { SC_ENGINE, isScEngine } from "@/lib/studio/seedanceCreative";
import { useSeedanceCreative } from "./seedanceCreative/useSeedanceCreative";
import { SC_CLIP_PLACE, SC_PICS_PLACE, ScBlock, ScFoot, scSpotOf } from "./seedanceCreative/SeedanceCreativeBar";
import { HW_ENGINE, HW_NAME, hwIsOutfitPic, isHwEngine } from "@/lib/studio/happywanEngine";
import { HW_REEL_MAX_S, hwMaxSecondsOf } from "@/lib/happywan/model";
import { useHappyWan } from "./happywan/useHappyWan";
import { HW_PICS_PLACE, HW_REEL_PLACE, HwBlock, HwFoot, hwSpotOf } from "./happywan/HappyWanBar";
import { useSwapViews } from "./swap/useSwapViews";
// CSW4: Character swap in the Video Studio (swapVideo/)
import { CHARACTER_SWAP_VIDEO, SWAP_VIDEO_NAME, handedReels, isCharacterSwapVideo, videoTryOf } from "@/lib/characterSwap/video";
import { useSwapVideo } from "./swapVideo/useSwapVideo";
import { SwapVideoFoot } from "./swapVideo/SwapVideoBar";
import { KeyframeQueue } from "./swapVideo/KeyframeQueue";
import SwapVideoTry, { SwapVideoTile } from "./swapVideo/SwapVideoTry";
import type { StudioTry } from "./useStudioRuns";
import { appTagOf, missingTags, normalizeTags, tagsOf, toModelPrompt } from "@/lib/studio/tags";
import { fieldWords, sentOfInputs, settingValueOf, type SentView } from "@/lib/studio/sentView";
import { enhanceBarKey, enhanceBarOf, enhancedDraftOf, enhancedPrompt, isEnhanceStamp, type EnhanceRef } from "@/lib/studio/enhance";
import { readToolStamp } from "@/lib/studio/helperTools";
import { readHelperStamp } from "@/lib/studio/helper";
import { studioHref } from "@/lib/studio/studioHref";
import { descriptionOf, readStoredLook } from "@/lib/characterSwap/look";
import { readKrea2Config } from "@/lib/krea2/loras";
// MC1: the Studio as Claude sees it, and the badge beside the title
import { useLive } from "./live/useLive";
import { ClaudeBadge } from "./live/ClaudeBadge";
import { SessionsButton, useSessionView } from "./session/SessionView";
import { SaveButton, useSaveTries } from "./session/SaveTries";
import { leftOutWords } from "@/lib/downloadSet";
import { SaveToLibraryButton } from "./session/SaveToLibrary";
import { isOutfitExtraction } from "@/lib/studio/outfitExtraction";
import { useSavedFiles } from "@/components/feed/useSavedMarks";
import { unsaveNow } from "@/components/saved/unsave";
import { SavedFilesContext } from "./session/SaveTries";
import { joinSavedSeeds } from "@/lib/saved/rowsOfFiles";
import type { LiveState, LiveValue } from "@/lib/studio/live";
import { IMAGE_TOOL_SPEC, TOOL_NAME as TOOL_NAMES, hundredthClock, isBrowserTool, isToolEngine, toolId, toolKeyOf } from "@/lib/studio/tools";
import PicsPanel from "./composer/PicsPanel";
import { useSounds } from "./composer/useSounds";
import PromptFoot, { type FootShared } from "./composer/PromptFoot";
import EnhanceRow from "./composer/EnhanceRow";
import { useEnhance } from "./composer/useEnhance";
// AM1: "Already made for Katzu with Krea 2" — the one line above every engine's foot
import AlreadyMade from "./made/AlreadyMade";
import { sourcesOf } from "@/lib/studio/alreadyMade";
import { engineLabel } from "@/lib/studio/engineLabel";
import { useTools } from "./tools/useTools";
import { ToolBlock, ToolFoot } from "./tools/ToolBar";
import ToolTry, { ToolTile } from "./tools/ToolTry";
import { EditStage } from "./edit/EditStage";
// CSW2: the right side's sources, the bar's places (source/)
import { SWAP_PLACE, SWAP_VIDEO_REFUSAL, mediaAccepts, modelAccepts, pictureAccepts, reelAccepts, refuse, type BarItem, type BarPlace } from "@/lib/studio/source";
import { SEEDANCE_REF_MAX_S } from "@/lib/seedance/creativeEngine/manifest";
import { SWAP_VIDEO_MAX_SECONDS } from "@/lib/characterSwap/videoDefinition";
import { herThree, type HerThree } from "@/lib/studio/characterSwap";
import { customUseAgainOf, herOverridesOf } from "@/lib/studio/customUseAgain";
import { BarProvider, SOUNDS_SPOT, useBar, useBarAim, useBarPlace, useIncoming } from "./source/useBar";
import ClipPaste from "@/components/contentMenu/ClipPaste";
import { useCutInputs, type CutInput } from "./cut/useCutInputs";
import { withCut } from "@/lib/studio/cut";
import { SC_CLIP_MAX_S } from "@/lib/seedanceCreative/model";
import { SourceSwitch, useRightSide } from "./source/SourceSwitch";
import SourcePane, { DragTile, type SourceKeep } from "./source/SourcePane";
import { MediaDrags } from "./source/dragMedia";
import { posterUrlOf } from "@/lib/poster";
import LiveSteps from "./steps/LiveSteps";
import { useRunSteps } from "./steps/useRunSteps";
import { hasLiveSteps, liveStepsOf, liveTotalOf, standaloneOf } from "@/lib/studio/runSteps";
import { liveUsd } from "@/lib/studio/liveSteps";
import type { PriceLine } from "@/lib/studio/priceLines";
// CSW7: her pictures follow her; the work kept per Studio and account (keep/)
import { followHer } from "./keep/followHer";
import { useHerFacts } from "./useHerFacts";
import { HER_CHECK_COPY, herCheckOf, herFactUrls, type HerCheckPic } from "@/lib/studio/herCheck";
import { readKept, useKeeper, useKeptView, writeKept } from "./keep/useKept";
// SS1: sessions — a clean strip of tries per session
import { useSessions } from "./session/useSessions";
import RemoveTries from "./session/RemoveTries";
import SessionTabs from "./session/SessionTabs";
import { SESSION_WORDS, holderOf, outOfStrip, sessionOfOpened, sessionOfStamp, shownInSession, visitOf } from "@/lib/studio/session";

/** a try's file name in a download: "<base>.<the file's own extension>" (SS1f) */
const fileNameOf = (url: string, base: string): string => `${base}.${(/\.([a-z0-9]{2,5})$/i.exec(decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() ?? ""))?.[1] ?? "jpg").toLowerCase()}`;
/** a tile of Your tries: a try, one take of a Character swap run (`<run>#<take>`, take from 1), or PS1 one picture of a
 *  try of N pictures / one slide of a Carousel try (`<run>:<part>`, part from 1 of `parts`; take null) */
type Tile = StudioTry & { key: string; take: number | null; part?: number; parts?: number };
// PS1 (2026-12-17 — the owner: "everything should be displayed in sessions separately … separate images"): a try of N
// pictures (GPT Image's N) and a Carousel try are a tile per picture / slide, each a try of its own on the stage
// (PN1's one tile with a count and the stage's grid of all are gone); `partsOf` = how many (1 = the try as one tile)
const tilesOf = (list: readonly StudioTry[], partsOf: (t: StudioTry) => number): Tile[] =>
  list.flatMap((t): Tile[] => {
    // newest first: the run's last take (picture, slide) on top, so take 1 has the lowest number
    if (isCharacterSwap(t.model) || isDescribeEngine(t.model) || isKrea2Engine(t.model) || isQwen21Engine(t.model))
      return Array.from({ length: Math.max(1, t.takes ?? 1) }, (_, k) => ({ ...t, key: `${t.id}#${k + 1}`, take: k + 1 })).reverse();
    const n = t.tool ? 1 : partsOf(t);
    return n > 1 ? Array.from({ length: n }, (_, k) => ({ ...t, key: `${t.id}:${k + 1}`, take: null, part: k + 1, parts: n })).reverse() : [{ ...t, key: t.id, take: null }];
  });
/** PS2: the strip's tiles in runs — the pictures / slides of one try (side by side, newest first) together, every other
 *  tile alone */
const groupsOfParts = (tiles: readonly Tile[]): Tile[][] => {
  const out: Tile[][] = [];
  for (const t of tiles) {
    const last = out[out.length - 1];
    if (t.parts && last?.[0].parts && last[0].id === t.id) last.push(t);
    else out.push([t]);
  }
  return out;
};
/** PS2 (2026-12-17 — the owner: "there should be a visual indicator that the N is equal to five tries are all from the
 *  same tries"): a picture's place in its try, bottom right of its tile ("2/5") */
function PartMark({ t }: { t: Tile }) {
  return t.part && t.parts ? (
    <span className="st-tpart" aria-label={`picture ${t.part} of ${t.parts} of one try`}>
      {t.part}/{t.parts}
    </span>
  ) : null;
}
/** PS1: the pictures a press of N asks for (its inputs' `n`, 2…10), 1 otherwise */
const askedNOf = (inputs: unknown): number => {
  const n = Number((inputs as { n?: unknown } | null | undefined)?.n);
  return Number.isInteger(n) && n > 1 ? Math.min(n, 10) : 1;
};
const runEnded = (v: RunView | undefined) => v?.status === "done" || v?.status === "failed" || v?.status === "cancelled";

// US1: one unified Studio draft between visits; falls back to whichever split Studio was used last before the merge
// CSW7: per account too (keep/useKept.ts; a page kept before that is taken over once)
const UNIFIED_STORE_KEY = "studio-play:v1:unified";
const storeKey = (k: StudioKind) => `studio-play:v1:${k}`;
const OLD_STORE_KEY = "studio-play:v1";
const WAN_PRIME = "alibaba/wan-3.0-prime/reference-to-video";

/** a page in the right Studio: a model of the other kind → this Studio's own; no videos in the picture Studio */
const fitKind = (d: StudioDraft, k: StudioKind, vids?: ReadonlySet<string>): StudioDraft =>
  studioKindOf(d.model, vids) === k ? d : { ...d, model: STUDIO_DEFAULT_MODEL[k], pictures: k === "image" ? d.pictures.filter((p) => p.kind === "image") : d.pictures };
/** PR1: while the video Character swap is off (NEON_VIDEO_OFF), a page never stays on it — a kept page, an old try opened
 *  or used again, a hand-off link: the Video Studio's own model instead (the page's reels stay in its settings) */
const engineOn = (d: StudioDraft | null): StudioDraft | null =>
  d && NEON_VIDEO_OFF && isCharacterSwapVideo(d.model) ? { ...d, model: STUDIO_DEFAULT_MODEL.video } : d;
function loadDraft(who: string, fallback?: StudioKind): StudioDraft {
  let last: StudioKind = fallback ?? "image";
  try {
    const stored = window.localStorage.getItem(LAST_STUDIO_KEY);
    if (!fallback && (stored === "image" || stored === "video")) last = stored;
  } catch {
    /* no storage */
  }
  const other: StudioKind = last === "video" ? "image" : "video";
  const raw = readKept(UNIFIED_STORE_KEY, who, [UNIFIED_STORE_KEY, storeKey(last), storeKey(other), OLD_STORE_KEY]);
  return raw ? readDraft(raw) : newDraft();
}
// a private window or full storage: the page lives for this visit only
const saveDraft = (who: string, d: StudioDraft) => writeKept(UNIFIED_STORE_KEY, who, d);

/** a Wan 3.0 model → [its Prime id, its normal id] (the same task), else null */
const wanTwin = (id: string): [string, string] | null => {
  const m = /^alibaba\/wan-3\.0(?:-prime)?\/(.+)$/.exec(id);
  return m ? [`alibaba/wan-3.0-prime/${m[1]}`, `alibaba/wan-3.0/${m[1]}`] : null;
};

/** how many files the model takes and whether a video is one of them (its picture list, else its single file inputs) */
/** what the model takes: its file fields (Seedance: pictures and videos apart; Wan: one list of both), whether a video
 *  goes in, and the count line ("2 of 10", or "Pictures 2 of 30 · Videos 1 of 10") for the files in */
function takesOf(fields: readonly FieldSpec[], media: readonly { url: string; kind: "image" | "video" }[]): { video: boolean; any: boolean; line: string } {
  const t = mediaFieldsOf(fields);
  const placed = placeMedia(fields, media, false);
  const n = (name: string) => (placed.ok ? (placed.into[name]?.length ?? 0) : 0);
  const of = (f: FieldSpec) => (f.kind === "upload" ? 1 : (f.maxItems ?? null));
  const word = (f: FieldSpec) => (f.accept === "video" ? "Videos" : f.accept === "image" ? "Pictures" : "Files");
  const line =
    t.length === 0 ? "" : t.length === 1 || t[0].kind === "upload"
      ? `${media.length}${t.reduce<number | null>((a, f) => (a === null || of(f) === null ? null : a + of(f)!), 0) !== null ? ` of ${t.reduce((a, f) => a + (of(f) ?? 0), 0)}` : ""}`
      : t.map((f) => `${word(f)} ${n(f.name)}${of(f) !== null ? ` of ${of(f)}` : ""}`).join(" · ");
  return { video: t.some((f) => f.accept === undefined || f.accept === "any" || f.accept === "video"), any: t.length > 0, line };
}

/** a try's prompt with its @Image1 / @Video1 names marked (the side panel) */
function promptParts(text: string) {
  return text.split(/(@(?:Image|Video|Audio)\d+)/g).map((part, i) => (i % 2 ? <span key={i} className="at">{part}</span> : part));
}

type StudioProps = {
  /** US1: optional initial fallback kind (omitted in the unified /studio route) */
  studio?: StudioKind;
  /** the catalog's video model ids (which kind each engine or try belongs to) */
  videoModels: readonly string[];
};
// CSW2: the page inside the bar's provider (what is dragged, the places that take it — source/useBar.tsx)
/** the try a tile in Your tries shows (TileMarks' `data-try`) — null: not a try */
const tryKeyOf = (el: Element): string | null => el.closest(".bp-try")?.querySelector<HTMLElement>("[data-try]")?.dataset.try ?? null;
// SR3b (Adam, 2026-12-06): Escape leaves Select like Done — unless that Escape is already someone else's: a field being
// typed in (the prompt box, a rename), or an open menu / popover / inline confirm (AnchoredPop: the session menu, the
// template picker, the strip's template filter, Remove from…, Save to Library), the Save picker, a modal, a lightbox
// (Compare too), the Library window. Hover tips (.ui-tip) do not count: Escape hides the tip and still ends Select.
const ESC_OWNERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"], .hl-pop:not(.ui-tip), .rs-modal-ov, [data-lightbox], [data-save-picker], [data-library-host] > *';
const escTaken = (e: KeyboardEvent): boolean => {
  const t = e.target instanceof HTMLElement ? e.target : null;
  return e.defaultPrevented || e.isComposing || (!!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || !!document.querySelector(ESC_OWNERS);
};

/** VE-7 (OP3): the Her voice control (the orb, the Place menu) loads only for an account that sees it */
const HerVoiceControl = dynamic(() => import("./herVoice/HerVoiceControl"), { ssr: false });

/** the price is asked again this long after the inputs change — and after the prompt alone changes (ST-9) */
const PRICE_PAUSE_MS = 400;
const PRICE_WORDS_PAUSE_MS = 1_500;

export default function StudioPlay(props: StudioProps) {
  return (
    <BarProvider phone={useIsPhone()}>
      <StudioPage {...props} />
    </BarProvider>
  );
}

const VIEW_KEY: StudioKind = "image";
/** ST-6: the URL keys that hand something over to the Studio (the effect below applies each query once) */
// NT1: + "show" (a try put on show in its session, the bar as it was — the running-jobs tray) and "write" (Seedance
// creative's Write opened again by its run, any browser)
const HAND_KEYS = ["handoff", "kind", "tool", "engine", "template", "model", "from", "open", "show", "write"] as const;

function StudioPage({ studio, videoModels }: StudioProps) {
  const router = useRouter();
  const vids = useMemo(() => new Set(videoModels), [videoModels]);
  const BASE = "/studio";
  const phone = useIsPhone();
  const who = useKeeper();
  const [draft, setDraftRaw] = useState<StudioDraft | null>(null);
  // NR1: whatever switched the model (the menu, a tool, an engine, a try opened), the model left behind starts on N = 1 again
  const setDraftState = useCallback((v: SetStateAction<StudioDraft | null>) => setDraftRaw((d) => countsReset(d, engineOn(typeof v === "function" ? v(d) : v))), []);
  const setDraft = useCallback((f: (d: StudioDraft) => StudioDraft) => setDraftState((d) => (d ? f(d) : d)), [setDraftState]);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [info, setInfo] = useState<{ id: string; a: ModelInfoAnswer | null; err: string | null } | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  // CSW2: what the right side shows (Output or a source); her pictures replaced for this bar only (per character)
  const side = useRightSide(VIEW_KEY);
  const bar = useBar();
  const [herSwap, setHerSwap] = useState<{ cid: string | null; pics: Partial<HerThree> }>({ cid: null, pics: {} });
  const [errs, setErrs] = useState<Record<string, string>>({});
  /** PS1: the N each try pressed on this visit asked for (its tiles while it works) */
  const [askedN, setAskedN] = useState<Record<string, number>>({});
  // US1: unified sessions across both image and video tries (the grouping only)
  const sessions = useSessions("all", who);
  // SS3: the session in full on the right side (the output hidden), from the title row
  const sessView = useSessionView(VIEW_KEY);
  // SS1e: who made each try (the team's person) — a try sent here is the signed-in person's
  const team = useTeam();
  const runs = useStudioRuns("studio", sessions.list === null ? "waiting" : sessions.filter, team.actor.id);
  const addTry = runs.add;
  // ST-6: the hand-off below reads `add` through a ref — it changes with the session (the list arriving, a switch), and as a
  // dependency it re-ran the hand-off: the draft read again, a ?open= / ?from= fetched and its toast shown twice
  const addTryRef = useRef(addTry);
  useEffect(() => {
    addTryRef.current = addTry;
  }, [addTry]);
  // OP9 A1 (his answer 12-08: "switch to the try's own session"): a try opened by its link waits here for the sessions,
  // then its session is opened (kept per browser, as a tab's tap) and the try put in it, so the bar, the strip and Output
  // agree. Once per hand-off (`openedDone` = the opened object: the same run opened again later is a new hand-off),
  // whatever re-runs the effect.
  const [opened, setOpened] = useState<StudioTry | null>(null);
  const openedDone = useRef<StudioTry | null>(null);
  // BS1 (12-13, his answer: "it's better if it appears in the current session we're in … the logic for that should be
  // consistent"): a try no session holds any more (its session was deleted) joins the session you are in — for good, its
  // stamp moved there (adopt), not only for this visit.
  const { list: sessList, pick: pickSession, adopt: adoptTry } = sessions;
  const sessOpenId = sessions.open?.id ?? null;
  useEffect(() => {
    if (!opened || sessList === null || openedDone.current === opened) return;
    openedDone.current = opened;
    const to = sessionOfOpened(opened.session, sessList, sessOpenId);
    if (to && to !== sessOpenId) pickSession(to);
    if (to && !holderOf(opened.session, sessList)) adoptTry(to, opened.id);
    addTryRef.current({ ...opened, session: to, visit: visitOf(opened.id, sessList.find((x) => x.id === to), Date.now()) });
    queueMicrotask(() => setOpened(null));
  }, [opened, sessList, sessOpenId, pickSession, adoptTry]);
  // TB1: an Enhance opened from the running-jobs tray (no try): the session it was pressed in, while it is there
  const [wantSession, setWantSession] = useState<string | null>(null);
  useEffect(() => {
    if (!wantSession || sessList === null) return;
    const to = holderOf(wantSession, sessList)?.id ?? null;
    queueMicrotask(() => setWantSession(null));
    if (to && to !== sessOpenId) pickSession(to);
  }, [wantSession, sessList, sessOpenId, pickSession]);
  const templates = useTemplates();
  /** "Your tries" narrowed to one template ("none" = made without one); null = all */
  const [tplShow, setTplShow] = useState<string | null>(null);
  /** TPR1: the strip's template filter also lists the tries edited from it (hidden by default: they don't count for it) */
  const [tplEdited, setTplEdited] = useState(false);
  // OP9 A2: the same ids the open read reads ahead (lib/studio/stripRead.ts plainTryIds)
  const tries = useTries(useMemo(() => plainTryIds(runs.tries), [runs.tries]));
  // RV1c Part B: the lip-sync pass of the tries made with her voice (nothing read otherwise). AU1 (2026-12-12, Bartolic:
  // "for now just hide this"): the Her voice row and its pass only for a login on Adam's preview list (AccountInfo.herVoice)
  const herVoiceShown = useAccount().herVoice === true;
  const passOn = herVoiceShown;
  const passIds = useMemo(() => runs.tries.filter((t) => !t.tool && t.takes === undefined && !isCharacterSwap(t.model) && !isCharacterSwapVideo(t.model) && !isCarouselEngine(t.model) && studioKindOf(t.model, vids) === "video").map((t) => t.id), [runs.tries, vids]);
  const onNoKey = useCallback(() => openProviderKeyDialog("atlas"), []);
  const voicePass = useVoicePass({ on: passOn, ids: passIds, views: tries.byId, onNoKey });
  // CSW1: a Character swap try is read from its run's steps (what went in and out of each)
  // DG1: Describe & generate's runs are read as Character swap's (the same steps)
  const swapRuns = useSwapViews(useMemo(() => runs.tries.filter((t) => isCharacterSwap(t.model) || isDescribeEngine(t.model) || isKrea2Engine(t.model) || isQwen21Engine(t.model)).map((t) => t.id), [runs.tries]));
  // CB2: a Carousel try is read from its run's steps (the plan step's slides, the edit map's items) — the same reader
  const carouselRuns = useSwapViews(useMemo(() => runs.tries.filter((t) => isCarouselEngine(t.model)).map((t) => t.id), [runs.tries]));
  const charMenu = useRef<CharacterMenuHandle>(null);

  // the page as left last time, or a try opened again (?open=<run>), or a template picked from the Templates page
  // (?template=<id>, ST2b — applied once the list is read)
  const [wantTpl, setWantTpl] = useState<string | null>(null);
  // BK1: Trending reels handed over (?reels=), put in Character swap's place once it is there
  const [wantReels, setWantReels] = useState<string[] | null>(null);
  // CB2: a Trending carousel handed over (?engine=character-swap&carousel=), its slides put in Character swap's place once
  // it is there (swap first, then the Carousel)
  const [wantCarousel, setWantCarousel] = useState<string | null>(null);
  const [handing, setHanding] = useState(false);
  // RD1q / ST-6: the hand-off applied — its URL's query — so a re-run of the effect below (`who` known later) never applies
  // it twice nor loads a draft saved earlier over it; a new query (Open in Studio while here) is applied once in turn
  const urlHanded = useRef<string | null>(null);
  // NT1: a hand-off that arrives while the Studio is open (a tray row clicked here) runs the effect below again; the
  // effect itself reads window.location and applies each query once (urlHanded)
  const urlQuery = useSearchParams()?.toString() ?? "";
  // TB1: a tray row's run, opened by ?show= below: what it was started with, back in the bar (set further down, once the
  // tools and Enhance are there)
  const backRef = useRef<(runId: string, v: RunView, base: StudioDraft) => void>(() => {});
  // NT1: a try put on show lands on Output (not a source tab, not the session in full)
  const { showOutput } = side;
  const { set: setSessFull } = sessView;
  useEffect(() => {
    // only a query that hands something over counts (any other, e.g. a tracking tag, leaves the per-person draft load as is)
    const q0 = new URLSearchParams(window.location.search);
    const search = HAND_KEYS.some((k) => q0.has(k)) ? window.location.search : "";
    // a query is applied once while it is in the URL and forgotten once the URL is clean (the same hand-off may come again
    // in this visit); "" = this visit had a hand-off, so the saved draft is not loaded over it
    if (search) {
      if (urlHanded.current === search) return;
      urlHanded.current = search;
    } else if (urlHanded.current !== null) {
      urlHanded.current = "";
      return;
    }
    const base = loadDraft(who, studio);
    // RD1j: a Library photo handed over (?handoff=library — lib/studio/libraryHandoff.ts): it alone in the bar as a Library
    // pick, her picked, the engine; a named template is applied below once the list is read (the ?template= path)
    const hand = readLibraryHandoff(window.location.search);
    if (hand) {
      queueMicrotask(() => setDraftState(handedDraft(base, hand, (m) => studioKindOf(m, vids))));
      if (hand.templateId) queueMicrotask(() => setWantTpl(hand.templateId));
      router.replace(BASE);
      return;
    }
    let kindParam: StudioKind | null = null;
    let open: string | null = null;
    // OS2: ?from=<row or run id> — an output made before this Studio, opened on today's model (lib/studio/fromGeneration.ts)
    let from: string | null = null;
    let model: string | null = null;
    let tpl: string | null = null;
    // DT1: ?tool=draw picks a tool (/edit comes here with Draw)
    let tool: ReturnType<typeof toolKeyOf> = null;
    // BK1: ?engine=character-swap picks Character swap (/blueprints comes here); ?reels=<Trending ids> or ?kind=video
    // picks video Character swap; ?for=<character> picks her
    // HR1 (2026-12-12): while the video Character swap is off (NEON_VIDEO_OFF) the reels go to the Video Studio as it was
    // left (fitKind), her picked, into its drop box as a drag would put them (`reelsIn`). Before, the page was moved off
    // the engine (engineOn) and the reels waited for its place, which never came: nothing landed (12-03 → 12-12)
    let engine: string | null = null;
    let reels: string[] = [];
    let reelsIn = false;
    let forId: string | null = null;
    // CB2: ?engine=carousel picks the Carousel (/studio/carousel comes here), its ?photo= (our own file)
    // her picture; ?engine=character-swap&carousel=<Trending id> puts that post's slides in Character swap's place
    let carouselId: string | null = null;
    let photo: string | null = null;
    // NT1: ?show=<run> — that try on show in its own session, the bar untouched (ET2: an old Write's ?write=<run> opens
    // Seedance creative alone — it has no prompt box any more)
    let show: string | null = null;
    // TT1: + ?take=<n> — that take of a press of several (one run, its takes the strip's tiles `<run>#<n>`)
    let showTake: number | null = null;
    try {
      const q = new URLSearchParams(window.location.search);
      const kp = q.get("kind");
      kindParam = kp === "image" || kp === "video" ? kp : null;
      tool = toolKeyOf(`tool:${q.get("tool") ?? ""}`);
      const eng = q.get("engine");
      const rawReels = handedReels(q.get("reels"));
      const wantVideoSwap = kindParam === "video" || rawReels.length > 0;
      const swapVideo = eng === "character-swap" && wantVideoSwap;
      reelsIn = swapVideo && !!NEON_VIDEO_OFF;
      engine = eng === "character-swap" ? (wantVideoSwap ? (reelsIn ? null : CHARACTER_SWAP_VIDEO) : CHARACTER_SWAP) : eng === "carousel" ? CAROUSEL_ENGINE : eng === "describe" ? DESCRIBE_ENGINE : eng === "krea2" ? KREA2_ENGINE : eng === "qwen21" ? QWEN21_ENGINE : eng === "voice" ? VOICE_ENGINE : eng === "seedance-creative" ? SC_ENGINE : eng === "happywan" ? HW_ENGINE : null;
      reels = swapVideo ? rawReels : [];
      carouselId = engine === CHARACTER_SWAP ? handedCarousel(q.get("carousel")) : null;
      const ph = (q.get("photo") ?? "").trim();
      photo = engine === CAROUSEL_ENGINE && isOwnStorageUrl(ph) ? ph : null;
      const f = (q.get("for") ?? "").trim();
      forId = (engine || reelsIn) && /^[0-9a-f-]{36}$/i.test(f) ? f.toLowerCase() : null;
      const id = (q.get("open") ?? "").trim();
      open = /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
      const fr = (q.get("from") ?? "").trim();
      from = /^[0-9a-f-]{36}$/i.test(fr) ? fr.toLowerCase() : null;
      model = q.get("model");
      const t = (q.get("template") ?? "").trim();
      tpl = /^[0-9a-f-]{36}$/i.test(t) ? t.toLowerCase() : null;
      const sh = (q.get("show") ?? "").trim();
      show = !open && /^[0-9a-f-]{36}$/i.test(sh) ? sh.toLowerCase() : null;
      const tk = (q.get("take") ?? "").trim();
      showTake = show && /^[1-9]$/.test(tk) ? Number(tk) : null;
    } catch {
      open = null;
    }
    // CB2: her picture handed over lands in the Carousel's place (CB7: alone, as before)
    const withPhoto = (d: StudioDraft): StudioDraft =>
      photo ? { ...d, settings: { ...d.settings, [CAROUSEL_ENGINE]: carouselSettingsOf({ ...carouselStateOf(d.settings[CAROUSEL_ENGINE]), pictures: [{ url: photo, kind: "image", label: "Her picture", from: "Handed over" }] }) } } : d;
    const bareKind = !open && !show && !from && !tool && !engine && !tpl && !model && kindParam ? kindParam : null;
    queueMicrotask(() =>
      setDraftState(
        tool && !open
          ? { ...base, model: toolId(tool) }
          : reelsIn && !open
            ? { ...fitKind(base, "video", vids), ...(forId ? { characterId: forId } : {}) }
            : engine && !open
              ? withPhoto({ ...base, model: engine, ...(forId ? { characterId: forId } : {}) })
              : model && !open && !from && !tpl
                ? { ...base, model }
                : bareKind
                  ? fitKind(base, bareKind, vids)
                  : base,
      ),
    );
    if ((tool || engine || reelsIn) && !open) {
      const want = reels;
      if (want.length) queueMicrotask(() => setWantReels(want));
      const post = carouselId;
      if (post) queueMicrotask(() => setWantCarousel(post));
      router.replace(BASE);
      return;
    }
    if (tpl && !open) {
      const want = tpl;
      queueMicrotask(() => setWantTpl(want));
      router.replace(BASE);
      return;
    }
    if (model && !open && !from) {
      router.replace(BASE);
      return;
    }
    if (bareKind) {
      router.replace(BASE);
      return;
    }
    if (from && !open) {
      const id = from;
      loadFrom(id)
        .then((got) => {
          if ("error" in got) throw new Error(got.error);
          const d = got.row ? draftOfGeneration(got.row, base) : null;
          if (!d) throw new Error(OPEN_COPY.cannot);
          setDraftState(d);
          // the output in the strip as a try, so it shows: a model run's by its run (useTries reads its result row), anything
          // else by the row itself; named by the model that made it (a Qwen swap's try is no Character swap try with steps)
          const row = got.row!;
          const run = genShapeOf(row) === "run" ? genRunOf(row) : null;
          const tryId = run ?? row.id.toLowerCase();
          addTryRef.current({ id: tryId, at: Date.now(), model: run ? d.model : row.model || d.model, template: null, original: null });
          setSel(tryId);
          const short = runShortId(tryId);
          toast({ kind: "ok", title: `Opened ${short}`, detail: "Its model, prompt, pictures and settings as they are today. Nothing is spent until you press Generate." });
        })
        .catch((e: unknown) => toast({ kind: "err", title: "Not opened", detail: e instanceof Error ? e.message : String(e) }))
        .finally(() => router.replace(BASE));
      return;
    }
    if (show) {
      // NT1: the try on show in its own session (the same put-in as ?open=); TB1: and what it was started with back in the
      // bar (backRef). An Enhance is no try: the bar it was pressed from, the enhanced prompt in the box
      const runId = show;
      const take = showTake;
      getRun(runId)
        .then((v) => {
          if (!isEnhanceStamp(v.studio)) {
            if (v.workflow.slug === "carousel" || isCarouselRun(v.studio)) {
              setOpened({ id: runId, at: Date.parse(v.createdAt) || Date.now(), model: CAROUSEL_ENGINE, template: null, original: null, session: sessionOfStamp(v.studio) });
            } else {
              const t = tryOfRun(runId, v.createdAt, { studio: v.studio as { model?: unknown; template?: unknown } });
              setOpened(t);
            }
            setSel(take !== null ? `${runId}#${take}` : runId);
            showOutput();
            setSessFull(false);
          }
          backRef.current(runId, v, base);
        })
        .catch((e: unknown) => toast({ kind: "err", title: "Not shown", detail: e instanceof Error ? e.message : String(e) }))
        .finally(() => router.replace(BASE));
      return;
    }
    if (!open) return;
    const runId = open;
    getRun(runId)
      .then((v) => {
        // CB2: a carousel run (the Studio's Carousel, or an older one: History's Open in Studio) — her picture, the
        // positions, her face back on the Carousel engine; the run a try of the strip
        if (v.workflow.slug === "carousel" || isCarouselRun(v.studio)) {
          const c = carouselDraftOf(base, v);
          if (!c) throw new Error("That carousel does not hold its picture.");
          setDraftState(c);
          setOpened({ id: runId, at: Date.parse(v.createdAt) || Date.now(), model: CAROUSEL_ENGINE, template: null, original: null, session: sessionOfStamp(v.studio) });
          setSel(runId);
          toast({ kind: "ok", title: `Opened carousel ${runShortId(runId)}`, detail: "Her picture, her face and the positions. Nothing is spent until you press Generate." });
          return;
        }
        const d = openedDraft({ studio: v.studio, inputs: v.inputs, model, characterId: null }, base);
        if (!d) throw new Error("That try does not hold what was sent.");
        setDraftState(d);
        // BK1: the run is put in the strip as a try (it may be older than the tries read), so its steps and buttons show
        if (v.studio) {
          const t = tryOfRun(runId, v.createdAt, { studio: v.studio as { model?: unknown; template?: unknown } });
          setOpened(t.model ? t : { ...t, model: d.model });
        }
        setSel(runId);
        toast({ kind: "ok", title: `Opened try ${runShortId(runId)}`, detail: "Its model, prompt, pictures and settings. Nothing is spent until you press Generate." });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Not opened", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => router.replace(BASE));
  }, [router, studio, BASE, vids, who, setDraftState, setDraft, urlQuery, showOutput, setSessFull]);
  const engineKind: StudioKind = draft ? studioKindOf(draft.model, vids) : (studio ?? "image");
  useEffect(() => {
    if (!draft) return;
    saveDraft(who, draft);
    try {
      window.localStorage.setItem(LAST_STUDIO_KEY, studioKindOf(draft.model, vids));
    } catch {
      /* no storage */
    }
  }, [draft, vids, who]);
  useEffect(() => {
    if (!wantTpl || !draft || templates.list === null) return;
    const t = templates.list.find((x) => x.id === wantTpl);
    queueMicrotask(() => {
      setWantTpl(null);
      if (!t) return toast({ kind: "err", title: "That template is gone", detail: "It was deleted." });
      setDraft((d) => ({ ...d, template: { id: t.id, name: t.name }, prompt: normalizeTags(t.prompt) }));
      toast({ kind: "ok", title: `Template “${t.name}”`, detail: "Its prompt is in the box. Pick the pictures, then Generate." });
    });
  }, [wantTpl, draft, templates.list, setDraft]);

  useEffect(() => {
    fetchCharacters()
      .then(setCharacters)
      .catch(() => setCharacters([]));
  }, []);
  // TB1: her three pictures as a Character swap try got them, once the characters are read (its Use again's overrides)
  const [wantHer, setWantHer] = useState<{ cid: string | null; her: HerThree } | null>(null);
  useEffect(() => {
    if (!wantHer || characters === null) return;
    const own = herThree(characters.find((c) => c.id === wantHer.cid) ?? null);
    queueMicrotask(() => {
      setWantHer(null);
      setHerSwap({ cid: wantHer.cid, pics: herOverridesOf(wantHer.her, own) });
    });
  }, [wantHer, characters]);

  const swapOn = isCharacterSwap(draft?.model);
  // CB2: the Carousel (the Nano Banana carousel: one picture of her → her positions)
  const carouselOn = isCarouselEngine(draft?.model);
  // CSW3: a tool in the bar (tools/useTools.ts)
  const toolOn = isToolEngine(draft?.model);
  const tools = useTools({ studio: VIEW_KEY, draft, setDraft, characters, tries: runs.tries, add: runs.add, sel, select: setSel });
  const videoSwapOn = isCharacterSwapVideo(draft?.model);
  const describeOn = isDescribeEngine(draft?.model);
  const krea2On = isKrea2Engine(draft?.model);
  // Q21: Qwen 2.1 (the BFS head swap on the account's RunPod endpoint; Gemini writes its prompt)
  const qwen21On = isQwen21Engine(draft?.model);
  const voiceOn = isVoiceEngine(draft?.model);
  // SC1: Seedance creative (Neon watches a clip and writes the prompt; Generate = a plain Seedance 2.5 try)
  const scOn = isScEngine(draft?.model);
  // HW1/HW2: Motion control (the reel's skeleton, depth map or the reel itself drives HappyWan from her pictures)
  const hwOn = isHwEngine(draft?.model);
  // CSW7: the view as left (the try on show, the right side and its feeds, the bar's scroll, …) put back once, then kept;
  // a try opened by its link (?open=) shows on Output instead
  const kv = useKeptView(VIEW_KEY, who, { sel, side: side.on, tplShow, her: herSwap, at: tools.at });
  const { restore: restoreView } = kv;
  const { show: showSide } = side;
  const { setAt: setToolAt } = tools;
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const opening = q.has("open") || q.has("show");
    restoreView((v) => {
      if (!opening) {
        setSel(v.sel);
        showSide(v.side);
      }
      setTplShow(v.tplShow);
      setHerSwap(v.her);
      setToolAt(v.at);
    });
  }, [restoreView, showSide, setToolAt]);
  const kvView = kv.view;
  const srcKeep = useMemo<SourceKeep | undefined>(() => (kvView ? { places: kvView.places, onPlace: kv.place, start: kvView, set: kv.filter } : undefined), [kvView, kv.place, kv.filter]);
  // Character swap (picture or reel) and the tools are no catalog models: nothing to read for them
  const modelId = draft && !swapOn && !videoSwapOn && !toolOn && !carouselOn && !describeOn && !krea2On && !qwen21On && !voiceOn && !scOn && !hwOn ? draft.model : null;
  useEffect(() => {
    if (!modelId) return;
    let live = true;
    readModelInfo(modelId)
      .then((a) => live && setInfo({ id: modelId, a, err: null }))
      .catch((e: unknown) => live && setInfo({ id: modelId, a: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [modelId]);
  const model0 = info && info.id === modelId ? info.a?.model ?? null : null;
  // FM1: a free-text size ("W*H") becomes the Studio's formats × 1K / 2K / 4K (lib/studio/freeSize); the Playground keeps the raw field
  // FM2: Wan 2.7 / 2.7 Pro image-edit's size too, as formats × 1K / 2K sent as "W*H"
  const model = useMemo(() => (model0 ? { ...model0, fields: studioFieldsOf(model0.id, model0.fields, model0.kind === "video" ? "video" : "image") } : null), [model0]);
  const infoErr = info && info.id === modelId ? info.err : null;
  // RV1c: "Use her voice" — shown only on the RV gate, a video model, her picked with ≥ 1 voice (otherwise nothing changes)
  const herVoice = useHerVoice({ video: herVoiceShown && engineKind === "video" && model?.kind === "video" && !!modelId, characterId: draft?.characterId ?? null, agencyNames: characters?.find((c) => c.id === draft?.characterId)?.agency_names ?? null, fields: model?.fields ?? null, draft: draft?.herVoice });

  const character = characters?.find((c) => c.id === draft?.characterId) ?? null;
  const tagChars = useMemo(() => (characters ?? []).map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c) })), [characters]);
  // CSW2: her pictures picked in Her photos for this bar (the character keeps hers)
  const herOver = useMemo(() => (herSwap.cid && herSwap.cid === draft?.characterId ? herSwap.pics : {}), [herSwap, draft?.characterId]);
  /** CSW8: one of her three for this bar — a picture (Her photos, a drop on her tile), null (taken out), undefined (hers back) */
  const setHer = (k: keyof HerThree, v: string | null | undefined) =>
    setHerSwap((h) => {
      const cid = draft?.characterId ?? null;
      const pics = { ...(h.cid === cid ? h.pics : {}) };
      if (v === undefined) delete pics[k];
      else pics[k] = v;
      return { cid, pics };
    });

  const pics = useMemo(() => draft?.pictures ?? [], [draft?.pictures]);
  const kind: "image" | "video" = model?.kind === "video" ? "video" : "image";
  // AP1: every setting of the model's schema, from the Studio's starting values (studioStarts) with what was set over them
  // OW1: a carried choice the model does not offer (an old try's, a list the provider changed) falls back to the start
  const settings = useMemo(() => (draft && model ? { ...studioStarts(model.fields, kind), ...fittingSettings(model.fields, draft.settings[model.id] ?? {}) } : {}), [draft, model, kind]);
  // the pictures the try sends: the page keeps the ones left out (UR1), the model never gets them
  const used = useMemo(() => usedPictures(pics), [pics]);
  const media = useMemo(() => used.map((p) => ({ url: p.url, kind: p.kind })), [used]);
  const takes = model ? takesOf(model.fields, media) : { video: false, any: true, line: String(media.length) };
  // the model's own settings, as the Playground shows them (panelOf); a shape setting "Like picture 1" reads its shape
  const allMedia = useMemo(() => pics.map((p) => ({ url: p.url, kind: p.kind })), [pics]);
  const sizes = useMediaSize(allMedia);
  const firstPic = used.find((p) => p.kind === "image");
  const firstSizeRead = firstPic ? sizes.get(firstPic.url) : null;
  const firstSize = firstSizeRead === undefined ? undefined : firstSizeRead ? { w: firstSizeRead.w, h: firstSizeRead.h } : null;
  // CSW1: Character swap's press; BK1: its pictures (every one in use), each its own size
  const sizeOf = useCallback((url: string) => {
    const r = sizes.get(url);
    return r === undefined ? undefined : r ? { w: r.w, h: r.h } : null;
  }, [sizes]);
  const swap = useSwapPress({ on: swapOn, draft, character, herSwap: herOver, sizeOf, add: runs.add, drop: runs.drop, select: setSel });
  // DG1: Describe & generate's bar and presses (its place is Character swap's: swap.receive / swap.room)
  const describe = useDescribePress({ on: describeOn, draft, character, setDraft, sizeOf, add: runs.add, drop: runs.drop, select: setSel });
  // K2: Krea 2 i2i on RunPod RTX 5090 with dynamic HF LoRAs
  // VE1: the Voice engine's bar, press and tries (its own list, not workflow runs)
  // VE4: the Voice tries that have finished (the bar's ElevenLabs credits are read again when one does)
  const voiceSettled = runs.tries.filter((t) => isVoiceEngine(t.model) && tries.byId[t.id] && tries.byId[t.id].status !== "working").length;
  const voice = useVoiceEngine({ on: voiceOn, draft, setDraft, character, seconds: (url) => sizes.get(url)?.seconds ?? null, add: runs.add, select: setSel, drop: runs.drop, failed: (id, why) => setErrs((m) => ({ ...m, [id]: why })), settled: voiceSettled });
  // VE8: its failed tries whose dub is done go on from it
  const voiceResume = useVoiceResume({ allowed: voice.allowed, tries: runs.tries, views: tries.byId, errs, add: runs.add, select: setSel, drop: runs.drop, failed: (id, why) => setErrs((m) => ({ ...m, [id]: why })) });
  const sc = useSeedanceCreative({ on: scOn, draft, setDraft, character, sizeOf: (url) => sizes.get(url), add: runs.add, select: setSel, drop: runs.drop, failed: (id, why) => setErrs((m) => ({ ...m, [id]: why })) });
  // AU1: the sounds (a plain video model with an audio input): dropped audio files, her voices; `sounds.sent` → its audio input.
  // SC-1L: Seedance creative takes them too (Seedance 2.5's own audio input: its references, @Audio1 …)
  const sounds = useSounds({
    on: (!!modelId && kind === "video") || scOn,
    fields: scOn ? (sc.model?.fields ?? null) : (model?.fields ?? null),
    modelName: scOn ? (sc.model?.name ?? "Seedance 2.5") : (model?.name ?? "This model"),
    draft,
    setDraft,
    characterId: draft?.characterId ?? null,
    agencyNames: character?.agency_names ?? null,
  });
  const hw = useHappyWan({ on: hwOn, draft, setDraft, character, sizeOf: (url) => sizes.get(url), add: runs.add, select: setSel, drop: runs.drop, failed: (id, why) => setErrs((m) => ({ ...m, [id]: why })) });
  const krea2 = useKrea2Press({ on: krea2On, draft, character, setDraft, add: runs.add, drop: runs.drop, select: setSel });
  const qwen21 = useQwen21Press({ draft, character, setDraft, add: runs.add, drop: runs.drop, select: setSel });
  // CB2: the Carousel's bar and press
  const carousel = useCarousel({ on: carouselOn, draft, setDraft, character, add: runs.add, drop: runs.drop, select: setSel });
  // AM1: the photos the bar would reproduce (lib/studio/alreadyMade.ts sourcesOf) — the Carousel keeps its pictures apart
  const carouselPics = carouselOn ? carousel.state.pictures : null;
  const madeSources = useMemo(() => sourcesOf(draft?.model ?? "", carouselPics ?? pics, candidsOf(character).map((a) => a.url)), [draft?.model, carouselPics, pics, character]);
  // CSW4: Character swap in the Video Studio — its bar, its presses and its tries (one run each)
  const vswap = useSwapVideo({ on: videoSwapOn, draft, setDraft, character, herSwap: herOver, add: runs.add, drop: runs.drop, select: setSel, tries: useMemo(() => runs.tries.filter((t) => isCharacterSwapVideo(t.model)).map((t) => t.id), [runs.tries]) });
  // VC1: the bar's videos a right-click can cut (the content menu's Cut video): its own pictures in every engine (a plain
  // model's, Character swap's reels, Motion control's reel, Seedance creative's clip, the Voice engine's reels) and
  // Seedance creative's reference videos; each with its place's limit (the editor opens on the first seconds it takes)
  const hwControl = hw.settings.control;
  const { items: scItems, replaceItem: scReplace } = sc;
  const cutInputs = useMemo<CutInput[]>(() => {
    const limit = toolOn || voiceOn ? null : hwOn ? hwMaxSecondsOf(hwControl) : scOn ? SC_CLIP_MAX_S : videoSwapOn ? SWAP_VIDEO_MAX_SECONDS : REF_VIDEO_MAX_S;
    const own = pics
      .filter((p) => p.kind === "video")
      .map((p): CutInput => ({ pic: p, limit, put: (cut) => setDraft((d) => ({ ...d, pictures: withCut(d.pictures, p.url, cut) })) }));
    const scRefs = scOn
      ? scItems
          .filter((i) => i.kind === "video" && !pics.some((p) => p.url === i.url))
          .map((i): CutInput => ({ pic: { url: i.url, kind: "video", label: "Reference", from: "Reference" }, limit: SEEDANCE_REF_MAX_S, put: (cut) => scReplace(i.url, cut.url) }))
      : [];
    return [...own, ...scRefs];
  }, [pics, toolOn, voiceOn, hwOn, hwControl, scOn, videoSwapOn, setDraft, scItems, scReplace]);
  const cutting = useCutInputs(cutInputs);
  // HC1: the files this press sends that may be another character's (lib/studio/herCheck.ts) — a plain model's pictures,
  // each engine's pictures / reels / references (its Inputs list where it has one); the tools make no try of hers
  const herCheckPics: readonly HerCheckPic[] = toolOn
    ? []
    : carouselOn
      ? (carouselPics ?? [])
      : swapOn
        ? swap.places
        : describeOn
          ? [...describe.places, ...describe.refs]
          : krea2On
            ? krea2.places
            : qwen21On
              ? qwen21.places
              : voiceOn
                ? voice.reels
                : videoSwapOn
                  ? vswap.reels
                  : hwOn
                    ? (hw.sentView?.refs ?? []).filter((r) => r.kind !== "audio")
                    : scOn
                      ? (sc.sentView?.refs ?? []).filter((r) => r.kind !== "audio")
                      : used;
  // (her own files are left out of the read: keyed on the files and her, not on each render's lists)
  const herPicsKey = herCheckPics.map((p) => `${p.url}#${p.her?.id ?? ""}`).join(" ");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const herAsk = useMemo(() => herFactUrls(herCheckPics, character), [herPicsKey, character]);
  const herFacts = useHerFacts(herAsk);
  /** the sets already answered "Generate with <her>" (asked once per set of files and character) */
  const herPassed = useRef(new Set<string>());
  /** HC1: before a press — a file of another character asks first; false = the press stops (Cancel, or Switch to her) */
  const herCheckOk = async (): Promise<boolean> => {
    if (!draft || !character || !characters?.length) return true;
    const pics = herCheckPics;
    const facts = await herFacts(herFactUrls(pics, character));
    if (!facts) return true;
    const g = herCheckOf({ selected: character, pics, facts, names: new Map(characters.map((c) => [c.id, c.name?.trim() || "her"])) });
    if (!g || herPassed.current.has(g.key)) return true;
    const words = { title: HER_CHECK_COPY.title(g), body: HER_CHECK_COPY.body(g), cancelLabel: HER_CHECK_COPY.cancel, danger: false };
    const answer = g.instead
      ? await ask({ ...words, confirmLabel: HER_CHECK_COPY.switchTo(g), altLabel: HER_CHECK_COPY.anyway(g) })
      : (await confirm({ ...words, confirmLabel: HER_CHECK_COPY.anyway(g) }))
        ? "alt"
        : null;
    if (answer === "alt") {
      herPassed.current.add(g.key);
      return true;
    }
    const to = answer === "confirm" && g.instead ? characters.find((c) => c.id.toLowerCase() === g.instead!.id) : undefined;
    if (to && !followHer({ draft, setDraft, tools, characters, id: to.id })) toast({ kind: "ok", ...HER_CHECK_COPY.switched(to.name) });
    return false;
  };
  // a reference opened big (Bartolic: "when we click on reference it should display bigger") — THE lightbox, ← → through
  // the references in their order
  const [lb, setLb] = useState<string | null>(null);
  // LB1: the output's media opened big — the same lightbox over the try on show's items (the open one's URL, held for
  // the try it was opened on: `lbOut` below); one open at a time: a reference's open closes the output's and back
  const [lbOutAt, setLbOutAt] = useState<{ url: string; on: string } | null>(null);
  // CB5a: a Carousel try hands the items it opened over (its slides as they are in place, or one step's pictures)
  const [carLb, setCarLb] = useState<LbItem[] | null>(null);
  // LB2: what a try was sent with, opened big (its own list in the lightbox, ← → through them)
  const [sentLb, setSentLb] = useState<{ items: LbItem[]; at: string } | null>(null);
  const openSent = useCallback((list: readonly SentPic[], url: string) => {
    setLb(null);
    setLbOutAt(null);
    const seen = new Set<string>();
    const items = list
      .filter((p) => !seen.has(p.url) && (seen.add(p.url), true))
      .map((p, i) => plainLbItem({ key: p.url, url: p.url, video: p.kind === "video", id: `Input ${i + 1}`, name: p.label || p.from || `Input ${i + 1}` }));
    setSentLb({ items, at: url });
  }, []);
  // LB3 (12-13, Bartolic: the try panel's "Sent with it" thumbs "cant be opened in lightbox"): this page renders the
  // SentZoomProvider itself, so the useSentZoom hook here read the context above it (none) and spread nothing; call openSent
  const sentZoom = useCallback((list: readonly SentPic[], url: string, label: string) => zoomProps(() => openSent(list, url), label), [openSent]);
  const openRef = useCallback((k: string | null) => {
    setLbOutAt(null);
    setSentLb(null);
    setLb(k);
  }, []);
  // DG6 (the owner: "Lightbox doesn't work on character references"): Describe & generate's references and clothing live
  // in its settings, not in the bar's pictures — they join the lightbox's list so a click on them opens it too
  const dRefs = describe.refs;
  const dCloth = describe.clothing;
  // SC1: Seedance creative's pictures (her references, the labelled ones) likewise
  const scLb = sc.lbExtra;
  const hwLb = hw.lbExtra;
  const lbPics = useMemo<StudioPic[]>(() => {
    if (!describeOn && !scOn && !hwOn) return pics;
    const extra: StudioPic[] = scOn
      ? scLb
      : hwOn
        ? hwLb
        : [
          ...dRefs.map((r) => ({ url: r.url, kind: "image" as const, label: r.label, from: "Reference" })),
          ...Object.values(dCloth).map((c) => ({ url: c.url, kind: "image" as const, label: c.label, from: "Clothing" })),
        ];
    const have = new Set(pics.map((p) => p.url));
    return [...pics, ...extra.filter((p) => !have.has(p.url) && (have.add(p.url), true))];
  }, [describeOn, scOn, hwOn, pics, dRefs, dCloth, scLb, hwLb]);
  const sizesRead = mediaReads();
  const lbItems = useMemo<LbItem[]>(
    () =>
      lbPics.map((p, i) => {
        const s = sizes.get(p.url);
        const ar = s ? s.w / s.h : p.kind === "video" ? 9 / 16 : 3 / 4;
        return {
          key: p.url,
          url: p.url,
          video: p.kind === "video",
          ar,
          ratio: s ? ratioOf(s.w, s.h) : "",
          id: `Reference ${i + 1}`,
          name: p.label || p.from,
          sub: p.from,
          seconds: s?.seconds ?? 0,
          sources: [],
          info: [{ label: "From", value: p.from || "—" }],
          file: { type: (p.url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toUpperCase() || (p.kind === "video" ? "MP4" : "PNG"), bytes: null },
          link: null,
          thumb: p.url,
        };
      }),
    // sizes: the shared map, read again on each render the reads cause
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lbPics, sizes, sizesRead],
  );
  // DU1: the Duration's "Auto" = the reference video's length (@Video1, read from the file's metadata in the browser)
  const refVideo = used.find((p) => p.kind === "video");
  const refRead = refVideo ? sizes.get(refVideo.url) : undefined;
  const refSeconds: number | null | undefined | false = !refVideo ? false : refRead === undefined ? undefined : (refRead?.seconds ?? null);
  const dur = useMemo(() => autoDurationOf(model?.kind === "video" ? model.fields : [], settings, refSeconds), [model, settings, refSeconds]);
  const formValues = useMemo<Record<string, FieldValue>>(() => (model ? { ...initialValues(model.fields), ...studioDefaults(model.fields), ...dur.shown } : {}), [model, dur.shown]);
  const panel0 = model ? panelOf(model, formValues) : null;
  // AP1: every setting the schema offers is a row (the Seed last); the price below is read from the very inputs Generate sends
  const panel = panel0 ? { ...panel0, settings: withAutoDuration(panel0.settings, dur) } : null;
  const sent = model ? sentSettings(model.fields, dur.sent, firstSize, kind) : { settings: {}, waiting: false };
  // CSW3: the prompt's tags (@img1, @vid1) written the model's way at send time (lib/studio/tags.ts)
  const sentPrompt = model && draft ? toModelPrompt(draft.prompt, model.id, kind) : "";
  const built = model && draft ? buildStudioInputs(model.fields, sentPrompt, sent.settings, media, sounds.sent) : null;

  // RV1c price fix (2026-12-05): her voice on → the price is read off the inputs Generate will send WITH her line
  // (withHerVoice: the longer video, the native audio off), plus the lip-sync pass (lib/voice/herVoice.ts herVoicePriceOf)
  const hv = herVoice.ui.value;
  const herPrice = herVoice.ui.active && built?.ok && model
    ? herVoicePriceOf(model.fields, built.inputs, { method: hv.method, text: hv.text, spoken: hv.spoken, line: herVoice.ui.reused, lipPerSecond: perSecondOf(herVoice.ui.lip[hv.engine]) })
    : null;
  // the price of one try, read again a moment after the inputs change (free)
  const builtKey = built?.ok && model && !dur.waiting ? JSON.stringify({ model: model.id, inputs: herPrice ? herPrice.inputs : built.inputs }) : "";
  // ST-9 (OP3): the same inputs but the words — a change of the prompt alone is asked after a longer pause (a few models
  // price by characters, so the words still count; the server's quote is a call to Atlas each time)
  const builtShape = builtKey && sentPrompt ? builtKey.split(JSON.stringify(sentPrompt)).join('"…"') : builtKey;
  const askedShape = useRef("");
  useEffect(() => {
    if (!builtKey) {
      queueMicrotask(() => setEstimate(null));
      return;
    }
    const wordsOnly = builtShape === askedShape.current;
    const t = setTimeout(async () => {
      askedShape.current = builtShape;
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: builtKey });
        const b = (await res.json().catch(() => null)) as { estimate?: { usd?: number } | null } | null;
        const usd = b?.estimate?.usd;
        setEstimate(typeof usd === "number" && usd > 0 ? usd : null);
      } catch {
        setEstimate(null);
      }
    }, wordsOnly ? PRICE_WORDS_PAUSE_MS : PRICE_PAUSE_MS);
    return () => clearTimeout(t);
  }, [builtKey, builtShape]);

  // MC1: the Studio as Claude sees it (play/live/useLive.ts) — the engine, its settings as Generate sends them, her, the
  // ticked inputs with their tags, the prompt; Claude's prompt comes back into the box (a plain model only)
  const liveState = useMemo<Omit<LiveState, "at"> | null>(() => {
    if (!draft || (modelId && !model)) return null;
    const tags = tagsOf(pics);
    const settingsOf = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter((e): e is [string, LiveValue] => ["string", "number", "boolean"].includes(typeof e[1])));
    return {
      studio: engineKind,
      model: model && modelId ? { id: model.id, name: model.name } : null,
      custom: modelId ? null : engineLabel(draft.model),
      settings: model && modelId ? settingsOf(sent.settings) : {},
      characterId: draft.characterId,
      pics: pics.flatMap((p, i) => (tags[i] ? [{ tag: tags[i], url: p.url, kind: p.kind, label: p.label, from: p.from }] : [])),
      leftOut: pics.length - used.length,
      prompt: draft.prompt,
      template: draft.template?.name ?? null,
      // AG1: the session open here — the connector's runs land in it
      session: sessOpenId,
    };
  }, [draft, modelId, model, pics, used, sent.settings, engineKind, sessOpenId]);
  const claude = useLive(engineKind, liveState, (prompt) => {
    if (!modelId) return false;
    // TPR1: Claude's prompt is not the template's: the pick goes (a try made with it would not count for it anyway)
    setDraft((d) => ({ ...d, prompt: normalizeTags(prompt), template: null }));
    toast({ kind: "ok", title: "Claude wrote the prompt", detail: "It is in the box. Read it, then Generate." });
    return true;
  });

  // EP3: Enhance prompt under a plain model's prompt (composer/useEnhance.ts) — what Claude's connector sees, read by the
  // LLM picked: the model and its settings as Generate sends them, her description, the tagged references, the prompt
  const enhanceRefs = useMemo<EnhanceRef[]>(() => {
    const tags = tagsOf(pics);
    return [
      ...pics.flatMap((p, i) => (tags[i] ? [{ tag: tags[i], url: p.url, kind: p.kind, label: p.label, from: p.from, ...(p.poster ? { poster: p.poster } : {}) }] : [])),
      ...(sounds.takes ? sounds.list.flatMap((x, i) => (sounds.tags[i] ? [{ tag: sounds.tags[i], url: x.url, kind: "audio" as const }] : [])) : []),
    ];
  }, [pics, sounds.takes, sounds.list, sounds.tags]);
  // TB1: the bar as a try's stamp holds it, every picture (the left-out ones too) — kept with an Enhance, so its row in the
  // running-jobs tray opens this setup again
  const barTpl = draft?.template ? (templates.list?.find((t) => t.id === draft.template!.id) ?? null) : null;
  const enhanceBar = useMemo(() => (draft && modelId ? { ...stampOf(draft, barTpl), pictures: draft.pictures } : null), [draft, modelId, barTpl]);
  const enhance = useEnhance(!!modelId && !!model, {
    studio: engineKind,
    model: model?.name ?? "",
    settings: Object.entries(liveState?.settings ?? {}).flatMap(([k, v]) => {
      const value = settingValueOf(k, v);
      return value ? [{ label: model?.fields.find((f) => f.name === k)?.label?.trim() || fieldWords(k), value }] : [];
    }),
    her: character ? { name: character.name, description: descriptionOf(readStoredLook(character.settings?.look), readKrea2Config(character.settings?.krea2)?.details) } : null,
    refs: enhanceRefs,
    prompt: draft?.prompt ?? "",
    characterId: draft?.characterId ?? null,
    put: (prompt) => {
      if (!modelId) return false;
      // as Claude's: the enhanced prompt is not the template's (the pick goes); a tool's marked words are no longer there
      setDraft((d) => ({ ...d, prompt: normalizeTags(prompt), template: null }));
      tools.clearMark();
      return true;
    },
    bar: enhanceBar,
    open: (runId) => router.push(studioHref(engineKind, new URLSearchParams({ show: runId }))),
  });

  // ── pictures ──
  const has = useCallback((url: string) => pics.some((p) => p.url === url), [pics]);
  /** why one more of this kind does not fit the model (null = it does) */
  const noRoom = (list: readonly StudioPic[]): string | null => {
    if (!model) return null;
    const p = placeMedia(model.fields, usedPictures(list).map((x) => ({ url: x.url, kind: x.kind })), false);
    return p.ok ? null : p.error;
  };
  // pictures the model has no room for are still added, left out (UR1: "I could have 10 references but only use 2")
  const placed = (cur: readonly StudioPic[], list: readonly StudioPic[], first: boolean) => {
    let next = [...cur];
    let why: string | null = null;
    let out = 0;
    for (const pic of first ? [...list].reverse() : list) {
      if (next.some((p) => p.url === pic.url)) continue;
      const full = noRoom(withPicture(next, picUsed(pic, true), null, first) ?? next);
      if (full) (why = full), out++;
      next = withPicture(next, picUsed(pic, !full), null, first) ?? next;
    }
    return { next, changed: next.length !== cur.length, why, out };
  };
  const addAll = (list: readonly StudioPic[], first = false) => {
    const r = placed(draft?.pictures ?? [], list, first);
    if (!r.changed) return;
    if (r.why) toast({ kind: "ok", title: r.out > 1 ? `${r.out} added, left out` : "Added, left out", detail: `${model?.name ?? "This model"}: ${r.why} Tick one to use it.` });
    setDraft((d) => ({ ...d, pictures: placed(d.pictures, list, first).next }));
  };
  const add = (pic: StudioPic, first: boolean) => addAll([pic], first);
  /** a picture in or out of the try (it stays on the page either way) */
  const toggleUse = (url: string) => {
    const cur = draft?.pictures ?? [];
    const on = cur.some((p) => p.url === url && p.off);
    const next = cur.map((p) => (p.url === url ? picUsed(p, on) : p));
    const why = on ? noRoom(next) : null;
    if (why) return toast({ kind: "err", title: `${model?.name ?? "This model"}: not used`, detail: `${why} Leave another one out first.` });
    setDraft((d) => ({ ...d, pictures: d.pictures.map((p) => (p.url === url ? picUsed(p, on) : p)) }));
  };
  // CSW1: Character swap's picture to reproduce — first and sent; the page's other pictures stay (left as they were)
  // BK1: a picture ADDS to the place (after the others; one already in use stays where it is)
  const setPlace = (pic: StudioPic) => setDraft((d) => (d.pictures.some((p) => p.url === pic.url && !p.off) ? d : { ...d, pictures: [...d.pictures.filter((p) => p.url !== pic.url), picUsed(pic, true)] }));
  // CSW2: the bar's places — what a drag, + on a tile, Upload or a file dropped on the bar lands in (source/useBar.tsx).
  // Character swap's / Describe & generate's picture; else the model's pictures, up to its limits as today
  const swapPlaceOn = swapOn || describeOn || krea2On || qwen21On;
  // BK1: the place takes several (Put N in the bar lands them all, up to SWAP_BULK_MAX)
  const swapReady = useBarPlace(swapPlaceOn ? { id: SWAP_PLACE, order: 0, accepts: pictureAccepts(), put: (p) => void swap.receive(p, setPlace), many: true, room: swap.room, showsIncoming: true } : null);
  // CSW4: the video swap's reel place (a picture is refused with its sentence; a longer reel lands as its first seconds)
  // DZ1: a Trending carousel handed over (?carousel=) waits in the place too, as a tile
  const incomingSwap = useIncoming(videoSwapOn ? "swap-reel" : swapPlaceOn ? SWAP_PLACE : null) + (handing ? 1 : 0);
  // DG2: Describe & generate's references field — a drag let go over it, or + on a Library picture or one of hers
  const refsOver = useBarPlace(
    describeOn
      ? {
          id: DESCRIBE_REFS_PLACE,
          order: 1,
          aimed: true,
          accepts: (shape) => (describe.refs.length >= DESCRIBE_MAX_REFS ? refuse(`At most ${DESCRIBE_MAX_REFS} references`) : pictureAccepts()(shape)),
          put: describe.putRef,
          prefers: (it) => !describe.clothingFor && it.from === "pic" && isReferencePic(it.pic),
        }
      : null,
  );
  // DG4: the clothing slots — one aimed place, a spot per picture ("describe-clothing#<url>"); a clicked slot takes the next +
  useBarPlace(
    describeOn
      ? {
          id: DESCRIBE_CLOTHING_PLACE,
          order: 2,
          aimed: true,
          accepts: (shape) => (describe.places.length ? pictureAccepts()(shape) : refuse("Add the picture to describe first")),
          put: (pic, at) => {
            const of = clothingOfSpot(at) ?? describe.clothingFor;
            if (of && describe.places.some((p) => p.url === of)) describe.putClothing(of, pic);
          },
          prefers: () => !!describe.clothingFor,
        }
      : null,
  );
  const barAim = useBarAim();
  const clothingOver = clothingOfSpot(barAim);
  const reelReady = useBarPlace(videoSwapOn ? { id: "swap-reel", order: 0, accepts: reelAccepts(SWAP_VIDEO_REFUSAL), put: (p) => void vswap.receive(p), maxSeconds: SWAP_VIDEO_MAX_SECONDS, many: true, room: vswap.room, showsIncoming: true } : null);
  // CB2: the Carousel's place — CB7: up to 20 of her pictures, one carousel each (a drop ADDS, as Pose control's)
  const carouselReady = useBarPlace(carouselOn ? { id: "carousel-picture", order: 0, accepts: pictureAccepts(), put: (p) => void carousel.receive(p), many: true, room: carousel.room, showsIncoming: true } : null);
  const incomingCarousel = useIncoming(carouselOn ? "carousel-picture" : null);
  const voiceReady = useBarPlace(voiceOn ? { id: VOICE_PLACE, order: 0, accepts: reelAccepts(`The ${VOICE_NAME} engine takes a video`), put: (p) => voice.addReel(p), many: true, room: voice.room, showsIncoming: true } : null);
  const incomingVoice = useIncoming(voiceOn ? VOICE_PLACE : null);
  // SC1: Seedance creative's places — the clip (one, whole: LS1 — the Length condenses a long reel, so nothing is cut on
  // the way in; one longer than Neon watches is refused by Generate in words), her four / more of her / a product, prop or
  // scene (an aimed spot per tile), and any other picture (the place clicked for, else by kind)
  const scClipReady = useBarPlace(scOn ? { id: SC_CLIP_PLACE, order: 0, accepts: reelAccepts("The clip is a video: Neon watches it"), put: (p) => sc.setClip(p), showsIncoming: true } : null);
  const incomingSc = useIncoming(scOn ? SC_CLIP_PLACE : null);
  // SC-1L: her references take a picture or a video as it is (a reel longer than Seedance's 30 s lands as its first 30 s);
  // a reel let go elsewhere is the clip, unless the list's add place was clicked for it
  useBarPlace(scOn ? { id: SC_PICS_PLACE, order: 1, aimed: true, accepts: mediaAccepts(), put: (p, at) => sc.put(p, scSpotOf(at)), maxSeconds: SEEDANCE_REF_MAX_S } : null);
  useBarPlace(scOn ? { id: "sc-more", order: 1, accepts: mediaAccepts(), put: (p) => sc.put(p, null), maxSeconds: SEEDANCE_REF_MAX_S, prefers: () => sc.pickFor === "extra" } : null);
  const incomingScMore = useIncoming(scOn ? "sc-more" : null) + useIncoming(scOn ? SOUNDS_SPOT : null);
  // HW1: Motion control's places — the reel (one; a longer trending reel lands as its first 15 s), her six (an aimed
  // spot per tile), and any other picture (the place clicked for, else a Library picture = the outfit)
  const hwReelReady = useBarPlace(hwOn ? { id: HW_REEL_PLACE, order: 0, accepts: reelAccepts(`${HW_NAME} follows a reel's movement`), put: (p) => hw.setReel(p), maxSeconds: HW_REEL_MAX_S, showsIncoming: true } : null);
  const incomingHw = useIncoming(hwOn ? HW_REEL_PLACE : null);
  useBarPlace(hwOn ? { id: HW_PICS_PLACE, order: 1, aimed: true, accepts: pictureAccepts(), put: (p, at) => hw.put(p, hwSpotOf(at)) } : null);
  useBarPlace(hwOn ? { id: "hw-more", order: 1, accepts: pictureAccepts(), put: (p) => hw.put(p, null) } : null);
  const incomingHwMore = useIncoming(hwOn ? "hw-more" : null);
  const modelPlace: BarPlace | null = !voiceOn && !scOn && !hwOn && !swapOn && !describeOn && !krea2On && !qwen21On && !videoSwapOn && !toolOn && !carouselOn && draft ? { id: "model-pictures", order: 0, accepts: modelAccepts({ name: model?.name ?? "This model", any: takes.any, video: takes.video }), put: (p) => add(p, false), maxSeconds: REF_VIDEO_MAX_S, many: true, showsIncoming: true } : null;
  const modelReady = useBarPlace(modelPlace);
  // DZ1: pictures, reels and sounds on their way in — waiting tiles in the panel
  const incomingModel = useIncoming(modelPlace ? modelPlace.id : null) + useIncoming(modelPlace && sounds.takes ? SOUNDS_SPOT : null);
  // BK1: the reels handed over (?reels=) land once the bar's places are there, as a drag would (landAll: the first place
  // that takes a reel — video Character swap's, an engine's own, a model's; brought over, cut to that place's length).
  // HR1: a catalog model's place only once its fields are read (before that it would take a reel as a picture)
  const landAll = bar.landAll;
  const placesReady = !!draft && (!modelId || !!model);
  useEffect(() => {
    if (!wantReels || !placesReady) return;
    const items = wantReels.map((id): BarItem => ({ from: "trending", t: { id, slide: 0, kind: "video", handle: "", poster: null, seconds: null, slides: null } }));
    queueMicrotask(() => setWantReels(null));
    void landAll(items);
  }, [wantReels, placesReady, landAll]);
  // CB2: a Trending carousel handed over (?engine=character-swap&carousel=): the whole post copied over (free; the
  // originals), its pictures put in Character swap's place in the post's order (they replace what was there), at most
  // SWAP_BULK_MAX — one swap each; a result then goes to the Carousel (dropped into its place)
  useEffect(() => {
    if (!wantCarousel || !swapOn) return;
    const id = wantCarousel;
    queueMicrotask(() => {
      setWantCarousel(null);
      setHanding(true);
    });
    fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, media: "all" }) })
      .then(async (res) => {
        const b = (await res.json().catch(() => null)) as { files?: { url?: unknown; kind?: unknown }[]; error?: unknown } | null;
        if (!res.ok) throw new Error(typeof b?.error === "string" ? b.error : `HTTP ${res.status}`);
        const { pics, left } = slidesOfCopy(b?.files ?? [], SWAP_BULK_MAX);
        if (!pics.length) throw new Error("That post has no pictures.");
        setDraft((d) => ({ ...d, model: CHARACTER_SWAP, pictures: pics.map((p) => picUsed(p, true)) }));
        toast({
          kind: "ok",
          title: `${countOf(pics.length, "slide")} in Character swap`,
          detail: left
            ? `The first ${SWAP_BULK_MAX}: ${SWAP_NAME} takes at most ${SWAP_BULK_MAX} at once.`
            : `In the post's order, one swap each. Then put a result in the ${CAROUSEL_NAME} for her positions. Nothing is spent until you press Generate.`,
        });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "The carousel was not brought over", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => setHanding(false));
  }, [wantCarousel, swapOn, setDraft]);
  // CSW8: a drag let go on one of her three in Character swap's bar replaces it
  const herReady = useHerDrops((swapOn || videoSwapOn) && !!character, (k, url) => setHer(k, url));
  const setSwapSettings = (x: SwapSettings) => setDraft((d) => ({ ...d, settings: { ...d.settings, [CHARACTER_SWAP]: swapSettingsValue(x) } }));
  // PC2 (the owner: "outfit should work underneath like describe and generate"): Pose control's outfit under each picture —
  // one aimed place, a spot per picture ("swap-outfit#<url>"); a clicked slot takes the next +; a Library outfit + with no
  // slot picked goes under every picture that has none yet
  // Q21o (the owner: "Qwen had an option to change clothing too … can we add that back?"): Qwen 2.1's photos wear the
  // same slot — one host for the place and the slots, the engine that is on
  const [swapOutfitFor, setSwapOutfitFor] = useState<string | null>(null);
  const setSwapOutfits = (outfits: SwapSettings["outfits"]) => setSwapSettings({ ...swap.settings, outfits });
  const outfitHost: { places: readonly StudioPic[]; outfits: SwapSettings["outfits"]; set: (o: SwapSettings["outfits"]) => void; what: string } | null = !character
    ? null
    : swapOn
      ? { places: swap.places, outfits: swap.outfits, set: setSwapOutfits, what: "the picture to reproduce" }
      : qwen21On
        ? { places: qwen21.places, outfits: qwen21.outfits, set: qwen21.setOutfits, what: "the photo" }
        : null;
  useBarPlace(
    outfitHost
      ? {
          id: SWAP_OUTFIT_PLACE,
          order: 1,
          aimed: true,
          accepts: (shape) => (outfitHost.places.length ? pictureAccepts()(shape) : refuse(`Add ${outfitHost.what} first`)),
          put: (p, at) => {
            const of = outfitOfSpot(at) ?? swapOutfitFor;
            setSwapOutfitFor(null);
            const o = { url: p.url, label: p.from === "Library" ? p.label : "" };
            const to = of && outfitHost.places.some((x) => x.url === of) ? [of] : outfitHost.places.filter((x) => !outfitHost.outfits[x.url]).map((x) => x.url);
            if (to.length) outfitHost.set({ ...outfitHost.outfits, ...Object.fromEntries(to.map((u) => [u, o])) });
          },
          prefers: (it) => !!swapOutfitFor || (it.from === "pic" && hwIsOutfitPic(it.pic)),
        }
      : null,
  );
  const swapOutfitOver = outfitOfSpot(barAim);
  /** the outfit slots the bar draws under each picture (Pose control's, Qwen 2.1's) */
  const outfitSlots: SwapOutfitSlots | null = outfitHost
    ? {
        of: outfitHost.outfits,
        picking: swapOutfitFor,
        over: swapOutfitOver,
        onPick: (of) => {
          setSwapOutfitFor(of);
          if (of) side.show("library");
        },
        onOpen: openRef,
        onRemove: (of) => outfitHost.set(Object.fromEntries(Object.entries(outfitHost.outfits).filter(([k]) => k !== of))),
      }
    : null;
  const movePic = (from: number, to: number) => setDraft((d) => ({ ...d, pictures: moved(d.pictures, from, to) }));
  // CSW8: a Frame tag in the bar — the frame picker on its reel; the frame picked replaces the picture where it is (its tick kept)
  const reFrame = (pic: StudioPic): (() => void) | null => {
    const known = tools.frameReel(pic);
    if (!known) return null;
    return () => bar.pickFrame(known.reel, known.at, (f) => setDraft((d) => ({ ...d, pictures: d.pictures.map((p) => (p.url === pic.url ? (p.off ? { ...f, off: true } : f) : p)) })));
  };

  const pickModel = (id: string) =>
    setDraft((d) => {
      const nextKind = studioKindOf(id, vids);
      const prevKind = studioKindOf(d.model, vids);
      const pictures = nextKind === "image" && prevKind === "video" ? d.pictures.filter((p) => p.kind === "image") : d.pictures;
      return { ...d, model: id, pictures };
    });
  const setSetting = (name: string, v: FieldValue) =>
    setDraft((d) => {
      const cur = { ...(d.settings[d.model] ?? {}) };
      if (v === null || v === "" || Array.isArray(v)) delete cur[name];
      else cur[name] = v;
      return { ...d, settings: { ...d.settings, [d.model]: cur } };
    });

  // ── Generate: one run per try; GN1: never a lock — a press sends in the background and the next can follow at once ──
  const generate = async () => {
    // CSW3: a tool in the bar presses its own button; CSW2: a press that goes brings Output back
    if (toolOn) return void (!tools.blocked && side.showOutput(), tools.press());
    // the engine on the bar (CB2: the Carousel's one run): a press that can't go says why in its own words; one that can
    // asks HC1's question first, then brings Output back (the source keeps its place for later)
    const engine: { blocked: unknown; generate: () => unknown } | null = swapOn ? swap : describeOn ? describe : krea2On ? krea2 : qwen21On ? qwen21 : voiceOn ? voice : scOn ? sc : hwOn ? hw : carouselOn ? carousel : videoSwapOn ? vswap : null;
    if (engine) {
      if (!engine.blocked) {
        if (!(await herCheckOk())) return;
        side.showOutput();
      }
      return void engine.generate();
    }
    if (!draft) return;
    if (!model) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (sent.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading picture 1's size. Try again in a moment." });
    if (dur.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading the video's length. Try again in a moment." });
    const b = buildStudioInputs(model.fields, sentPrompt, sent.settings, media, sounds.sent);
    if (!b.ok) return toast({ kind: "err", title: "Not sent", detail: b.error });
    // HC1: a picture of another character than the one selected asks first
    if (!(await herCheckOk())) return;
    // MT1 (2026-12-03): a tag the prompt names with no picture in that place (the red chip) asks before anything is sent
    const missing = missingTags(draft.prompt, [...tagsOf(pics), ...(sounds.takes ? sounds.tags : [])]);
    if (missing.length && !(await confirm({
      title: "Generate anyway?",
      body: `The prompt names ${missing.map((t) => `@${t}`).join(", ")}, but there is no ${missing.every((t) => t.startsWith("aud")) ? "sound" : "reference picture"} for ${missing.length > 1 ? "them" : "it"}. The prompt doesn't match the references.`,
      confirmLabel: "Generate anyway",
      cancelLabel: "Go back",
      danger: false,
    }))) return;
    if (!(await lowResOk(model.fields, b.inputs, setSetting))) return;
    // RV1c: her voice on → her line first (POST /api/voice/say), then the video's inputs with it; any refusal = no run
    let inputs = b.inputs;
    let herStamp: HerVoiceStamp | null = null;
    if (herVoice.ui.active) {
      if (herVoice.ui.busy) return;
      const got = await herVoice.prepare(model.fields, b.inputs);
      if (!got) return;
      inputs = got.inputs;
      herStamp = got.stamp;
    }
    // the character: her chip, else the one whose pictures these are (so the try is hers in the Feed)
    const guess = characterOfMedia(media.map((m) => m.url));
    const who = draft.characterId ?? (guess && characters?.some((c) => c.id === guess) ? guess : null);
    side.showOutput();
    // TPR1: the template is stamped only when the box holds its text (current or past); else the try is basedOn it — a
    // deleted template or a list not read yet stamps none (templatePrompts.ts templateStampOf)
    const stamp = stampOf(draft, draft.template ? (templates.list?.find((t) => t.id === draft.template!.id) ?? null) : null);
    const asked = askedNOf(inputs);
    // TR1 (2026-12-17, Bartolic: "if we wanna just click generate twice, we will click generate twice"): one press is
    // one run — the Tries control is gone; N (GPT Image) is the only count a press has
    const id = crypto.randomUUID();
    if (asked > 1) setAskedN((m) => ({ ...m, [id]: asked }));
    runs.add({ id, at: Date.now(), model: model.id, template: stamp.template, ...(stamp.basedOn ? { basedOn: stamp.basedOn } : {}), ...(stamp.edited ? { edited: true } : {}), original: null, prompt: stamp.prompt, characterId: stamp.characterId, refs: stampRefsOf(stamp.pictures) });
    setSel(id);
    try {
      const out = (await runDefinition({
        definition: modelDefinition(model, { advanced: true }),
        inputs,
        id,
        ...(who ? { characterId: who } : {}),
        note: studioNoteOf(model.name, stamp.template?.name),
        stamp: { model: model.id, provider: "atlas" },
        studio: herStamp ? { ...(stamp as unknown as Record<string, unknown>), herVoice: herStamp } : (stamp as unknown as Record<string, unknown>),
      })) as RunStartAnswer;
      // RV1c Part B: its lip-sync pass starts by itself once its video is there
      if (herStamp && out.status !== "failed" && out.status !== "cancelled") voicePass.markFresh(id, herStamp, who);
      if (out.status === "failed" || out.status === "cancelled") {
        const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
        setErrs((m) => ({ ...m, [id]: e ?? "The run failed." }));
      }
    } catch (e) {
      if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
      setErrs((m) => ({ ...m, [id]: e instanceof Error ? e.message : String(e) }));
    }
    tries.refresh();
  };
  // ⌘↵ generates from anywhere on the page
  const genRef = useRef(generate);
  // (a layout effect: the prompt box hands its last keys over in a flushSync on ⌘↵ — this ref must hold the press that
  // sees them before the window's listener below runs)
  useLayoutEffect(() => {
    genRef.current = generate;
  });
  // OP3 (the audit's ask, 2026-12-07): the prompt box keeps its last keys for a 150 ms pause; EVERY Generate goes through
  // `press`, which hands them over first (flushSync — the layout effect above then holds the press that sees them), so a
  // paid run never depends on the box losing focus
  const promptFlush = useRef<(() => void) | null>(null);
  const press = useCallback(() => {
    promptFlush.current?.();
    void genRef.current();
  }, []);
  // EP3: Enhance reads the box's last keys too (the same flush; the layout effect holds the press that sees them)
  const enhanceRef = useRef(enhance.press);
  useLayoutEffect(() => {
    enhanceRef.current = enhance.press;
  });
  const pressEnhance = useCallback(() => {
    promptFlush.current?.();
    void enhanceRef.current();
  }, []);

  // TB1 (2026-12-14, the owner: "whenever there's an item [in the] queue, it should take me to whatever the inputs were
  // there"): a row of the running-jobs tray opens what it was started with. A try: on show in its session (the hand-off
  // above) and its inputs back in the bar as its own Use again puts them (a plain model's or an engine's stamp, Character
  // swap's / Describe & generate's / Krea 2's, the Carousel's, a tool's). An Enhance: the bar it was pressed from with the
  // enhanced prompt in the box (still writing: it lands there). The toast's Undo puts the bar from before back; nothing runs.
  useLayoutEffect(() => {
    backRef.current = (runId, v, base) => {
      const st = v.studio;
      const herBefore = herSwap;
      const undo = {
        label: "Undo",
        run: () => {
          setDraftState(base);
          setHerSwap(herBefore);
        },
      };
      if (isEnhanceStamp(st)) {
        const bar = enhanceBarOf(st);
        const answer = v.status === "done" ? enhancedPrompt(v.outputs?.text) : "";
        if (!bar) {
          const copy = answer ? { action: { label: "Copy the prompt", run: () => void navigator.clipboard?.writeText(answer).catch(() => {}) } } : {};
          return toast({ kind: "err", title: "Its inputs were not kept", detail: "This Enhance was pressed before its inputs were kept with it.", ...copy });
        }
        const d = enhancedDraftOf(bar, answer, base);
        setDraftState(d);
        tools.clearMark();
        setWantSession(sessionOfStamp(st));
        if (answer) {
          enhance.reopened(bar.prompt, d.prompt);
          return toast({ kind: "ok", title: "Your Enhance, with its inputs", detail: "The model, pictures and settings you pressed it with, the enhanced prompt in the box. Nothing is spent until you press Generate.", action: undo });
        }
        if (v.status === "queued" || v.status === "running") {
          enhance.resume(runId, { from: bar.prompt, key: enhanceBarKey(bar), llm: typeof st?.model === "string" ? st.model : "" });
          return toast({ kind: "ok", title: "Back to its inputs", detail: "The enhanced prompt goes in the box once it is written.", action: undo });
        }
        return toast({ kind: "err", title: "Not enhanced", detail: `${v.error ?? "The call failed."} Its inputs are back in the bar.`, action: undo });
      }
      // a Cut-out / Depth map / Prompt try: its tool's bar
      const helper = readHelperStamp((st as { helper?: unknown } | undefined)?.helper);
      const toolBack = { input: readToolStamp(st), helper: st?.page === "helper" ? helper : null };
      if (toolBack.input || toolBack.helper) {
        if (!tools.againOf(toolBack, "Its try", toolBack.helper ? runId : undefined)) return;
        return toast({ kind: "ok", title: "Its inputs are back in the bar", detail: "What it was made from. Nothing is spent until you press the button.", action: undo });
      }
      let d: StudioDraft | null;
      let her: HerThree | null = null;
      if (v.workflow.slug === "carousel" || isCarouselRun(st)) d = carouselDraftOf(base, v);
      else {
        const got = customUseAgainOf(v, base);
        const t = tryOfRun(runId, v.createdAt, { studio: st as { model?: unknown } | undefined });
        d = got?.draft ?? openedDraft({ studio: st, inputs: v.inputs, model: t.model || null, characterId: null }, base, templates.list);
        her = got?.her ?? null;
      }
      if (!d) return toast({ kind: "err", title: "Its inputs were not read", detail: "It is on show; the bar stays as it was." });
      setDraftState(d);
      if (her) setWantHer({ cid: d.characterId, her });
      toast({ kind: "ok", title: "Its inputs are back in the bar", detail: "What it was started with: the engine, her, the pictures, the prompt and the settings. Nothing is spent until you press Generate.", action: undo });
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // GN1: a held ⌘↵ is one press (no auto-repeat runs)
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        if (e.repeat) return e.preventDefault();
        e.preventDefault();
        press();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  // ── the try on show ──
  // UA2 (2026-12-03, the owner: "when we're clicking on outputs … everything is automatically giving us the inputs that
  // we used for this. But we don't want that; we only want that if we want that by clicking use again"): a tap on a try
  // only shows it; the bar stays as it is. Its inputs come back by its Use again (UR2's tap-restores is gone).
  const tapped = useRef<string | null>(null);
  const backTo = (t: Tile) => {
    setSel(t.key);
    tapped.current = t.key;
  };
  // US1: unified tries strip — image, video, custom, and tool tries of the open session together
  // CSW3: + Keyframe's tries (free, no run: kept in the browser), numbered with the rest; DT1: + Draw's, likewise; ED1: + Edit's
  // SS1: the browser's tries of the open session (the runs are read by session)
  // SR2: a try taken out of the session by hand is not in it (a whole try by its id; one take of a swap run by its key)
  const sf = sessions.filter;
  // PS1: a tile per picture / slide — a done try by the files it made, one still at work by the N it asked for (pressed
  // here: `askedN`; read: its inputs), a Carousel try by its slides once its plan is read
  const list = useMemo(() => {
    const partsOf = (t: StudioTry): number => {
      if (isCarouselEngine(t.model)) return carouselSlidesOf(carouselRuns.byId[t.id]);
      if (isCharacterSwapVideo(t.model)) return 1;
      const tv = tries.byId[t.id];
      const files = tryFilesOf(tv);
      if (files.length) return files.length;
      if (tv?.status === "failed" || errs[t.id]) return 1;
      return askedN[t.id] ?? askedNOf(usedViewOf(t)?.inputs);
    };
    return tilesOf(
      [...runs.tries, ...[...tools.frameTries, ...tools.draw.tries, ...tools.edit.tries].filter((t) => !sf || shownInSession(t, sf)).map((t) => ({ ...t, by: team.actor.id }))]
        .sort((a, b) => b.at - a.at),
      partsOf,
    ).filter((t) => !outOfStrip(sf, t));
  }, [runs.tries, tools.frameTries, tools.draw.tries, tools.edit.tries, sf, team.actor.id, tries.byId, carouselRuns.byId, errs, askedN]);
  // SS1e: the maker's name on a tile — team mode only (with one person every try is theirs)
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const makerOf = (t: Tile): string | null => saverName(team.mode, t.by, people);
  // the Character swap / Describe & generate tries' state, per take. Before filesOf: the picked tries' files are read
  // while the page draws (pickedFiles), so it must exist by then — read after it, picking a swap try crashed the page
  // ("Cannot access … before initialization", SC1)
  const swapTiles = useMemo(() => {
    const out: Record<string, ReturnType<typeof swapTryOf>> = {};
    for (const t of list) if (t.take !== null && swapRuns.byId[t.id]) out[t.key] = swapTryOf(swapRuns.byId[t.id], t.take, null, { describe: isDescribeEngine(t.model), krea2: isKrea2Engine(t.model), qwen21: isQwen21Engine(t.model) });
    return out;
  }, [list, swapRuns.byId]);
  // SS1f ("make it selectable and downloadable") / SS3: Select in the session's header or a tile's tick box starts
  // picking, a tap then picks a try, the Feed's set bar takes the picked ones' outputs (Download: one = the file,
  // several = one zip; Save: into Saved); a session switch ends it
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [pickedIn, setPickedIn] = useState<string | null>(null);
  if (picked && pickedIn !== (sessions.open?.id ?? null)) {
    setPicked(null);
    setPickedIn(sessions.open?.id ?? null);
  }
  const [zipping, setZipping] = useState(false);
  const tileNoByKey = useMemo(() => {
    const m = new Map<string, number>();
    list.forEach((t, i) => m.set(t.key, list.length - i));
    return m;
  }, [list]);
  /** PS1: a plain try's tile's picture — its part's file (PN1: the try's N files in order), else its one */
  const plainFileOf = (t: Tile): string | null => tryFilesOf(tries.byId[t.id])[(t.part ?? 1) - 1] ?? null;
  /** what a try made, as files (a carousel's tile: its slide); nothing while it runs or when it failed */
  const filesOf = (t: Tile): { url: string; name: string }[] => {
    const no = tileNoByKey.get(t.key) ?? 0;
    const one = (url: string | null | undefined) => (url ? [{ url, name: fileNameOf(url, `try-${no}`) }] : []);
    if (t.tool) return one(tools.picOf(t.id, no)?.url);
    // PS1: a Carousel tile = its slide
    if (isCarouselEngine(t.model)) return one(carouselTileOf(carouselRuns.byId[t.id], (t.part ?? 1) - 1).url);
    if (isCharacterSwapVideo(t.model)) {
      const view = vswap.views.byId[t.id];
      return one(view ? videoTryOf(view).video : null);
    }
    if (t.take !== null) return swapTiles[t.key]?.status === "done" ? one(swapTiles[t.key]?.result) : [];
    return one(plainFileOf(t));
  };
  // unpicking the last one ends picking (the Feed's rule; Select's empty start stays until a pick)
  const pickTry = (key: string) =>
    setPicked((p) => {
      const n = new Set(p ?? []);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n.size ? n : null;
    });
  // DS1: Select's drag — a mouse press on a try that moves sets it and every try it then crosses (the Feed's paint,
  // useHold.ts useAreaPaint); while picking the press is the strip's, so it never drags a try into the bar
  const paintTry = (key: string, value: boolean) =>
    setPicked((p) => {
      if (!p || p.has(key) === value) return p;
      const n = new Set(p);
      if (value) n.add(key);
      else n.delete(key);
      return n.size ? n : null;
    });
  const stripPaint = useAreaPaint({ on: !!picked, keyOf: tryKeyOf, isPicked: (k) => !!picked?.has(k), apply: paintTry });
  // SR3b: Escape = Done (setPicked(null), the same reset) while picking, when nothing else owns it (escTaken). Read twice:
  // in capture, before any handler closes its menu or dialog (the page as it was when the key went down), and again in
  // bubble (a handler may have prevented it; one that stops it never reaches the bubble). Never prevents it itself.
  const picking = !!picked;
  useEffect(() => {
    if (!picking) return;
    let taken = false;
    const look = (e: KeyboardEvent) => {
      if (e.key === "Escape") taken = escTaken(e);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || taken || escTaken(e)) return;
      setPicked(null);
    };
    window.addEventListener("keydown", look, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", look, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [picking]);
  // SS3: Save takes the same files into Saved (starting on its character's content folder, else her own)
  const saving = useSaveTries();
  /** one file as itself, several as one zip named `base` */
  const downloadFiles = async (files: { url: string; name: string }[], base: string) => {
    if (zipping || !files.length) return;
    setZipping(true);
    try {
      if (files.length === 1) await downloadUrl(files[0].url);
      else {
        // DP1: the zip's progress, its end and any file not fetched are the running-jobs tray's row
        await zipFiles(files, namePart(base) || "tries", { from: sessions.open?.name || "Studio" });
      }
    } catch {
      // said on the tray's row
    } finally {
      setZipping(false);
    }
  };
  const downloadPicked = async () => {
    if (!picked?.size || zipping) return;
    if (!pickedFiles.length) return toast({ kind: "err", title: "Nothing to download", detail: "The picked tries have not finished." });
    await downloadFiles(pickedFiles, sessions.open?.name ?? "tries");
  };
  // ST2: the tries per template ("see what kind of prompt templates were outputed") — the strip can show one's alone
  // TPR1: a try counts for its template only when it was not edited from it (nor removed from it by hand); "Show edited"
  // lists the edited ones under the template too, marked
  const tplRules = templates.list;
  const editedBy = editedByTemplate(list, tplRules);
  const showEd = tplEdited && !!tplShow && tplShow !== "none" && (editedBy[tplShow] ?? 0) > 0;
  const byTpl = triesByTemplate(list, tplRules, showEd);
  const counted = showEd ? triesByTemplate(list, tplRules, false) : byTpl;
  // TPR1c: a saved template whose tries are all edited (none counts for it) — the strip's menu lists it with a muted
  // "n edited", and picking it shows them with Show edited on (else it could only be reached from the Templates page)
  const edOnly = (templates.list ?? []).filter((x) => (editedBy[x.id] ?? 0) > 0 && !counted.by.some((g) => g.id === x.id));
  const tplOn = tplShow && (tplShow === "none" ? byTpl.none > 0 : byTpl.by.some((g) => g.id === tplShow) || (editedBy[tplShow] ?? 0) > 0) ? tplShow : null;
  const strip = tplOn ? list.filter((t) => (tplOn === "none" ? !templateGroupOf(t, tplRules, showEd) : templateGroupOf(t, tplRules, showEd)?.id === tplOn)) : list;
  const stripGroups = groupsOfParts(strip);
  /** TPR1: a try's template as its line reads it — the name when it counts, "based on <name>" when edited from it */
  const tplLabel = (t: StudioTry): string | null => {
    const s = templateStanding(t, tplRules);
    return s ? (s.counts ? s.ref.name : `based on ${s.ref.name}`) : null;
  };
  const tplLine = (t: StudioTry): string => {
    const l = tplLabel(t);
    return l ? ` · ${l}` : "";
  };
  /** TPR1: the template filter on, a saved template's: Select's bar offers Remove from template */
  const tplOpen = tplOn && tplOn !== "none" ? (templates.list?.find((x) => x.id === tplOn) ?? null) : null;
  // SS1f / SS3: the picked tries' files (Download, Save)
  const pickedFiles = picked ? strip.filter((t) => picked.has(t.key)).flatMap(filesOf) : [];
  // SV5: a try that extracts an outfit (its prompt, its template's name) saves to the Library instead — a plain picture try
  // only (no tool, swap, carousel); Select's bar when EVERY picked try is one (a mixed pick keeps the usual Save)
  const tplNameOf = (t: Tile): string | null => {
    // TPR1: a try based on a template (edited from it) still reads its name here, as before
    const ref = t.template ?? t.basedOn ?? null;
    return ref ? (templates.list?.find((x) => x.id === ref.id)?.name ?? ref.name) : null;
  };
  const isOutfitTry = (t: Tile, prompt?: string | null): boolean =>
    !t.tool && t.take === null && !isCarouselEngine(t.model) && !isCharacterSwapVideo(t.model) && isOutfitExtraction(prompt ?? t.prompt, tplNameOf(t));
  const pickedTiles = picked ? strip.filter((t) => picked.has(t.key)) : [];
  // SV7 (2026-12-12, Bartolic: "yes fix"): Save counts only the picked tries that made something; the rest (still
  // generating, or failed) are left out and the toast says how many
  const pickedDone = pickedTiles.filter((t) => filesOf(t).length > 0).length;
  const pickedNotDone = pickedTiles.length - pickedDone;
  const outfitPick = pickedTiles.length > 0 && pickedFiles.length > 0 && pickedTiles.every((t) => isOutfitTry(t)) && pickedFiles.every((f) => !VIDEO_URL_RE.test(f.url));
  // SV6 (Adam, 2026-12-06): outfits go to the Library only — a pick that mixes outfits with other tries greys Save out and
  // says why, with one click to untick the outfits (the rest then saves to Saved as usual)
  const outfitKeys = outfitPick ? [] : pickedTiles.filter((t) => isOutfitTry(t)).map((t) => t.key);
  const mixedPick = outfitKeys.length > 0;
  const mixTip = {
    name: "Can't save outfits with other tries",
    say:
      outfitKeys.length === 1
        ? "The picked outfit goes to the Library only (her Clean folder). Press “Untick it” to save the rest to Saved, or pick only outfits to save them to the Library."
        : `The ${outfitKeys.length} picked outfits go to the Library only (her Clean folder). Press “Untick them” to save the rest to Saved, or pick only outfits to save them to the Library.`,
  };
  const outfitPickHer = pickedTiles.find((t) => t.characterId)?.characterId ?? draft?.characterId ?? null;
  // CP1: Compare — the picked tries' files side by side in the Lightbox (a carousel try = its slides)
  const [comparing, setComparing] = useState(false);
  if (comparing && !picked) setComparing(false);
  const compareItems = comparing ? pickedFiles.map((f) => plainLbItem({ key: f.url, url: f.url, video: VIDEO_URL_RE.test(f.url), name: f.name })) : [];
  // SV2: the tiles' saved tags (All generations' — the folders holding each try's files; shown right after a Save)
  const stripFiles = useMemo(() => strip.flatMap((t) => filesOf(t).map((f) => f.url)), [strip, tileNoByKey, tools, carouselRuns.byId, vswap.views.byId, swapTiles, tries.byId]);
  // SV-seed (2026-12-14): the views hooks' first reads bring the done runs' Saved tags — a first paint (useSavedFiles)
  const savedSeed = useMemo(() => joinSavedSeeds(swapRuns.saved, carouselRuns.saved, vswap.views.saved), [swapRuns.saved, carouselRuns.saved, vswap.views.saved]);
  const savedFiles = useSavedFiles(stripFiles, savedSeed);
  const savedOf = (t: Tile) => savedFiles.pathsOf(filesOf(t).map((f) => f.url));
  // UN1 (2026-12-17): a saved try's one-click Unsave — its files' rows out of every folder (Undo in the toast)
  const unsaveOf = (t: Tile): (() => void) | undefined => {
    const rows = savedFiles.rowsOf(filesOf(t).map((f) => f.url));
    return rows.length ? () => void unsaveNow({ outputs: rows }) : undefined;
  };
  // SS3: the right side shows either the output (SS4: with the strip under it again — "put back the mini sessions view
  // in the outputs") or the open session in full; a tap on a try in the session puts it on show (the tile's own tap)
  // and goes to the output
  const sessFull = sessView.on && side.on === "output";
  // ES1 (Bartolic: "dont make a seperate UI just mke it able to hide sessions"): while the editor is up the strip under it is
  // away until its Show sessions is pressed, so the picture has the whole height (the phone stacks them: always there)
  const [edSess, setEdSess] = useState(false);
  const edStage = tools.edit.stageUp && !sessFull;
  const edAlone = edStage && !edSess && !phone;
  // KS1 (Bartolic 12-17: "we scroll down, select the picture … and then go back. The session tab … jumps back up"): the
  // session in full keeps its place per session (and template filter) and gets it back each time it opens — after a try
  // was put on show, another page, a reload. Off, the same box is the strip under the output: nothing kept from it.
  const sessPlace = useScrollPlace(sessFull && !phone && sessOpenId ? `studio-sess:${engineKind}:${sessOpenId}:${tplOn ?? ""}` : null, "always");
  // a run opened by its id (?open=) shows its first take (TT1: a take the strip doesn't hold → its run's first); PS1: its
  // first picture / slide likewise (a try split once its files or slides are read)
  const selBase = (sel ?? "").split(/[#:]/)[0];
  const shown = list.find((t) => t.key === sel) ?? list.find((t) => t.id === selBase && (t.take ?? 1) === 1 && (t.part ?? 1) === 1) ?? list[0] ?? null;
  const v = shown && shown.take === null ? tries.byId[shown.id] : undefined;
  const swapView = shown && shown.take !== null ? swapRuns.byId[shown.id] : undefined;
  const shownErr = shown ? (errs[shown.id] ?? (v?.status === "failed" ? v.error : null)) : null;
  // PF-6 (OP3): the 1 Hz clock lives in the <Elapsed> leaf (it ticks only itself while it shows) — the page never takes
  // `now`, so a running try no longer redraws the whole Studio each second
  const shownNo = shown ? list.length - list.indexOf(shown) : 0;
  const shownResume = shown && isVoiceEngine(shown.model) ? voiceResume.of(shown.id) : null;
  const shownUrl = v?.status === "done" && shown ? (plainFileOf(shown) ?? v.url) : null;
  // RV1c Part B: the try's voice — "Adding her voice…", then the voiced video on show (the silent original one click away)
  const shownPass = shown && shown.take === null && passOn ? voicePass.stateOf(shown.id) : ({ kind: "none" } as const);
  const outUrl = shownPass.kind === "done" ? shownPass.url : shownUrl;
  // a Character swap try: its steps, read from its run (the strip's tiles too)
  const swapState = shown ? swapTiles[shown.key]?.status : undefined;
  const swapResult = shown ? (swapTiles[shown.key]?.result ?? null) : null;
  const ambientUrl = shownUrl && v?.kind === "image" ? shownUrl : (swapResult ?? (pics[0]?.kind === "image" ? pics[0].url : null));
  useAmbient(ambientUrl ? thumbUrl(ambientUrl, 400) : null);

  const makeVideo = (url: string, label: string, from: string) => {
    // US1: switch in place to Wan 3.0 Prime with this picture first
    setDraft((d) => ({ ...d, model: WAN_PRIME, pictures: [{ url, kind: "image" as const, label, from }, ...d.pictures.filter((p) => p.url !== url && p.kind === "image")].slice(0, 4) }));
    toast({ kind: "ok", title: "Wan 3.0 Prime, with this picture first", detail: "Write the video's prompt, then Generate." });
  };
  // CSW1: a Character swap try's own buttons — Cancel, Swap again (a new try from this one's run). Its Use again is gone
  // (the owner, 12-01 14:23Z: "kinda useless"): a tap on the try puts its picture, her and the settings back (UR2)
  const swapCancel = (runId: string) =>
    void cancelRun(runId)
      .catch((e: unknown) => toast({ kind: "err", title: "Not cancelled", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => swapRuns.refresh(runId));
  // SS1: a try stopped before the swap goes on as it is (its run continued: the swap runs)
  const swapContinue = (runId: string) =>
    continueRun(runId)
      .then(() => swapRuns.refresh(runId))
      .catch((e: unknown) => {
        if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
        toast({ kind: "err", title: "Not continued", detail: e instanceof Error ? e.message : String(e) });
      });
  const swapAgain = (view: RunView, take: number, no: number) => (reuse: SwapReuse) => {
    const m = readStudioStamp(view.studio)?.model;
    return isKrea2Engine(m) ? krea2.again(view, take, no, reuse) : isQwen21Engine(m) ? qwen21.again(view, take, no, reuse) : isDescribeEngine(m) ? describe.again(view, take, no, reuse) : swap.swapAgain(view, take, no, reuse);
  };
  // UA1: a Character swap / Describe & generate try's Use again — its inputs back in the bar, nothing runs
  const swapUseAgain = (view: RunView, no: number) => {
    if (!draft) return;
    const got = customUseAgainOf(view, draft);
    if (!got) return toast({ kind: "err", title: "Its inputs were not read", detail: "That try does not hold what was sent." });
    const cid = got.draft.characterId;
    if (got.her) {
      const own = herThree(characters?.find((c) => c.id === cid) ?? null);
      setHerSwap({ cid, pics: herOverridesOf(got.her, own) });
    }
    tapped.current = null;
    setDraftState(got.draft);
    toast({ kind: "ok", title: `Try ${no} is back in the bar`, detail: "Its picture, her, references and settings. Change what you like; nothing is spent until you press Generate." });
  };

  // CS4 (the owner: "click a button from there and it will take us to that model, like, standalone model with those
  // inputs"): a Character swap try's Seedream call → the plain model in this bar (its prompt, pictures, settings); nothing
  // runs. DS1: a Describe & generate try's generation model the same way
  const swapOpenModel = (t: SwapOpenFrom, no: number) => {
    if (!draft) return;
    const d = swapModelDraftOf(t, draft);
    if (!d) return toast({ kind: "err", title: "Not written yet", detail: `${t.maker}'s prompt is written during the run. Open it once the prompt is there.` });
    tapped.current = null;
    setDraftState(d);
    toast({ kind: "ok", title: `Try ${no}'s ${t.maker} call is in the bar`, detail: `${t.maker} with the same prompt, pictures and settings. Change what you like; nothing is spent until you press Generate.` });
  };

  // SL1 (layout A4): the try on show at its own shape — its size read once (as the "Like picture 1" setting reads one)
  const shownKind = v?.kind ?? "image";
  const shownMedia = useMemo(() => (shownUrl ? [{ url: shownUrl, kind: shownKind }] : []), [shownUrl, shownKind]);
  const shownSizes = useMediaSize(shownMedia);
  const shownSize = shownUrl ? shownSizes.get(shownUrl) : null;
  const shownAr = shownSize ? shownSize.w / shownSize.h : shownKind === "video" ? 9 / 16 : 3 / 4;
  // SL1: the try's own inputs for its side panel (the prompt, what was sent with it, the engine and her) — the run's stamp,
  // read once a try has ended; "Use again" puts them back in the three steps (as a tap on a try does, UR2)
  const [usedBy, setUsedBy] = useState<Record<string, { view: { studio?: unknown; inputs?: unknown }; model: string } | "none">>({});
  const shownId = shown?.id ?? null;
  const shownModel = shown?.model ?? "";
  const shownEnded = v?.status === "done" || v?.status === "failed";
  // OP9: a try the strip read carries its stamp + inputs (lib/studio/stripRead.ts usedViewOf): no run-view request for
  // it; a try the strip did not read (opened by its link, out of the window) is read as before (getRun)
  const stripUsed = useMemo(() => {
    const m: Record<string, { view: { studio?: unknown; inputs?: unknown }; model: string }> = {};
    for (const t of runs.tries) {
      const view = usedViewOf(t);
      if (view) m[t.id] = { view, model: t.model };
    }
    return m;
  }, [runs.tries]);
  const readOf = (id: string) => usedBy[id] ?? stripUsed[id];
  const shownRead = shownId ? (usedBy[shownId] ?? (shownEnded ? stripUsed[shownId] : undefined)) : undefined;
  useEffect(() => {
    if (!shownId || !shownEnded || shownRead) return;
    let live = true;
    getRun(shownId)
      .then((rv) => live && setUsedBy((m) => ({ ...m, [shownId]: { view: { studio: rv.studio, inputs: rv.inputs }, model: shownModel } })))
      .catch(() => live && setUsedBy((m) => ({ ...m, [shownId]: "none" })));
    return () => {
      live = false;
    };
  }, [shownId, shownEnded, shownModel, shownRead]);
  const shownUsed = shownRead && shownRead !== "none" ? openedDraft({ ...shownRead.view, model: shownRead.model, characterId: null }, newDraft()) : null;
  // LS2: an engine try (Motion control, Seedance creative) shows its steps as they happen — live while it runs, kept
  // after (what each step used and made, the full prompt as sent, settings, model, time, cost); its side panel is open
  // while it runs too
  const stepsOn = !!shown && shown.take === null && !shown.tool && hasLiveSteps(shown.model);
  const stepsRun = useRunSteps(stepsOn && shown ? shown.id : null, shownEnded);
  const liveSteps = stepsOn && stepsRun && shown ? liveStepsOf(shown.model, stepsRun) : null;
  const liveTotal = stepsRun ? liveTotalOf(stepsRun.steps) : null;
  // LS3: "Open in <model>" — the model step's own call (its prompt, files and settings) as the bar's plain model, her kept;
  // nothing runs
  const openStep = (key: string) => {
    const step = liveSteps?.find((x) => x.key === key);
    const got = standaloneOf(stepsRun?.steps.find((r) => r.key === key)?.inputs ?? null);
    const d = got && draft ? openedDraft({ inputs: got.inputs, model: got.model, characterId: shown?.characterId ?? null }, draft) : null;
    if (!d) return toast({ kind: "err", title: "Its inputs were not read", detail: "That step does not hold what was sent." });
    tapped.current = null;
    setDraftState(d);
    toast({ kind: "ok", title: `${step?.name ?? "The model"} is in the bar`, detail: "With exactly what this try sent it: the prompt, the pictures and videos, the settings. Nothing is spent until you press Generate." });
  };
  const stepsList = (
    <div className="st-infosec">
      {liveSteps ? (
        <LiveSteps steps={liveSteps} total={liveTotal ? liveUsd(liveTotal) : null} onZoom={(url, all) => openSent(all, url)} onOpen={openStep} />
      ) : (
        <div className="st-infoskel" aria-label="Reading its steps">
          <span className="rs-skel" />
          <span className="rs-skel" />
          <span className="rs-skel" />
        </div>
      )}
    </div>
  );
  const shownPrompt = shownUsed?.prompt ?? "";
  // DM1: the pictures the try on show was sent with — a step's picture dragged into the bar is that same picture (the
  // Trending original it is), so what is made from it is linked to that original (source/dragMedia.tsx)
  const shownPics: readonly StudioPic[] | null = !shown
    ? null
    : shown.tool
      ? (() => {
          const tv = isBrowserTool(shown.tool) ? undefined : tools.viewOf(shown.id);
          const reel = tools.frameById.get(shown.id)?.reel;
          if (reel) return [{ ...reel, kind: "video" as const }];
          // ED1: a saved edit — the file it was edited from
          const edited = tools.edit.byId.get(shown.id);
          if (edited) return [{ url: edited.from.url, kind: edited.from.kind, label: edited.from.label, from: edited.from.from }];
          const inp = tv?.input?.input;
          return inp ? [{ url: inp.url, kind: inp.kind, label: "The picture", from: TOOL_NAMES[shown.tool] ?? "", ...(inp.origin ? { origin: inp.origin } : {}) }] : null;
        })()
      : (readStudioStamp((isCharacterSwapVideo(shown.model) ? vswap.views.byId[shown.id] : isCarouselEngine(shown.model) ? carouselRuns.byId[shown.id] : swapView)?.studio)?.pictures ?? shownUsed?.pictures ?? null);
  // LB1: the lightbox's items for the try on show (built only while it is open): a plain try → the strip's plain tries
  // (the session's strip, in its order); a Character swap try → its step pictures; a video one → its pictures and the
  // video; a Carousel → her picture and the made slides; a tool → its result
  // open only over the try it was opened on (another try shown → closed)
  const lbOut = lbOutAt && shown && lbOutAt.on === shown.key ? lbOutAt.url : null;
  const setLbOut = (url: string | null) => setLbOutAt(url && shown ? { url, on: shown.key } : null);
  const zoomOut = (url: string) => {
    setLb(null);
    setSentLb(null);
    setLbOut(url);
  };
  // SB2: a plain try the lightbox walks onto (← → over the strip) is read as the try on show is, so it is "Made from" what
  // it was sent and Side by side has its original
  const lbTry = lbOut && shown ? strip.find((t) => !t.tool && t.take === null && t.id !== shownId && tryFilesOf(tries.byId[t.id]).includes(lbOut)) : undefined;
  const lbTryId = lbTry && !readOf(lbTry.id) ? lbTry.id : null;
  const lbTryModel = lbTry?.model ?? "";
  useEffect(() => {
    if (!lbTryId) return;
    let live = true;
    getRun(lbTryId)
      .then((rv) => live && setUsedBy((m) => ({ ...m, [lbTryId]: { view: { studio: rv.studio, inputs: rv.inputs }, model: lbTryModel } })))
      .catch(() => live && setUsedBy((m) => ({ ...m, [lbTryId]: "none" })));
    return () => {
      live = false;
    };
  }, [lbTryId, lbTryModel]);
  const usedOf = (id: string, model: string) => {
    const r = readOf(id);
    return r && r !== "none" ? openedDraft({ ...r.view, model, characterId: null }, newDraft()) : null;
  };
  // AO4d: a try's run stamp (params.studio) as read, for the original it names
  const studioOf = (id: string): unknown => {
    const r = readOf(id);
    return r && r !== "none" ? r.view.studio : null;
  };
  // GP1: a try's run inputs as sent (its settings for the lightbox's Info)
  const inputsOf = (id: string): unknown => {
    const r = readOf(id);
    return r && r !== "none" ? r.view.inputs : null;
  };
  const herNameOf = (id: unknown) => characters?.find((c) => c.id === id)?.name ?? null;
  let outItems: LbItem[] = [];
  if (lbOut && shown) {
    const no = shownNo;
    if (shown.tool) {
      const name = TOOL_NAMES[shown.tool] ?? shown.tool;
      const frame = shown.tool === "keyframe" ? tools.frameById.get(shown.id) : undefined;
      const drawn = shown.tool === "draw" ? tools.draw.byId.get(shown.id) : undefined;
      const edited = shown.tool === "edit" ? tools.edit.byId.get(shown.id) : undefined;
      const tv = isBrowserTool(shown.tool) ? undefined : tools.viewOf(shown.id);
      const k = shown.tool === "cutout" || shown.tool === "depth" ? shown.tool : null;
      outItems = toolItems({
        no,
        tool: name,
        // ED1: a saved edit is a new output of the account (Edit again, in the Lightbox too)
        made: !isBrowserTool(shown.tool) || shown.tool === "edit",
        url: frame?.url ?? drawn?.url ?? edited?.url ?? (tv?.status === "done" && shown.tool !== "neon" ? tv.url : null),
        madeWith: k ? `${name} · ${IMAGE_TOOL_SPEC[k].models.find((m) => m.id === tv?.input?.model)?.name ?? IMAGE_TOOL_SPEC[k].models[0].name}` : name,
        from: frame
          ? { url: frame.reel.url, video: true, label: "The reel", meta: `At ${hundredthClock(frame.time)}` }
          : drawn
            ? { url: drawn.from.url, video: false, label: "The picture", meta: drawn.from.from || drawn.from.label }
            : edited
              ? { url: edited.from.url, video: edited.from.kind === "video", label: edited.from.kind === "video" ? "The video" : "The picture", meta: edited.from.from || edited.from.label }
              : tv?.input
                ? { url: tv.input.input.url, video: false, label: "The picture", meta: name }
                : null,
      });
    } else if (isCharacterSwapVideo(shown.model)) {
      const view = vswap.views.byId[shown.id];
      if (view) outItems = stepItems(videoSwapSteps(videoTryOf(view)), { no, engine: SWAP_VIDEO_NAME, character: herNameOf(view.inputs.characterId) });
    } else if (isCarouselEngine(shown.model)) {
      const view = carouselRuns.byId[shown.id];
      if (view) outItems = carLb ?? carouselItems(carouselRunOf(view as unknown as Record<string, unknown>), { no, engine: CAROUSEL_NAME, model: CAROUSEL_SLIDE_MODEL, character: herNameOf(view.inputs.characterId) });
    } else if (shown.take !== null) {
      const described = isDescribeEngine(shown.model);
      const isK2 = isKrea2Engine(shown.model);
      const isQ21 = isQwen21Engine(shown.model);
      if (swapView) outItems = stepItems(swapSteps(swapTryOf(swapView, shown.take, readStudioStamp(swapView.studio)?.pictures[0] ?? null, { describe: described, krea2: isK2, qwen21: isQ21 })), { no, engine: isK2 ? KREA2_NAME : isQ21 ? QWEN21_NAME : described ? DESCRIBE_NAME : SWAP_NAME, character: herNameOf(swapView.inputs.characterId) });
    } else {
      outItems = plainTryItems(
        strip.flatMap((t) => {
          const tv = !t.tool && t.take === null && !isCarouselEngine(t.model) && !isCharacterSwapVideo(t.model) ? tries.byId[t.id] : undefined;
          if (tv?.status !== "done" || !tv.url) return [];
          // SB2: every try read so far (the one on show, the ones the lightbox walked onto) is Made from what it was sent
          const mine = t.key === shown.key && shownUsed ? shownUsed : usedOf(t.id, t.model);
          const pics = mine ? usedPictures(mine.pictures) : [];
          const at = originalIndexOf(pics, tv.kind === "video");
          const file = plainFileOf(t);
          if (!file) return [];
          const item = {
            no: list.length - list.indexOf(t),
            video: tv.kind === "video",
            model: engineLabel(t.model),
            at: t.at,
            template: tplLabel(t),
            prompt: mine?.prompt ?? null,
            inputs: inputsOf(t.id),
            // VX2: Dubbing + Lip-sync words its own rows (an old run's `veed: false` never reads "Veed: Off")
            ...(isVoiceEngine(t.model) ? { settings: voiceTryRows(inputsOf(t.id)) } : {}),
            // AO4d: the original its run names (a connector run's reel, not among what it sent) wins
            sources: withRecordedOriginal(
              pics.map((p, i) => ({ url: p.url, video: p.kind === "video", label: p.label, from: p.from, ...(i === at ? { original: true } : {}) })),
              recordedOriginalOf(studioOf(t.id)),
            ),
          };
          // PS1: a tile of a try of N pictures is its picture ("Try 4 · 2/5"); RV1c: the try on show with her voice added
          // opens as its voiced video
          return [{ ...item, url: t.key === shown.key && outUrl ? outUrl : file, ...(t.part && t.parts ? { part: { k: t.part, of: t.parts } } : {}) }];
        }),
      );
    }
  }
  // their sizes, read while the lightbox is open (a picture through its 400 px thumb, a video's metadata)
  const outSizes = useMediaSize(outItems.map((x) => ({ url: x.url, kind: x.video ? ("video" as const) : ("image" as const) })));
  outItems = outSized(outItems, (url) => outSizes.get(url), ratioOf);
  // SL1b: "Copy" on the side panel's prompt — the try it was pressed on, so "Copied" leaves with it
  const [copiedTry, setCopiedTry] = useState<string | null>(null);
  const copiedT = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedT.current) clearTimeout(copiedT.current);
  }, []);
  const copyPrompt = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedTry(id);
    if (copiedT.current) clearTimeout(copiedT.current);
    copiedT.current = setTimeout(() => setCopiedTry(null), 1400);
  };
  // SL1c: step 3 taller by its top edge (desktop), kept per person
  const me = team.actor.id;
  const s3 = usePromptGrow({ on: !phone && !!draft, studio: VIEW_KEY, who: me });
  // SF1 (12-07, Bartolic: "I can't see the inputs"): the model's settings fold to one line, as left (shared by every engine)
  const setsLine = panel ? settingsLineOf(lineRowsOf(panel.settings), formValues, sent.settings) : "";
  const picsPerPress = picturesOf(sent.settings);
  // EP1: what every pinned foot gets alike — the plain model's and the engines' that write a prompt (composer/PromptFoot)
  const foot: FootShared = {
    footRef: s3.ref,
    grown: s3.grown,
    growStyle: s3.style,
    growHandle: s3.handle,
    templates,
    characters: tagChars,
    characterId: draft?.characterId ?? null,
    kind: engineKind,
    phone,
    flushRef: promptFlush,
    onAddPicture: side.showLast,
    onGenerate: press,
    onOpenRef: openSent,
  };
  const useAgain = () => {
    if (!shown || !draft || !shownRead || shownRead === "none") return;
    const d = openedDraft({ ...shownRead.view, model: shownRead.model, characterId: null }, draft, templates.list);
    if (!d) return toast({ kind: "err", title: "Its inputs were not read", detail: "That try does not hold what was sent." });
    tapped.current = shown.id;
    setDraftState(d);
    toast({ kind: "ok", title: `Try ${shownNo} is back in the steps`, detail: "Its engine, character, pictures, prompt and settings. Nothing is spent until you press Generate." });
  };

  if (!draft) return <div className="bp st st-play" />;

  // CB6: a Carousel try's slide or grid step → that call as the plain model in this bar (its prompt, pictures, settings);
  // nothing runs (Motion control's openStep, LS3)
  const carouselOpenStep = (runId: string, key: string, no: number) => {
    const v = carouselRuns.byId[runId];
    const got = carouselCallOpen(v as unknown as Record<string, unknown> | undefined, key);
    const her = v?.inputs.characterId;
    const d = got ? openedDraft({ inputs: got.inputs, model: got.model, characterId: typeof her === "string" ? her : null }, draft) : null;
    if (!d) return toast({ kind: "err", title: "Its inputs were not read", detail: "That step does not hold what was sent yet." });
    tapped.current = null;
    setDraftState(d);
    toast({ kind: "ok", title: `Try ${no}'s ${modelLabel(got!.model)} call is in the bar`, detail: "With exactly what that slide got: the prompt, the pictures, the settings. Change what you like; nothing is spent until you press Generate." });
  };
  // CB2: a Carousel try's Again — her picture, her face and the positions back in the bar (nothing is spent)
  const carouselAgain = (runId: string, no: number) => {
    const v = carouselRuns.byId[runId];
    const d = v ? carouselDraftOf(draft, v) : null;
    if (!d) return toast({ kind: "err", title: "Not read yet", detail: "Wait a moment, then press it again." });
    tapped.current = null;
    setDraftState(d);
    toast({ kind: "ok", title: `Try ${no}'s picture and positions are back`, detail: "On the Carousel engine. Nothing is spent until you press Generate." });
  };

  // CSW3: the prompt's tag chips — each ticked picture's tag (img1…, vid1…) and what is in that place now
  const tagList = tagsOf(pics);
  const tagRefs = [
    ...pics.flatMap((p, i) => (tagList[i] ? [{ tag: tagList[i], url: p.url, kind: p.kind, ...(p.poster ? { poster: p.poster } : {}) }] : [])),
    // AU1: the sounds' tags (aud1…) while the model takes them
    ...(sounds.takes ? sounds.list.flatMap((x, i) => (sounds.tags[i] ? [{ tag: sounds.tags[i], url: x.url, kind: "audio" as const }] : [])) : []),
  ];
  /** a kind the model never takes: greyed with the reason */
  const refusedPic = (p: StudioPic) => (p.kind === "video" && !takes.video ? `${model?.name ?? "This model"} takes no reels` : !takes.any ? `${model?.name ?? "This model"} takes no pictures` : null);
  // her voice: the video at the length Generate sends (never Smart) + the lip-sync pass; "≈" while her line is a guess
  const herText = herPrice ? herVoicePriceText(herPrice, estimate, (LIPSYNC_ENGINES.find((e) => e.id === hv.engine) ?? LIPSYNC_ENGINES[0]).label, money) : null;
  const perTry = herText ? herText.perTry : estimate;
  // Smart duration: the model picks the length, so the estimate is the most a try can cost
  const upTo = herText ? (herText.approx ? "≈ " : "") : Number(formValues.duration) === SMART_DURATION ? "≤ " : "";
  // PB1: the press step by step (Generate's hover): the model's call, her voice's lip-sync pass; the price on the button
  // is their total
  const lipLabel = (LIPSYNC_ENGINES.find((e) => e.id === hv.engine) ?? LIPSYNC_ENGINES[0]).label;
  const smart = Number(formValues.duration) === SMART_DURATION;
  const priceLines: PriceLine[] | null = model
    ? [
      { name: model.kind === "video" ? "Video" : "Picture", model: [model.name, smart ? "Smart length, at its longest" : setsLine].filter(Boolean).join(" · "), usd: estimate, ...(smart && !herPrice ? { upTo: true } : {}), payer: "atlas" },
      ...(herPrice?.method === "lipsync" ? [{ name: "Her voice", model: `${lipLabel} · ${Math.round(herPrice.lineSeconds * 10) / 10} s`, usd: herPrice.lipUsd, approx: !herPrice.exact, payer: "atlas" } satisfies PriceLine] : []),
    ]
    : null;
  const twin = wanTwin(draft.model);
  // EP2: what this Generate sends the model, word for word (the Inputs popup beside Generate): the inputs the price is
  // read from — her voice's longer video with it — each file with its tile's tag
  const plainSent: SentView | null =
    model && built?.ok
      ? sentOfInputs({
        model: model.name,
        inputs: herPrice ? herPrice.inputs : built.inputs,
        tags: new Map(tagRefs.map((r) => [r.url, r.tag])),
        fields: model.fields,
        notes: herPrice?.method === "lipsync" ? ["Her voice: her line is laid on the video after this call (the lip-sync pass in the price)."] : [],
      })
      : null;

  return (
    // IR2: the tries' input rows open the Add sheet on the page's characters
    <InputsPickerProvider characters={characters} characterId={draft.characterId ?? null}>
    <SentZoomProvider value={openSent}>
    <div className="bp st st-play">
      {!phone ? <HoverTips /> : null}
      <header className="bp-bar st-bar">
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">Studio</span>
          <ClaudeBadge link={claude} />
          <SessionsButton
            on={sessFull}
            name={sessions.open?.name ?? null}
            n={list.length}
            onPress={() => {
              if (side.on !== "output") side.showOutput();
              sessView.set(!sessFull);
            }}
          />
        </div>
        <div className="bp-next">
          {/* CSW2: what the right side shows, at its left edge, wide (the owner, 12-01 14:23Z: "a lot more width"); then
              Carousel / Prime | Normal. Upload is gone ("useless"): a file dropped on the bar still lands. CX1: the clip
              (what the right-click menu's Copy holds) first, with Paste */}
          <ClipPaste />
          <SourceSwitch
            value={sessFull ? null : side.on}
            onPick={(k) => {
              if (k === "output") sessView.set(false);
              side.show(k);
            }}
          />
          {twin ? (
            <Seg label="Wan 3.0 Prime or Wan 3.0" value={draft.model.includes("/wan-3.0-prime/") ? "prime" : "normal"} options={[{ value: "prime", label: "Prime" }, { value: "normal", label: "Normal" }]} onPick={(x) => pickModel(twin[x === "prime" ? 0 : 1])} />
          ) : null}
        </div>
      </header>
      <div className="bp-body">
        <aside className="bp-side" aria-label="What to make" data-studio-inputs="" {...bar.barProps}>
          <span className="bp-glass side" aria-hidden />
          <div className="bp-scroll" {...kv.bar}>
            {infoErr ? <div className="bp-err">{infoErr}</div> : null}
            {model?.unsupported ? <div className="bp-err">This model cannot run here: {model.unsupported}</div> : null}
            {/* SL1 · the engine and her, side by side (CSW1: no numbered headings; each block keeps its name for screen readers) */}
            <section className="bp-sec st-step" aria-label="Engine and character">
              <div className="st-s1">
                <div className="st-model">
                  <EnginePicker kind={engineKind} value={draft.model} onPick={pickModel} allowSwitch />
                </div>
                <div className="st-char">
                  <CharacterMenu
                    ref={charMenu}
                    characters={characters}
                    value={draft.characterId}
                    onPick={(id) => followHer({ draft, setDraft, tools, characters, id })}
                  />
                </div>
              </div>
            </section>
            {herVoice.ui.visible ? <HerVoiceControl ui={herVoice.ui} onChange={(x) => setDraft((d) => ({ ...d, herVoice: x }))} /> : null}
            {scOn ? (
              /* SC1 · Seedance creative: the clip (Neon only), her references (SC-1L: pictures, videos, sounds), Neon's inputs */
              <ScBlock
                c={sc}
                hasHer={!!character}
                clipReady={scClipReady}
                incoming={incomingSc}
                incomingMore={incomingScMore}
                aim={barAim}
                sounds={{ list: sounds.list, tags: sounds.list.map((x) => (x.off ? "" : appTagOf(sc.tagOf(x.url)))), refused: sounds.refused, line: sounds.line, onTick: sounds.toggle, onRemove: sounds.remove, hers: sounds.hers, onHer: (id) => void sounds.addHer(id), bringing: sounds.bringing }}
                onAdd={side.showLast}
                onPickHer={() => charMenu.current?.open()}
                onOpen={openRef}
              />
            ) : hwOn ? (
              /* HW1 · Motion control: the reel (its first 10–15 s drive the movement), her pictures and the outfit */
              <HwBlock
                c={hw}
                hasHer={!!character}
                reelReady={hwReelReady}
                incoming={incomingHw}
                incomingMore={incomingHwMore}
                aim={barAim}
                onAdd={side.showLast}
                onHerPhotos={() => side.show("her")}
                onLibrary={() => side.show("library")}
                onPickHer={() => charMenu.current?.open()}
                onOpen={openRef}
              />
            ) : voiceOn ? (
              /* VE1 · the Voice engine: the video (optional), what she says (optional), the language or her voice */
              <VoiceBlock v={voice} ready={voiceReady} incoming={incomingVoice} onAdd={side.showLast} onOpen={openRef} />
            ) : carouselOn ? (
              /* CB2 · the Carousel: her picture (one place), her face, the positions */
              <CarouselBlock c={carousel} hasHer={!!character} ready={carouselReady} incoming={incomingCarousel} onAdd={side.showLast} onOpen={openRef} onPickHer={() => charMenu.current?.open()} />
            ) : qwen21On ? (
              /* Q21 · Qwen 2.1: the photos (Character swap's place) and her pictures for Qwen 2.1 */
              <Qwen21Block
                q={qwen21}
                character={character}
                ready={swapReady}
                incoming={incomingSwap}
                onAdd={side.showLast}
                onOpen={openRef}
                onRemove={(url) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) }))}
                onFrame={reFrame}
                outfit={outfitSlots}
              />
            ) : krea2On ? (
              /* K2 · Krea 2 i2i: bulk photo drop zone + her predefined HF LoRA stack + optional manual prompt */
              <Krea2Block
                k={krea2}
                character={character}
                ready={swapReady}
                incoming={incomingSwap}
                onAdd={side.showLast}
                onOpen={openRef}
                onRemove={(url) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) }))}
                onFrame={reFrame}
              />
            ) : describeOn ? (
              /* DG1 · Describe & generate: the picture(s) to describe (Character swap's place), the references field (DG2) */
              <DescribeBlock
                d={describe}
                ready={swapReady}
                refsOver={refsOver}
                clothingOver={clothingOver}
                onAddClothing={() => side.show("library")}
                incoming={incomingSwap}
                onAdd={side.showLast}
                onAddRefs={() => side.show("her")}
                onOpen={openRef}
                onRemove={(url) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) }))}
                onFrame={reFrame}
              />
            ) : videoSwapOn || swapOn ? (
              /* CSW8 · Character swap's pictures: the plain model's panel — the picture (or the reel) to reproduce, her face, bust, body */
              <>
              <SwapPics
                video={videoSwapOn}
                items={videoSwapOn ? vswap.reels : swap.places}
                seconds={(url) => (videoSwapOn ? (vswap.secondsOf(url) ?? null) : null)}
                max={SWAP_BULK_MAX}
                her={videoSwapOn ? vswap.her : swap.her}
                swapped={herOver}
                herFor={side.herFor}
                ready={videoSwapOn ? reelReady : swapReady}
                incoming={incomingSwap}
                herOver={herReady}
                onAdd={side.showLast}
                onOpen={openRef}
                onRemove={videoSwapOn ? vswap.removeReel : (url) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) }))}
                onFrame={reFrame}
                onPickHer={character ? null : () => charMenu.current?.open()}
                onHer={side.pickHer}
                onHerSet={setHer}
                outfit={swapOn ? outfitSlots : null}
              />
              {/* PC1 · Pose control's Note to the writer (Motion control's Notes box); PC3: in bulk one per picture */}
              {swapOn ? <SwapNotes places={swap.places} settings={swap.settings} onSettings={setSwapSettings} /> : null}
              </>
            ) : toolOn ? (
              <ToolBlock t={tools} onAdd={side.showLast} onOpen={openRef} seconds={(url) => sizes.get(url)?.seconds ?? null} />
            ) : (
              /* CSW3 · the pictures: this morning's grid in a panel (tags, Remove, the use box, drag to reorder), the dashed place */
              <>
                <PicsPanel
                  pics={pics}
                  label={takes.video ? "Pictures or a reel" : "Pictures"}
                  place={sounds.takes ? "Drop files here, or add" : "Drop pictures here, or add"}
                  count={takes.any ? takes.line : null}
                  refused={refusedPic}
                  seconds={(url) => sizes.get(url)?.seconds ?? null}
                  ready={modelReady}
                  incoming={incomingModel}
                  onTick={toggleUse}
                  onRemove={(url) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) }))}
                  onMove={movePic}
                  onAdd={side.showLast}
                  onOpen={openRef}
                  onFrame={reFrame}
                  onClear={pics.length ? () => setDraft((d) => ({ ...d, pictures: [] })) : null}
                  sounds={sounds.takes || sounds.list.length ? { list: sounds.list, tags: sounds.takes ? sounds.tags : [], refused: sounds.refused, line: sounds.line, onTick: sounds.toggle, onRemove: sounds.remove, hers: sounds.hers, onHer: (id) => void sounds.addHer(id), bringing: sounds.bringing } : undefined}
                />
                {!takes.any && model ? <div className="bp-note">{model.name} takes no pictures: {sounds.takes ? "the prompt and sounds" : "the prompt only"}.</div> : null}
                {built && !built.ok && (pics.length || sounds.sent.length) && draft.prompt.trim() ? <div className="bp-err">{built.error}</div> : null}
              </>
            )}
          </div>
          {/* AM1 · this photo was already made for her (it informs, Generate never waits for it) */}
          <AlreadyMade engine={draft.model} sources={madeSources} characterId={draft.characterId} her={character?.name ?? null} labelOf={engineLabel} />
          {toolOn ? (
            <ToolFoot t={tools} onAdd={side.showLast} />
          ) : voiceOn ? (
            <VoiceFoot v={voice} phone={phone} onGenerate={press} />
          ) : scOn ? (
            <ScFoot c={sc} shared={foot} />
          ) : hwOn ? (
            <HwFoot c={hw} shared={foot} />
          ) : carouselOn ? (
            <CarouselFoot c={carousel} shared={foot} />
          ) : qwen21On ? (
            <Qwen21Foot q={qwen21} onGenerate={press} />
          ) : krea2On ? (
            <Krea2Foot k={krea2} onGenerate={press} />
          ) : describeOn ? (
            <DescribeFoot d={describe} onGenerate={press} />
          ) : videoSwapOn ? (
            <SwapVideoFoot
              match={vswap.settings.match}
              onMatch={vswap.setMatch}
              quality={vswap.settings.quality}
              onQuality={vswap.setQuality}
              stop={vswap.stop}
              onStop={vswap.setStop}
              auto={vswap.auto}
              onAuto={vswap.setAuto}
              price={vswap.price}
              runs={vswap.runs}
              note={vswap.expNote}
              blocked={vswap.blocked}
              onGenerate={press}
            />
          ) : swapOn ? (
            <SwapFoot s={swap} settings={swap.settings} onSettings={setSwapSettings} shared={foot} />
          ) : (
          /* SL1 · pinned: the prompt (its template menu), the settings folded and Generate — EP1: the one foot
             the engines that write a prompt share (composer/PromptFoot) */
          <PromptFoot
            {...foot}
            template={{
              value: draft.template,
              engine: (engineKind === "video" ? familyOf : imageFamilyOf)({ id: draft.model, family: model?.family ?? "", vendor: model?.vendor ?? "" }).key,
              onPick: (t, keep) => setDraft((d) => ({ ...d, template: t ? { id: t.id, name: t.name } : null, prompt: t && !keep ? normalizeTags(t.prompt) : d.prompt })),
            }}
            prompt={{
              value: draft.prompt,
              onChange: (x) => setDraft((d) => ({ ...d, prompt: x, template: x.trim() ? d.template : null })),
              refs: tagRefs,
              placeholder: "Write the prompt. Type @ to tag a picture.",
              marked: tools.marked,
              // EP3: ⌘Z first brings back the prompt from before Enhance (while the box still holds the enhanced one)
              onUndo: () => enhance.undo() || tools.undoPrompt(),
              readOnly: enhance.writing,
            }}
            under={<EnhanceRow e={enhance} onPress={pressEnhance} onOpen={openSent} />}
            settings={{ panel, values: formValues, shapes: settings, line: setsLine, first: firstSize, kind, onValue: setSetting }}
            left={null}
            gen={{
              disabled: !model,
              title: herText ? herText.tip : perTry !== null ? `${upTo || "≈ "}${money(perTry)} a try${upTo ? " (Smart length: at most this)" : ""}, on your Atlas key` : "On your Atlas key",
              price: perTry !== null ? `${upTo}${money(perTry)}` : null,
              // LY1: a press that makes several pictures says so (GPT Image's n, Grok's num_images …)
              label: picsPerPress > 1 ? `Generate ${picsPerPress}` : undefined,
              lines: priceLines,
            }}
            sent={plainSent}
          />
          )}
        </aside>
        <main className={`bp-main${list.length ? "" : " empty"}${sessFull ? " st-sessfull" : ""}`} data-studio={engineKind} hidden={side.on !== "output"}>
          <MediaDrags pics={shownPics}>
          <SavedFilesContext.Provider value={savedFiles}>
          <div className="bp-out">
            {edStage ? (
              // ED1: the Edit tool's stage, while a file is in its bar and no try is picked over it
              <EditStage e={tools.edit} sessions={!phone && (list.length || sessions.list?.length) ? { on: edSess, set: setEdSess } : null} />
            ) : shown && shown.tool ? (
              <ToolTry
                key={shown.key}
                no={shownNo}
                id={shown.id}
                tool={shown.tool}
                t={tools}
                when={(done, failed) => (failed ? "failed" : done ? <Ago at={shown.at} /> : <>running · <Elapsed since={shown.at} /></>)}
                inPictures={has}
                onMakeVideo={(url) => makeVideo(url, `Try ${shownNo}`, engineLabel(shown.model))}
                onChanged={() => {}}
                onZoom={zoomOut}
              />
            ) : shown && isCharacterSwapVideo(shown.model) ? (
              <SwapVideoTry
                key={shown.key}
                no={shownNo}
                view={vswap.views.byId[shown.id]}
                characterName={characters?.find((c) => c.id === vswap.views.byId[shown.id]?.inputs.characterId)?.name ?? null}
                when={vswap.views.byId[shown.id]?.status === "running" || vswap.views.byId[shown.id]?.status === "queued" || !vswap.views.byId[shown.id] ? <>generating · <Elapsed since={shown.at} /></> : <Ago at={shown.at} />}
                onCancel={() => void cancelRun(shown.id).catch((e: unknown) => toast({ kind: "err", title: "Not cancelled", detail: e instanceof Error ? e.message : String(e) })).finally(() => vswap.views.refresh(shown.id))}
                onNext={(n) => (vswap.views.byId[shown.id] ? vswap.again(vswap.views.byId[shown.id], shownNo, n) : Promise.resolve())}
                onOpenTool={vswap.openTool}
                onPick={() => vswap.views.byId[shown.id] && vswap.pickFor([{ view: vswap.views.byId[shown.id], no: shownNo }])}
                onUseAgain={() => vswap.views.byId[shown.id] && swapUseAgain(vswap.views.byId[shown.id], shownNo)}
                onZoom={zoomOut}
              />
            ) : shown && isCarouselEngine(shown.model) ? (
              <CarouselTry
                key={shown.key}
                no={shownNo}
                view={carouselRuns.byId[shown.id]}
                slide={(shown.part ?? 1) - 1}
                characterName={characters?.find((c) => c.id === carouselRuns.byId[shown.id]?.inputs.characterId)?.name ?? null}
                when={!runEnded(carouselRuns.byId[shown.id]) ? <>generating · <Elapsed since={shown.at} /></> : carouselRuns.byId[shown.id]?.status === "done" ? <Ago at={shown.at} /> : (carouselRuns.byId[shown.id]?.status ?? "")}
                onAgain={() => carouselAgain(shown.id, shownNo)}
                onCancel={() => void cancelRun(shown.id).catch((e: unknown) => toast({ kind: "err", title: "Not cancelled", detail: e instanceof Error ? e.message : String(e) })).finally(carouselRuns.refresh)}
                onZoom={(url, items) => {
                  setCarLb(items ?? null);
                  zoomOut(url);
                }}
                onOpenStep={(key) => carouselOpenStep(shown.id, key, shownNo)}
              />
            ) : shown && shown.take !== null ? (
              <SwapTry
                key={shown.key}
                no={shownNo}
                take={shown.take}
                view={swapView}
                characterName={characters?.find((c) => c.id === swapView?.inputs.characterId)?.name ?? null}
                when={swapState === "done" ? <Ago at={shown.at} /> : swapState === "failed" || swapState === "cancelled" ? swapState : swapState === "stopped" ? (isKrea2Engine(shown.model) ? "stopped before Krea 2" : isQwen21Engine(shown.model) ? "stopped before Qwen 2.1" : isDescribeEngine(shown.model) ? "stopped before Seedream" : "stopped before the swap") : <>generating · <Elapsed since={shown.at} /></>}
                onSwapAgain={swapView ? swapAgain(swapView, shown.take, shownNo) : async () => {}}
                onUseAgain={() => swapView && swapUseAgain(swapView, shownNo)}
                onOpenModel={(t) => swapOpenModel(t, shownNo)}
                onCancel={() => swapCancel(shown.id)}
                onContinue={() => swapContinue(shown.id)}
                onZoom={zoomOut}
              />
            ) : (
              <>
              <div className="hd">
                {shown ? (
                  <>
                    <b>Try {shownNo}</b>
                    <span className="st">
                      {engineLabel(shown.model)}{tplLine(shown)}{shown.part && shown.parts ? ` · ${shown.part}/${shown.parts}` : ""} · {shownErr ? "failed" : v?.status === "done" ? <Ago at={shown.at} /> : <>generating · <Elapsed since={shown.at} /></>}
                    </span>
                    <span className="sp" />
                    {shownPass.kind === "adding" ? <span className="hv-pass">Adding her voice…</span> : null}
                    {shownPass.kind === "ready" ? (
                      <span className="hv-pass">
                        {shownPass.error ? <span className="bad" title={shownPass.error}>Her voice: {shownPass.error}</span> : null}
                        <button type="button" className="bp-hbtn" onClick={() => void voicePass.start(shown.id)} title="Sync her lips to her line (a lip-sync run on your Atlas key)">
                          Add her voice
                        </button>
                      </span>
                    ) : null}
                    {outUrl ? (
                      <>
                        {v?.kind === "image" && isOutfitTry(shown, shown.prompt ?? shownUsed?.prompt) ? (
                          <SaveToLibraryButton urls={[outUrl]} herId={shown.characterId ?? shownUsed?.characterId ?? draft.characterId ?? null} characters={characters} refs={shown.refs ?? stampRefsOf(shownUsed?.pictures)} />
                        ) : (
                          <SaveButton urls={[outUrl]} />
                        )}
                        <DownloadButton url={outUrl} />
                        <a className="bp-hbtn" href={outUrl} target="_blank" rel="noreferrer">
                          {Icon.open(12)} Original
                        </a>
                        {shownPass.kind === "done" && shownUrl ? (
                          <a className="bp-hbtn" href={shownUrl} target="_blank" rel="noreferrer" title="The video before her voice was added">
                            {Icon.open(12)} Silent original
                          </a>
                        ) : null}
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <b>Output</b>
                    <span className="st">No tries yet</span>
                  </>
                )}
              </div>
              <div className={`st-view${shown && (shownEnded || stepsOn) ? " with-info" : ""}`}>
                <div className="stage">
                  {!shown ? (
                    <div className="bp-emptyout">
                      <span className="ic">{kind === "video" ? Icon.film(26) : Icon.image(26)}</span>
                      <b>Nothing generated yet</b>
                      <span>{carouselOn ? CAROUSEL_WORDS.emptyOut : krea2On ? KREA2_WORDS.empty : qwen21On ? QWEN21_WORDS.empty : describeOn ? DESCRIBE_WORDS.empty : swapOn ? "Pick the engine and her, give it a picture, then Generate." : "Pick the engine and her, add pictures, write the prompt, then Generate. Every try stays below."}</span>
                    </div>
                  ) : outUrl && v ? (
                    <div className="st-fit">
                      {/* LB1: a click (Enter) opens it in THE lightbox; a video plays here as a muted preview, its sound and controls there */}
                      <span className={`bp-media st-true${v.kind === "video" ? " vid" : ""}`} style={{ "--ar": String(shownAr) } as CSSProperties} {...zoomProps(() => zoomOut(outUrl), `Try ${shownNo}`)}>
                        <Media key={outUrl} url={outUrl} kind={v.kind} big controls={false} />
                      </span>
                    </div>
                  ) : shownResume && shown ? (
                    <VoiceResume
                      view={shownResume}
                      api={voiceResume}
                      line={!!shown.prompt?.trim()}
                      noOf={(id) => { const i = list.findIndex((t) => t.id === id); return i < 0 ? null : list.length - i; }}
                      onShow={setSel}
                    />
                  ) : (
                    <div className={`bp-media wait${shownErr ? " bad" : ""}`}>
                      {shownErr ? (
                        <span className="fail">
                          <b>This try didn’t work</b>
                          <span>{shownErr}</span>
                        </span>
                      ) : (
                        <>
                          <span className="rs-skel" />
                          <span className="word">
                            Generating <span className="num"><Elapsed since={shown.at} /></span>
                          </span>
                          <span className="bar">
                            <ProgressBar pct={null} sweep label="Generating" />
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {shown && !shownEnded && stepsOn ? (
                  <aside className="st-info" aria-label={`Try ${shownNo}: its steps`}>
                    <div className="st-infosec">
                      <span className="k">{shown.characterId ? "Engine · character" : "Engine"}</span>
                      <span className="v">
                        {engineLabel(shown.model)}
                        {shown.characterId ? ` · ${characters?.find((c) => c.id === shown.characterId)?.name ?? "her"}` : ""}
                      </span>
                    </div>
                    {stepsList}
                  </aside>
                ) : null}
                {shown && shownEnded ? (
                  <aside className="st-info" aria-label={`Try ${shownNo}: what was sent`}>
                    {shownRead === undefined ? (
                      <div className="st-infoskel">
                        <span className="rs-skel" />
                        <span className="rs-skel" />
                        <span className="rs-skel" />
                      </div>
                    ) : !shownUsed ? (
                      <div className="bp-note">What this try was sent with could not be read.</div>
                    ) : (
                      <>
                        {/* SL1b: Use again, the engine and the pictures stay on top; the prompt takes what is left and scrolls in its box */}
                        <button type="button" className="bp-hbtn st-again" onClick={useAgain} title="Put this try's engine, character, pictures, prompt and settings back in the steps">
                          {Icon.undo(12)} Use again
                        </button>
                        <div className="st-infosec">
                          <span className="k">{shownUsed.characterId ? "Engine · character" : "Engine"}</span>
                          <span className="v">
                            {engineLabel(shownUsed.model)}
                            {shownUsed.characterId ? ` · ${characters?.find((c) => c.id === shownUsed.characterId)?.name ?? "her"}` : ""}
                          </span>
                        </div>
                        {/* VE9: the lip-sync model that made it, and its lip-sync again with one picked */}
                        {voice.allowed && isVoiceEngine(shown.model) && v?.status === "done" ? <VoiceRelip key={shown.id} id={shown.id} api={voiceResume} line={!!shown.prompt?.trim()} /> : null}
                        {usedPictures(shownUsed.pictures).length ? (
                          <div className="st-infosec">
                            <span className="k">Sent with it</span>
                            <span className="st-infopics">
                              {usedPictures(shownUsed.pictures).map((p, i, all) => (
                                <span key={p.url} className="th" {...sentZoom(all, p.url, `Open ${p.label || `input ${i + 1}`} big`)} title={`${p.label}${p.from ? ` · ${p.from}` : ""}`}>
                                  <Media url={p.url} kind={p.kind} pic={p} />
                                  <span className="n">{i + 1}</span>
                                </span>
                              ))}
                            </span>
                          </div>
                        ) : null}
                        {/* AU1: the sounds it got (its audio input) */}
                        {shownUsed.sounds?.length ? (
                          <div className="st-infosec">
                            <span className="k">Sounds</span>
                            <span>{shownUsed.sounds.map((x) => x.label).join(" · ")}</span>
                          </div>
                        ) : null}
                        {/* LS2: an engine's try shows its steps instead (its full prompt as sent is one of them) */}
                        {stepsOn ? stepsList : (
                        <div className="st-infosec st-infoprsec">
                          <span className="st-infohd">
                            <span className="k">Prompt</span>
                            {shownPrompt.trim() ? (
                              <button type="button" className="bp-hbtn st-copy" onClick={() => copyPrompt(shown.id, shownPrompt)} title="Copy this try's prompt">
                                {copiedTry === shown.id ? (
                                  <>
                                    {Icon.check(11)} Copied
                                  </>
                                ) : (
                                  "Copy"
                                )}
                              </button>
                            ) : null}
                          </span>
                          <p className="st-infoprompt" tabIndex={0}>
                            {shownPrompt.trim() ? promptParts(shownPrompt) : <span className="none">No prompt</span>}
                          </p>
                        </div>
                        )}
                      </>
                    )}
                  </aside>
                ) : null}
              </div>
              </>
            )}
          </div>
          {(list.length || sessions.list?.length) && !edAlone ? (
            // SS3: one header row — the sessions (chips, +, ⋯), the template filter as one menu; on the right the count,
            // Select and All in History, or while picking the Feed's set bar
            <div className="bp-runs" aria-label="Your tries">
              <div className="hd">
                <SessionTabs s={sessions} only={!!picked} />
                {byTpl.by.length || edOnly.length ? (
                  <Menu
                    label="Tries by template"
                    value={tplOn ?? "all"}
                    options={[
                      { value: "all", label: "All templates", note: String(list.length) },
                      ...byTpl.by.map((g) => ({ value: g.id, label: templates.list?.find((t) => t.id === g.id)?.name ?? g.name, note: String(g.n) })),
                      ...edOnly
                        .filter((x) => !byTpl.by.some((g) => g.id === x.id))
                        .map((x) => ({
                          value: x.id,
                          label: x.name,
                          note: `${editedBy[x.id]} edited`,
                          tip: { name: `${x.name} · edited only`, say: `Every try made from “${x.name}” had its prompt changed, so none counts for it. Pick it to see them.` },
                        })),
                      ...(byTpl.none ? [{ value: "none", label: "No template", note: String(byTpl.none) }] : []),
                    ]}
                    onPick={(v) => (setTplShow(v === "all" ? null : v), setTplEdited(edOnly.some((x) => x.id === v)))}
                  />
                ) : null}
                {/* TPR1: the tries edited from the template shown (they don't count for it) — shown on demand, marked */}
                {tplOpen && !picked && (editedBy[tplOpen.id] ?? 0) > 0 ? (
                  <button
                    type="button"
                    className={`bp-hbtn${showEd ? " on" : ""}`}
                    aria-pressed={showEd}
                    onClick={() => setTplEdited((e) => !e)}
                    {...tipAttrs({
                      name: showEd ? "Hide edited tries" : "Show edited tries",
                      say: showEd ? `Only the tries that count for “${tplOpen.name}”.` : `Tries made from “${tplOpen.name}” with its prompt changed. They don't count for it; their line reads “based on”.`,
                    })}
                  >
                    {showEd ? "Hide edited" : `Show ${editedBy[tplOpen.id]} edited`}
                  </button>
                ) : null}
                <span className="sp" />
                {/* KP1: the Character swap tries waiting for a keyframe picked by hand (Neon's pick refused), all in one picker */}
                {vswap.waiting.length > 1 ? (
                  <button
                    type="button"
                    className="bp-hbtn csv-all"
                    onClick={() => vswap.pickFor(vswap.waiting.flatMap((id) => (vswap.views.byId[id] ? [{ view: vswap.views.byId[id], no: list.length - list.findIndex((t) => t.id === id) }] : [])))}
                    title="Each try whose keyframe Neon did not pick: pick it, one after the other; each goes on from there"
                  >
                    Pick {vswap.waiting.length} keyframes
                  </button>
                ) : null}
                {picked ? (
                  <span className="tr-root">
                    <SetBarFrame
                      n={picked.size}
                      hidden={0}
                      allN={strip.length}
                      none="Click tries to pick them"
                      onSelectAll={() => setPicked(new Set(strip.map((t) => t.key)))}
                      onClear={() => setPicked(new Set())}
                      clearAs={{ label: "Unselect", say: "Untick every picked try (nothing is deleted)" }}
                      onDone={() => setPicked(null)}
                    >
                      <SetDownloadButton n={picked.size} busy={zipping} onClick={() => void downloadPicked()} />
                      {outfitPick ? (
                        <SaveToLibraryButton urls={pickedFiles.map((f) => f.url)} herId={outfitPickHer} characters={characters} n={pickedDone} refs={pickedTiles.flatMap((t) => t.refs ?? [])} />
                      ) : mixedPick ? (
                        <>
                          <span className="st-mixnote" role="status" {...tipAttrs(mixTip)}>
                            {outfitKeys.length === 1 ? "1 outfit: Library only" : `${outfitKeys.length} outfits: Library only`}
                            <button
                              type="button"
                              {...tipAttrs({ name: outfitKeys.length === 1 ? "Untick the outfit" : "Untick the outfits", say: "Leaves the other tries picked, so Save works again and sends them to Saved." })}
                              onClick={() => setPicked((p) => (p ? new Set([...p].filter((k) => !outfitKeys.includes(k))) : p))}
                            >
                              {outfitKeys.length === 1 ? "Untick it" : "Untick them"}
                            </button>
                          </span>
                          <button type="button" className="tr-copyset" aria-disabled {...tipAttrs(mixTip)}>
                            {Glyph.bookmark(13)}
                            {`Save ${picked.size}`}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="tr-copyset"
                          aria-disabled={!pickedFiles.length || saving.busy}
                          title={pickedFiles.length ? (pickedNotDone ? `Save the finished ones to a folder in Saved (${leftOutWords(pickedNotDone)})` : "Save the picked tries to a folder in Saved") : "Nothing finished to save yet"}
                          onClick={!pickedFiles.length || saving.busy ? undefined : (e) => void saving.save(pickedFiles.map((f) => f.url), e.currentTarget.getBoundingClientRect(), pickedNotDone)}
                        >
                          {Glyph.bookmark(13)}
                          {`Save ${pickedDone}`}
                        </button>
                      )}
                      <SetCompareButton n={pickedFiles.length} onClick={() => setComparing(true)} />
                      {/* SR2: the picked tries out of the open session (organisation only: History keeps them) */}
                      {sessions.open ? (
                        <RemoveTries
                          n={picked.size}
                          name={sessions.open.name}
                          onRemove={() => {
                            const open = sessions.open;
                            if (!open || !picked.size) return;
                            sessions.removeTries(open.id, [...picked]);
                            runs.unvisit([...picked]);
                            setPicked(new Set());
                          }}
                        />
                      ) : null}
                      {/* TPR1: with a template's tries shown, the picked ones can stop counting for it (History keeps them) */}
                      {tplOpen ? (
                        <RemoveTries
                          of="template"
                          n={picked.size}
                          name={tplOpen.name}
                          onRemove={() => {
                            if (!picked.size) return;
                            templates.removeTries(tplOpen.id, [...picked]);
                            setPicked(new Set());
                          }}
                        />
                      ) : null}
                      {saving.picker}
                    </SetBarFrame>
                  </span>
                ) : (
                  <>
                    <span className="m">{tplOn ? `${strip.length} of ${list.length}` : list.length === 1 ? "1 try" : `${list.length} tries`}</span>
                    {strip.length ? (
                      <button type="button" className="bp-hbtn" onClick={() => { setPicked(new Set()); setPickedIn(sessions.open?.id ?? null); }} {...tipAttrs({ name: "Select", say: "Pick tries to save or download them, or right-click a try." })}>
                        Select
                      </button>
                    ) : null}
                    <Link className="lnk" href="/history">
                      All in History
                    </Link>
                  </>
                )}
              </div>
              <div
                ref={sessPlace}
                className={`bp-strip${picked ? " st-picking" : ""}`}
                {...stripPaint}
                onClickCapture={(e) => {
                  // the click that ends a drag-select is not a pick
                  stripPaint.onClickCapture(e);
                  if (e.isPropagationStopped()) return;
                  // SS3: a tile's tick box (on hover) starts picking with it; while picking, a tap anywhere on a tile picks
                  const at = e.target as HTMLElement;
                  const key = tryKeyOf(at);
                  if (!key || (!picked && !at.closest("[data-pick]"))) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (picked) pickTry(key);
                  else {
                    setPicked(new Set([key]));
                    setPickedIn(sessions.open?.id ?? null);
                  }
                }}
                onClick={(e) => {
                  if (sessFull && !picked && (e.target as HTMLElement).closest(".bp-try")?.querySelector("[data-try]")) sessView.set(false);
                }}
                onContextMenu={(e) => {
                  // SR3 (Adam, 2026-12-06): a right-click on a try = Select with that try picked; while picking, it
                  // toggles the try like a tap. Not a try (Show older…): the browser's menu, as before
                  const key = tryKeyOf(e.target as HTMLElement);
                  if (!key) return;
                  e.preventDefault();
                  if (picked) pickTry(key);
                  else {
                    setPicked(new Set([key]));
                    setPickedIn(sessions.open?.id ?? null);
                  }
                }}
              >
                {/* SS3: the session in full has ~175-wide tiles — their previews at 400 */}
                <ThumbWidthContext.Provider value={sessFull ? 400 : 200}>
                {!list.length && runs.loaded ? <p className="st-sessempty">{SESSION_WORDS.empty}</p> : null}
                {stripGroups.map((g) => {
                  const els = g.map((t) => {
                  const no = list.length - list.indexOf(t);
                  const on = shown?.key === t.key;
                  const title = `Try ${no} · ${engineLabel(t.model)}${tplLine(t)}`;
                  if (t.tool) {
                    const tv = isBrowserTool(t.tool) ? null : tools.viewOf(t.id);
                    const state = tv?.status === "failed" ? "failed" : isBrowserTool(t.tool) || tv?.status === "done" ? "done" : "working";
                    // CSW2 × CSW3: a finished tool try drags into the bar as its picture (Neon's words do not)
                    const out = tools.picOf(t.id, no);
                    return (
                      <DragTile key={t.key} k={`try:${t.key}`} still={out ? thumbUrl(out.url, 400) : null} item={out ? { from: "pic", pic: out } : null}>
                      <button type="button" className={`bp-try ${state}${on ? " on" : ""}`} onClick={() => setSel(t.key)} title={title} aria-label={t.tool === "neon" ? `Try ${no}, words` : `Try ${no}`}>
                        <ToolTile id={t.id} tool={t.tool} t={tools} />
                        <TileMarks k={t.key} maker={makerOf(t)} picked={picked ? picked.has(t.key) : null} saved={savedOf(t)} onUnsave={unsaveOf(t)} />
                      </button>
                      </DragTile>
                    );
                  }
                  // CB2 / PS1: a Carousel try's slide — the slide when made (drags into the bar as a picture); while it is made
                  // (or the plan is read), her picture ghosted
                  if (isCarouselEngine(t.model)) {
                    const ct = carouselTileOf(carouselRuns.byId[t.id], (t.part ?? 1) - 1);
                    const shownState = carouselRuns.byId[t.id] ? ct.state : "working";
                    return (
                      <DragTile key={t.key} k={`try:${t.key}`} still={ct.url ? thumbUrl(ct.url, 400) : null} item={ct.url ? { from: "pic", pic: { url: ct.url, kind: "image", label: `Try ${no}`, from: CAROUSEL_NAME } } : null}>
                      <button type="button" className={`bp-try ${shownState}${on ? " on" : ""}`} onClick={() => backTo(t)} title={`${title}${ct.tag ? ` · ${ct.tag}` : ""}`}>
                        {ct.url ? (
                          <Media url={ct.url} kind="image" />
                        ) : shownState === "failed" ? (
                          <span className="x">Didn’t work</span>
                        ) : ct.ghost ? (
                          <span className="cs-tryw">
                            <Media url={ct.ghost} kind="image" />
                          </span>
                        ) : (
                          <span className="rs-skel" />
                        )}
                        <PartMark t={t} />
                        <TileMarks k={t.key} maker={makerOf(t)} picked={picked ? picked.has(t.key) : null} saved={savedOf(t)} onUnsave={unsaveOf(t)} />
                      </button>
                      </DragTile>
                    );
                  }
                  if (isCharacterSwapVideo(t.model)) return <SwapVideoTile key={t.key} view={vswap.views.byId[t.id]} no={no} on={on} onClick={() => backTo(t)} maker={makerOf(t)} k={t.key} picked={picked ? picked.has(t.key) : null} saved={savedOf(t)} onUnsave={unsaveOf(t)} />;
                  if (t.take !== null) {
                    // a Character swap try: its result; running, the picture given at half opacity with the share of steps done
                    const sw = swapTiles[t.key];
                    const state = sw?.status === "done" ? "done" : sw?.status === "failed" ? "failed" : sw?.status === "cancelled" ? "cancelled" : "working";
                    const place = sw?.steps[0].url ?? null;
                    return (
                      <DragTile key={t.key} k={`try:${t.key}`} still={sw?.result ? thumbUrl(sw.result, 400) : null} item={state === "done" && sw?.result ? { from: "pic", pic: { url: sw.result, kind: "image", label: `Try ${no}`, from: SWAP_NAME } } : null}>
                      <button type="button" className={`bp-try ${state}${on ? " on" : ""}`} onClick={() => backTo(t)} title={sw && isCharacterSwap(t.model) ? `${title} · ${controlNameOf(sw.match)}` : title}>
                        {state === "done" && sw?.result ? (
                          <Media url={sw.result} kind="image" />
                        ) : state === "failed" || state === "cancelled" ? (
                          <>
                            {place ? <span className="cs-tryw"><Media url={place} kind="image" /></span> : null}
                            <span className="x">{state === "cancelled" ? "Cancelled" : "Didn't work"}</span>
                          </>
                        ) : place ? (
                          <>
                            <span className="cs-tryw">
                              <Media url={place} kind="image" />
                            </span>
                            <span className="cs-bar" aria-hidden>
                              <span style={{ width: `${Math.round((sw?.progress ?? 0) * 100)}%` }} />
                            </span>
                          </>
                        ) : (
                          <span className="rs-skel" />
                        )}
                        <TileMarks k={t.key} maker={makerOf(t)} picked={picked ? picked.has(t.key) : null} saved={savedOf(t)} onUnsave={unsaveOf(t)} />
                      </button>
                      </DragTile>
                    );
                  }
                  const tv = tries.byId[t.id];
                  const err = errs[t.id] ?? (tv?.status === "failed" ? tv.error : null);
                  const state = err ? "failed" : tv?.status === "done" && tv.url ? "done" : "working";
                  // CSW2: a finished try drags into the bar as a picture (or a video); PS1: a tile of N, its picture
                  const file = state === "done" ? plainFileOf(t) : null;
                  const done = file && tv ? { url: file, kind: tv.kind } : null;
                  return (
                    <DragTile key={t.key} k={`try:${t.key}`} still={done ? (done.kind === "image" ? thumbUrl(done.url, 400) : posterUrlOf(done.url)) : null} item={done ? { from: "pic", pic: { url: done.url, kind: done.kind, label: `Try ${no}`, from: engineLabel(t.model) } } : null}>
                    <button type="button" className={`bp-try ${state}${on ? " on" : ""}`} onClick={() => backTo(t)} title={t.part && t.parts ? `${title} · ${t.part}/${t.parts}` : title}>
                      {done ? <Media url={done.url} kind={done.kind} /> : state === "working" ? <span className="rs-skel" /> : <span className="x">Didn’t work</span>}
                      <PartMark t={t} />
                        <TileMarks k={t.key} maker={makerOf(t)} picked={picked ? picked.has(t.key) : null} saved={savedOf(t)} onUnsave={unsaveOf(t)} />
                    </button>
                    </DragTile>
                  );
                  });
                  // PS2: the tiles of one press of N (one Carousel) side by side, close together, one line under them
                  return g[0].parts ? (
                    <span key={`grp:${g[0].id}`} className="st-grp" role="group" aria-label={`Tries ${list.length - list.indexOf(g[g.length - 1])}–${list.length - list.indexOf(g[0])}: one ${isCarouselEngine(g[0].model) ? "carousel" : "press"}, ${g[0].parts} pictures`}>
                      {els}
                    </span>
                  ) : (
                    els[0]
                  );
                })}
                {/* BK1: older tries, a page at a time (any stopped, failed or cancelled one can be reached and continued) */}
                {runs.more ? (
                  <button type="button" className="bp-try st-older" onClick={runs.older} disabled={runs.reading} title="Your older tries">
                    {runs.reading ? "Reading" : "Show older"}
                  </button>
                ) : null}
                </ThumbWidthContext.Provider>
              </div>
            </div>
          ) : null}
          </SavedFilesContext.Provider>
          </MediaDrags>
        </main>
        {/* CSW2: a source in Output's place (the feeds stay mounted, with their scroll places) */}
        <SourcePane
          on={side.on}
          studio={engineKind}
          characters={characters}
          character={character}
          onPickHer={() => charMenu.current?.open()}
          herFor={side.herFor}
          onHer={(k, url) => {
            setHer(k, url);
            side.doneHer();
          }}
          onHerCancel={side.doneHer}
          keep={srcKeep}
        />
      </div>
      {/* one lightbox: the references' (lb) or the output's (lbOut, LB1) */}
      {/* OC1: in the Image Studio, Open in Carousel switches this page's engine in place (the link would land on this page) */}
      <Lightbox
        items={sentLb ? sentLb.items : lbOut ? outItems : lbItems}
        openKey={sentLb ? sentLb.at : (lbOut ?? lb)}
        onOpen={sentLb ? (k) => setSentLb(k ? { ...sentLb, at: k } : null) : lbOut ? setLbOut : setLb}
        onCarousel={
          studio === "image"
            ? (url) => {
                setLbOut(null);
                setLb(null);
                carousel.take({ url, kind: "image", label: "Her picture", from: "Handed over" });
              }
            : undefined
        }
      />
      {picked && compareItems.length > 0 ? <CompareLightbox items={compareItems} onClose={() => setComparing(false)} /> : null}
      {vswap.asking ? <KeyframeQueue ask={vswap.asking} onClose={vswap.closeAsk} /> : null}
      {cutting}
    </div>
    </SentZoomProvider>
    </InputsPickerProvider>
  );
}
