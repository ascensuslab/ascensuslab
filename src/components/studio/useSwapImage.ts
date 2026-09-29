"use client";

// Studio › Image's form (2026-09-29) — the one-click swap of a saved character into a canvas
// photo (Qwen 2.1 BFS on RunPod, docs/SWAP_QWEN21.md "The one-click flow"; the design:
// design/…/handoff-image/IMAGE.md §1, with Daniel's overrides). Modelled on useWanVideo, small:
//   • the character — the user's pick, else the Video tab's Subject 1 when it names a saved
//     character, else the first character; the swap uses its DEFAULT head (face), body and
//     expressions pictures (no new character slots) — unless a version of a role was picked in
//     the references peek (`refPicks`, per character, kept in the draft: Image's own choice, the
//     character page's ★ defaults — Wan's — stay as they are; refPick / pickRef);
//   • the canvas — the photo she is put into: a dropped / pasted / picked file is uploaded to
//     uploads/{user}/ (uploadFile, no scope) with a blob preview meanwhile; or a picture already
//     in our storage (a result reused as the next canvas);
//   • the clothing — a wardrobe OUTFIT picked in the bar (picking one turns it on), or none: the
//     canvas clothes stay. Per run, never stored on the character (Daniel);
//   • extras — up to 5 more pictures, per run, uploaded the same way;
//   • the Notes (the `task` — the only prompt text: the template, prefix and appends are fixed on
//     the server; Gemini writes the prompt there after the click);
//   • steps (20–80 in steps of 5, default 80), batch ×1–×3 (cap3, 2026-09-29 — ×4 ran past the
//     worker's 900 s; a draft or a row from before at ×4 comes back as ×3: toSwapBatch), seed (null
//     = random each run; the dice picks one and keeps it). Megapixels stay the template's 1.4 (not exposed, not sent).
// Derived on every render: `blocked` (why Generate can't go, in the bar's words), the price per
// image and in all (estSwapUsd), the time (estSwapSeconds). `snapshot()` freezes the click's
// inputs — a sent job is sent (2026-09-26): what changes in the bar afterwards is the next job's.
// The draft (URLs, text, settings — never a blob) lives in localStorage["rs.image.draft"], so a
// refresh loses nothing. A job that is running lives in the jobs feed, not here.

