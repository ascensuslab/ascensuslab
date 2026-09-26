"use client";

// The new studio's store: every piece of generation state + the actions that
// drive it, ported from StudioWorkspace with state GROUPED (gen/source/video/
// templates/ui) instead of ~70 useStates. Logic is a faithful port — the
// bodies built for /api/generate are unchanged; /api/video's (Wan 3.0) comes
// from useWanVideo.queue().
// Regions consume this via StudioCtx (see StudioNext.tsx).
// Redesign 2026-09 (docs/REDESIGN_2026-09.md §5 R1): the Studio opens on Video;
// `generate()` is the bar's one click — Gemini first when it has to look
// (useWanVideo.needsGemini), then the video; the gallery's filter is one of All ·
// a character's name · Failed (`videoFilter`). The run ledger and its "All
// history" paging are gone (History has them).
//
// Faceswap + face detailer were REMOVED (Daniel, 2026-08-22; faceswap came
// back as a beta tab 2026-08-26). The SKY video generator was REMOVED
// 2026-09-24; the Video tab is Wan 3.0 character replacement on the user's
// own Atlas key (state in useWanVideo, exposed here as `video`). Old SKY rows
// keep their mode/params and stay readable everywhere; Reuse loads their clip
// + reference picture into the Wan 3.0 flow (see applyReuse).

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { useDevMode } from "@/lib/useDevMode";
import { takePromptHandoff } from "@/lib/handoff";
import { MAX_MP, RATIOS, computeDims } from "@/lib/dims";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS, LORAS } from "@/lib/options";
import { dedupeJobs, type Job } from "@/lib/jobs";
import {
  deleteTemplateApi,
  fetchTemplates,
  saveTemplateApi,
  type Template,
  type TemplateFields,
} from "@/lib/templates";
import { toast } from "@/components/ui/feedback";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { useJobsFeed } from "@/components/studio/useJobsFeed";
import { WanApiError, postWanVideo, useWanVideo } from "@/components/studio/useWanVideo";
import { estWanUsd } from "@/lib/pricing";
import { uploadFile } from "@/lib/uploadClient";
import type { FaceswapCharacter, FswExtraLora } from "@/lib/faceswap";

export type StudioTab = "compose" | "engine" | "faceswap" | "video";
export type GalleryFilterState = "all" | "images" | "video" | "failed";
/** Studio › Video's filter pills: every video, one character's (by name), the failed ones. */
export type VideoFilter = { kind: "all" } | { kind: "failed" } | { kind: "character"; name: string };

// Dev mode (2026-09-25c): the image features are off unless the account turned
// dev mode on — the Studio is Video only, and image/faceswap Reuse stops here.
export const IMAGES_OFF = "Images are switched off — dev mode only.";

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

export type StudioStore = ReturnType<typeof useStudioState>;
export const StudioCtx = createContext<StudioStore | null>(null);
export function useStudio(): StudioStore {
  const ctx = useContext(StudioCtx);
  if (!ctx) throw new Error("useStudio outside StudioCtx");
  return ctx;
}

