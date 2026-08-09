"use client";

// Studio's lightbox — THE MediaLightbox shell fed by the studio store.
// Navigation walks the CURRENT FILTER's set in gallery order, non-done slots
// included; the Job meta rail (params table, LoRAs, reuse/add/download) stays
// studio-owned and renders through the shell's rail slots. Rail open by
// default here (drop 12 §7); `i` collapses it.

import { useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd } from "@/lib/pricing";
import StatusPill from "@/components/ui/StatusPill";
import Button from "@/components/ui/Button";
import { LoraChip } from "@/components/ui/chips";
import { isVideoJob, matchesFilter, type Job } from "@/lib/jobs";
import { VIDEO_URL_RE } from "@/lib/media";
import { downloadUrl } from "@/lib/download";
import ModelPicker from "@/components/models/ModelPicker";

function param(j: Job, key: string): string {
  const v = j.params?.[key];
  return v == null ? "—" : String(v);
}

export default function Lightbox() {
  const s = useStudio();
  const list = s.jobs.filter((j) => matchesFilter(j, s.filter));
  const byId = new Map(list.map((j) => [j.id, j]));
  // add-to-model picker (drop 9) — remembers which generation it was opened
  // for, so navigation/close dismisses it without any effect.
  const [mpickFor, setMpickFor] = useState<string | null>(null);

  const items: LightboxItem[] = list.map((j) => {
    const url = j.images?.[0];
    const video = isVideoJob(j) || (!!url && VIDEO_URL_RE.test(url));
    return {
      id: j.id,
      url: j.status === "done" ? url : undefined,
      video,
      statusWord: j.status === "error" ? `failed — ${j.error ?? ""}` : j.status,
    };
  });

  const railBody = (it: LightboxItem) => {
    const job = byId.get(it.id);
    if (!job) return null;
    const video = isVideoJob(job) || (!!job.images?.[0] && VIDEO_URL_RE.test(job.images[0]));
    const elapsed =
      job.completedAt && job.startedAt
        ? `${((job.completedAt - job.startedAt) / 1000).toFixed(1)}s`
        : "—";
    const rowCost =
      BILLING_MODE === "usd"
        ? `≈ ${fmtUsd(video ? estVideoUsd() : estImageUsd())}`
        : `${video ? (s.video.cost ?? "—") : s.cost} cr`;
    const loras: { name: string; strength: number }[] = Array.isArray(job.params?.loras)
      ? (job.params!.loras as { name: string; strength: number }[])
      : [];
    const customLoraUrl = typeof job.params?.customLoraUrl === "string" ? job.params.customLoraUrl : null;
    return (
      <>
        {job.status === "done" && <StatusPill state="done" />}
        {job.status === "error" && (
          <StatusPill state="failed">{job.dbId ? "failed · refunded" : "failed"}</StatusPill>
        )}
        {job.status === "generating" && <StatusPill state="running">running</StatusPill>}
        {(job.status === "queued" || job.status === "submitting") && <StatusPill state="queued" />}
        <p className="rs-lb-prompt">{job.prompt || "—"}</p>
        {(loras.length > 0 || customLoraUrl) && (
          <div className="rs-lb-loras">
            {loras.map((l) => (
              <LoraChip key={l.name}>
                {l.name.replace(/^.*\//, "")} · {l.strength}
              </LoraChip>
            ))}
            {customLoraUrl && <LoraChip>{customLoraUrl.split("/").pop()}</LoraChip>}
          </div>
        )}
        <table className="rs-lb-params">
          <tbody>
            <tr><td>dimensions</td><td>{job.width}×{job.height}</td></tr>
            <tr><td>model</td><td>{video ? "sky" : (job.model ?? "raw")}</td></tr>
            {!video && (
              <>
                <tr><td>sampler</td><td>{param(job, "sampler")} / {param(job, "scheduler")}</td></tr>
                <tr><td>steps / cfg</td><td>{param(job, "steps")} / {param(job, "cfg")}</td></tr>
                <tr><td>denoise</td><td>{param(job, "denoise")}</td></tr>
                <tr><td>detailer</td><td>{job.params?.detailer ? "on" : "off"}</td></tr>
              </>
            )}
            <tr><td>seed</td><td>{job.seed || "—"}</td></tr>
            <tr><td>elapsed</td><td>{elapsed}</td></tr>
            <tr><td>cost</td><td>{rowCost}</td></tr>
            <tr><td>created</td><td>{new Date(job.startedAt).toLocaleString()}</td></tr>
          </tbody>
        </table>
      </>
    );
  };

  const railFoot = (it: LightboxItem) => {
    const job = byId.get(it.id);
    if (!job) return null;
    const url = job.images?.[0];
    const mpickOpen = !!job.dbId && mpickFor === job.dbId;
    return (
      <>
        <Button
          block
          hint="R"
          disabled={!job.dbId}
          onClick={() => {
            s.reuseById(job.dbId!);
            s.setLightboxId(null);
          }}
        >
          Reuse exact inputs
        </Button>
        <Button
          block
          variant="ghost"
          hint="M"
          disabled={!job.dbId || job.status !== "done"}
          onClick={() => setMpickFor(mpickOpen ? null : (job.dbId ?? null))}
        >
          Add to model ▸
        </Button>
        <div className="row">
          <Button variant="ghost" size="sm" hint="D" disabled={!url} onClick={() => url && downloadUrl(url)}>
            Download
          </Button>
        </div>
        {mpickOpen && job.dbId && (
          <ModelPicker
            payload={{
              header: "Add this generation to",
              generations: [{ generationId: job.dbId, mediaIdx: 0 }],
              foot: "Adds the image as it is. Reuse, pin and download stay where they are.",
            }}
            style={{ position: "fixed", right: 12, bottom: 170, width: 296, zIndex: 60 }}
            onClose={() => setMpickFor(null)}
          />
        )}
      </>
    );
  };

  return (
    <MediaLightbox
      items={items}
      openId={s.lightboxId}
      onOpen={(id) => {
        s.setLightboxId(id);
        if (id === null) setMpickFor(null);
      }}
      topLeft={(it) => {
        const job = byId.get(it.id);
        return job?.dbId ? job.dbId.slice(0, 4) : "····";
      }}
      topContext={`filter: ${s.filter}`}
      renderRail={railBody}
      railFoot={railFoot}
      railDefaultOpen
      onReuse={(it) => {
        const job = byId.get(it.id);
        if (job?.dbId) {
          s.reuseById(job.dbId);
          s.setLightboxId(null);
        }
      }}
      onAddToModel={(it) => {
        const job = byId.get(it.id);
        if (job?.dbId && job.status === "done") {
          setMpickFor(mpickFor === job.dbId ? null : job.dbId);
        }
      }}
      keysLine="← → prev/next · esc close · space play · i inspector · M add to model · R D · ⇧← first"
    />
  );
}
