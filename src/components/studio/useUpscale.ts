"use client";

// Studio › Upscale's form (2026-09-30, Daniel: "add an upscaler option for video. Our winner was BytePlus
// 720p/60fps. Just add BytePlus with 720p and 1080p, 60 fps." — opus5-changes/2026-09-30-upscale/PLAN.md).
// The third bar mode: BytePlus's video upscaler on Atlas (`byteplus/video/upscaler`) on the user's own
// Atlas key, $0.003 per output second. Fixed for v1 and never in the UI: engine byteplus · tool_version
// standard · bitrate high · scene common · 60 fps. The one choice is the resolution, 720p (default) | 1080p.
// Modelled on useSwapImage, smaller:
//   • the clip — the WHOLE clip (no trim): a finished video's output (the lightbox's "Upscale" → loadRow:
//     `sourceId` = its row, sent as `sourceId`), a video already in our storage (dragged in by link) or a
//     file uploaded to uploads/{user}/ through the presign path (uploadFile, exactly like the Video bar's
//     clip — a blob preview meanwhile, its length and frame from probeVideo), sent as `url`;
//   • the resolution.
// Derived on every render: `blocked` (why Upscale can't go, in the bar's words), the estimate
// (estUpscaleUsd — seconds × $0.003; unknown length = the rate only). `snapshot()` freezes the click's
// inputs (a sent job is sent, 2026-09-26). The draft (URLs and the resolution — never a blob) lives in
// localStorage["rs.upscale.draft"], so a reload loses nothing but a clip still uploading.
// Also here, pure, for the gallery, the lightbox, History and the character page: isUpscaleJob /
// upscaleOf (params.upscale, read defensively — the contract in PLAN.md), upscaleUsdOf, upscaleBadge,
// and POST /api/upscale (postUpscale, UpscaleApiError).

import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { probeVideo } from "@/components/studio/useWanVideo";
import { isOwnStorageUrl } from "@/lib/media";
import { uploadFile } from "@/lib/uploadClient";

// the rate, the estimate and the two resolutions are pricing.ts's (Slice S — the server prices with the same)
import { UPSCALE_USD_PER_SECOND, estUpscaleUsd, type UpscaleResolution } from "@/lib/pricing";
export { UPSCALE_RESOLUTIONS, UPSCALE_USD_PER_SECOND, estUpscaleUsd, type UpscaleResolution } from "@/lib/pricing";
/** the fixed frame rate (frame interpolation) */
export const UPSCALE_FPS = 60;
export const UPSCALE_MODEL = "byteplus/video/upscaler";
/** generations.mode of an upscale row */
export const UPSCALE_MODE = "upscale";

const DRAFT_KEY = "rs.upscale.draft";
const DRAFT_VERSION = 1;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const basename = (url: string) => {
  const last = url.split("?")[0].split("/").pop() || "clip";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
const VIDEO_FILE_RE = /\.(mp4|webm|mov|m4v)(\?|$)/i;
/** a video file in our own storage (what the server takes as `url`) */
const isOwnVideo = (v: unknown): v is string => isOwnStorageUrl(v) && VIDEO_FILE_RE.test(v);
export const toUpscaleResolution = (v: unknown): UpscaleResolution => (v === "1080p" ? "1080p" : "720p");

// ── rows and cards (pure) ─────────────────────────────────────────────────────

/** What an upscale was made with (params.upscale — the row's, or the optimistic card's). */
export type UpscaleInfo = {
  engine: string;
  resolution: UpscaleResolution;
  fps: number;
  toolVersion: string;
  /** the source row (null = an uploaded clip) */
  sourceId: string | null;
  /** the source video (our storage) */
  sourceUrl: string;
  /** the source's length (s), when known */
  sourceSeconds: number | null;
  usdPerSecond: number;
};

type WithParams = { mode?: string | null; params?: Record<string, unknown> | null };

/** An upscale row or card: mode "upscale", or params.upscale (a card or row heard without its mode). */
export function isUpscaleJob(j: WithParams): boolean {
  return j.mode === UPSCALE_MODE || Object.keys(obj(j.params?.upscale)).length > 0;
}

/** An upscale job's inputs (params.upscale read defensively), or null when the job is no upscale. */
export function upscaleOf(j: WithParams): UpscaleInfo | null {
  if (!isUpscaleJob(j)) return null;
  const u = obj(j.params?.upscale);
  const secs = num(u.sourceSeconds);
  return {
    engine: str(u.engine) || "byteplus",
    resolution: toUpscaleResolution(u.resolution),
    fps: num(u.fps) ?? UPSCALE_FPS,
    toolVersion: str(u.toolVersion) || "standard",
    sourceId: toId(u.sourceId),
    sourceUrl: str(u.sourceUrl),
    sourceSeconds: secs && secs > 0 ? secs : null,
    usdPerSecond: num(u.usdPerSecond) ?? UPSCALE_USD_PER_SECOND,
  };
}

/** The tile's badge: "720p · 60fps". */
export const upscaleBadge = (u: Pick<UpscaleInfo, "resolution" | "fps">): string => `${u.resolution} · ${u.fps}fps`;

/** The engine's name as the rail says it ("byteplus" → "BytePlus"). */
export const engineName = (engine: string): string => (engine.toLowerCase() === "byteplus" ? "BytePlus" : engine);

/** An upscale's cost on the user's Atlas key: params.atlasUsd when the server stamped one, else
 *  sourceSeconds × usdPerSecond; null when neither is known. */
export function upscaleUsdOf(j: WithParams): number | null {
  const u = upscaleOf(j);
  if (!u) return null;
  const stamped = num(j.params?.atlasUsd);
  if (stamped && stamped > 0) return stamped;
  return u.sourceSeconds ? u.sourceSeconds * u.usdPerSecond : null;
}

/** "Upscale · 720p · 60 fps" — History's and the lightbox's words for the kind. */
export const upscaleTitle = (u: Pick<UpscaleInfo, "resolution" | "fps">): string => `upscale · ${u.resolution} · ${u.fps} fps`;

// ── POST /api/upscale ────────────────────────────────────────────────────────

/** The POST /api/upscale body (PLAN.md "Contract"): exactly one of sourceId (a finished row) or url
 *  (own storage). `id` = the optimistic card's id — the row goes in under it when the route takes it
 *  (as /api/video and /api/swap do), so the Realtime INSERT merges into the card. */
export type UpscalePostBody = {
  id: string;
  resolution: UpscaleResolution;
  sourceId?: string;
  url?: string;
};

/** A failed POST /api/upscale: the route's words, its HTTP status (0 = no answer). */
export class UpscaleApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The route's answer: the inserted row (the feed's Job shape — or a generations row, or
 *  { generationId }): its id and provider ref, read defensively. */
