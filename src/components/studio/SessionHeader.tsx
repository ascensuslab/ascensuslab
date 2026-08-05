"use client";

// Session header: SESSION · counts · filter chips (All/Images/Video/Failed)
// + the select/zip/clear session actions as chips on the same row.

import { useState } from "react";
import JSZip from "jszip";
import { useStudio } from "@/components/studio/useStudioState";
import { Chip } from "@/components/ui/chips";
import { parallel } from "@/lib/parallel";
import type { GalleryFilter } from "@/lib/jobs";
import ModelPicker from "@/components/models/ModelPicker";

const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "images", label: "Images" },
  { id: "video", label: "Video" },
  { id: "failed", label: "Failed" },
];

export default function SessionHeader() {
  const s = useStudio();
  // add-to-model picker (drop 9) for the ticked selection
  const [mpickAt, setMpickAt] = useState<{ left: number; top: number } | null>(null);
  const running = s.jobs.filter((j) => j.status === "generating" || j.status === "submitting").length;
  const queued = s.jobs.filter((j) => j.status === "queued").length;
  const done = s.jobs.filter((j) => j.status === "done").length;
  const doneJobs = s.jobs.filter((j) => j.status === "done" && j.images?.[0]);
  const selWithDb = doneJobs.filter((j) => s.selected.has(j.id) && j.dbId);

  // Client-side zip of the ticked results — same CORS-dodging fetch as bulk.
  async function downloadSelected() {
    const picks = doneJobs.filter((j) => s.selected.has(j.id));
    if (picks.length === 0 || s.zipLabel) return;
    s.setZipLabel(`fetching 0/${picks.length}`);
    try {
      const zip = new JSZip();
      let failures = 0;
      let fetched = 0;
      await parallel(picks, 4, async (j, i) => {
        try {
          const raw = j.images![0];
          // Unique query param forces a Cloudflare-edge MISS so the copy comes
          // back WITH CORS headers.
          const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${i}`;
          let res: Response | null = null;
          for (let attempt = 0; attempt < 3 && !res?.ok; attempt++) {
            if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
            res = await fetch(url, { cache: "reload", mode: "cors" }).catch(() => null);
          }
          if (!res?.ok) throw new Error(res ? String(res.status) : "fetch failed");
          const ext = raw.match(/\.(png|jpe?g|webp)(\?|$)/i)?.[1] ?? "png";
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

  return (
    <div className="rs-secthead">
      <h2 className="rs-sectionhead">Session</h2>
      <span className="n">
        {done} results · {running} running · {queued} queued
      </span>
      <span className="f">
        {s.zipLabel && <span className="n rs-mono">{s.zipLabel}</span>}
        {s.selecting ? (
          <>
            <Chip onClick={() => s.setSelected(new Set(doneJobs.map((j) => j.id)))}>All</Chip>
            <Chip onClick={() => s.setSelected(new Set())}>None</Chip>
            <Chip
              outline
              disabled={selWithDb.length === 0}
              onClick={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setMpickAt({ left: Math.min(rect.left, window.innerWidth - 320), top: rect.bottom + 6 });
              }}
            >
              Add {s.selected.size ? `${selWithDb.length} ` : ""}to model ▸
            </Chip>
            <Chip on={s.selected.size > 0} onClick={downloadSelected} disabled={!!s.zipLabel}>
              Download {s.selected.size}
            </Chip>
            <Chip
              onClick={() => {
                s.setSelecting(false);
                s.setSelected(new Set());
              }}
            >
              Done
            </Chip>
            {mpickAt && (
              <ModelPicker
                payload={{
                  header: `Add ${selWithDb.length === 1 ? "1 result" : `${selWithDb.length} results`} to`,
                  generations: selWithDb.map((j) => ({ generationId: j.dbId!, mediaIdx: 0 })),
                  foot: "The results keep their History rows, prompts and seeds. Adding only bundles them.",
                }}
                style={{ position: "fixed", left: mpickAt.left, top: mpickAt.top, zIndex: 40 }}
                onClose={() => setMpickAt(null)}
                onAdded={() => {
                  s.setSelecting(false);
                  s.setSelected(new Set());
                }}
              />
            )}
          </>
        ) : (
          <>
            {FILTERS.map((f) => (
              <Chip key={f.id} on={s.filter === f.id} onClick={() => s.setFilter(f.id)}>
                {f.label}
              </Chip>
            ))}
            <Chip onClick={() => s.setSelecting(true)} disabled={doneJobs.length === 0} title="select results to download as zip">
              Select
            </Chip>
            <Chip
              onClick={() =>
                s.setJobs((prev) => prev.filter((j) => j.status !== "done" && j.status !== "error"))
              }
              disabled={done === 0 && s.jobs.every((j) => j.status !== "error")}
              title="clear finished results from the session (history keeps them)"
            >
              Clear
            </Chip>
            <span className="n rs-mono" style={{ marginLeft: 6 }}>
              /row
            </span>
            {[3, 4, 5, 6].map((n) => (
              <Chip
                key={n}
                on={s.galleryCols === n}
                onClick={() => s.setGalleryCols(n)}
                title={`${n} images per row`}
              >
                {n}
              </Chip>
            ))}
          </>
        )}
      </span>
    </div>
  );
}