import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import type { WardrobePic } from "@/components/bar/WardrobeRow";
import { swapOf } from "@/components/studio/studioJobs";
import { defaultAsset, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { gradedSwapImages } from "@/lib/jobs";
import { estSwapSeconds, estSwapUsd } from "@/lib/pricing";
import { uploadFile } from "@/lib/uploadClient";

/** the steps slider (IMAGE.md §1: 20–80 in steps of 5); 80 = the template's */
export const SWAP_STEPS = { min: 20, max: 80, step: 5, default: 80 } as const;
/** the Batch cells (= the server's SWAP_LIMITS.batch 1–3) */
export const SWAP_BATCHES = [1, 2, 3] as const;
export type SwapBatch = (typeof SWAP_BATCHES)[number];
/** extras after the clothing (= the server's MAX_SWAP_EXTRAS) */
export const SWAP_MAX_EXTRAS = 5;
/** the Notes' cap (= the server's SWAP_TASK_MAX) */
export const SWAP_NOTES_MAX = 2000;
/** the canvas / output size — the template's, fixed (the server's default; never sent) */
export const SWAP_MEGAPIXELS = 1.4;
/** the largest seed the field takes (IMAGE.md: digits only, at most 10) */
const SEED_MAX = 9_999_999_999;

const DRAFT_KEY = "rs.image.draft";
const DRAFT_VERSION = 1;
/** Only files already in our R2 bucket can be used by URL (the server refuses anything else). */
const STORAGE_ORIGIN = "https://storage.realstagram.ai/";

/** The canvas: `url` is the R2 URL ("" while the upload runs); `preview` (an object URL) and
 *  `uploading` / `uid` never leave this browser. width × height = the picture's own size. */
export type SwapCanvas = {
  url: string;
  preview?: string;
  name?: string;
  width?: number;
  height?: number;
  uploading?: boolean;
  uid?: number;
};
/** An extra reference picture (addressed by `key`, so a removal while another uploads never
 *  mixes them up). */
export type SwapExtra = { key: string; url: string; preview?: string; name?: string; uploading?: boolean; uid?: number };

/** The character pictures a version can be picked for (the character_assets roles). */
export type SwapRefRole = "face" | "body" | "expressions";
export const SWAP_REF_ROLES: readonly SwapRefRole[] = ["face", "body", "expressions"];
/** A picked version per role (character_assets ids); a role left out = the ★ default. */
export type SwapRefAssets = Partial<Record<SwapRefRole, string>>;
/** The Image tab's picks, per character id (the character page's ★ defaults are not touched). */
export type SwapRefPicks = Record<string, SwapRefAssets>;

type Form = {
  /** the user's pick; null = the default (see the header) */
  characterId: string | null;
  /** a version picked per role, per character (a stale id — the asset is gone — is ignored) */
  refPicks: SwapRefPicks;
  canvas: SwapCanvas | null;
  clothing: WardrobePic | null;
  /** the clothing picture is used (the bar's switch on its thumb) */
  clothingOn: boolean;
  extras: SwapExtra[];
  task: string;
  steps: number;
  batch: SwapBatch;
  /** null = random each run */
  seed: number | null;
};

/** Everything POST /api/swap and the optimistic card need, frozen by the Generate click. */
export type SwapSnapshot = {
  characterId: string;
  characterName: string;
  canvasUrl: string;
  /** this browser's preview of the canvas, while it still has one (the card's palette reads it) */
  canvasPreview?: string;
  task: string;
  /** the wardrobe outfit when the clothing is on (the server resolves it to <image5>), else null */
  outfitId: string | null;
  clothingUrl: string | null;
  extraUrls: string[];
  steps: number;
  batch: SwapBatch;
  /** null = the server rolls one */
  seed: number | null;
  megapixels: number;
  /** the character's pictures at the click (picked or ★ default) + the per-run ones — the card's
   *  params.swap.refs */
  refs: { head: string; body: string; expressions: string; clothing?: string; extras?: string[] };
  /** what POST /api/swap sends as `refAssets`: ONLY the roles picked away from the ★ default (the
   *  server falls back to the default for the others) */
  refAssets: SwapRefAssets;
  /** the asset every role uses at the click, picked or default — the card's params.swap.refAssets
   *  (as the server stores it on the row) */
  refAssetIds: SwapRefAssets;
  usd: number;
  usdTotal: number;
  etaSeconds: number;
  /** why Generate is blocked at the click — [] = it may go */
  blockers: string[];
};

const emptyForm = (): Form => ({
  characterId: null,
  refPicks: {},
  canvas: null,
  clothing: null,
  clothingOn: false,
  extras: [],
  task: "",
  steps: SWAP_STEPS.default,
  batch: 1,
  seed: null,
});

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const basename = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() || "picture");
const isOwn = (v: unknown): v is string => typeof v === "string" && v.startsWith(STORAGE_ORIGIN) && !v.includes("..");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/** Any number → the slider's value: a multiple of 5 within 20–80. */
export function snapSteps(n: number): number {
  if (!Number.isFinite(n)) return SWAP_STEPS.default;
  const s = Math.round(n / SWAP_STEPS.step) * SWAP_STEPS.step;
  return Math.min(SWAP_STEPS.max, Math.max(SWAP_STEPS.min, s));
}
/** A batch as stored or asked for → a Batch cell: a number is rounded and clamped to 1–3 (a ×4 from before
 *  the cap → ×3); anything else → 1. */
export function toSwapBatch(v: unknown): SwapBatch {
  if (typeof v !== "number" || !Number.isFinite(v)) return 1;
  const max = SWAP_BATCHES[SWAP_BATCHES.length - 1];
  return Math.min(max, Math.max(1, Math.round(v))) as SwapBatch;
}
/** A seed as typed or stored → a whole number 0 … 9 999 999 999, or null (random). */
function toSeed(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,10}$/.test(v.trim()) ? Number(v.trim()) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= SEED_MAX ? n : null;
}
/** A random 32-bit seed (the dice). */
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0];

