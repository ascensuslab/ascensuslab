"use client";

// The studio Video tab's state — Wan 3.0 character replacement
// (docs/WAN30_PORT.md "Slice C"; behaviour from the WAN3.0 handoff §8).
// Holds the job being built (the clip, one to three people with their
// pictures, a background, the notes for Gemini, the extra instruction, the
// describe toggle), Gemini's analysis, the video settings and the user's Atlas
// key status. Everything else is derived on every render from src/lib/wan —
// the SAME pure code /api/video runs, so the prompt shown is the prompt that
// ships (rule 15): the live prompt = compose(job merged with the analysis),
// the upload order = uploads(), and the reasons Generate is blocked.
// Every file goes to R2 through uploadFile() like images do; the draft (URLs
// only) lives in localStorage["rs.wan.draft"], so a refresh loses nothing
// (rule 16). A job that is running lives in the jobs feed, not here.

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import type { KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { WAN_USD_PER_SECOND } from "@/lib/pricing";
import { uploadFile } from "@/lib/uploadClient";
import {
  CLIP_MAX_SECONDS,
  MAX_IMAGES,
  MAX_PEOPLE,
  MAX_PROMPT_CHARS,
  checkJob,
  compose,
  mergeAnalysis,
  uploads,
  wanLabel,
} from "@/lib/wan/compose";
import { WAN_RATIOS, WAN_RESOLUTIONS, wanAutoDuration, wanSettings } from "@/lib/wan/settings";
import {
  WAN_SCALES,
  WanJobError,
  picUrl,
  type WanAnalyzeResult,
  type WanBody,
  type WanCharacter,
  type WanFigure,
  type WanGender,
  type WanJob,
  type WanPic,
  type WanPictureRole,
  type WanRatio,
  type WanResolution,
  type WanSettings,
  type WanSettingsInput,
  type WanUpload,
} from "@/lib/wan/types";

// ── transport: Slice B's routes, or canned answers ──────────────────────────

/** Local testing only: true answers the three /api/video fetches with canned
 *  data (for a tree without Slice B's routes). Keep it false in the tree. */
const WAN_API_MOCK = false;

/** A failed /api/video(…) call: the route's `error` text + the HTTP status. */
export class WanApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** `id` is the Studio's optimistic card id: the route inserts the row under
 *  it, so the Realtime INSERT merges into that card (never a second one).
 *  `analysis` rides along so the row keeps everyone Gemini saw, who replaces
 *  whom and its problems (params.analysis) — Reuse shows them again. */
export type WanPostBody = {
  id: string;
  job: WanJob;
  settings: WanSettingsInput;
  analysisUsd?: number;
  analysis?: WanAnalyzeResult;
};
export type WanPostResult = {
  generationId: string;
  jobRef: string;
  prompt: string;
  settings: WanSettings;
  usd: number;
};

async function readBody(res: Response): Promise<Record<string, unknown>> {
  return ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown>;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** GET /api/video → Atlas's price per second of output for each resolution
 *  (null when unknown, or when the answer is not a full table). */
async function fetchWanPrice(): Promise<Record<WanResolution, number> | null> {
  if (WAN_API_MOCK) return WAN_USD_PER_SECOND;
  const res = await fetch("/api/video", { cache: "no-store" });
  if (!res.ok) return null;
  const t = (await readBody(res)).usdPerSecond;
  if (!t || typeof t !== "object") return null;
  const rates = {} as Record<WanResolution, number>;
  for (const r of WAN_RESOLUTIONS) {
    const v = (t as Record<string, unknown>)[r];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
    rates[r] = v;
  }
  return rates;
}

/** POST /api/video/analyze — Gemini watches the clip (the app's OpenRouter
 *  key, ≈ a cent; the user's Atlas key is not involved). */
async function postWanAnalyze(job: WanJob): Promise<WanAnalyzeResult> {
  if (WAN_API_MOCK) return mockAnalysis(job);
  const res = await fetch("/api/video/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ job }),
  });
  const b = await readBody(res);
  if (!res.ok) throw new WanApiError(String(b.error ?? `the analysis failed (HTTP ${res.status})`), res.status);
  return b as unknown as WanAnalyzeResult;
}

/** POST /api/video — starts a PAID Wan 3.0 job on the user's Atlas key.
 *  428 = no key saved, 400 = a job Wan cannot take (the WanJobError text),
 *  409 = this body's `id` was sent already (that row is left as it is). */
export async function postWanVideo(body: WanPostBody): Promise<WanPostResult> {
  if (WAN_API_MOCK) throw new WanApiError("WAN_API_MOCK is on, so nothing was sent to Atlas.", 503);
  const res = await fetch("/api/video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const b = await readBody(res);
  if (!res.ok) throw new WanApiError(String(b.error ?? `the video could not be started (HTTP ${res.status})`), res.status);
  return b as unknown as WanPostResult;
}

/** A plausible answer shaped like the real run 2026-09-24_17-53-35 (street clip). */
function mockAnalysis(job: WanJob): Promise<WanAnalyzeResult> {
  const chars = job.characters;
  const sides = ["on the left", "on the right", "in the middle"];
  const acts = ["walking along the sidewalk", "sitting on the storefront ledge", "standing by the door"];
  const result: WanAnalyzeResult = {
    model: "google/gemini-3.8-flash (mock)",
    usd: 0.00796,
    analysis: {
      people: [
        ...chars.map((c, i) => ({
          id: `P${i + 1}`,
          description: `${c.gender === "man" ? "Man" : "Woman"} ${acts[i] ?? "in the frame"}.`,
          on_screen: "0.0 s to 10.1 s",
        })),
        ...(chars.length === 1
          ? [{ id: "P2", description: "Man sitting on a storefront ledge looking at his phone.", on_screen: "2.0 s to 10.1 s" }]
          : []),
      ],
      assignments: chars.map((c, i) => ({
        label: wanLabel(i),
        person: `P${i + 1}`,
        target: chars.length > 1 ? `the ${c.gender} in @Video1 ${sides[i]}` : `the ${c.gender} in @Video1`,
      })),
      keep: chars.length === 1 ? ["The man sitting on the storefront ledge in the background remains unchanged."] : [],
      notes: ["Subject 1 holds a mobile phone in her hand throughout.", "The storefront glass windows reflect Subject 1 as she walks by."],
      changes: job.goal?.trim() ? ["Subject 1 has no makeup and no visible tattoos across all frames."] : [],
      description:
        "A woman walks down a sunny city sidewalk past luxury storefronts while holding her phone. The camera tracks alongside and behind her as she continues forward.",
      problems: [],
    },
    bodies: chars.flatMap((c, i) =>
      c.gender === "woman" && c.body ? [{ label: wanLabel(i), bust: "massive", waist: "thin", hips: "wide", butt: "huge" }] : [],
    ),
    checks: [],
  };
  return new Promise((resolve) => setTimeout(() => resolve(result), 1200));
}

// ── the form ────────────────────────────────────────────────────────────────

/** A picture or clip slot. `url` is the R2 URL ("" while the upload runs);
 *  `preview` (an object URL) and `uploading`/`uid` never leave this browser. */
export type WanSlot = { url: string; name?: string; preview?: string; uploading?: boolean; uid?: number };
/** The clip also carries what its <video> metadata said. */
export type WanClip = WanSlot & { seconds?: number; width?: number; height?: number };
export type WanUiCharacter = Omit<WanCharacter, WanPictureRole> &
  Record<WanPictureRole, WanSlot | null> & { key: string };
export type WanUiJob = Omit<WanJob, "clip" | "background" | "characters"> & {
  clip: WanClip | null;
  background: WanSlot | null;
  characters: WanUiCharacter[];
};
export type WanPreview = { prompt: string; uploads: WanUpload[] } | { error: string };

type Form = {
  job: WanUiJob; // the user's inputs only: Gemini's outputs live in `analysis`
  analysis: WanAnalyzeResult | null;
  analysisSig: string; // inputSig() of the job the analysis was made for
  analysisBilled: boolean; // its cost already rode along with a generation
  settings: WanSettingsInput;
};

type SlotPath = { kind: "clip" } | { kind: "background" } | { kind: "pic"; key: string; role: WanPictureRole };

const DRAFT_KEY = "rs.wan.draft";
/** Bump when the draft's shape changes: an older draft is then discarded. */
const DRAFT_VERSION = 1;
const DEFAULT_SETTINGS: WanSettingsInput = { resolution: "480p", duration: "auto", ratio: "adaptive", seed: null };
/** Only files already in our R2 bucket can be dropped in as URLs (the server
 *  refuses anything else); same origin as src/lib/thumb.ts. */
const STORAGE_ORIGIN = "https://storage.realstagram.ai/";

const newKey = () => crypto.randomUUID();
const emptyPerson = (key: string, gender: WanGender = "woman"): WanUiCharacter => ({
  key,
  name: "",
  gender,
  face: null,
  body: null,
  expressions: null,
  outfit: null,
});
const emptyForm = (): Form => ({
  job: { clip: null, background: null, characters: [emptyPerson("p0")], goal: "", user: "", describe: false },
  analysis: null,
  analysisSig: "",
  analysisBilled: false,
  settings: { ...DEFAULT_SETTINGS },
});

function readSlot(job: WanUiJob, path: SlotPath): WanSlot | null {
  if (path.kind === "clip") return job.clip;
  if (path.kind === "background") return job.background;
  return job.characters.find((c) => c.key === path.key)?.[path.role] ?? null;
}

function writeSlot(job: WanUiJob, path: SlotPath, slot: WanSlot | null): WanUiJob {
  if (path.kind === "clip") return { ...job, clip: slot };
  if (path.kind === "background") return { ...job, background: slot };
  return {
    ...job,
    characters: job.characters.map((c) => (c.key === path.key ? { ...c, [path.role]: slot } : c)),
  };
}

const allSlots = (job: WanUiJob): (WanSlot | null)[] => [
  job.clip,
  job.background,
  ...job.characters.flatMap((c) => [c.face, c.body, c.expressions, c.outfit]),
];

/** What Gemini is shown (clip, faces, bodies, outfits, background, genders,
 *  names, notes — and whether an expression sheet exists, since it shifts the
 *  @ImageK numbers the outfit/background are introduced with). When this
 *  changes after an Analyze, the analysis is out of date. */
function inputSig(job: WanUiJob): string {
  return JSON.stringify([
    job.clip?.url ?? "",
    job.background?.url ?? "",
    (job.goal ?? "").trim(),
    job.characters.map((c) => [
      c.gender,
      (c.name ?? "").trim(),
      c.face?.url ?? "",
      c.body?.url ?? "",
      !!c.expressions,
      c.outfit?.url ?? "",
    ]),
  ]);
}

// ── plain JSON ↔ form (drafts, reused rows) ────────────────────────────────

const str = (v: unknown) => (typeof v === "string" ? v : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const basename = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() || "file");
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** A stored picture (URL string or {url, name}) → a slot; anything else → null. */
function toSlot(v: unknown): WanSlot | null {
  if (typeof v === "string") return /^https?:\/\//.test(v) ? { url: v, name: basename(v) } : null;
  const o = obj(v);
  const url = str(o.url);
  if (!/^https?:\/\//.test(url)) return null;
  return { url, name: str(o.name) || basename(url) };
}

function toClip(v: unknown): WanClip | null {
  const slot = toSlot(v);
  if (!slot) return null;
  const o = obj(v);
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : undefined);
  return { ...slot, seconds: n(o.seconds), width: n(o.width), height: n(o.height) };
}

export function toUiJob(v: unknown): WanUiJob {
  const o = obj(v);
  const chars = Array.isArray(o.characters) ? o.characters.slice(0, MAX_PEOPLE) : [];
  return {
    clip: toClip(o.clip),
    background: toSlot(o.background),
    characters: (chars.length ? chars : [{}]).map((c) => {
      const x = obj(c);
      return {
        key: newKey(),
        name: str(x.name),
        gender: x.gender === "man" ? "man" : "woman",
        face: toSlot(x.face),
        body: toSlot(x.body),
        expressions: toSlot(x.expressions),
        outfit: toSlot(x.outfit),
      };
    }),
    goal: str(o.goal),
    user: str(o.user),
    describe: o.describe === true,
  };
}

function toSettings(v: unknown): WanSettingsInput {
  const o = obj(v);
  const d = o.duration;
  const seed = o.seed;
  return {
    resolution: (WAN_RESOLUTIONS as readonly unknown[]).includes(o.resolution) ? (o.resolution as WanResolution) : "480p",
    duration: typeof d === "number" && Number.isFinite(d) ? Math.trunc(d) : "auto",
    ratio: (WAN_RATIOS as readonly unknown[]).includes(o.ratio) ? (o.ratio as WanRatio) : "adaptive",
    seed: typeof seed === "number" && Number.isFinite(seed) && seed >= 0 ? Math.trunc(seed) : null,
  };
}

const isFigure = (f: unknown): f is WanFigure => WAN_SCALES.every((s) => typeof obj(f)[s] === "string");

/** A reused generation's job carries Gemini's outputs merged in (targets,
 *  sizes, keep, notes, changes, description): rebuild the analysis they came
 *  from, so the same inputs compose the same prompt. null when there were none. */
export function rebuildAnalysis(v: unknown, stored: unknown): WanAnalyzeResult | null {
  const o = obj(v);
  const chars = Array.isArray(o.characters) ? o.characters.slice(0, MAX_PEOPLE).map(obj) : [];
  const targets = chars.map((c) => str(c.target).trim());
  const bodies: WanBody[] = chars.flatMap((c, i) => (isFigure(c.figure) ? [{ ...c.figure, label: wanLabel(i) }] : []));
  const keep = strs(o.keep);
  const notes = strs(o.notes);
  const changes = strs(o.changes);
  const description = str(o.description);
  if (!targets.some(Boolean) && !bodies.length && !keep.length && !notes.length && !changes.length && !description) {
    return null;
  }
  const s = obj(stored);
  const was = (Array.isArray(s.assignments) ? s.assignments : []).map(obj);
  return {
    model: "", // "" = rebuilt from a generation, not a fresh Gemini answer
    usd: 0,
    analysis: {
      people: (Array.isArray(s.people) ? s.people : []).map((p) => {
        const x = obj(p);
        return { id: str(x.id), description: str(x.description), on_screen: str(x.on_screen) };
      }),
      assignments: targets.flatMap((target, i) =>
        target ? [{ label: wanLabel(i), person: str(was.find((a) => a.label === wanLabel(i))?.person), target }] : [],
      ),
      keep,
      notes,
      changes,
      description,
      problems: strs(s.problems),
    },
    bodies,
    checks: [],
  };
}

function readDraft(): Form | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = obj(JSON.parse(raw));
    if (d.version !== DRAFT_VERSION) return null;
    const a = obj(d.analysis);
    const analysis = a.analysis && typeof a.analysis === "object" ? (d.analysis as WanAnalyzeResult) : null;
    return {
      job: toUiJob(d.job),
      analysis,
      analysisSig: analysis ? str(d.analysisSig) : "",
      analysisBilled: d.analysisBilled === true,
      settings: toSettings(d.settings),
    };
  } catch {
    return null; // unreadable (private window, bad JSON): start clean
  }
}

