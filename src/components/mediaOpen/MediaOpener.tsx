"use client";

// FI1 · the file a copied id names, in the Lightbox where you are (2026-12-17 — Bartolic: "when I search for it and open
// it, it opens Lightbox, probably, and I should be able to see how it was generated, or open it in Studio"). Mounted once
// in AppShell; Search's Pictures and videos row calls openMedia(id) (the palette, the phone screen). GET /api/media/open
// answers the row (lib/findByIdServer.ts); the Lightbox shows it with its Details:
//   - a generations row = the Feed's own item (feedItems openedItemsOf → lightboxItemsOf: Made from, the model and every
//     setting sent, Open in Studio / Open in Playground), every file of the row walkable, the one the id names open, and
//     Open workflow = its run step by step (/history/<run>) when a workflow made it;
//   - a step's own file, her reference, a Library picture, a Trending picture = lib/findById.ts lbItemOfHit.
// Closing it leaves the page as it was. Nothing is written or spent.

import { useCallback, useEffect, useMemo, useState } from "react";
import Lightbox from "@/components/lightbox/Lightbox";
import "@/components/lightbox/lightbox.css";
import { lightboxItemsOf, openedItemsOf, type FeedItem } from "@/components/feed/feedItems";
import { useByOf } from "@/components/feed/rowMakers";
import { useFeedRuns } from "@/components/feed/useFeedRuns";
import { dismissToast, toast } from "@/components/ui/feedback";
import { rowToJob, type Job } from "@/lib/jobs";
import { generationMediaId, pathOf } from "@/lib/mediaIds";
import { FIND_COPY, fileOfHit, lbItemOfHit, runViewHref, type MediaHit } from "@/lib/findById";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { OPEN_MEDIA_EVENT, listenMedia } from "./openMedia";

const NO_JOBS: readonly Job[] = [];
const NO_ITEMS: readonly FeedItem[] = [];
const TOAST_KEY = "media-open";

async function fetchHit(id: string): Promise<{ hit: MediaHit } | { error: string; status: number }> {
  try {
    const res = await fetch(`/api/media/open?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { hit?: MediaHit; error?: string } | null;
    if (res.ok && body?.hit) return { hit: body.hit };
    return { error: body?.error ?? `HTTP ${res.status}`, status: res.status };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e), status: 0 };
  }
}

export default function MediaOpener() {
  const [hit, setHit] = useState<MediaHit | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    let seq = 0;
    const open = (raw: string) => {
      const id = raw.trim();
      if (!id) return;
      const mine = ++seq;
      toast({ key: TOAST_KEY, sticky: true, title: FIND_COPY.opening(id) });
      void fetchHit(id).then((r) => {
        if (mine !== seq) return;
        if ("hit" in r) {
          dismissToast(TOAST_KEY);
          if (!fileOfHit(r.hit)) {
            toast({ key: TOAST_KEY, kind: "err", title: FIND_COPY.failed, detail: r.hit.kind === "generation" ? (r.hit.row.error ?? undefined) : undefined });
            return;
          }
          setHit(r.hit);
          setOpenKey(null);
        } else {
          toast({ key: TOAST_KEY, kind: "err", title: FIND_COPY.notFound, detail: r.status === 404 ? FIND_COPY.notFoundDetail : r.error });
        }
      });
    };
    const onOpen = (e: Event) => open(String((e as CustomEvent<{ id?: string }>).detail?.id ?? ""));
    window.addEventListener(OPEN_MEDIA_EVENT, onOpen);
    // an ask made before this mounted (the page still loading)
    const early = listenMedia(true);
    if (early) open(early);
    return () => {
      listenMedia(false);
      window.removeEventListener(OPEN_MEDIA_EVENT, onOpen);
    };
  }, []);

  // a generations row: the Feed's item, named by its run (read by the Feed's own store)
  const job = useMemo(() => (hit?.kind === "generation" ? rowToJob(hit.row) : null), [hit]);
  const jobs = useMemo(() => (job ? [job] : NO_JOBS), [job]);
  const runs = useFeedRuns(jobs);
  const all = useMemo(() => (hit?.kind === "generation" ? openedItemsOf(jobs, runs) : NO_ITEMS), [hit, jobs, runs]);
  // BY1: who made it, as the Feed's last Info row (team mode only)
  const byOf = useByOf(all);

  const { items, first } = useMemo((): { items: LbItem[]; first: string | null } => {
    if (!hit) return { items: [], first: null };
    if (hit.kind !== "generation") {
      const one = lbItemOfHit(hit);
      return one ? { items: [one], first: one.key } : { items: [], first: null };
    }
    const files = hit.row.image_urls ?? [];
    const link = hit.run ? { href: runViewHref(hit.run.id) } : null;
    const list = lightboxItemsOf(
      all.filter((it) => it.status === "done" && !!it.url),
      all,
      byOf,
    ).map((x) => ({ ...x, dbId: generationMediaId(hit.row.id, files, x.url), ...(link ? { link } : {}) }));
    // the file the id names: an output, or a swap's raw (its output's item, where the Raw toggle shows it)
    const want = fileOfHit(hit);
    const at = want ? list.find((x) => pathOf(x.url) === pathOf(want) || (!!x.raw && pathOf(x.raw) === pathOf(want))) : undefined;
    return { items: list, first: (at ?? list[0])?.key ?? null };
  }, [hit, all, byOf]);

  const onOpen = useCallback((key: string | null) => {
    if (key) setOpenKey(key);
    else {
      setOpenKey(null);
      setHit(null);
    }
  }, []);

  if (!items.length) return null;
  return <Lightbox items={items} openKey={openKey ?? first} onOpen={onOpen} />;
}
