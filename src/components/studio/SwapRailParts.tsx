"use client";

// A swap row's lightbox rail and foot (Studio › Image, IMAGE.md §4 — lightbox-4a, grid-groups), moved
// out of studio/Lightbox.tsx unchanged (bulk-k, 2026-09-29) so the Bulk › Photos monitor's lightbox
// (bulk/SwapBulkLightbox.tsx) shows the same rail without the Studio store: both are fed a feed Job
// (params.swap, params.promptMeta, the graded images) and the picked picture, and SwapFoot takes its
// Reuse as canvas / Run again as callbacks.
//   SwapRail    — state, the character, the exact inputs with their tokens (a hovered thumb lights
//                 its <imageN> in the Written prompt, opening the fold), notes · canvas · settings ·
//                 seed · cost · file (the seed and the file follow the pick), the Written prompt fold
//   SwapFoot    — Download (the picked picture, untouched), Download all n · zip, Reuse as canvas,
//                 Run again
// lut-toggle (2026-09-29): both take the Lightbox's LUT switch — with it off, the picked output's file is
// its raw decode (the rail's file line "2/4 · raw_1.png", Download n that file, its size) and the zip
// holds the raw files (<name>-raw-<date>.zip); Reuse as canvas / Run again stay on the graded ones.
// cap3-history (2026-09-29): History › Videos and the character page show a swap row's lightbox with these
// too; SwapFoot's Reuse as canvas / Run again are optional — History passes neither (its own Reuse follows
// the foot), and the row of them is left out.
//   swapInputs  — a swap's pictures in <imageN> order (the canvas, head / body / expressions, the
//                 clothing, the extras) · swapTag — "@Image2" → "<image2>"
// upscale 2026-09-30: useFileSize / mb are exported for the upscale rail's Download (UpscaleRailParts).

import { useEffect, useState } from "react";
import { useIsPhone } from "@/lib/useIsPhone";
import { toast } from "@/components/ui/feedback";
import { zipFiles } from "@/components/board/boardApi";
import { estSwapUsd, fmtUsd, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import StatusPill from "@/components/ui/StatusPill";
import Button from "@/components/ui/Button";
import TokenChip from "@/components/bar/TokenChip";
import { InputLink, ShippedPrompt } from "@/components/studio/RailBits";
import { swapFailedAt, swapOf, swapTooltip } from "@/components/studio/studioJobs";
import { fmtClock } from "@/components/bar/RunColumn";
import { downloadUrl } from "@/lib/download";
import { rawShown } from "@/components/studio/SwapCompare";
import type { Job } from "@/lib/jobs";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

/** "output_0.png" — the file's own name. */
export const fileName = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() ?? "");
/** "IMG_3649.JPG" → "JPG" ("" without an extension). */
const extOf = (url: string) => /\.([a-z0-9]{2,4})$/i.exec(fileName(url))?.[1]?.toUpperCase() ?? "";
/** "elena/valentine" → "elena-valentine" (a zip's name). */
export const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
export const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

/** The original's size in bytes (a HEAD with the cache-buster — the edge copy must carry the CORS
 *  headers, as downloadUrl does); null until known or when it can't be read. */