/** A picture as the server (and the draft) takes it: {url, name}, or null. */
function cleanPic(p: WanPic): { url: string; name?: string } | null {
  const url = picUrl(p);
  if (!url) return null;
  const name = p && typeof p === "object" ? p.name : undefined;
  return name ? { url, name } : { url };
}

/** The job as JSON: pictures as {url, name}, the clip with its length, and
 *  whatever Gemini fields the (merged) job carries. Uploads still running are
 *  left out (the blockers keep them from reaching the server). */
function cleanJob(job: WanJob): WanJob {
  const clip = cleanPic(job.clip);
  const seconds = (job.clip as WanClip | null | undefined)?.seconds;
  const out: WanJob = {
    clip: clip && seconds ? { ...clip, seconds } as WanPic : clip,
    characters: job.characters.map((c) => ({
      name: c.name ?? "",
      gender: c.gender,
      face: cleanPic(c.face),
      body: cleanPic(c.body),
      expressions: cleanPic(c.expressions),
      outfit: cleanPic(c.outfit),
      ...(c.target ? { target: c.target } : {}),
      ...(c.figure ? { figure: c.figure } : {}),
    })),
    background: cleanPic(job.background),
    goal: job.goal ?? "",
    user: job.user ?? "",
    describe: !!job.describe,
  };
  if (job.keep) out.keep = job.keep;
  if (job.notes) out.notes = job.notes;
  if (job.changes) out.changes = job.changes;
  if (job.description !== undefined) out.description = job.description;
  return out;
}

