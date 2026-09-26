"use client";

// Studio's lightbox — THE MediaLightbox shell (R4 owns it) fed by the studio store; this file
// owns the rail's content (docs/REDESIGN_2026-09.md §5 R1 · App Screens "lightbox").
// Navigation walks the gallery's current set in gallery order (Video: the videos under the
// character / Failed filter; dev mode's Image tab: the old filter), non-done slots included.
// A Wan 3.0 row's rail: the character (face + name) and whom it replaced (Gemini's target,
// "@Video1" dropped), the exact inputs with their tokens (uploads(params.job); each a link to its
// full-res original in a new tab — R13), resolution ·
// length / model / ratio / time / cost on the Atlas key, the prompt that shipped (R13), then
// Reuse + Send to Board. Other rows
// (dev mode images, old SKY videos) keep the parameter table.

import { IMAGES_OFF, useStudio } from "@/components/studio/useStudioState";
import { useDevMode } from "@/lib/useDevMode";
import { toast } from "@/components/ui/feedback";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { isWanRow, wanAtlasUsd } from "@/lib/useSpend";
import StatusPill from "@/components/ui/StatusPill";
import Button from "@/components/ui/Button";
import { LoraChip } from "@/components/ui/chips";
import TokenChip from "@/components/bar/TokenChip";
import SendToBoard from "@/components/studio/SendToBoard";
import { InputLink, ShippedPrompt, inputWhat } from "@/components/studio/RailBits";
import { lengthOf, matchesVideoFilter, replacedOf, subjectOf, subjectsLabel, subjectsOf, videosOf } from "@/components/studio/studioJobs";
import { isVideoJob, matchesFilter, type Job } from "@/lib/jobs";
import { VIDEO_URL_RE } from "@/lib/media";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploads } from "@/lib/wan/compose";
import type { WanJob, WanUpload } from "@/lib/wan/types";

