"use client";

// Trending · the side panel (2026-09-30, PLAN.md §3): History's floating panel (SidePanel .st-hside;
// the phone's bottom sheet while something is selected). Media first — a reel plays with the sound off
// (a mute toggle on it; a click pauses), a carousel is the picture with a plain thumb strip under it
// (← → step through it) — then @handle, the status pill, "Open on Instagram ↗", the caption (folded
// after 6 lines, "more"), the tags (a click filters by that tag), and KV rows: network · model · added by ·
// added (relative; the exact time on hover) · size (only what is known: the feed's, else measured from the
// file as it loads — the live feed sends no width / height / bytes, so "0:06" alone is normal).
// Actions in the panel's foot:
//   reel      Send to Bulk › Clips  — POST /api/trending/copy [0] → sendBulkSeed({ wan: { clips } }) → /bulk
//   carousel  Send to Bulk › Photos — copy every picture slide → sendBulkSeed({ swap: { photos } }) → /bulk
//             Use as Studio canvas  — copy the shown slide → sendStudioCanvas → /
//             (a VIDEO slide shown — a carousel can hold videos, 2026-10-02: "Send slide to Bulk › Clips"
//             in its place — the reel's Send, for that slide)
//   both      Download (the shown file: ours through downloadUrl, the agency's opened in a new tab —
//             its signed link can't take the cache-busting query) · Copy caption · Mark done / todo
// The copy route re-reads the item by id and copies originals to our storage (own files pass through);
// nothing is staged unless every file landed (a refused / expired link → a toast with the reason; an
// item gone from the feed → a toast, and it leaves the list). A Send no longer retires the item (Fable,
// 2026-09-30): with a model chosen it marks it done for that model, with All models nothing; Copy caption
// marks nothing.
// Done by (2026-09-30, Adam's model selector): under the handle, DoneByRows — Assigned (read-only) and Done
// by (toggles, "+ model"); no "model" KV any more. The foot's last row follows the Model chip: a model X
// chosen → one wide "Done for X" / "Undo for X" (models_done ± X); All models → "Retire" (status done =
// done for every model, Adam's Done-for-all) and "Done by…" (the picker: tick several → one PATCH).
// INSTANT (2026-10-06, docs/INSTANT.md): a video slide in the strip is its poster still (VideoStill — the feed's
// poster_url, else the capped first-frame probe); the stage keeps its player.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SidePanel from "@/components/ui/SidePanel";
import StatusPill from "@/components/ui/StatusPill";
import { KV } from "@/components/ui/unified";
import { toast } from "@/components/ui/feedback";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { sendStudioCanvas } from "@/lib/studio-handoff";
import { downloadUrl } from "@/lib/download";
import { isOwnStorageUrl } from "@/lib/media";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";
import { fmtBytes, fmtClock, networkLabel, openOnLabel, relTime } from "@/lib/trending/format";
import type { TrendingCopiedFile, TrendingItem, TrendingMedia, TrendingMeta, TrendingStatus } from "@/lib/trending/types";
import { SpeakerGlyph } from "@/components/trending/icons";
import { DoneByRows, ModelPicker, modelNames } from "@/components/trending/TrendingDoneBy";
import { doneFor } from "@/lib/trending/format";

type SetStatus = (it: TrendingItem, s: TrendingStatus, opts?: { silent?: boolean; keepalive?: boolean }) => Promise<void>;
type SetModelsDone = (it: TrendingItem, names: string[]) => Promise<void>;
type Busy = "clips" | "photos" | "canvas" | null;
type Measured = { w: number; h: number; d: number | null };

const NONE_TEXT = "Click a reel or carousel. Send to Bulk copies the file to your storage first — originals, untouched.";

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // no clipboard permission: the old way
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export default function TrendingRail({
  item,
  meta,
  none,
  modelX,
  onClose,
  onStatus,
  onModelsDone,
  onSent,
  onGone,
  onTag,
}: {
  item: TrendingItem | null;
  meta: TrendingMeta | null;
  /** the "nothing selected" blurb (default: Trending's) */
  none?: { title: string; text: string };
  /** the Model chip's model (undefined = All models) */
  modelX?: string;
  onClose: () => void;
  onStatus: SetStatus;
  onModelsDone: SetModelsDone;
  /** a Send went out (useTrending.markSent: done for the chosen model, or nothing) */
  onSent: (list: TrendingItem[]) => void;
  onGone: (id: string) => void;
  onTag: (slug: string) => void;
}) {
  if (!item) {
    return (
      <SidePanel className="st-hside st-tr-side" phone={{ open: false, onClose }}>
        <div className="st-hsel-none">
          <b>{none?.title ?? "Trending"}</b>
          <span>{none?.text ?? NONE_TEXT}</span>
        </div>
      </SidePanel>
    );
  }
  return <RailItem item={item} meta={meta} modelX={modelX} onClose={onClose} onStatus={onStatus} onModelsDone={onModelsDone} onSent={onSent} onGone={onGone} onTag={onTag} />;
}

