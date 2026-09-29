"use client";

// Bulk › Photos · Qwen 2.1 (2026-09-29) — the staging half of bulk image generation: every staged
// photo becomes one swap of ONE saved character into it (the Studio Image tab's one-click swap,
// batch-wide; docs/BULK_SWAP.md). Composed into the Bulk store (useBulkStaging → `photos`).
//   • the photos — dropped / picked / pasted pictures, each uploaded to uploads/{user}/ on add
//     (uploadFile, 4 in flight, a blob preview meanwhile; a failed upload stays flagged with its
//     reason until it is retried or removed), or pictures already on our storage (a seed, a link);
//     at most MAX_SWAP_PHOTOS;
//   • the form = the Image form's fields: the character (the pick, else the Image tab's, else the
//     clips form's, else the first) and its picked versions per role (`refPicks`, seeded from the
//     Image tab's draft localStorage["rs.image.draft"] — never written back), the clothing (a
//     wardrobe outfit, its own on / off), extras ≤ 5, the Notes (`task`), steps 20–80, batch ×1–×3
//     per photo (cap3, 2026-09-29; a ×4 seed comes back as ×3 — toSwapBatch), seed (null = random each run);
//   • derived on every render (swapStagingIssues — pure): the blockers in the bar's words, `ready`,
//     the cost (RunPod per image × images + the prompt writer ≈ $0.01 a photo, app spend) and the
//     ETA (8 submits in flight);
//   • run() → POST /api/bulk/batch-swap (swapBatchBody — pure) → the batchId; nothing is spent at
//     create (the monitor at /bulk/{id} runs it).
//   • per-photo overrides (bulk-l, 2026-09-29 — R8's per-clip looks for photos), keyed by the staged
//     photo's id: `outfit` undefined = the batch's clothing, null = none for this photo, a picture =
//     that wardrobe outfit; `task` undefined = the batch's notes, a string = this photo's own (blank
//     = the batch's). The bar edits them for the grid's selection (setPhotoClothing / setPhotoTask);
//     `looks` = what each photo runs with. Sent as photos[i].overrides only when set; a seed's come back.

