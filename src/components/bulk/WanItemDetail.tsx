"use client";

// One clip of a Wan batch, in the monitor's side panel (2026-09-26, Daniel: "when I click on this
// whole row area it should change the right screen to display the status of that specific
// generation, the inputs used, the full prompt generated; going back shows the batch status
// again"). Read-only over the engine snapshot (items + gens), so realtime changes flow in:
//   1. Status — clip id + name, the state, sent / finished / elapsed, the failure verbatim, this
//      clip's Atlas cost (generation params.atlasUsd) and Prompt-enhance cost (params.analysisUsd),
//      and the key it ran on once a generation exists (`Key: <name> ····last4`, History's words via
//      rowAtlasKey + keyRefText over the shell's key state — useKeyMeta);
//   2. Inputs used — the character, the clip (length, trimmed), the outfit and background that
//      were actually used, its Misc references (the clip's own — "this clip" — else the batch's,
//      per-clip Misc 2026-09-30), the settings, and every @ picture as a thumb that opens the
//      ORIGINAL in a new tab (the R13 pattern of History's rail, copied — not imported);
//   3. The prompt — what shipped (params.prompt, "hand-edited" when params.promptEdited); before a
//      generation exists, the item's composed preview (bulk_items.prompt), labelled as a preview;
//   4. This clip's actions — open the output, Retry (the engine's retryLoop, the same path as the
//      row's Retry: it re-sends every failed clip, and says so).
// INSTANT (2026-10-06, docs/INSTANT.md): the output and every @ clip are poster stills — VideoStill, never the mp4 at rest.

import type { ReactNode } from "react";
import { toast } from "@/components/ui/feedback";
import { useKeyMeta } from "@/components/rail/AccountPopover";
import StatusPill, { type PillState } from "@/components/ui/StatusPill";
import SidePanel from "@/components/ui/SidePanel";
import { clipId } from "@/components/bulk/ClipGrid";
import VideoStill from "@/components/ui/VideoStill";
import { wanItemView, type WanBatchView } from "@/components/bulk/batchData";
import { genElapsedSec, type DisplayState, type SourceGroup } from "@/components/bulk/bulkDerive";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import { fmtClock } from "@/components/bar/RunColumn";
import { keyRefText, rowAtlasKey } from "@/lib/atlasKeys";
import { wanItemJob } from "@/lib/bulkWan";
import { VIDEO_URL_RE } from "@/lib/media";
import { fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploads } from "@/lib/wan/compose";
import { wanAutoDuration } from "@/lib/wan/settings";
import type { WanJob, WanUpload } from "@/lib/wan/types";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const posNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/** a url's file name, decoded */
const fileOf = (url: string): string => {
  const last = url.split("?")[0].split("/").pop() || "clip";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};
/** a picture slot ({url, name} | url) → its display name without the extension, null = none */
const picLabel = (v: unknown): string | null => {
  const url = typeof v === "string" ? v : str(obj(v).url);
  if (!url) return null;
  return (str(obj(v).name) || fileOf(url)).replace(/\.[a-z0-9]{2,5}$/i, "");
};
const hhmm = (iso: string | null | undefined): string | null =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : null;
/** the bar's words for "no wardrobe picture" (WardrobeRow's NONE, shortened) */
const CLIPS_OWN = "the clip’s own";

/** The clip's state as the design words it, and the pill it wears (Stone-toned in stone.css). */
export function wanClipState(st: DisplayState | undefined): { word: string; pill: PillState } {
  if (st === "done") return { word: "done", pill: "done" };
  if (st === "failed") return { word: "failed", pill: "failed" };
  if (st === "analyzing") return { word: "analyzing", pill: "running" };
  if (st === "captioning" || st === "submitting" || st === "generating") return { word: "generating", pill: "running" };
  return { word: "queued", pill: "queued" };
}

