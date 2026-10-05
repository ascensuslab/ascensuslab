"use client";

// Bulk › Carousels · Nano Banana (2026-10-04, docs/BULK_CAROUSELS.md — Daniel: "make sure to make the bulk too,
// don't forget about bulk") — the staging half: every staged photo becomes ONE carousel of ONE saved character
// (Studio › Carousel's run, once per photo). Composed into the Bulk store (useBulkStaging → `carousels`).
// Bulk › Photos' twin (useBulkPhotos.ts) without the per-photo overrides:
//   • the photos — dropped / picked / pasted pictures, each uploaded to uploads/{user}/ on add (uploadFile, 4 in
//     flight, a blob preview meanwhile; a failed upload stays flagged until retried or removed), or pictures
//     already on our storage (a seed, a link) — each URL once (the server refuses a photo twice: startCarousel
//     answers 409 to a second carousel of a photo in flight); at most MAX_CAROUSEL_PHOTOS;
//   • the character: the pick, else the Image tab's, else the clips form's, else the first (Photos' order); its
//     face version: picked per character for this batch (absent = the ★ face), seeded from Studio › Carousel's
//     draft (localStorage["rs.carousel.draft"] facePicks — read once, never written back);
//   • the slide plan (CarouselPlan — the styles in the canonical order × poses per style), default DEFAULT_PLAN;
//   • derived on every render (carouselStagingIssues — pure): the blockers in the designer's words and order
//     ("Add a photo" / "Add photos" · "Pick a character" · "{Name} has no face picture" · "Pick at least one
//     style" · "Add your Atlas key in Settings to run carousels") + the upload states, `ready`, the cost
//     (photos × slides × $0.028 on the Atlas key, + ≈ $0.004 a photo for the reading, app spend) and the ETA;
//   • run() → POST /api/bulk/batch-carousel (carouselBatchBody — pure) → the batchId (stored as rs.lastBatchId);
//     nothing is spent at create (the monitor at /bulk/{id} runs it).

