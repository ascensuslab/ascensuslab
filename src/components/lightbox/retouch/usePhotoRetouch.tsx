"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RetouchOpts, RetouchSession, UseRetouch } from "@/components/lightbox/retouch/types";
import { saveEditedMedia, type SavedEdit } from "@/lib/editedMedia";
import { analyzePhotoSubject } from "./v2/detectSubject";
import { buildTwoLayers, type TwoLayerTextures } from "./v2/cleanPlate";
import { buildAiCleanPlate } from "./v2/aiInpaint";
import { V2GLCompositor } from "./v2/glCompositor";
import { buildDisplacementField } from "./v2/warpEngine";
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
  extra?: boolean;
};

const BODY_SLIDERS: SliderDef[] = [
  { key: "head", label: "Head", left: "Smaller", right: "Bigger" },
  { key: "shoulders", label: "Shoulders", left: "Narrower", right: "Broader" },
  { key: "breasts", label: "Breasts", left: "Smaller", right: "Bigger" },
  { key: "waist", label: "Waist", left: "Slimmer", right: "Wider" },
  { key: "buttHips", label: "Butt / Hips", left: "Smaller", right: "Fuller" },
  { key: "arms", label: "Arms", left: "Slimmer", right: "Fuller" },
  { key: "thighs", label: "Thighs", left: "Slimmer", right: "Fuller" },
  { key: "legs", label: "Legs", left: "Shorter", right: "Longer" },
  { key: "neck", label: "Neck", left: "Shorter", right: "Longer", extra: true },
];

function cloneRecipe(r: V2Recipe): V2Recipe {
  return {
    lockBackground: r.lockBackground,
    bgLockStrength: r.bgLockStrength,
    body: { ...r.body },
    skin: { ...r.skin },
    heals: r.heals.map((h) => ({ ...h })),
    cages: r.cages.map((c) => ({ ...c, offsets: c.offsets.map(([dx, dy]) => [dx, dy]) })),
    pins: r.pins.map((p) => ({ ...p })),
    strokes: r.strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => [x, y]) })),
  };
}

