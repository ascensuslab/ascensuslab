"use client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

// Pinboard tray (design 3a): horizontal strip of 62×82 thumbs at the bottom of
// the studio. Same pinboard_items API as the legacy sidebar — drag results in,
// upload from the PC, drag pins out onto any dropzone, pair a video with an
// image (drop an image ONTO a video thumb), queue all pairs as SKY videos at
// the Video tab's current preset/fps/seconds.

import { useEffect, useRef, useState, type DragEvent } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import { BILLING_MODE, estVideoUsd, fmtUsd } from "@/lib/pricing";
import { DropzoneThumb } from "@/components/ui/Thumb";
import ConfirmDialog from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { GEN_DRAG_TYPE, VIDEO_URL_RE } from "@/components/CardMedia";
import { VIDEO_PRESETS } from "@/lib/video-presets";

type Pin = {
  id: string;
  kind: "image" | "video";
  url: string;
  generation_id: string | null;
  pair_image_url: string | null;
  sort: number;
  created_at: string;
};

function droppedUrl(e: DragEvent): { url: string; genId?: string } | null {
  const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
  if (!url || !/^https:\/\//.test(url.trim())) return null;
  const genId = e.dataTransfer.getData(GEN_DRAG_TYPE) || undefined;
  return { url: url.trim().split("\n")[0], genId };
}

export default function PinTray() {
  const s = useStudio();
  const [pins, setPins] = useState<Pin[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [overId, setOverId] = useState<string | null>(null);
  const [zoneOver, setZoneOver] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [queueing, setQueueing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let on = true;
    const refresh = async () => {
      try {
        const res = await fetch("/api/pinboard", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && on) {
          setPins(data.pins ?? []);
          setMigrationPending(Boolean(data.migrationPending));
        }
      } catch {
        // tray just stays empty
      }
    };
    refresh();
    const onChanged = () => refresh();
    window.addEventListener("rs-pins-changed", onChanged);
    return () => {
      on = false;
      window.removeEventListener("rs-pins-changed", onChanged);
    };
  }, []);
  const reload = () => window.dispatchEvent(new Event("rs-pins-changed"));

  async function addPin(url: string, generationId?: string) {
    try {
      const res = await fetch("/api/pinboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          kind: VIDEO_URL_RE.test(url) ? "video" : "image",
          generationId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "pin failed");
      setPins((prev) => (prev.some((p) => p.id === data.pin.id) ? prev : [...prev, data.pin]));
    } catch (e) {
      toast({ title: "Pin failed", detail: e instanceof Error ? e.message : String(e) });
    }
  }

  async function removePin(id: string) {
    setPins((prev) => prev.filter((p) => p.id !== id));
    await fetch("/api/pinboard", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => reload());
  }

  async function setPair(id: string, url: string | null) {
    setPins((prev) => prev.map((p) => (p.id === id ? { ...p, pair_image_url: url } : p)));
    await fetch("/api/pinboard", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, pairImageUrl: url }),
    }).catch(() => reload());
  }

  // PC files → the same upload endpoint the studio uses → pin the URL.
  async function stageFiles(files: FileList | File[]) {
    const images = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setUploadingCount(images.length);
    for (const file of images) {
      try {
        const fd = new FormData();
        fd.append("image", file);
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "upload failed");
        await addPin(data.url);
      } catch (e) {
        toast({ title: "Upload failed", detail: e instanceof Error ? e.message : String(e) });
      } finally {
        setUploadingCount((n) => n - 1);
      }
    }
  }

  const pairs = pins.filter((p) => p.kind === "video" && p.pair_image_url);
  const preset = VIDEO_PRESETS[s.video.presetIdx];
  // usd mode: est $ at video GPU time; credits mode: the classic cr math
  const pairsCostLabel =
    BILLING_MODE === "usd"
      ? `≈ ${fmtUsd(pairs.length * estVideoUsd())}`
      : s.video.cost != null
        ? `${pairs.length * s.video.cost} cr`
        : null;

  async function queuePairs() {
    setConfirmOpen(false);
    if (pairs.length === 0 || queueing) return;
    setQueueing(true);
    let ok = 0;
    for (const pin of pairs) {
      try {
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            videoUrl: pin.url,
            imageUrl: pin.pair_image_url,
            width: preset.w,
            height: preset.h,
            maxSeconds: s.video.seconds,
            fps: s.video.fps,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "submit failed");
        ok++;
      } catch (e) {
        toast({
          title: `Pair ${ok + 1} failed — stopped`,
          detail: e instanceof Error ? e.message : String(e),
        });
        break; // out of credits etc. — stop instead of burning through the rest
      }
    }
    window.dispatchEvent(new Event("credits-changed"));
    if (ok > 0)
      toast({ kind: "ok", title: `Queued ${ok} video${ok === 1 ? "" : "s"}`, detail: "watch the gallery" });
    setQueueing(false);
  }

  return (
    <div
      className="rs-tray"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) {
          stageFiles(e.dataTransfer.files);
          return;
        }
        const d = droppedUrl(e);
        if (d) addPin(d.url, d.genId);
      }}
    >
      <div className="rs-traylabel">
        <h3>Pinboard</h3>
        <span>
          {pins.length} · {pairs.length} pairs
        </span>
      </div>
      <div className="rs-traystrip">
        {migrationPending && (
          <span style={{ fontSize: "var(--rs-t-small)", color: "var(--rs-err)" }}>
            run supabase/phase-v-pinboard.sql to enable pins
          </span>
        )}
        {pins.map((pin) => {
          const pairable = pin.kind === "video";
          return (
            <div
              key={pin.id}
              className={`rs-thumb ${pairable ? "pairable" : ""} ${overId === pin.id ? "over" : ""}`}
              title={
                pairable
                  ? pin.pair_image_url
                    ? "paired — queue below · drag out to reuse"
                    : "drop a reference image on this video to pair it"
                  : pin.generation_id
                    ? "drag onto any dropzone · double-click to reuse"
                    : "drag onto any dropzone"
              }
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData("text/uri-list", pin.url);
                e.dataTransfer.setData("text/plain", pin.url);
                if (pin.generation_id) e.dataTransfer.setData(GEN_DRAG_TYPE, pin.generation_id);
              }}
              onDragOver={
                pairable
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setOverId(pin.id);
                    }
                  : undefined
              }
              onDragLeave={pairable ? () => setOverId(null) : undefined}
              onDrop={
                pairable
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setOverId(null);
                      const d = droppedUrl(e);
                      if (d && !VIDEO_URL_RE.test(d.url)) setPair(pin.id, d.url);
                    }
                  : undefined
              }
              onDoubleClick={() => {
                if (pin.generation_id) s.reuseById(pin.generation_id);
              }}
            >
              {VIDEO_URL_RE.test(pin.url) ? (
                <video src={pin.url} autoPlay muted loop playsInline preload="metadata" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(pin.url, 200)} onError={thumbFallback} alt="" loading="lazy" />
              )}
              {pin.kind === "video" && pin.pair_image_url && <span className="badge">i+v</span>}
              <span
                className="x"
                title="unpin"
                onClick={(e) => {
                  e.stopPropagation();
                  removePin(pin.id);
                }}
              >
                ×
              </span>
            </div>
          );
        })}
        <DropzoneThumb
          over={zoneOver}
          title="drop results/files here, or click to upload"
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setZoneOver(true);
          }}
          onDragLeave={() => setZoneOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setZoneOver(false);
            if (e.dataTransfer.files?.length) {
              stageFiles(e.dataTransfer.files);
              return;
            }
            const d = droppedUrl(e);
            if (d) addPin(d.url, d.genId);
          }}
        >
          {uploadingCount > 0 ? `up ${uploadingCount}…` : "drop / upload"}
        </DropzoneThumb>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) stageFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      <div className="rs-trayqueue">
        <span className="s">
          {pairs.length} pairs{pairsCostLabel != null ? ` · ${pairsCostLabel}` : ""} · {preset.label.split(" ")[0]} · {s.video.fps}→{s.video.fps * 2}fps
        </span>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          disabled={pairs.length === 0 || queueing}
          onClick={() => setConfirmOpen(true)}
        >
          {queueing ? "Queueing…" : "Queue all pairs as video"}
        </button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        title={`Queue ${pairs.length} video generation${pairs.length === 1 ? "" : "s"}?`}
        confirmLabel={`Queue ${pairs.length}`}
        onConfirm={queuePairs}
        onCancel={() => setConfirmOpen(false)}
      >
        {`${preset.w}×${preset.h} · ${s.video.fps}→${s.video.fps * 2} fps · ≤${s.video.seconds}s each${pairsCostLabel != null ? ` · ${pairsCostLabel} total` : ""}. Resolution/fps/length come from the Video tab.`}
      </ConfirmDialog>
    </div>
  );
}
