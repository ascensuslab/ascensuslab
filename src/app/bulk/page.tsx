"use client";

// Bulk setup (Phase K): drop up to ~100 images, pick a character, Run.
// This page only PREPARES — stage every source to R2 (4 in flight), then
// create the batch row (server re-validates the LoRA + checks the balance
// covers the whole batch), then hand off to /bulk/{batchId}?run=1 where the
// caption → generate phases actually run. Nothing here costs credits.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import StudioHeader from "@/components/StudioHeader";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { parallel } from "@/lib/parallel";
import { BULK_DEFAULT_DENOISE, normalizeBulkDenoise } from "@/lib/bulk-defaults";
import { MAX_MP, RATIOS, computeDims } from "@/lib/dims";

// Phase R: bulk runs from a TEMPLATE — a character + its tuned settings, saved
// and edited only in the studio. Here it's pick + read-only preview.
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
  created_at: string;
};

type Staged = {
  id: string;
  file: File;
  preview: string; // object URL
  width: number;
  height: number;
};

// Video-frame sourcing (Phase Q): the video itself NEVER uploads — it stays a
// local object URL. The user scrubs each player to the frame they want; Run
// captures that paused frame off the <video> element via canvas and stages the
// JPEG through the exact same /api/upload → batch pipeline as dropped images.
type StagedVideo = {
  id: string;
  file: File;
  url: string; // object URL
  duration: number;
  width: number; // 0 = browser can't decode this codec
  height: number;
};

type BatchListRow = {
  id: string;
  name: string | null;
  total: number;
  status: string;
  created_at: string;
};

const MAX_ITEMS = 500;
const MAX_VIDEOS = 50;
const FRAME = 1 / 30; // scrub step — assume 30 fps, close enough for picking

function measure(file: File): Promise<{ url: string; w: number; h: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ url, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ url, w: 0, h: 0 });
    img.src = url;
  });
}

function measureVideo(
  file: File,
): Promise<{ url: string; dur: number; w: number; h: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () =>
      resolve({ url, dur: v.duration || 0, w: v.videoWidth, h: v.videoHeight });
    v.onerror = () => resolve({ url, dur: 0, w: 0, h: 0 });
    v.src = url;
  });
}

async function captureFrame(v: HTMLVideoElement): Promise<Blob> {
  // A scrub the instant before Run can leave the seek in flight — wait for the
  // chosen frame to actually be decoded before drawing it.
  if (v.seeking) {
    await new Promise((r) => v.addEventListener("seeked", r, { once: true }));
  }
  if (v.readyState < 2) {
    await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
  }
  const canvas = document.createElement("canvas");
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  canvas.getContext("2d")!.drawImage(v, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("frame capture failed"))),
      "image/jpeg",
      0.92,
    ),
  );
}

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