function RailItem({
  item,
  meta,
  modelX,
  onClose,
  onStatus,
  onModelsDone,
  onSent,
  onGone,
  onTag,
}: {
  item: TrendingItem;
  meta: TrendingMeta | null;
  modelX?: string;
  onClose: () => void;
  onStatus: SetStatus;
  onModelsDone: SetModelsDone;
  onSent: (list: TrendingItem[]) => void;
  onGone: (id: string) => void;
  onTag: (slug: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const router = useRouter();
  const [k, setK] = useState(0);
  const [muted, setMuted] = useState(true);
  const [measured, setMeasured] = useState<Record<string, Measured>>({});
  const [capOpen, setCapOpen] = useState(false);
  const [capOver, setCapOver] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [now] = useState(() => Date.now());
  const vref = useRef<HTMLVideoElement>(null);
  const capRef = useRef<HTMLParagraphElement>(null);

  const n = item.media.length;
  const at = Math.min(k, n - 1);
  const shown: TrendingMedia = item.media[at];
  const reel = item.type === "reel";
  const done = item.status === "done";
  const doneX = modelX ? doneFor(item, modelX) : false;
  const allModels = modelNames(
    (meta?.models ?? []).map((m) => m.id),
    item.models,
    item.models_done,
  );
  const pics = item.media.map((m, i) => (m.kind === "image" && m.url ? i : -1)).filter((i) => i >= 0);

  // ← → through a carousel (not while typing)
  useEffect(() => {
    if (n < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.key === "ArrowRight") setK((x) => Math.min(n - 1, x + 1));
      else if (e.key === "ArrowLeft") setK((x) => Math.max(0, x - 1));
      else return;
      setMuted(true); // a video slide mounts muted
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [n]);

  // "more" only when the folded caption actually runs past its 6 lines
  useEffect(() => {
    const el = capRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setCapOver(el.scrollHeight > el.clientHeight + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [item.caption]);

  const measure = (url: string, w: number, h: number, d: number | null) =>
    setMeasured((m) => (m[url] ? m : { ...m, [url]: { w, h, d: d != null && Number.isFinite(d) && d > 0 ? d : null } }));
  const dimsOf = (m: TrendingMedia) => {
    const got = measured[m.url];
    return m.width > 0 && m.height > 0 ? { w: m.width, h: m.height } : got && got.w > 0 ? { w: got.w, h: got.h } : null;
  };

  function toggleMute() {
    const v = vref.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (!v.muted && v.paused) void v.play().catch(() => {});
  }
  function togglePlay() {
    const v = vref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }

  /** the item's files onto our storage (the route re-reads the item) → the files, or null (said why) */
  async function copy(which: number[], what: Exclude<Busy, null>): Promise<TrendingCopiedFile[] | null> {
    setBusy(what);
    try {
      const res = await fetch("/api/trending/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, media: which }),
      });
      const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedFile[]; error?: unknown } | null;
      if (res.status === 404) {
        toast({ title: "This item is gone from the feed", detail: "deleted or no longer listed — nothing was sent" });
        onGone(item.id);
        return null;
      }
      if (!res.ok || !Array.isArray(d?.files) || d.files.length !== which.length) {
        throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
      }
      return d.files;
    } catch (e) {
      toast({ title: "Nothing was sent", detail: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setBusy(null);
    }
  }

  /** a Send happened (the page is leaving): with a model X, done for X — silently, keepalive; with All
   *  models nothing (a Send never retires — Fable's rule, 2026-09-30) */
  const used = () => onSent([item]);

  /** a reel's file — or a carousel's shown video slide (`at` is 0 for a reel) */
  async function sendClips() {
    const files = await copy([at], "clips");
    if (!files) return;
    const f = files[0];
    sendBulkSeed({ wan: { clips: [{ url: f.url, name: f.name, ...(f.seconds ? { seconds: f.seconds } : {}) }] } });
    used();
    router.push("/bulk");
  }

  async function sendPhotos() {
    const files = await copy(pics, "photos");
    if (!files) return;
    sendBulkSeed({
      swap: {
        photos: files.map((f) => ({ url: f.url, name: f.name, ...(f.width > 0 && f.height > 0 ? { width: f.width, height: f.height } : {}) })),
      },
    });
    used();
    router.push("/bulk");
  }

  async function useAsCanvas() {
    const files = await copy([at], "canvas");
    if (!files) return;
    const f = files[0];
    const dims = dimsOf(shown);
    sendStudioCanvas({ url: f.url, name: f.name, width: f.width || dims?.w, height: f.height || dims?.h });
    used();
    router.push("/");
  }

  function download() {
    const u = shown.url;
    if (!u) return;
    if (isOwnStorageUrl(u)) void downloadUrl(u);
    else window.open(u, "_blank", "noopener,noreferrer");
  }

  async function copyCaption() {
    if (!item.caption) return;
    if (!(await writeClipboard(item.caption))) {
      toast({ title: "Couldn't copy the caption", detail: "the browser refused the clipboard" });
      return;
    }
    toast({ kind: "ok", title: "Caption copied", detail: `${item.caption.length.toLocaleString()} characters` });
  }

  // size: reel "1080×1920 · 0:14 · 12 MB"; carousel "5 slides · 1080×1350 · 8.4 MB" (the shown slide's
  // size, every slide's bytes)
  const dims = dimsOf(shown);
  const secs = shown.duration_seconds ?? measured[shown.url]?.d ?? null;
  const bytes = reel ? shown.bytes : item.media.reduce<number | null>((s, m) => (m.bytes != null ? (s ?? 0) + m.bytes : s), null);
  const size = [
    reel ? null : `${n} slide${n === 1 ? "" : "s"}`,
    dims ? `${dims.w}×${dims.h}` : null,
    shown.kind === "video" && secs ? fmtClock(secs) : null,
    bytes ? fmtBytes(bytes) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const tagName = (slug: string) => meta?.tags.find((t) => t.slug === slug)?.name ?? slug;

  const foot = (
    <div className="st-tr-acts">
      {reel ? (
        <button
          type="button"
          className="st-btn primary wide"
          disabled={!!busy || !shown.url}
          title="copy the clip to your storage (original, untouched), then stage it in Bulk › Clips"
          onClick={sendClips}
        >
          {busy === "clips" ? "Copying…" : "Send to Bulk › Clips"}
        </button>
      ) : (
        <>
          <button
            type="button"
            className="st-btn primary wide"
            disabled={!!busy || pics.length === 0}
            title={
              pics.length
                ? `copy ${pics.length === 1 ? "the picture" : `the ${pics.length} pictures`} to your storage, then stage them in Bulk › Photos${pics.length < n ? " (a video slide: show it, then Send slide to Bulk › Clips)" : ""}`
                : "no picture slides"
            }
            onClick={sendPhotos}
          >
            {busy === "photos" ? "Copying…" : "Send to Bulk › Photos"}
          </button>
          {shown.kind === "video" ? (
            <button
              type="button"
              className="st-btn wide"
              disabled={!!busy || !shown.url}
              title={`copy slide ${at + 1} (a video) to your storage (original, untouched), then stage it in Bulk › Clips`}
              onClick={sendClips}
            >
              {busy === "clips" ? "Copying…" : "Send slide to Bulk › Clips"}
            </button>
          ) : (
            <button
              type="button"
              className="st-btn wide"
              disabled={!!busy || !shown.url}
              title={`slide ${at + 1} as the Studio › Image canvas`}
              onClick={useAsCanvas}
            >
              {busy === "canvas" ? "Copying…" : "Use as Studio canvas"}
            </button>
          )}
        </>
      )}
      <button type="button" className="st-btn" disabled={!shown.url} title={reel ? "download the file" : `download slide ${at + 1}`} onClick={download}>
        Download
      </button>
      <button type="button" className="st-btn" disabled={!item.caption} title={item.caption ? "copy the full caption" : "no caption"} onClick={copyCaption}>
        Copy caption
      </button>
      {modelX ? (
        <button
          type="button"
          className="st-btn wide"
          title={doneX ? `take ${modelX} off the done-by list` : `add ${modelX} to the done-by list`}
          onClick={() => void onModelsDone(item, doneX ? item.models_done.filter((m) => m !== modelX) : [...item.models_done, modelX])}
        >
          {doneX ? `Undo for ${modelX}` : `Done for ${modelX}`}
        </button>
      ) : (
        <>
          <button type="button" className="st-btn" title={done ? "back to todo" : "done for every model"} onClick={() => void onStatus(item, done ? "todo" : "done")}>
            {done ? "Unretire" : "Retire"}
          </button>
          <span className="st-tr-fwrap">
            <button type="button" className="st-btn" aria-haspopup="listbox" aria-expanded={picking} title="tick the models that have done it" onMouseDown={(e) => e.stopPropagation()} onClick={() => setPicking((o) => !o)}>
              Done by…
            </button>
            <ModelPicker
              key={picking ? "open" : "shut"}
              open={picking}
              onClose={() => setPicking(false)}
              mode="pick"
              names={allModels}
              initial={item.models_done}
              title="Done by"
              style={{ top: "auto", bottom: "calc(100% + 6px)", left: "auto", right: 0 }}
              onSave={(names) => void onModelsDone(item, names)}
            />
          </span>
        </>
      )}
    </div>
  );

  return (
    <SidePanel className="st-hside st-tr-side" phone={{ open: true, onClose }} foot={foot}>
      <div className="st-tr-stage" data-kind={shown.kind}>
        {!shown.url ? (
          <span className="st-shimmer" />
        ) : shown.kind === "video" ? (
          <video
            key={shown.url}
            ref={vref}
            src={shown.url}
            poster={shown.poster_url ?? undefined}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            onClick={togglePlay}
            onLoadedMetadata={(e) => measure(shown.url, e.currentTarget.videoWidth, e.currentTarget.videoHeight, e.currentTarget.duration)}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={shown.url} src={shown.url} alt="" onLoad={(e) => measure(shown.url, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight, null)} />
        )}
        {n > 1 && <span className="st-badge num st-tr-at">{at + 1}/{n}</span>}
        {shown.kind === "video" && shown.url && (
          <button type="button" className="st-x st-tr-mute" aria-label={muted ? "Sound on" : "Sound off"} title={muted ? "sound on" : "sound off"} onClick={toggleMute}>
            <SpeakerGlyph muted={muted} />
          </button>
        )}
      </div>
      {n > 1 && (
        <div className="st-tr-strip" role="tablist" aria-label="Slides">
          {item.media.map((m, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === at} aria-label={`slide ${i + 1}`} className={i === at ? "on" : undefined} onClick={() => {
                setK(i);
                setMuted(true);
              }}>
              {m.url &&
                (m.kind === "video" ? (
                  <VideoStill src={m.url} poster={m.poster_url} thumbWidth={200} hoverPlay={false} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbUrl(m.url, 200)} onError={thumbFallback} alt="" loading="lazy" />
                ))}
            </button>
          ))}
        </div>
      )}
      <div className="st-tr-who">
        <b title={item.author_handle}>{item.author_handle}</b>
        {modelX ? (
          <StatusPill state={doneX ? "done" : "queued"}>{doneX ? `done for ${modelX}` : `todo for ${modelX}`}</StatusPill>
        ) : (
          <StatusPill state={done ? "done" : "queued"}>{done ? "done" : "todo"}</StatusPill>
        )}
      </div>
      {item.original_url && (
        <a className="st-tr-open" href={item.original_url} target="_blank" rel="noreferrer noopener">
          {openOnLabel(item)}
        </a>
      )}
      <DoneByRows item={item} allModels={allModels} onSave={(names) => void onModelsDone(item, names)} />
      {item.caption ? (
        <div className="st-tr-cap">
          <p ref={capRef} className={capOpen ? undefined : "fold"}>
            {item.caption}
          </p>
          {(capOver || capOpen) && (
            <button type="button" className="st-link" onClick={() => setCapOpen((o) => !o)}>
              {capOpen ? "less" : "more"}
            </button>
          )}
        </div>
      ) : (
        <span className="st-hsel-dim">No caption.</span>
      )}
      {item.tags.length > 0 && (
        <div className="st-tr-tags">
          {item.tags.map((t) => (
            <button key={t} type="button" className="st-tr-tag" title={`show only #${tagName(t)}`} onClick={() => onTag(t)}>
              #{tagName(t)}
            </button>
          ))}
        </div>
      )}
      <div className="st-tr-kv">
        <KV k="network" v={networkLabel(item.network)} />
        <KV k="added by" v={item.added_by.name} />
        <KV k="added" v={<span title={new Date(item.created_at).toLocaleString()}>{relTime(item.created_at, now)}</span>} />
        <KV k="size" v={size || "—"} />
      </div>
    </SidePanel>
  );
}
