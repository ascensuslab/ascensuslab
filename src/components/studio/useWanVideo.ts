"use client";

// Studio › Video's state — Wan 3.0 character replacement
// (docs/WAN30_PORT.md "Slice C"; behaviour from the WAN3.0 handoff §8; the bar of
// the 2026-09 redesign, docs/REDESIGN_2026-09.md §5 R1).
// Holds the job being built (the clip, one to three people with their
// pictures, a background, the labelled references ("props"), the notes for
// Gemini, the extra instruction, the describe toggle), Gemini's analysis and
// its on/off switch, the hand-edited prompt (if any), the video settings and
// the user's Atlas key status. Everything else is derived on every render from
// src/lib/wan — the SAME pure code /api/video runs, so the prompt shown is the
// prompt that ships (rule 15) unless the user edited it by hand (then that text
// ships; checkPromptOverride only refuses an empty / over-long edit): the composed prompt =
// compose(job merged with the analysis), the upload order = uploads(), and the
// reasons Generate is blocked.
// Every file goes to R2 through uploadFile() like images do; the draft (URLs
// only) lives in localStorage["rs.wan.draft"], so a refresh loses nothing
// (rule 16). A job that is running lives in the jobs feed, not here.
// Saved characters (docs/CHARACTERS_BULK_WAN.md §6): picking one for a person
// fills that person from it (applyCharacter); the form remembers which
// character each person came from (characterIds — Subject 1's rides along
// with the video as its characterId). Editing a slot afterwards is a per-job
// override and never unsets the character; a picture dropped on a reference
// slot is filed in the character's folder so "Make default" can save it back.
// Versions (refpick 2026-09-30): the references panel lists every saved version of a role; a
// click puts that version in the slot for this video (pickVersion) and the form remembers it per
// character (`refPicks`, characterId → role → asset id, Image's shape, kept in the draft):
// applyCharacter fills a person with the picked versions (else the ★ defaults), and a pick whose
// version was deleted on the character page falls back to the ★ default silently when the
// characters are read (resolveVideoPicks). The character's ★ defaults change only by Make default.
// A clip over CLIP_MAX_SECONDS is cut on the server to its first 14 s
// (/api/video/trim, redesign §0.1); "Trim" re-cuts from a chosen start.

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import type { KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { openAtlasKeyDialog, useKeyMeta } from "@/components/rail/AccountPopover";
import {
  CHARACTER_ROLES,
  addCharacterAsset,
  characterToWan,
  defaultAsset,
  fetchCharacters,
  setDefaultAsset,
  type CharacterAsset,
  type CharacterPick,
  type CharacterRole,
  type CharacterWithAssets,
} from "@/lib/characters";
import { takeNotesHandoff } from "@/lib/handoff";
import { refPickOf, restoreRefPicks, toRefAssets, type SwapRefPicks } from "@/components/studio/useSwapImage";
import { WAN_USD_PER_SECOND } from "@/lib/pricing";
import { uploadFile, type PresignScope } from "@/lib/uploadClient";
import { addWardrobeItem, wardrobePic, wardrobeScope, type WardrobeItem } from "@/lib/wardrobe";
import {
  CLIP_MAX_SECONDS,
  MAX_IMAGES,
  MAX_PEOPLE,
  MAX_PROMPT_CHARS,
  MAX_PROPS,
  checkJob,
  checkPromptOverride,
  compose,
  figureText,
  mergeAnalysis,
  uploads,
  wanLabel,
  type PromptOverrideCheck,
} from "@/lib/wan/compose";
import { wanRowLabel } from "@/lib/wan/label";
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
 *  whom and its problems (params.analysis) — Reuse shows them again.
 *  `characterId` = the saved character Subject 1 was filled from (one of the
 *  user's own, else the route answers 400): the row keeps it (character_id)
 *  and the video goes to that character's folder. */
export type WanPostBody = {
  id: string;
  job: WanJob;
  settings: WanSettingsInput;
  analysisUsd?: number;
  analysis?: WanAnalyzeResult;
  characterId?: string | null;
  /** every person's character, in order (R15; null = none) — "Videos with X" finds X as any subject */
  characterIds?: (string | null)[];
  /** the hand-edited prompt (2026-09-25d); absent = the composed one ships (checkPromptOverride) */
  promptOverride?: string;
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
/** The clip also carries what its <video> metadata said, and — once a clip
 *  over CLIP_MAX_SECONDS was cut on the server (/api/video/trim) — the file it
 *  was cut from (`originalUrl`, kept in the draft, never sent) and where the
 *  cut starts. `trimming` while the cut runs; `trimError` when it failed (the
 *  length blocker then stays as the safety net). */
export type WanClip = WanSlot & {
  seconds?: number;
  width?: number;
  height?: number;
  originalUrl?: string;
  trimStart?: number;
  trimming?: boolean;
  trimError?: string;
};
export type WanUiCharacter = Omit<WanCharacter, WanPictureRole> &
  Record<WanPictureRole, WanSlot | null> & { key: string };
/** A labelled reference ("prop", 2026-09-25d) as the form holds it. */
type WanUiProp = { key: string; slot: WanSlot; label: string };
export type WanUiJob = Omit<WanJob, "clip" | "background" | "characters" | "props"> & {
  clip: WanClip | null;
  background: WanSlot | null;
  characters: WanUiCharacter[];
  props: WanUiProp[];
};
type WanPreview = { prompt: string; uploads: WanUpload[] } | { error: string };

type Form = {
  job: WanUiJob; // the user's inputs only: Gemini's outputs live in `analysis`
  analysis: WanAnalyzeResult | null;
  analysisSig: string; // inputSig() of the job the analysis was made for
  analysisBilled: boolean; // its cost already rode along with a generation
  /** when the analysis landed (ms); null = none, or rebuilt from a reused video */
  analyzedAt: number | null;
  settings: WanSettingsInput;
  /** the saved character each person was filled from, by index (null = none);
   *  Subject 1's is the video's characterId */
  characterIds: (string | null)[];
  /** the versions picked in the references panel, per character (characterId → role → asset
   *  id; a role left out = the ★ default) — Video's own: the character's defaults stay as they are */
  refPicks: VideoRefPicks;
  /** Gemini runs on Generate when its analysis is missing or out of date */
  geminiEnabled: boolean;
  /** the hand-edited prompt (redesign §0.2): null = the composed prompt ships */
  promptOverride: string | null;
  /** the composed prompt when the edit started ("the composed prompt changed since") */
  promptBase: string | null;
};

/** Where a file lands in the form. A prop is addressed by its key (not its
 *  index), so a removal while another prop uploads never mixes them up; `label`
 *  = the label of a prop row that does not exist yet (the upload creates it). */
type SlotPath =
  | { kind: "clip" }
  | { kind: "background" }
  | { kind: "pic"; key: string; role: WanPictureRole }
  | { kind: "prop"; key: string; label?: string };

const DRAFT_KEY = "rs.wan.draft";
/** Bump when the draft's shape changes: an older draft is then discarded.
 *  2 = + characterIds. 3 = + props, promptOverride/promptBase, geminiEnabled,
 *  analyzedAt, the clip's originalUrl/trimStart (redesign 2026-09). Versions 1
 *  and 2 are the same shape without the newer fields, so they still load.
 *  `refPicks` (refpick 2026-09-30) rides in version 3 as an optional field: a draft
 *  without it has no picks, and a build without it ignores it — so no bump. */
const DRAFT_VERSION = 3;
/** the shortest video Wan makes (wanSettings' 2–30 s) */
const LENGTH_FLOOR = 2;
const DEFAULT_SETTINGS: WanSettingsInput = { resolution: "480p", duration: "auto", ratio: "adaptive", audio: true, seed: null };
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
  job: { clip: null, background: null, characters: [emptyPerson("p0")], props: [], goal: "", user: "", describe: false },
  analysis: null,
  analysisSig: "",
  analysisBilled: false,
  analyzedAt: null,
  settings: { ...DEFAULT_SETTINGS },
  characterIds: [null],
  refPicks: {},
  geminiEnabled: true,
  promptOverride: null,
  promptBase: null,
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A stored character id → the id (lowercase, as Postgres writes it), or null. */
const toCharacterId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
/** The character ids lined up with `n` people (missing → null, extra dropped). */
const alignIds = (ids: readonly unknown[] | undefined, n: number): (string | null)[] =>
  Array.from({ length: n }, (_, i) => toCharacterId(ids?.[i]));

// ── the picked versions (refpick 2026-09-30) ──
/** characterId → role → the asset id picked for Video (Image's SwapRefPicks shape). */
export type VideoRefPicks = SwapRefPicks;
/** Stored picks (the draft) → only character UUIDs with at least one role → asset UUID. */
function toRefPicks(v: unknown): VideoRefPicks {
  const out: VideoRefPicks = {};
  for (const [cid, picks] of Object.entries(v && typeof v === "object" ? (v as Record<string, unknown>) : {})) {
    const id = toCharacterId(cid);
    const p = toRefAssets(picks);
    if (id && Object.keys(p).length) out[id] = p;
  }
  return out;
}
/** `all` with character `cid`'s `role` picked as `id` (null = the ★ default: the role's entry
 *  goes, an empty character entry too). The same object when nothing changes. */
export function setRolePick(all: VideoRefPicks, cid: string, role: CharacterRole, id: string | null): VideoRefPicks {
  if ((all[cid]?.[role] ?? null) === id) return all;
  const cur = { ...(all[cid] ?? {}) };
  if (id) cur[role] = id;
  else delete cur[role];
  const out = { ...all };
  if (Object.keys(cur).length) out[cid] = cur;
  else delete out[cid];
  return out;
}
/** A character's picture as a slot (what characterToWan's {url, name} becomes). */
const assetSlot = (a: CharacterAsset): WanSlot => ({ url: a.url, name: a.name || basename(a.url) });
/** The slot of `role` for `c` when a LIVE version other than the ★ default is picked, else null. */
function pickedSlot(c: CharacterWithAssets, picks: VideoRefPicks, role: CharacterRole): WanSlot | null {
  const a = refPickOf(c, picks, role);
  return a && a.id !== defaultAsset(c, role)?.id ? assetSlot(a) : null;
}

/** The picks checked against the characters as read (mount, focus, after Make default) — pure,
 *  exported for a test. A pick of a character in `list` whose version is gone (deleted on the
 *  character page; its R2 file stays) is dropped, and every person filled from that character
 *  whose slot of the role is no live version of it (the gone one) goes back to the ★ default —
 *  silently. A pick that IS the ★ default now (Make default here or on the character page) is
 *  dropped too (the slot already shows it). A character not in `list` (not read yet, deleted)
 *  keeps its picks. → null when nothing changes. */
export function resolveVideoPicks(
  job: WanUiJob,
  characterIds: readonly (string | null)[],
  picks: VideoRefPicks,
  list: readonly CharacterWithAssets[],
): { job: WanUiJob; refPicks: VideoRefPicks } | null {
  let outJob = job;
  let outPicks = picks;
  for (const [cid, rp] of Object.entries(picks)) {
    const c = list.find((x) => x.id === cid);
    if (!c) continue;
    for (const role of CHARACTER_ROLES) {
      const id = rp[role];
      if (!id) continue;
      const versions = c.assets?.[role] ?? [];
      const a = versions.find((x) => x.id.toLowerCase() === id.toLowerCase());
      const def = defaultAsset(c, role);
      if (a && a.id !== def?.id) continue; // a live pick
      outPicks = setRolePick(outPicks, cid, role, null);
      if (a) continue; // it is the ★ default now: the slot shows it already
      const live = new Set(versions.map((x) => x.url));
      outJob = {
        ...outJob,
        characters: outJob.characters.map((p, k) => {
          const slot = p[role];
          if (characterIds[k] !== cid || (slot && (slot.uploading || slot.preview || live.has(slot.url)))) return p;
          return { ...p, [role]: def ? assetSlot(def) : null };
        }),
      };
    }
  }
  return outPicks === picks ? null : { job: outJob, refPicks: outPicks };
}

/** The form once the characters are read: its picks checked against them (a picked version
 *  deleted on the character page → the ★ default, silently — resolveVideoPicks). */
function withCharacters(f: Form, list: readonly CharacterWithAssets[]): Form {
  const r = resolveVideoPicks(f.job, alignIds(f.characterIds, f.job.characters.length), f.refPicks, list);
  return r ? { ...f, job: r.job, refPicks: r.refPicks } : f;
}

/** A Reuse's picks (pure, exported for a test; Image's reusedRefPicks for Video): Subject 1's
 *  character's entry becomes the versions the row's pictures ARE (matched by URL, the ★ default
 *  = no pick); a picture that is no version of it any more (deleted, or dropped for that video)
 *  gives no pick — the slot keeps the row's picture ("this video only", Undo → ★). Without the
 *  character in `list`, `all` stays as it is. */
export function reusedVideoPicks(
  all: VideoRefPicks,
  list: readonly CharacterWithAssets[],
  characterId: string | null,
  job: WanUiJob,
): VideoRefPicks {
  const c = characterId ? list.find((x) => x.id === characterId) : undefined;
  const p = job.characters[0];
  if (!c || !p) return all;
  const picks = restoreRefPicks(c, {}, { face: p.face?.url, body: p.body?.url, expressions: p.expressions?.url });
  const out = { ...all };
  if (Object.keys(picks).length) out[c.id] = picks;
  else delete out[c.id];
  return out;
}

function readSlot(job: WanUiJob, path: SlotPath): WanSlot | null {
  if (path.kind === "clip") return job.clip;
  if (path.kind === "background") return job.background;
  if (path.kind === "prop") return job.props.find((p) => p.key === path.key)?.slot ?? null;
  return job.characters.find((c) => c.key === path.key)?.[path.role] ?? null;
}

function writeSlot(job: WanUiJob, path: SlotPath, slot: WanSlot | null): WanUiJob {
  if (path.kind === "clip") return { ...job, clip: slot };
  if (path.kind === "background") return { ...job, background: slot };
  if (path.kind === "prop") {
    // null = the prop goes (a failed upload, a removal); a new key = a new row
    if (!slot) return { ...job, props: job.props.filter((p) => p.key !== path.key) };
    if (!job.props.some((p) => p.key === path.key)) {
      if (job.props.length >= MAX_PROPS) return job;
      return { ...job, props: [...job.props, { key: path.key, slot, label: path.label ?? "" }] };
    }
    return { ...job, props: job.props.map((p) => (p.key === path.key ? { ...p, slot } : p)) };
  }
  return {
    ...job,
    characters: job.characters.map((c) => (c.key === path.key ? { ...c, [path.role]: slot } : c)),
  };
}

const allSlots = (job: WanUiJob): (WanSlot | null)[] => [
  job.clip,
  job.background,
  ...job.characters.flatMap((c) => [c.face, c.body, c.expressions, c.outfit]),
  ...job.props.map((p) => p.slot),
];

/** The form's job as a WanJob (the shape compose() takes): the props become
 *  {url, name?, label} — a prop still uploading has url "" and so no token yet. */
function uiToJob(job: WanUiJob): WanJob {
  return {
    ...job,
    props: job.props.map((p) => ({
      url: p.slot.url,
      ...(p.slot.name ? { name: p.slot.name } : {}),
      label: p.label,
    })),
  };
}

/** What Gemini is shown (clip, faces, bodies, outfits, background, props with
 *  their labels, genders, names, notes — and whether an expression sheet exists,
 *  since it shifts the @ImageK numbers the outfit/background are introduced
 *  with). When this changes after an analysis, the analysis is out of date.
 *  (The props join the signature only when there are some, so a job without
 *  them keeps the signature it had before props existed.) */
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
    ...(job.props.length ? [job.props.map((p) => [p.slot.url, p.label.trim()])] : []),
  ]);
}