export function useFileSize(url: string | undefined): number | null {
  const [size, setSize] = useState<{ url: string; bytes: number } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    fetch(`${url}${url.includes("?") ? "&" : "?"}cors=${Date.now()}`, { method: "HEAD", cache: "no-store", mode: "cors" })
      .then((r) => {
        const bytes = Number(r.headers.get("content-length"));
        if (alive && r.ok && bytes > 0) setSize({ url, bytes });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  return size && size.url === url ? size.bytes : null;
}

/** A swap's pictures in <imageN> order: the canvas, the character's three, the clothing, the extras. */
export function swapInputs(job: Job): { url: string; token: string; what: string }[] {
  const sw = swapOf(job);
  if (!sw) return [];
  const out: { url: string; token: string; what: string }[] = [];
  const add = (url: string | undefined, what: string) => {
    if (url) out.push({ url, token: `@Image${out.length + 1}`, what });
  };
  add(sw.canvasUrl, "the canvas");
  add(sw.refs.head, "head");
  add(sw.refs.body, "body");
  add(sw.refs.expressions, "expressions");
  add(sw.refs.clothing, "clothing");
  for (const u of sw.refs.extras ?? []) add(u, "an extra picture");
  return out;
}

/** The rail's "@Image2" → the swap prompt's own tag, "<image2>" (the BFS prompt's lower-case tags). */
export const swapTag = (token: string) => token.replace(/^@Image(\d+)$/, "<image$1>");

/** A swap's rail (IMAGE.md §4): state, the character, the exact inputs, notes · canvas · settings ·
 *  seed · cost · file (the seed and the file follow the picked picture: `pick` 0 = the original,
 *  k = output k; the file its raw decode while `lut` is off), the written prompt folded away. */
export function SwapRail({
  job,
  pick,
  lut = true,
  name,
  face,
}: {
  job: Job;
  pick: number;
  /** the LUT switch (off = the raw decode's file) */
  lut?: boolean;
  name: string;
  face: string;
}) {
  const phone = useIsPhone();
  // the hovered input's tag in the written prompt ("<image2>"), and the fold — a hover opens it
  const [lit, setLit] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const sw = swapOf(job);
  if (!sw) return null;
  const done = job.status === "done";
  const url = done ? (pick === 0 ? sw.canvasUrl : rawShown(job.rawImages, pick, lut) || job.images?.[pick - 1]) : undefined;
  const count = done ? (job.images?.length ?? 0) : 0;
  const sec = rowGpuSeconds(job.params);
  const meta = job.params?.promptMeta as { usd?: unknown } | undefined;
  const geminiUsd = typeof meta?.usd === "number" && meta.usd > 0 ? meta.usd : null;
  const took = job.completedAt && job.startedAt ? fmtClock((job.completedAt - job.startedAt) / 1000) : null;
  const when = new Date(job.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const ins = swapInputs(job);
  const failedAt = swapFailedAt(job);
  return (
    <>
      {job.status === "error" && <StatusPill state="failed">{failedAt ? `failed at ${failedAt}` : "failed"}</StatusPill>}
      {job.status === "generating" && <StatusPill state="running">{swapTooltip(job) || "running"}</StatusPill>}
      {(job.status === "queued" || job.status === "submitting") && <StatusPill state="queued">{swapTooltip(job) || "queued"}</StatusPill>}
      {job.status === "error" && job.error && <p className="rs-lb-prompt">{job.error}</p>}
      <div className="st-lbwho">
        {face ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(face, 64)} alt="" onError={thumbFallback} />
        ) : (
          <i />
        )}
        <span>
          <b>{name || "Character"}</b>
          <span>
            {when}
            {took && (
              <>
                {" "}· took <span className="num">{took}</span>
              </>
            )}
          </span>
        </span>
      </div>
      {ins.length > 0 && (
        <div className="st-lbins">
          {ins.map((u) => (
            <InputLink
              key={u.token}
              url={u.url}
              token={u.token}
              what={u.what}
              className="in"
              onHover={
                phone
                  ? undefined
                  : (on) => {
                      setLit(on ? swapTag(u.token) : null);
                      if (on) setOpen(true);
                    }
              }
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(u.url, 200)} alt="" onError={thumbFallback} loading="lazy" />
              <TokenChip token={u.token} media />
            </InputLink>
          ))}
        </div>
      )}
      <dl className="st-lbrows">
        <dt>notes</dt>
        <dd>{sw.task.trim() || "—"}</dd>
        <dt>canvas</dt>
        <dd className="num">{fileName(sw.canvasUrl) || "—"}</dd>
        <dt>settings</dt>
        <dd className="num">
          {sw.steps} steps · ×{sw.batch}
        </dd>
        <dt>seed</dt>
        {/* one seed runs the whole batch (swapGraph: node 665) — the original has none */}
        <dd className="num">{done && pick === 0 ? "—" : (sw.seed ?? "random")}</dd>
        <dt>cost</dt>
        <dd className="num">
          {sec != null ? `${fmtUsd(gpuUsd(sec))} on RunPod` : `≈ ${fmtUsd(estSwapUsd(sw.steps, sw.batch))} on RunPod`}
          {geminiUsd != null && ` · prompt ${fmtUsd(geminiUsd)}`}
        </dd>
        {url && (
          <>
            <dt>file</dt>
            <dd className="num">{pick === 0 ? "canvas · original" : `${pick}/${count} · ${fileName(url)}`}</dd>
          </>
        )}
      </dl>
      {job.prompt.trim() && (
        <details className="st-lbwritten" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>Written prompt</summary>
          <ShippedPrompt params={{ prompt: job.prompt }} tags="swap" lit={lit} />
        </details>
      )}
    </>
  );
}