/** What an upload is, in words (the R13 tooltip words — RailBits' inputWhat, copied). */
const ROLE: Record<WanUpload["role"], string> = {
  video: "the clip",
  face: "face",
  body: "body",
  expressions: "expression sheet",
  outfit: "outfit",
  background: "the background",
  prop: "prop",
};
function whatOf(u: Pick<WanUpload, "role" | "char" | "label">): string {
  if (u.role === "prop") return u.label?.trim() ? `“${u.label.trim()}”` : "a prop";
  if (u.char === null || u.char === undefined) return ROLE[u.role];
  return `Subject ${u.char + 1}’s ${ROLE[u.role]}`;
}

export type ItemFacts = {
  id: string;
  name: string;
  state: { word: string; pill: PillState };
  sentAt: string | null;
  finishedAt: string | null;
  /** seconds: the generation's own (created → completed), else the live clock while running */
  elapsed: number | null;
  error: string | null;
  /** the generation's Atlas figure (not failed) — null when no generation / unknown */
  atlasUsd: number | null;
  analysisUsd: number | null;
  seconds: number | null;
  trimmed: boolean;
  clipUrl: string;
  outfit: string;
  outfitOwn: boolean;
  background: string;
  backgroundOwn: boolean;
  /** the Misc references' labels the clip used (its own, else the batch's) */
  props: string[];
  /** per-clip Misc: the clip had its own list (possibly empty) instead of the batch's */
  propsOwn: boolean;
  resolution: string;
  length: string;
  ratio: string;
  /** Sound off: the shipped settings.audio === false, else (no generation yet) the batch's */
  silent: boolean;
  /** the @ pictures, the clip last (History's row order) */
  pics: { url: string; token: string; what: string; video: boolean }[];
  prompt: { text: string; edited: boolean; preview: boolean } | null;
  outUrl: string | null;
};

/** The job the pictures are read from: what shipped (generation params.job), else the merged job
 *  the analysis wrote (item params.job), else the plain job the clip makes (wanItemJob). */
function jobOf(g: SourceGroup, e: BatchEngine): WanJob | null {
  const slot = g.slots[0];
  const shipped = obj(slot.gen?.params).job;
  if (Array.isArray(obj(shipped).characters)) return shipped as WanJob;
  const merged = slot.item.params?.job;
  if (merged && Array.isArray(merged.characters)) return merged;
  const bp = e.batch?.params;
  if (!bp?.character) return null;
  return wanItemJob(slot.item, {
    character: bp.character,
    background: bp.background ?? null,
    notes: bp.notes ?? "",
    extra: bp.extra ?? "",
    describe: bp.describe === true,
    props: bp.props ?? null,
  });
}

/** params.uploads as the generation stored it (what went to Atlas), when it is well formed */
function storedUploads(v: unknown): WanUpload[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const out: WanUpload[] = [];
  for (const x of v.map(obj)) {
    const role = str(x.role) as WanUpload["role"];
    if (!str(x.url) || !str(x.token) || !(role in ROLE)) return null;
    out.push({
      token: str(x.token),
      role,
      char: typeof x.char === "number" ? x.char : null,
      url: str(x.url),
      ...(str(x.label) ? { label: str(x.label) } : {}),
    });
  }
  return out;
}