function writeDraft(f: Form) {
  try {
    const clip = f.job.clip?.url
      ? { url: f.job.clip.url, name: f.job.clip.name, seconds: f.job.clip.seconds, width: f.job.clip.width, height: f.job.clip.height }
      : null;
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: DRAFT_VERSION,
        job: { ...cleanJob(f.job), clip },
        analysis: f.analysis,
        analysisSig: f.analysisSig,
        analysisBilled: f.analysisBilled,
        settings: f.settings,
      }),
    );
  } catch {
    // private window / storage full: the form still works, it just isn't kept
  }
}

/** Length + frame size of a clip, from its metadata (0s when unreadable). */
function probeVideo(src: string): Promise<{ seconds: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () =>
      resolve({ seconds: Number.isFinite(v.duration) ? v.duration : 0, width: v.videoWidth, height: v.videoHeight });
    v.onerror = () => resolve({ seconds: 0, width: 0, height: 0 });
    v.src = src;
  });
}

// ── display helpers ─────────────────────────────────────────────────────────

export const secs = (n: number) => `${n.toFixed(1)} s`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** "Subject 2", or "Anna (Subject 2)" once the person has a name. */
export const personLabel = (c: { name?: string }, i: number) =>
  c.name?.trim() ? `${c.name.trim()} (${wanLabel(i)})` : wanLabel(i);

