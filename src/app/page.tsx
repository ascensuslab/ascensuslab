"use client";

// The full bench UI (mode tabs, sampler backends, dual pass, sigma chart, grid
// builder, LoRA chain) ported onto the RunPod + R2 transport. Deltas vs the
// bench: option lists are static (no live ComfyUI), uploads stage to R2 and the
// worker pulls them by URL, and jobs poll RunPod jobRefs instead of prompt_ids.

import { useEffect, useRef, useState } from "react";
import SigmaChart from "@/components/SigmaChart";
import StudioHeader from "@/components/StudioHeader";
import { useCredits } from "@/lib/useCredits";
import { createClient } from "@/lib/supabase/client";
import { takePromptHandoff } from "@/lib/handoff";
import { TURBO_FROZEN } from "@/lib/frozen";
import {
  LORAS,
  KSAMPLER_SAMPLERS,
  KSAMPLER_SCHEDULERS,
  CLOWN_SAMPLERS,
  CLOWN_SCHEDULERS,
  DEFAULTS,
} from "@/lib/options";

type JobState = "submitting" | "queued" | "generating" | "done" | "error";

type LoraRow = { id: string; name: string; strength: number };

// kind "upload": value = R2 URL once staging finishes (empty while uploading).
// kind "url":    value = the pasted/dropped link.
// Either way the worker loads it by URL; kind only drives the little status tag.
type SourceImage = {
  kind: "upload" | "url";
  value: string;
  previewUrl: string;
  w: number;
  h: number;
};

// Read natural dimensions of an image src (works cross-origin; no CORS needed).
const loadDims = (src: string) =>
  new Promise<{ w: number; h: number }>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve({ w: el.naturalWidth, h: el.naturalHeight });
    el.onerror = () => reject(new Error("could not read image"));
    el.src = src;
  });

const MAX_LORAS = 10;

const prettyLora = (name: string) =>
  name.replace(/^.*\//, "").replace(/\.safetensors$/i, "");

// Test preset — matched against the baked LoRA list by base name.
// (Production will have its own named presets/defaults; this is just for iterating.)
const TEST_STACK = [
  { match: "realism", strength: 0.7 },
  { match: "bypass", strength: 1 },
  { match: "NSFW", strength: 0.5 },
  { match: "hina_aoki", strength: 1 },
];

const MAX_MP = 16;

// Ratios written portrait-form (w ≤ h); orientation toggle swaps them.
const RATIOS = [
  { label: "1:1", w: 1, h: 1 },
  { label: "3:4", w: 3, h: 4 },
  { label: "2:3", w: 2, h: 3 },
  { label: "4:5", w: 4, h: 5 },
  { label: "9:16", w: 9, h: 16 },
];

const round8 = (n: number) => Math.max(8, Math.round(n / 8) * 8);

// From target megapixels + ratio + orientation → width/height (multiples of 8).
function computeDims(
  mp: number,
  ratio: { w: number; h: number },
  portrait: boolean,
) {
  const [rw, rh] = portrait ? [ratio.w, ratio.h] : [ratio.h, ratio.w];
  const area = mp * 1_000_000;
  const r = rw / rh;
  return {
    width: round8(Math.sqrt(area * r)),
    height: round8(Math.sqrt(area / r)),
  };
}

// ---- grid builder — the browser only PREVIEWS (using the node's math); the
// worker stitches the real grid at generation via GridStitchAdvanced. ----
type GridCell = {
  url: string; // preview (object URL for files, or the link itself)
  w: number;
  h: number;
  kind: "file" | "url";
  src: string; // worker source: the staged R2 URL (file) or the link (url)
  uploading?: boolean;
};
type GridRect = {
  cell: GridCell | null;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
};
type GridLayout = { width: number; height: number; rects: GridRect[] };

const GRID_MAX = 4;

const GRID_RATIOS = [
  "1:1",
  "3:4",
  "4:3",
  "2:3",
  "3:2",
  "4:5",
  "9:16",
  "16:9",
].map((label) => {
  const [w, h] = label.split(":").map(Number);
  return { label, aspect: w / h };
});

// cell + overall grid pixel dims from target MP, grid shape, cell aspect.
function gridGeometry(mp: number, cols: number, rows: number, cellAspect: number) {
  const total = mp * 1_000_000;
  const cellH = round8(Math.sqrt(total / (cols * rows * cellAspect)));
  const cellW = round8(cellH * cellAspect);
  return { cellW, cellH, width: cellW * cols, height: cellH * rows };
}

// draw an image center-cropped to fill a dest rect (object-fit: cover).
function drawCover(
  ctx: CanvasRenderingContext2D,
  im: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const ir = im.naturalWidth / im.naturalHeight;
  const dr = dw / dh;
  let sw: number, sh: number, sx: number, sy: number;
  if (ir > dr) {
    sh = im.naturalHeight;
    sw = sh * dr;
    sx = (im.naturalWidth - sw) / 2;
    sy = 0;
  } else {
    sw = im.naturalWidth;
    sh = sw / dr;
    sx = 0;
    sy = (im.naturalHeight - sh) / 2;
  }
  ctx.drawImage(im, sx, sy, sw, sh, dx, dy, dw, dh);
}

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("image load failed"));
    el.src = src;
  });

type Job = {
  id: string; // React key: the DB row id once known, else a local uuid
  dbId?: string; // generations.id
  jobRef?: string; // RunPod "{endpoint}:{jobId}"
  seed: number;
  prompt: string;
  width: number;
  height: number;
  status: JobState;
  images?: string[];
  error?: string;
  startedAt: number;
};

// A generations row (hydration / Realtime payload) → the UI's Job shape.
type GenRow = {
  id: string;
  provider_job_id: string | null;
  status: string;
  prompt: string | null;
  params: {
    seed?: number;
    width?: number;
    height?: number;
  } | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
};

function rowToJob(row: GenRow): Job {
  return {
    id: row.id,
    dbId: row.id,
    jobRef: row.provider_job_id ?? undefined,
    seed: row.params?.seed ?? 0,
    prompt: row.prompt ?? "",
    width: row.params?.width ?? 1024,
    height: row.params?.height ?? 1024,
    status:
      row.status === "completed"
        ? "done"
        : row.status === "failed"
          ? "error"
          : "generating",
    images: row.image_urls ?? undefined,
    error: row.error ?? undefined,
    startedAt: new Date(row.created_at).getTime(),
  };
}

const STATUS_RANK: Record<JobState, number> = {
  submitting: 0,
  queued: 1,
  generating: 2,
  done: 3,
  error: 3,
};

// INVARIANT: one generation = exactly one card. An optimistic submit card and
// its DB counterpart (Realtime INSERT, hydration, reconcile refetch) can race
// in any order — the DB insert precedes the /api/generate response, so
// Realtime regularly wins. Collapse cards sharing a dbId into one: the
// further-along status wins, missing fields fill in from the other, and the
// first-rendered card keeps its React key so nothing remounts.
function dedupeJobs(list: Job[]): Job[] {
  const byDb = new Map<string, number>();
  const out: Job[] = [];
  for (const j of list) {
    const at = j.dbId ? byDb.get(j.dbId) : undefined;
    if (at === undefined) {
      if (j.dbId) byDb.set(j.dbId, out.length);
      out.push(j);
      continue;
    }
    const cur = out[at];
    const adv = STATUS_RANK[j.status] >= STATUS_RANK[cur.status] ? j : cur;
    const other = adv === j ? cur : j;
    out[at] = {
      ...other,
      ...adv,
      id: cur.id,
      jobRef: adv.jobRef ?? other.jobRef,
      images: adv.images ?? other.images,
      error: adv.error ?? other.error,
      seed: adv.seed || other.seed,
      prompt: adv.prompt || other.prompt,
    };
  }
  return out;
}

