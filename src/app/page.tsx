"use client";

// The full bench UI (mode tabs, sampler backends, dual pass, sigma chart, grid
// builder, LoRA chain) ported onto the RunPod + R2 transport. Deltas vs the
// bench: option lists are static (no live ComfyUI), uploads stage to R2 and the
// worker pulls them by URL, and jobs poll RunPod jobRefs instead of prompt_ids.

import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import SigmaChart from "@/components/SigmaChart";
import StudioHeader from "@/components/StudioHeader";
import FaceswapPanel, {
  type FaceswapCharacter,
  type FswExtraLora,
} from "@/components/FaceswapPanel";
import { useCredits } from "@/lib/useCredits";
import { createClient } from "@/lib/supabase/client";
import { takePromptHandoff } from "@/lib/handoff";
import { MAX_MP, RATIOS, computeDims } from "@/lib/dims";
import { parallel } from "@/lib/parallel";
import VideoScrubber, { captureFrame } from "@/components/VideoScrubber";
import { LORAS, KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS, DEFAULTS } from "@/lib/options";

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

// Dims model (MAX_MP / RATIOS / computeDims) lives in src/lib/dims.ts — /bulk
// shares it for its resolution picker (Phase O).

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
  // The engine is fixed (Daniel, 2026-07-28): raw + turbo-LoRA on the basic
  // sampler is THE generation path — turbo, ClownsharK/dual, and grid are gone
  // from the product. No picker renders; the constants keep the submit and
  // Reuse plumbing typed.
  const model = "raw" as const;
  const samplerBackend = "basic" as const;
  const [turboLoraStrength, setTurboLoraStrength] = useState(0.75);
  const [mp, setMp] = useState(1);
  const [ratioIdx, setRatioIdx] = useState(1); // 3:4
  const [portrait, setPortrait] = useState(true);

  // i2i
  const [mode, setMode] = useState<"t2i" | "i2i" | "faceswap" | "video">("t2i");
  const [img, setImg] = useState<SourceImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [preserveRatio, setPreserveRatio] = useState(true);
  const [urlInput, setUrlInput] = useState("");
  const [dragging, setDragging] = useState(false);

  const ratio = RATIOS[ratioIdx];
  const isSquare = ratio.w === ratio.h;

  // i2i "preserve ratio" derives dims from the source; else the selected
  // chip + orientation.
  const usingSourceRatio = mode === "i2i" && preserveRatio && !!img;
  const dims = usingSourceRatio
    ? computeDims(mp, { w: img!.w, h: img!.h }, true)
    : computeDims(mp, ratio, isSquare ? true : portrait);
  const actualMp = ((dims.width * dims.height) / 1_000_000).toFixed(2);

  function switchMode(next: "t2i" | "i2i" | "faceswap" | "video") {
    setMode(next);
    // i2i feeds a source latent → denoise < 1; t2i wants a full denoise.
    // (faceswap/video have their own settings — studio denoise unused there.)
    if (next === "t2i" || next === "i2i") setDenoise(next === "t2i" ? 1 : 0.85);
  }

  const activeOpts = SAMPLER_OPTS.ksampler;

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

  // Face detailer (Phase T) — optional second masked KSampler pass over the
  // detected face on the i2i output, with its own LoRA/prompt/settings.
  // Defaults mirror Daniel's calibrated graph.
  const [dtOn, setDtOn] = useState(false);
  const [dtPrompt, setDtPrompt] = useState("");
  const [dtLoraMode, setDtLoraMode] = useState<"same" | "custom" | "none">("same");
  const [dtLoraUrl, setDtLoraUrl] = useState("");
  const [dtLoraStrength, setDtLoraStrength] = useState(1);
  const [dtSeed, setDtSeed] = useState(-1);
  const [dtSteps, setDtSteps] = useState(5);
  const [dtCfg, setDtCfg] = useState(1);
  const [dtDenoise, setDtDenoise] = useState(0.32);
  const [dtSampler, setDtSampler] = useState("euler");
  const [dtScheduler, setDtScheduler] = useState("simple");
  const [dtExpand, setDtExpand] = useState(20);
  const [dtBlur, setDtBlur] = useState(32);
  const [dtMp, setDtMp] = useState(2.2);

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
  // faceswap tab (Phase N) — character + the full override surface
  const [fswChar, setFswChar] = useState<FaceswapCharacter>({
    lora: "",
    strength: 1,
    trigger: "",
    charId: null,
  });
  const [fswOverrides, setFswOverrides] = useState<Record<string, unknown>>({});
  const [fswExtras, setFswExtras] = useState<FswExtraLora[]>([]);
  const [describeFeatures, setDescribeFeatures] = useState("");
  const [describePrefix, setDescribePrefix] = useState("");
  const [describing, setDescribing] = useState(false);
  const [describeError, setDescribeError] = useState<string | null>(null);
  const [savingChar, setSavingChar] = useState(false);
  // Editing an existing character: Edit stores the id (field edits clear
  // selectedCharId, so the id must survive separately), Update PATCHes it.
  const [editingCharId, setEditingCharId] = useState("");

  // ---- video tab (Phase S) — SKY character transfer, one video at a time ----
  // Strict 9:16, /16-divisible ladder (the graph snaps /16; 920×1800 is the
  // tuned default but NOT 9:16, so the product exposes these three instead).
  // All dims MUST be /32 — WanSCAILToVideo works in 32px patches; a non-/32
  // width wraps the last patch column to the right edge (the edge-band bug,
  // root-caused 2026-08-02). Ladder chosen by Daniel 2026-08-02.
  const VIDEO_PRESETS = [
    { label: "576p · fast", w: 576, h: 1024 },
    { label: "704p", w: 704, h: 1280 },
    { label: "864p · 9:16", w: 864, h: 1536 },
    { label: "960p · max", w: 960, h: 1696 },
  ] as const;
  const [vidDrive, setVidDrive] = useState<{
    url: string;
    name: string;
    duration: number;
    previewUrl: string;
  } | null>(null);
  const [vidRef, setVidRef] = useState<{ url: string; previewUrl: string } | null>(null);
  const [vidUploading, setVidUploading] = useState(false);
  const [vidError, setVidError] = useState<string | null>(null);
  const [vidPresetIdx, setVidPresetIdx] = useState(1); // 704p
  const [vidFps, setVidFps] = useState<20 | 30>(30); // generation fps; output = ×2 after VFI
  const [vidSeconds, setVidSeconds] = useState(7);
  const [videoCost, setVideoCost] = useState<number | null>(null);
  // Reference source: "generate" = scrub a frame → template i2i → pick the best
  // of 4 candidates (the real workflow); "direct" = just upload an image.
  const [vidRefSource, setVidRefSource] = useState<"generate" | "direct">("generate");
  const [vidTemplateId, setVidTemplateId] = useState("");
  const vidScrubEl = useRef<HTMLVideoElement | null>(null);
  const [vidCandidates, setVidCandidates] = useState<string[]>([]);
  const [vidBusy, setVidBusy] = useState<null | "capturing" | "describing" | "queueing">(null);
  useEffect(() => {
    fetch("/api/video", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (Number.isFinite(d.cost)) setVideoCost(d.cost);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser → R2 direct (presigned PUT): driving videos blow through Vercel's
  // ~4.5 MB function body cap, so they never touch the server.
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
    setVidError(null);
    if (!file.type.startsWith("video/")) {
      setVidError("not a video file");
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
    setVidUploading(true);
    setVidDrive({ url: "", name: file.name, duration, previewUrl });
    try {
      const url = await presignUpload(file);
      setVidDrive({ url, name: file.name, duration, previewUrl });
    } catch (e) {
      setVidDrive(null);
      setVidError(e instanceof Error ? e.message : String(e));
    } finally {
      setVidUploading(false);
    }
  }

  async function onPickRefImage(file: File) {
    setVidError(null);
    if (!file.type.startsWith("image/")) {
      setVidError("reference must be an image");
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setVidUploading(true);
    setVidRef({ url: "", previewUrl });
    try {
      const url = await presignUpload(file);
      setVidRef({ url, previewUrl });
    } catch (e) {
      setVidRef(null);
      setVidError(e instanceof Error ? e.message : String(e));
    } finally {
      setVidUploading(false);
    }
  }

  // "Bulk for one frame": capture the paused frame → template i2i × 4 seeds.
  // One Grok describe (free) shared by all four; each /api/generate deducts the
  // normal image cost server-side. Candidates ride the normal jobs machinery
  // (Realtime INSERT → cards); the strip below derives from their dbIds.
  async function generateFrameCandidates() {
    const tpl = templates.find((t) => t.id === vidTemplateId);
    const el = vidScrubEl.current;
    if (!tpl || !el || vidBusy) return;
    if (el.videoWidth === 0) {
      setVidError("video isn't decodable in this browser");
      return;
    }
    setVidError(null);
    setVidBusy("capturing");
    try {
      el.pause();
      const blob = await captureFrame(el);
      const fd = new FormData();
      fd.append("image", new File([blob], "video-frame.jpg", { type: "image/jpeg" }));
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await up.json();
      if (!up.ok) throw new Error(upData.error ?? "frame upload failed");
      const frameUrl = upData.url as string;

      setVidBusy("describing");
      const desc = await fetch("/api/i2i/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: frameUrl, features: tpl.features }),
      });
      const descData = await desc.json();
      if (!desc.ok) throw new Error(descData.error ?? "describe failed");
      // Same prompt rule as /bulk's generate route: trigger + Grok caption.
      const fullPrompt = `${tpl.trigger}, ${descData.prompt}`;

      setVidBusy("queueing");
      // Candidates render at the TEMPLATE's megapixels at the frame's own
      // aspect (Daniel: resolution matters for quality; SKY resizes the
      // reference itself, so bigger is strictly better).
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
        // §1 baked stack (mirrors /api/bulk/generate): turbo base is implicit,
        // then realism → bypass → the template's character LoRA.
        loras: [
          { name: "krea/realism.safetensors", strength: 0.25 },
          { name: "krea/bypass.safetensors", strength: 1.0 },
        ],
        customLoraUrl: tpl.hf_url,
        customLoraStrength: Number(tpl.strength) || 1,
        // Phase T2: the template's face pass applies to candidates too —
        // random detailer seed per candidate, recipe from the template.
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
        setVidError(`${4 - ids.length} of 4 candidates failed to queue (refunded)`);
      }
      setVidCandidates(ids);
      setVidRef(null); // a new batch of candidates invalidates the old pick
    } catch (e) {
      setVidError(e instanceof Error ? e.message : String(e));
    } finally {
      setVidBusy(null);
    }
  }

  const loadCharacters = async () => {
    try {
      const res = await fetch("/api/characters", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setCharacters(data.characters ?? []);
    } catch {
      // non-fatal — the picker just stays empty
    }
  };

  // ---- templates (Phase R) — character + tuned settings, consumed by /bulk ----
  type Template = {
    id: string;
    name: string;
    hf_url: string;
    strength: number;
    trigger: string;
    features: string;
    steps: number;
    cfg: number;
    denoise: number;
    sampler: string;
    scheduler: string;
    turbo_lora_strength: number;
    mp: number; // Phase R2: generation resolution (megapixels)
    // Phase T2: face-detailer block (null = no face pass). Wire shape of
    // DetailerBody minus seed — seeds are per-run.
    detailer: {
      prompt?: string;
      loraUrl?: string;
      loraName?: string;
      loraStrength?: number;
      noLora?: boolean;
      steps?: number;
      cfg?: number;
      denoise?: number;
      sampler?: string;
      scheduler?: string;
      expand?: number;
      blurRadius?: number;
      threshold?: number;
      megapixels?: number;
    } | null;
  };
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templatesMigrationPending, setTemplatesMigrationPending] = useState(false);

  const loadTemplates = async () => {
    try {
      const res = await fetch("/api/templates", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setTemplates(data.templates ?? []);
        setTemplatesMigrationPending(Boolean(data.migrationPending));
      }
    } catch {
      // non-fatal — the picker just stays empty
    }
  };

  useEffect(() => {
    loadCharacters();
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  async function updateCharacter() {
    if (!editingCharId) return;
    const existing = characters.find((c) => c.id === editingCharId);
    if (!existing) {
      setEditingCharId("");
      return;
    }
    setDescribeError(null);
    const trigger = describePrefix.trim().replace(/,\s*$/, "");
    const name = window.prompt("Character name:", existing.name)?.trim();
    if (!name) return;
    setSavingChar(true);
    try {
      const res = await fetch("/api/characters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingCharId,
          name,
          hfUrl: customLora.trim(),
          trigger: trigger || name,
          features: describeFeatures,
          strength: customLoraStrength,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "update failed");
      await loadCharacters();
      setSelectedCharId(editingCharId);
      setEditingCharId("");
    } catch (e) {
      setDescribeError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingChar(false);
    }
  }

  async function deleteCharacter(id: string) {
    if (!confirm("Delete this character? Templates and past batches are unaffected.")) return;
    await fetch("/api/characters", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (selectedCharId === id) setSelectedCharId("");
    await loadCharacters();
  }

  // What a template captures — Daniel's exact list. Everything else (prompt,
  // seed, negative, baked LoRA stack, dims, image) stays out by design.
  function currentTemplateFields() {
    return {
      hfUrl: customLora.trim(),
      strength: customLoraStrength,
      trigger: describePrefix.trim().replace(/,\s*$/, ""),
      features: describeFeatures.trim(),
      steps,
      cfg,
      denoise,
      sampler,
      scheduler,
      turboLoraStrength,
      mp, // the studio MP slider — resolution matters for quality (Phase R2)
      // Phase T2: the face-detailer section as configured right now — toggle
      // off saves null (template has no face pass). No seed: seeds are per-run.
      detailer: dtOn
        ? {
            prompt: dtPrompt.trim() || undefined,
            ...(dtLoraMode === "custom" && dtLoraUrl.trim()
              ? { loraUrl: dtLoraUrl.trim(), loraStrength: dtLoraStrength }
              : dtLoraMode === "none"
                ? { noLora: true }
                : {}), // "same" — the generation LoRA (template hf_url) is reused
            steps: dtSteps,
            cfg: dtCfg,
            denoise: dtDenoise,
            sampler: dtSampler,
            scheduler: dtScheduler,
            expand: dtExpand,
            blurRadius: dtBlur,
            megapixels: dtMp,
          }
        : null,
    };
  }

  async function saveTemplate(existing?: Template) {
    setTemplateError(null);
    const fields = currentTemplateFields();
    if (!fields.hfUrl) {
      setTemplateError("set a LoRA URL before saving a template");
      return;
    }
    if (!fields.features) {
      setTemplateError("add features before saving a template — bulk captions need them");
      return;
    }
    let name = existing?.name;
    if (!existing) {
      name = window.prompt("Save template as:", fields.trigger || "Template")?.trim();
      if (!name) return;
    } else if (!confirm(`Overwrite "${existing.name}" with the current settings?`)) {
      return;
    }
    setSavingTemplate(true);
    try {
      const res = await fetch("/api/templates", {
        method: existing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: existing?.id,
          name,
          ...fields,
          trigger: fields.trigger || name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "save failed");
      await loadTemplates();
      setSelectedTemplateId(data.template.id);
    } catch (e) {
      setTemplateError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingTemplate(false);
    }
  }

  // Load a template into the studio for testing/editing. Direct state sets —
  // deliberately NOT switchMode (it resets denoise); same pattern as applyReuse.
  function loadTemplate(t: Template) {
    setTemplateError(null);
    setCustomLora(t.hf_url);
    setCustomLoraStrength(Number(t.strength) || 1);
    setDescribePrefix(t.trigger ? `${t.trigger}, ` : "");
    setDescribeFeatures(t.features ?? "");
    if (t.steps != null) setSteps(t.steps);
    if (t.cfg != null) setCfg(Number(t.cfg));
    if (t.denoise != null) setDenoise(Number(t.denoise));
    if (t.turbo_lora_strength != null) setTurboLoraStrength(Number(t.turbo_lora_strength));
    if (t.mp != null && Number(t.mp) >= 0.25) setMp(Math.min(MAX_MP, Number(t.mp)));
    if (t.sampler && SAMPLER_OPTS.ksampler.samplers.includes(t.sampler)) setSampler(t.sampler);
    if (t.scheduler && SAMPLER_OPTS.ksampler.schedulers.includes(t.scheduler)) {
      setScheduler(t.scheduler);
    }
    // Phase T2: restore the face-detailer section — null switches it off so a
    // non-detailer template doesn't inherit a stale pass.
    const dt = t.detailer;
    setDtOn(!!dt);
    if (dt) {
      setDtPrompt(dt.prompt ?? "");
      if (dt.noLora) setDtLoraMode("none");
      else if (dt.loraUrl) {
        setDtLoraMode("custom");
        setDtLoraUrl(dt.loraUrl);
        setDtLoraStrength(dt.loraStrength ?? 1);
      } else setDtLoraMode("same");
      if (dt.steps != null) setDtSteps(dt.steps);
      if (dt.cfg != null) setDtCfg(Number(dt.cfg));
      if (dt.denoise != null) setDtDenoise(Number(dt.denoise));
      if (dt.sampler && SAMPLER_OPTS.ksampler.samplers.includes(dt.sampler)) setDtSampler(dt.sampler);
      if (dt.scheduler && SAMPLER_OPTS.ksampler.schedulers.includes(dt.scheduler))
        setDtScheduler(dt.scheduler);
      if (dt.expand != null) setDtExpand(dt.expand);
      if (dt.blurRadius != null) setDtBlur(dt.blurRadius);
      if (dt.megapixels != null) setDtMp(dt.megapixels);
    }
  }

  async function deleteTemplate(id: string) {
    const t = templates.find((x) => x.id === id);
    if (!confirm(`Delete template "${t?.name ?? id}"? Past batches keep their snapshot.`)) return;
    await fetch("/api/templates", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (selectedTemplateId === id) setSelectedTemplateId("");
    await loadTemplates();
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

  const videoOutOfCredits =
    credits !== null && videoCost !== null && credits < videoCost;
  const canQueue =
    (mode === "video"
      ? !videoOutOfCredits && !!vidDrive?.url && !!vidRef?.url && !vidUploading
      : !outOfCredits &&
        (mode === "t2i" ||
          (mode === "i2i" && !!img?.value && !uploading) ||
          (mode === "faceswap" && !!img?.value && !uploading)));

  // One SKY video job: driving video + character reference → mp4 job card.
  function queueVideo() {
    if (!canQueue || !vidDrive?.url || !vidRef?.url) return;
    const preset = VIDEO_PRESETS[vidPresetIdx];
    const job: Job = {
      id: crypto.randomUUID(),
      seed: -1,
      prompt: `[video] ${vidSeconds}s ${preset.w}×${preset.h}`,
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
        videoUrl: vidDrive.url,
        imageUrl: vidRef.url,
        width: preset.w,
        height: preset.h,
        maxSeconds: vidSeconds,
        fps: vidFps,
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
        patch(job.id, {
          status: "error",
          error: e instanceof Error ? e.message : String(e),
        });
        creditsChanged();
      });
  }

  // promptOverride lets the i2i "Describe + Generate" path submit the freshly
  // built prompt without waiting for setPrompt to flush through a re-render.
  async function queue(promptOverride?: string) {
    if (!canQueue) return;
    if (mode === "video") {
      queueVideo();
      return;
    }
    const effPrompt = promptOverride ?? prompt;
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
            negativePrompt: negativePrompt.trim() || undefined,
            seed,
            steps,
            cfg,
            denoise,
            model,
            samplerBackend,
            sampler,
            scheduler,
            turboLoraStrength,
            width: dims.width,
            height: dims.height,
            loras: loraList,
            customLoraUrl: customLora.trim() || undefined,
            customLoraStrength,
            detailer:
              mode === "i2i" && dtOn
                ? {
                    prompt: dtPrompt.trim() || undefined,
                    ...(dtLoraMode === "custom" && dtLoraUrl.trim()
                      ? { loraUrl: dtLoraUrl.trim(), loraStrength: dtLoraStrength }
                      : dtLoraMode === "none"
                        ? { noLora: true }
                        : {}), // "same" — builder reuses the generation's custom LoRA
                    seed: dtSeed,
                    steps: dtSteps,
                    cfg: dtCfg,
                    denoise: dtDenoise,
                    sampler: dtSampler,
                    scheduler: dtScheduler,
                    expand: dtExpand,
                    blurRadius: dtBlur,
                    megapixels: dtMp,
                  }
                : undefined,
          };

    const job: Job = {
      id: crypto.randomUUID(),
      seed,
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
      characterLora?: string;
      characterLoraStrength?: number;
      triggerWord?: string;
      extraLoras?: { name: string; strength: number }[];
      faceswap?: Record<string, unknown>;
      detailer?: {
        prompt?: string;
        loraUrl?: string;
        loraStrength?: number;
        noLora?: boolean;
        seed?: number;
        steps?: number;
        cfg?: number;
        denoise?: number;
        sampler?: string;
        scheduler?: string;
        expand?: number;
        blurRadius?: number;
        megapixels?: number;
      };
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

    // The studio is raw + basic only now: turbo/clown/dual/grid rows restore
    // what transfers (prompt, seed, sampler settings, LoRAs, sources) with a
    // notice — the removed engine settings themselves cannot be re-armed.
    const mode: "t2i" | "i2i" | "faceswap" =
      row.mode === "i2i" ? "i2i" : row.mode === "faceswap" ? "faceswap" : "t2i";
    if (row.mode === "grid" || row.model === "turbo" || (row.sampler_backend && row.sampler_backend !== "basic")) {
      notices.push(
        "This ran on a removed engine (turbo / ClownsharK / grid) — settings restored onto the standard generator.",
      );
    }
    setMode(mode);
    setPrompt(row.prompt ?? "");
    setNegativePrompt(p.negativePrompt ?? "");
    if (p.seed != null) setSeed(p.seed); // the resolved seed — re-run reproduces
    if (p.steps != null) setSteps(p.steps);
    if (p.cfg != null) setCfg(p.cfg);
    if (p.denoise != null) setDenoise(p.denoise);
    if (p.sampler && SAMPLER_OPTS.ksampler.samplers.includes(p.sampler)) setSampler(p.sampler);
    if (p.scheduler && SAMPLER_OPTS.ksampler.schedulers.includes(p.scheduler)) setScheduler(p.scheduler);
    if (p.turboLoraStrength != null) setTurboLoraStrength(p.turboLoraStrength);
    setLoras((p.loras ?? []).map((l) => ({ id: crypto.randomUUID(), name: l.name, strength: l.strength })));
    setCustomLora(p.customLoraUrl ?? "");
    setCustomLoraStrength(p.customLoraStrength ?? 1);

    // dims: the studio derives width/height from mp + ratio + orientation —
    // recover the combination that reproduces the stored dims (exact match
    // for UI-created rows, closest aspect otherwise).
    if (p.width && p.height) {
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
    if (mode === "i2i" || mode === "faceswap") {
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
    // Face detailer (Phase T) — restore the exact face pass, or switch it off
    // so a non-detailer row doesn't inherit a stale pass.
    const dt = mode === "i2i" ? p.detailer : undefined;
    setDtOn(!!dt);
    if (dt) {
      setDtPrompt(dt.prompt ?? "");
      if (dt.noLora) setDtLoraMode("none");
      else if (dt.loraUrl) {
        setDtLoraMode("custom");
        setDtLoraUrl(dt.loraUrl);
        setDtLoraStrength(dt.loraStrength ?? 1);
      } else setDtLoraMode("same");
      if (dt.seed != null) setDtSeed(dt.seed);
      if (dt.steps != null) setDtSteps(dt.steps);
      if (dt.cfg != null) setDtCfg(dt.cfg);
      if (dt.denoise != null) setDtDenoise(dt.denoise);
      if (dt.sampler && SAMPLER_OPTS.ksampler.samplers.includes(dt.sampler)) setDtSampler(dt.sampler);
      if (dt.scheduler && SAMPLER_OPTS.ksampler.schedulers.includes(dt.scheduler))
        setDtScheduler(dt.scheduler);
      if (dt.expand != null) setDtExpand(dt.expand);
      if (dt.blurRadius != null) setDtBlur(dt.blurRadius);
      if (dt.megapixels != null) setDtMp(dt.megapixels);
    }

    if (mode === "faceswap") {
      setFswChar({
        lora: p.characterLora ?? "",
        strength: p.characterLoraStrength ?? 1,
        trigger: p.triggerWord ?? "",
        charId: null,
      });
      setFswOverrides(p.faceswap ?? {});
      setFswExtras(
        (p.extraLoras ?? []).map((l) => ({
          id: crypto.randomUUID(),
          name: l.name,
          strength: l.strength,
        })),
      );
    }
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

  // Select & download-all over the latest images (Daniel, 2026-07-29): toggle
  // select mode, tick finished cards, zip them client-side (same CORS-dodging
  // fetch as the bulk batch page).
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [zipLabel, setZipLabel] = useState<string | null>(null);
  const doneJobs = jobs.filter((j) => j.status === "done" && j.images?.[0]);

  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function downloadSelected() {
    const picks = doneJobs.filter((j) => selected.has(j.id));
    if (picks.length === 0 || zipLabel) return;
    setZipLabel(`fetching 0/${picks.length}`);
    try {
      const zip = new JSZip();
      let failures = 0;
      let fetched = 0;
      await parallel(picks, 4, async (j, i) => {
        try {
          const raw = j.images![0];
          // Unique query param forces a Cloudflare-edge MISS so the copy comes
          // back WITH CORS headers — same trick as the bulk zip.
          const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${i}`;
          let res: Response | null = null;
          for (let attempt = 0; attempt < 3 && !res?.ok; attempt++) {
            if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
            res = await fetch(url, { cache: "reload", mode: "cors" }).catch(() => null);
          }
          if (!res?.ok) throw new Error(res ? String(res.status) : "fetch failed");
          const ext = raw.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "png";
          zip.file(
            `${String(i + 1).padStart(3, "0")}-seed-${j.seed}.${ext}`,
            await res.blob(),
          );
        } catch {
          failures++;
        } finally {
          fetched++;
          setZipLabel(`fetching ${fetched}/${picks.length}`);
        }
      });
      if (Object.keys(zip.files).length === 0) {
        setZipLabel("zip failed — couldn't fetch the images");
        setTimeout(() => setZipLabel(null), 4000);
        return;
      }
      const blob = await zip.generateAsync({ type: "blob" }, (meta) =>
        setZipLabel(`zipping ${Math.round(meta.percent)}%`),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `studio-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      if (failures > 0) {
        setZipLabel(`${failures} image(s) failed to fetch`);
        setTimeout(() => setZipLabel(null), 4000);
      } else {
        setZipLabel(null);
      }
    } catch {
      setZipLabel("zip failed");
      setTimeout(() => setZipLabel(null), 4000);
    }
  }

  return (
    <div className="wrap">
      <StudioHeader />

      <div className="layout">
        <div className="panel">
          <div className="mode-tabs mode-tabs-4">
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
              className={mode === "faceswap" ? "active" : ""}
              onClick={() => switchMode("faceswap")}
            >
              Faceswap
            </button>
            <button
              type="button"
              className={mode === "video" ? "active" : ""}
              onClick={() => switchMode("video")}
            >
              Video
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


          {(mode === "i2i" || mode === "faceswap") && (
            <div className="field">
              <label>{mode === "faceswap" ? "Target image" : "Source image"}</label>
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
              {selectedCharId && (
                <div className="describe-actions">
                  <button
                    type="button"
                    className="add-lora"
                    onClick={() => setEditingCharId(selectedCharId)}
                    title="edit this character: adjust the fields below, then Update"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="add-lora"
                    onClick={() => deleteCharacter(selectedCharId)}
                  >
                    Delete
                  </button>
                </div>
              )}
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
                {editingCharId ? (
                  <>
                    <button
                      type="button"
                      className="add-lora"
                      onClick={updateCharacter}
                      disabled={savingChar || !customLora.trim() || !describeFeatures.trim()}
                      title="overwrite the character being edited with the current fields"
                    >
                      {savingChar ? "Saving…" : "Update character"}
                    </button>
                    <button type="button" className="add-lora" onClick={() => setEditingCharId("")}>
                      Cancel edit
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="add-lora"
                    onClick={saveAsCharacter}
                    disabled={savingChar || !customLora.trim() || !describeFeatures.trim()}
                    title="save the LoRA + prefix + features as a reusable character"
                  >
                    {savingChar ? "Saving…" : "Save character"}
                  </button>
                )}
              </div>
              {describeError && <p className="lora-empty err-text">{describeError}</p>}

              <div className="field template-block">
                <label>
                  Templates
                  <span className="dims-readout">
                    {templates.length === 0 ? "none saved yet" : `${templates.length} saved`}
                  </span>
                </label>
                {templatesMigrationPending && (
                  <p className="lora-empty">
                    Run <code>supabase/phase-r-templates.sql</code> first — templates can&apos;t
                    be saved yet.
                  </p>
                )}
                {templates.length > 0 && (
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                  >
                    <option value="">— pick a template —</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {t.trigger} · {t.steps}st/{Number(t.cfg)}cfg · dn{" "}
                        {Number(t.denoise).toFixed(2)}
                      </option>
                    ))}
                  </select>
                )}
                <div className="describe-actions">
                  {selectedTemplateId && (
                    <>
                      <button
                        type="button"
                        className="add-lora"
                        onClick={() => {
                          const t = templates.find((x) => x.id === selectedTemplateId);
                          if (t) loadTemplate(t);
                        }}
                        title="load this template's LoRA + settings into the studio"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        className="add-lora"
                        disabled={savingTemplate}
                        onClick={() => {
                          const t = templates.find((x) => x.id === selectedTemplateId);
                          if (t) saveTemplate(t);
                        }}
                        title="overwrite this template with the current settings"
                      >
                        Update
                      </button>
                      <button
                        type="button"
                        className="add-lora"
                        onClick={() => deleteTemplate(selectedTemplateId)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="add-lora"
                    disabled={
                      savingTemplate ||
                      templatesMigrationPending ||
                      !customLora.trim() ||
                      !describeFeatures.trim()
                    }
                    onClick={() => saveTemplate()}
                    title="capture LoRA + trigger + features + steps/cfg/denoise/sampler/scheduler/turbo as a bulk-ready template"
                  >
                    {savingTemplate ? "Saving…" : "Save as template"}
                  </button>
                </div>
                <p className="packs-hint">
                  A template captures the LoRA, trigger, features and the tuned sampler settings —
                  bulk runs from it. Dial things in here, then save.
                </p>
                {templateError && <p className="lora-empty err-text">{templateError}</p>}
              </div>
            </div>
          )}

          {mode === "faceswap" && (
            <FaceswapPanel
              characters={characters}
              char={fswChar}
              onChar={setFswChar}
              extras={fswExtras}
              onExtras={setFswExtras}
              overrides={fswOverrides}
              onOverrides={setFswOverrides}
            />
          )}

          {mode === "video" && (
            <>
              <div className="field">
                <label>
                  Driving video
                  <span className="dims-readout">
                    {vidDrive
                      ? `${vidDrive.name} · ${vidDrive.duration.toFixed(1)}s`
                      : "mp4 — motion + audio carry over"}
                  </span>
                </label>
                {!vidDrive && (
                  <label
                    className={`dropzone video-drop ${dragging ? "over" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) onPickDriveVideo(f);
                    }}
                  >
                    <input
                      type="file"
                      accept="video/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onPickDriveVideo(f);
                        e.target.value = "";
                      }}
                    />
                    <span>Drop the driving video here (or click)</span>
                  </label>
                )}
                {vidDrive && (
                  <div className="video-row">
                    <VideoScrubber
                      src={vidDrive.previewUrl}
                      duration={vidDrive.duration}
                      onEl={(el) => {
                        vidScrubEl.current = el;
                      }}
                    />
                    <div className="video-scrub">
                      <span className="video-name">
                        the paused frame is the one that gets used
                      </span>
                      <button
                        type="button"
                        className="chip"
                        onClick={() => {
                          setVidDrive(null);
                          setVidCandidates([]);
                          setVidRef(null);
                        }}
                      >
                        remove
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="field">
                <label>Character reference</label>
                <div className="mode-tabs">
                  <button
                    type="button"
                    className={vidRefSource === "generate" ? "active" : ""}
                    onClick={() => setVidRefSource("generate")}
                  >
                    Generate from frame
                  </button>
                  <button
                    type="button"
                    className={vidRefSource === "direct" ? "active" : ""}
                    onClick={() => setVidRefSource("direct")}
                  >
                    Use an image
                  </button>
                </div>
              </div>

              {vidRefSource === "generate" && (
                <div className="field">
                  <label>
                    Template
                    <span className="dims-readout">
                      {templates.length === 0 ? "none saved yet" : "required"}
                    </span>
                  </label>
                  {templates.length > 0 ? (
                    <select
                      value={vidTemplateId}
                      onChange={(e) => setVidTemplateId(e.target.value)}
                    >
                      <option value="">— pick a template —</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} · {t.trigger}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="lora-empty">
                      No templates — dial in a LoRA in Img → Img and &quot;Save as
                      template&quot;. Only templates work here.
                    </p>
                  )}
                  {vidTemplateId &&
                    (() => {
                      const t = templates.find((x) => x.id === vidTemplateId);
                      if (!t) return null;
                      return (
                        <p className="packs-hint">
                          {t.hf_url.split("/").pop()} ×{Number(t.strength)} · {t.steps} steps ·
                          cfg {Number(t.cfg)} · dn {Number(t.denoise).toFixed(2)} ·{" "}
                          {Number(t.mp ?? 2.2).toFixed(2)} MP · {t.sampler}/{t.scheduler}
                        </p>
                      );
                    })()}
                  <div className="describe-actions" style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className="add-lora"
                      disabled={
                        !vidDrive ||
                        !vidTemplateId ||
                        !!vidBusy ||
                        (credits != null && credits < cost * 4)
                      }
                      onClick={generateFrameCandidates}
                      title="capture the paused frame, describe it with Grok, generate 4 candidates with the template"
                    >
                      {vidBusy === "capturing"
                        ? "Capturing frame…"
                        : vidBusy === "describing"
                          ? "Describing…"
                          : vidBusy === "queueing"
                            ? "Queueing…"
                            : `Generate 4 frames · ${cost * 4} cr`}
                    </button>
                  </div>
                  {vidCandidates.length > 0 && (
                    <>
                      <div className="vid-candidates">
                        {vidCandidates.map((id) => {
                          const j = jobs.find((x) => x.dbId === id);
                          const url = j?.images?.[0];
                          const picked = !!url && vidRef?.url === url;
                          return (
                            <button
                              type="button"
                              key={id}
                              className={`vid-candidate ${picked ? "active" : ""}`}
                              disabled={!url}
                              onClick={() =>
                                url && setVidRef({ url, previewUrl: url })
                              }
                              title={
                                url ? "use as the character reference" : "generating…"
                              }
                            >
                              {url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={url} alt="candidate" />
                              ) : j?.status === "error" ? (
                                <span className="err-text">✕</span>
                              ) : (
                                <span className="spinner" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <p className="packs-hint">
                        {vidRef?.url
                          ? "reference selected — generate the video below"
                          : "click the best one — it becomes the character reference"}
                      </p>
                    </>
                  )}
                </div>
              )}

              {vidRefSource === "direct" && (
                <div className="field">
                  <label>
                    Reference image
                    <span className="dims-readout">exactly one image</span>
                  </label>
                  <label
                    className="dropzone video-drop"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) onPickRefImage(f);
                    }}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onPickRefImage(f);
                        e.target.value = "";
                      }}
                    />
                    {vidRef ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={vidRef.previewUrl} alt="character reference" />
                    ) : (
                      <span>Drop the character image here (or click)</span>
                    )}
                  </label>
                </div>
              )}

              <div className="field">
                <label>Resolution (9:16)</label>
                <div className="ratio-chips">
                  {VIDEO_PRESETS.map((p, i) => (
                    <button
                      type="button"
                      key={p.label}
                      className={`chip ${i === vidPresetIdx ? "active" : ""}`}
                      onClick={() => setVidPresetIdx(i)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="packs-hint">
                  {VIDEO_PRESETS[vidPresetIdx].w}×{VIDEO_PRESETS[vidPresetIdx].h} — lower
                  presets render roughly in proportion to pixel count.
                </p>
              </div>

              <div className="field">
                <label>Frame rate</label>
                <div className="ratio-chips">
                  {([20, 30] as const).map((f) => (
                    <button
                      type="button"
                      key={f}
                      className={`chip ${vidFps === f ? "active" : ""}`}
                      onClick={() => setVidFps(f)}
                    >
                      {f} → {f * 2} fps
                    </button>
                  ))}
                </div>
                <p className="packs-hint">
                  Generation fps; interpolation always doubles it for output. 20 → 40 renders
                  ~⅓ faster than 30 → 60.
                </p>
              </div>

              <div className="field">
                <label>
                  Max seconds
                  <span className="dims-readout">{vidSeconds}s</span>
                </label>
                <div className="mp-control">
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={1}
                    value={vidSeconds}
                    onChange={(e) => setVidSeconds(Number(e.target.value))}
                  />
                  <input
                    type="number"
                    min={1}
                    max={20}
                    step={1}
                    value={vidSeconds}
                    onChange={(e) =>
                      setVidSeconds(Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 1))))
                    }
                  />
                </div>
                <p className="packs-hint">
                  A cap — shorter clips render whole. Expect roughly 10–70 minutes of render
                  depending on length and resolution; the job keeps running if you close the tab.
                </p>
              </div>

              {vidError && <p className="lora-empty err-text">{vidError}</p>}
            </>
          )}

          {mode !== "faceswap" && mode !== "video" && (
          <>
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

          <div className="field row">
            <div>
              <label htmlFor="sampler">Sampler</label>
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
            <SigmaChart scheduler={scheduler} steps={steps} />
          </div>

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

          {mode === "i2i" && (
            <div className={`detailer-section ${dtOn ? "on" : ""}`}>
              <label className="preserve detailer-toggle">
                <input
                  type="checkbox"
                  checked={dtOn}
                  onChange={(e) => setDtOn(e.target.checked)}
                />
                Face detailer — second pass on the detected face
              </label>

              {dtOn && (
                <>
                  <div className="field">
                    <label htmlFor="dt-prompt">Detailer prompt</label>
                    <textarea
                      id="dt-prompt"
                      rows={2}
                      placeholder="trigger, clean white teeth, smile — empty = main prompt"
                      value={dtPrompt}
                      onChange={(e) => setDtPrompt(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="dt-lora">Detailer LoRA</label>
                    <select
                      id="dt-lora"
                      value={dtLoraMode}
                      onChange={(e) =>
                        setDtLoraMode(e.target.value as "same" | "custom" | "none")
                      }
                    >
                      <option value="same">same as generation LoRA</option>
                      <option value="custom">different LoRA (HF URL)</option>
                      <option value="none">no LoRA (turbo only)</option>
                    </select>
                    {dtLoraMode === "custom" && (
                      <>
                        {characters.length > 0 && (
                          <select
                            className="dt-char-pick"
                            value=""
                            onChange={(e) => {
                              const c = characters.find((x) => x.id === e.target.value);
                              if (!c) return;
                              setDtLoraUrl(c.hf_url);
                              setDtLoraStrength(c.strength);
                              if (!dtPrompt.trim() && c.trigger) setDtPrompt(`${c.trigger}, `);
                            }}
                          >
                            <option value="">fill from a character…</option>
                            {characters.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <div className="custom-lora">
                          <input
                            type="text"
                            placeholder="public HF .safetensors URL"
                            value={dtLoraUrl}
                            onChange={(e) => setDtLoraUrl(e.target.value)}
                          />
                          <input
                            type="number"
                            step={0.05}
                            value={dtLoraStrength}
                            title="detailer LoRA strength"
                            onChange={(e) => setDtLoraStrength(Number(e.target.value))}
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div className="field row">
                    <div>
                      <label htmlFor="dt-steps">Steps</label>
                      <input
                        id="dt-steps"
                        type="number"
                        min={1}
                        max={30}
                        value={dtSteps}
                        onChange={(e) =>
                          setDtSteps(Math.min(30, Math.max(1, Number(e.target.value))))
                        }
                      />
                    </div>
                    <div>
                      <label htmlFor="dt-cfg">CFG</label>
                      <input
                        id="dt-cfg"
                        type="number"
                        min={0}
                        step={0.1}
                        value={dtCfg}
                        onChange={(e) => setDtCfg(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="field row">
                    <div>
                      <label htmlFor="dt-denoise">Denoise</label>
                      <input
                        id="dt-denoise"
                        type="number"
                        min={0.05}
                        max={1}
                        step={0.01}
                        value={dtDenoise}
                        onChange={(e) => setDtDenoise(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label htmlFor="dt-seed">Seed (-1 = random)</label>
                      <input
                        id="dt-seed"
                        type="number"
                        value={dtSeed}
                        onChange={(e) => setDtSeed(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="field row">
                    <div>
                      <label htmlFor="dt-sampler">Sampler</label>
                      <select
                        id="dt-sampler"
                        value={dtSampler}
                        onChange={(e) => setDtSampler(e.target.value)}
                      >
                        {activeOpts.samplers.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="dt-scheduler">Scheduler</label>
                      <select
                        id="dt-scheduler"
                        value={dtScheduler}
                        onChange={(e) => setDtScheduler(e.target.value)}
                      >
                        {activeOpts.schedulers.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field row">
                    <div>
                      <label htmlFor="dt-expand">Mask expand</label>
                      <input
                        id="dt-expand"
                        type="number"
                        min={0}
                        max={128}
                        value={dtExpand}
                        onChange={(e) => setDtExpand(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label htmlFor="dt-blur">Mask blur</label>
                      <input
                        id="dt-blur"
                        type="number"
                        min={0}
                        max={64}
                        value={dtBlur}
                        onChange={(e) => setDtBlur(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="dt-mp">
                      Face-pass resolution
                      <span className="dims-readout">{dtMp.toFixed(2)} MP</span>
                    </label>
                    <input
                      id="dt-mp"
                      type="number"
                      min={0.25}
                      max={MAX_MP}
                      step={0.05}
                      value={dtMp}
                      onChange={(e) =>
                        setDtMp(Math.min(MAX_MP, Math.max(0.25, Number(e.target.value))))
                      }
                    />
                  </div>
                </>
              )}
            </div>
          )}
          </>
          )}

          {outOfCredits && (
            <a href="/credits" className="buy-link">
              {process.env.NEXT_PUBLIC_PAYMENTS_ENABLED === "true"
                ? "Out of credits — buy more →"
                : "Out of credits — contact your admin"}
            </a>
          )}
          <button className="generate" onClick={() => queue()} disabled={!canQueue}>
            {mode === "video"
              ? videoOutOfCredits
                ? "Out of credits"
                : vidUploading
                  ? "Uploading…"
                  : !vidDrive || !vidRef
                    ? "Add a video + reference first"
                    : `Generate video${videoCost != null ? ` · ${videoCost} cr` : ""}`
              : outOfCredits
                ? "Out of credits"
                : (mode === "i2i" || mode === "faceswap") && !img
                  ? "Add an image first"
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
            {selecting ? (
              <span className="select-tools">
                <span className="muted">{selected.size} selected</span>
                <button
                  className="clear"
                  onClick={() => setSelected(new Set(doneJobs.map((j) => j.id)))}
                >
                  All
                </button>
                <button className="clear" onClick={() => setSelected(new Set())}>
                  None
                </button>
                <button
                  className="clear select-download"
                  disabled={selected.size === 0 || !!zipLabel}
                  onClick={downloadSelected}
                >
                  {zipLabel ?? `Download ${selected.size || ""}`}
                </button>
                <button
                  className="clear"
                  onClick={() => {
                    setSelecting(false);
                    setSelected(new Set());
                  }}
                >
                  Done
                </button>
              </span>
            ) : (
              <span className="select-tools">
                {doneJobs.length > 0 && (
                  <button
                    className="clear"
                    onClick={() => {
                      setSelecting(true);
                      setSelected(new Set());
                    }}
                  >
                    Select
                  </button>
                )}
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
              </span>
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
                  className={`card card--${job.status}${
                    selecting && selected.has(job.id) ? " card--picked" : ""
                  }`}
                  style={{ aspectRatio: `${job.width} / ${job.height}` }}
                >
                  {job.status === "done" && job.images?.[0] ? (
                    /\.(mp4|webm)(\?|$)/i.test(job.images[0]) ? (
                      <video
                        src={job.images[0]}
                        controls
                        loop
                        playsInline
                        onClick={selecting ? () => toggleSelected(job.id) : undefined}
                      />
                    ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={job.images[0]}
                      alt={job.prompt}
                      draggable={!selecting}
                      title={
                        selecting
                          ? "click to select"
                          : "drag onto the source image to reuse"
                      }
                      onClick={selecting ? () => toggleSelected(job.id) : undefined}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/uri-list", job.images![0]);
                        e.dataTransfer.setData("text/plain", job.images![0]);
                      }}
                    />
                    )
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
                  {selecting && job.status === "done" && job.images?.[0] && (
                    <button
                      type="button"
                      className={`card-select${selected.has(job.id) ? " on" : ""}`}
                      onClick={() => toggleSelected(job.id)}
                      title="select for download"
                    >
                      ✓
                    </button>
                  )}
                  <figcaption>
                    seed {job.seed}
                    {job.status === "done" &&
                      job.dbId &&
                      !/\.(mp4|webm)(\?|$)/i.test(job.images?.[0] ?? "") && (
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
                    {job.status === "done" &&
                      job.images?.[0] &&
                      !/\.(mp4|webm)(\?|$)/i.test(job.images[0]) && (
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
