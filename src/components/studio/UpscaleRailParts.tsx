"use client";

// An upscale row's lightbox rail and foot (Studio › Upscale, 2026-09-30 — opus5-changes/2026-09-30-upscale/
// PLAN.md), in SwapRailParts' manner: fed a feed Job (params.upscale — upscaleOf) and callbacks, no store.
//   UpscaleRail — state, the source (its first frame + "source"; a click opens THAT row in the lightbox when
//                 the Studio's set has it, else the file itself in a new tab), then source · engine · output ·
//                 length · cost · time · file
//   UpscaleFoot — Download original (the mirrored mp4, untouched — its size), then Upscale (this result
//                 again — an upscale of an upscale is allowed) and Run again (its source + resolution back in
//                 the Upscale tab), each only when the page gives it
// INSTANT (2026-10-06, docs/INSTANT.md): the source's first frame is its poster still (VideoStill), never the mp4.

import StatusPill from "@/components/ui/StatusPill";
import Button from "@/components/ui/Button";
import TokenChip from "@/components/bar/TokenChip";
import { fmtClock } from "@/components/bar/RunColumn";
import { InputLink } from "@/components/studio/RailBits";
import { fileName, mb, useFileSize } from "@/components/studio/SwapRailParts";
import { engineName, upscaleOf, upscaleUsdOf } from "@/components/studio/useUpscale";
import { downloadUrl } from "@/lib/download";
import { fmtUsdFlat } from "@/lib/pricing";
import type { Job } from "@/lib/jobs";
import VideoStill from "@/components/ui/VideoStill";

/** "$0.03" — a sub-cent figure keeps its third digit ("$0.006", the rate "$0.003") */
const money = (usd: number) => (usd < 0.01 ? `$${usd.toFixed(3)}` : fmtUsdFlat(usd));

/** An upscale's rail (see the header). `sourceTitle` = how the lightbox names the source row ("" = its
 *  file name); `onSource` = open the source row (absent = the Studio's set doesn't have it). */
export function UpscaleRail({ job, sourceTitle, onSource }: { job: Job; sourceTitle?: string; onSource?: () => void }) {
  const up = upscaleOf(job);
  if (!up) return null;
  const done = job.status === "done";
  const url = done ? job.images?.[0] : undefined;
  const usd = upscaleUsdOf(job);
  const took = job.completedAt && job.startedAt ? fmtClock((job.completedAt - job.startedAt) / 1000) : null;
  const when = new Date(job.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const src = up.sourceUrl;
  const thumb = src ? <VideoStill src={src} thumbWidth={200} hoverPlay={false} /> : <i />;
  const srcName = sourceTitle || (src ? fileName(src) : "") || "—";
  return (
    <>
      {job.status === "error" && <StatusPill state="failed">failed · nothing charged</StatusPill>}
      {job.status === "generating" && <StatusPill state="running">upscaling</StatusPill>}
      {(job.status === "queued" || job.status === "submitting") && <StatusPill state="queued" />}
      {job.status === "error" && job.error && <p className="rs-lb-prompt">{job.error}</p>}
      <div className="st-lbwho">
        <span>
          <b>
            {up.resolution} · {up.fps} fps
          </b>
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
      {src && (
        <div className="st-lbins">
          {onSource ? (
            <button type="button" className="in st-usrc" title="open the source video" aria-label="open the source video" onClick={onSource}>
              {thumb}
              <TokenChip token="source" media />
            </button>
          ) : (
            <InputLink url={src} token="source" what="the source video" className="in">
              {thumb}
              <TokenChip token="source" media />
            </InputLink>
          )}
        </div>
      )}
      <dl className="st-lbrows">
        <dt>source</dt>
        <dd>
          {onSource ? (
            <button type="button" className="st-link st-usrc-l" onClick={onSource}>
              {up.sourceId ? `${up.sourceId.slice(0, 4)} · ` : ""}
              {srcName}
            </button>
          ) : (
            <>
              {up.sourceId ? `${up.sourceId.slice(0, 4)} · ` : ""}
              {srcName}
            </>
          )}
        </dd>
        <dt>engine</dt>
        <dd>
          {engineName(up.engine)} · {up.toolVersion}
        </dd>
        <dt>output</dt>
        <dd className="num">
          {up.resolution} · {up.fps} fps
        </dd>
        <dt>length</dt>
        <dd className="num">{up.sourceSeconds ? fmtClock(up.sourceSeconds) : "—"}</dd>
        <dt>cost</dt>
        <dd className="num">
          {job.status === "error" ? "$0 · nothing charged" : usd !== null ? `≈ ${money(usd)} · Atlas key` : `${money(up.usdPerSecond)} / s · Atlas key`}
        </dd>
        {url && (
          <>
            <dt>file</dt>
            <dd className="num">{fileName(url)}</dd>
          </>
        )}
      </dl>
    </>
  );
}

/** An upscale's foot (see the header). */
export function UpscaleFoot({ job, onUpscale, onRunAgain }: { job: Job; onUpscale?: () => void; onRunAgain?: () => void }) {
  const url = job.status === "done" ? job.images?.[0] : undefined;
  const bytes = useFileSize(url);
  const hint = ["MP4", bytes ? mb(bytes) : ""].filter(Boolean).join(" · ");
  return (
    <div className="st-lbfoot st-lbsfoot">
      <span className="n">The video here streams the original file; the download is that file, never re-encoded.</span>
      <Button disabled={!url} hint={url ? hint : undefined} onClick={() => url && void downloadUrl(url)}>
        Download original
      </Button>
      {(onUpscale || onRunAgain) && (
        <div className="row">
          {onUpscale && (
            <Button variant="ghost" disabled={!url} title="Upscale this result again" onClick={onUpscale}>
              Upscale
            </Button>
          )}
          {onRunAgain && (
            <Button variant="ghost" title="Its source and resolution back in the Upscale tab" onClick={onRunAgain}>
              Run again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