// Merge DB rows into the job list: update matching jobs in place (by dbId, or
// by jobRef for optimistic entries whose insert we haven't heard back for),
// prepend rows we've never seen, then collapse any duplicates.
function mergeRows(prev: Job[], rows: GenRow[]): Job[] {
  let next = prev;
  const fresh: Job[] = [];
  for (const row of rows) {
    const incoming = rowToJob(row);
    const at = next.findIndex(
      (j) => j.dbId === row.id || (!!j.jobRef && j.jobRef === row.provider_job_id),
    );
    if (at >= 0) {
      next = next.slice();
      next[at] = { ...next[at], ...incoming, id: next[at].id };
    } else {
      fresh.push(incoming);
    }
  }
  fresh.sort((a, b) => b.startedAt - a.startedAt);
  return dedupeJobs(fresh.length ? [...fresh, ...next] : next);
}

const HYDRATE_LIMIT = 40;
// Slow safety net while jobs are active: reconcile (DB↔RunPod) + refetch.
// Prod updates arrive via webhook→Realtime long before this fires; this covers
// Realtime hiccups and local dev, where RunPod can't reach a webhook.
const FALLBACK_MS = 12_000;

const SAMPLER_OPTS = {
  ksampler: { samplers: KSAMPLER_SAMPLERS, schedulers: KSAMPLER_SCHEDULERS },
  clown: { samplers: CLOWN_SAMPLERS, schedulers: CLOWN_SCHEDULERS },
};