/** A picture's own size, from its (preview or storage) URL; null when unreadable. */
function probeImage(src: string): Promise<{ width: number; height: number } | null> {
  if (typeof Image === "undefined" || !src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 10000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth && img.naturalHeight ? { width: img.naturalWidth, height: img.naturalHeight } : null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

// ── the draft ────────────────────────────────────────────────────────────────

function toCanvas(v: unknown): SwapCanvas | null {
  const o = obj(v);
  if (!isOwn(o.url)) return null;
  const w = num(o.width);
  const h = num(o.height);
  return { url: o.url, name: str(o.name) || basename(o.url), ...(w && h ? { width: w, height: h } : {}) };
}
/** A role → id map as stored (the draft, a row's params.swap.refAssets): only the three roles,
 *  only UUIDs (lower-cased); anything else is dropped. */
export function toRefAssets(v: unknown): SwapRefAssets {
  const o = obj(v);
  const out: SwapRefAssets = {};
  for (const role of SWAP_REF_ROLES) {
    const id = toId(o[role]);
    if (id) out[role] = id;
  }
  return out;
}
function toRefPicks(v: unknown): SwapRefPicks {
  const out: SwapRefPicks = {};
  for (const [cid, picks] of Object.entries(obj(v))) {
    const id = toId(cid);
    const p = toRefAssets(picks);
    if (id && Object.keys(p).length) out[id] = p;
  }
  return out;
}
/** A swap row's (or card's) params.swap.refAssets — the asset each character slot used. */
export const refAssetsOf = (params: unknown): SwapRefAssets => toRefAssets(obj(obj(params).swap).refAssets);

/** The version of `role` in use for `c`: the picked asset when it still exists, else the ★ default
 *  (else the first by sort, else null — defaultAsset). Pure: the golden runs it. */
export function refPickOf(c: CharacterWithAssets | null, picks: SwapRefPicks, role: SwapRefRole): CharacterAsset | null {
  if (!c) return null;
  const id = picks[c.id]?.[role];
  const picked = id ? (c.assets?.[role] ?? []).find((a) => a.id.toLowerCase() === id.toLowerCase()) : undefined;
  return picked ?? defaultAsset(c, role);
}
/** The roles of `c` picked AWAY from the ★ default (existing assets only) — what the POST sends. */
export function refPickedOf(c: CharacterWithAssets | null, picks: SwapRefPicks): SwapRefAssets {
  const out: SwapRefAssets = {};
  if (!c) return out;
  for (const role of SWAP_REF_ROLES) {
    const a = refPickOf(c, picks, role);
    if (a && a.id !== defaultAsset(c, role)?.id) out[role] = a.id;
  }
  return out;
}
/** `ids` (a row's refAssets) as the picks for `c`: only the ids that still exist in its role, and
 *  not the current ★ default (that is no pick — the role follows the default). A role without an id
 *  is matched by its picture's URL (`urls`, the row's refs — rows from before refAssets). Unknown
 *  character (not loaded): the ids as they are (a stale one is ignored when read). */
export function restoreRefPicks(
  c: CharacterWithAssets | null,
  ids: SwapRefAssets,
  urls: Partial<Record<SwapRefRole, string>> = {},
): SwapRefAssets {
  if (!c) return { ...ids };
  const out: SwapRefAssets = {};
  for (const role of SWAP_REF_ROLES) {
    const list = c.assets?.[role] ?? [];
    const id = ids[role];
    const a =
      (id ? list.find((x) => x.id.toLowerCase() === id.toLowerCase()) : undefined) ??
      (urls[role] ? list.find((x) => x.url === urls[role]) : undefined);
    if (a && a.id !== defaultAsset(c, role)?.id) out[role] = a.id.toLowerCase();
  }
  return out;
}

function toWardrobePic(v: unknown): WardrobePic | null {
  const o = obj(v);
  const id = toId(o.id);
  if (!id || !isOwn(o.url)) return null;
  return { id, url: o.url, name: typeof o.name === "string" ? o.name : null, folder: str(o.folder) };
}

/** The stored draft (localStorage["rs.image.draft"]) as the form reads it at mount — exported for the
 *  golden (swap:ui-golden: a ×4 draft loads as ×3). */
export function readDraft(): Form | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = obj(JSON.parse(raw));
    if (d.version !== DRAFT_VERSION) return null;
    const clothing = toWardrobePic(d.clothing);
    const extras = (Array.isArray(d.extras) ? d.extras : [])
      .map(obj)
      .filter((x) => isOwn(x.url))
      .slice(0, SWAP_MAX_EXTRAS)
      .map((x): SwapExtra => ({ key: crypto.randomUUID(), url: x.url as string, name: str(x.name) || basename(x.url as string) }));
    return {
      characterId: toId(d.characterId),
      refPicks: toRefPicks(d.refPicks),
      canvas: toCanvas(d.canvas),
      clothing,
      clothingOn: d.clothingOn === true && !!clothing,
      extras,
      task: str(d.task),
      steps: snapSteps(num(d.steps) ?? SWAP_STEPS.default),
      batch: toSwapBatch(d.batch),
      seed: toSeed(d.seed),
    };
  } catch {
    return null; // unreadable (private window, bad JSON): start clean
  }
}

