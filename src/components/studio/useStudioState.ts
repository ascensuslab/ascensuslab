"use client";

// The Studio's store (StudioCtx): the live jobs feed, the Video tab's form (useWanVideo, exposed
// as `video`), Generate, Reuse, the gallery filter and the lightbox. Regions consume it via
// StudioCtx (see StudioNext.tsx).
// Redesign 2026-09 (docs/REDESIGN_2026-09.md §5 R1): `generate()` is the bar's one click —
// Gemini first when it has to look (useWanVideo.needsGemini), then the video, both on the
// inputs frozen at the click (video.snapshot(), 2026-09-26); the gallery's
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
import { dedupeJobs } from "@/lib/jobs";
import { toast } from "@/components/ui/feedback";
import { useJobsFeed } from "@/components/studio/useJobsFeed";
import {
  WanApiError,
  buildPostBody,
  postWanVideo,
  useWanVideo,
  type WanSnapshot,
} from "@/components/studio/useWanVideo";
import type { WanAnalyzeResult } from "@/lib/wan/types";
import { estWanUsd } from "@/lib/pricing";
import { isUnsent, type JobStage, type StudioJob } from "@/components/studio/studioJobs";
import { clipPalette } from "@/components/studio/cardTint";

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
  const { jobs, setJobs, hydrateFilter } = feed;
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

  // One Wan 3.0 video (instant feedback, 2026-09-26): the optimistic card appears on the
  // Generate click — stage "enhancing" while the prompt enhance runs, "sending" while the POST
  // is in flight — then the POST's answer is patched onto it. The card's label is the one
  // /api/video writes as the row's prompt ("[video]" is what isVideoJob and History key on).
  // A PAID job on the user's own Atlas key, so one at a time: the enhance (`video.analyzing`)
  // and then `video.submitting` block Generate until the POST answers (it uploads the clip and
  // pictures to Atlas first). A card that fails before the server took it turns into the failed
  // tile with the reason (`unsent`: no row exists; ✕ or "Clear failed" drops it).
  // A sent job is sent (Daniel, 2026-09-26): everything the job needs is frozen at the click
  // (video.snapshot()); the enhance and the POST use that snapshot only, so what the user does
  // in the bar meanwhile (Notes, pictures, a hand edit) belongs to the next job.
  // `inFlight` closes the one-render gap between the enhance ending and `submitting` starting.
  const inFlight = useRef(false);
  const patchCard = (id: string, next: Partial<StudioJob>) =>
    setJobs((prev) => prev.map((j) => (j.id === id ? ({ ...j, ...next } as StudioJob) : j)));
  /** The card could not be sent: the failed tile with the verbatim reason (nothing charged). */
  const failCard = (id: string, reason: string) =>
    patchCard(id, { status: "error", error: reason, stage: undefined, unsent: true });

  /** The card's own params: the snapshot's length, resolution and people. */
  const cardParams = (snap: WanSnapshot) => ({
    wan: true,
    atlasUsd: estWanUsd(snap.duration, snap.resolution),
    settings: { resolution: snap.resolution, duration: snap.duration },
    ...(snap.characterIds.some(Boolean) ? { characterIds: [...snap.characterIds] } : {}),
  });

  function addCard(id: string, stage: JobStage, snap: WanSnapshot) {
    // The card's id is also the row's (sent as `id`): /api/video inserts the
    // row under it, so the Realtime INSERT heard while the files upload merges
    // into this card (dbId) instead of showing a second one.
    const job: StudioJob = {
      id,
      dbId: id,
      seed: snap.settings.seed ?? 0,
      prompt: snap.label,
      width: snap.dims.width,
      height: snap.dims.height,
      status: "submitting",
      startedAt: Date.now(),
      mode: "video",
      model: "wan3",
      // the chip names the character(s) at once (the row brings the same ids)
      characterId: snap.characterIds[0] ?? null,
      params: cardParams(snap),
      stage,
    };
    setJobs((prev) => [job, ...prev]);
    // the card's tint (card 5a): the snapshot's clip — this browser's preview when it still has
    // one (not for a clip cut on the server: the preview is the uncut file), else our storage
    // URL — read once; unreadable → the tile's neutral stone tones
    const clip = snap.ui.clip;
    const src = (!clip?.originalUrl && clip?.preview) || clip?.url || "";
    void clipPalette(src).then((palette) => {
      if (palette) patchCard(id, { palette });
    });
  }

  /** Send the snapshot with `analysis` (its own on the no-enhance path, the fresh one after
   *  prompt enhance — `sig` = what that analysis was made for, `billed` = its cost rode along
   *  already). Reads nothing of the live form. */
  function queueVideo(id: string, snap: WanSnapshot, analysis: WanAnalyzeResult | null, sig: string, billed: boolean) {
    const built = buildPostBody(id, snap, analysis, sig, billed);
    if ("error" in built) {
      failCard(id, `not sent: ${built.error}`);
      toast({ title: "Not generated", detail: built.error });
      inFlight.current = false;
      return;
    }
    const { body } = built;
    patchCard(id, { stage: "sending", seed: body.settings.seed ?? 0 });
    video.setSubmitting(true);
    postWanVideo(body)
      .then((data) => {
        if (body.analysisUsd) video.markAnalysisBilled(analysis);
        setJobs((prev) =>
          dedupeJobs(
            prev.map((j) =>
              j.id === id
                ? ({
                    ...j,
                    dbId: data.generationId,
                    jobRef: data.jobRef,
                    status: j.status === "submitting" ? "queued" : j.status,
                    stage: undefined,
                  } as StudioJob)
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
        const status = e instanceof WanApiError ? e.status : 0;
        const reason = e instanceof Error ? e.message : String(e);
        // Before the row was heard (the card still "submitting"): 400 / 409 / 428 / most 5xx
        // created no row — the card turns into the failed tile (`unsent`, ✕ drops it). A 502
        // failed the row it had inserted under this card's id, so that card IS the row's card:
        // failed, without `unsent`. Once the row merged in (Realtime, the card past
        // "submitting") the row speaks: a 502 / 4xx shows the failure now; any other error
        // (e.g. the 500 "submitted to Atlas but could not be recorded" — that job RUNS) only
        // drops the stage, and the row's own events carry on.
        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== id) return j;
            const settled = j.status === "done" || j.status === "error";
            const heard = j.status !== "submitting";
            const fails = !settled && (!heard || status === 502 || (status >= 400 && status < 500));
            return {
              ...j,
              stage: undefined,
              ...(fails
                ? {
                    status: "error",
                    error: status === 428 ? "save your Atlas key first" : reason,
                    ...(!heard && status !== 502 ? { unsent: true } : {}),
                  }
                : {}),
            } as StudioJob;
          }),
        );
        if (status === 428) {
          video.setKeyMeta({ set: false, last4: null });
          video.openKeyPanel();
          toast({ title: "Save your Atlas key first", detail: "open the Account menu · Atlas key" });
        } else if (status === 400) {
          toast({ title: "Wan can't take this job as it stands", detail: reason });
        } else {
          toast({ title: "The video could not be started", detail: reason });
        }
      })
      .finally(() => {
        video.setSubmitting(false);
        inFlight.current = false;
      });
  }

  // Studio › Video's Generate (the bar's one click, ⌘⏎): the job is frozen now (the snapshot)
  // and its card appears. When the prompt has to be enhanced first (on, the prompt not
  // hand-edited, the analysis missing or out of date) that runs on the snapshot, then the
  // snapshot is sent with its answer. A failed enhance stops here: the card shows the reason
  // (also in the gear sheet), no video is sent.
  async function generate() {
    if (inFlight.current || video.analyzing || video.submitting) return;
    const snap = video.snapshot();
    if (snap.blockers.length) return;
    inFlight.current = true;
    const id = crypto.randomUUID();
    if (!snap.needsGemini) {
      addCard(id, "sending", snap);
      queueVideo(id, snap, snap.analysis, snap.analysisSig, snap.analysisBilled);
      return;
    }
    addCard(id, "enhancing", snap);
    const res = await video.analyze(snap);
    if (!res.ok) {
      inFlight.current = false;
      failCard(id, `prompt enhance failed: ${res.error}`);
      toast({ title: "Prompt enhance failed", detail: "nothing was generated · the reason is in the gear sheet" });
      return;
    }
    // a fresh answer for exactly these inputs: never billed yet
    queueVideo(id, snap, res.analysis, snap.sig, false);
  }

  /** ✕ on a card that never reached the server (no row to clear). */
  const dismissCard = (id: string) => setJobs((prev) => prev.filter((j) => j.id !== id || !isUnsent(j)));
  /** "Clear failed": the route clears the failed rows; the unsent cards (no row) go with them. */
  async function clearFailed(): Promise<number> {
    const local = jobs.filter((j) => j.status === "error" && isUnsent(j)).length;
    const n = await feed.clearFailed();
    if (local) setJobs((prev) => prev.filter((j) => !(j.status === "error" && isUnsent(j))));
    return n + local;
  }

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
    // "Clear failed" (phase-ah, 2026-09-26): dismiss every failed row (and every unsent card);
    // resolves to the count
    clearFailed,
    // ✕ on an unsent failed card (instant feedback, 2026-09-26)
    dismissCard,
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