function param(j: Job, key: string): string {
  const v = j.params?.[key];
  return v == null ? "—" : String(v);
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** 480×854 → "9:16" (near enough: the frame is rounded to even pixels). */
function aspect(w: number, h: number): string {
  for (const [x, y] of [[9, 16], [16, 9], [1, 1], [4, 3], [3, 4]]) if (Math.abs(w / h - x / y) < 0.02) return `${x}:${y}`;
  const g = gcd(w, h);
  return `${w / g}:${h / g}`;
}

/** The exact inputs of a Wan row, in upload order (the clip last, as it goes to Atlas). */
function inputsOf(j: Job): WanUpload[] {
  const job = j.params?.job as WanJob | undefined;
  let list: WanUpload[] = [];
  try {
    if (job && Array.isArray(job.characters)) list = uploads(job);
  } catch {
    list = [];
  }
  if (!list.length && Array.isArray(j.params?.uploads)) list = j.params!.uploads as WanUpload[];
  const pics = list.filter((u) => u.role !== "video" && u.url);
  const clip = list.find((u) => u.role === "video" && u.url);
  return clip ? [...pics, clip] : pics;
}

const stem = (name: string) => name.replace(/\.[a-z0-9]{2,4}$/i, "");
function clipName(j: Job): string {
  const c = (j.params?.job as { clip?: unknown } | undefined)?.clip;
  const n = c && typeof c === "object" ? (c as { name?: unknown }).name : undefined;
  const u = typeof c === "string" ? c : c && typeof c === "object" ? (c as { url?: unknown }).url : undefined;
  const raw = typeof n === "string" && n ? n : typeof u === "string" ? decodeURIComponent(u.split("?")[0].split("/").pop() ?? "") : "";
  return stem(raw);
}

export default function Lightbox() {
  const s = useStudio();
  // Image rows can't be reused without dev mode — no Reuse control on them.
  const { images } = useDevMode();
  const canReuse = (j: Job) => images || isVideoJob(j);
  const list =
    s.tab === "video" ? videosOf(s.jobs).filter((j) => matchesVideoFilter(j, s.videoFilter, s.video.characters)) : s.jobs.filter((j) => matchesFilter(j, s.filter));
  const byId = new Map(list.map((j) => [j.id, j]));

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

  const title = (j: Job): string => {
    if (!isWanRow(j)) return isVideoJob(j) ? "video" : "image";
    const who = subjectsLabel(subjectsOf(j, s.video.characters)).replace(/ · /g, " and ");
    const clip = clipName(j);
    const set = (j.params?.settings ?? {}) as { resolution?: unknown };
    const len = lengthOf(j);
    return [
      [who, clip].filter(Boolean).join(" in ") || "video",
      typeof set.resolution === "string" ? set.resolution : null,
      len ? `${len} s` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const wanRail = (job: Job) => {
    const who = subjectOf(job, s.video.characters);
    const replaced = replacedOf(job);
    const set = (job.params?.settings ?? {}) as { resolution?: unknown; ratio?: unknown };
    const pw = job.params?.width;
    const ph = job.params?.height;
    const len = lengthOf(job);
    const elapsed = job.completedAt && job.startedAt ? `${((job.completedAt - job.startedAt) / 1000).toFixed(1)} s` : "—";
    const ins = inputsOf(job);
    return (
      <>
        {job.status === "error" && <StatusPill state="failed">failed · nothing charged</StatusPill>}
        {job.status === "generating" && <StatusPill state="running">running</StatusPill>}
        {(job.status === "queued" || job.status === "submitting") && <StatusPill state="queued" />}
        {job.status === "error" && job.error && <p className="rs-lb-prompt">{job.error}</p>}
        <div className="st-lbwho">
          {who.face ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(who.face, 64)} alt="" onError={thumbFallback} />
          ) : (
            <i />
          )}
          <span>
            <b>{who.name || "Subject 1"}</b>
            {replaced && <span>replaced {replaced}</span>}
          </span>
        </div>
        {ins.length > 0 && (
          <div className="st-lbins">
            {ins.map((u) => (
              <InputLink key={u.token} url={u.url} token={u.token} what={inputWhat(u)} className="in">
                {u.role === "video" ? (
                  <video src={`${u.url}#t=0.5`} preload="metadata" muted playsInline />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbUrl(u.url, 200)} alt="" onError={thumbFallback} loading="lazy" />
                )}
                <TokenChip token={u.token} media />
              </InputLink>
            ))}
          </div>
        )}
        <table className="rs-lb-params">
          <tbody>
            <tr><td>resolution · length</td><td>{String(set.resolution ?? "—")} · {len ? `${len} s` : "—"}</td></tr>
            <tr><td>model</td><td>wan3</td></tr>
            <tr>
              <td>ratio</td>
              <td>
                {String(set.ratio ?? "adaptive")}
                {typeof pw === "number" && typeof ph === "number" && pw > 0 && ph > 0 ? ` · ${aspect(pw, ph)}` : ""}
              </td>
            </tr>
            <tr><td>time</td><td>{elapsed}</td></tr>
            <tr><td>cost</td><td>{job.status === "error" ? "$0 · nothing charged" : `${fmtUsdFlat(wanAtlasUsd(job))} · Atlas key`}</td></tr>
          </tbody>
        </table>
        <ShippedPrompt params={job.params} />
      </>
    );
  };

  const railBody = (it: LightboxItem) => {
    const job = byId.get(it.id);
    if (!job) return null;
    if (isWanRow(job)) return wanRail(job);
    const video = isVideoJob(job) || (!!job.images?.[0] && VIDEO_URL_RE.test(job.images[0]));
    const elapsed =
      job.completedAt && job.startedAt ? `${((job.completedAt - job.startedAt) / 1000).toFixed(1)}s` : "—";
    const rowCost =
      BILLING_MODE === "usd" ? `≈ ${fmtUsd(video ? estVideoUsd() : estImageUsd())}` : `${video ? "—" : s.cost} cr`;
    const loras: { name: string; strength: number }[] = Array.isArray(job.params?.loras)
      ? (job.params!.loras as { name: string; strength: number }[])
      : [];
    const customLoraUrl = typeof job.params?.customLoraUrl === "string" ? job.params.customLoraUrl : null;
    return (
      <>
        {job.status === "done" && <StatusPill state="done" />}
        {job.status === "error" && <StatusPill state="failed">{job.dbId ? "failed · refunded" : "failed"}</StatusPill>}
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
            <tr><td>model</td><td>{job.model ?? (video ? "video" : "raw")}</td></tr>
            {!video && (
              <>
                <tr><td>sampler</td><td>{param(job, "sampler")} / {param(job, "scheduler")}</td></tr>
                <tr><td>steps / cfg</td><td>{param(job, "steps")} / {param(job, "cfg")}</td></tr>
                <tr><td>denoise</td><td>{param(job, "denoise")}</td></tr>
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
    const url = job.status === "done" ? job.images?.[0] : undefined;
    return (
      <div className="st-lbfoot">
        {canReuse(job) && (
          <Button
            hint="R"
            disabled={!job.dbId}
            onClick={() => {
              s.reuseById(job.dbId!);
              s.setLightboxId(null);
            }}
          >
            Reuse
          </Button>
        )}
        <SendToBoard url={url} name={title(job)} />
      </div>
    );
  };

  return (
    <MediaLightbox
      items={items}
      openId={s.lightboxId}
      onOpen={(id) => s.setLightboxId(id)}
      topLeft={(it) => {
        const job = byId.get(it.id);
        return job?.dbId ? job.dbId.slice(0, 4) : "····";
      }}
      kindLabel={(it) => {
        const job = byId.get(it.id);
        return job ? title(job) : "video";
      }}
      renderRail={railBody}
      railFoot={railFoot}
      railDefaultOpen
      onReuse={(it) => {
        const job = byId.get(it.id);
        if (job && !canReuse(job)) {
          toast({ title: IMAGES_OFF });
          return;
        }
        if (job?.dbId) {
          s.reuseById(job.dbId);
          s.setLightboxId(null);
        }
      }}
      keysLine="← → · i · esc"
    />
  );
}
