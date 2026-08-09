"use client";

// The new studio's store: every piece of generation state + the actions that
// drive it, ported from StudioWorkspace with state GROUPED (gen/dt/source/
// video/fsw/templates/ui) instead of ~70 useStates. Logic is a faithful port —
// bodies built for /api/generate, /api/faceswap and /api/video are unchanged.
// Regions consume this via StudioCtx (see StudioNext.tsx).

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { takePromptHandoff } from "@/lib/handoff";
import { MAX_MP, RATIOS, computeDims } from "@/lib/dims";
import { DEFAULTS, KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS, LORAS } from "@/lib/options";
import { ROW_COLUMNS, dedupeJobs, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import {
  deleteTemplateApi,
  fetchTemplates,
  saveTemplateApi,
  type Template,
  type TemplateFields,
} from "@/lib/templates";
import { VIDEO_FPS, VIDEO_PRESETS } from "@/lib/video-presets";
import { toast } from "@/components/ui/feedback";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { captureFrame } from "@/components/VideoScrubber";
import type { FaceswapCharacter, FswExtraLora } from "@/lib/faceswap";
import { useJobsFeed } from "@/components/studio/useJobsFeed";

export type StudioTab = "compose" | "engine" | "detailer" | "faceswap" | "video";
export type GalleryFilterState = "all" | "images" | "video" | "failed";

export type SourceImage = {
  kind: "upload" | "url";
  value: string;
  previewUrl: string;
  w: number;
  h: number;
};

export type LoraRow = { id: string; name: string; strength: number };

const MAX_LORAS = 10;
export const prettyLora = (name: string) =>
  name.replace(/^.*\//, "").replace(/\.safetensors$/i, "");

// Test preset — matched against the baked LoRA list by base name (dev tool).
const TEST_STACK = [
  { match: "realism", strength: 0.7 },
  { match: "bypass", strength: 1 },
  { match: "NSFW", strength: 0.5 },
  { match: "hina_aoki", strength: 1 },
];

const loadDims = (src: string) =>
  new Promise<{ w: number; h: number }>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve({ w: el.naturalWidth, h: el.naturalHeight });
    el.onerror = () => reject(new Error("could not read image"));
    el.src = src;
  });

const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

type GenState = {
  prompt: string;
  negativePrompt: string;
  seed: number;
  steps: number;
  cfg: number;
  denoise: number;
  sampler: string;
  scheduler: string;
  turboLoraStrength: number;
  mp: number;
  ratioIdx: number;
  portrait: boolean;
  preserveRatio: boolean;
  imgMode: "t2i" | "i2i";
};

type DtState = {
  on: boolean;
  prompt: string;
  loraMode: "same" | "custom" | "none";
  loraUrl: string;
  loraStrength: number;
  seed: number;
  steps: number;
  cfg: number;
  denoise: number;
  sampler: string;
  scheduler: string;
  expand: number;
  blur: number;
  mp: number;
};

type VideoState = {
  drive: { url: string; name: string; duration: number; previewUrl: string } | null;
  ref: { url: string; previewUrl: string } | null;
  uploading: boolean;
  error: string | null;
  presetIdx: number;
  fps: 20 | 30;
  seconds: number;
  cost: number | null;
  refSource: "generate" | "direct";
  templateId: string;
  candidates: string[];
  busy: null | "capturing" | "describing" | "queueing";
  // Character WAN LoRA (Phase X): template quick-fill or pasted public-HF URL,
  // applied worker-side as a LoraLoaderModelOnly in the sky graph.
  wanUrl: string;
  wanStrength: number;
};

const DT_DEFAULTS: DtState = {
  on: false,
  prompt: "",
  loraMode: "same",
  loraUrl: "",
  loraStrength: 1,
  seed: -1,
  steps: 5,
  cfg: 1,
  denoise: 0.32,
  sampler: "euler",
  scheduler: "simple",
  expand: 20,
  blur: 32,
  mp: 2.2,
};

export type StudioStore = ReturnType<typeof useStudioState>;
export const StudioCtx = createContext<StudioStore | null>(null);
export function useStudio(): StudioStore {
  const ctx = useContext(StudioCtx);
  if (!ctx) throw new Error("useStudio outside StudioCtx");
  return ctx;
}