import { useEffect, useRef, useState } from "react";
import type { BulkSwapSeedBody } from "@/lib/bulk-handoff";
import { MAX_SWAP_PHOTOS } from "@/lib/bulkSwap";
import type { WardrobePic } from "@/components/bar/WardrobeRow";
import {
  SWAP_MAX_EXTRAS,
  SWAP_NOTES_MAX,
  SWAP_STEPS,
  refPickOf,
  refPickedOf,
  snapSteps,
  toRefAssets,
  toSwapBatch,
  type SwapBatch,
  type SwapExtra,
  type SwapRefAssets,
  type SwapRefPicks,
  type SwapRefRole,
} from "@/components/studio/useSwapImage";
import { toast } from "@/components/ui/feedback";
import { defaultAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { isOwnStorageUrl } from "@/lib/media";
import { estSwapSeconds, estSwapUsd } from "@/lib/pricing";
import { uploadFile } from "@/lib/uploadClient";
import type { WardrobeItem } from "@/lib/wardrobe";

/** A Bulk swap batch takes at most this many photos: the server's cap (src/lib/bulkSwap.ts —
 *  /api/bulk/batch-swap answers 400 over it); re-exported by useBulkStaging. */
export { MAX_SWAP_PHOTOS };
/** photo uploads in flight at once */
const UPLOAD_PARALLEL = 4;
/** the prompt writer (Gemini on the app's OpenRouter key), per photo — the flat estimate */
export const SWAP_WRITER_EST_USD = 0.01;
/** the monitor's submits in flight at once — the ETA's divisor */
export const SWAP_SUBMITS_IN_FLIGHT = 8;

/** One staged photo: `url` = its file on our storage (absent while it uploads, or after a failed
 *  upload — `error` says why); `preview` = what the tile shows (a blob: URL for a local file, else
 *  the storage URL); width × height = the picture's own size once read. */
export type StagedPhoto = {
  id: string;
  url?: string;
  preview: string;
  name: string;
  width?: number;
  height?: number;
  uploading?: boolean;
  error?: string;
};

/** One photo's own clothing / notes (bulk-l). `outfit`: undefined = the batch's clothing, null =
 *  none for this photo (its own clothes stay), a picture = that wardrobe outfit (`url` "" = a seed's
 *  id the wardrobe has not confirmed yet). `task`: undefined = the batch's notes, a string = its own
 *  — blank counts as the batch's (the clips' rule). The brief's `{ outfitId, task }`, with the
 *  outfit's picture kept so the tile shows it before / without a wardrobe read. */
export type PhotoOverride = { outfit?: WardrobePic | null; task?: string };
export const PHOTO_OVERRIDE0: PhotoOverride = {};

/** What a staged photo runs with (the grid's tile, the bar's selection): the clothing (null =
 *  none) and whether it is the photo's own; the notes (own, else the batch's). */
export type PhotoLook = { clothing: WardrobePic | null; clothingOwn: boolean; task: string; taskOwn: boolean };

/** The photo has its own notes (not blank). */
export const hasOwnTask = (o: PhotoOverride | undefined): o is PhotoOverride & { task: string } =>
  typeof o?.task === "string" && o.task.trim() !== "";

/** A photo's look against the batch's form (its clothing already resolved). Pure. */
export function photoLookOf(o: PhotoOverride | undefined, batch: { clothing: WardrobePic | null; clothingOn: boolean; task: string }): PhotoLook {
  const clothingOwn = o?.outfit !== undefined;
  const taskOwn = hasOwnTask(o);
  return {
    clothing: clothingOwn ? (o!.outfit ?? null) : batch.clothingOn ? batch.clothing : null,
    clothingOwn,
    task: taskOwn ? (o!.task as string) : batch.task,
    taskOwn,
  };
}

/** A photo's override as the body sends it (photos[i].overrides) — only the keys it sets; null =
 *  none. Pure. */
export function photoOverrideBody(o: PhotoOverride | undefined): { outfitId?: string | null; task?: string } | null {
  if (!o) return null;
  const out: { outfitId?: string | null; task?: string } = {};
  if (o.outfit !== undefined) out.outfitId = o.outfit ? o.outfit.id : null;
  if (hasOwnTask(o)) out.task = o.task;
  return Object.keys(out).length ? out : null;
}

/** The batch-wide form — Studio › Image's fields (useSwapImage's Form without the canvas). */
export type SwapStageForm = {
  /** the user's pick; null = the default (see the header) */
  characterId: string | null;
  /** a version picked per role, per character (a stale id — the asset is gone — is ignored) */
  refPicks: SwapRefPicks;
  /** the clothing reference (a wardrobe outfit); `url` "" = a seed's id not resolved yet */
  clothing: WardrobePic | null;
  clothingOn: boolean;
  extras: SwapExtra[];
  task: string;
  steps: number;
  batch: SwapBatch;
  /** null = random each run */
  seed: number | null;
};

const SWAP_FORM0: SwapStageForm = {
  characterId: null,
  refPicks: {},
  clothing: null,
  clothingOn: false,
  extras: [],
  task: "",
  steps: SWAP_STEPS.default,
  batch: 1,
  seed: null,
};

/** The blockers the bar acts on (a click on the blocked Queue pill / ⌘⏎). */
export const SWAP_PHOTOS_BLOCKER = "Add photos";
export const SWAP_CHARACTER_BLOCKER = "Pick a character";

// ── small parsers (a seed / the Image draft are untrusted JSON) ─────────────
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
const SEED_MAX = 9_999_999_999;
function toSeed(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,10}$/.test(v.trim()) ? Number(v.trim()) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= SEED_MAX ? n : null;
}
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0];
const posInt = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : undefined);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const basename = (url: string) => {
  const last = url.split("?")[0].split("/").pop() || "photo";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** A seed photo's own clothing / notes → its override (untrusted JSON): outfitId null = none, an id
 *  = that outfit (its picture: the library's, else the seed's outfitUrl — "" until the library
 *  confirms it), task = its own notes (≤ 2 000; blank = none). undefined = none of either. Pure. */
export function seedPhotoOverride(raw: unknown, wardrobe: readonly WardrobeItem[]): PhotoOverride | undefined {
  const o = obj(raw);
  const out: PhotoOverride = {};
  if (o.outfitId === null) out.outfit = null;
  else {
    const id = toId(o.outfitId);
    if (id) {
      const lib = wardrobe.find((i) => i.id === id && i.kind === "outfit");
      const url = typeof o.outfitUrl === "string" && isOwnStorageUrl(o.outfitUrl) ? o.outfitUrl : "";
      out.outfit = lib ? { id: lib.id, url: lib.url, name: lib.name, folder: lib.folder } : { id, url, name: null, folder: "" };
    }
  }
  if (typeof o.task === "string" && o.task.trim()) out.task = o.task.slice(0, SWAP_NOTES_MAX);
  return out.outfit !== undefined || out.task !== undefined ? out : undefined;
}

/** The Image tab's draft (useSwapImage, localStorage["rs.image.draft"]): its character and its
 *  picked versions per character — read once, never written from here. */
function readImageDraft(): { characterId: string | null; refPicks: SwapRefPicks } {
  try {
    const d = obj(JSON.parse(localStorage.getItem("rs.image.draft") ?? "null"));
    const refPicks: SwapRefPicks = {};
    for (const [cid, picks] of Object.entries(obj(d.refPicks))) {
      const id = toId(cid);
      const p = toRefAssets(picks);
      if (id && Object.keys(p).length) refPicks[id] = p;
    }
    return { characterId: toId(d.characterId), refPicks };
  } catch {
    return { characterId: null, refPicks: {} };
  }
}

/** A picture's own size from its (blob or storage) URL; null when unreadable. */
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

// ── derived (pure) ───────────────────────────────────────────────────────────

/** the role → the word the bar uses for it (Studio › Image's) */
const ROLE_WORDS: { role: SwapRefRole; word: string }[] = [
  { role: "face", word: "a head" },
  { role: "body", word: "a body" },
  { role: "expressions", word: "an expressions" },
];

export type SwapStagingCost = {
  /** photos × batch */
  images: number;
  /** RunPod's price of one image at these steps */
  perImageUsd: number;
  /** RunPod, every image (app spend) */
  runpodUsd: number;
  /** the prompt writer, ≈ $0.01 a photo (app spend) */
  writerUsd: number;
  totalUsd: number;
};
export type SwapStagingIssues = {
  blockers: string[];
  ready: boolean;
  cost: SwapStagingCost;
  /** the whole batch on warm workers, 8 submits in flight (s) */
  etaSeconds: number;
};

/** Everything photos mode derives — pure, so the bar, the tiles and a test agree. Blockers in the
 *  bar's words, each standing alone in the note's place: photos · character (loading / none / pick)
 *  · its missing pictures · failed uploads · uploading · the notes' length · creating. */
export function swapStagingIssues(a: {
  photos: readonly Pick<StagedPhoto, "url" | "uploading" | "error">[];
  character: CharacterWithAssets | null;
  charactersLoaded: boolean;
  charactersError: string | null;
  characterCount: number;
  refPicks: SwapRefPicks;
  /** an extra reference picture is still uploading */
  extrasUploading: boolean;
  task: string;
  steps: number;
  batch: number;
  phase: "idle" | "creating";
}): SwapStagingIssues {
  const b: string[] = [];
  const n = a.photos.length;
  if (n === 0) b.push(SWAP_PHOTOS_BLOCKER);
  if (!a.character) {
    if (a.charactersError || (a.charactersLoaded && a.characterCount === 0)) b.push("Create a character first — Characters");
    else if (!a.charactersLoaded) b.push("Loading your characters…");
    else b.push(SWAP_CHARACTER_BLOCKER);
  } else {
    for (const { role, word } of ROLE_WORDS) {
      if (!refPickOf(a.character, a.refPicks, role)) b.push(`${a.character.name} needs ${word} picture`);
    }
  }
  const failed = a.photos.filter((p) => !p.url && !p.uploading && p.error).length;
  if (failed > 0) {
    b.push(`${failed} ${plural(failed, "photo", "photos")} didn’t upload — retry or remove ${plural(failed, "it", "them")}`);
  }
  const up = a.photos.filter((p) => p.uploading).length;
  if (up > 0) b.push(`Uploading ${up} ${plural(up, "photo", "photos")}…`);
  else if (a.extrasUploading) b.push("Uploading…");
  if (a.task.length > SWAP_NOTES_MAX) b.push(`The notes are over ${SWAP_NOTES_MAX.toLocaleString("en-US")} characters`);
  if (a.phase === "creating") b.push("Creating the batch…");
  const perImageUsd = estSwapUsd(a.steps, 1);
  const runpodUsd = n * estSwapUsd(a.steps, a.batch);
  const writerUsd = n * SWAP_WRITER_EST_USD;
  // 8 submits in flight: a batch under 8 photos still takes one swap's time
  const etaSeconds = n > 0 ? (Math.max(n, SWAP_SUBMITS_IN_FLIGHT) * estSwapSeconds(a.steps, a.batch)) / SWAP_SUBMITS_IN_FLIGHT : 0;
  return {
    blockers: b,
    ready: b.length === 0 && a.phase === "idle",
    cost: { images: n * a.batch, perImageUsd, runpodUsd, writerUsd, totalUsd: runpodUsd + writerUsd },
    etaSeconds,
  };
}

/** POST /api/bulk/batch-swap's body (docs/BULK_SWAP.md) — pure. `photos[i].url` is the photo on
 *  our storage; the optional fields are sent only when set: `seed` (absent = random each run),
 *  `outfitId` (the clothing, when it is on), `extraUrls`, `refAssets` (ONLY the roles picked away
 *  from the ★ default — the server falls back to the default for the others). */
export type SwapBatchBody = {
  characterId: string;
  /** `overrides` (bulk-l): the photo's own clothing (outfitId: an id, or null = none) / notes —
   *  only when it has any */
  photos: { url: string; name?: string; width?: number; height?: number; overrides?: { outfitId?: string | null; task?: string } }[];
  task: string;
  steps: number;
  batch: number;
  seed?: number;
  outfitId?: string;
  extraUrls?: string[];
  refAssets?: SwapRefAssets;
};
export function swapBatchBody(a: {
  character: CharacterWithAssets;
  photos: readonly StagedPhoto[];
  form: SwapStageForm;
  /** per-photo overrides by staged photo id (bulk-l) */
  overrides?: Readonly<Record<string, PhotoOverride>>;
}): SwapBatchBody {
  const f = a.form;
  const refAssets = refPickedOf(a.character, f.refPicks);
  const outfit = f.clothingOn && f.clothing?.url ? f.clothing.id : null;
  const extraUrls = f.extras.filter((x) => x.url && !x.uploading).map((x) => x.url);
  return {
    characterId: a.character.id,
    photos: a.photos
      .filter((p): p is StagedPhoto & { url: string } => !!p.url)
      .map((p) => {
        const ov = photoOverrideBody(a.overrides?.[p.id]);
        return {
          url: p.url,
          ...(p.name ? { name: p.name } : {}),
          ...(p.width && p.height ? { width: p.width, height: p.height } : {}),
          ...(ov ? { overrides: ov } : {}),
        };
      }),
    task: f.task,
    steps: f.steps,
    batch: f.batch,
    ...(f.seed !== null ? { seed: f.seed } : {}),
    ...(outfit ? { outfitId: outfit } : {}),
    ...(extraUrls.length ? { extraUrls } : {}),
    ...(Object.keys(refAssets).length ? { refAssets } : {}),
  };
}

// ── the hook ─────────────────────────────────────────────────────────────────

export function useBulkPhotos(o: {
  characters: readonly CharacterWithAssets[];
  charactersLoaded: boolean;
  charactersError: string | null;
  /** the clips form's character — the default after the Image tab's */
  clipsCharacterId: string | null;
  /** the wardrobe library (both kinds) — a seed's outfit id is resolved against it */
  wardrobe: readonly WardrobeItem[];
}) {
  const { characters, charactersLoaded, charactersError, clipsCharacterId, wardrobe } = o;
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  const [form, setForm] = useState<SwapStageForm>(SWAP_FORM0);
  // per-photo overrides by staged photo id (bulk-l)
  const [overrides, setOverrides] = useState<Record<string, PhotoOverride>>({});
  const formRef = useRef(form);
  useEffect(() => {
    formRef.current = form;
  }, [form]);
  const [draftCharacterId, setDraftCharacterId] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "creating">("idle");
  const [error, setError] = useState<string | null>(null);
  // the local files by photo id (kept for a retry until their upload lands)
  const files = useRef(new Map<string, File>());
  const busy = useRef(new Set<string>());
  const [upTick, setUpTick] = useState(0);
  // a seeded character not checked against the list yet (toast once if it's gone)
  const seededChar = useRef<string | null>(null);
  // the character whose picks a seed set (the Image draft never overrides them)
  const seededPicks = useRef<string | null>(null);

  // mount: the Image tab's draft — its character (the default) and its picked versions (a seed
  // applied in the same tick keeps its character's picks, even "none — the ★ defaults")
  useEffect(() => {
    queueMicrotask(() => {
      const d = readImageDraft();
      setDraftCharacterId(d.characterId);
      const picks = { ...d.refPicks };
      if (seededPicks.current) delete picks[seededPicks.current];
      if (Object.keys(picks).length) setForm((f) => ({ ...f, refPicks: { ...picks, ...f.refPicks } }));
    });
  }, []);

  // unmount: every blob preview goes (the refs are read at CLEANUP time on purpose)
  useEffect(() => {
    const fr = formRef;
    const pr = photosRef;
    return () => {
      for (const p of pr.current) if (p.preview.startsWith("blob:")) URL.revokeObjectURL(p.preview);
      for (const x of fr.current.extras) if (x.preview) URL.revokeObjectURL(x.preview);
    };
  }, []);

  // ── the character ──
  const known = (id: string | null | undefined): id is string => !!id && characters.some((c) => c.id === id);
  const characterId = known(form.characterId)
    ? form.characterId
    : known(draftCharacterId)
      ? draftCharacterId
      : known(clipsCharacterId)
        ? clipsCharacterId
        : (characters[0]?.id ?? null);
  const character = characters.find((c) => c.id === characterId) ?? null;
  // a seed's character that is gone (once the list is read)
  useEffect(() => {
    const id = seededChar.current;
    if (!id || !charactersLoaded || charactersError) return;
    seededChar.current = null;
    if (!characters.some((c) => c.id === id)) toast({ title: "Character gone", detail: "the batch's character no longer exists — pick another" });
  }, [characters, charactersLoaded, charactersError]);

  /** the version `role` uses (picked, else the ★ default; null = none) */
  const refPick = (role: SwapRefRole): CharacterAsset | null => refPickOf(character, form.refPicks, role);
  /** Use this version of `role` for the current character in this batch; null (or the ★ default's
   *  own id) = back to the default. Neither the character page nor the Image tab is touched. */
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

  // ── the photos ──
  const probe = (id: string, src: string) => {
    void probeImage(src).then((dims) => {
      if (dims) setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...dims } : p)));
    });
  };
  const roomFor = (count: number): number => {
    const room = Math.max(0, MAX_SWAP_PHOTOS - photosRef.current.length);
    if (count > room) {
      toast({
        title: `A batch takes at most ${MAX_SWAP_PHOTOS} photos`,
        detail: `${count - room} ${plural(count - room, "photo was", "photos were")} not added`,
      });
    }
    return room;
  };
  /** Dropped / picked / pasted files: staged at once (the blob preview), uploaded 4 at a time. */
  function addFiles(list: FileList | File[]) {
    if (phase !== "idle") return;
    const all = [...list];
    const pics = all.filter((f) => f.type.startsWith("image/"));
    if (pics.length === 0) {
      if (all.length > 0) toast({ title: "Those aren’t photos", detail: "jpg · png · webp" });
      return;
    }
    const take = pics.slice(0, roomFor(pics.length));
    if (take.length === 0) return;
    const staged: StagedPhoto[] = take.map((file) => {
      const id = crypto.randomUUID();
      files.current.set(id, file);
      return { id, preview: URL.createObjectURL(file), name: file.name, uploading: true };
    });
    photosRef.current = [...photosRef.current, ...staged]; // a second add in the same tick counts these
    setPhotos((prev) => [...prev, ...staged]);
    for (const p of staged) probe(p.id, p.preview);
  }
  /** Pictures already on our storage (a seed, a dropped link); anything else is refused. A seed's
   *  photo may carry its own clothing / notes (`override`). */
  function addUrls(list: readonly { url: string; name?: string; width?: number; height?: number; override?: PhotoOverride }[]): number {
    if (phase !== "idle") return 0;
    const own = list.filter((p) => isOwnStorageUrl(p.url));
    if (own.length < list.length) toast({ title: "Drop the file itself", detail: "only pictures stored in Realstagram can be used by link" });
    const take = own.slice(0, roomFor(own.length));
    const ovs: Record<string, PhotoOverride> = {};
    const staged: StagedPhoto[] = take.map((p) => {
      const w = posInt(p.width);
      const h = posInt(p.height);
      const id = crypto.randomUUID();
      if (p.override && (p.override.outfit !== undefined || hasOwnTask(p.override))) ovs[id] = p.override;
      return { id, url: p.url, preview: p.url, name: p.name || basename(p.url), ...(w && h ? { width: w, height: h } : {}) };
    });
    photosRef.current = [...photosRef.current, ...staged];
    setPhotos((prev) => [...prev, ...staged]);
    if (Object.keys(ovs).length) setOverrides((prev) => ({ ...prev, ...ovs }));
    for (const p of staged) if (!p.width) probe(p.id, p.url!);
    return staged.length;
  }
  function removePhoto(id: string) {
    files.current.delete(id);
    setOverrides((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setPhotos((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone?.preview.startsWith("blob:")) URL.revokeObjectURL(gone.preview);
      return prev.filter((p) => p.id !== id);
    });
  }
  function clearPhotos() {
    files.current.clear();
    setOverrides({});
    setPhotos((prev) => {
      for (const p of prev) if (p.preview.startsWith("blob:")) URL.revokeObjectURL(p.preview);
      return [];
    });
  }
  /** a failed upload, again (its file is still here) */
  function retryPhoto(id: string) {
    if (!files.current.has(id)) return;
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, uploading: true, error: undefined } : p)));
  }

  // the uploads: UPLOAD_PARALLEL at once; each lands on its photo by id (a removed one is dropped)
  async function uploadOne(id: string) {
    const file = files.current.get(id);
    if (!file) return;
    try {
      const url = await uploadFile(file); // presign → PUT direct to R2, 2 attempts inside
      if (!files.current.has(id)) return; // removed meanwhile
      files.current.delete(id);
      setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, url, uploading: false, error: undefined } : p)));
    } catch (e) {
      setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, uploading: false, error: errText(e) } : p)));
    }
  }
  useEffect(() => {
    const room = UPLOAD_PARALLEL - busy.current.size;
    if (room <= 0) return;
    const due = photos.filter((p) => p.uploading && !p.url && !busy.current.has(p.id) && files.current.has(p.id)).slice(0, room);
    if (due.length === 0) return;
    for (const p of due) busy.current.add(p.id);
    queueMicrotask(() => {
      for (const p of due) {
        void uploadOne(p.id).finally(() => {
          busy.current.delete(p.id);
          setUpTick((t) => t + 1); // the next ones
        });
      }
    });
  }, [photos, upTick]);

  // ── the clothing (a wardrobe outfit) — a seed's id without its picture resolves from the library ──
  const clothing: WardrobePic | null = (() => {
    const c = form.clothing;
    if (!c || c.url) return c;
    const it = wardrobe.find((i) => i.id === c.id && i.kind === "outfit");
    return it ? { id: it.id, url: it.url, name: it.name, folder: it.folder } : null;
  })();
  /** Pick an outfit (it becomes the clothing and the switch turns on), or none. */
  const pickClothing = (pic: WardrobePic | null) => setForm((f) => ({ ...f, clothing: pic, clothingOn: !!pic }));

  // ── per-photo overrides (bulk-l) ──
  /** a picture whose url is "" (a seed's id) resolved from the wardrobe when it is there */
  const resolvePic = (pic: WardrobePic | null | undefined): WardrobePic | null | undefined => {
    if (!pic || pic.url) return pic;
    const it = wardrobe.find((i) => i.id === pic.id && i.kind === "outfit");
    return it ? { id: it.id, url: it.url, name: it.name, folder: it.folder } : pic;
  };
  /** The selected photos' own clothing: a picture = that outfit, null = none for them, undefined =
   *  back to the batch's. */
  function setPhotoClothing(ids: readonly string[], pic: WardrobePic | null | undefined) {
    setOverrides((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        const o: PhotoOverride = { ...(prev[id] ?? PHOTO_OVERRIDE0) };
        if (pic === undefined) delete o.outfit;
        else o.outfit = pic;
        if (o.outfit === undefined && o.task === undefined) delete next[id];
        else next[id] = o;
      }
      return next;
    });
  }
  /** One photo's own notes; "" / undefined = back to the batch's (a blank field inherits). */
  function setPhotoTask(id: string, task: string | undefined) {
    setOverrides((prev) => {
      const o: PhotoOverride = { ...(prev[id] ?? PHOTO_OVERRIDE0) };
      if (task === undefined || task === "") delete o.task;
      else o.task = task.slice(0, SWAP_NOTES_MAX);
      const next = { ...prev };
      if (o.outfit === undefined && o.task === undefined) delete next[id];
      else next[id] = o;
      return next;
    });
  }
  const setClothingOn = (on: boolean) => setForm((f) => ({ ...f, clothingOn: on && !!f.clothing }));

  // ── extras (per batch, uploaded on add) ──
  function addExtra(file: File) {
    if (formRef.current.extras.length >= SWAP_MAX_EXTRAS) {
      toast({ title: `At most ${SWAP_MAX_EXTRAS} extra pictures` });
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast({ title: "That slot takes a picture", detail: file.name });
      return;
    }
    const key = crypto.randomUUID();
    const preview = URL.createObjectURL(file);
    setForm((f) =>
      f.extras.length >= SWAP_MAX_EXTRAS ? f : { ...f, extras: [...f.extras, { key, url: "", name: file.name, preview, uploading: true }] },
    );
    uploadFile(file).then(
      (url) => setForm((f) => ({ ...f, extras: f.extras.map((x) => (x.key === key ? { ...x, url, uploading: false } : x)) })),
      (e) => {
        setForm((f) => ({ ...f, extras: f.extras.filter((x) => x.key !== key) }));
        URL.revokeObjectURL(preview);
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      },
    );
  }
  /** An extra already on our storage (dragged in by link). */
  function addExtraUrl(raw: string): boolean {
    const url = raw.trim().split(/\s+/)[0] ?? "";
    if (!isOwnStorageUrl(url)) {
      toast({ title: "Drop the file itself", detail: "only pictures stored in Realstagram can be used by link" });
      return false;
    }
    if (formRef.current.extras.length >= SWAP_MAX_EXTRAS) {
      toast({ title: `At most ${SWAP_MAX_EXTRAS} extra pictures` });
      return false;
    }
    setForm((f) =>
      f.extras.length >= SWAP_MAX_EXTRAS ? f : { ...f, extras: [...f.extras, { key: crypto.randomUUID(), url, name: basename(url) }] },
    );
    return true;
  }
  function removeExtra(key: string) {
    const gone = formRef.current.extras.find((x) => x.key === key);
    if (gone?.preview) URL.revokeObjectURL(gone.preview);
    setForm((f) => ({ ...f, extras: f.extras.filter((x) => x.key !== key) }));
  }

  // ── derived ──
  const effForm: SwapStageForm = { ...form, clothing, clothingOn: form.clothingOn && !!clothing };
  // what each staged photo runs with (its own clothing / notes, else the batch's) — the grid and the bar
  const effOverrides: Record<string, PhotoOverride> = {};
  const looks: Record<string, PhotoLook> = {};
  for (const p of photos) {
    const o = overrides[p.id];
    const eff = o && o.outfit !== undefined ? { ...o, outfit: resolvePic(o.outfit) } : o;
    if (eff) effOverrides[p.id] = eff;
    looks[p.id] = photoLookOf(eff, effForm);
  }
  const issues = swapStagingIssues({
    photos,
    character,
    charactersLoaded,
    charactersError,
    characterCount: characters.length,
    refPicks: form.refPicks,
    extrasUploading: form.extras.some((x) => x.uploading),
    task: form.task,
    steps: form.steps,
    batch: form.batch,
    phase,
  });

  /** A swap seed (a batch's "Reuse these inputs in Bulk"): its photos replace the staged ones (none
   *  in the seed = the staged photos stay), the form takes its fields; each photo's own clothing /
   *  notes come back with it. */
  function applySeed(sw: BulkSwapSeedBody) {
    setError(null);
    setPhase("idle");
    const list = (Array.isArray(sw.photos) ? sw.photos : []).filter((p) => p && typeof p.url === "string" && isOwnStorageUrl(p.url));
    if (list.length > 0) {
      files.current.clear();
      for (const p of photosRef.current) if (p.preview.startsWith("blob:")) URL.revokeObjectURL(p.preview);
      photosRef.current = [];
      setPhotos([]);
      setOverrides({});
      addUrls(list.map((p) => ({ ...p, override: seedPhotoOverride(p.overrides, wardrobe) })));
    }
    const cid = toId(sw.characterId);
    seededChar.current = cid;
    seededPicks.current = cid;
    const outfitId = toId(sw.outfitId);
    const outfitUrl = typeof sw.outfitUrl === "string" && isOwnStorageUrl(sw.outfitUrl) ? sw.outfitUrl : "";
    const fromLib = outfitId ? wardrobe.find((i) => i.id === outfitId && i.kind === "outfit") : undefined;
    const pic: WardrobePic | null = outfitId
      ? fromLib
        ? { id: fromLib.id, url: fromLib.url, name: fromLib.name, folder: fromLib.folder }
        : { id: outfitId, url: outfitUrl, name: null, folder: "" }
      : null;
    const extras = (Array.isArray(sw.extraUrls) ? sw.extraUrls : [])
      .filter(isOwnStorageUrl)
      .slice(0, SWAP_MAX_EXTRAS)
      .map((url): SwapExtra => ({ key: crypto.randomUUID(), url, name: basename(url) }));
    for (const x of formRef.current.extras) if (x.preview) URL.revokeObjectURL(x.preview);
    setForm((f) => {
      const picks = cid ? toRefAssets(sw.refAssets) : {};
      const refPicks = { ...f.refPicks };
      if (cid) {
        if (Object.keys(picks).length) refPicks[cid] = picks;
        else delete refPicks[cid]; // the batch ran on the ★ defaults
      }
      return {
        characterId: cid ?? f.characterId,
        refPicks,
        clothing: pic,
        clothingOn: !!pic,
        extras,
        task: typeof sw.task === "string" ? sw.task.slice(0, SWAP_NOTES_MAX) : "",
        steps: typeof sw.steps === "number" ? snapSteps(sw.steps) : SWAP_STEPS.default,
        batch: toSwapBatch(sw.batch),
        seed: toSeed(sw.seed),
      };
    });
    toast({
      kind: "ok",
      title: "Photos loaded for Qwen 2.1",
      detail: list.length > 0 ? `${Math.min(list.length, MAX_SWAP_PHOTOS)} ${plural(list.length, "photo", "photos")} staged` : "the settings are back",
    });
  }

  /** Queue the photos as ONE swap batch (they are uploaded already): POST /api/bulk/batch-swap →
   *  its id; the caller navigates to the monitor. Nothing is spent here. */
  async function run(): Promise<string | null> {
    if (!issues.ready || !character) return null;
    const body = swapBatchBody({ character, photos: photosRef.current, form: effForm, overrides: effOverrides });
    setError(null);
    setPhase("creating");
    try {
      const res = await fetch("/api/bulk/batch-swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { batchId?: unknown; error?: unknown };
      if (!res.ok || typeof data.batchId !== "string" || !data.batchId) {
        throw new Error(typeof data.error === "string" && data.error ? data.error : `batch create failed (HTTP ${res.status})`);
      }
      try {
        localStorage.setItem("rs.lastBatchId", data.batchId);
      } catch {}
      setPhase("idle");
      return data.batchId;
    } catch (e) {
      setPhase("idle");
      setError(errText(e));
      return null;
    }
  }

  return {
    photos,
    addFiles,
    addUrls,
    removePhoto,
    retryPhoto,
    clearPhotos,
    /** the form as sent (the clothing resolved) */
    form: effForm,
    // the character
    characters,
    charactersLoaded,
    characterId,
    character,
    /** pick a character; null = back to the default (the Image tab's, the clips', the first) */
    pickCharacter: (id: string | null) => setForm((f) => ({ ...f, characterId: toId(id) })),
    refPick,
    pickRef,
    // the clothing and the extras
    clothing,
    clothingOn: effForm.clothingOn,
    pickClothing,
    setClothingOn,
    extras: form.extras,
    maxExtras: SWAP_MAX_EXTRAS,
    addExtra,
    addExtraUrl,
    removeExtra,
    // per-photo overrides (bulk-l): by staged photo id; `looks` = what each photo runs with
    overrides: effOverrides,
    looks,
    setPhotoClothing,
    setPhotoTask,
    // the notes (every photo's)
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
    // derived
    ...issues,
    // the Queue run
    phase,
    error,
    run,
    applySeed,
  };
}

export type BulkPhotos = ReturnType<typeof useBulkPhotos>;
