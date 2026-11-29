"use client";

// The photo picker: the clip picker's frame (ClipPicker.tsx: the popover under Change, 600 wide, the popup glass; the
// phone's tall sheet) with 3:4 tiles; nothing here spends ("Use this photo" is outline).
//   Upload   — a drop zone + choose (the presign upload)
//   Library  — the Library window (openLibrary: pictures; it closes this picker and opens in its own window)
//   History  — the account's finished pictures (generations, RLS select-own, the newest 60 rows; videos left out)
//   Trending — the carousel posts (GET /api/trending?type=carousel): each photo of a post as a tile; "Use this photo"
//              copies that one picture onto our storage (POST /api/trending/copy — free)

import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, rowToJob, workflowRunOf, type GenRow } from "@/lib/jobs";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { openLibrary } from "@/components/library";
import Sheet from "@/components/shell/Sheet";
import { CAROUSEL_COPY, type StudioPhoto } from "@/components/studio/carouselView";
import { STUDIO_COPY } from "@/components/studio/studioView";
import * as St from "@/components/studio/useStudio";
import * as Car from "@/components/studio/useCarousel";
import * as Im from "@/components/studio/useImage";
import { IMAGE_COPY } from "@/components/studio/imageView";
import type { TrendingItem, TrendingListAnswer } from "@/lib/trending/types";

type Source = (typeof CAROUSEL_COPY.sources)[number];
/** a picker tile; a Trending one carries its post and picture (copied onto our storage when used) */
export type Tile = { id: string; thumb: string; title: string; photo?: StudioPhoto; post?: { id: string; index: number } };

const isVideoUrl = (u: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u);

export async function readHistoryPhotos(): Promise<Tile[]> {
  const { data, error } = await createClient().from("generations").select(ROW_COLUMNS).eq("status", "completed").order("created_at", { ascending: false }).limit(60);
  if (error) throw new Error(error.message);
  const out: Tile[] = [];
  const seen = new Set<string>();
  for (const row of (data ?? []) as unknown as GenRow[]) {
    const pics = (rowToJob(row).images ?? []).filter((u) => typeof u === "string" && !!u && !isVideoUrl(u));
    pics.forEach((url, k) => {
      if (seen.has(url)) return;
      seen.add(url);
      const who = St.characterOf(row.character_id ?? null);
      out.push({
        id: `${row.id}#${k + 1}`,
        thumb: url,
        title: who?.name ?? CAROUSEL_COPY.aPicture,
        photo: { url, source: "history", id: `${row.id}#${k + 1}`, title: who?.name ?? CAROUSEL_COPY.aPicture, runId: workflowRunOf(row.params)?.id ?? row.id, characterId: row.character_id ?? null },
      });
    });
  }
  return out;
}
export async function readTrendingPosts(): Promise<Tile[]> {
  const res = await fetch("/api/trending?type=carousel&limit=24", { cache: "no-store" });
  const b = (await res.json().catch(() => null)) as (TrendingListAnswer & { error?: string }) | null;
  if (!res.ok || !b || !Array.isArray(b.items)) throw new Error(b?.error ?? `HTTP ${res.status}`);
  const out: Tile[] = [];
  for (const it of b.items as TrendingItem[]) {
    const handle = it.author_handle.startsWith("@") ? it.author_handle : `@${it.author_handle}`;
    it.media.forEach((m, i) => {
      if (m.kind !== "image") return;
      out.push({ id: `tr:${it.id}#${i + 1}`, thumb: m.poster_url || m.url, title: `${handle} · ${i + 1} of ${it.media.length}`, post: { id: it.id, index: i } });
    });
  }
  return out;
}

/** the store a picked photo goes to: Carousel's, or the Image mode's (the same picker, its own footer) */
const TARGETS = {
  carousel: { take: Car.takePhoto, takeTrending: Car.takeTrending, upload: Car.uploadPhoto, foot: CAROUSEL_COPY.pickerFoot },
  image: { take: (p: StudioPhoto) => Im.takePhoto(p), takeTrending: Im.takeTrending, upload: Im.uploadPhoto, foot: IMAGE_COPY.pickerFoot },
} as const;