import { useEffect, useRef, useState } from "react";
import type { BulkCarouselSeed } from "@/lib/bulk-handoff";
import { MAX_CAROUSEL_PHOTOS } from "@/lib/bulkCarousel";
import {
  CAROUSEL_READ_USD,
  CAROUSEL_STYLES,
  CAROUSEL_USD_PER_SLIDE,
  DEFAULT_PLAN,
  NOW_MAX,
  copyPlan,
  loosePlan,
  slideCount,
  type CarouselPlan,
} from "@/lib/carousel/types";
import { toast } from "@/components/ui/feedback";
import { defaultAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { isOwnStorageUrl } from "@/lib/media";
import { uploadFile } from "@/lib/uploadClient";
import type { StagedPhoto } from "@/components/bulk/useBulkPhotos";

export { MAX_CAROUSEL_PHOTOS };
export type { StagedPhoto };
/** photo uploads in flight at once */
const UPLOAD_PARALLEL = 4;
/** the engine's photos in flight (CAROUSEL_SUBMIT_PARALLEL) and the ETA's slide estimate (bulkDerive) */
const PHOTOS_AT_ONCE = 2;
const SLIDE_SEC = 100;
const SLIDES_AT_ONCE = 4;

/** The blockers the bar acts on (the designer's words, CAROUSEL.md "Blocked, in order"). */
export const CAROUSEL_PHOTO_BLOCKER = "Add a photo";
export const CAROUSEL_PHOTOS_BLOCKER = "Add photos";
export const CAROUSEL_CHARACTER_BLOCKER = "Pick a character";
export const CAROUSEL_STYLE_BLOCKER = "Pick at least one style";
export const CAROUSEL_KEY_BLOCKER = "Add your Atlas key in Settings to run carousels";
export const carouselNoFace = (name: string) => `${name} has no face picture`;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
const posInt = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : undefined);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const basename = (url: string) => {
  const last = url.split("?")[0].split("/").pop() || "photo";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/** A plan from untrusted JSON: the known styles in the canonical order (each once), perStyle 1–6 (else the
 *  default's), each style's own count kept (1–6). An empty style list stays empty (the bar says "Pick at least
 *  one style"). Pure — types.ts's loosePlan. */
export const toCarouselPlan = (v: unknown): CarouselPlan => loosePlan(v);

/** Studio › Carousel's draft: its character and the face versions picked per character — read once. */
function readCarouselDraft(): { characterId: string | null; facePicks: Record<string, string> } {
  try {
    const d = obj(JSON.parse(localStorage.getItem("rs.carousel.draft") ?? "null"));
    const facePicks: Record<string, string> = {};
    for (const [cid, fid] of Object.entries(obj(d.facePicks))) {
      const c = toId(cid);
      const f = toId(fid);
      if (c && f) facePicks[c] = f;
    }
    return { characterId: toId(d.characterId), facePicks };
  } catch {
    return { characterId: null, facePicks: {} };
  }
}
/** The Image tab's character (useSwapImage's draft) — the default after the Carousel tab's. */
function readImageCharacter(): string | null {
  try {
    return toId(obj(JSON.parse(localStorage.getItem("rs.image.draft") ?? "null")).characterId);
  } catch {
    return null;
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

/** The face version in use: the pick when it is still one of the character's faces, else the ★ face (else none). */
export function carouselFaceOf(c: CharacterWithAssets | null, picks: Readonly<Record<string, string>>): CharacterAsset | null {
  if (!c) return null;
  const id = picks[c.id];
  const picked = id ? (c.assets?.face ?? []).find((a) => a.id.toLowerCase() === id) : undefined;
  return picked ?? defaultAsset(c, "face");
}

// ── derived (pure) ───────────────────────────────────────────────────────────

export type CarouselStagingCost = {
  photos: number;
  /** slides per photo (the plan's) */
  perPhoto: number;
  /** photos × slides */
  slides: number;
  /** Atlas (BYOK): slides × $0.028 */
  atlasUsd: number;
  /** the readings (app spend): photos × ≈ $0.004 */
  readUsd: number;
};
export type CarouselStagingIssues = {
  blockers: string[];
  ready: boolean;
  cost: CarouselStagingCost;
  /** the whole batch, 2 photos at a time, ≈ 100 s a slide, 4 slides of a photo at once (s) */
  etaSeconds: number;
};

/** Everything carousels mode derives — pure, so the bar, the tiles and the golden agree. Blockers in the
 *  designer's order (CAROUSEL.md "Blocked, in order"), then the upload states and "creating". */
export function carouselStagingIssues(a: {
  photos: readonly Pick<StagedPhoto, "url" | "uploading" | "error">[];
  character: CharacterWithAssets | null;
  charactersLoaded: boolean;
  charactersError: string | null;
  characterCount: number;
  face: CharacterAsset | null;
  plan: CarouselPlan;
  /** the user's Atlas key: true set, false none, null = not known yet (no blocker meanwhile) */
  keySet: boolean | null;
  phase: "idle" | "creating";
}): CarouselStagingIssues {
  const b: string[] = [];
  const n = a.photos.length;
  if (n === 0) b.push(CAROUSEL_PHOTOS_BLOCKER);
  if (!a.character) {
    if (a.charactersError || (a.charactersLoaded && a.characterCount === 0)) b.push("Create a character first — Characters");
    else if (!a.charactersLoaded) b.push("Loading your characters…");
    else b.push(CAROUSEL_CHARACTER_BLOCKER);
  } else if (!a.face) b.push(carouselNoFace(a.character.name));
  if (a.plan.styles.length === 0) b.push(CAROUSEL_STYLE_BLOCKER);
  if (a.keySet === false) b.push(CAROUSEL_KEY_BLOCKER);
  const failed = a.photos.filter((p) => !p.url && !p.uploading && p.error).length;
  if (failed > 0) b.push(`${failed} ${plural(failed, "photo", "photos")} didn’t upload — retry or remove ${plural(failed, "it", "them")}`);
  const up = a.photos.filter((p) => p.uploading).length;
  if (up > 0) b.push(`Uploading ${up} ${plural(up, "photo", "photos")}…`);
  if (a.phase === "creating") b.push("Creating the batch…");
  const perPhoto = slideCount(a.plan);
  const slides = n * perPhoto;
  const per = perPhoto ? Math.ceil(perPhoto / SLIDES_AT_ONCE) * SLIDE_SEC : 0;
  return {
    blockers: b,
    ready: b.length === 0 && a.phase === "idle",
    cost: { photos: n, perPhoto, slides, atlasUsd: slides * CAROUSEL_USD_PER_SLIDE, readUsd: n * CAROUSEL_READ_USD },
    etaSeconds: n > 0 ? per * Math.ceil(n / PHOTOS_AT_ONCE) : 0,
  };
}

/** "$0.23" — the designer's rule: the total rounded UP to the cent. Pure. */
export function ceilUsd(usd: number): string {
  const cents = Math.ceil(Number((Math.max(0, usd) * 100).toFixed(6)));
  return `$${(cents / 100).toFixed(2)}`;
}

/** POST /api/bulk/batch-carousel's body (docs/BULK_CAROUSELS.md) — pure. `faceAssetId` only when a version
 *  other than the ★ face is picked (the server takes the ★ otherwise). */
export type CarouselBatchBody = {
  characterId: string;
  faceAssetId?: string;
  plan: CarouselPlan;
  photos: { url: string; name?: string; width?: number; height?: number }[];
};
export function carouselBatchBody(a: { character: CharacterWithAssets; face: CharacterAsset | null; plan: CarouselPlan; photos: readonly StagedPhoto[] }): CarouselBatchBody {
  const star = defaultAsset(a.character, "face");
  return {
    characterId: a.character.id,
    ...(a.face && a.face.id !== star?.id ? { faceAssetId: a.face.id } : {}),
    plan: { ...copyPlan(a.plan), styles: CAROUSEL_STYLES.filter((s) => a.plan.styles.includes(s)) },
    photos: a.photos
      .filter((p): p is StagedPhoto & { url: string } => !!p.url)
      .map((p) => ({
        url: p.url,
        ...(p.name ? { name: p.name } : {}),
        ...(p.width && p.height ? { width: p.width, height: p.height } : {}),
      })),
  };
}

// ── the hook ─────────────────────────────────────────────────────────────────

export function useBulkCarousels(o: {
  characters: readonly CharacterWithAssets[];
  charactersLoaded: boolean;
  charactersError: string | null;
  /** the clips form's character — the default after the Carousel / Image tabs' */
  clipsCharacterId: string | null;
  /** the Atlas key: true set, false none, null unknown */
  keySet: boolean | null;
}) {
  const { characters, charactersLoaded, charactersError, clipsCharacterId, keySet } = o;
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  const [pickedCharacterId, setPickedCharacterId] = useState<string | null>(null);
  const [facePicks, setFacePicks] = useState<Record<string, string>>({});
  const [plan, setPlanState] = useState<CarouselPlan>({ ...DEFAULT_PLAN, styles: [...DEFAULT_PLAN.styles] });
  const [draftCharacterId, setDraftCharacterId] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "creating">("idle");
  const [error, setError] = useState<string | null>(null);
  const files = useRef(new Map<string, File>());
  const busy = useRef(new Set<string>());
  const [upTick, setUpTick] = useState(0);
  const seededChar = useRef<string | null>(null);
  const seededFace = useRef<string | null>(null);

  // mount: Studio › Carousel's draft (its character, its face picks), else the Image tab's character — a seed
  // applied in the same tick keeps its own character's face pick
  useEffect(() => {
    queueMicrotask(() => {
      const d = readCarouselDraft();
      setDraftCharacterId(d.characterId ?? readImageCharacter());
      const picks = { ...d.facePicks };
      if (seededFace.current) delete picks[seededFace.current];
      if (Object.keys(picks).length) setFacePicks((f) => ({ ...picks, ...f }));
    });
  }, []);

  // unmount: every blob preview goes (the ref is read at CLEANUP time on purpose)
  useEffect(() => {
    const pr = photosRef;
    return () => {
      for (const p of pr.current) if (p.preview.startsWith("blob:")) URL.revokeObjectURL(p.preview);
    };
  }, []);

  // ── the character and its face ──
  const known = (id: string | null | undefined): id is string => !!id && characters.some((c) => c.id === id);
  const characterId = known(pickedCharacterId)
    ? pickedCharacterId
    : known(draftCharacterId)
      ? draftCharacterId
      : known(clipsCharacterId)
        ? clipsCharacterId
        : (characters[0]?.id ?? null);
  const character = characters.find((c) => c.id === characterId) ?? null;
  const face = carouselFaceOf(character, facePicks);
  useEffect(() => {
    const id = seededChar.current;
    if (!id || !charactersLoaded || charactersError) return;
    seededChar.current = null;
    if (!characters.some((c) => c.id === id)) toast({ title: "Character gone", detail: "the batch's character no longer exists — pick another" });
  }, [characters, charactersLoaded, charactersError]);
  /** Use this face version for this batch (null or the ★ face's own id = back to the ★). */
  function pickFace(assetId: string | null) {
    const c = character;
    if (!c) return;
    const id = toId(assetId);
    const keep = !!id && id !== defaultAsset(c, "face")?.id.toLowerCase() && (c.assets?.face ?? []).some((a) => a.id.toLowerCase() === id);
    setFacePicks((f) => {
      const next = { ...f };
      if (keep) next[c.id] = id;
      else delete next[c.id];
      return next;
    });
  }

  // ── the photos ──
  const probe = (id: string, src: string) => {
    void probeImage(src).then((dims) => {
      if (dims) setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...dims } : p)));
    });
  };
  const roomFor = (count: number): number => {
    const room = Math.max(0, MAX_CAROUSEL_PHOTOS - photosRef.current.length);
    if (count > room) {
      toast({
        title: `A batch takes at most ${MAX_CAROUSEL_PHOTOS} photos`,
        detail: `${count - room} ${plural(count - room, "photo was", "photos were")} not added`,
      });
    }
    return room;
  };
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
    photosRef.current = [...photosRef.current, ...staged];
    setPhotos((prev) => [...prev, ...staged]);
    for (const p of staged) probe(p.id, p.preview);
  }
  /** Pictures already on our storage (a seed, a dropped link) — each once (a carousel per photo); anything
   *  else is refused. */
  function addUrls(list: readonly { url: string; name?: string; width?: number; height?: number }[]): number {
    if (phase !== "idle") return 0;
    const own = list.filter((p) => isOwnStorageUrl(p.url));
    if (own.length < list.length) toast({ title: "Drop the file itself", detail: "only pictures stored in Realstagram can be used by link" });
    const have = new Set(photosRef.current.map((p) => p.url).filter(Boolean));
    const fresh = own.filter((p) => {
      if (have.has(p.url)) return false;
      have.add(p.url);
      return true;
    });
    if (fresh.length < own.length) toast({ title: "Already in the batch", detail: "each photo makes one carousel" });
    const take = fresh.slice(0, roomFor(fresh.length));
    const staged: StagedPhoto[] = take.map((p) => {
      const w = posInt(p.width);
      const h = posInt(p.height);
      return { id: crypto.randomUUID(), url: p.url, preview: p.url, name: p.name || basename(p.url), ...(w && h ? { width: w, height: h } : {}) };
    });
    photosRef.current = [...photosRef.current, ...staged];
    setPhotos((prev) => [...prev, ...staged]);
    for (const p of staged) if (!p.width) probe(p.id, p.url!);
    return staged.length;
  }
  function removePhoto(id: string) {
    files.current.delete(id);
    setPhotos((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone?.preview.startsWith("blob:")) URL.revokeObjectURL(gone.preview);
      return prev.filter((p) => p.id !== id);
    });
  }
  function clearPhotos() {
    files.current.clear();
    setPhotos((prev) => {
      for (const p of prev) if (p.preview.startsWith("blob:")) URL.revokeObjectURL(p.preview);
      return [];
    });
  }
  function retryPhoto(id: string) {
    if (!files.current.has(id)) return;
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, uploading: true, error: undefined } : p)));
  }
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
          setUpTick((t) => t + 1);
        });
      }
    });
  }, [photos, upTick]);

  // ── derived ──
  const issues = carouselStagingIssues({
    photos,
    character,
    charactersLoaded,
    charactersError,
    characterCount: characters.length,
    face,
    plan,
    keySet,
    phase,
  });

  /** A carousel seed (a batch's "Reuse these inputs"): its photos replace the staged ones (none in the seed =
   *  the staged photos stay), the character, its face version and the plan come back. */
  function applySeed(sd: BulkCarouselSeed) {
    setError(null);
    setPhase("idle");
    const list = (Array.isArray(sd.photos) ? sd.photos : []).filter((p) => p && typeof p.url === "string" && isOwnStorageUrl(p.url));
    if (list.length > 0) {
      files.current.clear();
      for (const p of photosRef.current) if (p.preview.startsWith("blob:")) URL.revokeObjectURL(p.preview);
      photosRef.current = [];
      setPhotos([]);
      addUrls(list);
    }
    const cid = toId(sd.characterId);
    seededChar.current = cid;
    seededFace.current = cid;
    if (cid) {
      setPickedCharacterId(cid);
      const fid = toId(sd.faceAssetId);
      setFacePicks((f) => {
        const next = { ...f };
        if (fid) next[cid] = fid; // a ★ face here = no pick (carouselFaceOf falls back to it anyway)
        else delete next[cid];
        return next;
      });
    }
    setPlanState(toCarouselPlan(sd.plan));
    toast({
      kind: "ok",
      title: "Photos loaded for carousels",
      detail: list.length > 0 ? `${Math.min(list.length, MAX_CAROUSEL_PHOTOS)} ${plural(list.length, "photo", "photos")} staged` : "the settings are back",
    });
  }

  /** Queue the photos as ONE carousels batch (they are uploaded already): POST /api/bulk/batch-carousel → its
   *  id; the caller navigates to the monitor. Nothing is spent here. */
  async function run(): Promise<string | null> {
    if (!issues.ready || !character) return null;
    const body = carouselBatchBody({ character, face, plan, photos: photosRef.current });
    setError(null);
    setPhase("creating");
    try {
      const res = await fetch("/api/bulk/batch-carousel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { batchId?: unknown; error?: unknown };
      if (res.status === 428) throw new Error(CAROUSEL_KEY_BLOCKER);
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
    // the character and its face
    characters,
    charactersLoaded,
    characterId,
    character,
    /** pick a character; null = back to the default (the Carousel tab's, the Image tab's, the clips', the first) */
    pickCharacter: (id: string | null) => setPickedCharacterId(toId(id)),
    /** the face version in use (the pick, else the ★ face; null = none) */
    face,
    pickFace,
    // the plan
    plan,
    setPlan: (p: CarouselPlan) => setPlanState(toCarouselPlan(p)),
    nowMax: NOW_MAX,
    // derived
    ...issues,
    // the Queue run
    phase,
    error,
    run,
    applySeed,
  };
}

export type BulkCarousels = ReturnType<typeof useBulkCarousels>;