export function itemFacts(g: SourceGroup, e: BatchEngine, wan: WanBatchView): ItemFacts {
  const slot = g.slots[0];
  const it = slot.item;
  const gen = slot.gen;
  const gp = obj(gen?.params);
  const ip = wanItemView(it.params);
  const state = wanClipState(slot.state);
  const running = state.pill === "running";
  const job = jobOf(g, e);
  const ch0 = obj(job?.characters?.[0]);

  const own = genElapsedSec(gen);
  const elapsed = own != null ? own : running && g.activeSince != null ? Math.max(0, (e.now - g.activeSince) / 1000) : null;
  const atlas = posNum(gp.atlasUsd);
  const analysis = posNum(gp.analysisUsd) || ip.analysisUsd;
  const seconds = ip.seconds ?? (posNum(obj(job?.clip).seconds) || null);

  // outfit / background actually used: the shipped job's when there is one, else the clip's own
  // snapshot (R8), else the batch's; none = the clip's own clothes / background
  const shipped = Array.isArray(obj(gp.job).characters);
  const outfit = shipped
    ? picLabel(ch0.outfit)
    : ip.outfit !== undefined
      ? picLabel(ip.outfit)
      : wan.outfitName && wan.outfitName.replace(/\.[a-z0-9]{2,5}$/i, "");
  const background = shipped
    ? picLabel(job?.background)
    : ip.background !== undefined
      ? picLabel(ip.background)
      : wan.backgroundName && wan.backgroundName.replace(/\.[a-z0-9]{2,5}$/i, "");
  // the references: the job's (it carries the clip's own list when it has one — wanItemJob), else
  // the clip's own snapshot (an own EMPTY list = none, never the batch's), else the batch's
  const propsOwn = ip.props !== undefined;
  const props = (job?.props?.length ? job.props : propsOwn ? (ip.props ?? []) : wan.props).map((p) => p.label);

  // settings: the shipped settings, else the batch's with the clip's own length
  const set = obj(gp.settings);
  const resolution = str(set.resolution) || wan.resolution;
  const ratio = str(set.ratio) || wan.ratio;
  const silent = "audio" in set ? set.audio === false : !wan.audio;
  let length: string;
  if (posNum(set.duration)) length = `${posNum(set.duration)} s`;
  else {
    const d = ip.duration ?? wan.duration;
    length = d === "auto" ? (seconds ? `auto · ≈ ${wanAutoDuration(seconds)} s` : "auto") : `${d} s`;
  }

  let ups: WanUpload[] = storedUploads(gp.uploads) ?? [];
  if (ups.length === 0 && job) {
    try {
      ups = uploads(job).filter((u) => u.url);
    } catch {
      ups = [];
    }
  }
  const pics = [...ups.filter((u) => u.role !== "video"), ...ups.filter((u) => u.role === "video")].map((u) => ({
    url: u.url,
    token: u.token,
    what: whatOf(u),
    video: u.role === "video" || VIDEO_URL_RE.test(u.url),
  }));

  const shippedPrompt = str(gp.prompt).replace(/\s+$/, "");
  const preview = (it.prompt ?? "").replace(/\s+$/, "");
  const prompt = shippedPrompt
    ? { text: shippedPrompt, edited: gp.promptEdited === true, preview: false }
    : preview
      ? { text: preview, edited: false, preview: true }
      : null;

  return {
    id: clipId(g.firstIdx),
    name: ip.name ?? fileOf(it.source_url),
    state,
    sentAt: hhmm(gen?.created_at),
    finishedAt: gen && (gen.status === "completed" || gen.status === "failed") ? hhmm(gen.completed_at) : null,
    elapsed,
    error: state.pill === "failed" ? (g.error ?? gen?.error ?? it.error ?? "failed") : null,
    atlasUsd: gen && gen.status !== "failed" && atlas ? atlas : null,
    analysisUsd: analysis || null,
    seconds,
    // a Bulk trim uploads the cut as uploads/{user}/trim-… (trimServer.ts): the item's clip IS the cut
    trimmed: fileOf(it.source_url).startsWith("trim-"),
    clipUrl: it.source_url,
    outfit: outfit || CLIPS_OWN,
    outfitOwn: ip.outfit !== undefined,
    background: background || CLIPS_OWN,
    backgroundOwn: ip.background !== undefined,
    props,
    propsOwn,
    resolution,
    length,
    ratio,
    silent,
    pics,
    prompt,
    outUrl: slot.state === "done" ? (gen?.image_urls?.[0] ?? null) : null,
  };
}

/** one exact input as a link to its original in a new tab (R13's InputLink, copied) */
function InLink({ url, token, what, children }: { url: string; token: string; what: string; children: ReactNode }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="i"
      title={`open full size · ${token} · ${what}`}
      aria-label={`open ${token} (${what}) full size in a new tab`}
    >
      {children}
    </a>
  );
}