export default function Home() {
  const [prompt, setPrompt] = useState(
    "iphone 16 pro max quality, realistic, woman, bedroom selfie",
  );
  const [negativePrompt, setNegativePrompt] = useState("");
  const [seed, setSeed] = useState(-1);
  const [steps, setSteps] = useState(12);
  const [cfg, setCfg] = useState(1);
  const [denoise, setDenoise] = useState(1);
  const [sampler, setSampler] = useState(DEFAULTS.basic.sampler);
  const [scheduler, setScheduler] = useState(DEFAULTS.basic.scheduler);
  // engine
  const [model, setModel] = useState<"turbo" | "raw">(TURBO_FROZEN ? "raw" : "turbo");
  const [samplerBackend, setSamplerBackend] = useState<"basic" | "clown" | "dual">("basic");
  // dual stage-2 + split
  const [sampler2, setSampler2] = useState(DEFAULTS.dualStage2.sampler);
  const [scheduler2, setScheduler2] = useState(DEFAULTS.dualStage2.scheduler);
  const [cfg2, setCfg2] = useState(1);
  const [stage1Steps, setStage1Steps] = useState(6);
  const [turboLoraStrength, setTurboLoraStrength] = useState(0.75);
  const [mp, setMp] = useState(1);
  const [ratioIdx, setRatioIdx] = useState(1); // 3:4
  const [portrait, setPortrait] = useState(true);

  // i2i
  const [mode, setMode] = useState<"t2i" | "i2i" | "grid">("t2i");
  const [img, setImg] = useState<SourceImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [preserveRatio, setPreserveRatio] = useState(true);
  const [urlInput, setUrlInput] = useState("");
  const [dragging, setDragging] = useState(false);

  // grid builder
  const [gridRows, setGridRows] = useState(2);
  const [gridCols, setGridCols] = useState(2);
  const [gridRatioIdx, setGridRatioIdx] = useState(0); // 1:1
  const [gridCells, setGridCells] = useState<(GridCell | null)[]>(
    Array(GRID_MAX * GRID_MAX).fill(null),
  );
  const [gridDragFrom, setGridDragFrom] = useState<number | null>(null);
  const [gridMode, setGridMode] = useState<"manual" | "auto">("manual");
  // Phase J: locked cells pass through untouched. Keyed by the flat gridCells
  // index so a lock stays on its cell when rows/cols change.
  const [gridPreserve, setGridPreserve] = useState<Set<number>>(new Set());
  const previewRef = useRef<HTMLCanvasElement>(null);

  const ratio = RATIOS[ratioIdx];
  const isSquare = ratio.w === ratio.h;
  const gridCellAspect = GRID_RATIOS[gridRatioIdx].aspect;

  // Manual: uniform cells center-cropped to `cellAspect`. Auto: preserve every
  // image (ImageStitch-style — variable cells), then scale to target MP.
  function computeGridLayout(): GridLayout {
    if (gridMode === "manual") {
      const { cellW, cellH, width, height } = gridGeometry(
        mp,
        gridCols,
        gridRows,
        gridCellAspect,
      );
      const rects: GridRect[] = [];
      for (let r = 0; r < gridRows; r++)
        for (let c = 0; c < gridCols; c++)
          rects.push({
            cell: gridCells[cellIdx(r, c)],
            dx: c * cellW,
            dy: r * cellH,
            dw: cellW,
            dh: cellH,
          });
      return { width, height, rects };
    }

    // auto — per row: scale each image to the row's anchor height (first image),
    // concat; then scale each row to the first row's width; stack.
    const DEF = 512;
    const rowsData = [];
    for (let r = 0; r < gridRows; r++) {
      let anchorH = DEF;
      for (let c = 0; c < gridCols; c++) {
        const cell = gridCells[cellIdx(r, c)];
        if (cell && cell.h > 0) {
          anchorH = cell.h;
          break;
        }
      }
      const items: { cell: GridCell | null; w: number }[] = [];
      let rowW = 0;
      for (let c = 0; c < gridCols; c++) {
        const cell = gridCells[cellIdx(r, c)];
        const w = cell && cell.h > 0 ? (cell.w * anchorH) / cell.h : anchorH;
        items.push({ cell, w });
        rowW += w;
      }
      rowsData.push({ items, rowW, rowH: anchorH });
    }
    const anchorW = rowsData[0]?.rowW || DEF;
    const scaledRows = rowsData.map((rd) => {
      const scale = anchorW / (rd.rowW || anchorW);
      return { items: rd.items, scale, scaledH: rd.rowH * scale };
    });
    const naturalH = scaledRows.reduce((s, rd) => s + rd.scaledH, 0);
    const naturalW = anchorW;
    const mpScale = Math.sqrt((mp * 1_000_000) / (naturalW * naturalH || 1));
    const width = round8(naturalW * mpScale);
    const height = round8(naturalH * mpScale);
    const fx = width / naturalW;
    const fy = height / naturalH;
    const rects: GridRect[] = [];
    let y = 0;
    for (const rd of scaledRows) {
      let x = 0;
      for (const it of rd.items) {
        const dw = it.w * rd.scale * fx;
        const dh = rd.scaledH * fy;
        rects.push({ cell: it.cell, dx: x, dy: y, dw, dh });
        x += dw;
      }
      y += rd.scaledH * fy;
    }
    return { width, height, rects };
  }

  const gridLayout = mode === "grid" ? computeGridLayout() : null;

  // Grid mode derives dims from the composited grid; i2i "preserve ratio" from
  // the source; else the selected chip + orientation.
  const usingSourceRatio = mode === "i2i" && preserveRatio && !!img;
  const dims = gridLayout
    ? { width: gridLayout.width, height: gridLayout.height }
    : usingSourceRatio
      ? computeDims(mp, { w: img!.w, h: img!.h }, true)
      : computeDims(mp, ratio, isSquare ? true : portrait);
  const actualMp = ((dims.width * dims.height) / 1_000_000).toFixed(2);

  function switchMode(next: "t2i" | "i2i" | "grid") {
    setMode(next);
    // i2i / grid feed a source latent → denoise < 1; t2i wants a full denoise.
    setDenoise(next === "t2i" ? 1 : 0.85);
  }

  // active sampler/scheduler lists for the selected backend
  const activeOpts =
    samplerBackend === "clown" || samplerBackend === "dual"
      ? SAMPLER_OPTS.clown
      : SAMPLER_OPTS.ksampler;

  // Top-level: Basic vs ClownsharK. (Single/×2 is a sub-toggle under ClownsharK.)
  function switchBackend(next: "basic" | "clown") {
    setSamplerBackend(next);
    const d = DEFAULTS[next];
    setSampler(d.sampler);
    setScheduler(d.scheduler);
  }

  function switchModel(next: "turbo" | "raw") {
    if (next === "turbo" && TURBO_FROZEN) return; // endpoint removed for now
    setModel(next);
    // raw supports t2i + i2i (not grid); any sampler backend is allowed.
    if (next === "raw" && mode === "grid") switchMode("t2i");
  }

  // ---- grid cell handlers ----
  // function decl so computeGridLayout (defined earlier) can call it (hoisted).
  function cellIdx(r: number, c: number) {
    return r * GRID_MAX + c;
  }
  const cellVisible = (i: number) =>
    i % GRID_MAX < gridCols && Math.floor(i / GRID_MAX) < gridRows;
  const gridFilled = gridCells.filter((c, i) => c && cellVisible(i)).length;
  const gridUploading = gridCells.some((c, i) => c?.uploading && cellVisible(i));
  // every filled visible cell locked → nothing left to regenerate
  const gridAllLocked =
    gridFilled > 0 &&
    gridCells.every((c, i) => !c || !cellVisible(i) || gridPreserve.has(i));

  // File cell: stage to R2 on drop → store the public URL as the source.
  async function setGridCellFile(index: number, file: File) {
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const { w, h } = await loadDims(url).catch(() => ({ w: 0, h: 0 }));
    setGridCells((prev) => {
      const next = [...prev];
      next[index] = { url, w, h, kind: "file", src: "", uploading: true };
      return next;
    });
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "upload failed");
      setGridCells((prev) => {
        const next = [...prev];
        const c = next[index];
        if (c) next[index] = { ...c, src: data.url, uploading: false };
        return next;
      });
    } catch (e) {
      setImgError(e instanceof Error ? e.message : String(e));
      setGridCells((prev) => {
        const next = [...prev];
        next[index] = null;
        return next;
      });
    }
  }

  // URL cell: no upload — the worker fetches it (LoadImageFromURL_DB).
  async function setGridCellUrl(index: number, rawUrl: string) {
    const url = rawUrl.trim();
    if (!url) return;
    const { w, h } = await loadDims(url).catch(() => ({ w: 0, h: 0 }));
    setGridCells((prev) => {
      const next = [...prev];
      next[index] = { url, w, h, kind: "url", src: url };
      return next;
    });
  }

  const clearGridCell = (index: number) => {
    setGridCells((prev) => {
      const next = [...prev];
      next[index] = null;
      return next;
    });
    setGridPreserve((prev) => {
      if (!prev.has(index)) return prev;
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
  };

  const toggleGridPreserve = (index: number) =>
    setGridPreserve((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  // visible cell flat-indices in row-major order (the cells actually used)
  const visibleOrder = () => {
    const order: number[] = [];
    for (let r = 0; r < gridRows; r++)
      for (let c = 0; c < gridCols; c++) order.push(cellIdx(r, c));
    return order;
  };

  function onGridCellDrop(index: number, e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    // rearranging an existing cell → swap
    if (gridDragFrom !== null) {
      const from = gridDragFrom;
      setGridDragFrom(null);
      if (from === index) return;
      setGridCells((prev) => {
        const next = [...prev];
        [next[index], next[from]] = [next[from], next[index]];
        return next;
      });
      // locks travel with their cells
      setGridPreserve((prev) => {
        const next = new Set(prev);
        const a = next.has(from);
        const bLocked = next.has(index);
        if (a) next.delete(from);
        if (bLocked) next.delete(index);
        if (a) next.add(index);
        if (bLocked) next.add(from);
        return next;
      });
      return;
    }
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (files.length) {
      // fill from this cell forward across the visible grid
      const order = visibleOrder();
      const start = Math.max(0, order.indexOf(index));
      files.forEach((f, i) => {
        const slot = order[start + i];
        if (slot != null) setGridCellFile(slot, f);
      });
      return;
    }
    const url =
      e.dataTransfer.getData("text/uri-list") ||
      e.dataTransfer.getData("text/plain");
    if (url) setGridCellUrl(index, url);
  }

  // Live, scaled-down preview of the composited grid (the actual latent source).
  useEffect(() => {
    if (mode !== "grid") return;
    const canvas = previewRef.current;
    if (!canvas) return;
    const layout = computeGridLayout();
    const MAXW = 280;
    const MAXH = 300;
    const scale = Math.min(1, MAXW / layout.width, MAXH / layout.height);
    const pw = Math.max(1, Math.round(layout.width * scale));
    const ph = Math.max(1, Math.round(layout.height * scale));
    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, pw, ph);
    let cancelled = false;
    (async () => {
      for (const rect of layout.rects) {
        if (!rect.cell) continue;
        const im = await loadImg(rect.cell.url).catch(() => null);
        if (cancelled || !im) continue;
        drawCover(
          ctx,
          im,
          rect.dx * scale,
          rect.dy * scale,
          rect.dw * scale,
          rect.dh * scale,
        );
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, gridMode, gridRows, gridCols, gridRatioIdx, mp, gridCells]);

  async function onPickImage(file: File) {
    setImgError(null);
    const previewUrl = URL.createObjectURL(file);
    try {
      const { w, h } = await loadDims(previewUrl);
      setImg({ kind: "upload", value: "", previewUrl, w, h });

      setUploading(true);
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "upload failed");
      setImg((prev) => (prev ? { ...prev, value: data.url } : prev));
    } catch (e) {
      setImgError(e instanceof Error ? e.message : String(e));
      setImg(null);
    } finally {
      setUploading(false);
    }
  }

  // URL source: the worker fetches it (LoadImageFromURL_DB), so no upload — we
  // just read dimensions in the browser for the preview + preserve-ratio.
  async function useUrlSource(rawUrl: string) {
    const url = rawUrl.trim();
    if (!url) return;
    setImgError(null);
    setUrlInput("");
    const { w, h } = await loadDims(url).catch(() => ({ w: 0, h: 0 }));
    setImg({ kind: "url", value: url, previewUrl: url, w, h });
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      onPickImage(file);
      return;
    }
    const url =
      e.dataTransfer.getData("text/uri-list") ||
      e.dataTransfer.getData("text/plain");
    if (url) useUrlSource(url);
  }

  const [loras, setLoras] = useState<LoraRow[]>([]);
  const [customLora, setCustomLora] = useState("");
  const [customLoraStrength, setCustomLoraStrength] = useState(1);

  // i2i character-aware describe (Grok, same engine as bulk). A saved character
  // fills the LoRA + prefix + features in one pick; all three stay editable for
  // this run. Describe is free; the generation it feeds is the normal studio
  // i2i (current controls), so nothing about the workflow changes here.
  type Character = {
    id: string;
    name: string;
    hf_url: string;
    trigger: string;
    features: string;
    strength: number;
  };
  const [characters, setCharacters] = useState<Character[]>([]);
  const [selectedCharId, setSelectedCharId] = useState("");
  const [describeFeatures, setDescribeFeatures] = useState("");
  const [describePrefix, setDescribePrefix] = useState("");
  const [describing, setDescribing] = useState(false);
  const [describeError, setDescribeError] = useState<string | null>(null);
  const [savingChar, setSavingChar] = useState(false);

  const loadCharacters = async () => {
    try {
      const res = await fetch("/api/characters", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setCharacters(data.characters ?? []);
    } catch {
      // non-fatal — the picker just stays empty
    }
  };
  useEffect(() => {
    loadCharacters();
  }, []);

  function selectCharacter(id: string) {
    setSelectedCharId(id);
    const c = characters.find((x) => x.id === id);
    if (!c) return;
    // A pick fills all three inputs; each remains editable for this run.
    setCustomLora(c.hf_url);
    setCustomLoraStrength(c.strength ?? 1);
    setDescribePrefix(c.trigger ? `${c.trigger}, ` : "");
    setDescribeFeatures(c.features ?? "");
  }

  // One Grok describe → returns the final prompt (prefix + scene caption) or
  // null on failure (error surfaced). Needs the uploaded/public source URL.
  async function runDescribe(): Promise<string | null> {
    setDescribeError(null);
    if (!img?.value) {
      setDescribeError("add a source image first");
      return null;
    }
    if (!describeFeatures.trim()) {
      setDescribeError("features required — pick a character or type them");
      return null;
    }
    setDescribing(true);
    try {
      const res = await fetch("/api/i2i/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: img.value, features: describeFeatures }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "describe failed");
      return describePrefix + data.prompt;
    } catch (e) {
      setDescribeError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setDescribing(false);
    }
  }

  // Review: fill the prompt box, let the user read/edit before Generate.
  async function describeToPrompt() {
    const p = await runDescribe();
    if (p != null) setPrompt(p);
  }

  // Auto (default): describe, then submit the built prompt immediately.
  async function describeAndGenerate() {
    const p = await runDescribe();
    if (p != null) {
      setPrompt(p);
      queue(p);
    }
  }

  // Persist the current LoRA + prefix(→trigger) + features as a reusable
  // character (same table bulk uses). The server re-validates the HF URL.
  async function saveAsCharacter() {
    setDescribeError(null);
    const hfUrl = customLora.trim();
    if (!hfUrl) {
      setDescribeError("set a LoRA URL before saving a character");
      return;
    }
    if (!describeFeatures.trim()) {
      setDescribeError("add features before saving a character");
      return;
    }
    const trigger = describePrefix.trim().replace(/,\s*$/, "");
    const name = window.prompt("Save character as:", trigger || "Character");
    if (!name?.trim()) return;
    setSavingChar(true);
    try {
      const res = await fetch("/api/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          hfUrl,
          trigger: trigger || name.trim(),
          features: describeFeatures,
          strength: customLoraStrength,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "save failed");
      await loadCharacters();
      setSelectedCharId(data.character.id);
    } catch (e) {
      setDescribeError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingChar(false);
    }
  }

  const [jobs, setJobs] = useState<Job[]>([]);
  const { credits, cost } = useCredits();
  const outOfCredits = credits !== null && credits < cost;
  const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

  const addLora = () =>
    setLoras((prev) =>
      prev.length >= MAX_LORAS
        ? prev
        : [...prev, { id: crypto.randomUUID(), name: LORAS[0], strength: 1 }],
    );

  const updateLora = (id: string, next: Partial<LoraRow>) =>
    setLoras((prev) =>
      prev.map((l) => (l.id === id ? { ...l, ...next } : l)),
    );

  const removeLora = (id: string) =>
    setLoras((prev) => prev.filter((l) => l.id !== id));

  // Resolve the preset against the baked LoRA names and replace the stack.
  const applyTestStack = () =>
    setLoras(
      TEST_STACK.map((s) => {
        const name =
          LORAS.find((a) => prettyLora(a) === s.match) ??
          LORAS.find((a) => a.includes(s.match));
        return name
          ? { id: crypto.randomUUID(), name, strength: s.strength }
          : null;
      })
        .filter((r): r is LoraRow => r !== null)
        .slice(0, MAX_LORAS),
    );

  // Latest jobs, readable from the polling interval without stale closures.
  const jobsRef = useRef<Job[]>([]);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  const patch = (id: string, next: Partial<Job>) =>
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...next } : j)));

  const canQueue =
    !outOfCredits &&
    (mode === "t2i" ||
      (mode === "i2i" && !!img?.value && !uploading) ||
      (mode === "grid" && gridFilled > 0 && !gridUploading && !gridAllLocked));

  // promptOverride lets the i2i "Describe + Generate" path submit the freshly
  // built prompt without waiting for setPrompt to flush through a re-render.
  async function queue(promptOverride?: string) {
    if (!canQueue) return;
    const effPrompt = promptOverride ?? prompt;
    const loraList = loras.map((l) => ({ name: l.name, strength: l.strength }));

    // Grid mode: send the cell sources + params; the WORKER stitches (no browser
    // composite). Every source is a URL by now (file cells staged to R2).
    const params =
      mode === "grid"
        ? {
            mode: "grid",
            cells: visibleOrder().map((idx) => {
              const c = gridCells[idx];
              return c && c.src && !c.uploading
                ? { kind: "url", value: c.src }
                : null;
            }),
            gridRows,
            gridCols,
            gridMode,
            gridRatio: GRID_RATIOS[gridRatioIdx].label,
            megapixels: mp,
            gridDenoise: denoise,
            preserveCells: visibleOrder()
              .map((idx, pos) =>
                gridCells[idx] && gridPreserve.has(idx) ? pos + 1 : null,
              )
              .filter((n): n is number => n !== null),
            prompt: effPrompt,
            negativePrompt: negativePrompt.trim() || undefined,
            seed,
            steps,
            cfg,
            denoise,
            model,
            samplerBackend,
            sampler,
            scheduler,
            sampler2,
            scheduler2,
            cfg2,
            stage1Steps,
            turboLoraStrength,
            loras: loraList,
            customLoraUrl: customLora.trim() || undefined,
            customLoraStrength,
          }
        : {
            mode: mode === "t2i" ? "t2i" : "i2i",
            imageUrl: mode === "i2i" ? img?.value : undefined,
            prompt: effPrompt,
            negativePrompt: negativePrompt.trim() || undefined,
            seed,
            steps,
            cfg,
            denoise,
            model,
            samplerBackend,
            sampler,
            scheduler,
            sampler2,
            scheduler2,
            cfg2,
            stage1Steps,
            turboLoraStrength,
            width: dims.width,
            height: dims.height,
            loras: loraList,
            customLoraUrl: customLora.trim() || undefined,
            customLoraStrength,
          };

    const job: Job = {
      id: crypto.randomUUID(),
      seed,
      prompt: effPrompt,
      width: dims.width,
      height: dims.height,
      status: "submitting",
      startedAt: Date.now(),
    };
    setJobs((prev) => [job, ...prev]);

    fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "submit failed");
        // Stamp the DB identity onto the optimistic card, then dedupe: if a
        // Realtime INSERT for this generation already made its own card, the
        // two collapse into one here instead of coexisting as a ghost.
        setJobs((prev) =>
          dedupeJobs(
            prev.map((j) =>
              j.id === job.id
                ? {
                    ...j,
                    dbId: data.generationId,
                    jobRef: data.jobRef,
                    seed: data.seed,
                    status: j.status === "submitting" ? "queued" : j.status,
                  }
                : j,
            ),
          ),
        );
        creditsChanged(); // a credit was deducted server-side
      })
      .catch((e) => {
        patch(job.id, {
          status: "error",
          error: e instanceof Error ? e.message : String(e),
        });
        creditsChanged(); // 402 / refund paths change the balance display too
      });
  }

  // A description sent over from /describe ("Use as prompt").
  useEffect(() => {
    const handed = takePromptHandoff();
    if (handed) setPrompt(handed);
  }, []);

  const [reuseNotice, setReuseNotice] = useState<string | null>(null);

  // Restore a past generation's exact inputs (Phase I). Sets state directly —
  // the switchMode/switchBackend helpers reset fields to defaults, which is
  // exactly what a faithful restore must not do.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyReuse(row: any) {
    const p = (row.params ?? {}) as {
      seed?: number;
      steps?: number;
      cfg?: number;
      denoise?: number;
      sampler?: string;
      scheduler?: string;
      sampler2?: string;
      scheduler2?: string;
      cfg2?: number;
      stage1Steps?: number;
      turboLoraStrength?: number;
      width?: number;
      height?: number;
      loras?: { name: string; strength: number }[];
      customLoraUrl?: string;
      customLoraStrength?: number;
      negativePrompt?: string;
      imageUrl?: string;
      grid?: {
        rows?: number;
        cols?: number;
        mode?: string;
        ratio?: string;
        megapixels?: number;
        cells?: ({ kind: string; value: string } | null)[];
        preserveCells?: number[];
        denoise?: number;
      };
    };
    const notices: string[] = [];

    let mode: "t2i" | "i2i" | "grid" =
      row.mode === "i2i" ? "i2i" : row.mode === "grid" ? "grid" : "t2i";
    if (TURBO_FROZEN && (row.model !== "raw" || mode === "grid")) {
      // A frozen combination can't be re-run — restore what transfers and say so.
      if (mode === "grid") mode = "t2i";
      notices.push("This ran on Turbo/Grid, which is temporarily unavailable — settings restored onto Raw.");
    }
    setMode(mode);
    setModel(TURBO_FROZEN ? "raw" : row.model === "raw" ? "raw" : "turbo");
    setSamplerBackend(
      row.sampler_backend === "clown" ? "clown" : row.sampler_backend === "dual" ? "dual" : "basic",
    );
    setPrompt(row.prompt ?? "");
    setNegativePrompt(p.negativePrompt ?? "");
    if (p.seed != null) setSeed(p.seed); // the resolved seed — re-run reproduces
    if (p.steps != null) setSteps(p.steps);
    if (p.cfg != null) setCfg(p.cfg);
    if (p.denoise != null) setDenoise(p.denoise);
    if (p.sampler) setSampler(p.sampler);
    if (p.scheduler) setScheduler(p.scheduler);
    if (p.sampler2) setSampler2(p.sampler2);
    if (p.scheduler2) setScheduler2(p.scheduler2);
    if (p.cfg2 != null) setCfg2(p.cfg2);
    if (p.stage1Steps != null) setStage1Steps(p.stage1Steps);
    if (p.turboLoraStrength != null) setTurboLoraStrength(p.turboLoraStrength);
    setLoras((p.loras ?? []).map((l) => ({ id: crypto.randomUUID(), name: l.name, strength: l.strength })));
    setCustomLora(p.customLoraUrl ?? "");
    setCustomLoraStrength(p.customLoraStrength ?? 1);

    // dims: the studio derives width/height from mp + ratio + orientation —
    // recover the combination that reproduces the stored dims (exact match
    // for UI-created rows, closest aspect otherwise).
    if (mode !== "grid" && p.width && p.height) {
      const targetMp = Math.min(MAX_MP, Math.max(0.25, (p.width * p.height) / 1_000_000));
      setMp(targetMp);
      let best = { i: 0, portrait: true, score: Infinity };
      RATIOS.forEach((r, i) => {
        for (const portrait of r.w === r.h ? [true] : [true, false]) {
          const d = computeDims(targetMp, r, portrait);
          const exact = d.width === p.width && d.height === p.height;
          const score = exact
            ? -1
            : Math.abs((portrait ? r.w / r.h : r.h / r.w) - p.width! / p.height!);
          if (score < best.score) best = { i, portrait, score };
        }
      });
      setRatioIdx(best.i);
      setPortrait(best.portrait);
    }

    // mode-specific sources — degrade gracefully on rows from before the
    // params gap-fix (restore everything else, note what's missing).
    if (mode === "i2i") {
      if (p.imageUrl) {
        setPreserveRatio(false); // dims come from the restored ratio above
        useUrlSource(p.imageUrl);
      } else {
        setImg(null);
        notices.push("this generation predates source-image storage — add an image to re-run");
      }
    } else {
      setImg(null);
    }
    if (mode === "grid") {
      const g = p.grid ?? {};
      const rows = g.rows ?? 2;
      const cols = g.cols ?? 2;
      setGridRows(rows);
      setGridCols(cols);
      setGridMode(g.mode === "auto" ? "auto" : "manual");
      const ri = GRID_RATIOS.findIndex((r) => r.label === g.ratio);
      if (ri >= 0) setGridRatioIdx(ri);
      if (g.megapixels != null) setMp(Math.min(MAX_MP, Math.max(0.25, g.megapixels)));
      if (g.cells?.some(Boolean)) {
        const next: (GridCell | null)[] = Array(GRID_MAX * GRID_MAX).fill(null);
        g.cells.forEach((cell, i) => {
          if (!cell?.value) return;
          const r = Math.floor(i / cols);
          const c = i % cols;
          const slot = r * GRID_MAX + c;
          if (slot < next.length) {
            next[slot] = { url: cell.value, w: 0, h: 0, kind: "url", src: cell.value };
          }
        });
        setGridCells(next);
        // fill natural dims in the background for the auto-layout preview
        next.forEach((cell, slot) => {
          if (!cell) return;
          loadDims(cell.url)
            .then(({ w, h }) =>
              setGridCells((prev) => {
                const copy = [...prev];
                const cur = copy[slot];
                if (cur && cur.src === cell.src) copy[slot] = { ...cur, w, h };
                return copy;
              }),
            )
            .catch(() => {});
        });
      } else {
        setGridCells(Array(GRID_MAX * GRID_MAX).fill(null));
        notices.push("this generation predates grid-cell storage — drop images to re-run");
      }
      // locked cells + grid denoise (Phase J)
      if (g.denoise != null) setDenoise(g.denoise);
      const lockSet = new Set<number>();
      (g.preserveCells ?? []).forEach((k) => {
        const r = Math.floor((k - 1) / cols);
        const c = (k - 1) % cols;
        const slot = r * GRID_MAX + c;
        if (slot >= 0 && slot < GRID_MAX * GRID_MAX) lockSet.add(slot);
      });
      setGridPreserve(lockSet);
    }
    if (mode !== "grid") setGridPreserve(new Set());

    setReuseNotice(
      notices.length
        ? notices.join("; ")
        : `inputs restored — seed ${p.seed ?? "?"} will reproduce this image`,
    );
  }

  async function reuseById(id: string) {
    const supabase = createClient();
    const { data: row } = await supabase
      .from("generations")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (!row) {
      setReuseNotice("couldn't load that generation");
      return;
    }
    applyReuse(row);
  }

  // Arriving from History with ?reuse=<generationId>.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("reuse");
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      reuseById(id);
      window.history.replaceState({}, "", "/");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ROW_COLUMNS =
    "id, provider_job_id, status, prompt, params, image_urls, error, created_at";

  // Hydrate from the DB + live-update via Realtime (Phase E). A reload no
  // longer loses generations, and status flips arrive without polling: the
  // RunPod webhook writes the row server-side and Realtime pushes it here.
  // A reconcile pass on mount rescues anything stuck from missed webhooks.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      // Unique per mount — the singleton client would otherwise reuse a
      // subscribed channel across StrictMode remounts and throw.
      channel = supabase
        .channel(`generations-feed-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "generations",
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const row = payload.new as GenRow;
            if (!row?.id) return;
            setJobs((prev) => mergeRows(prev, [row]));
            if (row.status === "failed") creditsChanged(); // refund landed server-side
          },
        )
        .subscribe();

      // reconcile first so stuck rows hydrate with their real status
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      const { data: rows } = await supabase
        .from("generations")
        .select(ROW_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(HYDRATE_LIMIT);
      if (!cancelled && rows) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slow fallback while anything is active — covers local dev (no reachable
  // webhook) and dropped Realtime connections.
  useEffect(() => {
    const t = setInterval(async () => {
      const active = jobsRef.current.some(
        (j) => j.status === "submitting" || j.status === "queued" || j.status === "generating",
      );
      if (!active) return;
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      const supabase = createClient();
      const { data: rows } = await supabase
        .from("generations")
        .select(ROW_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(HYDRATE_LIMIT);
      if (rows) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
    }, FALLBACK_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCount = jobs.filter(
    (j) => j.status !== "done" && j.status !== "error",
  ).length;
  const doneCount = jobs.filter((j) => j.status === "done").length;

  return (
    <div className="wrap">
      <StudioHeader />

      <div className="layout">
        <div className="panel">
          <div className="engine">
            <div className="engine-row">
              <span className="engine-lbl">Model</span>
              <div className="seg">
                <button
                  type="button"
                  className={model === "turbo" ? "on" : ""}
                  disabled={TURBO_FROZEN}
                  title={TURBO_FROZEN ? "Temporarily unavailable" : ""}
                  onClick={() => switchModel("turbo")}
                >
                  Turbo{TURBO_FROZEN ? " ⏸" : ""}
                </button>
                <button
                  type="button"
                  className={model === "raw" ? "on" : ""}
                  onClick={() => switchModel("raw")}
                >
                  Raw + Turbo-LoRA
                </button>
              </div>
            </div>
            <div className="engine-row">
              <span className="engine-lbl">Sampler</span>
              <div className="seg">
                <button
                  type="button"
                  className={samplerBackend === "basic" ? "on" : ""}
                  onClick={() => switchBackend("basic")}
                >
                  Basic
                </button>
                <button
                  type="button"
                  className={samplerBackend !== "basic" ? "on" : ""}
                  onClick={() => {
                    if (samplerBackend === "basic") switchBackend("clown");
                  }}
                >
                  ClownsharK
                </button>
              </div>
            </div>
            {samplerBackend !== "basic" && (
              <div className="engine-row">
                <span className="engine-lbl">Passes</span>
                <div className="seg">
                  <button
                    type="button"
                    className={samplerBackend === "clown" ? "on" : ""}
                    onClick={() => setSamplerBackend("clown")}
                  >
                    Single
                  </button>
                  <button
                    type="button"
                    className={samplerBackend === "dual" ? "on" : ""}
                    onClick={() => setSamplerBackend("dual")}
                  >
                    2× (refine)
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mode-tabs mode-tabs-3">
            <button
              type="button"
              className={mode === "t2i" ? "active" : ""}
              onClick={() => switchMode("t2i")}
            >
              Text → Img
            </button>
            <button
              type="button"
              className={mode === "i2i" ? "active" : ""}
              onClick={() => switchMode("i2i")}
            >
              Img → Img
            </button>
            <button
              type="button"
              className={mode === "grid" ? "active" : ""}
              disabled={TURBO_FROZEN || model === "raw"}
              title={
                TURBO_FROZEN
                  ? "Grid runs on Turbo — temporarily unavailable"
                  : model === "raw"
                    ? "Raw doesn't support grid"
                    : ""
              }
              onClick={() => switchMode("grid")}
            >
              Grid → Img{TURBO_FROZEN ? " ⏸" : ""}
            </button>
          </div>

          {reuseNotice && (
            <p className="cfg-note reuse-notice">
              {reuseNotice}
              <button type="button" className="reuse-notice-x" onClick={() => setReuseNotice(null)}>
                ×
              </button>
            </p>
          )}

          {mode === "grid" && (
            <div className="field">
              <div className="grid-head">
                <label>Grid builder</label>
                <div className="grid-mode-toggle">
                  <button
                    type="button"
                    className={gridMode === "manual" ? "active" : ""}
                    onClick={() => setGridMode("manual")}
                    title="crop every image to one ratio → uniform grid"
                  >
                    manual
                  </button>
                  <button
                    type="button"
                    className={gridMode === "auto" ? "active" : ""}
                    onClick={() => setGridMode("auto")}
                    title="preserve every image, no crop → variable cells"
                  >
                    auto
                  </button>
                </div>
              </div>

              <div className="grid-steppers">
                <div className="stepper">
                  <span>Cols</span>
                  <button type="button" onClick={() => setGridCols((c) => Math.max(1, c - 1))}>−</button>
                  <b>{gridCols}</b>
                  <button type="button" onClick={() => setGridCols((c) => Math.min(GRID_MAX, c + 1))}>+</button>
                </div>
                <div className="stepper">
                  <span>Rows</span>
                  <button type="button" onClick={() => setGridRows((r) => Math.max(1, r - 1))}>−</button>
                  <b>{gridRows}</b>
                  <button type="button" onClick={() => setGridRows((r) => Math.min(GRID_MAX, r + 1))}>+</button>
                </div>
              </div>

              {gridMode === "manual" && (
                <div className="grid-ratio-row">
                  <span>Cell crop ratio</span>
                  <select
                    value={gridRatioIdx}
                    onChange={(e) => setGridRatioIdx(Number(e.target.value))}
                  >
                    {GRID_RATIOS.map((r, i) => (
                      <option key={r.label} value={i}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div
                className={`grid-builder ${gridMode}`}
                style={{
                  aspectRatio:
                    gridMode === "manual"
                      ? `${dims.width} / ${dims.height}`
                      : `${gridCols} / ${gridRows}`,
                  gridTemplateColumns: `repeat(${gridCols}, 1fr)`,
                  gridTemplateRows: `repeat(${gridRows}, 1fr)`,
                }}
              >
                {Array.from({ length: gridRows * gridCols }).map((_, k) => {
                  const r = Math.floor(k / gridCols);
                  const c = k % gridCols;
                  const idx = cellIdx(r, c);
                  const cell = gridCells[idx];
                  const slot = r * gridCols + c + 1;
                  return (
                    <div
                      key={idx}
                      className={`gcell ${cell ? "filled" : ""} ${cell && gridPreserve.has(idx) ? "gcell--locked" : ""}`}
                      draggable={!!cell}
                      onDragStart={() => setGridDragFrom(idx)}
                      onDragEnd={() => setGridDragFrom(null)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => onGridCellDrop(idx, e)}
                    >
                      {cell ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={cell.url}
                            alt={`cell ${slot}`}
                            draggable={false}
                            style={{ opacity: cell.uploading ? 0.45 : 1 }}
                          />
                          <span className="gcell-num">{slot}</span>
                          {cell.uploading && <span className="gcell-tag">…</span>}
                          {cell.kind === "url" && !cell.uploading && (
                            <span className="gcell-tag">link</span>
                          )}
                          <button
                            type="button"
                            className={`gcell-lock ${gridPreserve.has(idx) ? "on" : ""}`}
                            title={
                              gridPreserve.has(idx)
                                ? "locked — this cell stays untouched"
                                : "lock this cell (keep untouched)"
                            }
                            onClick={() => toggleGridPreserve(idx)}
                          >
                            {gridPreserve.has(idx) ? "🔒" : "🔓"}
                          </button>
                          <button
                            type="button"
                            className="gcell-x"
                            onClick={() => clearGridCell(idx)}
                          >
                            ×
                          </button>
                        </>
                      ) : (
                        <label className="gcell-empty">
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) setGridCellFile(idx, f);
                              e.target.value = "";
                            }}
                          />
                          <span className="gcell-num muted">{slot}</span>
                          <span className="gcell-plus">+</span>
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="grid-mp">
                <label htmlFor="gmp">
                  Resolution (total)
                  <span className="dims-readout">{actualMp} MP</span>
                </label>
                <div className="mp-control">
                  <input
                    id="gmp"
                    type="range"
                    min={0.25}
                    max={MAX_MP}
                    step={0.25}
                    value={mp}
                    onChange={(e) => setMp(Number(e.target.value))}
                  />
                  <input
                    type="number"
                    min={0.25}
                    max={MAX_MP}
                    step={0.25}
                    value={mp}
                    onChange={(e) =>
                      setMp(Math.min(MAX_MP, Math.max(0.25, Number(e.target.value))))
                    }
                  />
                </div>
              </div>

              <div className="grid-preview">
                <span className="grid-preview-label">
                  latent · {dims.width} × {dims.height} px · {actualMp} MP
                </span>
                <canvas ref={previewRef} className="grid-preview-canvas" />
              </div>

              <p className="grid-hint">
                Drop images onto cells (or click). Drag a cell onto another to
                swap.{" "}
                {gridMode === "auto"
                  ? "Auto keeps each image's full aspect (variable cells) — the preview shows the real result."
                  : "Manual center-crops each image to the cell ratio."}
              </p>
              {imgError && <p className="lora-empty err-text">{imgError}</p>}
            </div>
          )}

          {mode === "i2i" && (
            <div className="field">
              <label>Source image</label>
              {img ? (
                <div className="img-preview">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.previewUrl} alt="source" />
                  <div className="img-info">
                    <span>
                      {img.w > 0 ? `${img.w} × ${img.h} px` : "size unknown"}
                    </span>
                    {img.value && (
                      <a
                        className="card-describe"
                        href={`/describe?image=${encodeURIComponent(img.value)}`}
                        title="image → prompt"
                      >
                        describe →
                      </a>
                    )}
                    <span className="muted">
                      {uploading
                        ? "uploading…"
                        : img.kind === "url"
                          ? "link"
                          : img.value
                            ? "ready"
                            : "not uploaded"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="img-remove"
                    onClick={() => setImg(null)}
                  >
                    ×
                  </button>
                </div>
              ) : (
                <>
                  <label
                    className={`dropzone ${dragging ? "over" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onPickImage(f);
                        e.target.value = "";
                      }}
                    />
                    <span>Drop an image or result here, or click to choose</span>
                  </label>
                  <div className="url-row">
                    <input
                      type="text"
                      placeholder="or paste an image URL"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") useUrlSource(urlInput);
                      }}
                    />
                    <button
                      type="button"
                      className="add-lora"
                      disabled={!urlInput.trim()}
                      onClick={() => useUrlSource(urlInput)}
                    >
                      Use
                    </button>
                  </div>
                </>
              )}
              {imgError && <p className="lora-empty err-text">{imgError}</p>}
            </div>
          )}

          {mode === "i2i" && (
            <div className="field describe-panel">
              <label>
                Character describe{" "}
                <span className="dims-readout">Grok · scene prompt from your source</span>
              </label>
              <select
                className="describe-char"
                value={selectedCharId}
                onChange={(e) => selectCharacter(e.target.value)}
              >
                <option value="">Character (none) — or fill fields below</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.trigger}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Prefix — prepended to the prompt (e.g. a trigger word), optional"
                value={describePrefix}
                onChange={(e) => {
                  setDescribePrefix(e.target.value);
                  setSelectedCharId("");
                }}
              />
              <textarea
                rows={2}
                placeholder="Features — fixed subject description Grok uses (e.g. young woman, long dark hair)"
                value={describeFeatures}
                onChange={(e) => {
                  setDescribeFeatures(e.target.value);
                  setSelectedCharId("");
                }}
              />
              <div className="describe-actions">
                <button
                  type="button"
                  className="generate describe-go"
                  onClick={describeAndGenerate}
                  disabled={describing || !img?.value || uploading || !canQueue}
                  title="describe the source with Grok, then generate"
                >
                  {describing ? "Describing…" : "Describe + Generate"}
                </button>
                <button
                  type="button"
                  className="add-lora"
                  onClick={describeToPrompt}
                  disabled={describing || !img?.value || uploading}
                  title="describe into the prompt box to review before generating"
                >
                  Describe
                </button>
                <button
                  type="button"
                  className="add-lora"
                  onClick={saveAsCharacter}
                  disabled={savingChar || !customLora.trim() || !describeFeatures.trim()}
                  title="save the LoRA + prefix + features as a reusable character"
                >
                  {savingChar ? "Saving…" : "Save character"}
                </button>
              </div>
              {describeError && <p className="lora-empty err-text">{describeError}</p>}
            </div>
          )}

          <div className="field">
            <label htmlFor="prompt">Prompt</label>
            <textarea
              id="prompt"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="negative-prompt">Negative prompt</label>
            <textarea
              id="negative-prompt"
              rows={2}
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
            />
            {cfg <= 1 && (
              <p className="cfg-note">Negative prompt ignored at CFG ≤ 1</p>
            )}
          </div>

          <div className="field">
            <label htmlFor="seed">Seed (-1 = random each)</label>
            <input
              id="seed"
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value))}
            />
          </div>

          <div className="field row">
            <div>
              <label htmlFor="steps">Steps</label>
              <input
                id="steps"
                type="number"
                min={1}
                max={30}
                value={steps}
                onChange={(e) =>
                  setSteps(Math.min(30, Math.max(1, Number(e.target.value))))
                }
              />
            </div>
            <div>
              <label htmlFor="cfg">CFG</label>
              <input
                id="cfg"
                type="number"
                min={0}
                step={0.1}
                value={cfg}
                onChange={(e) => setCfg(Number(e.target.value))}
              />
            </div>
          </div>

          {model === "turbo" && cfg > 1 && (
            <p className="cfg-note">
              Turbo is trained for CFG 1 — higher values may degrade the result.
            </p>
          )}

          {mode === "grid" ? (
            <div className="field">
              <label htmlFor="grid-denoise">
                Grid denoise
                <span className="dims-readout">
                  unlocked cells · {denoise.toFixed(2)}
                </span>
              </label>
              <div className="mp-control">
                <input
                  id="grid-denoise"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={denoise}
                  onChange={(e) => setDenoise(Number(e.target.value))}
                />
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.01}
                  value={denoise}
                  onChange={(e) =>
                    setDenoise(Math.min(1, Math.max(0, Number(e.target.value))))
                  }
                />
              </div>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="denoise">Denoise</label>
              <input
                id="denoise"
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={denoise}
                onChange={(e) => setDenoise(Number(e.target.value))}
              />
            </div>
          )}

          <div className="field row">
            <div>
              <label htmlFor="sampler">
                {samplerBackend === "dual" ? "Stage 1 sampler" : "Sampler"}
              </label>
              <select
                id="sampler"
                value={sampler}
                onChange={(e) => setSampler(e.target.value)}
              >
                {activeOpts.samplers.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="scheduler">Scheduler</label>
              <select
                id="scheduler"
                value={scheduler}
                onChange={(e) => setScheduler(e.target.value)}
              >
                {activeOpts.schedulers.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>Sigmas</label>
            <SigmaChart
              scheduler={scheduler}
              steps={steps}
              dual={samplerBackend === "dual"}
              split={stage1Steps}
              scheduler2={scheduler2}
            />
          </div>

          {samplerBackend === "dual" && (
            <>
              <div className="field">
                <label htmlFor="split">
                  Steps split
                  <span className="dims-readout">
                    stage 1: {Math.min(stage1Steps, steps - 1)} · stage 2:{" "}
                    {Math.max(1, steps - Math.min(stage1Steps, steps - 1))}
                  </span>
                </label>
                <input
                  id="split"
                  type="range"
                  min={1}
                  max={Math.max(2, steps - 1)}
                  step={1}
                  value={Math.min(stage1Steps, Math.max(1, steps - 1))}
                  onChange={(e) => setStage1Steps(Number(e.target.value))}
                />
              </div>
              <div className="field row">
                <div>
                  <label htmlFor="sampler2">Stage 2 sampler</label>
                  <select
                    id="sampler2"
                    value={sampler2}
                    onChange={(e) => setSampler2(e.target.value)}
                  >
                    {activeOpts.samplers.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="scheduler2">Stage 2 scheduler</label>
                  <select
                    id="scheduler2"
                    value={scheduler2}
                    onChange={(e) => setScheduler2(e.target.value)}
                  >
                    {activeOpts.schedulers.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="cfg2">Stage 2 CFG</label>
                <input
                  id="cfg2"
                  type="number"
                  min={0}
                  step={0.1}
                  value={cfg2}
                  onChange={(e) => setCfg2(Number(e.target.value))}
                />
              </div>
            </>
          )}

          {model === "raw" && (
            <div className="field">
              <label htmlFor="tls">
                Turbo-LoRA strength
                <span className="dims-readout">{turboLoraStrength.toFixed(2)}</span>
              </label>
              <input
                id="tls"
                type="number"
                min={0}
                max={1.5}
                step={0.05}
                value={turboLoraStrength}
                onChange={(e) => setTurboLoraStrength(Number(e.target.value))}
              />
            </div>
          )}

          {mode !== "grid" && (
          <div className="field">
            <label htmlFor="mp">
              Resolution
              <span className="dims-readout">
                {dims.width} × {dims.height} · {actualMp} MP
              </span>
            </label>
            <div className="mp-control">
              <input
                id="mp"
                type="range"
                min={0.25}
                max={MAX_MP}
                step={0.25}
                value={mp}
                onChange={(e) => setMp(Number(e.target.value))}
              />
              <input
                type="number"
                min={0.25}
                max={MAX_MP}
                step={0.25}
                value={mp}
                onChange={(e) =>
                  setMp(
                    Math.min(MAX_MP, Math.max(0.25, Number(e.target.value))),
                  )
                }
              />
            </div>
          </div>
          )}

          {mode !== "grid" && (
          <div className="field">
            <div className="ratio-label">
              <label>Aspect ratio</label>
              {mode === "i2i" && (
                <label className="preserve">
                  <input
                    type="checkbox"
                    checked={preserveRatio}
                    onChange={(e) => setPreserveRatio(e.target.checked)}
                  />
                  preserve source ratio
                </label>
              )}
            </div>
            <div className={`ratio-row ${usingSourceRatio ? "disabled" : ""}`}>
              <div className="ratio-chips">
                {RATIOS.map((r, i) => (
                  <button
                    type="button"
                    key={r.label}
                    disabled={usingSourceRatio}
                    className={`chip ${i === ratioIdx ? "active" : ""}`}
                    onClick={() => setRatioIdx(i)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="orient"
                disabled={isSquare || usingSourceRatio}
                title={portrait ? "Portrait — tap for landscape" : "Landscape — tap for portrait"}
                onClick={() => setPortrait((p) => !p)}
              >
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <rect
                    x={!isSquare && portrait ? 5 : 2}
                    y={!isSquare && portrait ? 2 : 5}
                    width={!isSquare && portrait ? 8 : 14}
                    height={!isSquare && portrait ? 14 : 8}
                    rx="2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                </svg>
              </button>
            </div>
          </div>
          )}

          <div className="lora-section">
            <div className="lora-head">
              <label>
                LoRAs {loras.length > 0 && <span>({loras.length}/{MAX_LORAS})</span>}
              </label>
              <div className="lora-actions">
                <button
                  type="button"
                  className="add-lora"
                  onClick={applyTestStack}
                  title="realism 0.7 · bypass 1 · NSFW 0.5 · hina_aoki 1"
                >
                  Test stack
                </button>
                <button
                  type="button"
                  className="add-lora"
                  onClick={addLora}
                  disabled={loras.length >= MAX_LORAS}
                >
                  + Add
                </button>
              </div>
            </div>

            {loras.map((l) => (
              <div className="lora-row" key={l.id}>
                <select
                  value={l.name}
                  onChange={(e) => updateLora(l.id, { name: e.target.value })}
                >
                  {LORAS.map((a) => (
                    <option key={a} value={a}>
                      {prettyLora(a)}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step={0.05}
                  value={l.strength}
                  title="strength"
                  onChange={(e) =>
                    updateLora(l.id, { strength: Number(e.target.value) })
                  }
                />
                <button
                  type="button"
                  className="rm-lora"
                  title="remove"
                  onClick={() => removeLora(l.id)}
                >
                  ×
                </button>
              </div>
            ))}

            <div className="custom-lora">
              <input
                type="text"
                placeholder="Custom LoRA — public HF .safetensors URL"
                value={customLora}
                onChange={(e) => setCustomLora(e.target.value)}
              />
              {customLora.trim() && (
                <input
                  type="number"
                  step={0.05}
                  value={customLoraStrength}
                  title="custom LoRA strength"
                  onChange={(e) => setCustomLoraStrength(Number(e.target.value))}
                />
              )}
            </div>
          </div>

          {outOfCredits && (
            <a href="/credits" className="buy-link">
              {process.env.NEXT_PUBLIC_PAYMENTS_ENABLED === "true"
                ? "Out of credits — buy more →"
                : "Out of credits — contact your admin"}
            </a>
          )}
          <button className="generate" onClick={() => queue()} disabled={!canQueue}>
            {outOfCredits
              ? "Out of credits"
              : mode === "i2i" && !img
                ? "Add an image first"
                : mode === "grid" && gridFilled === 0
                  ? "Drop images first"
                  : mode === "grid" && gridAllLocked
                    ? "Unlock a cell to generate"
                    : mode === "grid" && gridUploading
                      ? "Staging cells…"
                      : uploading
                        ? "Uploading…"
                        : "Generate"}
          </button>
        </div>

        <div className="results">
          <div className="toolbar">
            <span className="counts">
              {activeCount > 0 && <b>{activeCount} working</b>}
              {activeCount > 0 && doneCount > 0 && " · "}
              {doneCount > 0 && <span>{doneCount} done</span>}
              {jobs.length === 0 && <span className="muted">no jobs yet</span>}
            </span>
            {jobs.length > 0 && (
              <button
                className="clear"
                onClick={() =>
                  setJobs((prev) =>
                    prev.filter(
                      (j) => j.status !== "done" && j.status !== "error",
                    ),
                  )
                }
              >
                Clear finished
              </button>
            )}
          </div>

          {jobs.length === 0 ? (
            <div className="placeholder">
              Nothing yet. Set a prompt and hit Generate — every image lands
              here (and on R2).
            </div>
          ) : (
            <div className="grid">
              {jobs.map((job) => (
                <figure
                  key={job.id}
                  className={`card card--${job.status}`}
                  style={{ aspectRatio: `${job.width} / ${job.height}` }}
                >
                  {job.status === "done" && job.images?.[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={job.images[0]}
                      alt={job.prompt}
                      draggable
                      title="drag onto the source image to reuse"
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/uri-list", job.images![0]);
                        e.dataTransfer.setData("text/plain", job.images![0]);
                      }}
                    />
                  ) : job.status === "error" ? (
                    <div className="overlay err">
                      <span className="mark">⚠</span>
                      <span className="msg">{job.error}</span>
                    </div>
                  ) : (
                    <div className="overlay">
                      <span className="spinner" />
                      <span className="label">
                        {job.status === "queued"
                          ? "Queued"
                          : job.status === "submitting"
                            ? "Submitting…"
                            : "Generating…"}
                      </span>
                    </div>
                  )}
                  <figcaption>
                    seed {job.seed}
                    {job.status === "done" && job.dbId && (
                      <button
                        type="button"
                        className="card-describe card-reuse"
                        onClick={() => {
                          reuseById(job.dbId!);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        title="restore this generation's exact inputs"
                      >
                        reuse
                      </button>
                    )}
                    {job.status === "done" && job.images?.[0] && (
                      <a
                        className="card-describe"
                        href={`/describe?image=${encodeURIComponent(job.images[0])}`}
                        title="image → prompt"
                      >
                        describe →
                      </a>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