// ── plain JSON ↔ form (drafts, reused rows) ────────────────────────────────

const str = (v: unknown) => (typeof v === "string" ? v : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const basename = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() || "file");
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const isHttp = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);

/** A stored picture (URL string or {url, name}) → a slot; anything else → null. */
function toSlot(v: unknown): WanSlot | null {
  if (typeof v === "string") return isHttp(v) ? { url: v, name: basename(v) } : null;
  const o = obj(v);
  const url = str(o.url);
  if (!isHttp(url)) return null;
  return { url, name: str(o.name) || basename(url) };
}

function toClip(v: unknown): WanClip | null {
  const slot = toSlot(v);
  if (!slot) return null;
  const o = obj(v);
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : undefined);
  const start = typeof o.trimStart === "number" && Number.isFinite(o.trimStart) && o.trimStart >= 0 ? o.trimStart : undefined;
  return {
    ...slot,
    seconds: n(o.seconds),
    width: n(o.width),
    height: n(o.height),
    ...(isHttp(o.originalUrl) ? { originalUrl: o.originalUrl } : {}),
    ...(start !== undefined ? { trimStart: start } : {}),
  };
}

/** Stored props ([{url, name?, label}]) → the form's rows (at most MAX_PROPS). */
function toProps(v: unknown): WanUiProp[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((p) => {
    const o = obj(p);
    const slot = toSlot(o);
    return slot && typeof o.label === "string" ? [{ key: newKey(), slot, label: o.label }] : [];
  }).slice(0, MAX_PROPS);
}

function toUiJob(v: unknown): WanUiJob {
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
    props: toProps(o.props),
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
    audio: o.audio !== false, // absent (old rows, old drafts) = on
    seed: typeof seed === "number" && Number.isFinite(seed) && seed >= 0 ? Math.trunc(seed) : null,
  };
}