export function useStudioState() {
  const feed = useJobsFeed();
  const { jobs, setJobs, patch } = feed;
  const { credits, cost, email, displayName } = useCredits();

  // ── grouped state ──
  const [gen, setGenState] = useState<GenState>({
    prompt: "iphone 16 pro max quality, realistic, woman, bedroom selfie",
    negativePrompt: "",
    seed: -1,
    steps: 12,
    cfg: 1,
    denoise: 1,
    sampler: DEFAULTS.basic.sampler,
    scheduler: DEFAULTS.basic.scheduler,
    turboLoraStrength: 0.75,
    mp: 1,
    ratioIdx: 1, // 3:4
    portrait: true,
    preserveRatio: true,
    imgMode: "t2i",
  });
  const setGen = (p: Partial<GenState>) => setGenState((s) => ({ ...s, ...p }));

  const [dt, setDtState] = useState<DtState>(DT_DEFAULTS);
  const setDt = (p: Partial<DtState>) => setDtState((s) => ({ ...s, ...p }));

  const [loras, setLoras] = useState<LoraRow[]>([]);
  const [customLora, setCustomLora] = useState("");
  const [customLoraStrength, setCustomLoraStrength] = useState(1);

  const [img, setImg] = useState<SourceImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);

  const [describePrefix, setDescribePrefix] = useState("");
  const [describeFeatures, setDescribeFeatures] = useState("");
  const [describing, setDescribing] = useState(false);

  const [fswChar, setFswChar] = useState<FaceswapCharacter>({
    lora: "",
    strength: 1,
    trigger: "",
    charId: null,
  });
  const [fswOverrides, setFswOverrides] = useState<Record<string, unknown>>({});
  const [fswExtras, setFswExtras] = useState<FswExtraLora[]>([]);

  const [video, setVideoState] = useState<VideoState>({
    drive: null,
    ref: null,
    uploading: false,
    error: null,
    presetIdx: 1,
    fps: 30,
    seconds: 7,
    cost: null,
    refSource: "generate",
    templateId: "",
    candidates: [],
    busy: null,
    wanUrl: "",
    wanStrength: 1,
  });
  const setVideo = (p: Partial<VideoState>) => setVideoState((s) => ({ ...s, ...p }));

  const [templates, setTemplates] = useState<Template[]>([]);
  const [templatesMigrationPending, setTemplatesMigrationPending] = useState(false);
  const [activeTemplateId, setActiveTemplateId] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  // ── ui state ──
  const [tab, setTab] = useState<StudioTab>("compose");
  const [filter, setFilter] = useState<GalleryFilterState>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [batchCount, setBatchCount] = useState(1);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [zipLabel, setZipLabel] = useState<string | null>(null);
  // Gallery density (Daniel: 4/row preferred) — per-device.
  const [galleryCols, setGalleryColsState] = useState(6);
  useEffect(() => {
    const v = Number(localStorage.getItem("rs.galleryCols"));
    if ([3, 4, 5, 6].includes(v)) queueMicrotask(() => setGalleryColsState(v));
  }, []);
  const setGalleryCols = (n: number) => {
    setGalleryColsState(n);
    localStorage.setItem("rs.galleryCols", String(n));
  };
  // Lightbox: the open job's REACT key (works for optimistic cards too).
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  // Ledger "All history": paged read-only rows beyond the live session (RLS
  // scopes the query to the signed-in user; no Realtime — history is settled).
  const HISTORY_PAGE = 100;
  const [ledgerScope, setLedgerScope] = useState<"session" | "history">("session");
  const [historyRows, setHistoryRows] = useState<Job[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyEnd, setHistoryEnd] = useState(false);
  async function loadMoreHistory(reset = false) {
    if (historyLoading || (historyEnd && !reset)) return;
    setHistoryLoading(true);
    try {
      const supabase = createClient();
      const from = reset ? 0 : historyRows.length;
      const { data } = await supabase
        .from("generations")
        .select(ROW_COLUMNS)
        .order("created_at", { ascending: false })
        .range(from, from + HISTORY_PAGE - 1);
      const rows = ((data ?? []) as GenRow[]).map(rowToJob);
      setHistoryRows((prev) => (reset ? rows : [...prev, ...rows]));
      setHistoryEnd(rows.length < HISTORY_PAGE);
    } finally {
      setHistoryLoading(false);
    }
  }
  function switchLedgerScope(next: "session" | "history") {
    setLedgerScope(next);
    if (next === "history") loadMoreHistory(true);
  }

  // ── derived ──
  const mode: "t2i" | "i2i" | "faceswap" | "video" =
    tab === "faceswap" ? "faceswap" : tab === "video" ? "video" : gen.imgMode;

  const ratio = RATIOS[gen.ratioIdx];
  const isSquare = ratio.w === ratio.h;
  const usingSourceRatio = mode === "i2i" && gen.preserveRatio && !!img;
  const dims = usingSourceRatio
    ? computeDims(gen.mp, { w: img!.w, h: img!.h }, true)
    : computeDims(gen.mp, ratio, isSquare ? true : gen.portrait);
  const actualMp = ((dims.width * dims.height) / 1_000_000).toFixed(2);

  const activeTemplate = templates.find((t) => t.id === activeTemplateId) ?? null;

  const outOfCredits = credits !== null && credits < cost * batchCount;
  const videoOutOfCredits =
    credits !== null && video.cost !== null && credits < video.cost;
  const canQueue =
    mode === "video"
      ? !videoOutOfCredits && !!video.drive?.url && !!video.ref?.url && !video.uploading
      : !outOfCredits &&
        (mode === "t2i" ||
          (mode === "i2i" && !!img?.value && !uploading) ||
          (mode === "faceswap" && !!img?.value && !uploading));

  // ── source image ──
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

  async function applyUrlSource(rawUrl: string) {
    const url = rawUrl.trim();
    if (!url) return;
    setImgError(null);
    const { w, h } = await loadDims(url).catch(() => ({ w: 0, h: 0 }));
    setImg({ kind: "url", value: url, previewUrl: url, w, h });
  }

  // ── LoRAs ──
  const addLora = () =>
    setLoras((prev) =>
      prev.length >= MAX_LORAS
        ? prev
        : [...prev, { id: crypto.randomUUID(), name: LORAS[0], strength: 1 }],
    );
  const updateLora = (id: string, next: Partial<LoraRow>) =>
    setLoras((prev) => prev.map((l) => (l.id === id ? { ...l, ...next } : l)));
  const removeLora = (id: string) => setLoras((prev) => prev.filter((l) => l.id !== id));
  const applyTestStack = () =>
    setLoras(
      TEST_STACK.map((s) => {
        const name =
          LORAS.find((a) => prettyLora(a) === s.match) ?? LORAS.find((a) => a.includes(s.match));
        return name ? { id: crypto.randomUUID(), name, strength: s.strength } : null;
      })
        .filter((r): r is LoraRow => r !== null)
        .slice(0, MAX_LORAS),
    );

  // ── templates ──
  const loadTemplates = async () => {
    try {
      const { templates: list, migrationPending } = await fetchTemplates();
      setTemplates(list);
      setTemplatesMigrationPending(migrationPending);
    } catch {
      // non-fatal — the picker just stays empty
    }
  };
  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const { templates: list, migrationPending } = await fetchTemplates();
        if (on) {
          setTemplates(list);
          setTemplatesMigrationPending(migrationPending);
        }
      } catch {
        // non-fatal
      }
    })();
    return () => {
      on = false;
    };
  }, []);

  // Quick-fill ONLY the character-ish fields (LoRA + prefix + features).
  function applyTemplateFields(id: string) {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setActiveTemplateId(id);
    setCustomLora(t.hf_url);
    setCustomLoraStrength(Number(t.strength) || 1);
    setDescribePrefix(t.trigger ? `${t.trigger}, ` : "");
    setDescribeFeatures(t.features ?? "");
  }

  // Full load: quick-fill + the sampler recipe + detailer block. Direct state
  // sets — deliberately not a mode switch (that resets denoise).
  function loadTemplate(t: Template) {
    applyTemplateFields(t.id);
    const p: Partial<GenState> = {};
    if (t.steps != null) p.steps = t.steps;
    if (t.cfg != null) p.cfg = Number(t.cfg);
    if (t.denoise != null) p.denoise = Number(t.denoise);
    if (t.turbo_lora_strength != null) p.turboLoraStrength = Number(t.turbo_lora_strength);
    if (t.mp != null && Number(t.mp) >= 0.25) p.mp = Math.min(MAX_MP, Number(t.mp));
    if (t.sampler && KSAMPLER_SAMPLERS.includes(t.sampler)) p.sampler = t.sampler;
    if (t.scheduler && KSAMPLER_SCHEDULERS.includes(t.scheduler)) p.scheduler = t.scheduler;
    setGen(p);
    const d = t.detailer;
    if (!d) setDtState({ ...DT_DEFAULTS, on: false });
    else
      setDtState({
        ...DT_DEFAULTS,
        on: true,
        prompt: d.prompt ?? "",
        loraMode: d.noLora ? "none" : d.loraUrl ? "custom" : "same",
        loraUrl: d.loraUrl ?? "",
        loraStrength: d.loraStrength ?? 1,
        steps: d.steps ?? DT_DEFAULTS.steps,
        cfg: d.cfg != null ? Number(d.cfg) : DT_DEFAULTS.cfg,
        denoise: d.denoise != null ? Number(d.denoise) : DT_DEFAULTS.denoise,
        sampler:
          d.sampler && KSAMPLER_SAMPLERS.includes(d.sampler) ? d.sampler : DT_DEFAULTS.sampler,
        scheduler:
          d.scheduler && KSAMPLER_SCHEDULERS.includes(d.scheduler)
            ? d.scheduler
            : DT_DEFAULTS.scheduler,
        expand: d.expand ?? DT_DEFAULTS.expand,
        blur: d.blurRadius ?? DT_DEFAULTS.blur,
        mp: d.megapixels ?? DT_DEFAULTS.mp,
      });
    toast({ kind: "ok", title: `Loaded "${t.name}"`, detail: "full recipe applied" });
  }

  // What a template captures — Daniel's exact list (see StudioWorkspace).
  function currentTemplateFields(): TemplateFields {
    return {
      hfUrl: customLora.trim(),
      strength: customLoraStrength,
      trigger: describePrefix.trim().replace(/,\s*$/, ""),
      features: describeFeatures.trim(),
      steps: gen.steps,
      cfg: gen.cfg,
      denoise: gen.denoise,
      sampler: gen.sampler,
      scheduler: gen.scheduler,
      turboLoraStrength: gen.turboLoraStrength,
      mp: gen.mp,
      detailer: dt.on
        ? {
            prompt: dt.prompt.trim() || undefined,
            ...(dt.loraMode === "custom" && dt.loraUrl.trim()
              ? { loraUrl: dt.loraUrl.trim(), loraStrength: dt.loraStrength }
              : dt.loraMode === "none"
                ? { noLora: true }
                : {}),
            steps: dt.steps,
            cfg: dt.cfg,
            denoise: dt.denoise,
            sampler: dt.sampler,
            scheduler: dt.scheduler,
            expand: dt.expand,
            blurRadius: dt.blur,
            megapixels: dt.mp,
          }
        : null,
      // WAN LoRA rides along only when the Video tab has one — undefined keeps
      // the template's stored value (an image-side overwrite must not wipe it).
      ...(video.wanUrl.trim()
        ? { wanHfUrl: video.wanUrl.trim(), wanStrength: video.wanStrength }
        : {}),
    };
  }

  async function saveTemplate(existing?: Template) {
    const fields = currentTemplateFields();
    if (!fields.hfUrl) {
      toast({ title: "Set a LoRA URL before saving a template" });
      return;
    }
    if (!fields.features) {
      toast({ title: "Add features before saving", detail: "bulk captions need them" });
      return;
    }
    let name = existing?.name;
    if (!existing) {
      name = window.prompt("Save template as:", fields.trigger || "Template")?.trim();
      if (!name) return;
    } else if (!(await confirmDialog({
      title: `Overwrite “${existing.name}”?`,
      body: "The template's saved settings are replaced with what's in the studio now. Past batches keep their snapshot.",
      confirmLabel: "Overwrite template",
      danger: false,
    }))) {
      return;
    }
    setSavingTemplate(true);
    try {
      const saved = await saveTemplateApi(fields, name!, existing?.id);
      await loadTemplates();
      setActiveTemplateId(saved.id);
      toast({ kind: "ok", title: `Template "${saved.name}" saved` });
    } catch (e) {
      toast({ title: "Template save failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSavingTemplate(false);
    }
  }

  async function deleteTemplate(id: string) {
    const t = templates.find((x) => x.id === id);
    if (!(await confirmDialog({
      title: `Delete template “${t?.name ?? id}”?`,
      body: "This can't be undone. Past batches keep their settings snapshot; only the saved template goes.",
      confirmLabel: "Delete template",
    }))) return;
    await deleteTemplateApi(id);
    if (activeTemplateId === id) setActiveTemplateId("");
    await loadTemplates();
  }

  // ── describe (i2i) ──
  async function runDescribe(): Promise<string | null> {
    if (!img?.value) {
      toast({ title: "Add a source image first" });
      return null;
    }
    if (!describeFeatures.trim()) {
      toast({ title: "Features required", detail: "pick a template or type them" });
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
      toast({ title: "Describe failed", detail: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setDescribing(false);
    }
  }

  async function describeToPrompt() {
    const p = await runDescribe();
    if (p != null) setGen({ prompt: p });
  }

  async function describeAndGenerate() {
    const p = await runDescribe();
    if (p != null) {
      setGen({ prompt: p });
      queue(p);
    }
  }

  // ── video ──
  useEffect(() => {
    fetch("/api/video", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (Number.isFinite(d.cost)) setVideo({ cost: d.cost });
      })
      .catch(() => {});
  }, []);

  async function presignUpload(file: File): Promise<string> {
    const pres = await fetch("/api/upload/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, type: file.type, size: file.size }),
    });
    const data = await pres.json();
    if (!pres.ok) throw new Error(data.error ?? "presign failed");
    const put = await fetch(data.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!put.ok) throw new Error(`upload failed: HTTP ${put.status}`);
    return data.publicUrl as string;
  }

  async function onPickDriveVideo(file: File) {
    setVideo({ error: null });
    if (!file.type.startsWith("video/")) {
      setVideo({ error: "not a video file" });
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    const duration = await new Promise<number>((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => resolve(v.duration || 0);
      v.onerror = () => resolve(0);
      v.src = previewUrl;
    });
    setVideo({ uploading: true, drive: { url: "", name: file.name, duration, previewUrl } });
    try {
      const url = await presignUpload(file);
      setVideo({ drive: { url, name: file.name, duration, previewUrl } });
    } catch (e) {
      setVideo({ drive: null, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setVideo({ uploading: false });
    }
  }

  async function onPickRefImage(file: File) {
    setVideo({ error: null });
    if (!file.type.startsWith("image/")) {
      setVideo({ error: "reference must be an image" });
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setVideo({ uploading: true, ref: { url: "", previewUrl } });
    try {
      const url = await presignUpload(file);
      setVideo({ ref: { url, previewUrl } });
    } catch (e) {
      setVideo({ ref: null, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setVideo({ uploading: false });
    }
  }

  const vidScrubEl = useRef<HTMLVideoElement | null>(null);
  const setScrubEl = (el: HTMLVideoElement | null) => {
    vidScrubEl.current = el;
  };

  // "Bulk for one frame": capture the paused frame → template i2i × 4 seeds.
  async function generateFrameCandidates() {
    const tpl = templates.find((t) => t.id === video.templateId);
    const el = vidScrubEl.current;
    if (!tpl || !el || video.busy) return;
    if (el.videoWidth === 0) {
      setVideo({ error: "video isn't decodable in this browser" });
      return;
    }
    setVideo({ error: null, busy: "capturing" });
    try {
      el.pause();
      const blob = await captureFrame(el);
      const fd = new FormData();
      fd.append("image", new File([blob], "video-frame.jpg", { type: "image/jpeg" }));
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await up.json();
      if (!up.ok) throw new Error(upData.error ?? "frame upload failed");
      const frameUrl = upData.url as string;

      setVideo({ busy: "describing" });
      const desc = await fetch("/api/i2i/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: frameUrl, features: tpl.features }),
      });
      const descData = await desc.json();
      if (!desc.ok) throw new Error(descData.error ?? "describe failed");
      const fullPrompt = `${tpl.trigger}, ${descData.prompt}`;

      setVideo({ busy: "queueing" });
      const tplMp =
        Number.isFinite(Number(tpl.mp)) && Number(tpl.mp) >= 0.25
          ? Math.min(MAX_MP, Number(tpl.mp))
          : 2.2;
      const candDims = computeDims(tplMp, { w: el.videoWidth, h: el.videoHeight }, true);
      const body = {
        mode: "i2i",
        model: "raw",
        samplerBackend: "basic",
        imageUrl: frameUrl,
        prompt: fullPrompt,
        seed: -1,
        steps: tpl.steps,
        cfg: Number(tpl.cfg),
        denoise: Number(tpl.denoise),
        sampler: tpl.sampler,
        scheduler: tpl.scheduler,
        turboLoraStrength: Number(tpl.turbo_lora_strength),
        width: candDims.width,
        height: candDims.height,
        loras: [
          { name: "krea/realism.safetensors", strength: 0.25 },
          { name: "krea/bypass.safetensors", strength: 1.0 },
        ],
        customLoraUrl: tpl.hf_url,
        customLoraStrength: Number(tpl.strength) || 1,
        detailer: tpl.detailer ? { ...tpl.detailer, seed: -1 } : undefined,
      };
      const results = await Promise.all(
        Array.from({ length: 4 }, () =>
          fetch("/api/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }).then(async (r) => ({ ok: r.ok, data: await r.json() })),
        ),
      );
      creditsChanged();
      const ids = results.filter((r) => r.ok).map((r) => r.data.generationId as string);
      if (ids.length === 0) {
        throw new Error(results[0]?.data?.error ?? "all candidate generations failed");
      }
      if (ids.length < 4) {
        setVideo({ error: `${4 - ids.length} of 4 candidates failed to queue (refunded)` });
      }
      setVideo({ candidates: ids, ref: null });
    } catch (e) {
      setVideo({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      setVideo({ busy: null });
    }
  }

  // ── submit ──
  function queueVideo() {
    if (!canQueue || !video.drive?.url || !video.ref?.url) return;
    const preset = VIDEO_PRESETS[video.presetIdx];
    const job: Job = {
      id: crypto.randomUUID(),
      seed: -1,
      prompt: `[video] ${video.seconds}s ${preset.w}×${preset.h}`,
      width: preset.w,
      height: preset.h,
      status: "submitting",
      startedAt: Date.now(),
    };
    setJobs((prev) => [job, ...prev]);
    fetch("/api/video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        videoUrl: video.drive.url,
        imageUrl: video.ref.url,
        width: preset.w,
        height: preset.h,
        maxSeconds: video.seconds,
        fps: video.fps,
        wanLoraUrl: video.wanUrl.trim() || undefined,
        wanLoraStrength: video.wanUrl.trim() ? video.wanStrength : undefined,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "submit failed");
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
        creditsChanged();
      })
      .catch((e) => {
        patch(job.id, { status: "error", error: e instanceof Error ? e.message : String(e) });
        creditsChanged();
      });
  }

  // One image/faceswap submit — the body construction is the verbatim port.
  function queueOne(effPrompt: string) {
    const loraList = loras.map((l) => ({ name: l.name, strength: l.strength }));
    const params =
      mode === "faceswap"
        ? {
            imageUrl: img?.value,
            characterLora: fswChar.lora.trim(),
            characterLoraStrength: fswChar.strength,
            triggerWord: fswChar.trigger.trim(),
            extraLoras: fswExtras
              .filter((l) => l.name.trim())
              .map((l) => ({ name: l.name.trim(), strength: l.strength })),
            overrides: fswOverrides,
          }
        : {
            mode: mode === "t2i" ? "t2i" : "i2i",
            imageUrl: mode === "i2i" ? img?.value : undefined,
            prompt: effPrompt,
            negativePrompt: gen.negativePrompt.trim() || undefined,
            seed: gen.seed,
            steps: gen.steps,
            cfg: gen.cfg,
            denoise: gen.denoise,
            model: "raw",
            samplerBackend: "basic",
            sampler: gen.sampler,
            scheduler: gen.scheduler,
            turboLoraStrength: gen.turboLoraStrength,
            width: dims.width,
            height: dims.height,
            loras: loraList,
            customLoraUrl: customLora.trim() || undefined,
            customLoraStrength,
            detailer:
              mode === "i2i" && dt.on
                ? {
                    prompt: dt.prompt.trim() || undefined,
                    ...(dt.loraMode === "custom" && dt.loraUrl.trim()
                      ? { loraUrl: dt.loraUrl.trim(), loraStrength: dt.loraStrength }
                      : dt.loraMode === "none"
                        ? { noLora: true }
                        : {}),
                    seed: dt.seed,
                    steps: dt.steps,
                    cfg: dt.cfg,
                    denoise: dt.denoise,
                    sampler: dt.sampler,
                    scheduler: dt.scheduler,
                    expand: dt.expand,
                    blurRadius: dt.blur,
                    megapixels: dt.mp,
                  }
                : undefined,
          };

    const job: Job = {
      id: crypto.randomUUID(),
      seed: gen.seed,
      prompt:
        mode === "faceswap"
          ? (typeof fswOverrides.prompt === "string" && fswOverrides.prompt) ||
            fswChar.trigger.trim() ||
            "[faceswap]"
          : effPrompt,
      width: mode === "faceswap" && img && img.w > 0 ? img.w : dims.width,
      height: mode === "faceswap" && img && img.h > 0 ? img.h : dims.height,
      status: "submitting",
      startedAt: Date.now(),
    };
    setJobs((prev) => [job, ...prev]);

    fetch(mode === "faceswap" ? "/api/faceswap" : "/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "submit failed");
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
        creditsChanged();
      })
      .catch((e) => {
        patch(job.id, { status: "error", error: e instanceof Error ? e.message : String(e) });
        creditsChanged();
      });
  }

  // The footer CTA. batchCount > 1 = the design's "Generate 4": N independent
  // submits (each -1 seed resolves fresh server-side). Faceswap/video ignore
  // the count.
  function queue(promptOverride?: string) {
    if (!canQueue) return;
    if (mode === "video") {
      queueVideo();
      return;
    }
    const effPrompt = promptOverride ?? gen.prompt;
    const n = mode === "faceswap" ? 1 : Math.max(1, Math.min(8, batchCount));
    for (let i = 0; i < n; i++) queueOne(effPrompt);
  }

  // ── reuse ──
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyReuse(row: any) {
    const p = (row.params ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    // Video rows restore the Video process — they never touch the image
    // composer (their sampler_backend "sky" would false-positive the
    // removed-engine caveat below).
    if (row.mode === "video") {
      setTab("video");
      const presetIdx = VIDEO_PRESETS.findIndex(
        (pr) => pr.w === p.width && pr.h === p.height,
      );
      setVideo({
        drive: p.videoUrl
          ? {
              url: p.videoUrl,
              previewUrl: p.videoUrl,
              name: String(p.videoUrl).split("/").pop() || "driving video",
              duration: 0,
            }
          : null,
        ref: p.imageUrl ? { url: p.imageUrl, previewUrl: p.imageUrl } : null,
        refSource: "direct",
        ...(presetIdx >= 0 ? { presetIdx } : {}),
        ...(VIDEO_FPS.includes(p.fps) ? { fps: p.fps } : {}),
        ...(p.maxSeconds != null ? { seconds: p.maxSeconds } : {}),
        wanUrl: typeof p.wanLoraUrl === "string" ? p.wanLoraUrl : "",
        wanStrength: Number.isFinite(Number(p.wanLoraStrength)) ? Number(p.wanLoraStrength) : 1,
        candidates: [],
        error: null,
      });
      if (p.videoUrl) {
        // The scrubber needs the clip length; probe it off-DOM like onPickDriveVideo.
        const probe = document.createElement("video");
        probe.preload = "metadata";
        probe.src = p.videoUrl;
        probe.onloadedmetadata = () =>
          setVideoState((s) =>
            s.drive && s.drive.url === p.videoUrl
              ? { ...s, drive: { ...s.drive, duration: probe.duration || 0 } }
              : s,
          );
      }
      if (!p.videoUrl || !p.imageUrl) {
        toast({
          title: "Reused with caveats",
          detail: "this video predates input storage — add the missing piece to re-run",
        });
      } else {
        toast({
          kind: "ok",
          title: "Video inputs restored",
          detail: "driving video + reference loaded",
        });
      }
      return;
    }

    const notices: string[] = [];
    const rowMode: "t2i" | "i2i" | "faceswap" =
      row.mode === "i2i" ? "i2i" : row.mode === "faceswap" ? "faceswap" : "t2i";
    if (
      row.mode === "grid" ||
      row.model === "turbo" ||
      (row.sampler_backend && row.sampler_backend !== "basic")
    ) {
      notices.push(
        "This ran on a removed engine (turbo / ClownsharK / grid) — settings restored onto the standard generator.",
      );
    }
    setTab(rowMode === "faceswap" ? "faceswap" : "compose");
    const g: Partial<GenState> = {
      imgMode: rowMode === "i2i" ? "i2i" : "t2i",
      prompt: row.prompt ?? "",
      negativePrompt: p.negativePrompt ?? "",
    };
    if (p.seed != null) g.seed = p.seed;
    if (p.steps != null) g.steps = p.steps;
    if (p.cfg != null) g.cfg = p.cfg;
    if (p.denoise != null) g.denoise = p.denoise;
    if (p.sampler && KSAMPLER_SAMPLERS.includes(p.sampler)) g.sampler = p.sampler;
    if (p.scheduler && KSAMPLER_SCHEDULERS.includes(p.scheduler)) g.scheduler = p.scheduler;
    if (p.turboLoraStrength != null) g.turboLoraStrength = p.turboLoraStrength;

    // dims: recover the mp + ratio + orientation combination that reproduces
    // the stored dims (exact match for UI-created rows, closest aspect else).
    if (p.width && p.height) {
      const targetMp = Math.min(MAX_MP, Math.max(0.25, (p.width * p.height) / 1_000_000));
      g.mp = targetMp;
      let best = { i: 0, portrait: true, score: Infinity };
      RATIOS.forEach((r, i) => {
        for (const portrait of r.w === r.h ? [true] : [true, false]) {
          const d = computeDims(targetMp, r, portrait);
          const exact = d.width === p.width && d.height === p.height;
          const score = exact
            ? -1
            : Math.abs((portrait ? r.w / r.h : r.h / r.w) - p.width / p.height);
          if (score < best.score) best = { i, portrait, score };
        }
      });
      g.ratioIdx = best.i;
      g.portrait = best.portrait;
    }

    if (rowMode === "i2i" || rowMode === "faceswap") {
      if (p.imageUrl) {
        g.preserveRatio = false; // dims come from the restored ratio above
        applyUrlSource(p.imageUrl);
      } else {
        setImg(null);
        notices.push("this generation predates source-image storage — add an image to re-run");
      }
    } else {
      setImg(null);
    }
    setGen(g);
    setLoras(
      ((p.loras ?? []) as { name: string; strength: number }[]).map((l) => ({
        id: crypto.randomUUID(),
        name: l.name,
        strength: l.strength,
      })),
    );
    setCustomLora(p.customLoraUrl ?? "");
    setCustomLoraStrength(p.customLoraStrength ?? 1);

    const d = rowMode === "i2i" ? p.detailer : undefined;
    if (!d) setDtState((s) => ({ ...s, on: false }));
    else
      setDtState({
        ...DT_DEFAULTS,
        on: true,
        prompt: d.prompt ?? "",
        loraMode: d.noLora ? "none" : d.loraUrl ? "custom" : "same",
        loraUrl: d.loraUrl ?? "",
        loraStrength: d.loraStrength ?? 1,
        seed: d.seed ?? -1,
        steps: d.steps ?? DT_DEFAULTS.steps,
        cfg: d.cfg ?? DT_DEFAULTS.cfg,
        denoise: d.denoise ?? DT_DEFAULTS.denoise,
        sampler:
          d.sampler && KSAMPLER_SAMPLERS.includes(d.sampler) ? d.sampler : DT_DEFAULTS.sampler,
        scheduler:
          d.scheduler && KSAMPLER_SCHEDULERS.includes(d.scheduler)
            ? d.scheduler
            : DT_DEFAULTS.scheduler,
        expand: d.expand ?? DT_DEFAULTS.expand,
        blur: d.blurRadius ?? DT_DEFAULTS.blur,
        mp: d.megapixels ?? DT_DEFAULTS.mp,
      });

    if (rowMode === "faceswap") {
      setFswChar({
        lora: p.characterLora ?? "",
        strength: p.characterLoraStrength ?? 1,
        trigger: p.triggerWord ?? "",
        charId: null,
      });
      setFswOverrides(p.faceswap ?? {});
      setFswExtras(
        ((p.extraLoras ?? []) as { name: string; strength: number }[]).map((l) => ({
          id: crypto.randomUUID(),
          name: l.name,
          strength: l.strength,
        })),
      );
    }
    if (notices.length) toast({ title: "Reused with caveats", detail: notices.join("; ") });
    else
      toast({
        kind: "ok",
        title: "Inputs restored",
        detail: `seed ${p.seed ?? "?"} will reproduce this image`,
      });
  }

  async function reuseById(id: string) {
    const supabase = createClient();
    const { data: row } = await supabase.from("generations").select("*").eq("id", id).maybeSingle();
    if (!row) {
      toast({ title: "Couldn't load that generation" });
      return;
    }
    applyReuse(row);
  }

  // ?reuse= param + /describe prompt handoff.
  useEffect(() => {
    const handed = takePromptHandoff();
    if (handed) queueMicrotask(() => setGen({ prompt: handed }));
    const id = new URLSearchParams(window.location.search).get("reuse");
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      queueMicrotask(() => reuseById(id));
      window.history.replaceState({}, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return {
    // feed
    jobs,
    setJobs,
    patch,
    // credits
    credits,
    cost,
    email,
    displayName,
    outOfCredits,
    videoOutOfCredits,
    // grouped state
    gen,
    setGen,
    dt,
    setDt,
    loras,
    addLora,
    updateLora,
    removeLora,
    applyTestStack,
    customLora,
    setCustomLora,
    customLoraStrength,
    setCustomLoraStrength,
    img,
    setImg,
    uploading,
    imgError,
    onPickImage,
    useUrlSource: applyUrlSource,
    describePrefix,
    setDescribePrefix,
    describeFeatures,
    setDescribeFeatures,
    describing,
    runDescribe,
    describeToPrompt,
    describeAndGenerate,
    fswChar,
    setFswChar,
    fswOverrides,
    setFswOverrides,
    fswExtras,
    setFswExtras,
    video,
    setVideo,
    setScrubEl,
    onPickDriveVideo,
    onPickRefImage,
    generateFrameCandidates,
    // templates
    templates,
    templatesMigrationPending,
    activeTemplateId,
    activeTemplate,
    savingTemplate,
    applyTemplateFields,
    loadTemplate,
    saveTemplate,
    deleteTemplate,
    // derived + submit
    mode,
    dims,
    actualMp,
    canQueue,
    queue,
    // reuse + pin
    reuseById,
    // ui
    tab,
    setTab,
    filter,
    setFilter,
    selectedId,
    setSelectedId,
    drawerCollapsed,
    setDrawerCollapsed,
    batchCount,
    setBatchCount,
    selecting,
    setSelecting,
    selected,
    setSelected,
    toggleSelected,
    zipLabel,
    setZipLabel,
    galleryCols,
    setGalleryCols,
    lightboxId,
    setLightboxId,
    ledgerScope,
    switchLedgerScope,
    historyRows,
    historyLoading,
    historyEnd,
    loadMoreHistory,
  };
}