const RATIO_WH: Record<Exclude<WanRatio, "adaptive">, [number, number]> = {
  "9:16": [9, 16],
  "16:9": [16, 9],
  "1:1": [1, 1],
  "4:3": [4, 3],
  "3:4": [3, 4],
};

/** The output frame for the optimistic card: the resolution is the short side;
 *  "adaptive" follows the clip (portrait 9:16 until its size is known). */
export function wanDims(res: WanResolution, ratio: WanRatio, clip?: { width?: number; height?: number } | null) {
  const short = parseInt(res, 10);
  const [w, h] =
    ratio !== "adaptive" ? RATIO_WH[ratio] : clip?.width && clip?.height ? [clip.width, clip.height] : [9, 16];
  const even = (n: number) => Math.round(n / 2) * 2;
  return w <= h ? { width: short, height: even((short * h) / w) } : { width: even((short * w) / h), height: short };
}

/** The handoff's >10-pictures refusal (rule 13: refuse with a count per
 *  person, never drop) — checkJob's own words, asked on a copy where faces and
 *  targets are filled in so no earlier check answers first. */
function tooManyPictures(job: WanJob, count: number): string {
  try {
    checkJob({
      ...job,
      characters: job.characters.map((c) => ({ ...c, face: c.face || true, target: c.target || "x", figure: undefined })),
    });
  } catch (e) {
    if (e instanceof WanJobError) return e.message;
  }
  return `This job needs ${count} pictures; Wan 3.0 takes at most ${MAX_IMAGES}.`;
}