function writeDraft(f: Form) {
  try {
    const c = f.canvas;
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: DRAFT_VERSION,
        characterId: f.characterId,
        refPicks: f.refPicks,
        canvas: c?.url && !c.uploading ? { url: c.url, name: c.name, width: c.width, height: c.height } : null,
        clothing: f.clothing,
        clothingOn: f.clothingOn,
        extras: f.extras.filter((x) => x.url && !x.uploading).map((x) => ({ url: x.url, name: x.name })),
        task: f.task,
        steps: f.steps,
        batch: f.batch,
        seed: f.seed,
      }),
    );
  } catch {
    // private window / storage full: the form still works, it just isn't kept
  }
}

// ── the hook ─────────────────────────────────────────────────────────────────

/** the role → the word the bar uses for it */
const ROLE_WORDS: { role: CharacterRole; word: string }[] = [
  { role: "face", word: "a head" },
  { role: "body", word: "a body" },
  { role: "expressions", word: "an expressions" },
];

export type SwapImageState = ReturnType<typeof useSwapImage>;

/** `characters` = the user's saved characters (the store's — useWanVideo loads them);
 *  `subjectId` = the Video tab's Subject 1 character (the default pick). */
export function useSwapImage(opts: { characters: readonly CharacterWithAssets[]; subjectId?: string | null }) {
  const { characters, subjectId = null } = opts;
  const [form, setForm] = useState<Form>(emptyForm);
  const [restored, setRestored] = useState(false);
  const loadedRef = useRef(false); // a Reuse landed before the draft was read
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

  // ── the character ──
  const known = (id: string | null | undefined): id is string => !!id && characters.some((c) => c.id === id);
  const characterId = known(form.characterId) ? form.characterId : known(subjectId) ? subjectId : (characters[0]?.id ?? null);
  const character = characters.find((c) => c.id === characterId) ?? null;

  // ── the character's pictures: a picked version per role, else the ★ default ──
  /** the asset `role` uses for the current character (picked, else ★ default; null = none) */
  const refPick = (role: SwapRefRole): CharacterAsset | null => refPickOf(character, form.refPicks, role);
  /** its URL ("" = none) */
  const refUrl = (role: SwapRefRole): string => refPick(role)?.url ?? "";
  /** Use this version of `role` for the current character in Image runs; null (or the ★ default's
   *  own id) = back to the default. The character page's ★ defaults are not touched. */
  function pickRef(role: SwapRefRole, assetId: string | null) {
    const c = character;
    if (!c) return;
    const id = toId(assetId);
    const keep = !!id && id !== defaultAsset(c, role)?.id.toLowerCase() && (c.assets?.[role] ?? []).some((a) => a.id.toLowerCase() === id);
    setForm((f) => {
      const cur = { ...(f.refPicks[c.id] ?? {}) };
      if (keep) cur[role] = id;
      else delete cur[role];
      const refPicks = { ...f.refPicks };
      if (Object.keys(cur).length) refPicks[c.id] = cur;
      else delete refPicks[c.id];
      return { ...f, refPicks };
    });
  }
  const refPicked = refPickedOf(character, form.refPicks);

  // ── the canvas ──
  const revoke = (p?: string) => {
    if (p) URL.revokeObjectURL(p);
  };
  /** A dropped / pasted / picked file → uploads/{user}/ (a blob preview meanwhile). null = none. */
  function setCanvasFile(file: File | null) {
    revoke(form.canvas?.preview);
    if (!file) {
      setForm((f) => ({ ...f, canvas: null }));
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast({ title: "The canvas takes a picture", detail: file.name });
      return;
    }
    const uid = ++uidRef.current;
    const preview = URL.createObjectURL(file);
    setForm((f) => ({ ...f, canvas: { url: "", name: file.name, preview, uploading: true, uid } }));
    const mine = (f: Form) => f.canvas?.uid === uid;
    void probeImage(preview).then((dims) => {
      if (dims) setForm((f) => (mine(f) ? { ...f, canvas: { ...f.canvas!, ...dims } } : f));
    });
    uploadFile(file).then(
      (url) => setForm((f) => (mine(f) ? { ...f, canvas: { ...f.canvas!, url, uploading: false } } : f)),
      (e) => {
        setForm((f) => (mine(f) ? { ...f, canvas: null } : f));
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      },
    );
  }
  /** A picture already in our storage (a result dragged from the gallery, "Reuse as canvas").
   *  → false (with a notice) for anything else. */
  function setCanvasUrl(raw: string): boolean {
    const url = raw.trim().split(/\s+/)[0] ?? "";
    if (!isOwn(url)) {
      toast({ title: "Drop the file itself", detail: "only pictures stored in Realstagram can be used by link" });
      return false;
    }
    revoke(form.canvas?.preview);
    loadedRef.current = true;
    const uid = ++uidRef.current;
    setForm((f) => ({ ...f, canvas: { url, name: basename(url), uid } }));
    void probeImage(url).then((dims) => {
      if (dims) setForm((f) => (f.canvas?.uid === uid ? { ...f, canvas: { ...f.canvas!, ...dims } } : f));
    });
    return true;
  }

  // ── the clothing (a wardrobe outfit) ──
  /** Pick an outfit (it becomes the clothing and the switch turns on), or none. */
  const pickClothing = (pic: WardrobePic | null) => setForm((f) => ({ ...f, clothing: pic, clothingOn: !!pic }));
  const setClothingOn = (on: boolean) => setForm((f) => ({ ...f, clothingOn: on && !!f.clothing }));

  // ── extras ──
  function addExtra(file: File) {
    if (form.extras.length >= SWAP_MAX_EXTRAS) {
      toast({ title: `At most ${SWAP_MAX_EXTRAS} extra pictures` });
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast({ title: "That slot takes a picture", detail: file.name });
      return;
    }
    const key = crypto.randomUUID();
    const uid = ++uidRef.current;
    const preview = URL.createObjectURL(file);
    setForm((f) =>
      f.extras.length >= SWAP_MAX_EXTRAS
        ? f
        : { ...f, extras: [...f.extras, { key, url: "", name: file.name, preview, uploading: true, uid }] },
    );
    uploadFile(file).then(
      (url) =>
        setForm((f) => ({ ...f, extras: f.extras.map((x) => (x.key === key && x.uid === uid ? { ...x, url, uploading: false } : x)) })),
      (e) => {
        setForm((f) => ({ ...f, extras: f.extras.filter((x) => x.key !== key) }));
        revoke(preview);
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      },
    );
  }
  /** An extra already in our storage (dragged in by link). */
  function addExtraUrl(raw: string): boolean {
    const url = raw.trim().split(/\s+/)[0] ?? "";
    if (!isOwn(url)) {
      toast({ title: "Drop the file itself", detail: "only pictures stored in Realstagram can be used by link" });
      return false;
    }
    if (form.extras.length >= SWAP_MAX_EXTRAS) {
      toast({ title: `At most ${SWAP_MAX_EXTRAS} extra pictures` });
      return false;
    }
    setForm((f) =>
      f.extras.length >= SWAP_MAX_EXTRAS ? f : { ...f, extras: [...f.extras, { key: crypto.randomUUID(), url, name: basename(url) }] },
    );
    return true;
  }
  function removeExtra(key: string) {
    revoke(form.extras.find((x) => x.key === key)?.preview);
    setForm((f) => ({ ...f, extras: f.extras.filter((x) => x.key !== key) }));
  }

  // ── derived ──
  const canvas = form.canvas;
  const uploading = !!canvas?.uploading || form.extras.some((x) => x.uploading);
  const blocked: string[] = [];
  if (!canvas) blocked.push("Drop a photo to put her into");
  if (!character) blocked.push("Pick a character");
  else for (const { role, word } of ROLE_WORDS) if (!refPick(role)) blocked.push(`${character.name} needs ${word} picture`);
  if (uploading) blocked.push("Uploading…");
  if (form.task.length > SWAP_NOTES_MAX) blocked.push(`The notes are over ${SWAP_NOTES_MAX.toLocaleString("en-US")} characters`);
  const usd = estSwapUsd(form.steps, 1);
  const usdTotal = estSwapUsd(form.steps, form.batch);
  const etaSeconds = estSwapSeconds(form.steps, form.batch);
  const clothingUsed = form.clothingOn && form.clothing ? form.clothing : null;

  /** The Generate click's snapshot (sent is sent): everything the job needs, from THIS render. */
  function snapshot(): SwapSnapshot {
    const head = refUrl("face");
    const body = refUrl("body");
    const expressions = refUrl("expressions");
    const refAssetIds: SwapRefAssets = {};
    for (const role of SWAP_REF_ROLES) {
      const a = refPick(role);
      if (a) refAssetIds[role] = a.id;
    }
    const extraUrls = form.extras.filter((x) => x.url).map((x) => x.url);
    return {
      characterId: characterId ?? "",
      characterName: character?.name ?? "",
      canvasUrl: canvas?.url ?? "",
      ...(canvas?.preview ? { canvasPreview: canvas.preview } : {}),
      task: form.task,
      outfitId: clothingUsed?.id ?? null,
      clothingUrl: clothingUsed?.url ?? null,
      extraUrls,
      steps: form.steps,
      batch: form.batch,
      seed: form.seed,
      megapixels: SWAP_MEGAPIXELS,
      refs: {
        head,
        body,
        expressions,
        ...(clothingUsed ? { clothing: clothingUsed.url } : {}),
        ...(extraUrls.length ? { extras: extraUrls } : {}),
      },
      refAssets: { ...refPicked },
      refAssetIds,
      usd,
      usdTotal,
      etaSeconds,
      blockers: [...blocked],
    };
  }

  /** Clear this run's inputs (the canvas, the clothing, the extras, the notes, the seed); the
   *  character pick, its picked versions, steps and batch stay (they are settings). */
  function reset() {
    revoke(form.canvas?.preview);
    for (const x of form.extras) revoke(x.preview);
    loadedRef.current = true;
    setForm((f) => ({ ...emptyForm(), characterId: f.characterId, refPicks: f.refPicks, steps: f.steps, batch: f.batch }));
  }

  /** "Run again" / Reuse: a swap row's (or the feed Job's) canvas, character, notes, steps, batch,
   *  clothing and extras back in the form — and the character pictures that ran
   *  (params.swap.refAssets → that character's picks; an id that no longer exists = the ★
   *  default). The seed comes back when it was picked (or with `keepSeed` — Retry: the same seed);
   *  a seed the server rolled rolls again (IMAGE.md §4). → false when the row is no swap. */
  function applyReuseSwap(row: unknown, o: { keepSeed?: boolean } = {}): boolean {
    const r = obj(row);
    const info = swapOf({ params: obj(r.params) });
    if (!info) {
      toast({ title: "Nothing to reuse", detail: "this is not an image made in the Image tab" });
      return false;
    }
    const cid = toId(r.character_id) ?? toId(r.characterId);
    const outfitId = toId(info.outfitId);
    const clothing: WardrobePic | null =
      outfitId && isOwn(info.refs.clothing) ? { id: outfitId, url: info.refs.clothing, name: null, folder: "" } : null;
    const canvasOk = isOwn(info.canvasUrl);
    revoke(form.canvas?.preview);
    for (const x of form.extras) revoke(x.preview);
    loadedRef.current = true;
    const uid = ++uidRef.current;
    setForm((f) => ({
      characterId: cid ?? f.characterId,
      refPicks: reusedRefPicks(f.refPicks, characters, row),
      canvas: canvasOk ? { url: info.canvasUrl, name: basename(info.canvasUrl), uid } : null,
      clothing,
      clothingOn: !!clothing,
      extras: (info.refs.extras ?? [])
        .filter(isOwn)
        .slice(0, SWAP_MAX_EXTRAS)
        .map((url) => ({ key: crypto.randomUUID(), url, name: basename(url) })),
      task: info.task,
      steps: snapSteps(info.steps),
      batch: toSwapBatch(info.batch),
      seed: o.keepSeed || !info.seedRandom ? toSeed(info.seed) : null,
    }));
    if (canvasOk) {
      void probeImage(info.canvasUrl).then((dims) => {
        if (dims) setForm((f) => (f.canvas?.uid === uid ? { ...f, canvas: { ...f.canvas!, ...dims } } : f));
      });
    }
    return true;
  }

  /** "Reuse as canvas": a result (our storage URL) becomes the next canvas. */
  const reuseAsCanvas = (url: string): boolean => setCanvasUrl(url);

  return {
    // the character
    characterId,
    character,
    /** pick a character; null = back to the default (Subject 1, else the first) */
    pickCharacter: (id: string | null) => setForm((f) => ({ ...f, characterId: toId(id) })),
    // the canvas
    canvas,
    setCanvasFile,
    setCanvasUrl,
    reuseAsCanvas,
    // the clothing (a wardrobe outfit) and the extras
    clothing: form.clothing,
    clothingOn: form.clothingOn && !!form.clothing,
    pickClothing,
    setClothingOn,
    extras: form.extras,
    maxExtras: SWAP_MAX_EXTRAS,
    addExtra,
    addExtraUrl,
    removeExtra,
    // the notes (the task Gemini reads)
    task: form.task,
    setTask: (task: string) => setForm((f) => ({ ...f, task })),
    notesMax: SWAP_NOTES_MAX,
    // settings
    steps: form.steps,
    setSteps: (n: number) => setForm((f) => ({ ...f, steps: snapSteps(n) })),
    stepRange: SWAP_STEPS,
    batch: form.batch,
    setBatch: (b: number) => setForm((f) => ({ ...f, batch: toSwapBatch(b) })),
    seed: form.seed,
    /** a typed seed (digits; "" or anything else = random) */
    setSeed: (v: number | string | null) => setForm((f) => ({ ...f, seed: toSeed(v) })),
    /** the dice: a random seed, kept */
    rollSeed: () => setForm((f) => ({ ...f, seed: randomSeed() })),
    /** ✕: back to random each run */
    clearSeed: () => setForm((f) => ({ ...f, seed: null })),
    megapixels: SWAP_MEGAPIXELS,
    // the character's pictures (a picked version per role, else the ★ default)
    refPick,
    refUrl,
    pickRef,
    /** the roles picked away from the ★ default for the current character */
    refPicked,
    // derived
    blocked,
    uploading,
    /** per image, and × batch */
    usd,
    usdTotal,
    /** a warm worker's time for the whole batch (s) — the note's "about m:ss" */
    etaSeconds,
    snapshot,
    reset,
    applyReuseSwap,
  };
}