export function useStudioState() {
  const feed = useJobsFeed();
  const { jobs, setJobs, patch, hydrateFilter } = feed;
  const { credits, cost, email, displayName } = useCredits();
  // The Video tab (Wan 3.0 character replacement): its whole form, the live
  // prompt and the reasons Generate is blocked.
  const video = useWanVideo();
  // The layout renders pages only once the flag loaded, so this is settled at mount.
  const { images } = useDevMode();

  // ── grouped state ──
  const [gen, setGenState] = useState<GenState>({
    prompt: "",
    negativePrompt: "",
    seed: -1,
    // Daniel's standard recipe (2026-08-22) — but t2i runs 12 steps, NOT the
    // templates' 10: res_2s + sgm_uniform · cfg 1.2 · turbo 0.85 · 2 MP
    steps: 12,
    cfg: 1.2,
    denoise: 1,
    sampler: "res_2s",
    scheduler: "sgm_uniform",
    turboLoraStrength: 0.85,
    mp: 2,
    ratioIdx: 1, // 3:4
    portrait: true,
    preserveRatio: true,
    imgMode: "t2i",
  });
  const setGen = (p: Partial<GenState>) => setGenState((s) => ({ ...s, ...p }));

  const [loras, setLoras] = useState<LoraRow[]>([]);
  const [customLora, setCustomLora] = useState("");
  const [customLoraStrength, setCustomLoraStrength] = useState(1);

  const [img, setImg] = useState<SourceImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);

  const [describePrefix, setDescribePrefix] = useState("");
  const [describeFeatures, setDescribeFeatures] = useState("");
  const [describing, setDescribing] = useState(false);

  const [templates, setTemplates] = useState<Template[]>([]);
  const [templatesMigrationPending, setTemplatesMigrationPending] = useState(false);
  const [activeTemplateId, setActiveTemplateId] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  // ── ui state ──
  // The Studio opens on Video (redesign 2026-09: video-first). Without dev mode
  // it is Video only: the tab is pinned to "video" (also if dev mode goes off
  // mid-session) and setTab never lands elsewhere.
  const [tabState, setTabState] = useState<StudioTab>("video");
  const tab: StudioTab = images ? tabState : "video";
  // where the Image tabs were left, so Video round-trips restore it (dev mode)
  const [lastImageTab, setLastImageTab] = useState<Exclude<StudioTab, "video">>("compose");
  const setTab = (t: StudioTab) => {
    if (!images && t !== "video") return;
    if (t !== "video") setLastImageTab(t);
    setTabState(t);
  };

  // ── faceswap (beta) — target image is the SHARED source slot (s.img) ──
  const [fswChar, setFswChar] = useState<FaceswapCharacter>({
    lora: "",
    strength: 1,
    trigger: "",
    charId: null,
  });
  const [fswOverrides, setFswOverrides] = useState<Record<string, unknown>>({});
  const [fswExtras, setFswExtras] = useState<FswExtraLora[]>([]);
  const [filter, setFilter] = useState<GalleryFilterState>("all");
  // Video/Images tab → backfill the pool with that kind (once per kind); the
  // Video gallery always wants the user's last videos, whatever the mix
  useEffect(() => {
    hydrateFilter("video");
    hydrateFilter(filter);
  }, [hydrateFilter, filter]);
  const [videoFilter, setVideoFilter] = useState<VideoFilter>({ kind: "all" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [batchCount, setBatchCount] = useState(1);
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

  // ── derived ──
  const mode: "t2i" | "i2i" | "faceswap" | "video" =
    tab === "faceswap" ? "faceswap" : tab === "video" ? "video" : gen.imgMode;

  const ratio = RATIOS[gen.ratioIdx];
  const isSquare = ratio.w === ratio.h;
  // The w > 0 guard matters: applyUrlSource stores {w:0,h:0} when the image
  // fails to load (dead R2 object, hotlink block) — 0/0 through computeDims is
  // NaN dims. Fall back to the ratio picker instead.
  const usingSourceRatio =
    mode === "i2i" && gen.preserveRatio && !!img && img.w > 0 && img.h > 0;
  const dims = usingSourceRatio
    ? computeDims(gen.mp, { w: img!.w, h: img!.h }, true)
    : computeDims(gen.mp, ratio, isSquare ? true : gen.portrait);
  const actualMp = ((dims.width * dims.height) / 1_000_000).toFixed(2);

  const activeTemplate = templates.find((t) => t.id === activeTemplateId) ?? null;

  const outOfCredits = credits !== null && credits < cost * batchCount;
  const canQueue =
    mode === "video"
      ? video.blockers.length === 0 // BYOK: Atlas bills the user's key, no credits move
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
      const url = await uploadFile(file);
      setImg((prev) => (prev ? { ...prev, value: url } : prev));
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
  // Templates are an image feature: never fetched without dev mode (the route
  // answers 403 then); turning dev mode on fetches them.
  useEffect(() => {
    if (!images) return;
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
  }, [images]);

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

  // Full load: quick-fill + the sampler recipe. Direct state sets —
  // deliberately not a mode switch (that resets denoise). MODE-AWARE
  // (Daniel 2026-08-22): a template's steps/denoise are its i2i recipe — in
  // t2i they'd be wrong, so t2i keeps denoise 1 and its 12-step rule and takes
  // only the shared fields (cfg/sampler/scheduler/turbo/mp + character).
  function loadTemplate(t: Template) {
    applyTemplateFields(t.id);
    const p: Partial<GenState> = {};
    if (gen.imgMode === "t2i") {
      p.steps = 12;
      p.denoise = 1;
    } else {
      if (t.steps != null) p.steps = t.steps;
      if (t.denoise != null) p.denoise = Number(t.denoise);
    }
    if (t.cfg != null) p.cfg = Number(t.cfg);
    if (t.turbo_lora_strength != null) p.turboLoraStrength = Number(t.turbo_lora_strength);
    if (t.mp != null && Number(t.mp) >= 0.25) p.mp = Math.min(MAX_MP, Number(t.mp));
    if (t.sampler && KSAMPLER_SAMPLERS.includes(t.sampler)) p.sampler = t.sampler;
    if (t.scheduler && KSAMPLER_SCHEDULERS.includes(t.scheduler)) p.scheduler = t.scheduler;
    setGen(p);
    toast({ kind: "ok", title: `Loaded "${t.name}"`, detail: "full recipe applied" });
  }

  // What a template captures — Daniel's exact list (see StudioWorkspace).
  // steps/denoise are the template's I2I recipe, so they mirror loadTemplate's
  // mode-awareness: in t2i the studio holds 12/1 (the t2i rule), which must
  // never become a template's recipe — denoise 1 makes i2i ignore its source.
  // Saving from t2i therefore keeps the stored pair on overwrite, and falls
  // back to the standard recipe (10 / 0.67, Daniel 2026-08-23) on a NEW save.
  function currentTemplateFields(existing?: Template): TemplateFields {
    const keepRecipe = gen.imgMode === "t2i";
    return {
      hfUrl: customLora.trim(),
      strength: customLoraStrength,
      trigger: describePrefix.trim().replace(/,\s*$/, ""),
      features: describeFeatures.trim(),
      steps: keepRecipe ? (existing?.steps ?? 10) : gen.steps,
      cfg: gen.cfg,
      denoise: keepRecipe
        ? existing?.denoise != null
          ? Number(existing.denoise)
          : 0.67
        : gen.denoise,
      sampler: gen.sampler,
      scheduler: gen.scheduler,
      turboLoraStrength: gen.turboLoraStrength,
      mp: gen.mp,
    };
  }

  async function saveTemplate(existing?: Template) {
    const fields = currentTemplateFields(existing);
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
      body:
        gen.imgMode === "t2i"
          ? "The template's saved settings are replaced with what's in the studio now — except steps and denoise, which stay as saved because you're in text-to-image. Past batches keep their snapshot."
          : "The template's saved settings are replaced with what's in the studio now. Past batches keep their snapshot.",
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

  // ── submit ──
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

  // One Wan 3.0 video: the optimistic card (the label /api/video writes as the
  // row's prompt — "[video]" is what isVideoJob and History key on), then the
  // POST, patched onto the card like queueOne. A PAID job on the user's own
  // Atlas key, so one at a time: `video.submitting` blocks Generate until the
  // POST answers (it uploads the clip and pictures to Atlas first).
  function queueVideo() {
    // The card's id is also the row's (sent as `id`): /api/video inserts the
    // row under it, so the Realtime INSERT heard while the files upload merges
    // into this card (dbId) instead of showing a second one.
    const id = crypto.randomUUID();
    const body = video.queue(id);
    if (!body) return;
    const job: Job = {
      id,
      dbId: id,
      seed: body.settings.seed ?? 0,
      prompt: video.label,
      width: video.dims.width,
      height: video.dims.height,
      status: "submitting",
      startedAt: Date.now(),
      mode: "video",
      model: "wan3",
      params: {
        wan: true,
        atlasUsd: estWanUsd(video.duration, video.resolution),
        settings: { resolution: video.resolution, duration: video.duration },
      },
    };
    setJobs((prev) => [job, ...prev]);
    video.setSubmitting(true);
    postWanVideo(body)
      .then((data) => {
        video.markAnalysisBilled();
        setJobs((prev) =>
          dedupeJobs(
            prev.map((j) =>
              j.id === job.id
                ? {
                    ...j,
                    dbId: data.generationId,
                    jobRef: data.jobRef,
                    status: j.status === "submitting" ? "queued" : j.status,
                  }
                : j,
            ),
          ),
        );
        toast({
          kind: "ok",
          title: "Video sent to Wan 3.0",
          detail: "it usually takes 2–4 minutes and keeps running if you close the page",
        });
        creditsChanged();
      })
      .catch((e) => {
        // A 400/428 created no row: the card goes. A later failure left a
        // failed row under this card's id — once the row merged in (the card
        // is past "submitting") this IS the row's card, so it stays and shows
        // the failure; a card that never heard the row goes, and the row's
        // own Realtime events add it back.
        setJobs((prev) => prev.filter((j) => j.id !== job.id || j.status !== "submitting"));
        const status = e instanceof WanApiError ? e.status : 0;
        if (status === 428) {
          video.setKeyMeta({ set: false, last4: null });
          setTab("video");
          video.openKeyPanel();
          toast({ title: "Save your Atlas key first", detail: "open the Account menu · Atlas key" });
        } else if (status === 400) {
          toast({ title: "Wan can't take this job as it stands", detail: e.message });
        } else {
          toast({
            title: "The video could not be started",
            detail: e instanceof Error ? e.message : String(e),
          });
        }
      })
      .finally(() => video.setSubmitting(false));
  }

  // Studio › Video's Generate (the bar's one click, ⌘⏎): when Gemini has to look
  // first (on, the prompt not hand-edited, the analysis missing or out of date)
  // it runs, then the video is queued from the NEXT render — the one that holds
  // the analysis (queueVideo reads the form of the render it belongs to). A failed
  // analysis stops here: its error shows in the gear sheet, no video is sent.
  const queueAfterAnalysis = useRef(false);
  const [analysisTick, setAnalysisTick] = useState(0);
  async function generate() {
    if (video.blockers.length || video.analyzing) return;
    if (!video.needsGemini) {
      queueVideo();
      return;
    }
    const ok = await video.analyze();
    if (!ok) {
      toast({ title: "Prompt enhance failed", detail: "nothing was generated · the reason is in the gear sheet" });
      return;
    }
    queueAfterAnalysis.current = true;
    setAnalysisTick((n) => n + 1);
  }
  useEffect(() => {
    if (!queueAfterAnalysis.current) return;
    queueAfterAnalysis.current = false;
    if (video.needsGemini) {
      // the inputs changed while Gemini looked: its answer is already out of date
      toast({ title: "The inputs changed while the prompt was being enhanced", detail: "press Generate again" });
      return;
    }
    if (video.blockers.length) {
      toast({ title: "Not generated", detail: video.blockers[0] });
      return;
    }
    queueVideo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisTick]);

  // The footer CTA. batchCount > 1 = the design's "Generate 4": N independent
  // submits (each -1 seed resolves fresh server-side). Faceswap and video
  // ignore the count.
  function queue(promptOverride?: string) {
    if (!canQueue) return;
    if (mode === "video") {
      queueVideo();
      return;
    }
    if (!images) return; // image modes are dev-mode only (the server refuses them too)
    const effPrompt = promptOverride ?? gen.prompt;
    const n = mode === "faceswap" ? 1 : Math.max(1, Math.min(8, batchCount));
    for (let i = 0; i < n; i++) queueOne(effPrompt);
  }

  // ── reuse ──
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyReuse(row: any) {
    const p = (row.params ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    // Video rows never touch the image composer (their sampler_backend "sky"
    // would false-positive the removed-engine caveat below). A Wan 3.0 row
    // restores its whole job — Gemini's outputs included, so the same inputs
    // compose the same prompt — and the character Subject 1 came from (the
    // row's character_id). SKY is gone (2026-09-24): an old SKY row's
    // driving clip + reference picture become the clip + Subject 1's face.
    if (row.mode === "video") {
      setTab("video");
      if (p.wan) {
        video.loadJob(p.job, p.settings, p.analysis, row);
        toast({
          kind: "ok",
          title: "Wan 3.0 inputs restored",
          detail:
            p.seed != null
              ? `seed ${p.seed} · the same inputs compose the same prompt`
              : "the same inputs compose the same prompt · the seed was random",
        });
      } else if (p.videoUrl || p.imageUrl) {
        video.loadSky(p.videoUrl, p.imageUrl);
        const missing = [!p.videoUrl && "the clip", !p.imageUrl && "a face picture"].filter(Boolean);
        toast({
          title: "SKY was removed — inputs loaded into the Wan 3.0 flow",
          detail: missing.length
            ? `add ${missing.join(" and ")}; the reference picture is Subject 1's face`
            : "the driving clip is the clip and the reference picture is Subject 1's face — check the rest, then Generate",
        });
      } else {
        toast({ title: "Nothing to reuse", detail: "this video predates input storage" });
      }
      return;
    }

    // Image + faceswap rows restore into the Image tabs — dev mode only. The
    // one guard every Reuse path goes through (Lightbox, Ledger, History,
    // Bulk lightbox, monitor rows, ?reuse=): no tab change, just the notice.
    if (!images) {
      toast({ title: IMAGES_OFF });
      return;
    }

    // Faceswap rows (back as a beta Image tab, 2026-08-26) restore the whole
    // tab: target image + character + overrides + extras — params.faceswap
    // carries the resolved seed, so the exact inputs reproduce the swap.
    if (row.mode === "faceswap") {
      const fnotices: string[] = [];
      setTab("faceswap");
      if (p.imageUrl) {
        applyUrlSource(p.imageUrl);
      } else {
        setImg(null);
        fnotices.push("this generation predates source-image storage — add a target image to re-run");
      }
      setFswChar({
        lora: p.characterLora ?? "",
        strength: p.characterLoraStrength ?? 1,
        trigger: p.triggerWord ?? "",
        charId: null,
      });
      setFswOverrides((p.faceswap ?? {}) as Record<string, unknown>);
      setFswExtras(
        ((p.extraLoras ?? []) as { name?: string; strength?: number }[])
          .filter((l) => l && typeof l.name === "string")
          .map((l) => ({
            id: crypto.randomUUID(),
            name: l.name as string,
            strength: Number.isFinite(l.strength) ? (l.strength as number) : 1,
          })),
      );
      if (fnotices.length) toast({ title: "Reused with caveats", detail: fnotices.join("; ") });
      else
        toast({
          kind: "ok",
          title: "Faceswap inputs restored",
          detail: `seed ${p.seed ?? "?"} will reproduce this swap`,
        });
      return;
    }

    const notices: string[] = [];
    const rowMode: "t2i" | "i2i" = row.mode === "i2i" ? "i2i" : "t2i";
    if (
      row.mode === "grid" ||
      row.model === "turbo" ||
      (row.sampler_backend && row.sampler_backend !== "basic")
    ) {
      notices.push(
        "This ran on a removed engine (turbo / ClownsharK / grid) — settings restored onto the standard generator.",
      );
    }
    setTab("compose");
    const g: Partial<GenState> = {
      imgMode: rowMode,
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
    const ratioRestored = Boolean(p.width && p.height);
    if (ratioRestored) {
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

    if (rowMode === "i2i") {
      if (p.imageUrl) {
        // Only hand dims to the restored ratio when there WAS one — otherwise
        // let them follow the source image rather than whatever ratio the
        // studio happened to be on.
        g.preserveRatio = !ratioRestored;
        applyUrlSource(p.imageUrl);
      } else {
        setImg(null);
        notices.push("this generation predates source-image storage — add an image to re-run");
      }
    } else {
      setImg(null);
    }
    setGen(g);
    const rowLoras = ((p.loras ?? []) as { name: string; strength: number }[]).filter(
      (l) => l && typeof l.name === "string",
    );
    setLoras(
      rowLoras.slice(0, MAX_LORAS).map((l) => ({
        id: crypto.randomUUID(),
        name: l.name,
        strength: Number.isFinite(l.strength) ? l.strength : 1,
      })),
    );
    setCustomLora(p.customLoraUrl ?? "");
    setCustomLoraStrength(p.customLoraStrength ?? 1);

    // ~217 rows ran a second face pass. Without it the same seed no longer
    // reproduces the image, so this can't be reported as an exact restore.
    if (p.detailer) {
      notices.push(
        "this ran a face-detailer pass, which has been removed — the same seed will now render without it",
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

  // ?reuse= param + /describe prompt handoff (the Notes hand-off is useWanVideo's).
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
    // grouped state
    gen,
    setGen,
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
    // the Video tab (Wan 3.0)
    video,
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
    generate,
    // reuse + pin
    reuseById,
    // ui
    tab,
    setTab,
    lastImageTab,
    filter,
    setFilter,
    videoFilter,
    setVideoFilter,
    selectedId,
    setSelectedId,
    batchCount,
    setBatchCount,
    zipLabel,
    setZipLabel,
    galleryCols,
    setGalleryCols,
    lightboxId,
    setLightboxId,
  };
}
