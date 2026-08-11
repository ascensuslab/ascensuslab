"use client";

// The gallery: uniform 3/4 tiles (states render inside the box — the grid
// never reflows), hover overlay with mono meta + Open chip, click-select
// synced with the ledger. Newest first.
// Drop 12 §6: selection is a property of the grid — hover pick check,
// shift-range, ⌘A, THE bar. The header Select cluster is gone.

import { useEffect, useState } from "react";
import JSZip from "jszip";
import { useStudio } from "@/components/studio/useStudioState";
import Tile from "@/components/ui/Tile";
import { Empty } from "@/components/ui/feedback";
import { Selbar } from "@/components/ui/unified";
import Button from "@/components/ui/Button";
import ModelPicker from "@/components/models/ModelPicker";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { anchorStyle } from "@/lib/anchor";
import { parallel } from "@/lib/parallel";
import { matchesFilter, type Job } from "@/lib/jobs";

function fmtElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

function tileMeta(j: Job): string {
  const id = j.dbId ? j.dbId.slice(0, 4) : "····";
  const secs =
    j.completedAt && j.startedAt ? ` · ${((j.completedAt - j.startedAt) / 1000).toFixed(1)}s` : "";
  return `${id} · ${j.width}×${j.height}${secs}`;
}

export default function Gallery() {
  const s = useStudio();
  const shown = s.jobs.filter((j) => matchesFilter(j, s.filter));
  const doneJobs = shown.filter((j) => j.status === "done" && j.images?.[0]);
  const { picked, pick, all, none } = useRangeSelect(doneJobs.map((j) => j.id));
  const pickMode = picked.size > 0;
  const [mpickStyle, setMpickStyle] = useState<React.CSSProperties | null>(null);
  const selWithDb = doneJobs.filter((j) => picked.has(j.id) && j.dbId);

  // 1s tick for elapsed timers while anything is active.
  const anyActive = s.jobs.some(
    (j) => j.status === "submitting" || j.status === "queued" || j.status === "generating",
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [anyActive]);

  // esc clears the selection (the lightbox owns esc while it is open);
  // ⌘A picks every finished result in the current filter
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (s.lightboxId) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && doneJobs.length) {
        e.preventDefault();
        all();
      } else if (e.key === "Escape") {
        none();
        setMpickStyle(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s.lightboxId, doneJobs.length, all, none]);

  // Client-side zip of the picked results — same CORS-dodging fetch as bulk.
  async function downloadSelected() {
    const picks = doneJobs.filter((j) => picked.has(j.id));
    if (picks.length === 0 || s.zipLabel) return;
    s.setZipLabel(`fetching 0/${picks.length}`);
    try {
      const zip = new JSZip();
      let failures = 0;
      let fetched = 0;
      await parallel(picks, 4, async (j, i) => {
        try {
          const raw = j.images![0];
          const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${i}`;
          let res: Response | null = null;
          for (let attempt = 0; attempt < 3 && !res?.ok; attempt++) {
            if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
            res = await fetch(url, { cache: "reload", mode: "cors" }).catch(() => null);
          }
          if (!res?.ok) throw new Error(res ? String(res.status) : "fetch failed");
          // videos ride the same zip — never file an .mp4 as .png
          const ext = raw.match(/\.(png|jpe?g|webp|gif|mp4|webm|mov)(\?|$)/i)?.[1]
            ?? ((res.headers.get("content-type") ?? "").startsWith("video/") ? "mp4" : "png");
          zip.file(`${String(i + 1).padStart(3, "0")}-seed-${j.seed}.${ext}`, await res.blob());
        } catch {
          failures++;
        } finally {
          fetched++;
          s.setZipLabel(`fetching ${fetched}/${picks.length}`);
        }
      });
      if (Object.keys(zip.files).length === 0) {
        s.setZipLabel("zip failed — couldn't fetch the images");
        setTimeout(() => s.setZipLabel(null), 4000);
        return;
      }
      const blob = await zip.generateAsync({ type: "blob" }, (meta) =>
        s.setZipLabel(`zipping ${Math.round(meta.percent)}%`),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `studio-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      if (failures > 0) {
        s.setZipLabel(`${failures} image(s) failed to fetch`);
        setTimeout(() => s.setZipLabel(null), 4000);
      } else {
        s.setZipLabel(null);
      }
    } catch {
      s.setZipLabel("zip failed");
      setTimeout(() => s.setZipLabel(null), 4000);
    }
  }

  const cols = { gridTemplateColumns: `repeat(${s.galleryCols},1fr)` };

  if (shown.length === 0) {
    return (
      <div className="rs-gallery" style={cols}>
        <div className="rs-gallery-empty">
          <Empty
            title={s.filter === "all" ? "No results yet" : `Nothing ${s.filter === "failed" ? "failed" : `matching ${s.filter}`} this session`}
            detail={s.filter === "all" ? "pick a template and generate" : "switch the filter to see the rest"}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="rs-gallery" style={cols}>
      {shown.map((j) => {
        const url = j.images?.[0];
        const status =
          j.status === "error"
            ? ("failed" as const)
            : j.status === "done"
              ? ("done" as const)
              : j.status === "generating"
                ? ("generating" as const)
                : ("queued" as const);
        const pickable = j.status === "done" && !!url;
        return (
          <Tile
            key={j.id}
            status={status}
            url={url}
            selected={s.selectedId === j.id}
            picked={picked.has(j.id)}
            onPick={pickable ? (shift) => pick(j.id, shift) : undefined}
            pickVisible={pickMode}
            meta={tileMeta(j)}
            elapsed={
              j.status === "generating" || j.status === "queued" || j.status === "submitting"
                ? fmtElapsed(now - j.startedAt)
                : undefined
            }
            error={j.error}
            // "refunded" only when something was charged — a job that never
            // reached the provider (no dbId: validation rejected) deducted
            // nothing, so claiming a refund on it was simply false.
            subLabel={j.status === "error" && j.dbId ? "refunded" : undefined}
            generationId={j.dbId}
            onClick={(e) => {
              if (pickMode || e.shiftKey || e.metaKey || e.ctrlKey) {
                if (pickable) pick(j.id, e.shiftKey);
              } else {
                s.setSelectedId(s.selectedId === j.id ? null : j.id);
              }
            }}
            onOpen={url ? () => s.setLightboxId(j.id) : undefined}
            actions={
              j.status === "done" && url
                ? [{ label: "Open", onClick: () => s.setLightboxId(j.id), title: "preview (double-click works too)" }]
                : undefined
            }
          />
        );
      })}
      {pickMode && (
        <div style={{ gridColumn: "1 / -1", position: "sticky", bottom: 0, zIndex: 4 }}>
          <Selbar
            count={picked.size}
            breakdown="results"
            why="adding is a reference — History keeps every row"
            onDone={none}
          >
            <Button
              variant="ghost"
              size="sm"
              disabled={selWithDb.length === 0}
              onClick={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setMpickStyle(anchorStyle(rect, { width: 320, height: 440, align: "right" }));
              }}
            >
              Add to model ▸
            </Button>
            <Button variant="ghost" size="sm" disabled={!!s.zipLabel} onClick={downloadSelected}>
              {s.zipLabel ?? "Download (zip)"}
            </Button>
          </Selbar>
          {mpickStyle && (
            <ModelPicker
              payload={{
                header: `Add ${selWithDb.length === 1 ? "1 result" : `${selWithDb.length} results`} to`,
                generations: selWithDb.map((j) => ({ generationId: j.dbId!, mediaIdx: 0 })),
                foot: "The results keep their History rows, prompts and seeds. Adding only bundles them.",
              }}
              style={mpickStyle}
              onClose={() => setMpickStyle(null)}
              onAdded={() => {
                setMpickStyle(null);
                none();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