export default function PhotoPicker({ phone, anchor, current, onClose, target = "carousel", source = "History" }: {
  phone: boolean; anchor: DOMRect | null; current: string | null; onClose: () => void; target?: keyof typeof TARGETS;
  /** the tab it opens on */
  source?: Source;
}) {
  const T = TARGETS[target];
  const [src, setSrc] = useState<Source>(source);
  const [tiles, setTiles] = useState<Partial<Record<Source, Tile[]>>>({});
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let on = true;
    const load = (k: Source, f: () => Promise<Tile[]>) =>
      f()
        .then((list) => on && setTiles((t) => ({ ...t, [k]: list })))
        .catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    if (src === "History" && !tiles.History) void load("History", readHistoryPhotos);
    if (src === "Trending" && !tiles.Trending) void load("Trending", readTrendingPosts);
    return () => {
      on = false;
    };
  }, [src, tiles]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shown = tiles[src] ?? [];
  const use = () => {
    const t = shown.find((x) => x.id === sel);
    if (!t) return;
    if (t.photo) T.take(t.photo);
    else if (t.post) void T.takeTrending(t.post.id, t.post.index);
    onClose();
  };
  const library = () => {
    onClose();
    openLibrary({
      for: CAROUSEL_COPY.photo,
      current,
      none: false,
      onPick: (item) => item && T.take({ url: item.url, source: "library", id: item.id, title: displayNameOf(item) }),
    });
  };
  const take = (f: File | undefined) => {
    if (!f) return;
    T.upload(f);
    onClose();
  };

  const body = (
    <>
      <div className="hd">
        {!phone && <span className="t">{CAROUSEL_COPY.pickerTitle}</span>}
        <div className="hl-segc" role="tablist" aria-label={CAROUSEL_COPY.pickerTitle}>
          {CAROUSEL_COPY.sources.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={s === src} className={s === src ? "on" : undefined} onClick={() => (setSrc(s), setSel(null), setError(null))} data-src={s}>
              {s}
            </button>
          ))}
        </div>
        {!phone && <span className="sp" />}
        {!phone && <span className="s">{CAROUSEL_COPY.pickerSub}</span>}
      </div>
      {src === "Upload" ? (
        <div
          className="sv-up"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            take(e.dataTransfer.files?.[0]);
          }}
        >
          <span>{CAROUSEL_COPY.pickerEmpty.Upload}</span>
          <button type="button" className="sv-ol" onClick={() => file.current?.click()} data-upload-choose>
            {STUDIO_COPY.uploadChoose}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              take(f);
            }}
          />
        </div>
      ) : src === "Library" ? (
        <div className="sv-up">
          <span>{CAROUSEL_COPY.pickerEmpty.Library}</span>
          <button type="button" className="sv-ol" onClick={library} data-open-library>
            {CAROUSEL_COPY.libraryOpen}
          </button>
        </div>
      ) : (
        <div className="grid photos" data-grid={src}>
          {shown.map((t) => {
            const on = sel ? sel === t.id : !!current && t.photo?.url === current;
            return (
              <button key={t.id} type="button" aria-pressed={on} title={t.title} className={on ? "on" : undefined} onClick={() => setSel(t.id)} data-tile={t.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(t.thumb, 200)} alt="" onError={thumbFallback} loading="lazy" />
              </button>
            );
          })}
          {tiles[src] && !shown.length && <span className="e">{CAROUSEL_COPY.pickerEmpty[src]}</span>}
          {error && <span className="e err">{error}</span>}
        </div>
      )}
      <div className="ft">
        <span className="l">{T.foot}</span>
        {!phone && (
          <button type="button" className="sv-ol" onClick={onClose}>
            {STUDIO_COPY.cancel}
          </button>
        )}
        <button type="button" className="sv-ol ink" disabled={!sel} onClick={use} data-use-photo>
          {CAROUSEL_COPY.useThis}
        </button>
      </div>
    </>
  );

  if (phone) {
    return (
      <Sheet title={CAROUSEL_COPY.pickerTitle} onClose={onClose} tall>
        <div className="sv-picker phone">{body}</div>
      </Sheet>
    );
  }
  if (typeof document === "undefined") return null;
  const left = anchor ? Math.max(8, Math.min(anchor.left - 4, window.innerWidth - 608)) : 16;
  const top = anchor ? Math.min(anchor.bottom + 6, window.innerHeight - 520) : 142;
  return createPortal(
    <>
      <button type="button" className="sv-scrim dim" aria-label={STUDIO_COPY.cancel} onClick={onClose} />
      <section role="dialog" aria-label="Change the photo" className="sv-pop sv-picker hl-pop" style={{ left, top }}>
        {body}
      </section>
    </>,
    document.body,
  );
}