export type UpscalePosted = { generationId: string; jobRef?: string };

export async function postUpscale(body: UpscalePostBody): Promise<UpscalePosted> {
  let res: Response;
  try {
    res = await fetch("/api/upscale", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw new UpscaleApiError(errText(e), 0);
  }
  const data = obj(await res.json().catch(() => null));
  const row = obj(data.job ?? data.row ?? data);
  const id = toId(data.generationId) ?? toId(row.dbId) ?? toId(row.id);
  if (!res.ok || !id) {
    const error = str(data.error);
    throw new UpscaleApiError(
      error === "no_atlas_key" ? "save your Atlas key first" : error || `the upscale could not be started (HTTP ${res.status})`,
      res.ok ? 500 : res.status,
    );
  }
  const ref = str(row.jobRef) || str(row.provider_job_id) || str(data.jobRef);
  return { generationId: id, ...(ref ? { jobRef: ref } : {}) };
}

// ── the form ─────────────────────────────────────────────────────────────────

/** The clip: `url` is our storage URL ("" while the upload runs); `preview` (an object URL),
 *  `uploading` and `uid` never leave this browser. `sourceId` = the finished row it came from (null =
 *  an uploaded / linked clip); `title` = how that row is named in the lightbox. */
export type UpscaleClip = {
  url: string;
  name?: string;
  preview?: string;
  uploading?: boolean;
  uid?: number;
  seconds?: number;
  width?: number;
  height?: number;
  sourceId: string | null;
  title?: string;
  /** the source row's character (the card's chip) */
  characterId?: string | null;
};

type Form = { clip: UpscaleClip | null; resolution: UpscaleResolution };
const emptyForm = (): Form => ({ clip: null, resolution: "720p" });

/** Everything POST /api/upscale and the optimistic card need, frozen by the click. */
export type UpscaleSnapshot = {
  sourceId: string | null;
  url: string;
  /** this browser's preview of the clip while it has one (the card's palette reads it) */
  preview?: string;
  name: string;
  seconds: number | null;
  width?: number;
  height?: number;
  characterId: string | null;
  resolution: UpscaleResolution;
  /** null = the clip's length is unknown */
  usd: number | null;
  blockers: string[];
};

function readDraft(): Form | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = obj(JSON.parse(raw));
    if (d.version !== DRAFT_VERSION) return null;
    const c = obj(d.clip);
    const w = num(c.width);
    const h = num(c.height);
    const secs = num(c.seconds);
    const clip: UpscaleClip | null = isOwnVideo(c.url)
      ? {
          url: c.url,
          name: str(c.name) || basename(c.url),
          sourceId: toId(c.sourceId),
          ...(str(c.title) ? { title: str(c.title) } : {}),
          ...(toId(c.characterId) ? { characterId: toId(c.characterId) } : {}),
          ...(secs && secs > 0 ? { seconds: secs } : {}),
          ...(w && h ? { width: w, height: h } : {}),
        }
      : null;
    return { clip, resolution: toUpscaleResolution(d.resolution) };
  } catch {
    return null; // unreadable (private window, bad JSON): start clean
  }
}