export default function BulkPage() {
  const router = useRouter();
  const { credits, cost } = useCredits();

  const [templates, setTemplates] = useState<Template[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [aspect, setAspect] = useState<"3:4" | "source">("3:4");
  // Phase O: chooseable output resolution for fixed-size runs (studio's model:
  // ratio × orientation × megapixels). Defaults reproduce §1's 1288×1712.
  const [ratioIdx, setRatioIdx] = useState(1); // 3:4
  const [portrait, setPortrait] = useState(true);
  const [mp, setMp] = useState(2.2);
  const [denoise, setDenoise] = useState(BULK_DEFAULT_DENOISE);
  // Phase O: per-batch repeat count
  const [repeats, setRepeats] = useState(1);

  const [staged, setStaged] = useState<Staged[]>([]);
  const stagedRef = useRef(staged);
  const [srcMode, setSrcMode] = useState<"images" | "videos">("images");
  const [videos, setVideos] = useState<StagedVideo[]>([]);
  const videosRef = useRef(videos);
  // Latest lists, readable from run()'s async flow without stale closures.
  useEffect(() => {
    stagedRef.current = staged;
    videosRef.current = videos;
  }, [staged, videos]);
  // The mounted players — Run captures the frame each one is paused on.
  const videoEls = useRef(new Map<string, HTMLVideoElement>());
  const [dragging, setDragging] = useState(false);

  const [phase, setPhase] = useState<"idle" | "uploading" | "creating">("idle");
  const [uploadedCount, setUploadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [batches, setBatches] = useState<BatchListRow[]>([]);
  const [grokReady, setGrokReady] = useState<boolean | null>(null);

  async function loadTemplates() {
    try {
      const res = await fetch("/api/templates", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setTemplates(data.templates ?? []);
        setMigrationPending(Boolean(data.migrationPending));
      }
    } catch {
      // header still renders; the empty state explains itself
    }
  }

  useEffect(() => {
    loadTemplates();
    fetch("/api/bulk/caption", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setGrokReady(Boolean(d.keySet)))
      .catch(() => setGrokReady(false));
    // Recent batches — RLS-scoped read; before the migration this just errors
    // quietly and the list stays empty.
    createClient()
      .from("bulk_batches")
      .select("id, name, total, status, created_at")
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (data) setBatches(data as BatchListRow[]);
      });
  }, []);

  function selectTemplate(t: Template) {
    setSelectedTemplateId(t.id);
    // The template's tuned denoise seeds the slider (still per-run adjustable);
    // every other template field is fixed — preview only, editing is in the studio.
    setDenoise(normalizeBulkDenoise(t.denoise));
  }

  async function addFiles(list: FileList | File[]) {
    if (srcMode === "videos") {
      const files = [...list].filter((f) => f.type.startsWith("video/"));
      const room = MAX_VIDEOS - videosRef.current.length;
      if (room <= 0) return;
      const takes = files.slice(0, room);
      const measured = await Promise.all(takes.map(measureVideo));
      setVideos((prev) => [
        ...prev,
        ...takes.map((file, i) => ({
          id: crypto.randomUUID(),
          file,
          url: measured[i].url,
          duration: measured[i].dur,
          width: measured[i].w,
          height: measured[i].h,
        })),
      ]);
      return;
    }
    const files = [...list].filter((f) => f.type.startsWith("image/"));
    const room = MAX_ITEMS - stagedRef.current.length;
    if (room <= 0) return;
    const takes = files.slice(0, room);
    const measured = await Promise.all(takes.map(measure));
    setStaged((prev) => [
      ...prev,
      ...takes.map((file, i) => ({
        id: crypto.randomUUID(),
        file,
        preview: measured[i].url,
        width: measured[i].w,
        height: measured[i].h,
      })),
    ]);
  }

  function removeStaged(id: string) {
    setStaged((prev) => {
      const gone = prev.find((s) => s.id === id);
      if (gone) URL.revokeObjectURL(gone.preview);
      return prev.filter((s) => s.id !== id);
    });
  }

  function removeVideo(id: string) {
    setVideos((prev) => {
      const gone = prev.find((v) => v.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((v) => v.id !== id);
    });
    videoEls.current.delete(id);
  }

  const sourceCount = srcMode === "videos" ? videos.length : staged.length;
  const undecodable = srcMode === "videos" && videos.some((v) => v.width === 0);
  const totalCost = sourceCount * repeats * cost;
  const fixedDims = computeDims(mp, RATIOS[ratioIdx], portrait);

  const balance = credits ?? 0;
  const insufficient = credits != null && totalCost > balance;
  const ready =
    phase === "idle" &&
    sourceCount > 0 &&
    !undecodable &&
    !!selectedTemplateId &&
    !insufficient &&
    grokReady !== false;

  async function run() {
    if (!ready || !selectedTemplateId) return;
    setError(null);
    setPhase("uploading");
    setUploadedCount(0);

    // The upload list: dropped files in images mode; in videos mode, each
    // player's currently-paused frame is captured right here — the videos
    // themselves never leave the browser.
    let list: { file: File; width?: number; height?: number; name: string }[];
    if (srcMode === "videos") {
      try {
        list = await Promise.all(
          videosRef.current.map(async (v) => {
            const el = videoEls.current.get(v.id);
            if (!el || el.videoWidth === 0) {
              throw new Error(`${v.file.name}: video isn't decodable in this browser`);
            }
            el.pause();
            const blob = await captureFrame(el);
            const base = v.file.name.replace(/\.[a-z0-9]+$/i, "");
            return {
              file: new File([blob], `${base}-${fmtTime(el.currentTime)}.jpg`, {
                type: "image/jpeg",
              }),
              width: el.videoWidth,
              height: el.videoHeight,
              name: v.file.name,
            };
          }),
        );
      } catch (e) {
        setPhase("idle");
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    } else {
      list = stagedRef.current.map((s) => ({
        file: s.file,
        width: s.width || undefined,
        height: s.height || undefined,
        name: s.file.name,
      }));
    }

    const uploaded: ({ sourceUrl: string; width?: number; height?: number } | null)[] =
      new Array(list.length).fill(null);
    const failures: string[] = [];

    await parallel(list, 4, async (s, i) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const fd = new FormData();
          fd.append("image", s.file);
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          uploaded[i] = {
            sourceUrl: data.url,
            width: s.width || undefined,
            height: s.height || undefined,
          };
          setUploadedCount((c) => c + 1);
          return;
        } catch (e) {
          if (attempt === 1) {
            failures.push(`${s.name}: ${e instanceof Error ? e.message : e}`);
          }
        }
      }
    });

    if (failures.length > 0) {
      setPhase("idle");
      setError(
        `${failures.length} upload${failures.length === 1 ? "" : "s"} failed — nothing was started, no credits spent. First error: ${failures[0]}`,
      );
      return;
    }

    setPhase("creating");
    try {
      const res = await fetch("/api/bulk/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: selectedTemplateId,
          aspect,
          width: fixedDims.width,
          height: fixedDims.height,
          mp,
          denoise,
          repeats,
          items: uploaded,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "batch create failed");
      router.push(`/bulk/${data.batchId}?run=1`);
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="wrap">
      <StudioHeader />
      <div className="lab-head">
        <h2 className="txn-title">Bulk — batch generation</h2>
        <p className="packs-hint">
          Drop up to {MAX_ITEMS} images, pick a template, Run. Each image is captioned by
          Grok, then regenerated with the template&apos;s LoRA and tuned settings.
          Or switch to <b>Video frames</b>: drop videos, scrub each to its best frame,
          and only those frames are generated. Captions are free; each generation costs{" "}
          {cost} credits.
        </p>
      </div>

      {migrationPending && (
        <div className="banner banner--warn">
          The templates migration hasn&apos;t been applied yet — run{" "}
          <code>supabase/phase-r-templates.sql</code> first.
        </div>
      )}
      {grokReady === false && (
        <div className="banner banner--warn">
          GROK_API isn&apos;t configured on the server — captioning can&apos;t run.
        </div>
      )}

      <div className="lab-layout">
        <div className="panel lab-panel">
          <div className="field">
            <label>
              Template{" "}
              <span className="dims-readout">
                {templates.length === 0 ? "none saved yet" : `${templates.length} saved`}
              </span>
            </label>
            {templates.length > 0 && (
              <select
                value={selectedTemplateId ?? ""}
                onChange={(e) => {
                  const t = templates.find((x) => x.id === e.target.value);
                  if (t) selectTemplate(t);
                  else setSelectedTemplateId(null);
                }}
              >
                <option value="">— pick a template —</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.trigger} · ×{t.strength}
                  </option>
                ))}
              </select>
            )}
            {templates.length === 0 && (
              <p className="lora-empty">
                No templates yet — dial in a LoRA in the studio (Img → Img) and hit
                &quot;Save as template&quot;. A template is the character plus its tuned
                settings; bulk runs from it.
              </p>
            )}
          </div>

          {selectedTemplateId &&
            (() => {
              const t = templates.find((x) => x.id === selectedTemplateId);
              if (!t) return null;
              return (
                <div className="field template-preview">
                  <label>
                    Template preview
                    <span className="dims-readout">edit in the studio</span>
                  </label>
                  <dl className="tpl-grid">
                    <dt>LoRA</dt>
                    <dd title={t.hf_url}>
                      {t.hf_url.split("/").pop()} ×{Number(t.strength)}
                    </dd>
                    <dt>Trigger</dt>
                    <dd>{t.trigger}</dd>
                    <dt>Features</dt>
                    <dd className="tpl-clamp">{t.features}</dd>
                    <dt>Sampler</dt>
                    <dd>
                      {t.sampler} / {t.scheduler} · {t.steps} steps · cfg {Number(t.cfg)} ·
                      turbo ×{Number(t.turbo_lora_strength)}
                    </dd>
                    <dt>Denoise</dt>
                    <dd>{Number(t.denoise).toFixed(2)} — seeds the slider below</dd>
                  </dl>
                </div>
              );
            })()}

          <div className="field">
            <label>Resolution</label>
            <div className="mode-tabs">
              <button
                type="button"
                className={aspect === "3:4" ? "active" : ""}
                onClick={() => setAspect("3:4")}
              >
                Fixed size ({fixedDims.width}×{fixedDims.height})
              </button>
              <button
                type="button"
                className={aspect === "source" ? "active" : ""}
                onClick={() => setAspect("source")}
              >
                Preserve source (~{mp.toFixed(1)} MP)
              </button>
            </div>
            {aspect === "3:4" && (
              <div className="ratio-row" style={{ marginTop: 8 }}>
                <div className="ratio-chips">
                  {RATIOS.map((r, i) => (
                    <button
                      type="button"
                      key={r.label}
                      className={`chip ${i === ratioIdx ? "active" : ""}`}
                      onClick={() => setRatioIdx(i)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="chip"
                  title="swap orientation"
                  onClick={() => setPortrait(!portrait)}
                >
                  {portrait ? "portrait" : "landscape"}
                </button>
              </div>
            )}
            <div className="mp-control" style={{ marginTop: 8 }}>
              <input
                type="range"
                min={0.25}
                max={MAX_MP}
                step={0.05}
                value={mp}
                onChange={(e) => setMp(Number(e.target.value))}
              />
              <input
                type="number"
                min={0.25}
                max={MAX_MP}
                step={0.05}
                value={mp}
                onChange={(e) => setMp(Math.min(MAX_MP, Math.max(0.25, Number(e.target.value))))}
              />
            </div>
            <p className="packs-hint">
              {aspect === "3:4"
                ? `${mp.toFixed(2)} MP · every image renders at ${fixedDims.width}×${fixedDims.height}.`
                : `${mp.toFixed(2)} MP · every image keeps its own aspect ratio at ~${mp.toFixed(2)} MP.`}
            </p>
          </div>

          <div className="field">
            <label>
              Generations per image
              <span className="dims-readout">×{repeats}</span>
            </label>
            <div className="mp-control">
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={repeats}
                onChange={(e) => setRepeats(Number(e.target.value))}
              />
              <input
                type="number"
                min={1}
                max={6}
                step={1}
                value={repeats}
                onChange={(e) =>
                  setRepeats(Math.min(6, Math.max(1, Math.round(Number(e.target.value) || 1))))
                }
              />
            </div>
            <p className="packs-hint">
              Each image is generated {repeats === 1 ? "once" : `${repeats} times with different seeds`};
              the caption is written once per image.
            </p>
          </div>

          <div className="field">
            <label htmlFor="bulk-denoise">
              Denoise
              <span className="dims-readout">
                {denoise.toFixed(2)}
                {denoise === BULK_DEFAULT_DENOISE ? " · calibrated" : ""}
              </span>
            </label>
            <div className="mp-control">
              <input
                id="bulk-denoise"
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={denoise}
                onChange={(e) => setDenoise(Number(e.target.value))}
              />
              <input
                type="number"
                min={0.05}
                max={1}
                step={0.01}
                value={denoise}
                onChange={(e) =>
                  setDenoise(Math.min(1, Math.max(0.05, Number(e.target.value))))
                }
              />
            </div>
            <p className="packs-hint">
              How far each image moves from its source. Higher = more the
              character, less the original. Applies to this run only.
            </p>
          </div>

          <div className="bulk-cost">
            <span>
              {sourceCount} {srcMode === "videos" ? "frame" : "image"}
              {sourceCount === 1 ? "" : "s"}
              {repeats > 1 ? ` × ${repeats}` : ""} × {cost} cr = <b>{totalCost} cr</b>
            </span>
            <span className={insufficient ? "err-text" : "muted"}>
              balance {credits ?? "—"}
              {credits != null && !insufficient ? ` → ${balance - totalCost} left` : ""}
              {insufficient ? " — not enough" : ""}
            </span>
          </div>

          {error && <p className="err-text">{error}</p>}

          <button className="generate" disabled={!ready} onClick={run}>
            {phase === "uploading"
              ? `Staging ${uploadedCount}/${sourceCount}…`
              : phase === "creating"
                ? "Creating batch…"
                : sourceCount === 0
                  ? srcMode === "videos"
                    ? "Add videos first"
                    : "Add images first"
                  : undecodable
                    ? "Remove undecodable videos"
                    : !selectedTemplateId
                      ? "Pick a template"
                      : insufficient
                        ? `Needs ${totalCost} cr`
                        : `Run — ${sourceCount} ${srcMode === "videos" ? "frame" : "image"}${sourceCount === 1 ? "" : "s"} · ${totalCost} cr`}
          </button>
        </div>

        <div className="lab-results">
          <div className="mode-tabs" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={srcMode === "images" ? "active" : ""}
              onClick={() => setSrcMode("images")}
            >
              Images{staged.length > 0 ? ` (${staged.length})` : ""}
            </button>
            <button
              type="button"
              className={srcMode === "videos" ? "active" : ""}
              onClick={() => setSrcMode("videos")}
            >
              Video frames{videos.length > 0 ? ` (${videos.length})` : ""}
            </button>
          </div>

          <label
            className={`dropzone bulk-dropzone ${dragging ? "over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
            }}
          >
            <input
              type="file"
              accept={srcMode === "videos" ? "video/*" : "image/*"}
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <span>
              {srcMode === "videos"
                ? videos.length === 0
                  ? `Drop videos here (or click) — up to ${MAX_VIDEOS}. Scrub each one to the frame you want; only that frame is generated.`
                  : `${videos.length}/${MAX_VIDEOS} videos — drop more or click`
                : staged.length === 0
                  ? `Drop images here (or click) — up to ${MAX_ITEMS}`
                  : `${staged.length}/${MAX_ITEMS} staged — drop more or click`}
            </span>
          </label>

          {srcMode === "images" && staged.length > 0 && (
            <div className="bulk-thumbs">
              {staged.map((s) => (
                <div key={s.id} className="bulk-thumb" title={s.file.name}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.preview} alt={s.file.name} />
                  {phase === "idle" && (
                    <button type="button" className="img-remove" onClick={() => removeStaged(s.id)}>
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {srcMode === "videos" && videos.length > 0 && (
            <div className="bulk-videos">
              {videos.map((v) => (
                <VideoRow
                  key={v.id}
                  item={v}
                  disabled={phase !== "idle"}
                  onRemove={() => removeVideo(v.id)}
                  onEl={(el) => {
                    if (el) videoEls.current.set(v.id, el);
                    else videoEls.current.delete(v.id);
                  }}
                />
              ))}
            </div>
          )}

          {srcMode === "videos" && videos.length > 0 && (
            <p className="packs-hint">
              Wherever a player is paused is its selected frame — Run captures exactly
              what you see. The videos themselves are never uploaded.
            </p>
          )}

          {batches.length > 0 && (
            <div className="bulk-batches">
              <label>Past batches</label>
              {batches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="bulk-batch-row"
                  onClick={() => router.push(`/bulk/${b.id}`)}
                >
                  <span className="bulk-batch-name">{b.name || `Batch ${b.id.slice(0, 8)}`}</span>
                  <span className="muted">{b.total} images</span>
                  <span className={`bulk-badge bulk-badge--${b.status}`}>{b.status}</span>
                  <span className="dcard-time">{new Date(b.created_at).toLocaleString()}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// One video, one frame. The player IS the selector: scrub/step to the frame
// you want and leave it paused there — Run captures the displayed frame.
function VideoRow({
  item,
  disabled,
  onRemove,
  onEl,
}: {
  item: StagedVideo;
  disabled: boolean;
  onRemove: () => void;
  onEl: (el: HTMLVideoElement | null) => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const dur = item.duration;

  function seek(t: number) {
    const el = ref.current;
    if (!el) return;
    el.pause();
    const clamped = Math.min(Math.max(t, 0), dur || 0);
    el.currentTime = clamped;
    setTime(clamped);
  }

  function toggle() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }

  if (item.width === 0) {
    return (
      <div className="video-row">
        <div className="video-scrub">
          <span className="err-text" style={{ flex: 1 }}>
            {item.file.name} — this browser can&apos;t decode it. Convert to H.264 MP4.
          </span>
          {!disabled && (
            <button type="button" className="chip" onClick={onRemove}>
              remove
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="video-row">
      <video
        ref={(el) => {
          ref.current = el;
          onEl(el);
        }}
        src={item.url}
        preload="auto"
        playsInline
        muted
        onClick={toggle}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <div className="video-scrub">
        <button type="button" className="chip" onClick={toggle}>
          {playing ? "❚❚" : "▶"}
        </button>
        <input
          type="range"
          min={0}
          max={dur || 0}
          step={0.01}
          value={Math.min(time, dur || 0)}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <span className="video-time">
          {fmtTime(time)} / {fmtTime(dur || 0)}
        </span>
      </div>
      <div className="video-scrub">
        <button type="button" className="chip" onClick={() => seek(time - 1)}>
          −1s
        </button>
        <button type="button" className="chip" onClick={() => seek(time - FRAME)}>
          −1f
        </button>
        <button type="button" className="chip" onClick={() => seek(time + FRAME)}>
          +1f
        </button>
        <button type="button" className="chip" onClick={() => seek(time + 1)}>
          +1s
        </button>
        <span className="video-name" title={item.file.name}>
          {item.file.name} · {item.width}×{item.height}
        </span>
        {!disabled && (
          <button type="button" className="chip" onClick={onRemove}>
            remove
          </button>
        )}
      </div>
    </div>
  );
}
