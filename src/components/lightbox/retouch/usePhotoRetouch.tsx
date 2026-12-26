"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RetouchOpts, RetouchSession, UseRetouch } from "@/components/lightbox/retouch/types";
import { saveEditedMedia, type SavedEdit } from "@/lib/editedMedia";
import { analyzePhotoSubject, warmPhotoAnalysis } from "./v2/detectSubject";
import { buildTwoLayers, type TwoLayerTextures } from "./v2/cleanPlate";
import { buildAiCleanPlate, type AiPlate, type AiPlateStage } from "./v2/aiInpaint";
import { mapOnMatte, partMapAtHand, segmentBodyParts, type PartMap } from "./v2/partMap";
import { zonesFromPartMap, type PartFit } from "./v2/partZones";
import { detectedView, paintView, placeLabels, rowsThrough, VIEW_PARTS, type DetectedView } from "./v2/partView";
import { cageRest, carryCage, fitCage, fitDrawn, makeCage, type CagePart } from "./v2/meshCage";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { BodyPartIcon } from "./BodyPartIcon";
import { dragBand, heightBand, heightMap, moveBand, zonesThrough } from "./v2/heightMap";
import { sliderFill } from "./sliderFill";
import { V2GLCompositor } from "./v2/glCompositor";
import { buildDisplacementField, shownFrom } from "./v2/warpEngine";
import {
  createEmptyRecipe,
  EMPTY_BODY,
  EMPTY_SKIN,
  isRecipeDirty,
  type BodyAnalysis,
  type BodyValues,
  type MeshCage,
  type MeshMode,
  type PushStroke,
  type PushTool,
  type V2Recipe,
  type V2Tab,
  type WarpPin,
} from "./v2/types";

const MAX_HISTORY = 40;

type SliderDef = {
  key: keyof BodyValues;
  label: string;
  left: string;
  right: string;
};

const BODY_SLIDERS: SliderDef[] = [
  { key: "head", label: "Head", left: "Smaller", right: "Bigger" },
  { key: "neck", label: "Neck", left: "Shorter", right: "Longer" },
  { key: "shoulders", label: "Shoulders", left: "Narrower", right: "Broader" },
  { key: "breasts", label: "Breasts", left: "Smaller", right: "Bigger" },
  { key: "waist", label: "Waist", left: "Slimmer", right: "Wider" },
  { key: "buttHips", label: "Butt / Hips", left: "Smaller", right: "Fuller" },
  { key: "arms", label: "Arms", left: "Slimmer", right: "Fuller" },
  { key: "thighs", label: "Thighs", left: "Slimmer", right: "Fuller" },
  { key: "legs", label: "Legs", left: "Shorter", right: "Longer" },
  { key: "height", label: "Height", left: "Shorter", right: "Taller" },
];

function cloneRecipe(r: V2Recipe): V2Recipe {
  return {
    lockBackground: r.lockBackground,
    bgLockStrength: r.bgLockStrength,
    body: { ...r.body },
    ...(r.heightBand ? { heightBand: [...r.heightBand] as [number, number] } : {}),
    skin: { ...r.skin },
    heals: r.heals.map((h) => ({ ...h })),
    cages: r.cages.map((c) => ({ ...c, offsets: c.offsets.map(([dx, dy]) => [dx, dy]) })),
    pins: r.pins.map((p) => ({ ...p })),
    strokes: r.strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => [x, y]) })),
  };
}

