"use client";

// Media lightbox (Addendum 02): stage (1fr, #08080a in BOTH themes — the one
// deliberate non-token surface) + themed 320px meta rail. Navigation walks the
// CURRENT FILTER's set in gallery order, non-done slots included, so ←/→ never
// skips and the counter matches the gallery; a filter change while open
// rebases the position instead of closing. Keyboard-first:
// ← → prev/next · esc close · space play · R reuse · D download · ⇧← first.

import { useEffect, useRef, useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd } from "@/lib/pricing";
import StatusPill from "@/components/ui/StatusPill";
import Button from "@/components/ui/Button";
import { LoraChip } from "@/components/ui/chips";
import { isVideoJob, matchesFilter, type Job } from "@/lib/jobs";
import { VIDEO_URL_RE } from "@/components/CardMedia";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import ModelPicker from "@/components/models/ModelPicker";

function param(j: Job, key: string): string {
  const v = j.params?.[key];
  return v == null ? "—" : String(v);
}

export default function Lightbox() {
  const s = useStudio();
  const open = s.lightboxId !== null;
  const list = s.jobs.filter((j) => matchesFilter(j, s.filter));
  const idx = list.findIndex((j) => j.id === s.lightboxId);
  const job = idx >= 0 ? list[idx] : undefined;
  // add-to-model picker (drop 9) — anchored inside the meta rail, shortcut M.
  // Open-state is DERIVED (picker remembers which generation it was opened
  // for), so navigation/close dismisses it without any effect.
  const [mpickFor, setMpickFor] = useState<string | null>(null);
  const mpickOpen = open && !!job?.dbId && mpickFor === job.dbId;
  const setMpickOpen = (v: boolean | ((o: boolean) => boolean)) => {
    const next = typeof v === "function" ? v(mpickOpen) : v;
    setMpickFor(next ? (job?.dbId ?? null) : null);
  };
  // Rebase on filter change: the current item left the set → clamp to the
  // remembered position in the new set (or close if it emptied). The ref is
  // only ever touched inside the effect (compiler rule: no refs in render);
  // the rebase costs one imperceptible blank frame.
  const lastIdx = useRef(0);
  useEffect(() => {
    if (idx >= 0) {
      lastIdx.current = idx;
    } else if (open) {
      const clamped = list[Math.max(0, Math.min(lastIdx.current, list.length - 1))];
      queueMicrotask(() => s.setLightboxId(clamped ? clamped.id : null));
    }
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  // Mouse drag-to-scroll on the filmstrip (trackpads scroll natively; mice
  // can't). A >5px drag suppresses the click so thumbs don't fire on release.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const onStripPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !stripRef.current) return;
    drag.current = { x: e.clientX, left: stripRef.current.scrollLeft, moved: false };
    stripRef.current.classList.add("dragging");
  };
  const onStripPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !stripRef.current) return;
    const dx = e.clientX - drag.current.x;
    if (Math.abs(dx) > 5) drag.current.moved = true;
    stripRef.current.scrollLeft = drag.current.left - dx;
  };
  const onStripPointerUp = () => {
    stripRef.current?.classList.remove("dragging");
    // keep `moved` around for the click that follows pointerup
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };
  const stripClickBlocked = () => Boolean(drag.current?.moved);

  const url = job?.images?.[0];
  const video = !!job && (isVideoJob(job) || (!!url && VIDEO_URL_RE.test(url)));

  // keep the filmstrip's current thumb in view
  useEffect(() => {
    if (!open) return;
    stripRef.current
      ?.querySelector(".cur")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [open, idx]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // the picker owns the keyboard while open (its own esc stops propagation;
      // typing in its inputs must not trigger lightbox verbs)
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const go = (n: number) => {
        const next = list[Math.max(0, Math.min(list.length - 1, idx + n))];
        if (next) s.setLightboxId(next.id);
      };
      switch (e.key) {
        case "Escape":
          e.preventDefault();
          if (mpickOpen) setMpickOpen(false);
          else s.setLightboxId(null);
          break;
        case "ArrowRight":
          e.preventDefault();
          go(1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          if (e.shiftKey && list[0]) s.setLightboxId(list[0].id);
          else go(-1);
          break;
        case " ":
          if (videoRef.current) {
            e.preventDefault();
            if (videoRef.current.paused) videoRef.current.play();
            else videoRef.current.pause();
          }
          break;
        case "r":
        case "R":
          if (job?.dbId) {
            s.reuseById(job.dbId);
            s.setLightboxId(null);
          }
          break;
        case "d":
        case "D":
          if (url) downloadUrl(url);
          break;
        case "m":
        case "M":
          if (job?.dbId && job.status === "done") {
            e.preventDefault();
            setMpickOpen((o) => !o);
          }
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!open || !job) return null;

  const shortId = job.dbId ? job.dbId.slice(0, 4) : "····";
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
    <div className="rs-lightbox">
      <div className="rs-lb-stagewrap">
        <div className="rs-lb-top">
          <span>{shortId}</span>
          <span className="rs-lb-kind">{video ? "video" : "image"}</span>
          <span>
            {idx + 1} / {list.length} · filter: {s.filter}
          </span>
          <div className="rs-glassacts">
            {url && <span onClick={() => downloadUrl(url)}>Download</span>}
            <span onClick={() => s.setLightboxId(null)}>Close · esc</span>
          </div>
        </div>
        <div className="rs-lb-stage">
          {job.status === "done" && url ? (
            video ? (
              <video ref={videoRef} src={url} controls loop playsInline autoPlay muted />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={job.prompt} />
            )
          ) : (
            <span
              className="rs-mono"
              style={{ color: "rgba(255,255,255,.5)", fontSize: "var(--rs-t-chip)", textTransform: "uppercase", letterSpacing: ".1em" }}
            >
              {job.status === "error" ? `failed — ${job.error ?? ""}` : job.status}
            </span>
          )}
          {idx > 0 && (
            <button type="button" className="rs-lb-nav prev" onClick={() => s.setLightboxId(list[idx - 1].id)}>
              ‹
            </button>
          )}
          {idx < list.length - 1 && (
            <button type="button" className="rs-lb-nav next" onClick={() => s.setLightboxId(list[idx + 1].id)}>
              ›
            </button>
          )}
        </div>
        <div
          className="rs-lb-strip"
          ref={stripRef}
          onPointerDown={onStripPointerDown}
          onPointerMove={onStripPointerMove}
          onPointerUp={onStripPointerUp}
          onPointerLeave={onStripPointerUp}
        >
          {list.map((j) => {
            const u = j.images?.[0];
            return (
              <button
                type="button"
                key={j.id}
                className={`th ${j.id === job.id ? "cur" : ""}`}
                onClick={() => {
                  if (!stripClickBlocked()) s.setLightboxId(j.id);
                }}
              >
                {j.status === "done" && u ? (
                  VIDEO_URL_RE.test(u) ? (
                    <video src={u} autoPlay muted loop playsInline preload="metadata" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(u, 200)} onError={thumbFallback} alt="" loading="lazy" />
                  )
                ) : (
                  <span className="st">{j.status === "error" ? "failed" : j.status}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <aside className="rs-lb-rail">
        <div className="rs-lb-railbody">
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
        </div>
        <div className="rs-lb-foot">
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
            onClick={() => setMpickOpen((o) => !o)}
          >
            Add to model ▸
          </Button>
          <div className="row">
            <Button variant="ghost" size="sm" hint="D" disabled={!url} onClick={() => url && downloadUrl(url)}>
              Download
            </Button>
          </div>
          <span className="rs-lb-keys">← → prev/next · esc close · space play · M add to model · R D · ⇧← first</span>
        </div>
        {mpickOpen && job.dbId && (
          <ModelPicker
            payload={{
              header: "Add this generation to",
              generations: [{ generationId: job.dbId, mediaIdx: 0 }],
              foot: "Adds the image as it is. Reuse, pin and download stay where they are.",
            }}
            style={{ position: "fixed", right: 12, bottom: 170, width: 296, zIndex: 60 }}
            onClose={() => setMpickOpen(false)}
          />
        )}
      </aside>
    </div>
  );
}