function makeCage(label: string, x0: number, y0: number, x1: number, y1: number, cols = 4, rows = 4): MeshCage {
  const cx0 = Math.max(0.02, Math.min(0.88, Math.min(x0, x1)));
  const cy0 = Math.max(0.02, Math.min(0.88, Math.min(y0, y1)));
  const cx1 = Math.max(cx0 + 0.1, Math.min(0.98, Math.max(x0, x1)));
  const cy1 = Math.max(cy0 + 0.1, Math.min(0.98, Math.max(y0, y1)));
  const count = (cols + 1) * (rows + 1);
  return {
    id: `cage-${Math.random().toString(36).slice(2, 8)}`,
    label,
    x0: cx0,
    y0: cy0,
    x1: cx1,
    y1: cy1,
    cols,
    rows,
    offsets: Array.from({ length: count }, () => [0, 0] as [number, number]),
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
      detail: `${added.cols}×${added.rows} Set-of-Mark mesh cage`,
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
  const [showMoreParts, setShowMoreParts] = useState(false);
  const [showZones, setShowZones] = useState(false);
  const [activeZone, setActiveZone] = useState<keyof BodyValues | null>(null);
  const [healActive, setHealActive] = useState(false);
  const [compareOn, setCompareOn] = useState(false);
  const [inspectMode, setInspectMode] = useState<0 | 1 | 2>(0); // 0=edit, 1=mask, 2=clean bg
  const [aiBgStatus, setAiBgStatus] = useState<"idle" | "running" | "ready" | "error">("idle");
  const [aiBgInfo, setAiBgInfo] = useState<string | null>(null);
  const [useAiBg, setUseAiBg] = useState(true);
  const [bgVersion, setBgVersion] = useState(0);
  const aiBgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aiBgStartedRef = useRef(false);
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
  const useAiBgRef = useRef(useAiBg);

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
    if (!dragStartRecipe.current) dragStartRecipe.current = cloneRecipe(recipeRef.current);
  }, []);

  const endLiveEdit = useCallback(() => {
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
    setAnalyzeErr(null);
    setBusy(null);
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

  // Load image + run MediaPipe subject detection + build two-layer clean plate
  useEffect(() => {
    if (!src) return;
    let gone = false;
    imgRef.current = null;
    layersRef.current = null;
    aiBgCanvasRef.current = null;
    aiBgStartedRef.current = false;

    (async () => {
      try {
        await Promise.resolve();
        if (gone) return;
        setError(null);
        setAnalyzeErr(null);
        setScaledNote(null);
        const res = await fetch(`${src}${src.includes("?") ? "&" : "?"}cors=${Date.now()}`, {
          mode: "cors",
          credentials: "omit",
          cache: "reload",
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
        // Heavy MI-GAN AI clean plate (28 MB) is loaded lazily only once the user actually warps with Lock BG ON.
        setAnalyzing(true);
        try {
          const det = await analyzePhotoSubject(img);
          if (gone) return;
          const layers = buildTwoLayers(img, det.alpha, det.skin, det.maskW, det.maskH);
          if (gone) return;
          layersRef.current = layers;
          compRef.current?.uploadLayers(layers);
          setAnalysis(det);
          setAnalyzing(false);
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
    };
  }, [src, attempt]);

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
    return { w: Math.round(w), h: Math.round(h) };
  }, [boxSize, imgSize]);

  // Lazily upgrade the clean plate with MI-GAN ONNX (from our own R2 bucket) ONLY once the user actually
  // warps the body/mesh with Lock background ON, or explicitly opens the BG plate preview.
  const hasWarp =
    Object.values(recipe.body).some((v) => v !== 0) ||
    recipe.cages.some((c) => c.offsets.some(([dx, dy]) => Math.hypot(dx, dy) > 1e-4)) ||
    recipe.pins.some((p) => !p.locked && Math.hypot(p.tx - p.x, p.ty - p.y) > 1e-4) ||
    recipe.strokes.length > 0;
  const needAiBg = Boolean(analysis && ((recipe.lockBackground && hasWarp) || inspectMode === 2));

  useEffect(() => {
    if (!needAiBg || aiBgStartedRef.current) return;
    const img = imgRef.current;
    const det = analysis;
    if (!img || !det || !layersRef.current) return;
    aiBgStartedRef.current = true;
    let gone = false;
    (async () => {
      await Promise.resolve();
      if (gone) return;
      setAiBgStatus("running");
      try {
        const aiRes = await buildAiCleanPlate(img, det.alpha, det.maskW, det.maskH);
        if (gone) return;
        aiBgCanvasRef.current = aiRes.canvas;
        setAiBgStatus("ready");
        setAiBgInfo(`AI BG (${aiRes.backend.toUpperCase()} · ${aiRes.ms}ms)`);
        if (useAiBgRef.current) {
          compRef.current?.uploadBgClean(aiRes.canvas);
          setBgVersion((v) => v + 1);
        }
      } catch (e) {
        console.warn("[retouch] AI clean plate unavailable, staying on local fill:", e);
        if (!gone) {
          setAiBgStatus("error");
          setAiBgInfo("Fast BG");
        }
      }
    })();
    return () => {
      gone = true;
    };
  }, [needAiBg, analysis]);

  // Swap between MI-GAN AI clean plate and Fast math clean plate when toggled
  useEffect(() => {
    const comp = compRef.current;
    if (!comp || !layersRef.current) return;
    if (useAiBg && aiBgCanvasRef.current) {
      comp.uploadBgClean(aiBgCanvasRef.current);
      setBgVersion((v) => v + 1);
    } else {
      comp.uploadBgClean(layersRef.current.bgCleanCanvas);
      setBgVersion((v) => v + 1);
    }
  }, [useAiBg]);

  // Recompute displacement field + render WebGL2 whenever recipe, analysis, compare, or inspect changes
  useEffect(() => {
    const comp = compRef.current;
    if (!comp || !ready) return;
    const field = buildDisplacementField(recipe, analysis, imgSize.w, imgSize.h);
    comp.uploadField(field);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    comp.render(
      {
        bgLock: recipe.lockBackground ? recipe.bgLockStrength / 100 : 0,
        compare: compareOn,
        inspect: inspectMode,
        skin: recipe.skin,
        heals: recipe.heals,
      },
      Math.max(1, Math.round(displaySize.w * dpr)),
      Math.max(1, Math.round(displaySize.h * dpr)),
    );
  }, [ready, recipe, analysis, imgSize, displaySize, compareOn, inspectMode, bgVersion]);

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
      const canPanByDrag = zoom > 1 && (spaceDown || e.button === 1 || (tab !== "mesh" && !(tab === "skin" && healActive)));
      if (!canPanByDrag) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    },
    [zoom, spaceDown, tab, healActive, pan],
  );

  const onWrapPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const p = panDragRef.current;
    if (!p) return;
    setPan({ x: p.px + (e.clientX - p.x), y: p.py + (e.clientY - p.y) });
  }, []);

  const onWrapPointerUp = useCallback(() => {
    panDragRef.current = null;
  }, []);

  // Convert pointer event to normalized [0..1, 0..1] coords on the image
  const toNorm = useCallback((e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return [u, v];
  }, []);

  // Quick-drop a localized Mesh Cage over a detected body zone (or center fallback)
  const dropZoneCage = useCallback(
    (zone: "head" | "breasts" | "waist" | "buttHips") => {
      let cage: MeshCage;
      if (zone === "head" && analysis?.head) {
        const h = analysis.head;
        cage = makeCage("Head", h.cx - h.rx * 1.45, h.cy - h.ry * 1.45, h.cx + h.rx * 1.45, h.chinY + h.ry * 0.45);
      } else if (zone === "breasts" && analysis?.chest) {
        const c = analysis.chest;
        cage = makeCage("Breasts", c.cx - c.rx * 1.4, c.cy - c.ry * 1.35, c.cx + c.rx * 1.4, c.cy + c.ry * 1.35);
      } else if (zone === "waist" && analysis?.waist) {
        const w = analysis.waist;
        cage = makeCage("Waist", w.cx - w.rx * 1.55, w.cy - w.ry * 1.45, w.cx + w.rx * 1.55, w.cy + w.ry * 1.45);
      } else if (zone === "buttHips" && analysis?.hips) {
        const hp = analysis.hips;
        cage = makeCage("Butt / Hips", hp.cx - hp.rx * 1.5, hp.cy - hp.ry * 1.25, hp.cx + hp.rx * 1.5, hp.cy + hp.ry * 1.25);
      } else {
        cage = makeCage("Custom", 0.25, 0.25, 0.75, 0.75);
      }
      const next = cloneRecipe(recipeRef.current);
      next.cages.push(cage);
      commitChange(next);
      setShowMeshLines(true);
    },
    [analysis, commitChange],
  );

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
      const [u, v] = toNorm(e);
      setHoverPos([u, v]);
      const drag = activeDrag.current;
      if (!drag) return;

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
          const restX = cage.x0 + (c / cage.cols) * (cage.x1 - cage.x0);
          const restY = cage.y0 + (r / cage.rows) * (cage.y1 - cage.y0);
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
    [toNorm],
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

      if (drag.kind === "drawBox") {
        const [u, v] = toNorm(e);
        setDrawBox(null);
        if (Math.abs(u - drag.x0) > 0.05 && Math.abs(v - drag.y0) > 0.05) {
          const next = cloneRecipe(recipeRef.current);
          next.cages.push(makeCage("Region", drag.x0, drag.y0, u, v, 4, 4));
          commitChange(next);
          setShowMeshLines(true);
        }
        return;
      }

      endLiveEdit();
    },
    [toNorm, commitChange, endLiveEdit],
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
    recipeRef.current = recipe;
    useAiBgRef.current = useAiBg;
  });

  const exportBlob = useCallback(async () => {
    const comp = compRef.current;
    if (!comp) throw new Error("Renderer not ready");
    return comp.exportFullRes(
      {
        bgLock: recipeRef.current.lockBackground ? recipeRef.current.bgLockStrength / 100 : 0,
        compare: false,
        inspect: 0,
        skin: recipeRef.current.skin,
        heals: recipeRef.current.heals,
      },
      mime,
    );
  }, [mime]);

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
    if (!analysis?.hasPose) return false;
    if (k === "head") return Boolean(analysis.head);
    if (k === "breasts") return Boolean(analysis.chest);
    if (k === "waist") return Boolean(analysis.waist);
    if (k === "buttHips") return Boolean(analysis.hips);
    if (k === "thighs") return Boolean(analysis.thighs.left || analysis.thighs.right);
    if (k === "legs") return Boolean(analysis.legsBand);
    if (k === "arms") return Boolean(analysis.arms.left || analysis.arms.right);
    if (k === "shoulders") return Boolean(analysis.shoulders);
    if (k === "neck") return Boolean(analysis.neckBand);
    return false;
  };

  const cursorStyle =
    zoom > 1 && (spaceDown || (tab !== "mesh" && !(tab === "skin" && healActive)))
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
          <span>Foreground mask preview</span>
        </div>
      )}
      {!compareOn && inspectMode === 2 && (
        <div className="v2-tag">
          <span className="v2-tag-dot" />
          <span>Clean background plate</span>
        </div>
      )}
      {!compareOn && inspectMode === 0 && analyzing && (
        <div className="v2-tag">
          <span className="v2-tag-dot busy" />
          <span>Detecting body & locking background…</span>
        </div>
      )}

      <div
        className="v2-canvas-wrap"
        style={{
          width: displaySize.w,
          height: displaySize.h,
          transform: zoom > 1 ? `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` : undefined,
          transformOrigin: "center center",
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
          onPointerLeave={() => setHoverPos(null)}
        >
          {/* Active Body Zone visual guide (Body tab hover/toggle OR Steps tab inspecting a Body step!) */}
          {!compareOn &&
            analysis?.hasPose &&
            (() => {
              const inspectedStep =
                tab === "steps" && showStepOverlay
                  ? history.steps[hoveredStepIdx ?? history.idx] ?? null
                  : null;
              const stepBodyZone = inspectedStep?.kind === "body" ? inspectedStep.bodyZone ?? null : null;
              const activeBodyMode = (tab === "body" && (showZones || activeZone)) || Boolean(stepBodyZone);
              if (!activeBodyMode) return null;

              const W = displaySize.w;
              const H = displaySize.h;
              const show = (k: keyof BodyValues) =>
                tab === "steps" ? stepBodyZone === k : showZones || activeZone === k;
              const els: React.ReactNode[] = [];

              if (show("head") && analysis.head) {
                const hd = analysis.head;
                const left = Math.min(hd.cx - hd.rx * 1.12, hd.hairMinX - 0.008) * W;
                const right = Math.max(hd.cx + hd.rx * 1.12, hd.hairMaxX + 0.008) * W;
                const top = Math.min(hd.cy - hd.ry * 1.18, hd.hairMinY - 0.01) * H;
                const neckEnd = Math.min(0.98, Math.max(hd.hairMaxY + 0.04, hd.chinY + hd.ry * 1.35)) * H;
                els.push(
                  <g key="z-head" style={{ pointerEvents: "none" }}>
                    {/* Rigid uniform-scale box (face + forehead + back of skull + crown) */}
                    <rect
                      x={left}
                      y={top}
                      width={Math.max(10, right - left)}
                      height={Math.max(10, hd.chinY * H - top)}
                      rx={10}
                      fill="rgba(64,156,255,0.12)"
                      stroke="#409cff"
                      strokeWidth={1.6}
                    />
                    {/* Smooth neck / trailing hair taper zone below chin */}
                    <rect
                      x={left}
                      y={hd.chinY * H}
                      width={Math.max(10, right - left)}
                      height={Math.max(6, neckEnd - hd.chinY * H)}
                      fill="rgba(64,156,255,0.05)"
                      stroke="rgba(64,156,255,0.55)"
                      strokeWidth={1.2}
                      strokeDasharray="4 4"
                    />
                    {/* Chin scale pivot */}
                    <circle cx={hd.cx * W} cy={hd.chinY * H} r={4.5} fill="#ffcc4d" stroke="#111" strokeWidth={1.4} />
                    <text
                      x={left + 6}
                      y={Math.max(14, top + 14)}
                      fill="#fff"
                      fontSize={10.5}
                      fontWeight={600}
                      style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.9))" }}
                    >
                      Head + Hair (rigid scale) · pivot at chin
                    </text>
                  </g>,
                );
              }

              if (show("breasts") && analysis.chest) {
                const ch = analysis.chest;
                els.push(
                  <g key="z-breasts" style={{ pointerEvents: "none" }}>
                    <ellipse cx={ch.leftCx * W} cy={ch.cy * H} rx={ch.rx * 0.68 * W} ry={ch.ry * 0.85 * H} fill="rgba(255,105,180,0.12)" stroke="#ff69b4" strokeWidth={1.5} strokeDasharray="4 3" />
                    <ellipse cx={ch.rightCx * W} cy={ch.cy * H} rx={ch.rx * 0.68 * W} ry={ch.ry * 0.85 * H} fill="rgba(255,105,180,0.12)" stroke="#ff69b4" strokeWidth={1.5} strokeDasharray="4 3" />
                  </g>,
                );
              }

              if (show("waist") && analysis.waist) {
                const ws = analysis.waist;
                els.push(
                  <ellipse key="z-waist" cx={ws.cx * W} cy={ws.cy * H} rx={ws.rx * 1.15 * W} ry={ws.ry * 1.25 * H} fill="rgba(48,209,88,0.12)" stroke="#30d158" strokeWidth={1.5} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />,
                );
              }

              if (show("buttHips") && analysis.hips) {
                const hp = analysis.hips;
                els.push(
                  <ellipse key="z-hips" cx={hp.cx * W} cy={hp.cy * H} rx={hp.rx * 1.25 * W} ry={hp.ry * 1.15 * H} fill="rgba(255,204,77,0.12)" stroke="#ffcc4d" strokeWidth={1.5} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />,
                );
              }

              if (show("arms")) {
                for (const [tag, arm] of [["l", analysis.arms.left], ["r", analysis.arms.right]] as const) {
                  if (!arm) continue;
                  els.push(
                    <line
                      key={`z-arm-${tag}`}
                      x1={arm.x0 * W}
                      y1={arm.y0 * H}
                      x2={arm.x1 * W}
                      y2={arm.y1 * H}
                      stroke="rgba(168,130,255,0.55)"
                      strokeWidth={Math.max(14, arm.r * 2.2 * H)}
                      strokeLinecap="round"
                      style={{ pointerEvents: "none" }}
                    />,
                  );
                }
              }

              if (show("thighs")) {
                for (const [tag, th] of [["l", analysis.thighs.left], ["r", analysis.thighs.right]] as const) {
                  if (!th) continue;
                  els.push(
                    <ellipse key={`z-th-${tag}`} cx={th.cx * W} cy={th.cy * H} rx={th.rx * 1.15 * W} ry={th.ry * H} fill="rgba(64,156,255,0.12)" stroke="#409cff" strokeWidth={1.5} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />,
                  );
                }
              }

              if (show("shoulders") && analysis.shoulders) {
                const sh = analysis.shoulders;
                els.push(
                  <g key="z-shoulders" style={{ pointerEvents: "none" }}>
                    <line x1={sh.leftX * W} y1={sh.y * H} x2={sh.rightX * W} y2={sh.y * H} stroke="#409cff" strokeWidth={3} strokeDasharray="5 4" />
                    <circle cx={sh.leftX * W} cy={sh.y * H} r={6} fill="rgba(64,156,255,0.4)" stroke="#409cff" strokeWidth={1.6} />
                    <circle cx={sh.rightX * W} cy={sh.y * H} r={6} fill="rgba(64,156,255,0.4)" stroke="#409cff" strokeWidth={1.6} />
                  </g>,
                );
              }

              if (show("legs") && analysis.legsBand) {
                const lg = analysis.legsBand;
                els.push(
                  <rect key="z-legs" x={8} y={lg.hipY * H} width={W - 16} height={Math.max(10, (lg.footY - lg.hipY) * H)} fill="rgba(48,209,88,0.08)" stroke="#30d158" strokeWidth={1.4} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />,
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
              return targetCages.map((cage) => {
                const stride = cage.cols + 1;
                const items: React.ReactNode[] = [];
                items.push(
                  <rect
                    key={`${cage.id}-box`}
                    x={cage.x0 * W}
                    y={cage.y0 * H}
                    width={(cage.x1 - cage.x0) * W}
                    height={(cage.y1 - cage.y0) * H}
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
                    const rx = (cage.x0 + (c / cage.cols) * (cage.x1 - cage.x0)) * W;
                    const ry = (cage.y0 + (r / cage.rows) * (cage.y1 - cage.y0)) * H;
                    const tx = rx + dx * W;
                    const ty = ry + dy * H;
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
                const u = cage.x0 + (c / cage.cols) * (cage.x1 - cage.x0) + dx;
                const v = cage.y0 + (r / cage.rows) * (cage.y1 - cage.y0) + dy;
                return [u * displaySize.w, v * displaySize.h];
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
              y={Math.min(drawBox.y0, drawBox.y1) * displaySize.h}
              width={Math.abs(drawBox.x1 - drawBox.x0) * displaySize.w}
              height={Math.abs(drawBox.y1 - drawBox.y0) * displaySize.h}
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
              const ry = pin.y * displaySize.h;
              const tx = (pin.locked ? pin.x : pin.tx) * displaySize.w;
              const ty = (pin.locked ? pin.y : pin.ty) * displaySize.h;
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
              cy={hoverPos[1] * displaySize.h}
              r={(brushSize / 100) * 0.45 * displaySize.h}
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
                cy={h.y * displaySize.h}
                r={h.r * displaySize.h}
                fill="rgba(48,209,88,0.12)"
                stroke="#30d158"
                strokeWidth={1.2}
                style={{ pointerEvents: "none" }}
              />
            ))}
        </svg>
      </div>
      {ready && (
        <div className="v2-zoom-bar" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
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
      )}
    </div>
  );

  // ── CLEAN PANEL JSX (Zero presets, crystal-clear labels) ──
  const statusText = analyzing
    ? "Detecting body…"
    : analyzeErr
      ? `Detection failed: ${analyzeErr.slice(0, 48)}`
      : analysis?.hasPose
        ? `Ready · ${analysis.view === "closeup" ? "close-up" : `${analysis.view} view`}`
        : "No body detected — use Mesh";

  const lockCard = (
    <div className="v2-lock-card">
      <div className="v2-lock-row">
        <div className="v2-lock-title">
          <b>Lock background</b>
          <small>Warps only the person so walls & objects stay straight</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={recipe.lockBackground}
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
      <div className="v2-view-row">
        <span className="v2-status-pill" title={aiBgInfo ?? statusText}>
          <span className={`v2-tag-dot${analyzing || aiBgStatus === "running" ? " busy" : ""}`} />
          {aiBgStatus === "running"
            ? "Building AI background…"
            : aiBgStatus === "ready" && useAiBg
              ? aiBgInfo ?? statusText
              : statusText}
        </span>
        <div className="v2-mini-seg" title="Inspect background separation">
          <button type="button" className={inspectMode === 0 ? "on" : ""} onClick={() => setInspectMode(0)}>
            Edit
          </button>
          <button type="button" className={inspectMode === 1 ? "on" : ""} onClick={() => setInspectMode(1)} disabled={!analysis}>
            Mask
          </button>
          <button type="button" className={inspectMode === 2 ? "on" : ""} onClick={() => setInspectMode(2)} disabled={!analysis}>
            BG
          </button>
        </div>
      </div>
      {aiBgStatus === "ready" && (
        <div className="v2-view-row">
          <span className="v2-status-pill">Clean plate fill</span>
          <div className="v2-mini-seg" title="Compare Fast math fill vs AI (MI-GAN) inpainting">
            <button type="button" className={!useAiBg ? "on" : ""} onClick={() => setUseAiBg(false)}>
              Fast
            </button>
            <button type="button" className={useAiBg ? "on" : ""} onClick={() => setUseAiBg(true)}>
              AI (MI-GAN)
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const renderBodySlider = (def: SliderDef) => {
    const val = recipe.body[def.key];
    const detected = isZoneDetected(def.key);
    const active = val !== 0;
    return (
      <div
        key={def.key}
        className={`v2-slider${active ? " active" : ""}${!detected ? " dim" : ""}`}
        onPointerEnter={() => detected && setActiveZone(def.key)}
        onPointerLeave={() => setActiveZone((z) => (z === def.key ? null : z))}
      >
        <div className="v2-slider-head">
          <span className="v2-slider-name">
            {def.label}
            {active && <span className="v2-dot" />}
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
          {BODY_SLIDERS.filter((s) => !s.extra).map(renderBodySlider)}

          <button type="button" className="v2-disclosure" onClick={() => setShowMoreParts((v) => !v)}>
            <span>More parts (Neck)</span>
            <span>{showMoreParts ? "▾" : "▸"}</span>
          </button>
          {showMoreParts && BODY_SLIDERS.filter((s) => s.extra).map(renderBodySlider)}

          <div className="v2-action-row">
            <button type="button" onClick={() => setShowZones((v) => !v)} disabled={!analysis?.hasPose}>
              {showZones ? "Hide zone outlines" : "Show zone outlines"}
            </button>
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
              <p className="v2-help">
                Drop a mesh box on any area (or drag directly on the photo to draw one), then pull the white dots to sculpt. Outer edges stay pinned.
              </p>
              <span className="v2-sec-label">Quick-drop mesh grid on:</span>
              <div className="v2-chip-row">
                <button type="button" className="v2-chip" onClick={() => dropZoneCage("head")}>
                  + Head
                </button>
                <button type="button" className="v2-chip" onClick={() => dropZoneCage("breasts")}>
                  + Breasts
                </button>
                <button type="button" className="v2-chip" onClick={() => dropZoneCage("waist")}>
                  + Waist
                </button>
                <button type="button" className="v2-chip" onClick={() => dropZoneCage("buttHips")}>
                  + Butt / Hips
                </button>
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
                <input type="range" min={5} max={40} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} />
              </div>
              <div className="v2-slider">
                <div className="v2-slider-head">
                  <span className="v2-slider-name">Strength</span>
                  <span className="v2-slider-val">
                    <span>{brushStrength}%</span>
                  </span>
                </div>
                <input type="range" min={10} max={100} value={brushStrength} onChange={(e) => setBrushStrength(Number(e.target.value))} />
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
  };
};