function Pic({ url, video }: { url: string; video: boolean }) {
  return video ? (
    <VideoStill src={url} thumbWidth={200} hoverPlay={false} className="flow" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="" loading="lazy" />
  );
}

export default function WanItemDetail({
  g,
  e,
  wan,
  avatar,
  avatarLoaded,
  onBack,
  onOpen,
}: {
  g: SourceGroup;
  e: BatchEngine;
  wan: WanBatchView;
  /** the batch character's picture (useBatchCharacter → batchAvatarUrl) */
  avatar: string | null;
  avatarLoaded: boolean;
  onBack: () => void;
  /** open the output in the monitor's lightbox */
  onOpen: (itemId: string) => void;
}) {
  const { meta: keys } = useKeyMeta();
  const f = itemFacts(g, e, wan);
  const itemId = g.slots[0].item.id;
  const gen = g.slots[0].gen;
  const failed = f.state.pill === "failed";
  const running = f.state.pill === "running";
  const cancelled = e.batch?.status === "cancelled";
  const nFailed = e.counts.failed;
  const meta: [string, ReactNode][] = [
    [
      "clip",
      <>
        {f.name}
        {f.seconds ? ` · ${fmtClock(f.seconds)}` : ""}
        {f.trimmed ? " · trimmed" : ""}
      </>,
    ],
    ["outfit", `${f.outfit}${f.outfitOwn ? " · this clip" : ""}`],
    ["background", `${f.background}${f.backgroundOwn ? " · this clip" : ""}`],
  ];
  // Misc (the bar's name since 2026-09-30): the clip's own references ("this clip"; none = its own
  // empty list), else the batch's ("batch’s") — no row when neither has any
  if (f.propsOwn) meta.push(["misc", `${f.props.length > 0 ? f.props.join(" · ") : "none"} · this clip`]);
  else if (f.props.length > 0) meta.push(["misc", `${f.props.join(" · ")} · batch’s`]);
  meta.push(["resolution · length", `${f.resolution} · ${f.length}`]);
  meta.push(["ratio", f.ratio]);
  if (f.silent) meta.push(["sound", "off"]);

  const copy = () => {
    if (!f.prompt) return;
    const fail = () => toast({ title: "Copy failed", detail: "select the text and press ⌘C" });
    try {
      navigator.clipboard.writeText(f.prompt.text).then(() => toast({ kind: "ok", title: "Prompt copied" }), fail);
    } catch {
      fail();
    }
  };

  return (
    // phone (2026-09-27, design M8): a bottom sheet over the rows; its ✕ is the back
    <SidePanel bare className="st-mdet" phone={{ open: true, onClose: onBack }}>
      <div className="st-mdet-head">
        <button type="button" className="st-link back" onClick={onBack} title="back to the batch · esc">
          ← Batch
        </button>
        <span className="st-spacer" />
        <span className="num dim">{f.id}</span>
      </div>
      <div className="st-mdet-body" data-item-id={itemId}>
        <section className="st-mdet-sec" data-sec="status" aria-label="Status">
          <div className="st-hsel">
            <button
              type="button"
              className="res"
              disabled={!f.outUrl}
              onClick={() => f.outUrl && onOpen(itemId)}
              title={f.outUrl ? "open · ← → · i · esc" : undefined}
            >
              {f.outUrl ? (
                <VideoStill src={f.outUrl} hoverPlay={false} />
              ) : failed ? (
                <span className="wash" />
              ) : running ? (
                <span className="st-shimmer" />
              ) : null}
            </button>
            <div className="facts">
              <b className="id">{f.id}</b>
              <span className="nm" title={f.name}>
                {f.name}
              </span>
              <StatusPill state={f.state.pill}>{f.state.word}</StatusPill>
              {f.sentAt && (
                <span className="dim">
                  sent <span className="num">{f.sentAt}</span>
                  {f.finishedAt ? (
                    <>
                      {" "}· {failed ? "failed" : "finished"} <span className="num">{f.finishedAt}</span>
                    </>
                  ) : null}
                </span>
              )}
              {f.elapsed != null && (
                <span className="dim">
                  {running ? "running " : "took "}
                  <span className="num">{Math.round(f.elapsed)} s</span>
                </span>
              )}
              {f.atlasUsd != null && (
                <span>
                  <span className="num">≈ {fmtUsdFlat(f.atlasUsd)}</span> <span className="dim">· Atlas key</span>
                </span>
              )}
              {failed && <span className="dim">nothing charged on the key</span>}
              {f.analysisUsd != null && (
                <span>
                  <span className="num">{fmtUsd(f.analysisUsd)}</span> <span className="dim">· Prompt enhance (app)</span>
                </span>
              )}
              {gen && <span className="dim" data-gen-key>Key: {keyRefText(rowAtlasKey(gen, keys))}</span>}
            </div>
          </div>
          {f.error && <div className="st-hsel-err">{f.error}</div>}
        </section>

        <section className="st-mdet-sec" data-sec="inputs" aria-label="Inputs used">
          <span className="st-h">Inputs used</span>
          <div className="st-lbr-who">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(avatar, 64)} onError={thumbFallback} alt="" />
            ) : (
              <span className="av">{avatarLoaded ? (wan.characterName || "?").charAt(0).toUpperCase() : ""}</span>
            )}
            <div>
              <b>{wan.characterName || "Character"}</b>
              {wan.gender && <span>{wan.gender}</span>}
            </div>
          </div>
          <div className="st-lbr-meta">
            {meta.map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <b>{v}</b>
              </div>
            ))}
          </div>
          {f.pics.length > 0 ? (
            <div className="st-hin">
              {f.pics.map((p) => (
                <InLink key={`${p.token}-${p.url}`} url={p.url} token={p.token} what={p.what}>
                  <span className="pic">
                    <Pic url={p.url} video={p.video} />
                  </span>
                  <span className="tok">{p.token}</span>
                </InLink>
              ))}
            </div>
          ) : (
            <span className="st-hsel-dim">No pictures recorded for this clip.</span>
          )}
        </section>

        <section className="st-mdet-sec" data-sec="prompt" aria-label="Prompt">
          {f.prompt ? (
            <div className="st-lbprompt">
              <div className="hd">
                <span className="k">{f.prompt.preview ? "Prompt preview · not sent yet" : "Prompt"}</span>
                {f.prompt.edited && <span className="ed">hand-edited</span>}
                <span className="st-spacer" />
                <button type="button" className="st-link" onClick={copy}>
                  Copy
                </button>
              </div>
              <div className="txt" tabIndex={0} aria-label={f.prompt.preview ? "the composed prompt preview" : "the prompt that was sent"}>
                {f.prompt.text}
              </div>
            </div>
          ) : (
            <>
              <span className="st-h">Prompt</span>
              <span className="st-hsel-dim">
                {f.state.word === "analyzing"
                  ? "Prompt enhance is reading the clip — the prompt appears here once it is composed."
                  : "The prompt is composed when the clip is sent."}
              </span>
            </>
          )}
        </section>
      </div>
      {(f.outUrl || (failed && !cancelled)) && (
      <div className="st-mdet-acts">
        {f.outUrl ? (
          <button type="button" className="st-mbtn primary" onClick={() => onOpen(itemId)}>
            Open the video
          </button>
        ) : failed && !cancelled ? (
          // the engine's retryLoop — the row's Retry, the only resend path; the server claim
          // (generate-wan, c92c537) stops a double submit. It re-sends EVERY failed clip, so the
          // label says so when there is more than this one (2026-09-26).
          <button
            type="button"
            className="st-mbtn primary"
            disabled={e.running}
            title="Sends every failed clip again — a new video on your Atlas key each"
            onClick={() => void e.retryLoop()}
          >
            {nFailed > 1 ? `Retry all ${nFailed} failed` : "Retry this clip"}
          </button>
        ) : null}
      </div>
      )}
    </SidePanel>
  );
}
