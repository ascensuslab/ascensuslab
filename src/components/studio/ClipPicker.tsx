"use client";

// The clip picker (slice ST1, 2026-10-17 — CHANGES §3.6, Studio-Video-Clip): a popover under Change (600 wide, radius 8,
// the popup glass): the header "Clip" + the switch Trending · Saved (SV1) · Library · History · Upload + "Not made yet for {her} ·
// newest first"; an 8-column grid of 9:16 tiles with their length, the current clip ringed; the footer's cap line,
// Cancel and "Use this clip" (outline with an ink ring — nothing is spent). Phone: a tall sheet with the same parts.
//   Trending — GET /api/trending?type=reel (the reels this account can use), those not yet made for her (the item's
//              `copies` for the character); "Use this clip" copies it onto our storage (POST /api/studio/clip)
//   Saved    — SV1 (2026-10-19): the user's Saved reels (clipSources.readSaved — every folder, saved newest first), the
//              folder menu over the grid (All saved · each folder; a folder shows its subfolders' too); picking = the
//              reel's trending id, as from Trending (the copy on demand runs)
//   Library  — the Library holds pictures; its clips (a video file in it) would show here — today none (not drawn)
//   History  — the account's own clips (clipSources.readHistory: finished videos + the clips runs were made from)
//   Upload   — a drop zone + choose (the presign upload)

import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { clock } from "@/components/trending/copy/copyModel";
import { readHistory, readSaved, type PoolClip } from "@/components/run/clipSources";
import { useSavedTree } from "@/components/saved/useSaved";
import { folderChoicesOf, folderSetOf } from "@/components/saved/savedView";
import Sheet from "@/components/shell/Sheet";
import { STUDIO_COPY } from "@/components/studio/studioView";
import * as St from "@/components/studio/useStudio";
import type { TrendingItem, TrendingListAnswer } from "@/lib/trending/types";

type Source = (typeof STUDIO_COPY.sources)[number];
type Tile = { id: string; thumb: string | null; url: string | null; seconds: number | null; reelId?: string; title: string; folders?: string[] };

async function readTrendingReels(): Promise<{ tiles: Tile[]; raw: TrendingItem[] }> {
  const res = await fetch("/api/trending?type=reel&limit=64", { cache: "no-store" });
  const b = (await res.json().catch(() => null)) as (TrendingListAnswer & { error?: string }) | null;
  if (!res.ok || !b || !Array.isArray(b.items)) throw new Error(b?.error ?? `HTTP ${res.status}`);
  const raw = (b.items as TrendingItem[]).filter((it) => it.media?.[0]?.kind === "video");
  return {
    raw,
    tiles: raw.map((it) => {
      const m = it.media[0];
      return { id: `tr:${it.id}`, thumb: m.poster_url || null, url: null, seconds: m.duration_seconds ?? null, reelId: it.id, title: `${it.author_handle.startsWith("@") ? it.author_handle : `@${it.author_handle}`}` };
    }),
  };
}

