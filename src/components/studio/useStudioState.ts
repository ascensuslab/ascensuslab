"use client";

// The Studio's store (StudioCtx): the live jobs feed, the Video tab's form (useWanVideo, exposed
// as `video`), Generate, Reuse, the gallery filter and the lightbox. Regions consume it via
// StudioCtx (see StudioNext.tsx).
// Redesign 2026-09 (docs/REDESIGN_2026-09.md §5 R1): `generate()` is the bar's one click —
// Gemini first when it has to look (useWanVideo.needsGemini), then the video; the gallery's
// filter is one of All · a character's name · Failed (`videoFilter`). The run ledger and its
// "All history" paging are gone (History has them).
//
// The SKY video generator was REMOVED 2026-09-24; the Video tab is Wan 3.0 character
// replacement on the user's own Atlas key. Old SKY rows keep their mode/params and stay readable
// everywhere; Reuse loads their clip + reference picture into the Wan 3.0 flow (see applyReuse).
// The image tabs (Compose / Engine / Faceswap, templates, LoRAs, the image submit) were REMOVED
// with the image pipeline on 2026-09-26 — archive/image-pipeline/README.md, tag
// image-pipeline-final. Old image rows stay readable in History; they have no Reuse.

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { dedupeJobs, type Job } from "@/lib/jobs";
import { toast } from "@/components/ui/feedback";
import { useJobsFeed } from "@/components/studio/useJobsFeed";
import { WanApiError, postWanVideo, useWanVideo } from "@/components/studio/useWanVideo";
import { estWanUsd } from "@/lib/pricing";

/** Studio › Video's filter pills: every video, one character's (by name), the failed ones. */
export type VideoFilter = { kind: "all" } | { kind: "failed" } | { kind: "character"; name: string };

const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

export type StudioStore = ReturnType<typeof useStudioState>;
export const StudioCtx = createContext<StudioStore | null>(null);
export function useStudio(): StudioStore {
  const ctx = useContext(StudioCtx);
  if (!ctx) throw new Error("useStudio outside StudioCtx");
  return ctx;
}

export function useStudioState() {
  const feed = useJobsFeed();
  const { jobs, setJobs, hydrateFilter, clearFailed } = feed;
  // the credit unit — the lightbox prices an old non-Wan row with it (BILLING_MODE "credits")
  const { cost } = useCredits();
  // The Video tab (Wan 3.0 character replacement): its whole form, the live
  // prompt and the reasons Generate is blocked.
  const video = useWanVideo();

  // ── ui state ──
  // The Video gallery always wants the user's last videos, whatever the mix.
  useEffect(() => {
    hydrateFilter("video");
  }, [hydrateFilter]);
  const [videoFilter, setVideoFilter] = useState<VideoFilter>({ kind: "all" });
  // Lightbox: the open job's REACT key (works for optimistic cards too).
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  // One Wan 3.0 video: the optimistic card (the label /api/video writes as the
  // row's prompt — "[video]" is what isVideoJob and History key on), then the
  // POST, patched onto the card. A PAID job on the user's own Atlas key, so
  // one at a time: `video.submitting` blocks Generate until the POST answers
  // (it uploads the clip and pictures to Atlas first).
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

  // ── reuse ──
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyReuse(row: any) {
    const p = (row.params ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    // A Wan 3.0 row restores its whole job — Gemini's outputs included, so the
    // same inputs compose the same prompt — and the character Subject 1 came
    // from (the row's character_id). SKY is gone (2026-09-24): an old SKY row's
    // driving clip + reference picture become the clip + Subject 1's face.
    if (row.mode === "video") {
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

    // Image and faceswap rows: the image pipeline was removed (2026-09-26). Every Reuse
    // affordance on them is gone or disabled; this catches a stale ?reuse= link.
    toast({ title: "Images were removed on 2026-09-26", detail: "this row stays viewable in History, but can't be reused" });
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

  // ?reuse= param (the Notes hand-off from Describe is useWanVideo's).
  useEffect(() => {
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
    // "Clear failed" (phase-ah, 2026-09-26): dismiss every failed row; resolves to the count
    clearFailed,
    // the credit unit (old non-Wan rows in the lightbox)
    cost,
    // the Video tab (Wan 3.0)
    video,
    // Generate + Reuse
    generate,
    reuseById,
    // ui
    videoFilter,
    setVideoFilter,
    lightboxId,
    setLightboxId,
  };
}