const isFigure = (f: unknown): f is WanFigure => WAN_SCALES.every((s) => typeof obj(f)[s] === "string");

/** A reused generation's job carries Gemini's outputs merged in (targets,
 *  sizes, keep, notes, changes, description): rebuild the analysis they came
 *  from, so the same inputs compose the same prompt. null when there were none. */
function rebuildAnalysis(v: unknown, stored: unknown): WanAnalyzeResult | null {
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

/** The Video form's picks as stored in its draft ({} when none / unreadable) — Bulk › Clips seeds
 *  its own picks from them (it never writes them back). */
export function readVideoRefPicks(): VideoRefPicks {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    return toRefPicks(d && typeof d === "object" ? (d as Record<string, unknown>).refPicks : null);
  } catch {
    return {};
  }
}

function readDraft(): Form | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = obj(JSON.parse(raw));
    if (d.version !== DRAFT_VERSION && d.version !== 2 && d.version !== 1) return null;
    const a = obj(d.analysis);
    const analysis = a.analysis && typeof a.analysis === "object" ? (d.analysis as WanAnalyzeResult) : null;
    const job = toUiJob(d.job);
    const override = typeof d.promptOverride === "string" ? d.promptOverride : null;
    return {
      job,
      analysis,
      analysisSig: analysis ? str(d.analysisSig) : "",
      analysisBilled: d.analysisBilled === true,
      analyzedAt: analysis && typeof d.analyzedAt === "number" && Number.isFinite(d.analyzedAt) ? d.analyzedAt : null,
      settings: toSettings(d.settings),
      characterIds: alignIds(Array.isArray(d.characterIds) ? d.characterIds : [], job.characters.length),
      refPicks: toRefPicks(d.refPicks),
      geminiEnabled: d.geminiEnabled !== false,
      promptOverride: override,
      promptBase: override !== null && typeof d.promptBase === "string" ? d.promptBase : null,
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

/** The job as JSON: pictures as {url, name}, the clip with its length (never
 *  its originalUrl — the trimmed file is the clip), the props as {url, name?,
 *  label} (only when there are some), and whatever Gemini fields the (merged)
 *  job carries. Uploads still running are left out (the blockers keep them
 *  from reaching the server). */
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
  const props = (job.props ?? []).flatMap((p) =>
    p && p.url ? [{ url: p.url, ...(p.name ? { name: p.name } : {}), label: p.label }] : [],
  );
  if (props.length) out.props = props;
  if (job.keep) out.keep = job.keep;
  if (job.notes) out.notes = job.notes;
  if (job.changes) out.changes = job.changes;
  if (job.description !== undefined) out.description = job.description;
  return out;
}

function writeDraft(f: Form) {
  try {
    const c = f.job.clip;
    const clip = c?.url
      ? {
          url: c.url,
          name: c.name,
          seconds: c.seconds,
          width: c.width,
          height: c.height,
          ...(c.originalUrl ? { originalUrl: c.originalUrl } : {}),
          ...(c.trimStart !== undefined ? { trimStart: c.trimStart } : {}),
        }
      : null;
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: DRAFT_VERSION,
        job: { ...cleanJob(uiToJob(f.job)), clip },
        analysis: f.analysis,
        analysisSig: f.analysisSig,
        analysisBilled: f.analysisBilled,
        analyzedAt: f.analyzedAt,
        settings: f.settings,
        characterIds: alignIds(f.characterIds, f.job.characters.length),
        refPicks: f.refPicks,
        geminiEnabled: f.geminiEnabled,
        promptOverride: f.promptOverride,
        promptBase: f.promptBase,
      }),
    );
  } catch {
    // private window / storage full: the form still works, it just isn't kept
  }
}

/** Length + frame size of a clip, from its metadata (0s when unreadable). */
export function probeVideo(src: string): Promise<{ seconds: number; width: number; height: number }> {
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

/** POST /api/video/trim — cut `seconds` (default CLIP_MAX_SECONDS) of one of the
 *  user's own clips from `start`; → the new file + its measured length. */
async function postVideoTrim(url: string, start = 0): Promise<{ url: string; seconds: number }> {
  const res = await fetch("/api/video/trim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(start > 0 ? { url, start } : { url }),
  });
  const b = await readBody(res);
  if (!res.ok || typeof b.url !== "string") {
    throw new WanApiError(String(b.error ?? `the clip could not be trimmed (HTTP ${res.status})`), res.status);
  }
  const seconds = typeof b.seconds === "number" && b.seconds > 0 ? b.seconds : CLIP_MAX_SECONDS;
  return { url: b.url, seconds };
}

// ── display helpers ─────────────────────────────────────────────────────────