export default function ClipPicker({ phone, anchor, character, current, onClose }: {
  phone: boolean;
  anchor: DOMRect | null;
  character: CharacterWithAssets | null;
  current: string | null;
  onClose: () => void;
}) {
  const [src, setSrc] = useState<Source>("Trending");
  const [tiles, setTiles] = useState<Partial<Record<Source, Tile[]>>>({});
  const [raw, setRaw] = useState<TrendingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const savedTree = useSavedTree();
  const sTree = useMemo(() => savedTree.folders ?? [], [savedTree.folders]);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let on = true;
    if (src === "Trending" && !tiles.Trending) {
      readTrendingReels()
        .then((r) => on && (setTiles((t) => ({ ...t, Trending: r.tiles })), setRaw(r.raw)))
        .catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    }
    if (src === "Saved" && !tiles.Saved) {
      readSaved()
        .then((list: PoolClip[]) => on && setTiles((t) => ({ ...t, Saved: list.map((c) => ({ id: c.id, thumb: c.thumb, url: null, seconds: c.seconds, reelId: c.trendingId, title: STUDIO_COPY.sources[1], folders: c.folders ?? [] })) })))
        .catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    }
    if (src === "History" && !tiles.History) {
      readHistory()
        .then((list: PoolClip[]) => on && setTiles((t) => ({ ...t, History: list.map((c) => ({ id: c.id, thumb: c.thumb, url: c.url, seconds: c.seconds, title: STUDIO_COPY.sources[3] })) })))
        .catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    }
    return () => {
      on = false;
    };
  }, [src, tiles]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Trending: the reels not made yet for her (her copies), newest first (the route's order)
  const shown = useMemo(() => {
    if (src === "Trending") {
      const cid = character?.id ?? null;
      const made = new Set((raw ?? []).filter((it) => cid && it.copies?.some((c) => c.character_id === cid)).map((it) => it.id));
      return (tiles.Trending ?? []).filter((t) => !t.reelId || !made.has(t.reelId));
    }
    if (src === "Saved" && folder) return (tiles.Saved ?? []).filter((t) => folderSetOf(sTree, t.folders ?? []).includes(folder));
    return tiles[src] ?? [];
  }, [src, tiles, raw, character, folder, sTree]);

  const use = () => {
    const t = shown.find((x) => x.id === sel);
    if (!t) return;
    if (t.reelId) St.takeReel(t.reelId);
    else if (t.url) void St.takeClipUrl({ url: t.url, seconds: t.seconds, poster: t.thumb, source: "history" });
    onClose();
  };
  const sub = src === "Trending" ? STUDIO_COPY.pickerSubTrending(character?.name ?? null) : STUDIO_COPY.pickerSub;

  const body = (
    <>
      <div className="hd">
        {!phone && <span className="t">{STUDIO_COPY.pickerTitle}</span>}
        <div className="hl-segc" role="tablist" aria-label={STUDIO_COPY.pickerTitle}>
          {STUDIO_COPY.sources.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={s === src} className={s === src ? "on" : undefined} onClick={() => (setSrc(s), setSel(null))} data-src={s}>
              {s}
            </button>
          ))}
        </div>
        {!phone && <span className="sp" />}
        {src === "Saved" && sTree.length > 0 && (
          <select className={`svd-cfold${phone ? " ph" : ""}`} aria-label="Saved folder" value={folder ?? ""} onChange={(e) => (setFolder(e.target.value || null), setSel(null))} data-saved-folder>
            <option value="">All saved</option>
            {folderChoicesOf(sTree).map((c) => (
              <option key={c.id} value={c.id}>{`${"\u00a0\u00a0".repeat(c.level - 1)}${c.label}`}</option>
            ))}
          </select>
        )}
        {!phone && <span className="s">{sub}</span>}
      </div>
      {src === "Upload" ? (
        <div
          className="sv-up"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) {
              St.uploadClip(f);
              onClose();
            }
          }}
        >
          <span>{STUDIO_COPY.pickerEmpty.Upload}</span>
          <button type="button" className="sv-ol" onClick={() => file.current?.click()} data-upload-choose>
            {STUDIO_COPY.uploadChoose}
          </button>
          <input
            ref={file}
            type="file"
            accept="video/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) {
                St.uploadClip(f);
                onClose();
              }
            }}
          />
        </div>
      ) : (
        <div className="grid" data-grid={src}>
          {shown.map((t) => {
            const on = sel ? sel === t.id : !!current && (t.url === current);
            const still = t.thumb ?? (t.url ? posterUrlOf(t.url) : null);
            return (
              <button key={t.id} type="button" aria-pressed={on} title={`${t.title}${t.seconds ? ` · ${clock(t.seconds)}` : ""}`} className={on ? "on" : undefined} onClick={() => setSel(t.id)} data-tile={t.reelId ?? t.url ?? t.id}>
                {still && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbUrl(still, 200)} alt="" onError={thumbFallback} />
                )}
                {t.seconds ? <span className="len">{clock(t.seconds)}</span> : null}
              </button>
            );
          })}
          {tiles[src] && !shown.length && <span className="e">{STUDIO_COPY.pickerEmpty[src]}</span>}
          {src === "Library" && <span className="e">{STUDIO_COPY.pickerEmpty.Library}</span>}
          {error && <span className="e err">{error}</span>}
        </div>
      )}
      <div className="ft">
        <span className="l">{STUDIO_COPY.pickerFoot}</span>
        {!phone && (
          <button type="button" className="sv-ol" onClick={onClose}>
            {STUDIO_COPY.cancel}
          </button>
        )}
        <button type="button" className="sv-ol ink" disabled={!sel} onClick={use} data-use-clip>
          {STUDIO_COPY.useClip}
        </button>
      </div>
    </>
  );

  if (phone) {
    return (
      <Sheet title={STUDIO_COPY.pickerTitle} onClose={onClose} tall>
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
      <section role="dialog" aria-label="Change the clip" className="sv-pop sv-picker hl-pop" style={{ left, top }}>
        {body}
      </section>
    </>,
    document.body,
  );
}