/** a text field has the keys (Space / "0" are typed there); a slider or a button does not */
function typingIn(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes((el as HTMLInputElement).type);
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Label interior cage nodes cleanly as A1, B1, C1 (cols = A,B,C..., rows = 1,2,3...) */
function interiorNodeLabel(c: number, r: number): string {
  return `${String.fromCharCode(64 + c)}${r}`;
}

type StepKind = "original" | "body" | "mesh" | "skin";
type HistoryStep = {
  id: string;
  kind: StepKind;
  label: string;
  detail: string;
  bodyZone?: keyof BodyValues;
  cageId?: string;
  recipe: V2Recipe;
};

function makeBaseStep(): HistoryStep {
  return {
    id: "step-base",
    kind: "original",
    label: "Original",
    detail: "Untouched base photo",
    recipe: createEmptyRecipe(),
  };
}

/** Automatically generates a clear human-readable step label & overlay target by diffing prev -> next */
function describeStep(prev: V2Recipe, next: V2Recipe, custom?: { label?: string; detail?: string; kind?: StepKind; bodyZone?: keyof BodyValues; cageId?: string }): HistoryStep {
  const snap = cloneRecipe(next);
  if (custom?.label) {
    return {
      id: uid("step"),
      kind: custom.kind ?? "body",
      label: custom.label,
      detail: custom.detail ?? "",
      bodyZone: custom.bodyZone,
      cageId: custom.cageId,
      recipe: snap,
    };
  }

  // 1) Check Body slider changes
  const bodyChanged: Array<{ def: SliderDef; from: number; to: number }> = [];
  for (const def of BODY_SLIDERS) {
    if (prev.body[def.key] !== next.body[def.key]) {
      bodyChanged.push({ def, from: prev.body[def.key], to: next.body[def.key] });
    }
  }
  if (bodyChanged.length === 1) {
    const { def, to } = bodyChanged[0];
    const dir = to === 0 ? "Reset to 0" : to < 0 ? def.left : def.right;
    return {
      id: uid("step"),
      kind: "body",
      label: `${def.label} ${to > 0 ? `+${to}` : to}`,
      detail: `${dir} · Lock BG ${next.lockBackground ? "ON" : "OFF"}`,
      bodyZone: def.key,
      recipe: snap,
    };
  }
  if (!bodyChanged.length && String(prev.heightBand) !== String(next.heightBand)) {
    return { id: uid("step"), kind: "body", label: "Height zone", detail: next.heightBand ? "Moved" : "Back to her legs", bodyZone: "height", recipe: snap };
  }
  if (bodyChanged.length > 1) {
    return {
      id: uid("step"),
      kind: "body",
      label: bodyChanged.every((x) => x.to === 0) ? "Reset body" : `Body (${bodyChanged.length} zones)`,
      detail: bodyChanged.map((x) => `${x.def.label} ${x.to > 0 ? `+${x.to}` : x.to}`).join(" · "),
      bodyZone: bodyChanged[0].def.key,
      recipe: snap,
    };
  }

  // 2) Check Mesh cage additions/edits
  if (next.cages.length > prev.cages.length) {
    const added = next.cages[next.cages.length - 1];
    return {
      id: uid("step"),
      kind: "mesh",
      label: `Added ${added.label} grid`,
      detail: `${(added.cols - 1) * (added.rows - 1)} points${added.xs ? " on her outline" : ""}`,
      cageId: added.id,
      recipe: snap,
    };
  }
  for (const nc of next.cages) {
    const pc = prev.cages.find((c) => c.id === nc.id);
    if (!pc) continue;
    const movedNodes: string[] = [];
    const stride = nc.cols + 1;
    const bw = Math.max(0.01, nc.x1 - nc.x0);
    const bh = Math.max(0.01, nc.y1 - nc.y0);
    for (let i = 0; i < nc.offsets.length; i++) {
      const [odx, ody] = pc.offsets[i] ?? [0, 0];
      const [ndx, ndy] = nc.offsets[i] ?? [0, 0];
      if (Math.hypot(ndx - odx, ndy - ody) > 1e-4) {
        const r = Math.floor(i / stride);
        const c = i % stride;
        const lbl = interiorNodeLabel(c, r);
        const px = Math.round(((ndx - odx) / bw) * 100);
        const py = Math.round(((ndy - ody) / bh) * 100);
        const arrows = [px !== 0 ? (px > 0 ? `→${px}%` : `←${Math.abs(px)}%`) : "", py !== 0 ? (py > 0 ? `↓${py}%` : `↑${Math.abs(py)}%`) : ""]
          .filter(Boolean)
          .join(" ");
        movedNodes.push(`${lbl} ${arrows}`.trim());
      }
    }
    if (movedNodes.length > 0) {
      return {
        id: uid("step"),
        kind: "mesh",
        label: `Mesh · ${nc.label}`,
        detail: movedNodes.slice(0, 4).join(", ") + (movedNodes.length > 4 ? ` +${movedNodes.length - 4}` : ""),
        cageId: nc.id,
        recipe: snap,
      };
    }
  }
  if (next.cages.length < prev.cages.length) {
    return { id: uid("step"), kind: "mesh", label: "Cleared mesh grid", detail: "Removed cage", recipe: snap };
  }

  // 3) Check Pins & Push strokes
  if (next.pins.length !== prev.pins.length || JSON.stringify(next.pins) !== JSON.stringify(prev.pins)) {
    return {
      id: uid("step"),
      kind: "mesh",
      label: next.pins.length > prev.pins.length ? "Added warp pin" : "Moved warp pin",
      detail: `${next.pins.filter((p) => !p.locked).length} move · ${next.pins.filter((p) => p.locked).length} locked`,
      recipe: snap,
    };
  }
  if (next.strokes.length > prev.strokes.length) {
    const st = next.strokes[next.strokes.length - 1];
    return {
      id: uid("step"),
      kind: "mesh",
      label: `Brush · ${st.tool[0].toUpperCase() + st.tool.slice(1)}`,
      detail: `Strength ${Math.round(st.strength * 100)}%`,
      recipe: snap,
    };
  }

  // 4) Check Skin edits
  if (prev.skin.tone !== next.skin.tone) {
    const v = next.skin.tone;
    return { id: uid("step"), kind: "skin", label: `Skin tone ${v > 0 ? `+${v}` : v}`, detail: v < 0 ? "Paler skin" : v > 0 ? "Tanner skin" : "Reset", recipe: snap };
  }
  if (prev.skin.warmth !== next.skin.warmth) {
    const v = next.skin.warmth;
    return { id: uid("step"), kind: "skin", label: `Undertone ${v > 0 ? `+${v}` : v}`, detail: v < 0 ? "Cool / Rosy" : v > 0 ? "Golden" : "Reset", recipe: snap };
  }
  if (prev.skin.smooth !== next.skin.smooth) {
    return { id: uid("step"), kind: "skin", label: `Smooth skin ${next.skin.smooth}`, detail: "Skin-masked smoothing", recipe: snap };
  }
  if (prev.skin.glow !== next.skin.glow) {
    return { id: uid("step"), kind: "skin", label: `Skin glow ${next.skin.glow}`, detail: "Luminosity lift", recipe: snap };
  }
  if (next.heals.length !== prev.heals.length) {
    return { id: uid("step"), kind: "skin", label: "Spot heal", detail: `${next.heals.length} healed spot(s)`, recipe: snap };
  }

  if (prev.lockBackground !== next.lockBackground) {
    return { id: uid("step"), kind: "body", label: `Lock BG ${next.lockBackground ? "ON" : "OFF"}`, detail: "Background preservation toggle", recipe: snap };
  }

  return { id: uid("step"), kind: "original", label: "Reset all", detail: "Cleared edits", recipe: snap };
}

type ZoneOverrides = Partial<
  Pick<BodyAnalysis, "head" | "chest" | "waist" | "hips" | "thighs" | "arms" | "shoulders" | "legsBand" | "neckBand">
>;

type ZoneDrag =
  | {
      kind: "zone";
      zone: "head";
      handle: "move" | "left" | "right" | "top" | "chin" | "neck" | "nw" | "ne" | "sw" | "se" | "pivot";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["head"]>;
    }
  | {
      kind: "zone";
      zone: "breasts";
      handle: "leftLobe" | "rightLobe" | "rx" | "ry";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["chest"]>;
    }
  | {
      kind: "zone";
      zone: "waist";
      handle: "move" | "rx" | "ry";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["waist"]>;
    }
  | {
      kind: "zone";
      zone: "buttHips";
      handle: "move" | "rx" | "ry";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["hips"]>;
    }
  | {
      kind: "zone";
      zone: "thighs";
      side: "left" | "right";
      handle: "move" | "rx" | "ry";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["thighs"]["left"]>;
    }
  | {
      kind: "zone";
      zone: "arms";
      side: "left" | "right";
      handle: "start" | "end";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["arms"]["left"]>;
    }
  | {
      kind: "zone";
      zone: "shoulders";
      handle: "left" | "right";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["shoulders"]>;
    }
  | {
      kind: "zone";
      zone: "legs";
      handle: "top" | "bottom";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["legsBand"]>;
    }
  | {
      kind: "zone";
      zone: "height";
      handle: "top" | "bottom" | "move";
      startU: number;
      startV: number;
      init: readonly [number, number];
    }
  | {
      kind: "zone";
      zone: "neck";
      handle: "top" | "bottom" | "rx";
      startU: number;
      startV: number;
      init: NonNullable<BodyAnalysis["neckBand"]>;
    };

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export const usePhotoRetouch: UseRetouch = (opts: RetouchOpts | null): RetouchSession | null => {
  const src = opts?.src ?? null;
  const name = opts?.name ?? "picture.jpg";
  const fromRef = useRef(opts?.from);
  const [attempt, setAttempt] = useState(0);
  const [scaledNote, setScaledNote] = useState<string | null>(null);

  const [ready, setReady] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<BodyAnalysis | null>(null);
  const [analyzeErr, setAnalyzeErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [mime, setMime] = useState("image/jpeg");

  // UI state
  const [tab, setTab] = useState<V2Tab>("body");
  const [meshMode, setMeshMode] = useState<MeshMode>("grid");
  const [pinPlaceLocked, setPinPlaceLocked] = useState(false);
  const [pushTool, setPushTool] = useState<PushTool>("push");
  const [brushSize, setBrushSize] = useState(14); // 4..35 (% of short side)
  const [brushStrength, setBrushStrength] = useState(65); // 10..100
  const [showMeshLines, setShowMeshLines] = useState(true);
  const [showZones, setShowZones] = useState(false);
  const [activeZone, setActiveZone] = useState<keyof BodyValues | null>(null);
  const [editingZone, setEditingZone] = useState<keyof BodyValues | "all" | null>(null);
  const [editedZones, setEditedZones] = useState<ZoneOverrides>({});
  const [liveDragging, setLiveDragging] = useState(false);
  const [healActive, setHealActive] = useState(false);
  const [compareOn, setCompareOn] = useState(false);
  const [inspectMode, setInspectMode] = useState<0 | 1 | 2>(0); // 0=edit, 1=mask, 2=clean bg
  const [aiBgStatus, setAiBgStatus] = useState<"idle" | "running" | "ready" | "error">("idle");
  /** ED3: where the AI clean plate is while it runs (the model's download %, its preparation, the fill) */
  const [aiBgStage, setAiBgStage] = useState<AiPlateStage | null>(null);
  const [aiBgInfo, setAiBgInfo] = useState<string | null>(null);
  const [useAiBg, setUseAiBg] = useState(true);
  const [bgVersion, setBgVersion] = useState(0);
  const aiPlateRef = useRef<AiPlate | null>(null);
  const aiBgStartedRef = useRef(false);
  // SF1: LaMa's sharper fill for the squares that show, one after the other
  const [sharpStage, setSharpStage] = useState<(AiPlateStage & { left: number }) | null>(null);
  const sharpRunRef = useRef<Promise<void> | null>(null);
  const sharpFailedRef = useRef(false);
  /** stops this picture's models when it is left (another picture, the editor closed) */
  const modelsStopRef = useRef<AbortController | null>(null);
  // BP2: her body-part map (FASHN + SCHP, off the page's thread). SP1: made as the picture opens; on a phone the first time
  // Head, Breasts, Arms, Waist, Butt / Hips or Thighs moves (134 MB of models the first time ever)
  const [partsStatus, setPartsStatus] = useState<"idle" | "running" | "done">("idle");
  const partsStartedRef = useRef(false);
  const partMapRef = useRef<PartMap | null>(null);
  const partsRunRef = useRef<Promise<void> | null>(null);
  const partsGenRef = useRef(0);
  // DV1: "Show detected" — her parts in colours, drawn when asked (`view`), and whether the outline could not be read
  const [detectedOn, setDetectedOn] = useState(false);
  const [view, setView] = useState<DetectedView | null>(null);
  const [partsMissing, setPartsMissing] = useState(false);
  const [waitingCage, setWaitingCage] = useState<CagePart | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spaceDown, setSpaceDown] = useState(false);
  const panDragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // Recipe + Named History Steps (supports Undo/Redo, time-travel clicking, step overlays & playback!)
  const [recipe, setRecipe] = useState<V2Recipe>(() => createEmptyRecipe());
  const [history, setHistory] = useState<{ steps: HistoryStep[]; idx: number }>(() => ({
    steps: [makeBaseStep()],
    idx: 0,
  }));
  const [hoveredStepIdx, setHoveredStepIdx] = useState<number | null>(null);
  const [showStepOverlay, setShowStepOverlay] = useState(true);
  const [playingSteps, setPlayingSteps] = useState(false);
  const dragStartRecipe = useRef<V2Recipe | null>(null);

  const recipeRef = useRef(recipe);
  const phoneRef = useRef(Boolean(opts?.phone));
  const useAiBgRef = useRef(useAiBg);
  // BP2: Head, Breasts, Arms, Waist, Thighs and Hips fitted to her body-part map (null until it ran); kept apart from `analysis` so the AI
  // fill that may be running at the same time is not restarted
  const [partFit, setPartFit] = useState<PartFit | null>(null);
  const effectiveAnalysis = useMemo<BodyAnalysis | null>(
    () => (analysis ? { ...analysis, ...partFit, ...editedZones } : null),
    [analysis, partFit, editedZones],
  );
  const effectiveAnalysisRef = useRef<BodyAnalysis | null>(null);
  const editedZonesRef = useRef<ZoneOverrides>({});
  const hasZoneEdits = Object.keys(editedZones).length > 0;

  // Refs for WebGL canvas & stage container sizing
  const [stageBox, setStageBox] = useState<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 600, h: 600 });
  const [glCanvas, setGlCanvas] = useState<HTMLCanvasElement | null>(null);
  const compRef = useRef<V2GLCompositor | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const layersRef = useRef<TwoLayerTextures | null>(null);

  // Interactive pointer drag states on the overlay
  const [hoverPos, setHoverPos] = useState<[number, number] | null>(null);
  const [drawBox, setDrawBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const activeDrag = useRef<
    | null
    | { kind: "node"; cageId: string; idx: number }
    | { kind: "pin"; pinId: string }
    | { kind: "drawBox"; x0: number; y0: number }
    | { kind: "push"; strokeIdx: number }
    | ZoneDrag
  >(null);

  const commitChange = useCallback(
    (
      next: V2Recipe,
      baseSnapshot?: V2Recipe,
      custom?: { label?: string; detail?: string; kind?: StepKind; bodyZone?: keyof BodyValues; cageId?: string },
    ) => {
      const prevSnap = baseSnapshot ?? cloneRecipe(recipeRef.current);
      const step = describeStep(prevSnap, next, custom);
      setPlayingSteps(false);
      setHistory((h) => {
        const prefix = h.steps.slice(0, h.idx + 1);
        const trimmed = prefix.length >= MAX_HISTORY ? [prefix[0], ...prefix.slice(-(MAX_HISTORY - 2))] : prefix;
        const steps = [...trimmed, step];
        return { steps, idx: steps.length - 1 };
      });
      setRecipe(cloneRecipe(next));
    },
    [],
  );

  const beginLiveEdit = useCallback(() => {
    setLiveDragging(true);
    if (!dragStartRecipe.current) dragStartRecipe.current = cloneRecipe(recipeRef.current);
  }, []);

  const endLiveEdit = useCallback(() => {
    setLiveDragging(false);
    const start = dragStartRecipe.current;
    dragStartRecipe.current = null;
    if (!start) return;
    if (JSON.stringify(start) !== JSON.stringify(recipeRef.current)) {
      const step = describeStep(start, recipeRef.current);
      setPlayingSteps(false);
      setHistory((h) => {
        const prefix = h.steps.slice(0, h.idx + 1);
        const trimmed = prefix.length >= MAX_HISTORY ? [prefix[0], ...prefix.slice(-(MAX_HISTORY - 2))] : prefix;
        const steps = [...trimmed, step];
        return { steps, idx: steps.length - 1 };
      });
    }
  }, []);

  const jumpToStep = useCallback((targetIdx: number) => {
    setHistory((h) => {
      const idx = Math.max(0, Math.min(h.steps.length - 1, targetIdx));
      setRecipe(cloneRecipe(h.steps[idx].recipe));
      return { ...h, idx };
    });
  }, []);

  // Auto step-through playback in Steps tab
  useEffect(() => {
    if (!playingSteps) return;
    const timer = window.setInterval(() => {
      setHistory((h) => {
        if (h.steps.length <= 1) {
          setPlayingSteps(false);
          return h;
        }
        const nextIdx = h.idx + 1;
        if (nextIdx >= h.steps.length) {
          setPlayingSteps(false);
          return h;
        }
        setRecipe(cloneRecipe(h.steps[nextIdx].recipe));
        return { ...h, idx: nextIdx };
      });
    }, 950);
    return () => window.clearInterval(timer);
  }, [playingSteps]);

  // Measure stage container
  useEffect(() => {
    if (!stageBox) return;
    const update = () => {
      const r = stageBox.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) setBoxSize({ w: r.width, h: r.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(stageBox);
    return () => ro.disconnect();
  }, [stageBox]);

  // Reset when src changes
  const [prevSrc, setPrevSrc] = useState(src);
  if (prevSrc !== src) {
    setPrevSrc(src);
    setReady(false);
    setAnalyzing(false);
    setAnalysis(null);
    setEditedZones({});
    setEditingZone(null);
    setLiveDragging(false);
    setAnalyzeErr(null);
    setBusy(null);
    setSharpStage(null);
    setError(null);
    setRecipe(createEmptyRecipe());
    setHistory({ steps: [makeBaseStep()], idx: 0 });
    setHoveredStepIdx(null);
    setPlayingSteps(false);
    setCompareOn(false);
    setInspectMode(0);
    setHealActive(false);
    setAiBgStatus("idle");
    setAiBgInfo(null);
    setPartsStatus("idle");
    setPartFit(null);
    setView(null);
    setPartsMissing(false);
    setWaitingCage(null);
    setScaledNote(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  // Create WebGL2 compositor once canvas mounts
  useEffect(() => {
    if (!glCanvas) return;
    let gone = false;
    try {
      const comp = new V2GLCompositor(glCanvas);
      compRef.current = comp;
      if (imgRef.current) comp.uploadOriginal(imgRef.current);
      if (layersRef.current) comp.uploadLayers(layersRef.current);
      return () => {
        gone = true;
        comp.destroy();
        if (compRef.current === comp) compRef.current = null;
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      queueMicrotask(() => {
        if (!gone) setError(msg);
      });
      return () => {
        gone = true;
      };
    }
  }, [glCanvas]);

  // Her part map, once per picture: read beside the analysis, used when both are there. A map that does not lie on her
  // (a graphics driver that gets the numbers wrong) is read again on the processor.
  const startParts = useCallback((img: HTMLImageElement, analysed: Promise<BodyAnalysis | null>) => {
    if (partsStartedRef.current) return;
    partsStartedRef.current = true;
    // runs to the end even if the slider goes back to 0 meanwhile; only a new picture drops it
    const gen = partsGenRef.current;
    const signal = modelsStopRef.current?.signal;
    partsRunRef.current = (async () => {
      await Promise.resolve();
      if (gen !== partsGenRef.current) return;
      setPartsStatus("running");
      const map = await segmentBodyParts(img, async (m) => {
        const d = await analysed;
        return !d || mapOnMatte(m, d.alpha, d.maskW, d.maskH) > 0.4;
      }, signal);
      const det = await analysed;
      if (gen !== partsGenRef.current) return;
      partMapRef.current = map;
      setPartsMissing(!map);
      if (map && det?.hasPose) setPartFit(zonesFromPartMap(det, map));
      setPartsStatus(det?.hasPose ? "done" : "idle");
    })().catch(() => undefined);
  }, []);

  // Load image + run MediaPipe subject detection + build two-layer clean plate
  useEffect(() => {
    if (!src) return;
    let gone = false;
    warmPhotoAnalysis(); // SP1: beside the picture's download, not after it
    imgRef.current = null;
    layersRef.current = null;
    aiPlateRef.current = null;
    aiBgStartedRef.current = false;
    partsStartedRef.current = false;
    partsGenRef.current++;
    partMapRef.current = null;
    partsRunRef.current = null;
    sharpRunRef.current = null;
    sharpFailedRef.current = false;
    const models = new AbortController();
    modelsStopRef.current = models;

    (async () => {
      try {
        await Promise.resolve();
        if (gone) return;
        setError(null);
        setAnalyzeErr(null);
        setScaledNote(null);
        // our storage files never change under their name: one address per site keeps the picture for the next opening (SP1),
        // apart from the copies the page's own <img> fetched without CORS; a retry asks for a fresh one
        const cors = attempt ? String(Date.now()) : `edit-${window.location.host}`;
        const res = await fetch(`${src}${src.includes("?") ? "&" : "?"}cors=${cors}`, {
          mode: "cors",
          credentials: "omit",
          cache: attempt ? "reload" : "default",
        });
        if (!res.ok) throw new Error(`Could not load photo (HTTP ${res.status})`);
        const blob = await res.blob();
        if (gone) return;
        setMime(blob.type || "image/jpeg");

        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.decoding = "async";
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("Image decode failed"));
          img.src = url;
        });
        URL.revokeObjectURL(url);
        if (gone) return;

        imgRef.current = img;
        setImgSize({ w: img.naturalWidth, h: img.naturalHeight });
        compRef.current?.uploadOriginal(img);
        const cap = compRef.current?.maxExportSide() ?? 8192;
        if (Math.max(img.naturalWidth, img.naturalHeight) > cap) {
          const sc = cap / Math.max(img.naturalWidth, img.naturalHeight);
          const ew = Math.max(1, Math.round(img.naturalWidth * sc));
          const eh = Math.max(1, Math.round(img.naturalHeight * sc));
          setScaledNote(`Large picture (${img.naturalWidth} × ${img.naturalHeight}): export will be resized to ${ew} × ${eh} px (GPU limit).`);
        }
        setReady(true);

        // Background MediaPipe subject matte + pose landmarks + instant local harmonic clean plate.
        // The AI clean plate comes after (needAiBg): once her part map is read, on a phone once she is warped with Lock BG on.
        setAnalyzing(true);
        try {
          const reading = analyzePhotoSubject(img);
          // the chip and its files at hand: the part map runs beside the analysis; else right after it
          if (!phoneRef.current) void partMapAtHand().then((now) => now && !gone && startParts(img, reading.catch(() => null)));
          const det = await reading;
          if (gone) return;
          const layers = buildTwoLayers(img, det.alpha, det.skin, det.maskW, det.maskH);
          if (gone) return;
          layersRef.current = layers;
          compRef.current?.uploadLayers(layers);
          setAnalysis(det);
          setAnalyzing(false);
          if (!phoneRef.current && det.hasPose) startParts(img, Promise.resolve(det));
        } catch (e) {
          console.error("[v2] Subject analysis failed:", e);
          if (!gone) {
            setAnalyzeErr(e instanceof Error ? e.message : String(e));
            setAnalyzing(false);
          }
        }
      } catch (e) {
        if (!gone) setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      gone = true;
      models.abort();
    };
  }, [src, attempt, startParts]);

  // HT1: the picture's rows with Height on them; the edits, zones and points all keep to the untouched rows (`from`), and are
  // drawn where those are seen (`seen`). Holding "before" shows the picture as it was, at its own height.
  const tall = useMemo(() => (compareOn ? null : heightMap(recipe, effectiveAnalysis, imgSize.h)), [recipe, effectiveAnalysis, imgSize, compareOn]);

  // Fitted display dimensions inside stage box
  const displaySize = useMemo(() => {
    const pad = 16;
    const aw = Math.max(60, boxSize.w - pad * 2);
    const ah = Math.max(60, boxSize.h - pad * 2);
    const ar = imgSize.w / Math.max(1, imgSize.h);
    let w = aw;
    let h = w / ar;
    if (h > ah) {
      h = ah;
      w = h * ar;
    }
    // a shorter picture keeps its width, a taller one steps back to fit
    const size = tall?.size ?? 1;
    const fit = Math.min(1, ah / (h * size));
    return { w: Math.round(w * fit), h: Math.round(h * size * fit) };
  }, [boxSize, imgSize, tall]);

  // Upgrade the clean plate with the AI fill (aiInpaint.ts, from our own bucket): once her part map is read (SP1), so it is
  // there before the first slider moves; on a phone only when the body / mesh warps with Lock background ON, or the BG
  // plate is opened.
  const hasWarp =
    Object.entries(recipe.body).some(([k, v]) => k !== "height" && v !== 0) ||
    recipe.cages.some((c) => c.offsets.some(([dx, dy]) => Math.hypot(dx, dy) > 1e-4)) ||
    recipe.pins.some((p) => !p.locked && Math.hypot(p.tx - p.x, p.ty - p.y) > 1e-4) ||
    recipe.strokes.length > 0;
  const needAiBg = Boolean(analysis && !liveDragging && ((recipe.lockBackground && hasWarp) || inspectMode === 2 || (!opts?.phone && partsStatus === "done")));

  useEffect(() => {
    if (!needAiBg || aiBgStartedRef.current) return;
    const img = imgRef.current;
    const det = analysis;
    if (!img || !det || !layersRef.current) return;
    aiBgStartedRef.current = true;
    // only a new picture drops it: a slider moved while it runs used to throw the fill away for good (SP1)
    const gen = partsGenRef.current;
    const gone = () => gen !== partsGenRef.current;
    const signal = modelsStopRef.current?.signal;
    (async () => {
      await Promise.resolve();
      // her part map shapes the hole (BP5), and the models take turns anyway (SF1)
      await partsRunRef.current;
      if (gone()) return;
      setAiBgStatus("running");
      try {
        const aiRes = await buildAiCleanPlate(
          img,
          det.alpha,
          det.maskW,
          det.maskH,
          (st) => {
            if (!gone()) setAiBgStage(st);
          },
          partMapRef.current,
          signal,
        );
        if (gone()) return;
        aiPlateRef.current = aiRes;
        setAiBgStatus("ready");
        setAiBgStage(null);
        setAiBgInfo(`AI BG (${aiRes.backend.toUpperCase()} · ${aiRes.ms}ms)`);
        if (useAiBgRef.current) {
          compRef.current?.uploadBgClean(aiRes.canvas, aiRes.whole);
          setBgVersion((v) => v + 1);
        }
      } catch (e) {
        if (!gone()) {
          console.warn("[retouch] AI clean plate unavailable, staying on local fill:", e);
          setAiBgStatus("error");
          setAiBgStage(null);
          setAiBgInfo("Fast BG");
        }
      }
    })();
  }, [needAiBg, analysis]);

  // SF1: the sharp fill where her new shape really uncovers the background, square by square, her head first. The quick
  // fill stands there until then. Runs until nothing that shows is left; only a new picture stops it.
  const sharpen = useCallback((): Promise<void> => {
    if (sharpRunRef.current) return sharpRunRef.current;
    const gen = partsGenRef.current;
    const gone = () => gen !== partsGenRef.current;
    const wanted = (): number[] => {
      const r = recipeRef.current;
      const img = imgRef.current;
      const lama = aiPlateRef.current?.sharpen;
      if (gone() || !img || !lama || !r.lockBackground || !useAiBgRef.current || sharpFailedRef.current) return [];
      return lama.wanted(buildDisplacementField(r, effectiveAnalysisRef.current, img.naturalWidth, img.naturalHeight, 180));
    };
    if (!wanted().length) return Promise.resolve();
    const run = (async () => {
      try {
        for (let next = wanted(); next.length; next = wanted()) {
          const plate = aiPlateRef.current!;
          const left = next.length;
          setSharpStage({ step: "prepare", left });
          await plate.sharpen!.fill(next[0], (st) => {
            if (!gone()) setSharpStage({ ...st, left });
          });
          if (gone()) return;
          aiPlateRef.current = { ...plate, whole: true };
          if (useAiBgRef.current) {
            compRef.current?.uploadBgClean(plate.canvas, true);
            setBgVersion((v) => v + 1);
          }
        }
      } catch (e) {
        if (gone()) return;
        console.warn("[retouch] the sharp fill is unavailable, keeping the quick one:", e);
        sharpFailedRef.current = true;
      } finally {
        if (!gone()) {
          sharpRunRef.current = null;
          setSharpStage(null);
        }
      }
    })();
    sharpRunRef.current = run;
    return run;
  }, []);
  useEffect(() => {
    if (aiBgStatus !== "ready" || !hasWarp || !recipe.lockBackground || !useAiBg || liveDragging) return;
    // not for a slider that is still being tried out
    const t = setTimeout(() => void sharpen(), 700);
    return () => clearTimeout(t);
  }, [aiBgStatus, hasWarp, recipe, effectiveAnalysis, useAiBg, liveDragging, sharpen]);

  // BP2: the first move of Head (BP4), Breasts, Arms, Waist, Butt / Hips or Thighs (and "Show detected", and the Mesh tab: MF1)
  // needs her body-part map, which fits those zones to her outline (hand-dragged masks still win: editedZones sits on top of partFit in effectiveAnalysis)
  const needParts = Boolean(
    analysis?.hasPose &&
      (detectedOn || tab === "mesh" || recipe.body.head !== 0 || recipe.body.arms !== 0 || recipe.body.waist !== 0 || recipe.body.thighs !== 0 || recipe.body.buttHips !== 0 || recipe.body.breasts !== 0),
  );
  useEffect(() => {
    if (needParts && imgRef.current && analysis) startParts(imgRef.current, Promise.resolve(analysis));
  }, [needParts, analysis, startParts]);

  // Swap between the AI clean plate and the fast math one when toggled
  useEffect(() => {
    const comp = compRef.current;
    if (!comp || !layersRef.current) return;
    if (useAiBg && aiPlateRef.current) {
      comp.uploadBgClean(aiPlateRef.current.canvas, aiPlateRef.current.whole);
      setBgVersion((v) => v + 1);
    } else {
      comp.uploadBgClean(layersRef.current.bgCleanCanvas);
      setBgVersion((v) => v + 1);
    }
  }, [useAiBg]);

  // DV1: her parts in colours, from the same map and zones the sliders use; drawn again when a mask was moved by hand
  const detectedShown = detectedOn && inspectMode === 0 && Boolean(view);
  useEffect(() => {
    const map = partMapRef.current;
    if (!detectedOn || partsStatus !== "done" || !map || !effectiveAnalysis || liveDragging) return;
    const t = window.setTimeout(() => setView(detectedView(effectiveAnalysis, map)), 0);
    return () => window.clearTimeout(t);
  }, [detectedOn, partsStatus, effectiveAnalysis, liveDragging]);
  // the part whose slider is under the pointer stands out
  const litPart = tab === "body" && activeZone !== "height" ? activeZone : null;
  useEffect(() => {
    if (detectedShown && view) compRef.current?.uploadParts(paintView(view, litPart), view.w, view.h);
  }, [detectedShown, view, litPart]);
  // the colours come down the picture once, as the button is pressed
  useEffect(() => {
    if (!detectedShown) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      compRef.current?.revealParts(1);
      return;
    }
    const t0 = performance.now();
    let raf = window.requestAnimationFrame(function step(now) {
      const t = Math.max(0, Math.min(1, (now - t0) / 620));
      compRef.current?.revealParts(1 - (1 - t) ** 2);
      if (t < 1) raf = window.requestAnimationFrame(step);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      compRef.current?.revealParts(1);
    };
  }, [detectedShown]);

  // Recompute displacement field + render WebGL2 coalesced via requestAnimationFrame for 60 FPS live editing
  useEffect(() => {
    const comp = compRef.current;
    if (!comp || !ready) return;
    const raf = window.requestAnimationFrame(() => {
      const c = compRef.current;
      if (!c) return;
      const fieldRes = liveDragging ? 80 : 144;
      const field = buildDisplacementField(recipe, effectiveAnalysis, imgSize.w, imgSize.h, fieldRes);
      c.uploadField(field);
      c.uploadRows(tall);
      const dpr = liveDragging ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
      c.render(
        {
          bgLock: recipe.lockBackground ? recipe.bgLockStrength / 100 : 0,
          compare: compareOn,
          inspect: detectedShown ? 3 : inspectMode,
          fast: liveDragging,
          skin: recipe.skin,
          heals: recipe.heals,
        },
        Math.max(1, Math.round(displaySize.w * dpr)),
        Math.max(1, Math.round(displaySize.h * dpr)),
      );
    });
    return () => window.cancelAnimationFrame(raf);
  }, [ready, recipe, effectiveAnalysis, imgSize, tall, displaySize, compareOn, inspectMode, bgVersion, liveDragging, detectedShown, view, litPart]);

  // Hold "\" key for Before/After compare, Space to pan when zoomed, "0" to reset zoom
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.key === "\\" && !e.repeat) setCompareOn(true);
      if (e.key === " " && !e.repeat && !typingIn(e.target)) {
        setSpaceDown(true);
      }
      if (e.key === "0" && !e.metaKey && !e.ctrlKey && !e.altKey && !typingIn(e.target)) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === "\\") setCompareOn(false);
      if (e.key === " ") setSpaceDown(false);
    };
    const onBlur = () => {
      setCompareOn(false);
      setSpaceDown(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const stepZoom = useCallback((nextZoom: number) => {
    const clamped = Math.max(1, Math.min(4, Math.round(nextZoom * 100) / 100));
    setZoom(clamped);
    if (clamped <= 1) setPan({ x: 0, y: 0 });
  }, []);

  // the wheel zooms the stage: a native listener, not passive, so preventDefault keeps the page still
  // (React's onWheel is passive: preventDefault there logs a console error and does nothing)
  useEffect(() => {
    if (!stageBox || !ready) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stepZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    };
    stageBox.addEventListener("wheel", onWheel, { passive: false });
    return () => stageBox.removeEventListener("wheel", onWheel);
  }, [stageBox, ready, zoom, stepZoom]);

  const onWrapPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const canPanByDrag =
        zoom > 1 && (spaceDown || e.button === 1 || (tab !== "mesh" && !(tab === "skin" && healActive) && !editingZone));
      if (!canPanByDrag) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    },
    [zoom, spaceDown, tab, healActive, editingZone, pan],
  );

  const onWrapPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const p = panDragRef.current;
    if (!p) return;
    setPan({ x: p.px + (e.clientX - p.x), y: p.py + (e.clientY - p.y) });
  }, []);

  const onWrapPointerUp = useCallback(() => {
    panDragRef.current = null;
  }, []);

  // Convert pointer event to normalized [0..1, 0..1] coords on the image: on the untouched picture, or (seen) on the one shown
  const toNorm = useCallback(
    (e: React.PointerEvent<SVGSVGElement>, seen = false): [number, number] => {
      const rect = e.currentTarget.getBoundingClientRect();
      const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
      return [u, !seen && tall ? tall.from(v) : v];
    },
    [tall],
  );

  /** the untouched picture's place shown at a point now: a mesh laid after other edits stands on her as she looks */
  const shownNow = useCallback(
    () => shownFrom(buildDisplacementField(recipeRef.current, effectiveAnalysisRef.current, imgSize.w, imgSize.h, 144)),
    [imgSize],
  );

  // Quick-drop a localized Mesh Cage over a detected body zone (or center fallback)
  const dropZoneCage = useCallback(
    (zone: CagePart) => {
      // MF1: its points on her outline where her part map shows it; else the even box over the zone
      const map = partMapRef.current;
      const onHer = effectiveAnalysis && map ? fitCage(zone, effectiveAnalysis, map) : null;
      let cage: MeshCage;
      if (onHer) cage = carryCage(onHer, shownNow());
      else if (zone === "head" && effectiveAnalysis?.head) {
        const h = effectiveAnalysis.head;
        cage = makeCage("Head", h.boxLeft, h.boxTop, h.boxRight, h.neckEnd);
      } else if (zone === "breasts" && effectiveAnalysis?.chest) {
        const c = effectiveAnalysis.chest;
        cage = makeCage("Breasts", c.cx - c.rx * 1.4, c.cy - c.ry * 1.35, c.cx + c.rx * 1.4, c.cy + c.ry * 1.35);
      } else if (zone === "waist" && effectiveAnalysis?.waist) {
        const w = effectiveAnalysis.waist;
        cage = makeCage("Waist", w.cx - w.rx * 1.55, w.cy - w.ry * 1.45, w.cx + w.rx * 1.55, w.cy + w.ry * 1.45);
      } else if (zone === "buttHips" && effectiveAnalysis?.hips) {
        const hp = effectiveAnalysis.hips;
        cage = makeCage("Butt / Hips", hp.cx - hp.rx * 1.5, hp.cy - hp.ry * 1.25, hp.cx + hp.rx * 1.5, hp.cy + hp.ry * 1.25);
      } else {
        cage = makeCage("Custom", 0.25, 0.25, 0.75, 0.75);
      }
      const next = cloneRecipe(recipeRef.current);
      // the same part again before a point of it moved: one box, not two on top of each other
      next.cages = next.cages.filter((c) => c.label !== cage.label || c.offsets.some(([dx, dy]) => dx !== 0 || dy !== 0));
      next.cages.push(cage);
      commitChange(next);
      setShowMeshLines(true);
    },
    [effectiveAnalysis, commitChange, shownNow],
  );

  // MF1: a box asked for while her outline is still being found is laid the moment it is there, on her
  const askCage = (zone: CagePart) => (partsStatus === "running" ? setWaitingCage(waitingCage === zone ? null : zone) : dropZoneCage(zone));
  useEffect(() => {
    if (!waitingCage || partsStatus === "running") return;
    const t = setTimeout(() => {
      setWaitingCage(null);
      dropZoneCage(waitingCage);
    });
    return () => clearTimeout(t);
  }, [waitingCage, partsStatus, dropZoneCage]);

  // Stage pointer interaction (Mesh Grid / Pins / Push / Skin Heal)
  const onStagePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!ready || compareOn || (spaceDown && zoom > 1) || e.button === 1) return;
      const [u, v] = toNorm(e);

      // Skin -> Spot Heal click
      if (tab === "skin" && healActive) {
        e.preventDefault();
        const r = Math.max(0.014, (brushSize / 100) * 0.14);
        // Sample clean skin right beside the spot (offset slightly)
        const sx = Math.min(0.96, u + r * 1.35);
        const sy = Math.max(0.04, v - r * 0.55);
        const next = cloneRecipe(recipeRef.current);
        next.heals.push({ id: uid("heal"), x: u, y: v, r, sx, sy });
        commitChange(next);
        return;
      }

      if (tab !== "mesh") return;

      // Grid mode: draw a new localized mesh box by dragging on empty area
      if (meshMode === "grid") {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        activeDrag.current = { kind: "drawBox", x0: u, y0: v };
        setDrawBox({ x0: u, y0: v, x1: u, y1: v });
        return;
      }

      // Pins mode: drop a new pin (Shift or Lock toggle = locked anchor pin)
      if (meshMode === "pins") {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const locked = pinPlaceLocked || e.shiftKey;
        const pin: WarpPin = { id: uid("pin"), x: u, y: v, tx: u, ty: v, locked };
        const snap = cloneRecipe(recipeRef.current);
        const next = cloneRecipe(recipeRef.current);
        next.pins.push(pin);
        dragStartRecipe.current = snap;
        setRecipe(next);
        if (!locked) {
          activeDrag.current = { kind: "pin", pinId: pin.id };
        } else {
          endLiveEdit();
        }
        return;
      }

      // Push mode: start a brush stroke
      if (meshMode === "push") {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const snap = cloneRecipe(recipeRef.current);
        dragStartRecipe.current = snap;
        const next = cloneRecipe(recipeRef.current);
        const stroke: PushStroke = {
          tool: pushTool,
          radius: (brushSize / 100) * 0.45,
          strength: brushStrength / 100,
          points: [[u, v]],
        };
        next.strokes.push(stroke);
        activeDrag.current = { kind: "push", strokeIdx: next.strokes.length - 1 };
        setRecipe(next);
      }
    },
    [ready, compareOn, spaceDown, zoom, tab, healActive, meshMode, pinPlaceLocked, pushTool, brushSize, brushStrength, toNorm, commitChange, endLiveEdit],
  );

  const onStagePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const drag = activeDrag.current;
      const needHover = tab === "mesh" && meshMode === "push";
      if (!drag && !needHover) return;
      // the zones are drawn and dragged where they are seen; Height's own band on the untouched rows, which it changes
      const [u, v] = toNorm(e, drag?.kind === "zone" && drag.zone !== "height");
      if (needHover) setHoverPos([u, v]);
      if (!drag) return;
      const back = <T extends ZoneOverrides>(z: T): T => (tall ? zonesThrough(z, tall.from) : z);

      if (drag.kind === "zone" && drag.zone === "height") {
        const { init, handle, startV } = drag;
        setRecipe((prev) => ({ ...prev, heightBand: handle === "move" ? moveBand(init, v - startV) : dragBand(init, handle === "top" ? 0 : 1, v) }));
        return;
      }

      if (drag.kind === "zone") {
        const du = u - drag.startU;
        const dv = v - drag.startV;
        if (drag.zone === "head") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "move") {
            const w = init.boxRight - init.boxLeft;
            const h = init.chinY - init.boxTop;
            const nh = init.neckEnd - init.chinY;
            const dx = Math.max(-init.boxLeft, Math.min(1 - init.boxRight, du));
            const dy = Math.max(-init.boxTop, Math.min(0.98 - init.neckEnd, dv));
            next.boxLeft = clamp01(init.boxLeft + dx);
            next.boxRight = clamp01(next.boxLeft + w);
            next.boxTop = clamp01(init.boxTop + dy);
            next.chinY = clamp01(next.boxTop + h);
            next.neckEnd = clamp01(next.chinY + nh);
            next.cx = clamp01(init.cx + dx);
            next.cy = clamp01(init.cy + dy);
          } else if (drag.handle === "pivot") {
            next.cx = Math.max(init.boxLeft + 0.015, Math.min(init.boxRight - 0.015, u));
            next.chinY = Math.max(init.boxTop + 0.04, Math.min(init.neckEnd - 0.02, v));
          } else if (drag.handle === "neck") {
            next.neckEnd = Math.max(init.chinY + 0.02, Math.min(0.99, v));
          } else {
            if (drag.handle === "left" || drag.handle === "nw" || drag.handle === "sw") {
              next.boxLeft = Math.max(0, Math.min(init.boxRight - 0.05, u));
            }
            if (drag.handle === "right" || drag.handle === "ne" || drag.handle === "se") {
              next.boxRight = Math.min(1, Math.max(init.boxLeft + 0.05, u));
            }
            if (drag.handle === "top" || drag.handle === "nw" || drag.handle === "ne") {
              next.boxTop = Math.max(0, Math.min(init.chinY - 0.05, v));
            }
            if (drag.handle === "chin" || drag.handle === "sw" || drag.handle === "se") {
              next.chinY = Math.max(init.boxTop + 0.05, Math.min(0.96, v));
              if (next.neckEnd < next.chinY + 0.03) next.neckEnd = Math.min(0.99, next.chinY + 0.03);
            }
            next.cx = Math.max(next.boxLeft + 0.015, Math.min(next.boxRight - 0.015, init.cx));
          }
          next.rx = Math.max(0.03, (next.boxRight - next.boxLeft) * 0.45);
          next.ry = Math.max(0.03, (next.chinY - next.boxTop) * 0.5);
          next.cy = (next.boxTop + next.chinY) * 0.5;
          setEditedZones((prev) => ({ ...prev, ...back({ head: next }) }));
          return;
        }
        if (drag.zone === "breasts") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "leftLobe") {
            next.leftCx = clamp01(u);
            next.cy = clamp01(v);
            next.cx = (next.leftCx + next.rightCx) * 0.5;
          } else if (drag.handle === "rightLobe") {
            next.rightCx = clamp01(u);
            next.cy = clamp01(v);
            next.cx = (next.leftCx + next.rightCx) * 0.5;
          } else if (drag.handle === "rx") {
            next.rx = Math.max(0.04, Math.min(0.45, Math.abs(u - init.rightCx) / 0.68));
          } else if (drag.handle === "ry") {
            next.ry = Math.max(0.04, Math.min(0.4, Math.abs(v - init.cy) / 0.85));
          }
          setEditedZones((prev) => ({ ...prev, ...back({ chest: next }) }));
          return;
        }
        if (drag.zone === "waist") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "move") {
            next.cx = clamp01(init.cx + du);
            next.cy = clamp01(init.cy + dv);
          } else if (drag.handle === "rx") {
            next.rx = Math.max(0.04, Math.min(0.45, Math.abs(u - init.cx) / 1.15));
          } else if (drag.handle === "ry") {
            next.ry = Math.max(0.04, Math.min(0.35, Math.abs(v - init.cy) / 1.25));
          }
          setEditedZones((prev) => ({ ...prev, ...back({ waist: next }) }));
          return;
        }
        if (drag.zone === "buttHips") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "move") {
            next.cx = clamp01(init.cx + du);
            next.cy = clamp01(init.cy + dv);
          } else if (drag.handle === "rx") {
            next.rx = Math.max(0.05, Math.min(0.48, Math.abs(u - init.cx) / 1.25));
          } else if (drag.handle === "ry") {
            next.ry = Math.max(0.05, Math.min(0.4, Math.abs(v - init.cy) / 1.15));
          }
          setEditedZones((prev) => ({ ...prev, ...back({ hips: next }) }));
          return;
        }
        if (drag.zone === "thighs") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "move") {
            next.cx = clamp01(init.cx + du);
            next.cy = clamp01(init.cy + dv);
          } else if (drag.handle === "rx") {
            next.rx = Math.max(0.03, Math.min(0.35, Math.abs(u - init.cx) / 1.15));
          } else if (drag.handle === "ry") {
            next.ry = Math.max(0.04, Math.min(0.4, Math.abs(v - init.cy)));
          }
          setEditedZones((prev) => {
            const curThighs = prev.thighs ?? effectiveAnalysisRef.current?.thighs ?? { left: null, right: null };
            return { ...prev, thighs: { ...curThighs, [drag.side]: back({ thighs: { left: next, right: null } }).thighs.left } };
          });
          return;
        }
        if (drag.zone === "arms") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "start") {
            next.x0 = clamp01(u);
            next.y0 = clamp01(v);
          } else {
            next.x1 = clamp01(u);
            next.y1 = clamp01(v);
          }
          setEditedZones((prev) => {
            const curArms = prev.arms ?? effectiveAnalysisRef.current?.arms ?? { left: null, right: null };
            return { ...prev, arms: { ...curArms, [drag.side]: back({ arms: { left: next, right: null } }).arms.left } };
          });
          return;
        }
        if (drag.zone === "shoulders") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "left") {
            next.leftX = Math.max(0.02, Math.min(init.rightX - 0.04, u));
            next.y = clamp01(v);
          } else {
            next.rightX = Math.min(0.98, Math.max(init.leftX + 0.04, u));
            next.y = clamp01(v);
          }
          next.width = Math.max(0.04, next.rightX - next.leftX);
          setEditedZones((prev) => ({ ...prev, ...back({ shoulders: next }) }));
          return;
        }
        if (drag.zone === "legs") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "top") {
            next.hipY = Math.max(0.05, Math.min(init.footY - 0.08, v));
          } else {
            next.footY = Math.min(0.99, Math.max(init.hipY + 0.08, v));
          }
          setEditedZones((prev) => ({ ...prev, ...back({ legsBand: next }) }));
          return;
        }
        if (drag.zone === "neck") {
          const init = drag.init;
          const next = { ...init };
          if (drag.handle === "top") next.chinY = Math.max(0.02, Math.min(init.shoulderY - 0.02, v));
          else if (drag.handle === "bottom") next.shoulderY = Math.min(0.95, Math.max(init.chinY + 0.02, v));
          else next.rx = Math.max(0.025, Math.min(0.25, Math.abs(u - init.cx) / 1.4));
          setEditedZones((prev) => ({ ...prev, ...back({ neckBand: next }) }));
          return;
        }
        return;
      }

      if (drag.kind === "drawBox") {
        setDrawBox({ x0: drag.x0, y0: drag.y0, x1: u, y1: v });
        return;
      }

      if (drag.kind === "node") {
        setRecipe((prev) => {
          const next = cloneRecipe(prev);
          const cage = next.cages.find((c) => c.id === drag.cageId);
          if (!cage) return prev;
          const stride = cage.cols + 1;
          const r = Math.floor(drag.idx / stride);
          const c = drag.idx % stride;
          const [restX, restY] = cageRest(cage, c, r);
          // Clamp displacement inside the box to keep mesh smooth
          const maxDx = (cage.x1 - cage.x0) * 0.45;
          const maxDy = (cage.y1 - cage.y0) * 0.45;
          cage.offsets[drag.idx] = [
            Math.max(-maxDx, Math.min(maxDx, u - restX)),
            Math.max(-maxDy, Math.min(maxDy, v - restY)),
          ];
          return next;
        });
        return;
      }

      if (drag.kind === "pin") {
        setRecipe((prev) => {
          const next = cloneRecipe(prev);
          const pin = next.pins.find((p) => p.id === drag.pinId);
          if (!pin || pin.locked) return prev;
          pin.tx = u;
          pin.ty = v;
          return next;
        });
        return;
      }

      if (drag.kind === "push") {
        setRecipe((prev) => {
          const next = cloneRecipe(prev);
          const st = next.strokes[drag.strokeIdx];
          if (!st) return prev;
          const last = st.points[st.points.length - 1];
          if (!last || Math.hypot(u - last[0], v - last[1]) > 0.004) {
            st.points.push([u, v]);
          }
          return next;
        });
      }
    },
    [toNorm, tab, meshMode, tall],
  );

  const onStagePointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const drag = activeDrag.current;
      if (!drag) return;
      activeDrag.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (drag.kind === "zone" && drag.zone !== "height") {
        setLiveDragging(false);
        return;
      }

      if (drag.kind === "drawBox") {
        const [u, v] = toNorm(e);
        setDrawBox(null);
        if (Math.abs(u - drag.x0) > 0.05 && Math.abs(v - drag.y0) > 0.05) {
          const next = cloneRecipe(recipeRef.current);
          next.cages.push(fitDrawn(drag.x0, drag.y0, u, v, effectiveAnalysisRef.current, partMapRef.current, shownNow()));
          commitChange(next);
          setShowMeshLines(true);
        }
        return;
      }

      endLiveEdit();
    },
    [toNorm, commitChange, endLiveEdit, shownNow],
  );

  // Undo / Redo / Reset / Load Agent Demo / Save / Download
  const undo = useCallback(() => {
    setPlayingSteps(false);
    setHistory((h) => {
      if (h.idx <= 0) return h;
      const idx = h.idx - 1;
      setRecipe(cloneRecipe(h.steps[idx].recipe));
      return { ...h, idx };
    });
  }, []);

  const redo = useCallback(() => {
    setPlayingSteps(false);
    setHistory((h) => {
      if (h.idx >= h.steps.length - 1) return h;
      const idx = h.idx + 1;
      setRecipe(cloneRecipe(h.steps[idx].recipe));
      return { ...h, idx };
    });
  }, []);

  const resetAll = useCallback(() => {
    commitChange(createEmptyRecipe(), undefined, { kind: "original", label: "Reset all", detail: "Back to base photo" });
  }, [commitChange]);

  // Sync refs outside render for React Compiler / react-hooks/refs safety
  useEffect(() => {
    fromRef.current = opts?.from;
    phoneRef.current = Boolean(opts?.phone);
    recipeRef.current = recipe;
    useAiBgRef.current = useAiBg;
    effectiveAnalysisRef.current = effectiveAnalysis;
    editedZonesRef.current = editedZones;
  });

  const exportBlob = useCallback(async () => {
    // what is saved has the sharp background, not the quick fill it stands on meanwhile
    const sharp = sharpen();
    if (sharpRunRef.current) setBusy("Finishing the background…");
    await sharp;
    setBusy("Rendering…");
    const comp = compRef.current;
    if (!comp) throw new Error("Renderer not ready");
    // Re-upload high-res 180px displacement field right before full-resolution export
    const hiField = buildDisplacementField(recipeRef.current, effectiveAnalysisRef.current, imgSize.w, imgSize.h, 180);
    comp.uploadField(hiField);
    const tallNow = heightMap(recipeRef.current, effectiveAnalysisRef.current, imgSize.h);
    comp.uploadRows(tallNow);
    return comp.exportFullRes(
      {
        bgLock: recipeRef.current.lockBackground ? recipeRef.current.bgLockStrength / 100 : 0,
        compare: false,
        inspect: 0,
        fast: false,
        skin: recipeRef.current.skin,
        heals: recipeRef.current.heals,
      },
      mime,
      tallNow?.size,
    );
  }, [mime, imgSize.w, imgSize.h, sharpen]);

  const save = useCallback(async (): Promise<SavedEdit> => {
    setError(null);
    setBusy("Rendering…");
    try {
      const { blob, width, height, scaled } = await exportBlob();
      setBusy("Uploading 0 %");
      const saved = await saveEditedMedia(blob, {
        name,
        kind: "image",
        from: fromRef.current,
        width,
        height,
        onProgress: (f) => setBusy(`Uploading ${Math.round(Math.min(1, Math.max(0, f)) * 100)} %`),
      });
      return scaled ? { ...saved, resized: { width, height } } : saved;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      setBusy(null);
    }
  }, [exportBlob, name]);

  const download = useCallback(async (): Promise<void> => {
    setError(null);
    setBusy("Rendering…");
    try {
      const { blob, width, height, scaled } = await exportBlob();
      if (scaled) setScaledNote(`Exported at ${width} × ${height} px (GPU texture limit)`);
      const ext = mime === "image/png" ? "png" : "jpg";
      const base = name.replace(/\.[a-z0-9]{2,5}$/i, "") || "picture";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${base}-edited.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [exportBlob, mime, name]);

  // Computed tab dirty dots
  const bodyDirty = Object.values(recipe.body).some((v) => v !== 0);
  const meshDirty =
    recipe.cages.some((c) => c.offsets.some(([dx, dy]) => Math.hypot(dx, dy) > 1e-4)) ||
    recipe.pins.some((p) => !p.locked && Math.hypot(p.tx - p.x, p.ty - p.y) > 1e-4) ||
    recipe.strokes.length > 0;
  const skinDirty =
    recipe.skin.tone !== 0 ||
    recipe.skin.warmth !== 0 ||
    recipe.skin.smooth !== 0 ||
    recipe.skin.glow !== 0 ||
    recipe.heals.length > 0;

  const isZoneDetected = (k: keyof BodyValues): boolean => {
    const a = effectiveAnalysis;
    if (!a?.hasPose) return false;
    if (k === "height") return true;
    if (k === "head") return Boolean(a.head);
    if (k === "breasts") return Boolean(a.chest);
    if (k === "waist") return Boolean(a.waist);
    if (k === "buttHips") return Boolean(a.hips);
    if (k === "thighs") return Boolean(a.thighs.left || a.thighs.right);
    if (k === "legs") return Boolean(a.legsBand);
    if (k === "arms") return Boolean(a.arms.left || a.arms.right);
    if (k === "shoulders") return Boolean(a.shoulders);
    if (k === "neck") return Boolean(a.neckBand);
    return false;
  };

  const isZoneEdited = (k: keyof BodyValues): boolean => {
    if (k === "height") return Boolean(recipe.heightBand);
    if (k === "head") return Boolean(editedZones.head);
    if (k === "breasts") return Boolean(editedZones.chest);
    if (k === "waist") return Boolean(editedZones.waist);
    if (k === "buttHips") return Boolean(editedZones.hips);
    if (k === "thighs") return Boolean(editedZones.thighs);
    if (k === "legs") return Boolean(editedZones.legsBand);
    if (k === "arms") return Boolean(editedZones.arms);
    if (k === "shoulders") return Boolean(editedZones.shoulders);
    if (k === "neck") return Boolean(editedZones.neckBand);
    return false;
  };

  const startZoneDrag = (ev: React.PointerEvent<SVGElement>, spec: ZoneDrag) => {
    ev.stopPropagation();
    ev.preventDefault();
    ev.currentTarget.ownerSVGElement?.setPointerCapture(ev.pointerId);
    if (spec.zone === "height") beginLiveEdit();
    else setLiveDragging(true);
    activeDrag.current = spec;
  };

  const normFromSvg = (ev: React.PointerEvent<SVGElement>): [number, number] => {
    const svg = ev.currentTarget.ownerSVGElement;
    if (!svg) return [0.5, 0.5];
    const rect = svg.getBoundingClientRect();
    return [
      clamp01((ev.clientX - rect.left) / Math.max(1, rect.width)),
      clamp01((ev.clientY - rect.top) / Math.max(1, rect.height)),
    ];
  };

  const cursorStyle =
    zoom > 1 && (spaceDown || (tab !== "mesh" && !(tab === "skin" && healActive) && !editingZone))
      ? "grab"
      : tab === "mesh"
        ? meshMode === "grid"
          ? "crosshair"
          : meshMode === "pins"
            ? "cell"
            : "none"
        : tab === "skin" && healActive
          ? "crosshair"
          : "default";

  // ── ED3: every loading step on the stage (Bartolic, 2026-12-21: "i wanna see every loading … when i make the head smaller so
  // it fixes the background"): opening the picture, finding the body, her outline, the background behind her (a model's
  // download with its percent, the fill), and a save in progress. Shown only while one of them runs. DV1: the site's own
  // tray (the running jobs': the popup glass, the status dots, the 2 px bar), a real number on the bar or its shimmer. ──
  type LoadRow = { key: string; label: string; state: "wait" | "active" | "done"; pct?: number | null; note?: string };
  const filling = aiBgStatus === "running" ? aiBgStage : null;
  const openRows: LoadRow[] = [
    { key: "open", label: "Opening the picture", state: ready ? "done" : "active" },
    { key: "body", label: "Finding her body", state: !ready ? "wait" : analyzing ? "active" : "done" },
    ...(partsStatus !== "idle" ? [{ key: "parts", label: "Finding each part", state: partsStatus === "running" ? "active" : "done" } satisfies LoadRow] : []),
    ...(aiBgStatus !== "idle"
      ? [
          {
            key: "fill",
            label: filling?.step === "download" ? "Downloading the AI model" : "Filling the background behind her",
            pct: filling?.step === "download" ? filling.pct : null,
            state: aiBgStatus === "running" ? "active" : "done",
          } satisfies LoadRow,
        ]
      : []),
  ];
  const editRows: LoadRow[] = [
    ...(sharpStage
      ? [
          {
            key: "sharp",
            label: sharpStage.step === "download" ? "Downloading the AI model" : "Sharpening the background",
            pct: sharpStage.step === "download" ? sharpStage.pct : null,
            note: sharpStage.step !== "download" && sharpStage.left > 1 ? `${sharpStage.left} left` : undefined,
            state: "active",
          } satisfies LoadRow,
        ]
      : []),
    ...(busy ? [{ key: "busy", label: busy, state: "active" } satisfies LoadRow] : []),
  ];
  // while the picture opens, all its steps; later, only what an edit or a save started
  const opening = openRows.some((r) => r.state === "active");
  // the steps stay through the short gap between two of them, and a moment longer with every one green
  const [openStays, setOpenStays] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setOpenStays(opening), opening ? 0 : 700);
    return () => window.clearTimeout(t);
  }, [opening]);
  const loadRows = error || !src ? [] : [...(opening || openStays ? openRows : []), ...editRows];
  const loadNow = loadRows.filter((r) => r.state === "active").at(-1);

  /** a row of the untouched picture, in the shown one's pixels; and the untouched picture's height at this size */
  const shownY = (v: number) => (tall ? tall.seen(v) : v) * displaySize.h;
  const wholeH = displaySize.h / (tall?.size ?? 1);

  // DV1: the names beside her, while her parts are shown
  const partLabels = useMemo(
    () => (detectedShown && view ? placeLabels(tall ? rowsThrough(view, tall) : view, displaySize.w, displaySize.h) : []),
    [detectedShown, view, displaySize, tall],
  );

  // ── STAGE JSX ──
  const stage = (
    <div
      ref={setStageBox}
      className="v2-stage"
      onPointerDown={onWrapPointerDown}
      onPointerMove={onWrapPointerMove}
      onPointerUp={onWrapPointerUp}
      onPointerCancel={onWrapPointerUp}
    >
      {compareOn && (
        <div className="v2-tag">
          <span>Original</span>
        </div>
      )}
      {!compareOn && inspectMode === 1 && (
        <div className="v2-tag">
          <span className="v2-tag-dot" />
          <span>Her cut-out</span>
        </div>
      )}
      {!compareOn && inspectMode === 2 && (
        <div className="v2-tag">
          <span className="v2-tag-dot" />
          <span>The background without her</span>
        </div>
      )}
      {!compareOn && inspectMode === 0 && !analyzing && tab === "body" && editingZone && (
        <div className="v2-tag interactive">
          <span className="v2-tag-dot" />
          <span>
            Editing {editingZone === "all" ? "zone masks" : editingZone === "height" ? "the height zone" : `${BODY_SLIDERS.find((s) => s.key === editingZone)?.label ?? editingZone} mask`} · drag edges or handles
          </span>
          {editingZone === "height" && recipe.heightBand && (
            <button
              type="button"
              className="v2-tag-btn"
              onClick={() => {
                const next = cloneRecipe(recipeRef.current);
                delete next.heightBand;
                commitChange(next);
              }}
            >
              Reset
            </button>
          )}
          {editingZone !== "height" && hasZoneEdits && (
            <button type="button" className="v2-tag-btn" onClick={() => setEditedZones({})}>
              Reset
            </button>
          )}
          <button type="button" className="v2-tag-btn primary" onClick={() => setEditingZone(null)}>
            Done
          </button>
        </div>
      )}

      {loadRows.length > 0 && (
        <div className="v2-load" role="status" aria-live="polite">
          {loadRows.map((r) => (
            <div key={r.key} className={`v2-load-row ${r.state}`} data-step={r.key}>
              <span className="v2-load-mark" aria-hidden />
              <span className="t">{r.label}</span>
              {r.state === "active" && (r.pct != null || r.note) && <span className="n">{r.pct != null ? `${r.pct} %` : r.note}</span>}
            </div>
          ))}
          {/* Bartolic, 12-22: "add a note that like i can keep editing": from the moment her sliders work, not while a save runs */}
          {analysis && !busy && <div className="v2-load-note">You can keep editing</div>}
          {loadNow && <ProgressBar pct={loadNow.pct ?? null} sweep={loadNow.pct == null} label={loadNow.label} />}
        </div>
      )}

      {/* the picture itself while the editor opens it: never an empty box */}
      {!ready && !error && src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="v2-wait" src={src} alt="" draggable={false} />
      )}

      <div
        className="v2-canvas-wrap"
        style={{
          width: displaySize.w,
          height: displaySize.h,
          transform: zoom > 1 ? `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` : undefined,
          transformOrigin: "center center",
          visibility: ready ? undefined : "hidden",
        }}
      >
        <canvas ref={setGlCanvas} className="v2-gl" />

        {/* Interactive SVG overlay for Grid Mesh Cages, Free Pins, Push Brush ring, and Spot Heal */}
        <svg
          className="v2-overlay"
          viewBox={`0 0 ${displaySize.w} ${displaySize.h}`}
          style={{ cursor: cursorStyle }}
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={onStagePointerUp}
          onPointerLeave={() => {
            if (tab === "mesh" && meshMode === "push") setHoverPos(null);
          }}
        >
          {/* Active Body Zone visual guide (Body tab hover/edit OR Steps tab inspecting a Body step!) */}
          {!compareOn &&
            effectiveAnalysis?.hasPose &&
            (() => {
              const inspectedStep =
                tab === "steps" && showStepOverlay
                  ? history.steps[hoveredStepIdx ?? history.idx] ?? null
                  : null;
              const stepBodyZone = inspectedStep?.kind === "body" ? inspectedStep.bodyZone ?? null : null;
              const activeBodyMode =
                (tab === "body" && (showZones || Boolean(editingZone) || Boolean(activeZone))) || Boolean(stepBodyZone);
              if (!activeBodyMode) return null;

              const W = displaySize.w;
              const H = displaySize.h;
              const Y = (v: number) => (tall ? tall.seen(v) : v) * H;
              const zones = tall ? zonesThrough(effectiveAnalysis, tall.seen) : effectiveAnalysis;
              const show = (k: keyof BodyValues) =>
                tab === "steps"
                  ? stepBodyZone === k
                  : showZones || editingZone === "all" || editingZone === k || (activeZone === k && !detectedShown);
              const canEdit = (k: keyof BodyValues) =>
                tab === "body" && (editingZone === "all" || editingZone === k || showZones);
              const els: React.ReactNode[] = [];

              // HT1: Height's band, on the picture as it is seen; not among "all masks", where it would cover them
              if (tab === "steps" ? stepBodyZone === "height" : editingZone === "height" || (activeZone === "height" && !detectedShown)) {
                const band = recipe.heightBand ?? heightBand(effectiveAnalysis);
                const [y0, y1] = band.map((v) => Math.max(1, Math.min(H - 1, Y(v))));
                const startBand = (ev: React.PointerEvent<SVGElement>, handle: "top" | "bottom" | "move") => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "height", handle, startU: su, startV: tall ? tall.from(sv) : sv, init: band });
                };
                const editable = editingZone === "height" && tab === "body";
                els.push(
                  <g key="z-height" data-rt-band="">
                    <rect
                      x={1}
                      y={y0}
                      width={W - 2}
                      height={y1 - y0}
                      fill="rgba(64,156,255,0.12)"
                      stroke="#409cff"
                      strokeWidth={1.4}
                      strokeDasharray="5 4"
                      style={editable ? { cursor: "grab" } : { pointerEvents: "none" }}
                      onPointerDown={(ev) => startBand(ev, "move")}
                    />
                    {editable &&
                      ([["top", y0], ["bottom", y1]] as const).map(([handle, y]) => (
                        <g key={handle} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startBand(ev, handle)}>
                          <rect x={0} y={y - 11} width={W} height={22} fill="transparent" />
                          <line x1={1} x2={W - 1} y1={y} y2={y} stroke="#409cff" strokeWidth={2} />
                          <rect x={W * 0.5 - 18} y={Math.max(1, Math.min(H - 9, y - 4))} width={36} height={8} rx={3} fill="#fff" stroke="#409cff" strokeWidth={1.6} />
                        </g>
                      ))}
                  </g>,
                );
              }

              if (show("head") && zones.head) {
                const hd = zones.head;
                const left = hd.boxLeft * W;
                const right = hd.boxRight * W;
                const top = hd.boxTop * H;
                const chin = hd.chinY * H;
                const neck = hd.neckEnd * H;
                const bw = Math.max(10, right - left);
                const bh = Math.max(10, chin - top);
                const editable = canEdit("head");
                const startH = (
                  ev: React.PointerEvent<SVGElement>,
                  handle: Extract<ZoneDrag, { zone: "head" }>["handle"],
                ) => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "head", handle, startU: su, startV: sv, init: { ...hd } });
                };
                els.push(
                  <g key="z-head">
                    <rect
                      x={left}
                      y={top}
                      width={bw}
                      height={bh}
                      rx={8}
                      fill={editable ? "rgba(64,156,255,0.16)" : "rgba(64,156,255,0.12)"}
                      stroke="#409cff"
                      strokeWidth={editable ? 2 : 1.6}
                      style={{ pointerEvents: editable ? "all" : "none", cursor: editable ? "move" : "default" }}
                      onPointerDown={editable ? (ev) => startH(ev, "move") : undefined}
                    />
                    <rect
                      x={left}
                      y={chin}
                      width={bw}
                      height={Math.max(6, neck - chin)}
                      fill="rgba(64,156,255,0.05)"
                      stroke="rgba(64,156,255,0.55)"
                      strokeWidth={1.2}
                      strokeDasharray="4 4"
                      style={{ pointerEvents: "none" }}
                    />
                    {editable && (
                      <>
                        <line x1={left} y1={top} x2={right} y2={top} stroke="transparent" strokeWidth={12} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startH(ev, "top")} />
                        <line x1={left} y1={chin} x2={right} y2={chin} stroke="transparent" strokeWidth={12} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startH(ev, "chin")} />
                        <line x1={left} y1={top} x2={left} y2={chin} stroke="transparent" strokeWidth={12} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startH(ev, "left")} />
                        <line x1={right} y1={top} x2={right} y2={chin} stroke="transparent" strokeWidth={12} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startH(ev, "right")} />
                        <line x1={left} y1={neck} x2={right} y2={neck} stroke="transparent" strokeWidth={12} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startH(ev, "neck")} />
                        {(
                          [
                            ["nw", left, top, "nwse-resize"],
                            ["ne", right, top, "nesw-resize"],
                            ["sw", left, chin, "nesw-resize"],
                            ["se", right, chin, "nwse-resize"],
                          ] as const
                        ).map(([hKey, hx, hy, cur]) => (
                          <rect
                            key={hKey}
                            x={hx - 5}
                            y={hy - 5}
                            width={10}
                            height={10}
                            rx={2}
                            fill="#ffffff"
                            stroke="#409cff"
                            strokeWidth={1.8}
                            style={{ cursor: cur }}
                            onPointerDown={(ev) => startH(ev, hKey)}
                          />
                        ))}
                        <rect x={left - 3.5} y={(top + chin) * 0.5 - 8} width={7} height={16} rx={3} fill="#fff" stroke="#409cff" strokeWidth={1.5} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startH(ev, "left")} />
                        <rect x={right - 3.5} y={(top + chin) * 0.5 - 8} width={7} height={16} rx={3} fill="#fff" stroke="#409cff" strokeWidth={1.5} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startH(ev, "right")} />
                        <rect x={(left + right) * 0.5 - 9} y={top - 3.5} width={18} height={7} rx={3} fill="#fff" stroke="#409cff" strokeWidth={1.5} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startH(ev, "top")} />
                        <rect x={(left + right) * 0.5 - 10} y={neck - 3.5} width={20} height={7} rx={3} fill="rgba(64,156,255,0.9)" stroke="#111" strokeWidth={1.2} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startH(ev, "neck")} />
                      </>
                    )}
                    <circle
                      cx={hd.cx * W}
                      cy={chin}
                      r={editable ? 6.5 : 4.5}
                      fill="#ffcc4d"
                      stroke="#111"
                      strokeWidth={1.6}
                      style={{ pointerEvents: editable ? "all" : "none", cursor: editable ? "grab" : "default" }}
                      onPointerDown={editable ? (ev) => startH(ev, "pivot") : undefined}
                    />
                    <text
                      x={left + 6}
                      y={Math.max(14, top + 14)}
                      fill="#fff"
                      fontSize={10.5}
                      fontWeight={600}
                      style={{ pointerEvents: "none", filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.9))" }}
                    >
                      {editable ? "Head mask · drag corners, edges, or gold pivot" : "Head + Hair (rigid scale) · pivot at chin"}
                    </text>
                  </g>,
                );
              }

              if (show("breasts") && zones.chest) {
                const ch = zones.chest;
                const editable = canEdit("breasts");
                const startB = (
                  ev: React.PointerEvent<SVGElement>,
                  handle: Extract<ZoneDrag, { zone: "breasts" }>["handle"],
                ) => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "breasts", handle, startU: su, startV: sv, init: { ...ch } });
                };
                els.push(
                  <g key="z-breasts">
                    <ellipse cx={ch.leftCx * W} cy={ch.cy * H} rx={ch.rx * 0.68 * W} ry={ch.ry * 0.85 * H} fill="rgba(255,105,180,0.12)" stroke="#ff69b4" strokeWidth={editable ? 1.8 : 1.5} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />
                    <ellipse cx={ch.rightCx * W} cy={ch.cy * H} rx={ch.rx * 0.68 * W} ry={ch.ry * 0.85 * H} fill="rgba(255,105,180,0.12)" stroke="#ff69b4" strokeWidth={editable ? 1.8 : 1.5} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />
                    {editable && (
                      <>
                        <circle cx={ch.leftCx * W} cy={ch.cy * H} r={6} fill="#ff69b4" stroke="#111" strokeWidth={1.5} style={{ cursor: "move" }} onPointerDown={(ev) => startB(ev, "leftLobe")} />
                        <circle cx={ch.rightCx * W} cy={ch.cy * H} r={6} fill="#ff69b4" stroke="#111" strokeWidth={1.5} style={{ cursor: "move" }} onPointerDown={(ev) => startB(ev, "rightLobe")} />
                        <rect x={(ch.rightCx + ch.rx * 0.68) * W - 4} y={ch.cy * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#ff69b4" strokeWidth={1.6} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startB(ev, "rx")} />
                        <rect x={ch.rightCx * W - 4} y={(ch.cy + ch.ry * 0.85) * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#ff69b4" strokeWidth={1.6} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startB(ev, "ry")} />
                      </>
                    )}
                  </g>,
                );
              }

              if (show("waist") && zones.waist) {
                const ws = zones.waist;
                const editable = canEdit("waist");
                const startW = (
                  ev: React.PointerEvent<SVGElement>,
                  handle: Extract<ZoneDrag, { zone: "waist" }>["handle"],
                ) => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "waist", handle, startU: su, startV: sv, init: { ...ws } });
                };
                els.push(
                  <g key="z-waist">
                    <ellipse
                      cx={ws.cx * W}
                      cy={ws.cy * H}
                      rx={ws.rx * 1.15 * W}
                      ry={ws.ry * 1.25 * H}
                      fill="rgba(48,209,88,0.12)"
                      stroke="#30d158"
                      strokeWidth={editable ? 1.8 : 1.5}
                      strokeDasharray="4 3"
                      style={{ pointerEvents: editable ? "all" : "none", cursor: editable ? "move" : "default" }}
                      onPointerDown={editable ? (ev) => startW(ev, "move") : undefined}
                    />
                    {editable && (
                      <>
                        <circle cx={ws.cx * W} cy={ws.cy * H} r={5.5} fill="#30d158" stroke="#111" strokeWidth={1.5} style={{ cursor: "move" }} onPointerDown={(ev) => startW(ev, "move")} />
                        <rect x={(ws.cx + ws.rx * 1.15) * W - 4} y={ws.cy * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#30d158" strokeWidth={1.6} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startW(ev, "rx")} />
                        <rect x={ws.cx * W - 4} y={(ws.cy + ws.ry * 1.25) * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#30d158" strokeWidth={1.6} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startW(ev, "ry")} />
                      </>
                    )}
                  </g>,
                );
              }

              if (show("buttHips") && zones.hips) {
                const hp = zones.hips;
                const editable = canEdit("buttHips");
                const startHp = (
                  ev: React.PointerEvent<SVGElement>,
                  handle: Extract<ZoneDrag, { zone: "buttHips" }>["handle"],
                ) => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "buttHips", handle, startU: su, startV: sv, init: { ...hp } });
                };
                els.push(
                  <g key="z-hips">
                    <ellipse
                      cx={hp.cx * W}
                      cy={hp.cy * H}
                      rx={hp.rx * 1.25 * W}
                      ry={hp.ry * 1.15 * H}
                      fill="rgba(255,204,77,0.12)"
                      stroke="#ffcc4d"
                      strokeWidth={editable ? 1.8 : 1.5}
                      strokeDasharray="4 3"
                      style={{ pointerEvents: editable ? "all" : "none", cursor: editable ? "move" : "default" }}
                      onPointerDown={editable ? (ev) => startHp(ev, "move") : undefined}
                    />
                    {editable && (
                      <>
                        <circle cx={hp.cx * W} cy={hp.cy * H} r={5.5} fill="#ffcc4d" stroke="#111" strokeWidth={1.5} style={{ cursor: "move" }} onPointerDown={(ev) => startHp(ev, "move")} />
                        <rect x={(hp.cx + hp.rx * 1.25) * W - 4} y={hp.cy * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#ffcc4d" strokeWidth={1.6} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startHp(ev, "rx")} />
                        <rect x={hp.cx * W - 4} y={(hp.cy + hp.ry * 1.15) * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#ffcc4d" strokeWidth={1.6} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startHp(ev, "ry")} />
                      </>
                    )}
                  </g>,
                );
              }

              if (show("arms")) {
                const editable = canEdit("arms");
                for (const [side, arm] of [["left", zones.arms.left], ["right", zones.arms.right]] as const) {
                  if (!arm) continue;
                  const startArm = (ev: React.PointerEvent<SVGElement>, handle: "start" | "end") => {
                    const [su, sv] = normFromSvg(ev);
                    startZoneDrag(ev, { kind: "zone", zone: "arms", side, handle, startU: su, startV: sv, init: { ...arm } });
                  };
                  els.push(
                    <g key={`z-arm-${side}`}>
                      <line
                        x1={arm.x0 * W}
                        y1={arm.y0 * H}
                        x2={arm.x1 * W}
                        y2={arm.y1 * H}
                        stroke="rgba(168,130,255,0.55)"
                        strokeWidth={Math.max(14, arm.r * 2.2 * H)}
                        strokeLinecap="round"
                        style={{ pointerEvents: "none" }}
                      />
                      {editable && (
                        <>
                          <circle cx={arm.x0 * W} cy={arm.y0 * H} r={6} fill="#fff" stroke="#a882ff" strokeWidth={1.8} style={{ cursor: "grab" }} onPointerDown={(ev) => startArm(ev, "start")} />
                          <circle cx={arm.x1 * W} cy={arm.y1 * H} r={6} fill="#fff" stroke="#a882ff" strokeWidth={1.8} style={{ cursor: "grab" }} onPointerDown={(ev) => startArm(ev, "end")} />
                        </>
                      )}
                    </g>,
                  );
                }
              }

              if (show("thighs")) {
                const editable = canEdit("thighs");
                for (const [side, th] of [["left", zones.thighs.left], ["right", zones.thighs.right]] as const) {
                  if (!th) continue;
                  const startTh = (ev: React.PointerEvent<SVGElement>, handle: "move" | "rx" | "ry") => {
                    const [su, sv] = normFromSvg(ev);
                    startZoneDrag(ev, { kind: "zone", zone: "thighs", side, handle, startU: su, startV: sv, init: { ...th } });
                  };
                  els.push(
                    <g key={`z-th-${side}`}>
                      <ellipse
                        cx={th.cx * W}
                        cy={th.cy * H}
                        rx={th.rx * 1.15 * W}
                        ry={th.ry * H}
                        fill="rgba(64,156,255,0.12)"
                        stroke="#409cff"
                        strokeWidth={editable ? 1.8 : 1.5}
                        strokeDasharray="4 3"
                        style={{ pointerEvents: editable ? "all" : "none", cursor: editable ? "move" : "default" }}
                        onPointerDown={editable ? (ev) => startTh(ev, "move") : undefined}
                      />
                      {editable && (
                        <>
                          <circle cx={th.cx * W} cy={th.cy * H} r={5} fill="#409cff" stroke="#111" strokeWidth={1.4} style={{ cursor: "move" }} onPointerDown={(ev) => startTh(ev, "move")} />
                          <rect x={(th.cx + th.rx * 1.15) * W - 4} y={th.cy * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#409cff" strokeWidth={1.6} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startTh(ev, "rx")} />
                          <rect x={th.cx * W - 4} y={(th.cy + th.ry) * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#409cff" strokeWidth={1.6} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startTh(ev, "ry")} />
                        </>
                      )}
                    </g>,
                  );
                }
              }

              if (show("shoulders") && zones.shoulders) {
                const sh = zones.shoulders;
                const editable = canEdit("shoulders");
                const startSh = (ev: React.PointerEvent<SVGElement>, handle: "left" | "right") => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "shoulders", handle, startU: su, startV: sv, init: { ...sh } });
                };
                els.push(
                  <g key="z-shoulders">
                    <line x1={sh.leftX * W} y1={sh.y * H} x2={sh.rightX * W} y2={sh.y * H} stroke="#409cff" strokeWidth={3} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />
                    <circle cx={sh.leftX * W} cy={sh.y * H} r={editable ? 7 : 6} fill={editable ? "#fff" : "rgba(64,156,255,0.4)"} stroke="#409cff" strokeWidth={1.8} style={{ pointerEvents: editable ? "all" : "none", cursor: editable ? "grab" : "default" }} onPointerDown={editable ? (ev) => startSh(ev, "left") : undefined} />
                    <circle cx={sh.rightX * W} cy={sh.y * H} r={editable ? 7 : 6} fill={editable ? "#fff" : "rgba(64,156,255,0.4)"} stroke="#409cff" strokeWidth={1.8} style={{ pointerEvents: editable ? "all" : "none", cursor: editable ? "grab" : "default" }} onPointerDown={editable ? (ev) => startSh(ev, "right") : undefined} />
                  </g>,
                );
              }

              if (show("legs") && zones.legsBand) {
                const lg = zones.legsBand;
                const editable = canEdit("legs");
                const startLg = (ev: React.PointerEvent<SVGElement>, handle: "top" | "bottom") => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "legs", handle, startU: su, startV: sv, init: { ...lg } });
                };
                els.push(
                  <g key="z-legs">
                    <rect x={8} y={lg.hipY * H} width={W - 16} height={Math.max(10, (lg.footY - lg.hipY) * H)} fill="rgba(48,209,88,0.08)" stroke="#30d158" strokeWidth={1.4} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />
                    {editable && (
                      <>
                        <rect x={W * 0.5 - 16} y={lg.hipY * H - 4} width={32} height={8} rx={3} fill="#fff" stroke="#30d158" strokeWidth={1.6} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startLg(ev, "top")} />
                        <rect x={W * 0.5 - 16} y={lg.footY * H - 4} width={32} height={8} rx={3} fill="#fff" stroke="#30d158" strokeWidth={1.6} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startLg(ev, "bottom")} />
                      </>
                    )}
                  </g>,
                );
              }

              if (show("neck") && zones.neckBand) {
                const nk = zones.neckBand;
                const editable = canEdit("neck");
                const startNk = (ev: React.PointerEvent<SVGElement>, handle: "top" | "bottom" | "rx") => {
                  const [su, sv] = normFromSvg(ev);
                  startZoneDrag(ev, { kind: "zone", zone: "neck", handle, startU: su, startV: sv, init: { ...nk } });
                };
                els.push(
                  <g key="z-neck">
                    <rect
                      x={(nk.cx - nk.rx * 1.4) * W}
                      y={nk.chinY * H}
                      width={nk.rx * 2.8 * W}
                      height={Math.max(8, (nk.shoulderY - nk.chinY) * H)}
                      rx={6}
                      fill="rgba(64,156,255,0.12)"
                      stroke="#409cff"
                      strokeWidth={1.4}
                      strokeDasharray="4 3"
                      style={{ pointerEvents: "none" }}
                    />
                    {editable && (
                      <>
                        <rect x={nk.cx * W - 10} y={nk.chinY * H - 3.5} width={20} height={7} rx={3} fill="#fff" stroke="#409cff" strokeWidth={1.5} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startNk(ev, "top")} />
                        <rect x={nk.cx * W - 10} y={nk.shoulderY * H - 3.5} width={20} height={7} rx={3} fill="#fff" stroke="#409cff" strokeWidth={1.5} style={{ cursor: "ns-resize" }} onPointerDown={(ev) => startNk(ev, "bottom")} />
                        <rect x={(nk.cx + nk.rx * 1.4) * W - 4} y={(nk.chinY + nk.shoulderY) * 0.5 * H - 4} width={8} height={8} rx={2} fill="#fff" stroke="#409cff" strokeWidth={1.5} style={{ cursor: "ew-resize" }} onPointerDown={(ev) => startNk(ev, "rx")} />
                      </>
                    )}
                  </g>,
                );
              }

              return els;
            })()}

          {/* Steps tab: visual pull-vector overlay when inspecting a Mesh step! */}
          {!compareOn &&
            tab === "steps" &&
            showStepOverlay &&
            (() => {
              const inspectedStep = history.steps[hoveredStepIdx ?? history.idx] ?? null;
              if (!inspectedStep || inspectedStep.kind !== "mesh") return null;
              const targetCages = inspectedStep.cageId
                ? inspectedStep.recipe.cages.filter((c) => c.id === inspectedStep.cageId)
                : inspectedStep.recipe.cages;
              if (!targetCages.length) return null;
              const W = displaySize.w;
              const H = displaySize.h;
              const Y = (v: number) => (tall ? tall.seen(v) : v) * H;
              return targetCages.map((cage) => {
                const stride = cage.cols + 1;
                const items: React.ReactNode[] = [];
                items.push(
                  <rect
                    key={`${cage.id}-box`}
                    x={cage.x0 * W}
                    y={Y(cage.y0)}
                    width={(cage.x1 - cage.x0) * W}
                    height={Y(cage.y1) - Y(cage.y0)}
                    fill="rgba(48,209,88,0.06)"
                    stroke="rgba(48,209,88,0.65)"
                    strokeWidth={1.4}
                    strokeDasharray="5 4"
                    style={{ pointerEvents: "none" }}
                  />,
                );
                for (let r = 1; r < cage.rows; r++) {
                  for (let c = 1; c < cage.cols; c++) {
                    const idx = r * stride + c;
                    const [dx, dy] = cage.offsets[idx] ?? [0, 0];
                    const [ru, rv] = cageRest(cage, c, r);
                    const rx = ru * W;
                    const ry = Y(rv);
                    const tx = rx + dx * W;
                    const ty = Y(rv + dy);
                    const moved = Math.hypot(dx * W, dy * H) > 1.5;
                    const lbl = interiorNodeLabel(c, r);
                    if (moved) {
                      items.push(
                        <g key={`${cage.id}-vec-${idx}`} style={{ pointerEvents: "none" }}>
                          <circle cx={rx} cy={ry} r={3.5} fill="rgba(255,255,255,0.6)" stroke="#111" strokeWidth={1} />
                          <line x1={rx} y1={ry} x2={tx} y2={ty} stroke="#30d158" strokeWidth={2.4} strokeLinecap="round" />
                          <circle cx={tx} cy={ty} r={9.5} fill="#30d158" stroke="#111" strokeWidth={1.6} />
                          <text x={tx} y={ty + 3.2} textAnchor="middle" fill="#111" fontSize={8.5} fontWeight={700} style={{ fontFamily: "ui-monospace, monospace" }}>
                            {lbl}
                          </text>
                        </g>,
                      );
                    }
                  }
                }
                return <g key={`step-mesh-${cage.id}`}>{items}</g>;
              });
            })()}

          {/* Localized Mesh Cages */}
          {!compareOn &&
            tab === "mesh" &&
            showMeshLines &&
            recipe.cages.map((cage) => {
              const stride = cage.cols + 1;
              const nodePos = (c: number, r: number): [number, number] => {
                const idx = r * stride + c;
                const [dx, dy] = cage.offsets[idx] ?? [0, 0];
                const [u, v] = cageRest(cage, c, r);
                return [(u + dx) * displaySize.w, shownY(v + dy)];
              };

              const lines: Array<[number, number, number, number]> = [];
              for (let r = 0; r <= cage.rows; r++) {
                for (let c = 0; c < cage.cols; c++) {
                  const [x1, y1] = nodePos(c, r);
                  const [x2, y2] = nodePos(c + 1, r);
                  lines.push([x1, y1, x2, y2]);
                }
              }
              for (let c = 0; c <= cage.cols; c++) {
                for (let r = 0; r < cage.rows; r++) {
                  const [x1, y1] = nodePos(c, r);
                  const [x2, y2] = nodePos(c, r + 1);
                  lines.push([x1, y1, x2, y2]);
                }
              }

              return (
                <g key={cage.id}>
                  {lines.map(([x1, y1, x2, y2], i) => (
                    <line
                      key={i}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="rgba(255,255,255,0.68)"
                      strokeWidth={1.1}
                      style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.7))" }}
                    />
                  ))}
                  {Array.from({ length: (cage.cols + 1) * (cage.rows + 1) }).map((_, idx) => {
                    const r = Math.floor(idx / stride);
                    const c = idx % stride;
                    const isBorder = r === 0 || r === cage.rows || c === 0 || c === cage.cols;
                    const [cx, cy] = nodePos(c, r);
                    const moved = Math.hypot(cage.offsets[idx][0], cage.offsets[idx][1]) > 1e-4;
                    if (isBorder) {
                      return (
                        <rect
                          key={idx}
                          x={cx - 3}
                          y={cy - 3}
                          width={6}
                          height={6}
                          rx={1}
                          fill="rgba(255,255,255,0.45)"
                          stroke="rgba(0,0,0,0.65)"
                          strokeWidth={1}
                        />
                      );
                    }
                    const label = interiorNodeLabel(c, r);
                    return (
                      <g key={idx}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={moved ? 10 : 9}
                          fill={moved ? "#30d158" : "rgba(20,20,24,0.88)"}
                          stroke={moved ? "#111" : "#ffffff"}
                          strokeWidth={1.6}
                          style={{ cursor: "grab" }}
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            ev.currentTarget.ownerSVGElement?.setPointerCapture(ev.pointerId);
                            beginLiveEdit();
                            activeDrag.current = { kind: "node", cageId: cage.id, idx };
                          }}
                        />
                        <text
                          x={cx}
                          y={cy + 3.2}
                          textAnchor="middle"
                          fill={moved ? "#111" : "#ffffff"}
                          fontSize={8.5}
                          fontWeight={700}
                          style={{ pointerEvents: "none", fontFamily: "ui-monospace, monospace" }}
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}

          {/* Dragging new mesh box preview */}
          {drawBox && (
            <rect
              x={Math.min(drawBox.x0, drawBox.x1) * displaySize.w}
              y={shownY(Math.min(drawBox.y0, drawBox.y1))}
              width={Math.abs(drawBox.x1 - drawBox.x0) * displaySize.w}
              height={Math.abs(shownY(drawBox.y1) - shownY(drawBox.y0))}
              fill="rgba(64,156,255,0.14)"
              stroke="#409cff"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
          )}

          {/* Free Pins (Rigid MLS) */}
          {!compareOn &&
            tab === "mesh" &&
            showMeshLines &&
            recipe.pins.map((pin) => {
              const rx = pin.x * displaySize.w;
              const ry = shownY(pin.y);
              const tx = (pin.locked ? pin.x : pin.tx) * displaySize.w;
              const ty = shownY(pin.locked ? pin.y : pin.ty);
              return (
                <g key={pin.id}>
                  {!pin.locked && (
                    <line
                      x1={rx}
                      y1={ry}
                      x2={tx}
                      y2={ty}
                      stroke="rgba(255,255,255,0.85)"
                      strokeWidth={1.6}
                      strokeDasharray="3 3"
                    />
                  )}
                  <circle
                    cx={tx}
                    cy={ty}
                    r={pin.locked ? 6 : 7.5}
                    fill={pin.locked ? "#ffcc4d" : "#409cff"}
                    stroke="#111"
                    strokeWidth={1.8}
                    style={{ cursor: pin.locked ? "pointer" : "grab" }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      if (ev.button === 2) return;
                      if (pin.locked) return;
                      ev.currentTarget.ownerSVGElement?.setPointerCapture(ev.pointerId);
                      beginLiveEdit();
                      activeDrag.current = { kind: "pin", pinId: pin.id };
                    }}
                    onDoubleClick={(ev) => {
                      ev.stopPropagation();
                      const next = cloneRecipe(recipeRef.current);
                      next.pins = next.pins.filter((p) => p.id !== pin.id);
                      commitChange(next);
                    }}
                  />
                </g>
              );
            })}

          {/* Push brush cursor ring */}
          {!compareOn && tab === "mesh" && meshMode === "push" && hoverPos && (
            <circle
              cx={hoverPos[0] * displaySize.w}
              cy={shownY(hoverPos[1])}
              r={(brushSize / 100) * 0.45 * wholeH}
              fill="none"
              stroke="rgba(255,255,255,0.9)"
              strokeWidth={1.4}
              style={{ pointerEvents: "none", filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.8))" }}
            />
          )}

          {/* Spot heal markers */}
          {!compareOn &&
            tab === "skin" &&
            healActive &&
            recipe.heals.map((h) => (
              <circle
                key={h.id}
                cx={h.x * displaySize.w}
                cy={shownY(h.y)}
                r={h.r * wholeH}
                fill="rgba(48,209,88,0.12)"
                stroke="#30d158"
                strokeWidth={1.2}
                style={{ pointerEvents: "none" }}
              />
            ))}

          {/* DV1: a thin line from each name to its part */}
          {!compareOn &&
            partLabels.map((l) => (
              <g key={l.key} className="v2-part-line" style={{ opacity: litPart && litPart !== l.key ? 0.15 : 1 }}>
                <line x1={l.x} y1={l.y} x2={l.toX} y2={l.toY} strokeWidth={1 / zoom} />
                <circle cx={l.toX} cy={l.toY} r={2.5 / zoom} />
              </g>
            ))}
        </svg>
        {!compareOn &&
          partLabels.map((l) => (
            <span
              key={l.key}
              className="v2-part"
              data-part={l.key}
              style={{
                left: l.x,
                top: l.y,
                opacity: litPart && litPart !== l.key ? 0.3 : 1,
                transformOrigin: l.side === "left" ? "100% 50%" : "0 50%",
                transform: `translate(${l.side === "left" ? "-100%" : "0"}, -50%) scale(${1 / zoom})`,
              }}
            >
              <i style={{ background: `rgb(${VIEW_PARTS.find((p) => p.key === l.key)?.rgb.join(" ")})` }} />
              {l.label}
            </span>
          ))}
      </div>
      {ready && (
        <div className="v2-bar" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`v2-show${detectedOn ? " on" : ""}`}
            aria-pressed={detectedOn}
            disabled={!analysis?.hasPose || partsMissing}
            title={partsMissing ? "Her outline could not be read on this picture" : "Every part of her the editor found, in its own colour"}
            onClick={() => {
              setInspectMode(0);
              setDetectedOn((v) => !v);
            }}
            data-rt-detected
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
              <circle cx="12" cy="9.2" r="2.2" />
              <path d="M7.8 16.6c.5-2.4 2.1-3.7 4.2-3.7s3.7 1.3 4.2 3.7" />
            </svg>
            {detectedOn ? "Hide detected" : "Show detected"}
          </button>
          <div className="v2-zoom-bar">
          <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => stepZoom(zoom / 1.25)}>
            −
          </button>
          <button type="button" title="Reset zoom (0)" onClick={() => stepZoom(zoom > 1 ? 1 : 2)}>
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" aria-label="Zoom in" disabled={zoom >= 4} onClick={() => stepZoom(zoom * 1.25)}>
            +
          </button>
          {zoom > 1 && (
            <button type="button" onClick={() => stepZoom(1)}>
              Fit
            </button>
          )}
          </div>
        </div>
      )}
    </div>
  );

  // ── CLEAN PANEL JSX (Zero presets, crystal-clear labels) ──
  // the loading tray says what runs; here only what is wrong
  const trouble = analyzeErr ? `Her body could not be read: ${analyzeErr.slice(0, 48)}` : analysis && !analysis.hasPose ? "No body found: use Mesh" : null;

  const lockCard = (
    <div className="v2-lock-card">
      <div className="v2-lock-row" title="Only she moves: walls and objects stay straight">
        <b>Lock background</b>
        <button
          type="button"
          role="switch"
          aria-checked={recipe.lockBackground}
          aria-label="Lock background"
          className={`v2-switch${recipe.lockBackground ? " on" : ""}`}
          onClick={() => {
            const next = cloneRecipe(recipeRef.current);
            next.lockBackground = !next.lockBackground;
            commitChange(next);
          }}
        >
          <span />
        </button>
      </div>
      <div className="v2-lock-row" title="What the picture shows: your edit, her cut-out, or the background without her">
        <span>View</span>
        <div className="v2-mini-seg">
          <button type="button" className={inspectMode === 0 ? "on" : ""} onClick={() => setInspectMode(0)}>
            Picture
          </button>
          <button type="button" className={inspectMode === 1 ? "on" : ""} onClick={() => setInspectMode(1)} disabled={!analysis}>
            Cut-out
          </button>
          <button type="button" className={inspectMode === 2 ? "on" : ""} onClick={() => setInspectMode(2)} disabled={!analysis}>
            Background
          </button>
        </div>
      </div>
      {aiBgStatus === "ready" && (
        <div className="v2-lock-row" title={aiBgInfo ?? "How the background behind her is filled"}>
          <span>Background fill</span>
          <div className="v2-mini-seg">
            <button type="button" className={!useAiBg ? "on" : ""} onClick={() => setUseAiBg(false)}>
              Quick
            </button>
            <button type="button" className={useAiBg ? "on" : ""} onClick={() => setUseAiBg(true)}>
              AI
            </button>
          </div>
        </div>
      )}
      {trouble && <p className="v2-trouble">{trouble}</p>}
    </div>
  );

  const renderBodySlider = (def: SliderDef) => {
    const val = recipe.body[def.key];
    const detected = isZoneDetected(def.key);
    const active = val !== 0;
    const isEditing = editingZone === def.key;
    const wasEdited = isZoneEdited(def.key);
    return (
      <div
        key={def.key}
        className={`v2-slider${active ? " active" : ""}${!detected ? " dim" : ""}`}
        onPointerEnter={() => detected && setActiveZone(def.key)}
        onPointerLeave={() => setActiveZone((z) => (z === def.key ? null : z))}
      >
        <div className="v2-slider-head">
          <span className="v2-slider-name">
            <BodyPartIcon part={def.key} />
            {def.label}
            {active && <span className="v2-dot" />}
            {detected && (
              <button
                type="button"
                className={`v2-mask-btn${isEditing ? " on" : ""}${wasEdited ? " edited" : ""}${def.key === "height" ? " keep" : ""}`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setEditingZone((cur) => (cur === def.key ? null : def.key));
                }}
                title={def.key === "height" ? "Pick the part of the picture that gets shorter or taller" : `Edit ${def.label} mask box directly on the photo`}
              >
                {isEditing ? "Done" : def.key === "height" ? "Zone" : "Mask"}
              </button>
            )}
          </span>
          <span className="v2-slider-val">
            <span>{val > 0 ? `+${val}` : val}</span>
            {active && (
              <button
                type="button"
                className="v2-reset-one"
                onClick={() => {
                  const next = cloneRecipe(recipeRef.current);
                  next.body[def.key] = 0;
                  commitChange(next);
                }}
                title={`Reset ${def.label}`}
              >
                ↺
              </button>
            )}
          </span>
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={val}
          style={sliderFill(val)}
          disabled={!detected}
          onPointerDown={beginLiveEdit}
          onPointerUp={endLiveEdit}
          onBlur={endLiveEdit}
          onChange={(e) => {
            const v = Number(e.target.value);
            setRecipe((prev) => ({ ...prev, body: { ...prev.body, [def.key]: v } }));
          }}
        />
        <div className="v2-ends">
          <span>{def.left}</span>
          <span>{def.right}</span>
        </div>
      </div>
    );
  };

  const panel = !ready && error ? (
    <div className="v2-panel" data-retouch-panel="">
      <div className="v2-lock-card">
        <div className="v2-lock-title">
          <b>Could not open picture</b>
          <small>{error}</small>
        </div>
        <div className="v2-action-row" style={{ marginTop: 4 }}>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Retry
          </button>
        </div>
      </div>
    </div>
  ) : (
    <div className="v2-panel" data-retouch-panel="">
      {scaledNote && (
        <div className="v2-lock-card">
          <small>{scaledNote}</small>
        </div>
      )}
      {/* 4 crystal-clear tabs: Body · Mesh · Skin · Steps */}
      <div className="v2-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "body"} className={tab === "body" ? "on" : ""} onClick={() => setTab("body")}>
          Body {bodyDirty && <span className="v2-dot" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "mesh"} className={tab === "mesh" ? "on" : ""} onClick={() => setTab("mesh")}>
          Mesh {meshDirty && <span className="v2-dot" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "skin"} className={tab === "skin" ? "on" : ""} onClick={() => setTab("skin")}>
          Skin {skinDirty && <span className="v2-dot" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "steps"} className={tab === "steps" ? "on" : ""} onClick={() => setTab("steps")}>
          Steps{history.steps.length > 1 ? ` ${history.steps.length - 1}` : ""}
        </button>
      </div>

      {/* Shared Background Lock control on Body & Mesh */}
      {(tab === "body" || tab === "mesh") && lockCard}

      {/* BODY TAB — all key proportion sliders visible at once, zero presets */}
      {tab === "body" && (
        <div className="v2-scroll">
          {BODY_SLIDERS.map(renderBodySlider)}

          <div className="v2-action-row">
            <button
              type="button"
              onClick={() => {
                if (editingZone === "all" || showZones) {
                  setEditingZone(null);
                  setShowZones(false);
                } else {
                  setEditingZone("all");
                  setShowZones(true);
                }
              }}
              disabled={!analysis?.hasPose}
            >
              {editingZone === "all" || showZones ? "Done editing masks" : "Edit all masks"}
            </button>
            {hasZoneEdits ? (
              <button type="button" onClick={() => setEditedZones({})} title="Restore auto-detected mask positions">
                Reset masks
              </button>
            ) : (
              <button
                type="button"
                disabled={!bodyDirty}
                onClick={() => {
                  const next = cloneRecipe(recipeRef.current);
                  next.body = { ...EMPTY_BODY };
                  commitChange(next);
                }}
              >
                Reset body
              </button>
            )}
          </div>
        </div>
      )}

      {/* MESH TAB — Grid Cage · Free Pins · Push Brush */}
      {tab === "mesh" && (
        <div className="v2-scroll">
          <div className="v2-mode-grid">
            <button type="button" className={`v2-mode-btn${meshMode === "grid" ? " on" : ""}`} onClick={() => setMeshMode("grid")}>
              <b>Grid</b>
              <small>Mesh box</small>
            </button>
            <button type="button" className={`v2-mode-btn${meshMode === "pins" ? " on" : ""}`} onClick={() => setMeshMode("pins")}>
              <b>Pins</b>
              <small>Drag & lock</small>
            </button>
            <button type="button" className={`v2-mode-btn${meshMode === "push" ? " on" : ""}`} onClick={() => setMeshMode("push")}>
              <b>Push</b>
              <small>Brush</small>
            </button>
          </div>

          {meshMode === "grid" && (
            <>
              <p className="v2-help">Pull a dot to shape her. Drag on the photo for a box of your own.</p>
              <div className="v2-chip-row">
                {(
                  [
                    ["head", "Head"],
                    ["breasts", "Breasts"],
                    ["waist", "Waist"],
                    ["buttHips", "Butt / Hips"],
                    ["thighs", "Thighs"],
                  ] as const
                ).map(([zone, lbl]) => (
                  <button key={zone} type="button" className={`v2-chip${waitingCage === zone ? " on" : ""}`} aria-busy={waitingCage === zone} onClick={() => askCage(zone)}>
                    + {lbl}
                  </button>
                ))}
              </div>
              {recipe.cages.length > 0 && (
                <>
                  <span className="v2-sec-label">Active grids ({recipe.cages.length})</span>
                  <div className="v2-chip-row">
                    {recipe.cages.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="v2-chip"
                        title="Remove this mesh grid"
                        onClick={() => {
                          const next = cloneRecipe(recipeRef.current);
                          next.cages = next.cages.filter((x) => x.id !== c.id);
                          commitChange(next);
                        }}
                      >
                        {c.label} ×
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {meshMode === "pins" && (
            <>
              <p className="v2-help">
                Click & drag to place a blue <b>Move pin</b>. Drop yellow <b>Lock pins</b> to anchor areas you don&apos;t want moving. Double-click any pin to remove it.
              </p>
              <div className="v2-chip-row">
                <button type="button" className={`v2-chip${!pinPlaceLocked ? " on" : ""}`} onClick={() => setPinPlaceLocked(false)}>
                  Move pin
                </button>
                <button type="button" className={`v2-chip${pinPlaceLocked ? " on" : ""}`} onClick={() => setPinPlaceLocked(true)}>
                  Lock pin (anchor)
                </button>
              </div>
              {recipe.pins.length > 0 && (
                <span className="v2-sec-label">
                  {recipe.pins.filter((p) => !p.locked).length} move · {recipe.pins.filter((p) => p.locked).length} locked
                </span>
              )}
            </>
          )}

          {meshMode === "push" && (
            <>
              <p className="v2-help">Drag directly on the photo to nudge contours. With Lock background ON, nearby walls and objects stay untouched.</p>
              <div className="v2-chip-row">
                {(
                  [
                    ["push", "Push"],
                    ["bloat", "Expand"],
                    ["shrink", "Shrink"],
                    ["restore", "Erase"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button key={k} type="button" className={`v2-chip${pushTool === k ? " on" : ""}`} onClick={() => setPushTool(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="v2-slider">
                <div className="v2-slider-head">
                  <span className="v2-slider-name">Brush size</span>
                  <span className="v2-slider-val">
                    <span>{brushSize}</span>
                  </span>
                </div>
                <input type="range" min={5} max={40} value={brushSize} style={sliderFill(brushSize, 5, 40)} onChange={(e) => setBrushSize(Number(e.target.value))} />
              </div>
              <div className="v2-slider">
                <div className="v2-slider-head">
                  <span className="v2-slider-name">Strength</span>
                  <span className="v2-slider-val">
                    <span>{brushStrength}%</span>
                  </span>
                </div>
                <input type="range" min={10} max={100} value={brushStrength} style={sliderFill(brushStrength, 10, 100)} onChange={(e) => setBrushStrength(Number(e.target.value))} />
              </div>
            </>
          )}

          <div className="v2-action-row">
            <button type="button" onClick={() => setShowMeshLines((v) => !v)}>
              {showMeshLines ? "Hide mesh lines" : "Show mesh lines"}
            </button>
            <button
              type="button"
              className="danger"
              disabled={!meshDirty && recipe.cages.length === 0 && recipe.pins.length === 0}
              onClick={() => {
                const next = cloneRecipe(recipeRef.current);
                next.cages = [];
                next.pins = [];
                next.strokes = [];
                commitChange(next);
              }}
            >
              Clear mesh
            </button>
          </div>
        </div>
      )}

      {/* SKIN TAB — Pale/Tan pigment, Undertone, Smooth, Glow, Spot Heal (zero presets) */}
      {tab === "skin" && (
        <div className="v2-scroll">
          <div className={`v2-slider${recipe.skin.tone !== 0 ? " active" : ""}${!analysis ? " dim" : ""}`}>
            <div className="v2-slider-head">
              <span className="v2-slider-name">
                Skin tone (Pale / Tan)
                {recipe.skin.tone !== 0 && <span className="v2-dot" />}
              </span>
              <span className="v2-slider-val">
                <span>{recipe.skin.tone > 0 ? `+${recipe.skin.tone}` : recipe.skin.tone}</span>
                {recipe.skin.tone !== 0 && (
                  <button
                    type="button"
                    className="v2-reset-one"
                    onClick={() => {
                      const next = cloneRecipe(recipeRef.current);
                      next.skin.tone = 0;
                      commitChange(next);
                    }}
                    title="Reset Skin tone"
                  >
                    ↺
                  </button>
                )}
              </span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={recipe.skin.tone}
              style={sliderFill(recipe.skin.tone)}
              disabled={!analysis}
              onPointerDown={beginLiveEdit}
              onPointerUp={endLiveEdit}
              onBlur={endLiveEdit}
              onChange={(e) => setRecipe((prev) => ({ ...prev, skin: { ...prev.skin, tone: Number(e.target.value) } }))}
            />
            <div className="v2-ends">
              <span>Paler</span>
              <span>Tanner</span>
            </div>
          </div>

          <div className={`v2-slider${recipe.skin.warmth !== 0 ? " active" : ""}${!analysis ? " dim" : ""}`}>
            <div className="v2-slider-head">
              <span className="v2-slider-name">
                Undertone
                {recipe.skin.warmth !== 0 && <span className="v2-dot" />}
              </span>
              <span className="v2-slider-val">
                <span>{recipe.skin.warmth > 0 ? `+${recipe.skin.warmth}` : recipe.skin.warmth}</span>
                {recipe.skin.warmth !== 0 && (
                  <button
                    type="button"
                    className="v2-reset-one"
                    onClick={() => {
                      const next = cloneRecipe(recipeRef.current);
                      next.skin.warmth = 0;
                      commitChange(next);
                    }}
                    title="Reset Undertone"
                  >
                    ↺
                  </button>
                )}
              </span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={recipe.skin.warmth}
              style={sliderFill(recipe.skin.warmth)}
              disabled={!analysis}
              onPointerDown={beginLiveEdit}
              onPointerUp={endLiveEdit}
              onBlur={endLiveEdit}
              onChange={(e) => setRecipe((prev) => ({ ...prev, skin: { ...prev.skin, warmth: Number(e.target.value) } }))}
            />
            <div className="v2-ends">
              <span>Cool / Rosy</span>
              <span>Golden</span>
            </div>
          </div>

          <div className={`v2-slider${recipe.skin.smooth > 0 ? " active" : ""}${!analysis ? " dim" : ""}`}>
            <div className="v2-slider-head">
              <span className="v2-slider-name">Smooth skin</span>
              <span className="v2-slider-val">
                <span>{recipe.skin.smooth}</span>
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={recipe.skin.smooth}
              style={sliderFill(recipe.skin.smooth, 0)}
              disabled={!analysis}
              onPointerDown={beginLiveEdit}
              onPointerUp={endLiveEdit}
              onChange={(e) => setRecipe((prev) => ({ ...prev, skin: { ...prev.skin, smooth: Number(e.target.value) } }))}
            />
            <div className="v2-ends">
              <span>Off</span>
              <span>Soft (keeps eyes & hair sharp)</span>
            </div>
          </div>

          <div className={`v2-slider${recipe.skin.glow > 0 ? " active" : ""}${!analysis ? " dim" : ""}`}>
            <div className="v2-slider-head">
              <span className="v2-slider-name">Skin glow</span>
              <span className="v2-slider-val">
                <span>{recipe.skin.glow}</span>
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={recipe.skin.glow}
              style={sliderFill(recipe.skin.glow, 0)}
              disabled={!analysis}
              onPointerDown={beginLiveEdit}
              onPointerUp={endLiveEdit}
              onChange={(e) => setRecipe((prev) => ({ ...prev, skin: { ...prev.skin, glow: Number(e.target.value) } }))}
            />
          </div>

          <span className="v2-sec-label">Blemish removal</span>
          <div className="v2-chip-row">
            <button type="button" className={`v2-chip${healActive ? " on" : ""}`} onClick={() => setHealActive((v) => !v)}>
              {healActive ? "Spot heal: ON (click blemishes)" : "Turn on Spot heal"}
            </button>
          </div>
          {recipe.heals.length > 0 && (
            <span className="v2-sec-label">{recipe.heals.length} healed spot(s)</span>
          )}

          <div className="v2-action-row">
            <button
              type="button"
              disabled={!skinDirty}
              onClick={() => {
                const next = cloneRecipe(recipeRef.current);
                next.skin = { ...EMPTY_SKIN };
                next.heals = [];
                commitChange(next);
              }}
            >
              Reset skin
            </button>
          </div>
        </div>
      )}

      {/* STEPS TAB — interactive edit history timeline with step-by-step visual overlays & playback */}
      {tab === "steps" && (
        <div className="v2-scroll">
          <div className="v2-steps-bar">
            <button
              type="button"
              disabled={history.idx <= 0}
              onClick={() => {
                setPlayingSteps(false);
                jumpToStep(history.idx - 1);
              }}
            >
              ◀ Prev
            </button>
            <button
              type="button"
              className={playingSteps ? "on" : ""}
              disabled={history.steps.length <= 1}
              onClick={() => {
                if (playingSteps) {
                  setPlayingSteps(false);
                } else {
                  jumpToStep(0);
                  setPlayingSteps(true);
                }
              }}
            >
              {playingSteps ? "■ Stop" : "▶ Play"}
            </button>
            <button
              type="button"
              disabled={history.idx >= history.steps.length - 1}
              onClick={() => {
                setPlayingSteps(false);
                jumpToStep(history.idx + 1);
              }}
            >
              Next ▶
            </button>
          </div>

          <div className="v2-action-row" style={{ marginTop: 0 }}>
            <button type="button" onClick={() => setShowStepOverlay((v) => !v)}>
              {showStepOverlay ? "Hide step overlay" : "Show step overlay"}
            </button>
          </div>

          <p className="v2-help">
            Click any step to preview the photo at that moment. Hover or select a step to see its exact zone or mesh arrows right on the photo.
          </p>

          <div className="v2-step-list">
            {history.steps.map((st, i) => {
              const isCur = i === history.idx;
              const isFuture = i > history.idx;
              return (
                <button
                  key={st.id}
                  type="button"
                  className={`v2-step-item${isCur ? " cur" : ""}${isFuture ? " future" : ""}`}
                  onClick={() => {
                    setPlayingSteps(false);
                    jumpToStep(i);
                  }}
                  onPointerEnter={() => setHoveredStepIdx(i)}
                  onPointerLeave={() => setHoveredStepIdx((cur) => (cur === i ? null : cur))}
                >
                  <span className="v2-step-num">{i}</span>
                  <span className="v2-step-meta">
                    <span className="v2-step-title">
                      <span>{st.label}</span>
                      <span className={`v2-step-tag ${st.kind}`}>{st.kind === "original" ? "base" : st.kind}</span>
                    </span>
                    {st.detail && <span className="v2-step-detail">{st.detail}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  if (!opts) return null;
  return {
    stage,
    panel,
    ready,
    dirty: isRecipeDirty(recipe),
    busy,
    error,
    compare: ready ? { on: compareOn, set: setCompareOn } : null,
    undo: ready && history.idx > 0 && !busy ? undo : null,
    redo: ready && history.idx < history.steps.length - 1 && !busy ? redo : null,
    reset: resetAll,
    save,
    download,
    // the recipe as it stands (+ the zones the user moved): the local editor's `--settings` file
    settings: () => ({ ...cloneRecipe(recipeRef.current), zones: editedZonesRef.current }),
  };
};