function writeDraft(f: Form) {
  try {
    const c = f.clip;
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: DRAFT_VERSION,
        // a clip still uploading is not kept (its bytes are in this tab only)
        clip:
          c?.url && !c.uploading
            ? { url: c.url, name: c.name, sourceId: c.sourceId, title: c.title, characterId: c.characterId ?? null, seconds: c.seconds, width: c.width, height: c.height }
            : null,
        resolution: f.resolution,
      }),
    );
  } catch {
    // private window / storage full: the form still works, it just isn't kept
  }
}

export type UpscaleState = ReturnType<typeof useUpscale>;

/** `keyMissing` = the user has no Atlas key (the Video form's key meta — one read for the shell). */
export function useUpscale(opts: { keyMissing: boolean }) {
  const [form, setForm] = useState<Form>(emptyForm);
  const [restored, setRestored] = useState(false);
  const loadedRef = useRef(false); // a load landed before the draft was read
  const uidRef = useRef(0);

  // mount: the draft
  useEffect(() => {
    let on = true;
    queueMicrotask(() => {
      if (!on) return;
      if (!loadedRef.current) {
        const draft = readDraft();
        if (draft) setForm(draft);
      }
      setRestored(true);
    });
    return () => {
      on = false;
    };
  }, []);

  // keep the draft (only once it has been read — never overwrite it with the empty first render)
  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(() => writeDraft(form), 250);
    return () => clearTimeout(t);
  }, [form, restored]);

  // a clip from the draft or a row without its length / frame: read them off the file once
  const probeFor = (uid: number, url: string) => {
    void probeVideo(url).then((m) => {
      if (!m.seconds && !m.width) return;
      setForm((f) =>
        f.clip?.uid === uid
          ? { ...f, clip: { ...f.clip, ...(m.seconds ? { seconds: m.seconds } : {}), ...(m.width && m.height ? { width: m.width, height: m.height } : {}) } }
          : f,
      );
    });
  };
  const needsProbe = restored && !!form.clip?.url && !form.clip.uploading && (!form.clip.seconds || !form.clip.width) && form.clip.uid === undefined;
  useEffect(() => {
    if (!needsProbe || !form.clip) return;
    const uid = ++uidRef.current;
    const url = form.clip.url;
    queueMicrotask(() => {
      setForm((f) => (f.clip && f.clip.url === url && f.clip.uid === undefined ? { ...f, clip: { ...f.clip, uid } } : f));
      probeFor(uid, url);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsProbe]);

  const revoke = (p?: string) => {
    if (p) URL.revokeObjectURL(p);
  };

  /** A dropped / picked / pasted video → uploads/{user}/ through the presign path (a blob preview and its
   *  probed length meanwhile). null = remove the clip. → false when refused (not a video). */
  function setClipFile(file: File | null): boolean {
    revoke(form.clip?.preview);
    if (!file) {
      setForm((f) => ({ ...f, clip: null }));
      return true;
    }
    if (!file.type.startsWith("video/")) {
      toast({ title: "That slot takes a video file", detail: file.name });
      return false;
    }
    loadedRef.current = true;
    const uid = ++uidRef.current;
    const preview = URL.createObjectURL(file);
    setForm((f) => ({ ...f, clip: { url: "", name: file.name, preview, uploading: true, uid, sourceId: null } }));
    const mine = (f: Form) => f.clip?.uid === uid;
    void probeVideo(preview).then((m) =>
      setForm((f) => (mine(f) ? { ...f, clip: { ...f.clip!, ...(m.seconds ? { seconds: m.seconds } : {}), ...(m.width && m.height ? { width: m.width, height: m.height } : {}) } } : f)),
    );
    uploadFile(file).then(
      (url) => setForm((f) => (mine(f) ? { ...f, clip: { ...f.clip!, url, uploading: false } } : f)),
      (e) => {
        setForm((f) => (mine(f) ? { ...f, clip: null } : f));
        revoke(preview);
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      },
    );
    return true;
  }

  /** A video already in our storage (a gallery tile dragged in by link). → false (with a notice) otherwise. */
  function setClipUrl(raw: string): boolean {
    const url = (raw.trim().split(/\s+/)[0] ?? "").replace(/\/cdn-cgi\/image\/[^/]+/, "");
    if (!isOwnStorageUrl(url)) {
      toast({ title: "Drop the file itself", detail: "only files stored in Realstagram can be dropped in by link" });
      return false;
    }
    if (!VIDEO_FILE_RE.test(url)) {
      toast({ title: "That slot takes a video file", detail: basename(url) });
      return false;
    }
    revoke(form.clip?.preview);
    loadedRef.current = true;
    const uid = ++uidRef.current;
    setForm((f) => ({ ...f, clip: { url, name: basename(url), uid, sourceId: null } }));
    probeFor(uid, url);
    return true;
  }

  /** The lightbox's "Upscale": a FINISHED video row (a feed Job or a generations row — a Wan video, an
   *  old SKY one, or an upscale: an upscale of an upscale is allowed) becomes the clip, its row the
   *  source. `title` = the lightbox's name for it. → false (with a notice) when it has no video yet. */
  function loadRow(row: unknown, title?: string): boolean {
    const r = obj(row);
    const url = (Array.isArray(r.images) ? str(r.images[0]) : "") || (Array.isArray(r.image_urls) ? str(r.image_urls[0]) : "");
    const id = toId(r.dbId) ?? toId(r.id);
    const done = r.status === "done" || r.status === "completed";
    if (!done || !isOwnVideo(url) || !id) {
      toast({ title: "Nothing to upscale", detail: "this video has no finished file yet" });
      return false;
    }
    revoke(form.clip?.preview);
    loadedRef.current = true;
    const uid = ++uidRef.current;
    // a length the row already knows (a Wan video's settings, an upscale's source) until the probe answers
    const p = obj(r.params);
    const known = num(obj(p.settings).duration) ?? num(obj(p.upscale).sourceSeconds);
    const cid = toId(r.characterId) ?? toId(r.character_id);
    setForm((f) => ({
      ...f,
      clip: {
        url,
        name: basename(url),
        uid,
        sourceId: id,
        ...(title ? { title } : {}),
        ...(cid ? { characterId: cid } : {}),
        ...(known && known > 0 ? { seconds: known } : {}),
      },
    }));
    probeFor(uid, url);
    return true;
  }

  /** "Run again" / Reuse of an upscale row: its source (the row, else the file) and its resolution back
   *  in the form. → false (with a notice) when the row is no upscale or its source is not a video of ours. */
  function applyReuse(row: unknown): boolean {
    const r = obj(row);
    const u = upscaleOf({ mode: str(r.mode) || null, params: obj(r.params) });
    if (!u) {
      toast({ title: "Nothing to reuse", detail: "this is not an upscale" });
      return false;
    }
    if (!isOwnVideo(u.sourceUrl)) {
      toast({ title: "Can't upscale this again", detail: "its source video is not in Realstagram's storage" });
      return false;
    }
    revoke(form.clip?.preview);
    loadedRef.current = true;
    const uid = ++uidRef.current;
    const cid = toId(r.characterId) ?? toId(r.character_id);
    setForm({
      resolution: u.resolution,
      clip: {
        url: u.sourceUrl,
        name: basename(u.sourceUrl),
        uid,
        sourceId: u.sourceId,
        ...(cid ? { characterId: cid } : {}),
        ...(u.sourceSeconds ? { seconds: u.sourceSeconds } : {}),
      },
    });
    probeFor(uid, u.sourceUrl);
    return true;
  }

  // ── derived ──
  const clip = form.clip;
  const seconds = clip?.seconds && clip.seconds > 0 ? clip.seconds : null;
  const usd = seconds !== null ? estUpscaleUsd(seconds, form.resolution) : null;
  const blocked: string[] = [];
  if (!clip) blocked.push("Add the clip first");
  else if (clip.uploading) blocked.push("Uploading…");
  if (opts.keyMissing) blocked.push("Save your Atlas key first");

  /** The click's snapshot (sent is sent): everything the job needs, from THIS render. */
  function snapshot(): UpscaleSnapshot {
    return {
      sourceId: clip?.sourceId ?? null,
      url: clip?.url ?? "",
      ...(clip?.preview ? { preview: clip.preview } : {}),
      name: clip?.title || clip?.name || "",
      seconds,
      ...(clip?.width && clip.height ? { width: clip.width, height: clip.height } : {}),
      characterId: clip?.characterId ?? null,
      resolution: form.resolution,
      usd,
      blockers: [...blocked],
    };
  }

  return {
    clip,
    setClipFile,
    setClipUrl,
    loadRow,
    applyReuse,
    resolution: form.resolution,
    setResolution: (r: UpscaleResolution) => setForm((f) => ({ ...f, resolution: toUpscaleResolution(r) })),
    /** the Resolution cell's click: 720p → 1080p → 720p */
    cycleResolution: () => setForm((f) => ({ ...f, resolution: f.resolution === "720p" ? "1080p" : "720p" })),
    fps: UPSCALE_FPS,
    /** the clip's length (s), null while unknown */
    seconds,
    /** the estimate on the Atlas key, null while the length is unknown */
    usd,
    usdPerSecond: UPSCALE_USD_PER_SECOND,
    blocked,
    snapshot,
  };
}