/** A swap's foot: Download (the picked picture, untouched — an output's 16-bit PNG, graded or raw as
 *  the LUT switch says, or the canvas; its size), "Download all n · zip" (n > 1; the raw files while the
 *  LUT is off), Reuse as canvas, Run again (each only when the page gives it). */
export function SwapFoot({
  job,
  pick,
  lut = true,
  zipName,
  onReuseCanvas,
  onRunAgain,
}: {
  job: Job;
  /** 0 = the original, k = output k */
  pick: number;
  /** the LUT switch: off = the raw decodes (Download n, the zip) */
  lut?: boolean;
  /** the zip's name ("aria-a4a6" → aria-a4a6-2026-09-29.zip) */
  zipName: string;
  /** absent = no Reuse as canvas (History) */
  onReuseCanvas?: () => void;
  /** absent = no Run again (History: its own Reuse) */
  onRunAgain?: () => void;
}) {
  const results = job.status === "done" ? (job.images ?? []) : [];
  const raws = job.status === "done" ? (job.rawImages ?? []) : [];
  const url = pick === 0 ? (results.length ? swapOf(job)?.canvasUrl || undefined : undefined) : rawShown(raws, pick, lut) || results[pick - 1];
  const bytes = useFileSize(url);
  const [zipping, setZipping] = useState(false);
  const kind = pick === 0 ? (url ? extOf(url) : "") : "PNG 16-bit";
  const hint = [kind, bytes ? mb(bytes) : ""].filter(Boolean).join(" · ") || undefined;
  // the graded originals as they are (JSZip stores them — no re-encode, no compression); the raw
  // decodes instead while the LUT is off (rawImages pair with the graded ones, one for one)
  const zipRaw = !lut && raws.length > 0;
  const zipAll = async () => {
    if (zipping || results.length < 2) return;
    setZipping(true);
    try {
      const { skipped } = await zipFiles(
        (zipRaw ? raws : results).map((u, i) => ({ url: u, name: `${zipRaw ? "raw" : "output"}_${i}.png` })),
        zipRaw ? `${zipName}-raw` : zipName,
      );
      if (skipped) toast({ title: "Zip incomplete", detail: `${skipped} of ${results.length} could not be fetched` });
    } catch (e) {
      toast({ title: "Zip failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipping(false);
    }
  };
  return (
    <div className="st-lbfoot st-lbsfoot">
      <span className="n">The picture here is a preview. Downloads are the original files, never re-encoded.</span>
      <Button disabled={!url} hint={hint} onClick={() => url && void downloadUrl(url)}>
        {pick === 0 ? "Download original" : results.length > 1 ? `Download ${pick}` : "Download"}
      </Button>
      {results.length > 1 && (
        <Button variant="ghost" disabled={zipping} hint={zipRaw ? "raw" : undefined} onClick={() => void zipAll()}>
          {zipping ? "Zipping…" : `Download all ${results.length} · zip`}
        </Button>
      )}
      {(onReuseCanvas || onRunAgain) && (
        <div className="row">
          {onReuseCanvas && (
            <Button
              variant="ghost"
              disabled={!url || pick === 0}
              title={pick === 0 ? "The original is this run's canvas already · Run again brings it back" : undefined}
              onClick={onReuseCanvas}
            >
              Reuse as canvas
            </Button>
          )}
          {onRunAgain && (
            <Button variant="ghost" onClick={onRunAgain}>
              Run again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
