"use client";

// A photo handed to the old Image mode ("<source>:<id>" in its address, or picked in its photo picker) → our stored
// picture: History "<row id>[#n]" (the row read under RLS: its n-th picture, its run, her), Trending "<post id>[#n]"
// (POST /api/trending/copy: the post's picture onto our storage — free), Library "<item id>" (the wardrobe list), Upload
// "<own-storage URL>". Moved here from the Carousel page's store (useCarousel.ts) when that page was removed (CB1,
// 2026-12-01 — the owner chose Drop it, 12-01 15:15Z); the Image mode (useImage.ts) is its one user.

import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, rowToJob, workflowRunOf, type GenRow } from "@/lib/jobs";
import { fetchWardrobe } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { isOwnStorageUrl } from "@/lib/media";
import type { PhotoSource } from "@/components/studio/studioView";
import { CAROUSEL_COPY, handleOfCopyName, splitPick, type StudioPhoto } from "@/components/studio/carouselView";
import * as St from "@/components/studio/useStudio";

async function postJson<T>(url: string, body: unknown): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
const isVideoUrl = (u: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u);

/** a generations row's pictures (the mirrored outputs; videos left out) */
function picturesOf(row: GenRow): string[] {
  const j = rowToJob(row);
  return (j.images ?? []).filter((u) => typeof u === "string" && !!u && !isVideoUrl(u));
}

export async function resolvePhoto(source: PhotoSource, rawId: string): Promise<StudioPhoto> {
  if (source === "history") {
    const { id, n } = splitPick(rawId);
    const { data, error } = await createClient().from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("no picture with that id in your History");
    const row = data as unknown as GenRow;
    const pics = picturesOf(row);
    const url = pics[n - 1] ?? pics[0];
    if (!url) throw new Error("that History row holds no picture");
    const who = St.characterOf(row.character_id ?? null);
    return { url, source, id: `${id}#${n}`, title: who?.name ?? CAROUSEL_COPY.aPicture, runId: workflowRunOf(row.params)?.id ?? row.id, characterId: row.character_id ?? null };
  }
  if (source === "trending") {
    const { id, n } = splitPick(rawId);
    const r = await postJson<{ files?: { url: string; kind: string; name: string }[] }>("/api/trending/copy", { id, media: [n - 1] });
    const f = r.status === 200 ? r.body.files?.[0] : undefined;
    if (!f) throw new Error(r.body.error ?? `HTTP ${r.status}`);
    if (f.kind !== "image") throw new Error(CAROUSEL_COPY.firstIsVideo);
    const handle = handleOfCopyName(f.name ?? "");
    return { url: f.url, source, id: `${id}#${n}`, title: handle, handle, n };
  }
  if (source === "library") {
    const item = (await fetchWardrobe()).find((x) => x.id === rawId);
    if (!item) throw new Error("no such picture in your Library");
    return { url: item.url, source, id: item.id, title: displayNameOf(item) };
  }
  let url = rawId;
  try {
    url = decodeURIComponent(rawId);
  } catch {
    // not encoded: as given
  }
  if (!isOwnStorageUrl(url)) throw new Error("an upload is one of your own files");
  return { url, source: "upload", id: null, title: (url.split("/").pop() ?? "").split("?")[0] };
}
