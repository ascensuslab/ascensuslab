"use client";

// The Bulk › Carousels monitor's lightbox (2026-10-04): THE MediaLightbox shell, one item per photo (← → move
// between photos, in the rows' order), each photo drawn as the Studio draws a carousel (components/carousel/
// CarouselLightbox — Slice B's, shared): the stage = the stacked strip, the original first (a 6 px dot), then the
// slides by idx, the picked one whole at 3:4 and "n / N" under it; the rail = who + date · this slide (its name,
// its pose sentence) · the photo (shot type) · Face (the reference + faceLine) · Kept · Slides and poses · cost ·
// file; the foot = "↓ Download all · zip · N" (this photo: the original first, untouched), "↓ This slide",
// "↺ Retry slide" (a declined / failed slide — the engine's retrySlide). ↑ ↓ / 0–9 pick (0 = the original).
// A photo not sent yet / whose reading failed shows its state word with the rail as it stands. Opened from a
// row's slide k as "<itemId>#k" (carouselLightboxId).

import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { CarouselFoot, CarouselRail, CarouselStage, pickUrl, useCarouselStage, type CarouselFrame } from "@/components/carousel/CarouselLightbox";
import { photoId } from "@/components/bulk/PhotoGrid";
import { shortId } from "@/components/bulk/bulkDerive";
import type { CarouselBatchView } from "@/components/bulk/batchData";
import type { GenRow, ItemRow } from "@/components/bulk/batchEngineCore";
import { carouselItemView, type CarouselItemView } from "@/components/bulk/carouselRowView";
import { photoName } from "@/components/bulk/swapRowView";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import { rowToJob, type Job } from "@/lib/jobs";
import { CAROUSEL_MODE } from "@/lib/carousel/types";

type Entry = { item: ItemRow; view: CarouselItemView; frame: CarouselFrame; pick: number };

/** A slide row as the feed's Job (rowToJob — the Studio's lightbox reads Jobs). */
const jobOf = (g: GenRow): Job =>
  rowToJob({
    id: g.id,
    provider_job_id: g.provider_job_id ?? null,
    status: g.status,
    prompt: g.prompt,
    mode: CAROUSEL_MODE,
    model: null,
    params: g.params,
    image_urls: g.image_urls,
    error: g.error,
    created_at: g.created_at,
    completed_at: g.completed_at,
  });

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export default function CarouselBulkLightbox({
  e,
  v,
  openId,
  onOpen,
  avatar,
  onRetrySlide,
}: {
  e: BatchEngine;
  v: CarouselBatchView;
  /** "<itemId>" or "<itemId>#k" (slide k) — null = closed */
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** the character's picture (useBatchCharacter) — the rail's who */
  avatar: string | null;
  onRetrySlide: (generationId: string) => void;
}) {
  const stage = useCarouselStage(openId);
  const cancelled = e.batch?.status === "cancelled";
  const byId = new Map<string, Entry>();
  const items: LightboxItem[] = [...e.items]
    .sort((a, b) => a.idx - b.idx)
    .map((it): LightboxItem => {
      const view = carouselItemView(it, e.gens);
      const frame: CarouselFrame = { photoUrl: it.source_url, slides: view.slides.map((s) => jobOf(s.gen)) };
      const pick = stage.pickOf(it.id, frame);
      byId.set(it.id, { item: it, view, frame, pick });
      const shown = view.slides.length > 0 && view.state !== "failed";
      return {
        id: it.id,
        url: shown ? pickUrl(frame, pick) || it.source_url : undefined,
        thumb: view.slides.find((s) => s.gen.status === "completed")?.gen.image_urls?.[0] ?? it.source_url,
        video: false,
        statusWord:
          view.state === "failed"
            ? `Couldn't read the photo · nothing sent — ${view.error ?? ""}`
            : view.state === "unsent"
              ? cancelled
                ? "never sent"
                : "not sent yet"
              : "working…",
      };
    });
  const want = openId ? openId.split("#")[0] : null;
  const openKey = want && byId.has(want) ? want : openId;
  const openEntry = openKey ? byId.get(openKey) : undefined;
  const who = { name: v.characterName, face: avatar ?? v.faceUrl ?? "" };

  return (
    <MediaLightbox
      items={items}
      openId={openKey}
      onOpen={onOpen}
      topLeft={(it) => {
        const en = byId.get(it.id);
        return en ? photoId(en.item.idx) : "····";
      }}
      kindLabel={(it) => {
        const en = byId.get(it.id);
        return en ? `${photoName(en.item)} · carousel · ${en.frame.slides.length || v.slides} slides` : "carousel";
      }}
      topContext={`${v.characterName || "batch"} · batch ${shortId(e.batchId)}`}
      renderRail={(it) => {
        const en = byId.get(it.id);
        if (!en || !en.frame.slides.length) return null;
        return <CarouselRail frame={en.frame} pick={en.pick} onPick={stage.setPick} who={who} faceUrl={v.faceUrl ?? ""} />;
      }}
      railFoot={(it) => {
        const en = byId.get(it.id);
        if (!en || !en.frame.slides.length) return null;
        return (
          <CarouselFoot
            frame={en.frame}
            pick={en.pick}
            zipName={`${slug(v.characterName) || "carousel"}-${photoId(en.item.idx)}`}
            onRetry={cancelled || en.view.state === "failed" ? undefined : (j) => onRetrySlide(j.dbId ?? j.id)}
          />
        );
      }}
      renderMedia={(it) => {
        const en = byId.get(it.id);
        if (!en || !en.frame.slides.length || en.view.state === "failed") return null;
        return <CarouselStage frame={en.frame} pick={en.pick} onPick={stage.setPick} />;
      }}
      extraKeys={(ev, it) => {
        const en = byId.get(it.id);
        if (!en || !en.frame.slides.length) return false;
        return stage.keys(ev, en.frame, en.pick);
      }}
      railDefaultOpen
      keysLine={openEntry?.frame.slides.length ? stage.keysLine(openEntry.frame) : "← → · i · esc"}
    />
  );
}