const secs = (n: number) => `${n.toFixed(1)} s`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** "Subject 2", or "Anna (Subject 2)" once the person has a name. */
const personLabel = (c: { name?: string }, i: number) =>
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
function wanDims(res: WanResolution, ratio: WanRatio, clip?: { width?: number; height?: number } | null) {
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

/** The strings Gemini put into the merged job — targets, the body words, keep,
 *  notes, changes and (when it reaches the prompt) the description — for the
 *  prompt's dotted marks (cosmetic: a substring search on the composed text). */
function geminiStrings(merged: WanJob): string[] {
  const out: string[] = [];
  for (const c of merged.characters) {
    if (c.target) out.push(c.target);
    if (c.gender === "woman" && c.body && c.figure) {
      try {
        const f = figureText(c.figure).figure;
        if (f) out.push(f);
      } catch {
        // an unknown size word: nothing to mark
      }
    }
  }
  out.push(...(merged.keep ?? []), ...(merged.notes ?? []), ...(merged.changes ?? []));
  if (merged.describe && merged.description) out.push(...merged.description.split(/(?<=[.!?])\s+/));
  return out.map((x) => x.trim().replace(/[.\s]+$/, "")).filter((x) => x.length >= 3);
}

const ROLE_HINT: Record<WanUpload["role"], string> = {
  video: "the clip", face: "face", body: "body", expressions: "expression sheet",
  outfit: "outfit", background: "the background", prop: "prop",
};
/** A hand-edited prompt's @ tokens against the upload order — the hint under the text (never a
 *  blocker): the uploaded pictures it never names, and the tokens it names that are no upload. */
function promptTokenHint(text: string, order: readonly WanUpload[]): string[] {
  const cited = new Set(text.match(/@(?:Image|Video)\p{Nd}+/gu) ?? []);
  const known = new Set(order.map((u) => u.token));
  const what = (u: WanUpload) =>
    u.role === "prop"
      ? (u.label?.trim() ? `“${u.label.trim()}”` : "prop")
      : u.char === null
        ? ROLE_HINT[u.role]
        : `Subject ${u.char + 1}’s ${ROLE_HINT[u.role]}`;
  const out: string[] = [];
  const missing = order.filter((u) => u.role !== "video" && !cited.has(u.token));
  if (missing.length) out.push(`Not mentioned: ${missing.map((u) => `${u.token} (${what(u)})`).join(", ")}`);
  const unknown = [...cited].filter((t) => !known.has(t));
  if (unknown.length) {
    out.push(
      unknown.length === 1
        ? `${unknown[0]} isn’t an uploaded picture`
        : `${unknown.slice(0, -1).join(", ")} and ${unknown[unknown.length - 1]} aren’t uploaded pictures`,
    );
  }
  return out;
}

// ── the job's issues (pure) ─────────────────────────────────────────────────

/** Everything the Video bar derives from the form alone (no React, no fetch).
 *  `blockers` = why the job cannot be generated as it stands, in the bar's
 *  order and words; the hook puts the Atlas key before them and its busy states
 *  (Gemini looking, the job being sent) after. */
export type WanJobIssues = {
  /** the job with Gemini's outputs merged in (only a fresh analysis) — a copy, `job` is untouched */
  merged: WanJob;
  /** the composed prompt + upload order, or why there is none */
  preview: WanPreview;
  order: WanUpload[];
  pictureCount: number;
  settingsCheck: { ok: WanSettings } | { error: string };
  uploading: boolean;
  trimming: boolean;
  analysisStale: boolean;
  /** Gemini will run on Generate (it is on, the prompt is not hand-edited and
   *  the analysis is missing or out of date) */
  needsGemini: boolean;
  /** the people without a face picture ("Subject 2", "Anna (Subject 1)") */
  noFace: string[];
  clipTooLong: boolean;
  blockers: string[];
  /** the hand-edited prompt against the upload order (checkPromptOverride);
   *  null while the prompt is not hand-edited */
  overrideCheck: PromptOverrideCheck | null;
  /** why the prompt box is empty — or, while it is hand-edited, what is wrong
   *  with the edit (empty, too long) — in the words of the reason that explains
   *  it (never checkJob's command-line wording); null while all is well */
  promptIssue: string | null;
  /** a hand edit's token notes — information only, never a blocker:
   *  "Not mentioned: @Image4 (Subject 1’s outfit)", "@Image9 isn’t an uploaded picture" */
  promptHint: string[];
};

type WanIssueOptions = {
  /** Gemini runs on Generate (default true) */
  geminiEnabled?: boolean;
  /** the hand-edited prompt (null / absent = the composed one) */
  promptOverride?: string | null;
};

/** The job's own blockers and what they are derived from: `job` = the form's
 *  job (the user's inputs), `analysis` + `analysisSig` = Gemini's answer and
 *  inputSig() of the job it was made for, `settings` = the video settings as
 *  entered, `clipSeconds` = the clip's length (0 while unknown), `opts` = the
 *  Gemini switch and the hand-edited prompt. */
function wanJobIssues(
  job: WanUiJob,
  analysis: WanAnalyzeResult | null,
  analysisSig: string,
  settings: WanSettingsInput,
  clipSeconds: number,
  opts: WanIssueOptions = {},
): WanJobIssues {
  const geminiEnabled = opts.geminiEnabled !== false;
  const override = typeof opts.promptOverride === "string" ? opts.promptOverride : null;
  // the merged job, the composed prompt, the upload order. A STALE analysis is never merged
  // (R9): it was made for other pictures — its targets / notes / changes cite the old @Image
  // numbers — so the prompt is composed from the user's inputs alone until prompt enhance runs
  // again (Generate re-runs it; with it off, the stale analysis is simply not used).
  const analysisStale = !!analysis && inputSig(job) !== analysisSig;
  const merged: WanJob = uiToJob(job);
  if (analysis && !analysisStale) mergeAnalysis(merged, analysis); // copy-on-write: `job` itself is untouched
  // several people without Gemini's who-is-who yet: the shown template fills the plain default
  // target, so there is always a text to read and to edit by hand (Daniel: a hand edit ships
  // whatever the people count). The blockers below still ask for prompt enhance while the prompt
  // is not hand-edited; `merged` (what is sent) keeps no invented targets.
  const composeJob: WanJob =
    job.characters.length > 1
      ? { ...merged, characters: merged.characters.map((c) => (c.target ? c : { ...c, target: `the ${c.gender} in @Video1` })) }
      : merged;
  let preview: WanPreview;
  try {
    preview = compose(composeJob);
  } catch (e) {
    preview = {
      error: e instanceof WanJobError ? e.message : `The prompt could not be built: ${errText(e)}`,
    };
  }
  const order = uploads(merged);
  const pictureCount = order.length - 1;
  let settingsCheck: { ok: WanSettings } | { error: string };
  try {
    settingsCheck = { ok: wanSettings(settings, clipSeconds) };
  } catch (e) {
    settingsCheck = { error: errText(e) };
  }

  const uploading = allSlots(job).some((s) => s?.uploading);
  const trimming = !!job.clip?.trimming;
  const needsGemini = geminiEnabled && override === null && (!analysis || analysisStale);
  const chars = job.characters;
  const many = chars.length > 1;

  // ── why Generate is blocked, in the contract's order ──
  const noFace = chars.flatMap((c, i) => (c.face ? [] : [personLabel(c, i)]));
  const noTarget = merged.characters.flatMap((c, i) => (c.target ? [] : [personLabel(chars[i] ?? c, i)]));
  // several people need Gemini's who-is-who: on Generate it runs by itself —
  // unless it is switched off, or the prompt is hand-edited (then it never runs)
  // (a stale analysis gives no targets any more — it is not merged — so it counts as none)
  const whoPending = many && (!analysis || analysisStale);
  const manyIssue = !many
    ? null
    : override !== null
      ? null // a hand-edited prompt is the user's call: it ships verbatim whatever the people count
      : whoPending && !geminiEnabled
        ? `Turn prompt enhance on: ${chars.length} people need it`
        : !whoPending && noTarget.length
          ? `prompt enhance did not say who ${list(noTarget)} replaces (see Problems): change the notes, then generate again`
          : null;
  const pictureIssue = pictureCount > MAX_IMAGES ? tooManyPictures(merged, pictureCount) : null;
  const clipTooLong = clipSeconds > CLIP_MAX_SECONDS + 0.05;
  // a clip still uploading or being cut is trimmed by itself: no length blocker yet
  const clipBusy = !!job.clip?.uploading || trimming;
  const promptText = "prompt" in preview ? preview.prompt : "";
  // several people with Gemini about to run: compose() waits for the targets — not a blocker
  const waitsForGemini = many && whoPending && needsGemini;
  const composeIssue =
    "error" in preview
      ? noFace.length || manyIssue || pictureIssue || waitsForGemini
        ? null // explained by an earlier reason in its own words
        : preview.error
      : override === null && promptText.length > MAX_PROMPT_CHARS
        ? `the prompt is over Wan’s ${MAX_PROMPT_CHARS.toLocaleString("en-US")}-character limit: shorten the extra instruction`
        : null;
  // a hand edit is the user's call (Daniel, 2026-09-26): only empty / over 20 000 block it; which
  // @ tokens it names or skips is a hint (promptHint), never a blocker
  const overrideCheck = override === null ? null : checkPromptOverride(override);
  const overrideIssue =
    overrideCheck && !overrideCheck.ok
      ? overrideCheck.error.charAt(0).toLowerCase() + overrideCheck.error.slice(1)
      : null;
  const promptHint = override === null ? [] : promptTokenHint(override, order);

  const blockers: string[] = [];
  if (!job.clip) blockers.push("add the clip first");
  if (noFace.length) blockers.push(many ? `add a face picture for ${list(noFace)}` : "pick a character or add a face picture");
  if (manyIssue) blockers.push(manyIssue);
  if (pictureIssue) blockers.push(pictureIssue);
  if (clipTooLong && !clipBusy) {
    blockers.push(`the clip is ${secs(clipSeconds)}; Wan takes at most ${CLIP_MAX_SECONDS} s: use Trim in the clip panel`);
  }
  if ("error" in settingsCheck) blockers.push(settingsCheck.error);
  if (composeIssue) blockers.push(composeIssue);
  if (overrideIssue) blockers.push(overrideIssue);
  if (uploading) blockers.push("uploading…");
  if (trimming) blockers.push("trimming the clip…");

  const composedIssue =
    "error" in preview
      ? noFace.length
        ? `Add a face picture for ${list(noFace)}: the prompt cites one for everyone.`
        : manyIssue
          ? manyIssue.charAt(0).toUpperCase() + manyIssue.slice(1) + "."
          : waitsForGemini
            ? "Prompt enhance works out who is who when you generate."
            : (pictureIssue ?? preview.error)
      : null;
  const promptIssue = overrideCheck ? (overrideCheck.ok ? null : overrideCheck.error) : composedIssue;

  return {
    merged,
    preview,
    order,
    pictureCount,
    settingsCheck,
    uploading,
    trimming,
    analysisStale,
    needsGemini,
    noFace,
    clipTooLong,
    blockers,
    overrideCheck,
    promptIssue,
    promptHint,
  };
}

// ── a sent job is sent (Daniel, 2026-09-26) ────────────────────────────────

/** Everything the POST /api/video needs, frozen by the Generate click (`snapshot()` in the hook,
 *  from the render the click belongs to). Prompt enhance runs on it and the body is built from it
 *  (buildPostBody): edits made after the click — Notes typed while the prompt is enhanced, a
 *  picture swapped, a hand edit — belong to the next job and never reach this one. */
export type WanSnapshot = {
  /** inputSig() of `ui` — the analysis made for this snapshot is stored under it */
  sig: string;
  /** the form's job at the click (the user's inputs; state is immutable, so this is a frozen
   *  reference) — uiToJob(ui) is what prompt enhance and the body are built from */
  ui: WanUiJob;
  /** the settings as the bar showed them (a custom length already capped at the clip) */
  settings: WanSettingsInput;
  clipSeconds: number;
  /** the saved character of each person (only those still in the list), Subject 1's first */
  characterIds: (string | null)[];
  promptOverride: string | null;
  geminiEnabled: boolean;
  /** the analysis the form held at the click, what it was made for, and whether its cost rode
   *  along already (the no-enhance path sends it; a stale one is not merged — R9) */
  analysis: WanAnalyzeResult | null;
  analysisSig: string;
  analysisBilled: boolean;
  /** prompt enhance runs before the video is sent */
  needsGemini: boolean;
  /** why Generate is blocked at the click (key, job, busy) — [] = it may go */
  blockers: string[];
  /** the optimistic card's words and frame (the row's label, the length, the output size) */
  label: string;
  duration: number;
  resolution: WanResolution;
  dims: { width: number; height: number };
};

/** The POST /api/video body for a snapshot and the analysis it goes with — the snapshot's own
 *  analysis on the no-enhance path, the fresh one (made for `snap.sig`, never billed) after
 *  prompt enhance. Pure. The snapshot's job is derived again with that analysis merged in
 *  (wanJobIssues on the FROZEN inputs, never the live form): what only the analysis can
 *  reveal — prompt enhance did not say who a person replaces, the merged prompt is over Wan's
 *  limit — comes back as `error` in the bar's own words instead of a doomed POST. Gemini's cost
 *  rides along once (`billed` = it already did); the analysis itself only when it is the one
 *  the prompt was composed with. */
export function buildPostBody(
  id: string,
  snap: WanSnapshot,
  analysis: WanAnalyzeResult | null,
  analysisSig: string,
  billed: boolean,
): { body: WanPostBody } | { error: string } {
  const issues = wanJobIssues(snap.ui, analysis, analysisSig, snap.settings, snap.clipSeconds, {
    geminiEnabled: snap.geminiEnabled,
    promptOverride: snap.promptOverride,
  });
  if (issues.blockers.length) return { error: issues.blockers[0] };
  const characterId = snap.characterIds[0];
  return {
    body: {
      id,
      job: cleanJob(issues.merged),
      settings: { ...snap.settings },
      ...(analysis && !billed && analysis.usd > 0 ? { analysisUsd: analysis.usd } : {}),
      ...(analysis && !issues.analysisStale ? { analysis } : {}),
      ...(characterId ? { characterId } : {}),
      ...(snap.characterIds.some(Boolean) ? { characterIds: [...snap.characterIds] } : {}),
      ...(snap.promptOverride !== null ? { promptOverride: snap.promptOverride } : {}),
    },
  };
}

// ── the hook ────────────────────────────────────────────────────────────────

export type WanVideoState = ReturnType<typeof useWanVideo>;

const ROLE_WORD: Record<CharacterRole, string> = { face: "face", body: "body", expressions: "expression sheet" };
/** A picture filed under this character's own folder (characters/{user}/{id}/…):
 *  the only kind /api/characters/assets records. */
const inCharacterFolder = (url: string, characterId: string) =>
  url.startsWith(`${STORAGE_ORIGIN}characters/`) && url.includes(`/${characterId}/`);

export function useWanVideo() {
  const [form, setForm] = useState<Form>(emptyForm);
  const [restored, setRestored] = useState(false);
  const loadedRef = useRef(false); // a Reuse landed before the draft was read
  const uidRef = useRef(0);
  const trimRef = useRef(new Set<string>()); // clips a cut was started for (never twice)
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  // the Atlas key: the app shell's shared meta (AccountPopover's KeyMetaProvider). Since
  // 2026-09-26 the (app) layout reads it on the server and the provider re-reads it on window
  // focus, so this hook no longer fetches its own copy (null only outside the app shell).
  const shared = useKeyMeta();
  const keyMeta = shared.meta;
  // Atlas's price per second by resolution: pricing.ts's table until GET /api/video answers
  const [rates, setRates] = useState<Record<WanResolution, number>>(WAN_USD_PER_SECOND);
  const [submitting, setSubmitting] = useState(false);
  // the user's saved characters (newest first); stays empty when the list
  // can't be read — e.g. a 500 "run supabase/phase-ab-characters.sql" before
  // that migration is applied — and the bar then works exactly as without them
  const [characters, setCharacters] = useState<CharacterWithAssets[]>([]);

  const patchJob = (fn: (j: WanUiJob) => WanUiJob) => setForm((f) => ({ ...f, job: fn(f.job) }));

  // mount: the draft, the Describe hand-off (Notes for Gemini), the price, the characters
  // (read again whenever the window gets focus back — one may have been made in another tab)
  useEffect(() => {
    const draft = readDraft();
    let on = true;
    const loadCharacters = () =>
      fetchCharacters()
        .then((list) => {
          if (!on) return;
          setCharacters(list);
          setForm((f) => withCharacters(f, list));
        })
        .catch(() => {}); // no characters (yet): the picker offers none
    queueMicrotask(() => {
      if (!on) return;
      // Describe › Send to Studio (redesign §0.3): the text lands in Notes for Gemini — and in
      // the draft at once (the hand-off is read once; a remount must not lose it)
      const handed = takeNotesHandoff();
      const withNotes = (f: Form): Form => {
        const goal = f.job.goal ?? "";
        return { ...f, job: { ...f.job, goal: goal.trim() ? `${goal.replace(/\s+$/, "")}\n\n${handed}` : handed! } };
      };
      if (loadedRef.current) {
        if (handed?.trim()) setForm(withNotes);
      } else {
        const next = handed?.trim() ? withNotes(draft ?? emptyForm()) : draft;
        if (next) setForm(next);
        if (next && handed?.trim()) writeDraft(next);
      }
      if (handed?.trim()) toast({ kind: "ok", title: "Notes filled from Describe" });
      setRestored(true);
      fetchWanPrice()
        .then((v) => on && v != null && setRates(v))
        .catch(() => {});
      void loadCharacters();
    });
    window.addEventListener("focus", loadCharacters);
    return () => {
      on = false;
      window.removeEventListener("focus", loadCharacters);
    };
  }, []);

  /** Read the characters again (after one was made or changed elsewhere); a
   *  failure keeps the list as it was. */
  async function refreshCharacters(): Promise<void> {
    try {
      const list = await fetchCharacters();
      setCharacters(list);
      setForm((f) => withCharacters(f, list));
    } catch {
      // keep what we have
    }
  }

  // keep the draft (only once it has been read — never overwrite it with the
  // empty first render)
  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(() => writeDraft(form), 250);
    return () => clearTimeout(t);
  }, [form, restored]);

  // ── the clip's length: a clip over CLIP_MAX_SECONDS is cut on the server to
  // its first 14 s (redesign §0.1) — whichever way it arrived (a file, a link,
  // a Reuse, a draft). The length blocker stays as the safety net. ──
  async function cutClip(src: string, start: number, originalUrl: string) {
    const mine = (c: WanClip | null) => !!c && (c.originalUrl ?? c.url) === originalUrl;
    patchJob((j) => (mine(j.clip) ? { ...j, clip: { ...j.clip!, trimming: true, trimError: undefined } } : j));
    try {
      const out = await postVideoTrim(src, start);
      patchJob((j) =>
        mine(j.clip)
          ? {
              ...j,
              clip: {
                ...j.clip!,
                url: out.url,
                seconds: out.seconds,
                originalUrl,
                trimStart: start,
                trimming: false,
                trimError: undefined,
                preview: undefined,
              },
            }
          : j,
      );
    } catch (e) {
      patchJob((j) => (mine(j.clip) ? { ...j, clip: { ...j.clip!, trimming: false, trimError: errText(e) } } : j));
      toast({ title: "The clip could not be trimmed", detail: errText(e) });
    }
  }
  const clip = form.job.clip;
  useEffect(() => {
    if (!restored || !clip?.url || clip.uploading || clip.trimming || clip.trimError || clip.originalUrl) return;
    if (!(clip.seconds && clip.seconds > CLIP_MAX_SECONDS + 0.05)) return;
    if (trimRef.current.has(clip.url)) return;
    trimRef.current.add(clip.url);
    const url = clip.url;
    queueMicrotask(() => void cutClip(url, 0, url));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip, restored]);

  /** "Trim" in the clip panel: cut CLIP_MAX_SECONDS from `start` of the ORIGINAL file. */
  function retrimClip(start: number) {
    const c = form.job.clip;
    if (!c?.url || c.uploading || c.trimming) return;
    const original = c.originalUrl ?? c.url;
    void cutClip(original, Math.max(0, start), original);
  }

  // ── slots ──
  function startUpload(path: SlotPath, file: File, opts: { scope?: PresignScope; onDone?: (url: string) => void } = {}) {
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
    uploadFile(file, opts.scope ? { scope: opts.scope } : undefined).then(
      (url) => {
        patchJob((j) => (mine(j) ? writeSlot(j, path, { ...readSlot(j, path)!, url, uploading: false }) : j));
        opts.onDone?.(url);
      },
      (e) => {
        patchJob((j) => (mine(j) ? writeSlot(j, path, null) : j));
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      },
    );
  }

  /** → false when the file was refused (wrong kind) */
  function setSlotFile(path: SlotPath, file: File | null, scope?: PresignScope): boolean {
    if (!file) {
      const prev = readSlot(form.job, path);
      if (prev?.preview) URL.revokeObjectURL(prev.preview);
      patchJob((j) => writeSlot(j, path, null));
      return true;
    }
    const wantVideo = path.kind === "clip";
    if (!file.type.startsWith(wantVideo ? "video/" : "image/")) {
      toast({ title: wantVideo ? "That slot takes a video file" : "That slot takes a picture", detail: file.name });
      return false;
    }
    startUpload(path, file, { scope });
    return true;
  }

  /** A file that is already in our storage (a result dragged from the gallery). → false when refused. */
  function setSlotUrl(path: SlotPath, raw: string): boolean {
    const url = raw.trim().split(/\s+/)[0] ?? "";
    if (!url.startsWith(STORAGE_ORIGIN)) {
      toast({ title: "Drop the file itself", detail: "only files stored in Realstagram can be dropped in by link" });
      return false;
    }
    const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);
    if ((path.kind === "clip") !== isVideo) {
      toast({ title: path.kind === "clip" ? "That slot takes a video file" : "That slot takes a picture", detail: basename(url) });
      return false;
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
    return true;
  }

  const picPath = (i: number, role: WanPictureRole): SlotPath | null => {
    const c = form.job.characters[i];
    return c ? { kind: "pic", key: c.key, role } : null;
  };

  // ── people ── (characterIds stays lined up with the people)
  function addPerson() {
    if (form.job.characters.length >= MAX_PEOPLE) return;
    const key = newKey();
    const gender = form.job.characters[form.job.characters.length - 1]?.gender ?? "woman";
    setForm((f) =>
      f.job.characters.length >= MAX_PEOPLE
        ? f
        : {
            ...f,
            job: { ...f.job, characters: [...f.job.characters, emptyPerson(key, gender)] },
            characterIds: [...alignIds(f.characterIds, f.job.characters.length), null],
          },
    );
  }
  function removePerson(i: number) {
    const c = form.job.characters[i];
    if (!c || form.job.characters.length <= 1) return;
    for (const s of [c.face, c.body, c.expressions, c.outfit]) if (s?.preview) URL.revokeObjectURL(s.preview);
    setForm((f) => {
      const at = f.job.characters.findIndex((x) => x.key === c.key);
      if (at < 0) return f;
      return {
        ...f,
        job: { ...f.job, characters: f.job.characters.filter((x) => x.key !== c.key) },
        characterIds: alignIds(f.characterIds, f.job.characters.length).filter((_, k) => k !== at),
      };
    });
  }
  function setPerson(i: number, patch: { name?: string; gender?: WanGender }) {
    const c = form.job.characters[i];
    if (!c) return;
    patchJob((j) => ({ ...j, characters: j.characters.map((x) => (x.key === c.key ? { ...x, ...patch } : x)) }));
  }

  // ── saved characters ──
  /** The character person i was filled from — only while it is in the list
   *  (what the picker shows is what the video is sent with). */
  const characterIds = form.job.characters.map((_, i) => {
    const id = form.characterIds[i] ?? null;
    return id && characters.some((c) => c.id === id) ? id : null;
  });
  const characterOf = (i: number): CharacterWithAssets | null =>
    characters.find((c) => c.id === characterIds[i]) ?? null;

  /** Fill person i from a saved character (via characterToWan): its gender,
   *  name and pictures — the default face / body / expression sheet and the
   *  picked (else the character's default) wardrobe outfit; a picture the
   *  character lacks leaves the slot empty — plus the job's background when
   *  `pick.background` is given, and, only where the form still has nothing
   *  of its own, the character's notes, extra instruction and video settings.
   *  A character without a face picture is refused with its reason (false). */
  function applyCharacter(i: number, c: CharacterWithAssets, pick?: CharacterPick): boolean {
    const person = form.job.characters[i];
    if (!person) return false;
    let made: ReturnType<typeof characterToWan>;
    try {
      made = characterToWan(c, pick);
    } catch (e) {
      toast({ title: errText(e), detail: "Add one on its Characters page, then pick it again." });
      return false;
    }
    const { character, background } = made;
    for (const s of [person.face, person.body, person.expressions, person.outfit]) if (s?.preview) URL.revokeObjectURL(s.preview);
    if (background && form.job.background?.preview) URL.revokeObjectURL(form.job.background.preview);
    const key = person.key;
    const cs = c.settings ?? {};
    setForm((f) => {
      const at = f.job.characters.findIndex((x) => x.key === key);
      if (at < 0) return f;
      // the versions picked for this character in Video (refPicks), else its ★ defaults
      const filled: WanUiCharacter = {
        key,
        name: character.name ?? "",
        gender: character.gender,
        face: pickedSlot(c, f.refPicks, "face") ?? toSlot(character.face),
        body: pickedSlot(c, f.refPicks, "body") ?? toSlot(character.body),
        expressions: pickedSlot(c, f.refPicks, "expressions") ?? toSlot(character.expressions),
        outfit: toSlot(character.outfit),
      };
      const ids = alignIds(f.characterIds, f.job.characters.length);
      ids[at] = c.id;
      const settings = { ...f.settings };
      if (cs.resolution && (f.settings.resolution ?? DEFAULT_SETTINGS.resolution) === DEFAULT_SETTINGS.resolution) {
        settings.resolution = cs.resolution;
      }
      if (cs.ratio && (f.settings.ratio ?? DEFAULT_SETTINGS.ratio) === DEFAULT_SETTINGS.ratio) settings.ratio = cs.ratio;
      return {
        ...f,
        job: {
          ...f.job,
          characters: f.job.characters.map((x) => (x.key === key ? filled : x)),
          ...(background ? { background: toSlot(background) } : {}),
          goal: (f.job.goal ?? "").trim() ? f.job.goal : c.notes || f.job.goal,
          user: (f.job.user ?? "").trim() ? f.job.user : c.extra || f.job.user,
          describe: !!f.job.describe || cs.describe === true,
        },
        settings,
        characterIds: ids,
      };
    });
    return true;
  }

  /** "— none —": person i no longer comes from a character; the pictures stay. */
  function clearCharacter(i: number) {
    const key = form.job.characters[i]?.key;
    if (!key) return;
    setForm((f) => {
      const at = f.job.characters.findIndex((x) => x.key === key);
      if (at < 0) return f;
      const ids = alignIds(f.characterIds, f.job.characters.length);
      ids[at] = null;
      return { ...f, characterIds: ids };
    });
  }

  // ── a character's references for this video only (the refs panel) ──
  /** The character's default picture of a role (null = none, or no character). */
  const defaultRef = (i: number, role: CharacterRole): CharacterAsset | null => {
    const c = characterOf(i);
    return c ? defaultAsset(c, role) : null;
  };
  /** Person i's slot of `role` is the character's default picture. */
  const isDefaultRef = (i: number, role: CharacterRole): boolean => {
    const slot = form.job.characters[i]?.[role];
    const d = defaultRef(i, role);
    return !!slot && !!d && slot.url === d.url;
  };
  /** Person i's slot of `role` is no longer a picked version (a drop, Undo, Make default): the
   *  character's pick of that role goes (Video's refPicks). */
  const unpick = (i: number, role: WanPictureRole) => {
    const cid = characterIds[i];
    if (!cid || role === "outfit") return;
    setForm((f) => {
      const refPicks = setRolePick(f.refPicks, cid, role, null);
      return refPicks === f.refPicks ? f : { ...f, refPicks };
    });
  };
  /** A picture dropped on a reference slot: this video only. When the person
   *  came from a character it is filed in that character's folder, so "Make
   *  default" can record it (the assets route only takes those). */
  function replaceRef(i: number, role: CharacterRole, file: File) {
    const p = picPath(i, role);
    if (!p) return;
    const characterId = characterIds[i];
    if (setSlotFile(p, file, characterId ? { kind: "refs", characterId } : undefined)) unpick(i, role);
  }
  /** The saved version person i's slot of `role` shows, matched by URL (a pick, the ★ default, a
   *  Reuse's picture); null = a dropped picture, none, or no character. The strip rings it. */
  const refInUse = (i: number, role: CharacterRole): CharacterAsset | null => {
    const c = characterOf(i);
    const url = form.job.characters[i]?.[role]?.url;
    if (!c || !url) return null;
    return (c.assets?.[role] ?? []).find((a) => a.url === url) ?? null;
  };
  /** A version from the strip: person i's slot of `role` shows it for this video, and the form
   *  remembers it for the character (refPicks, the draft) — the character's ★ default is not
   *  touched. null (or the ★ default itself) = back to the default (revertRef). */
  function pickVersion(i: number, role: CharacterRole, assetId: string | null) {
    const c = characterOf(i);
    const p = picPath(i, role);
    if (!c || !p) return;
    if (assetId === null || assetId === defaultAsset(c, role)?.id) return revertRef(i, role);
    const a = (c.assets?.[role] ?? []).find((x) => x.id === assetId);
    if (!a) return; // gone meanwhile: the strip is re-read with the characters
    const prev = readSlot(form.job, p);
    if (prev?.preview) URL.revokeObjectURL(prev.preview);
    setForm((f) => ({ ...f, job: writeSlot(f.job, p, assetSlot(a)), refPicks: setRolePick(f.refPicks, c.id, role, a.id) }));
  }
  /** "Make default" is possible: a character, and a picture in its folder that is not its default yet. */
  const canMakeDefault = (i: number, role: CharacterRole): boolean => {
    const c = characterOf(i);
    const slot = form.job.characters[i]?.[role];
    return !!c && !!slot?.url && !slot.uploading && !isDefaultRef(i, role) && inCharacterFolder(slot.url, c.id);
  };
  /** Save person i's picture of `role` to its character as the role's default. */
  async function makeDefault(i: number, role: CharacterRole): Promise<boolean> {
    const c = characterOf(i);
    const slot = form.job.characters[i]?.[role];
    if (!c || !slot?.url || !canMakeDefault(i, role)) return false;
    try {
      const known = (c.assets?.[role] ?? []).find((a) => a.url === slot.url);
      if (known) await setDefaultAsset(known.id);
      else await addCharacterAsset({ characterId: c.id, role, url: slot.url, name: slot.name ?? null, makeDefault: true });
      unpick(i, role); // the slot IS the ★ default now
      await refreshCharacters();
      toast({ kind: "ok", title: `Saved to ${c.name}`, detail: `the default ${ROLE_WORD[role]} from now on` });
      return true;
    } catch (e) {
      toast({ title: "Could not save it to the character", detail: errText(e) });
      return false;
    }
  }
  /** "Undo": the character's default picture goes back in (none → empty). */
  function revertRef(i: number, role: CharacterRole) {
    const p = picPath(i, role);
    if (!p) return;
    const d = defaultRef(i, role);
    const prev = readSlot(form.job, p);
    if (prev?.preview) URL.revokeObjectURL(prev.preview);
    patchJob((j) => writeSlot(j, p, d ? toSlot(d.name ? { url: d.url, name: d.name } : d.url) : null));
    unpick(i, role);
  }

  /** Person i's outfit for this job: a wardrobe outfit, or null = none (the
   *  clip's clothes stay). The character's default outfit is not changed. */
  function pickOutfit(i: number, item: WardrobeItem | null) {
    const person = form.job.characters[i];
    if (!person) return;
    const slot = item ? toSlot(wardrobePic(item)) : null;
    if (item && !slot) return;
    if (person.outfit?.preview) URL.revokeObjectURL(person.outfit.preview);
    patchJob((j) => writeSlot(j, { kind: "pic", key: person.key, role: "outfit" }, slot));
  }

  /** The job's background: a wardrobe background, or null = none (the clip's
   *  background stays). Backgrounds are opt-in per job: picking a character
   *  never sets one. */
  function pickBackground(item: WardrobeItem | null) {
    const slot = item ? toSlot(wardrobePic(item)) : null;
    if (item && !slot) return;
    if (form.job.background?.preview) URL.revokeObjectURL(form.job.background.preview);
    patchJob((j) => ({ ...j, background: slot }));
  }

  /** "+ Upload" under Background: the picture goes to the wardrobe's
   *  backgrounds (R2 + a wardrobe row, so it can be picked again) and becomes
   *  this job's background. → the new wardrobe item once recorded. */
  function uploadBackground(file: File, onItem?: (item: WardrobeItem) => void, folder = "") {
    if (!file.type.startsWith("image/")) {
      toast({ title: "That slot takes a picture", detail: file.name });
      return;
    }
    startUpload({ kind: "background" }, file, {
      scope: wardrobeScope("background"),
      onDone: (url) => {
        addWardrobeItem({ kind: "background", folder, url, name: file.name })
          .then((item) => onItem?.(item))
          .catch((e) => toast({ title: "The background was not added to the wardrobe", detail: errText(e) }));
      },
    });
  }
  /** "+ Upload" in the outfit row: the picture goes to the wardrobe's outfits (in `folder`) and
   *  becomes person i's outfit for this job — the same path as uploadBackground. */
  function uploadOutfit(i: number, file: File, onItem?: (item: WardrobeItem) => void, folder = "") {
    const person = form.job.characters[i];
    if (!person) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "That slot takes a picture", detail: file.name });
      return;
    }
    if (person.outfit?.preview) URL.revokeObjectURL(person.outfit.preview);
    startUpload({ kind: "pic", key: person.key, role: "outfit" }, file, {
      scope: wardrobeScope("outfit"),
      onDone: (url) => {
        addWardrobeItem({ kind: "outfit", folder, url, name: file.name })
          .then((item) => onItem?.(item))
          .catch((e) => toast({ title: "The outfit was not added to the wardrobe", detail: errText(e) }));
      },
    });
  }


  // ── props (labelled references) ──
  function addProp(file: File, label: string) {
    if (form.job.props.length >= MAX_PROPS) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "A prop is a picture", detail: file.name });
      return;
    }
    startUpload({ kind: "prop", key: newKey(), label: label.trim() }, file);
  }
  /** A prop from a picture already in our storage (2026-09-30 — e.g. the wardrobe's Misc library):
   *  it lands as a finished upload does ({url, name, label}; its token comes from uploads() like
   *  any prop with a url). false = refused (a toast says why): not our storage, a ".." in it, or
   *  MAX_PROPS reached. */
  function addPropUrl(url: string, label: string, name?: string | null): boolean {
    const u = url.trim();
    if (!u.startsWith(STORAGE_ORIGIN) || u.includes("..")) {
      toast({ title: "That reference can’t be added", detail: "only pictures stored in Realstagram" });
      return false;
    }
    if (form.job.props.length >= MAX_PROPS) {
      toast({ title: "No room for another reference", detail: `at most ${MAX_PROPS}` });
      return false;
    }
    const slot: WanSlot = { url: u, name: name?.trim() || basename(u) };
    patchJob((j) => writeSlot(j, { kind: "prop", key: newKey(), label: label.trim() }, slot));
    return true;
  }
  function removeProp(i: number) {
    const p = form.job.props[i];
    if (!p) return;
    if (p.slot.preview) URL.revokeObjectURL(p.slot.preview);
    patchJob((j) => ({ ...j, props: j.props.filter((x) => x.key !== p.key) }));
  }

  // ── derived: the merged job, the composed prompt, the upload order, the
  // job's blockers — all from the form alone (wanJobIssues) ──
  const job = form.job;
  const analysis = form.analysis;
  const clipSeconds = job.clip?.seconds ?? 0;
  // a custom length never runs past the source clip (R7, Daniel): with a clip, the custom value
  // is capped at its whole seconds — what the bar shows, the cost and the body all use this
  const customMax = clipSeconds > 0 ? Math.max(LENGTH_FLOOR, Math.floor(clipSeconds)) : null;
  const settings = useMemo<WanSettingsInput>(
    () =>
      typeof form.settings.duration === "number" && customMax !== null && form.settings.duration > customMax
        ? { ...form.settings, duration: customMax }
        : form.settings,
    [form.settings, customMax],
  );
  const check = useMemo(
    () =>
      wanJobIssues(job, analysis, form.analysisSig, settings, clipSeconds, {
        geminiEnabled: form.geminiEnabled,
        promptOverride: form.promptOverride,
      }),
    [job, analysis, form.analysisSig, settings, clipSeconds, form.geminiEnabled, form.promptOverride],
  );
  const {
    merged,
    preview,
    order,
    pictureCount,
    settingsCheck,
    uploading,
    trimming,
    analysisStale,
    needsGemini,
    noFace,
    clipTooLong,
    promptIssue,
    overrideCheck,
    promptHint,
  } = check;
  const resolved = "ok" in settingsCheck ? settingsCheck.ok : null;
  const resolution: WanResolution = form.settings.resolution ?? "480p";
  const usdPerSecond = rates[resolution];
  const ratio: WanRatio = form.settings.ratio ?? "adaptive";
  const autoLength = wanAutoDuration(clipSeconds);
  const duration =
    resolved?.duration ?? (typeof settings.duration === "number" ? settings.duration : autoLength);
  const composed = "prompt" in preview ? preview.prompt : "";
  const promptEdited = form.promptOverride !== null;
  const promptText = form.promptOverride ?? composed;
  const gemini = useMemo(() => geminiStrings(merged), [merged]);

  // ── why Generate is blocked, in the contract's order: the key, the job's
  // own blockers, then what is still busy ──
  const blockers: string[] = [];
  if (keyMeta === null) blockers.push("checking your Atlas key…");
  else if (!keyMeta.set) blockers.push("save your Atlas key first");
  blockers.push(...check.blockers);
  if (analyzing) blockers.push("enhancing the prompt…");
  if (submitting) blockers.push("sending the video job…");
  const keyMissing = keyMeta !== null && !keyMeta.set;

  const analyzeBlocker = analyzing
    ? null
    : !job.clip
      ? "Add the clip first."
      : uploading || trimming
        ? "Wait for the uploads to finish."
        : noFace.length
          ? "Every person needs a face picture first."
          : clipTooLong
            ? `The clip is ${secs(clipSeconds)}: trim it to ${CLIP_MAX_SECONDS} s first.`
            : null;

  /** The Generate click's snapshot (sent is sent, 2026-09-26): everything the job needs, from
   *  THIS render — nothing read after the click changes what is sent. */
  function snapshot(): WanSnapshot {
    return {
      sig: inputSig(job),
      ui: job,
      settings: { ...settings },
      clipSeconds,
      characterIds: [...characterIds],
      promptOverride: form.promptOverride,
      geminiEnabled: form.geminiEnabled,
      analysis,
      analysisSig: form.analysisSig,
      analysisBilled: form.analysisBilled,
      needsGemini,
      blockers: [...blockers, ...(needsGemini && analyzeBlocker ? [analyzeBlocker] : [])],
      label: wanRowLabel({ duration, resolution }, job),
      duration,
      resolution,
      dims: wanDims(resolution, ratio, job.clip),
    };
  }

  /** Prompt enhance on a Generate click's snapshot: Gemini watches the clip (≈ a cent, the app's
   *  key) of the job AS IT WAS AT THE CLICK. → { ok, analysis } when it landed; a failure →
   *  { ok: false, error } (the route's verbatim text, also kept in analyzeError for the gear
   *  sheet; the Studio card shows it). The answer is stored in the form (the sheet's "Last
   *  analysis") only while the live inputs are still the snapshot's; once they differ the live
   *  form is another job, which gets its own analysis on its own Generate. Either way the
   *  caller sends the snapshot with this answer (buildPostBody). */
  async function analyze(
    snap: WanSnapshot,
  ): Promise<{ ok: true; analysis: WanAnalyzeResult } | { ok: false; error: string }> {
    if (analyzing) return { ok: false, error: "the prompt is being enhanced already" };
    const payload = cleanJob(uiToJob(snap.ui)); // the user's inputs only — Gemini writes the rest
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const result = await postWanAnalyze(payload);
      const at = Date.now();
      setForm((f) =>
        inputSig(f.job) === snap.sig
          ? { ...f, analysis: result, analysisSig: snap.sig, analysisBilled: false, analyzedAt: at }
          : f,
      );
      return { ok: true, analysis: result };
    } catch (e) {
      const error = errText(e);
      setAnalyzeError(error);
      return { ok: false, error };
    } finally {
      setAnalyzing(false);
    }
  }

  /** Reuse: a generation's stored job (Gemini's outputs merged in) + settings;
   *  `row` (the generations row) gives the character Subject 1 came from
   *  (its character_id column, else params.characterId) and — for a row whose
   *  prompt was edited by hand (params.promptEdited) — that edit. */
  function loadJob(storedJob: unknown, settings?: unknown, storedAnalysis?: unknown, row?: unknown) {
    const ui = toUiJob(storedJob);
    const rebuilt = rebuildAnalysis(storedJob, storedAnalysis);
    const r = obj(row);
    const p = obj(r.params);
    const characterId = toCharacterId(r.character_id) ?? toCharacterId(p.characterId);
    const edited = p.promptEdited === true && typeof p.prompt === "string" && p.prompt.trim() !== "";
    loadedRef.current = true;
    for (const s of allSlots(form.job)) if (s?.preview) URL.revokeObjectURL(s.preview);
    setForm((f) => ({
      job: ui,
      analysis: rebuilt,
      analysisSig: rebuilt ? inputSig(ui) : "",
      analysisBilled: true, // its cost was counted with that generation
      analyzedAt: null,
      settings: toSettings(settings),
      characterIds: ui.characters.map((_, i) => (i === 0 ? characterId : null)),
      refPicks: reusedVideoPicks(f.refPicks, characters, characterId, ui),
      geminiEnabled: f.geminiEnabled,
      promptOverride: edited ? (p.prompt as string) : null,
      promptBase: edited && typeof p.composedPrompt === "string" ? p.composedPrompt : null,
    }));
    setAnalyzeError(null);
    const c = ui.clip;
    if (c && !c.seconds) {
      void probeVideo(c.url).then((m) =>
        patchJob((j) => (j.clip?.url === c.url ? { ...j, clip: { ...j.clip, ...m } } : j)),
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
    setForm((f) => ({ ...emptyForm(), geminiEnabled: f.geminiEnabled, refPicks: f.refPicks }));
    setAnalyzeError(null);
  }

  function setKeyMeta(m: KeyMeta) {
    shared.setMeta(m);
  }

  /** The prompt as edited in place: the composed text itself = no edit (the ONLY way back — ""
   *  stays an edit, so the user can clear the prompt and write their own). */
  function setPromptText(text: string) {
    setForm((f) => {
      if (text === composed) return { ...f, promptOverride: null, promptBase: null };
      return { ...f, promptOverride: text, promptBase: f.promptOverride === null ? composed : f.promptBase };
    });
  }

  return {
    job,
    // people
    maxPeople: MAX_PEOPLE,
    addPerson,
    removePerson,
    setPerson,
    // saved characters
    characters,
    refreshCharacters,
    characterIds,
    characterOf,
    applyCharacter,
    clearCharacter,
    pickOutfit,
    pickBackground,
    uploadBackground,
    uploadOutfit,
    // the references panel (this video only · Make default · Undo) + the version strip
    replaceRef,
    refInUse,
    pickVersion,
    isDefaultRef,
    canMakeDefault,
    makeDefault,
    revertRef,
    setPic: (i: number, role: WanPictureRole, file: File | null) => {
      const p = picPath(i, role);
      if (p && setSlotFile(p, file)) unpick(i, role);
    },
    setPicUrl: (i: number, role: WanPictureRole, url: string) => {
      const p = picPath(i, role);
      if (p && setSlotUrl(p, url)) unpick(i, role);
    },
    setClip: (file: File | null) => setSlotFile({ kind: "clip" }, file),
    setClipUrl: (url: string) => setSlotUrl({ kind: "clip" }, url),
    retrimClip,
    setBackground: (file: File | null) => setSlotFile({ kind: "background" }, file),
    setBackgroundUrl: (url: string) => setSlotUrl({ kind: "background" }, url),
    // props
    props: job.props,
    maxProps: MAX_PROPS,
    addProp,
    addPropUrl,
    removeProp,
    // notes (= job.goal), extra instruction (= job.user), describe
    notes: job.goal ?? "",
    setNotes: (goal: string) => patchJob((j) => ({ ...j, goal })),
    extra: job.user ?? "",
    setExtra: (user: string) => patchJob((j) => ({ ...j, user })),
    describe: !!job.describe,
    setDescribe: (describe: boolean) => patchJob((j) => ({ ...j, describe })),
    // Gemini
    geminiEnabled: form.geminiEnabled,
    setGeminiEnabled: (on: boolean) => setForm((f) => ({ ...f, geminiEnabled: on })),
    needsGemini,
    analysis,
    analyzedAt: form.analyzedAt,
    analysisStale,
    analyzing,
    analyzeError,
    analyzeBlocker,
    analyze,
    clearAnalysis: () => setForm((f) => ({ ...f, analysis: null, analysisSig: "", analysisBilled: false, analyzedAt: null })),
    // video settings
    settings,
    /** a custom length's top: the source clip's whole seconds (R7 — never longer than the clip) */
    customMax,
    setSettings: (patch: Partial<WanSettingsInput>) => setForm((f) => ({ ...f, settings: { ...f.settings, ...patch } })),
    resolution,
    ratio,
    /** Sound (Wan's `audio`): on unless switched off */
    audio: form.settings.audio !== false,
    duration,
    autoLength,
    clipSeconds,
    clipTooLong,
    trimming,
    dims: wanDims(resolution, ratio, job.clip),
    /** the row label /api/video writes — the optimistic card shows the same */
    label: wanRowLabel({ duration, resolution }, job),
    // Atlas key + price
    keyMeta,
    keyMissing,
    setKeyMeta,
    /** the Account menu's Atlas key dialog (the blocked Generate opens it) */
    openKeyPanel: () => openAtlasKeyDialog(),
    /** Atlas's price per second of output: each resolution's, and the selected one's */
    rates,
    usdPerSecond,
    // the prompt
    preview,
    composed,
    promptText,
    promptEdited,
    promptOverride: form.promptOverride,
    promptBase: form.promptBase,
    /** the composed prompt changed since the hand edit started */
    promptStale: promptEdited && form.promptBase !== null && form.promptBase !== composed,
    setPromptText,
    resetPrompt: () => setForm((f) => ({ ...f, promptOverride: null, promptBase: null })),
    overrideCheck,
    promptIssue,
    promptHint,
    geminiMarks: gemini,
    merged,
    order,
    pictureCount,
    maxPictures: MAX_IMAGES,
    // Generate
    blockers,
    uploading,
    submitting,
    setSubmitting,
    snapshot,
    /** the video was sent with this analysis's cost: the form's analysis — if it is that one —
     *  is not billed again (one the live form never took leaves the form as it is) */
    markAnalysisBilled: (a: WanAnalyzeResult | null) =>
      setForm((f) => (a && f.analysis === a && !f.analysisBilled ? { ...f, analysisBilled: true } : f)),
    loadJob,
    loadSky,
    reset,
  };
}