// ── the hook ────────────────────────────────────────────────────────────────

export type WanVideoState = ReturnType<typeof useWanVideo>;

export function useWanVideo() {
  const [form, setForm] = useState<Form>(emptyForm);
  const [restored, setRestored] = useState(false);
  const loadedRef = useRef(false); // a Reuse landed before the draft was read
  const uidRef = useRef(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [keyMeta, setKeyMetaState] = useState<KeyMeta | null>(null); // null = still loading
  const [keyPanelOpen, setKeyPanelOpen] = useState(false);
  const [keyFocus, setKeyFocus] = useState(0); // bumps when something asks to show the key panel
  // Atlas's price per second by resolution: pricing.ts's table until GET /api/video answers
  const [rates, setRates] = useState<Record<WanResolution, number>>(WAN_USD_PER_SECOND);
  const [submitting, setSubmitting] = useState(false);

  const patchJob = (fn: (j: WanUiJob) => WanUiJob) => setForm((f) => ({ ...f, job: fn(f.job) }));

  // mount: the draft, the key status, the price
  useEffect(() => {
    const draft = readDraft();
    let on = true;
    queueMicrotask(() => {
      if (!on) return;
      if (draft && !loadedRef.current) setForm(draft);
      setRestored(true);
      fetch("/api/carousels/key", { cache: "no-store" })
        .then((r) => r.json())
        .then((b) => on && setKeyMetaState({ set: !!b.set, last4: b.last4 ?? null }))
        .catch(() => on && setKeyMetaState({ set: false, last4: null }));
      fetchWanPrice()
        .then((v) => on && v != null && setRates(v))
        .catch(() => {});
    });
    return () => {
      on = false;
    };
  }, []);

  // keep the draft (only once it has been read — never overwrite it with the
  // empty first render)
  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(() => writeDraft(form), 250);
    return () => clearTimeout(t);
  }, [form, restored]);

  // ── slots ──
  function startUpload(path: SlotPath, file: File) {
    const uid = ++uidRef.current;
    const preview = URL.createObjectURL(file);
    const prev = readSlot(form.job, path);
    if (prev?.preview) URL.revokeObjectURL(prev.preview);
    patchJob((j) => writeSlot(j, path, { url: "", name: file.name, preview, uploading: true, uid }));
    const mine = (j: WanUiJob) => readSlot(j, path)?.uid === uid;
    if (path.kind === "clip") {
      void probeVideo(preview).then((m) =>
        patchJob((j) => (mine(j) ? writeSlot(j, path, { ...readSlot(j, path)!, ...m }) : j)),
      );
    }
    uploadFile(file).then(
      (url) => patchJob((j) => (mine(j) ? writeSlot(j, path, { ...readSlot(j, path)!, url, uploading: false }) : j)),
      (e) => {
        patchJob((j) => (mine(j) ? writeSlot(j, path, null) : j));
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      },
    );
  }

  function setSlotFile(path: SlotPath, file: File | null) {
    if (!file) {
      const prev = readSlot(form.job, path);
      if (prev?.preview) URL.revokeObjectURL(prev.preview);
      patchJob((j) => writeSlot(j, path, null));
      return;
    }
    const wantVideo = path.kind === "clip";
    if (!file.type.startsWith(wantVideo ? "video/" : "image/")) {
      toast({ title: wantVideo ? "That slot takes a video file" : "That slot takes a picture", detail: file.name });
      return;
    }
    startUpload(path, file);
  }

  /** A file that is already in our storage (a result dragged from the gallery). */
  function setSlotUrl(path: SlotPath, raw: string) {
    const url = raw.trim().split(/\s+/)[0] ?? "";
    if (!url.startsWith(STORAGE_ORIGIN)) {
      toast({ title: "Drop the file itself", detail: "only files stored in Realstagram can be dropped in by link" });
      return;
    }
    const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);
    if ((path.kind === "clip") !== isVideo) {
      toast({ title: path.kind === "clip" ? "That slot takes a video file" : "That slot takes a picture", detail: basename(url) });
      return;
    }
    const uid = ++uidRef.current;
    const prev = readSlot(form.job, path);
    if (prev?.preview) URL.revokeObjectURL(prev.preview);
    patchJob((j) => writeSlot(j, path, { url, name: basename(url), uid }));
    if (path.kind === "clip") {
      void probeVideo(url).then((m) =>
        patchJob((j) => (readSlot(j, path)?.uid === uid ? writeSlot(j, path, { ...readSlot(j, path)!, ...m }) : j)),
      );
    }
  }

  const picPath = (i: number, role: WanPictureRole): SlotPath | null => {
    const c = form.job.characters[i];
    return c ? { kind: "pic", key: c.key, role } : null;
  };

  // ── people ──
  function addPerson() {
    if (form.job.characters.length >= MAX_PEOPLE) return;
    const key = newKey();
    const gender = form.job.characters[form.job.characters.length - 1]?.gender ?? "woman";
    patchJob((j) => (j.characters.length >= MAX_PEOPLE ? j : { ...j, characters: [...j.characters, emptyPerson(key, gender)] }));
  }
  function removePerson(i: number) {
    const c = form.job.characters[i];
    if (!c || form.job.characters.length <= 1) return;
    for (const s of [c.face, c.body, c.expressions, c.outfit]) if (s?.preview) URL.revokeObjectURL(s.preview);
    patchJob((j) => ({ ...j, characters: j.characters.filter((x) => x.key !== c.key) }));
  }
  function setPerson(i: number, patch: { name?: string; gender?: WanGender }) {
    const c = form.job.characters[i];
    if (!c) return;
    patchJob((j) => ({ ...j, characters: j.characters.map((x) => (x.key === c.key ? { ...x, ...patch } : x)) }));
  }

  // ── derived: the merged job, the live prompt, the upload order ──
  const job = form.job;
  const analysis = form.analysis;
  const merged = useMemo(() => {
    const j: WanJob = { ...job };
    if (analysis) mergeAnalysis(j, analysis); // copy-on-write: `job` itself is untouched
    return j;
  }, [job, analysis]);
  const preview: WanPreview = useMemo(() => {
    try {
      return compose(merged);
    } catch (e) {
      return {
        error: e instanceof WanJobError ? e.message : `The prompt could not be built: ${errText(e)}`,
      };
    }
  }, [merged]);
  const order = useMemo(() => uploads(merged), [merged]);
  const pictureCount = order.length - 1;

  const clipSeconds = job.clip?.seconds ?? 0;
  const settingsCheck = useMemo((): { ok: WanSettings } | { error: string } => {
    try {
      return { ok: wanSettings(form.settings, clipSeconds) };
    } catch (e) {
      return { error: errText(e) };
    }
  }, [form.settings, clipSeconds]);
  const resolved = "ok" in settingsCheck ? settingsCheck.ok : null;
  const resolution: WanResolution = form.settings.resolution ?? "480p";
  const usdPerSecond = rates[resolution];
  const ratio: WanRatio = form.settings.ratio ?? "adaptive";
  const autoLength = wanAutoDuration(clipSeconds);
  const duration =
    resolved?.duration ?? (typeof form.settings.duration === "number" ? form.settings.duration : autoLength);

  const uploading = allSlots(job).some((s) => s?.uploading);
  const analysisStale = !!analysis && inputSig(job) !== form.analysisSig;
  const chars = job.characters;
  const many = chars.length > 1;

  // ── why Generate is blocked, in the contract's order ──
  const noFace = chars.flatMap((c, i) => (c.face ? [] : [personLabel(c, i)]));
  const noTarget = merged.characters.flatMap((c, i) => (c.target ? [] : [personLabel(chars[i] ?? c, i)]));
  const manyIssue = !many
    ? null
    : !analysis
      ? "several people: press Analyze so Gemini works out who is who"
      : analysisStale
        ? "the analysis is out of date: press Analyze again"
        : noTarget.length
          ? `Gemini did not say who ${list(noTarget)} replaces (see Problems): fix the notes or the people, then Analyze again`
          : null;
  const pictureIssue = pictureCount > MAX_IMAGES ? tooManyPictures(merged, pictureCount) : null;
  const clipTooLong = clipSeconds > CLIP_MAX_SECONDS + 0.05;
  const promptText = "prompt" in preview ? preview.prompt : "";
  const composeIssue =
    "error" in preview
      ? noFace.length || manyIssue || pictureIssue
        ? null // explained by an earlier reason in its own words
        : preview.error
      : promptText.length > MAX_PROMPT_CHARS
        ? `the prompt is over Wan's ${MAX_PROMPT_CHARS.toLocaleString("en-US")}-character limit: shorten the extra instruction`
        : null;

  const blockers: string[] = [];
  if (keyMeta === null) blockers.push("checking your Atlas key…");
  else if (!keyMeta.set) blockers.push("save your Atlas key first (Video · Atlas key)");
  if (!job.clip) blockers.push("add the clip first (Video · Clip)");
  if (noFace.length) blockers.push(`add a face picture for ${list(noFace)} (Video · People)`);
  if (manyIssue) blockers.push(`${manyIssue} (Video · Notes for Gemini)`);
  if (pictureIssue) blockers.push(pictureIssue);
  if (clipTooLong) {
    blockers.push(`the clip is ${secs(clipSeconds)}; Wan takes at most ${CLIP_MAX_SECONDS} s of reference video, so trim it first`);
  }
  if ("error" in settingsCheck) blockers.push(settingsCheck.error);
  if (composeIssue) blockers.push(composeIssue);
  if (uploading) blockers.push("uploading…");
  if (analyzing) blockers.push("Gemini is still looking at the clip…");
  if (submitting) blockers.push("sending the video job…");

  /** Why the prompt box is empty, in the words of the reason that explains it
   *  (never checkJob's command-line wording). null while there is a prompt. */
  const promptIssue =
    "error" in preview
      ? noFace.length
        ? `Add a face picture for ${list(noFace)}: the prompt cites one for everyone.`
        : manyIssue
          ? manyIssue.charAt(0).toUpperCase() + manyIssue.slice(1) + "."
          : (pictureIssue ?? preview.error)
      : null;

  const analyzeBlocker = analyzing
    ? null
    : !job.clip
      ? "Add the clip first."
      : uploading
        ? "Wait for the uploads to finish."
        : noFace.length
          ? "Every person needs a face picture first."
          : clipTooLong
            ? `The clip is ${secs(clipSeconds)}: trim it to ${CLIP_MAX_SECONDS} s first.`
            : null;

  async function analyze() {
    if (analyzing || analyzeBlocker) return;
    const sig = inputSig(job);
    const payload = cleanJob(job); // the user's inputs only — Gemini writes the rest
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const result = await postWanAnalyze(payload);
      setForm((f) => ({ ...f, analysis: result, analysisSig: sig, analysisBilled: false }));
    } catch (e) {
      setAnalyzeError(errText(e));
    } finally {
      setAnalyzing(false);
    }
  }

  /** The POST /api/video body, or null while anything blocks it. `id` = the
   *  optimistic card's id, which becomes the row's id. Gemini's cost rides
   *  along once per analysis (app spend), never twice. */
  function queue(id: string): WanPostBody | null {
    if (blockers.length) return null;
    return {
      id,
      job: cleanJob(merged),
      settings: { ...form.settings },
      ...(analysis && !form.analysisBilled && analysis.usd > 0 ? { analysisUsd: analysis.usd } : {}),
      ...(analysis ? { analysis } : {}),
    };
  }

  /** Reuse: a generation's stored job (Gemini's outputs merged in) + settings. */
  function loadJob(storedJob: unknown, settings?: unknown, storedAnalysis?: unknown) {
    const ui = toUiJob(storedJob);
    const rebuilt = rebuildAnalysis(storedJob, storedAnalysis);
    loadedRef.current = true;
    for (const s of allSlots(form.job)) if (s?.preview) URL.revokeObjectURL(s.preview);
    setForm({
      job: ui,
      analysis: rebuilt,
      analysisSig: rebuilt ? inputSig(ui) : "",
      analysisBilled: true, // its cost was counted with that generation
      settings: toSettings(settings),
    });
    setAnalyzeError(null);
    const clip = ui.clip;
    if (clip && !clip.seconds) {
      void probeVideo(clip.url).then((m) =>
        patchJob((j) => (j.clip?.url === clip.url ? { ...j, clip: { ...j.clip, ...m } } : j)),
      );
    }
  }

  /** Reuse of a removed-SKY row: its driving clip + reference picture become
   *  the clip and Subject 1's face. */
  function loadSky(videoUrl: unknown, imageUrl: unknown) {
    loadJob({ clip: videoUrl, characters: [{ gender: "woman", face: imageUrl }] });
  }

  function reset() {
    for (const s of allSlots(form.job)) if (s?.preview) URL.revokeObjectURL(s.preview);
    loadedRef.current = true;
    setForm(emptyForm());
    setAnalyzeError(null);
  }

  function setKeyMeta(m: KeyMeta) {
    setKeyMetaState(m);
    if (m.set) setKeyPanelOpen(false);
  }

  return {
    job,
    // people
    maxPeople: MAX_PEOPLE,
    addPerson,
    removePerson,
    setPerson,
    setPic: (i: number, role: WanPictureRole, file: File | null) => {
      const p = picPath(i, role);
      if (p) setSlotFile(p, file);
    },
    setPicUrl: (i: number, role: WanPictureRole, url: string) => {
      const p = picPath(i, role);
      if (p) setSlotUrl(p, url);
    },
    setClip: (file: File | null) => setSlotFile({ kind: "clip" }, file),
    setClipUrl: (url: string) => setSlotUrl({ kind: "clip" }, url),
    setBackground: (file: File | null) => setSlotFile({ kind: "background" }, file),
    setBackgroundUrl: (url: string) => setSlotUrl({ kind: "background" }, url),
    // notes (= job.goal), extra instruction (= job.user), describe
    notes: job.goal ?? "",
    setNotes: (goal: string) => patchJob((j) => ({ ...j, goal })),
    extra: job.user ?? "",
    setExtra: (user: string) => patchJob((j) => ({ ...j, user })),
    describe: !!job.describe,
    setDescribe: (describe: boolean) => patchJob((j) => ({ ...j, describe })),
    // Gemini
    analysis,
    analysisStale,
    analyzing,
    analyzeError,
    analyzeBlocker,
    analyze,
    clearAnalysis: () => setForm((f) => ({ ...f, analysis: null, analysisSig: "", analysisBilled: false })),
    // video settings
    settings: form.settings,
    setSettings: (patch: Partial<WanSettingsInput>) => setForm((f) => ({ ...f, settings: { ...f.settings, ...patch } })),
    resolution,
    ratio,
    duration,
    autoLength,
    clipSeconds,
    clipTooLong,
    dims: wanDims(resolution, ratio, job.clip),
    /** the row label /api/video writes — the optimistic card shows the same */
    label: `[video] wan3 · ${duration}s · ${resolution} — ${(job.goal || job.user || "").slice(0, 80)}`,
    // Atlas key + price
    keyMeta,
    setKeyMeta,
    keyPanelOpen,
    setKeyPanelOpen,
    keyFocus,
    openKeyPanel: () => {
      setKeyPanelOpen(true);
      setKeyFocus((n) => n + 1);
    },
    /** Atlas's price per second of output: each resolution's, and the selected one's */
    rates,
    usdPerSecond,
    // the prompt
    preview,
    promptIssue,
    order,
    pictureCount,
    maxPictures: MAX_IMAGES,
    // Generate
    blockers,
    uploading,
    submitting,
    setSubmitting,
    queue,
    markAnalysisBilled: () => setForm((f) => ({ ...f, analysisBilled: true })),
    loadJob,
    loadSky,
    reset,
  };
}