/** `picks` with character `cid`'s entry replaced (an empty one removed). */
function withPicks(all: SwapRefPicks, cid: string, picks: SwapRefAssets): SwapRefPicks {
  const out = { ...all };
  if (Object.keys(picks).length) out[cid] = { ...picks };
  else delete out[cid];
  return out;
}

/** applyReuseSwap's picks (pure — the golden runs it): the row's character's entry replaced by
 *  the pictures that ran (params.swap.refAssets, else matched by params.swap.refs URL — restoreRefPicks);
 *  a row without a character, or no swap, leaves `all` as it is. */
export function reusedRefPicks(all: SwapRefPicks, characters: readonly CharacterWithAssets[], row: unknown): SwapRefPicks {
  const r = obj(row);
  const cid = toId(r.character_id) ?? toId(r.characterId);
  const info = swapOf({ params: obj(r.params) });
  if (!cid || !info) return all;
  const c = characters.find((x) => x.id.toLowerCase() === cid) ?? null;
  const picks = restoreRefPicks(c, refAssetsOf(r.params), {
    face: info.refs.head,
    body: info.refs.body,
    expressions: info.refs.expressions,
  });
  return withPicks(all, cid, picks);
}

/** A swap row's (or feed Job's) graded result URLs — "Reuse as canvas" takes one of these. */
export function gradedUrlsOf(row: unknown): string[] {
  const r = obj(row);
  if (Array.isArray(r.images)) return r.images.filter(isOwn); // a feed Job: graded already (rowToJob)
  return gradedSwapImages(Array.isArray(r.image_urls) ? (r.image_urls as string[]) : [], r.params).filter(isOwn);
}
