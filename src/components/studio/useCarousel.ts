"use client";

// Studio › Carousel's form and its runs (2026-10-04 — opus5-changes/2026-10-04-carousel/PLAN.md Slice B, the
// design: design/handoff-image 4/CAROUSEL.md). In the store as useStudio().carousel. One photo of a character
// becomes the original plus a few new photos taken a few seconds before or after: ONE Gemini reading (the server's
// "reading the photo") and one Nano Banana edit per slide, on the user's own Atlas key.
//   • the photo — ONE; a dropped / pasted / picked file goes to uploads/{user}/ (uploadFile, a blob preview
//     meanwhile); a new one replaces it; or a picture already in our storage (dragged from the gallery, Make again);
//   • the character — the user's pick, else the Image tab's, else the first; its FACE reference = one of its face
//     versions (the ★ default unless another is picked in the character peek — per character, kept in the draft);
//     sent only when her face shows in the photo (the server decides, after the reading);
//   • the plan — the styles (now · big · moment · pro) × poses per style (1–6, `now` ≤ 2): CarouselPlan.
// Derived on every render: `blocked` (why Generate can't go — CAROUSEL.md's five reasons, in its order, plus
// "Uploading…" while the photo is on its way), the slide count and the price. The draft lives in
// localStorage["rs.carousel.draft"] (never a blob).
// generate() = the optimistic cards at once — one per planned slide (mode "carousel", params.carousel from the
// plan, the row-level "reading photo" phase, the group's own key `carouselKey`), then POST /api/carousel with their
// ids (the server inserts the rows under them, so every Realtime INSERT lands on its card); the cards' tint colours
// are read off the photo at the click (imagePalette → StudioJob.palette, the Image card's rule). A refused POST: the
// cards fail with the reason (`unsent` when no row was written; 422 / 502 name the rows, which arrive failed
// anyway); 428 = no Atlas key → the key dialog. retrySlide(j) = POST /api/carousel/retry for a failed / declined
// slide (the same row back to work); a slide that never got its prompt (the reading failed — nothing was sent)
// goes to Make again; a carousel that never reached the server is sent again whole. makeAgain(row) = the same
// photo, character, face and plan back in the bar.

import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { defaultAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import {
  CAROUSEL_MODE,
  CAROUSEL_STYLES,
  CAROUSEL_USD_PER_SLIDE,
  DEFAULT_PLAN,
  NANO_EDIT_MODEL,
  copyPlan,
  loosePlan,
  planSlides,
  slideCount,
  type CarouselCounts,
  type CarouselParams,
  type CarouselPlan,
  type CarouselStyle,
} from "@/lib/carousel/types";
import { dedupeJobs, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { uploadFile } from "@/lib/uploadClient";
import { carouselOf } from "@/components/carousel/carouselJobs";
import { imagePalette } from "@/components/studio/cardTint";
import { isUnsent, type StudioJob } from "@/components/studio/studioJobs";

const DRAFT_KEY = "rs.carousel.draft";
const DRAFT_VERSION = 1;
/** Only files already in our R2 bucket can be used by URL (the server refuses anything else). */
const STORAGE_ORIGIN = "https://storage.realstagram.ai/";

/** The photo: `url` is the R2 URL ("" while the upload runs); `preview` / `uploading` / `uid` stay here. */
export type CarouselPhoto = { url: string; preview?: string; name?: string; width?: number; height?: number; uploading?: boolean; uid?: number };

type Form = {
  /** the user's pick; null = the default (the Image tab's character, else the first) */
  characterId: string | null;
  /** a face version picked per character (character_assets ids; a stale one is ignored) */
  facePicks: Record<string, string>;
  photo: CarouselPhoto | null;
  plan: CarouselPlan;
};

/** What one carousel is sent with (the Generate click's inputs, or a failed carousel's — sent again). */
export type CarouselLaunch = {
  photoUrl: string;
  /** this browser's preview of the photo while it has one */
  photoPreview?: string;
  characterId: string;
  characterName: string;
  faceAssetId: string | null;
  plan: CarouselPlan;
};

/** The POST /api/carousel body (the contract — PLAN.md "POST /api/carousel"). */
export type CarouselPostBody = {
  ids: string[];
  photoUrl: string;
  characterId: string;
  faceAssetId?: string;
  styles: CarouselStyle[];
  perStyle: number;
  /** one count per style (optional; perStyle is the default for a style without one) */
  counts?: CarouselCounts;
};

/** A refused POST /api/carousel (or /retry): the route's words, the HTTP status (0 = no answer) and the rows it
 *  had written (422 / 502: they are failed). */
export class CarouselApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly generationIds: string[] = [],
  ) {
    super(message);
  }
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const basename = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() || "photo");
const isOwn = (v: unknown): v is string => typeof v === "string" && v.startsWith(STORAGE_ORIGIN) && !v.includes("..");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

/** A plan as stored or carried (the draft, a row's params.carousel.plan): known styles in the canonical order,
 *  perStyle 1–6, each style's own count kept (a draft saved before Slice D has none and reads as before). No
 *  style at all is allowed here (the bar says "Pick at least one style"). types.ts's loosePlan. */
export const toPlan = (v: unknown): CarouselPlan => loosePlan(v);

function toPhoto(v: unknown): CarouselPhoto | null {
  const o = obj(v);
  if (!isOwn(o.url)) return null;
  const w = num(o.width);
  const h = num(o.height);
  return { url: o.url, name: str(o.name) || basename(o.url), ...(w && h ? { width: w, height: h } : {}) };
}

function toFacePicks(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [cid, aid] of Object.entries(obj(v))) {
    const c = toId(cid);
    const a = toId(aid);
    if (c && a) out[c] = a;
  }
  return out;
}

const emptyForm = (): Form => ({ characterId: null, facePicks: {}, photo: null, plan: { ...DEFAULT_PLAN, styles: [...DEFAULT_PLAN.styles] } });

/** The stored draft (localStorage["rs.carousel.draft"]); null = none / unreadable. Exported for the golden. */
export function readCarouselDraft(): Form | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = obj(JSON.parse(raw));
    if (d.version !== DRAFT_VERSION) return null;
    const characterId = toId(d.characterId);
    const facePicks = toFacePicks(d.facePicks);
    // the brief's flat field: the current character's face pick
    const faceAssetId = toId(d.faceAssetId);
    if (characterId && faceAssetId && !facePicks[characterId]) facePicks[characterId] = faceAssetId;
    return { characterId, facePicks, photo: toPhoto(d.photo), plan: toPlan(d.plan) };
  } catch {
    return null;
  }
}

function writeDraft(f: Form, faceAssetId: string | null) {
  try {
    const p = f.photo;
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: DRAFT_VERSION,
        photo: p?.url && !p.uploading ? { url: p.url, name: p.name, width: p.width, height: p.height } : null,
        characterId: f.characterId,
        faceAssetId,
        facePicks: f.facePicks,
        plan: f.plan,
      }),
    );
  } catch {
    // private window / storage full: the form still works, it just isn't kept
  }
}

/** A picture's own size from its URL; null when unreadable. */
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

/** The face version in use for `c`: the pick when it still exists, else the ★ default (else none). Pure. */
export function facePickOf(c: CharacterWithAssets | null, picks: Record<string, string>): CharacterAsset | null {
  if (!c) return null;
  const id = picks[c.id];
  const picked = id ? (c.assets?.face ?? []).find((a) => a.id.toLowerCase() === id) : undefined;
  return picked ?? defaultAsset(c, "face");
}

/** The cards of one launch (pure): one per planned slide, in planSlides order, ids given. */
export function carouselCards(ids: readonly string[], key: string, input: CarouselLaunch, now: number): StudioJob[] {
  const slides = planSlides(input.plan);
  return slides.map((s, i): StudioJob => {
    const carousel: CarouselParams = {
      id: key,
      idx: i + 1,
      of: slides.length,
      style: s.style,
      n: s.n,
      plan: copyPlan(input.plan),
      photoUrl: input.photoUrl,
      characterName: input.characterName,
      faceAssetId: input.faceAssetId,
      faceVisible: null,
      shot: null,
      sentence: null,
      useRef: null,
      retried: 0,
    };
    return {
      id: ids[i],
      dbId: ids[i],
      seed: 0,
      prompt: "",
      width: 0,
      height: 0,
      status: "submitting",
      startedAt: now,
      mode: CAROUSEL_MODE,
      model: NANO_EDIT_MODEL,
      characterId: input.characterId,
      kind: "image",
      carousel,
      params: { carousel, progress: { phase: "reading photo" }, atlasUsd: CAROUSEL_USD_PER_SLIDE, creditCost: 0 },
      stage: "sending",
      carouselKey: key,
    };
  });
}

/** The POST body for a launch (pure). */
export function buildCarouselBody(ids: readonly string[], input: CarouselLaunch): CarouselPostBody {
  return {
    ids: [...ids],
    photoUrl: input.photoUrl,
    characterId: input.characterId,
    ...(input.faceAssetId ? { faceAssetId: input.faceAssetId } : {}),
    ...copyPlan(input.plan),
    styles: CAROUSEL_STYLES.filter((s) => input.plan.styles.includes(s)),
  };
}

/** An answer's `jobs` (the feed's Jobs, or raw rows) as Jobs. */
function answerJobs(v: unknown): Job[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): Job[] => {
    const o = obj(x);
    if (typeof o.id !== "string") return [];
    if ("image_urls" in o || "created_at" in o) return [rowToJob(o as unknown as GenRow)];
    return [o as unknown as Job];
  });
}

async function postJson(path: string, body: unknown): Promise<Obj> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw new CarouselApiError(errText(e), 0);
  }
  const data = obj(await res.json().catch(() => null));
  if (!res.ok) {
    const error = str(data.error);
    const ids = Array.isArray(data.generationIds) ? data.generationIds.filter((x): x is string => typeof x === "string") : [];
    throw new CarouselApiError(
      error === "no_atlas_key"
        ? "Add your Atlas key in Settings to run carousels"
        : data.notConfigured
          ? "Carousels are not set up on the server yet"
          : error || `the carousel could not be started (HTTP ${res.status})`,
      res.status,
      ids,
    );
  }
  return data;
}

export type CarouselState = ReturnType<typeof useCarousel>;

export function useCarousel(opts: {
  /** the user's characters (the store's — useWanVideo loads them) */
  characters: readonly CharacterWithAssets[];
  /** the default character (the Image tab's) */
  defaultCharacterId: string | null;
  /** the user has no Atlas key (the Video form's key meta) */
  keyMissing: boolean;
  setJobs: (update: (prev: Job[]) => Job[]) => void;
  /** the bar's mode (Make again switches to Carousel) */
  showBar: () => void;
  /** the Atlas key dialog, and the key meta to mark missing (a 428) */
  openKeyPanel: () => void;
  markKeyMissing: () => void;
}) {
  const { characters, defaultCharacterId, keyMissing, setJobs } = opts;
  const [form, setForm] = useState<Form>(emptyForm);
  const [restored, setRestored] = useState(false);
  const loadedRef = useRef(false); // a Make again landed before the draft was read
  const uidRef = useRef(0);

  useEffect(() => {
    let on = true;
    queueMicrotask(() => {
      if (!on) return;
      if (!loadedRef.current) {
        const draft = readCarouselDraft();
        if (draft) setForm(draft);
      }
      setRestored(true);
    });
    return () => {
      on = false;
    };
  }, []);

  // ── the character + its face reference ──
  const known = (id: string | null | undefined): id is string => !!id && characters.some((c) => c.id === id);
  const characterId = known(form.characterId) ? form.characterId : known(defaultCharacterId) ? defaultCharacterId : (characters[0]?.id ?? null);
  const character = characters.find((c) => c.id === characterId) ?? null;
  const face = facePickOf(character, form.facePicks);

  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(() => writeDraft(form, face?.id ?? null), 250);
    return () => clearTimeout(t);
  }, [form, restored, face?.id]);

  /** Use this face version of the current character; null (or its ★ default) = back to the default. */
  function pickFace(assetId: string | null) {
    const c = character;
    if (!c) return;
    const id = toId(assetId);
    const keep = !!id && id !== defaultAsset(c, "face")?.id.toLowerCase() && (c.assets?.face ?? []).some((a) => a.id.toLowerCase() === id);
    setForm((f) => {
      const facePicks = { ...f.facePicks };
      if (keep) facePicks[c.id] = id;
      else delete facePicks[c.id];
      return { ...f, facePicks };
    });
  }

  // ── the photo ──
  const revoke = (p?: string) => {
    if (p) URL.revokeObjectURL(p);
  };
  /** A dropped / pasted / picked file → uploads/{user}/ (a blob preview meanwhile); it replaces the photo. */
  function setPhotoFile(file: File | null) {
    revoke(form.photo?.preview);
    if (!file) {
      setForm((f) => ({ ...f, photo: null }));
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast({ title: "A carousel starts from a photo", detail: file.name });
      return;
    }
    loadedRef.current = true;
    const uid = ++uidRef.current;
    const preview = URL.createObjectURL(file);
    setForm((f) => ({ ...f, photo: { url: "", name: file.name, preview, uploading: true, uid } }));
    const mine = (f: Form) => f.photo?.uid === uid;
    void probeImage(preview).then((dims) => {
      if (dims) setForm((f) => (mine(f) ? { ...f, photo: { ...f.photo!, ...dims } } : f));
    });
    uploadFile(file).then(
      (url) => setForm((f) => (mine(f) ? { ...f, photo: { ...f.photo!, url, uploading: false } } : f)),
      (e) => {
        setForm((f) => (mine(f) ? { ...f, photo: null } : f));
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      },
    );
  }
  /** A picture already in our storage (a result dragged from the gallery, Make again). → false for anything else. */
  function setPhotoUrl(raw: string): boolean {
    const url = raw.trim().split(/\s+/)[0] ?? "";
    if (!isOwn(url)) {
      toast({ title: "Drop the file itself", detail: "only pictures stored in Realstagram can be used by link" });
      return false;
    }
    revoke(form.photo?.preview);
    loadedRef.current = true;
    const uid = ++uidRef.current;
    setForm((f) => ({ ...f, photo: { url, name: basename(url), uid } }));
    void probeImage(url).then((dims) => {
      if (dims) setForm((f) => (f.photo?.uid === uid ? { ...f, photo: { ...f.photo!, ...dims } } : f));
    });
    return true;
  }

  // ── derived ──
  const photo = form.photo;
  const slides = slideCount(form.plan);
  const blocked: string[] = [];
  if (!photo) blocked.push("Add a photo");
  else if (photo.uploading) blocked.push("Uploading…");
  if (!character) blocked.push("Pick a character");
  else if (!face) blocked.push(`${character.name} has no face picture`);
  if (!form.plan.styles.length || !slides) blocked.push("Pick at least one style");
  if (keyMissing) blocked.push("Add your Atlas key in Settings to run carousels");

  // ── runs ──
  const patchCards = (ids: ReadonlySet<string>, fn: (j: StudioJob) => StudioJob) =>
    setJobs((prev) => prev.map((j) => (ids.has(j.id) ? fn(j as StudioJob) : j)));

  const lastClick = useRef(0);
  /** false = a second click within 600 ms (the same carousel) */
  function firstClick(): boolean {
    const now = Date.now();
    if (now - lastClick.current < 600) return false;
    lastClick.current = now;
    return true;
  }

  /** One carousel on its way: its cards now, then POST /api/carousel (see the header). */
  function launch(input: CarouselLaunch) {
    const n = slideCount(input.plan);
    if (!n) return;
    const ids = Array.from({ length: n }, () => crypto.randomUUID());
    const key = crypto.randomUUID();
    const cards = carouselCards(ids, key, input, Date.now());
    const mine = new Set(ids);
    setJobs((prev) => [...cards, ...prev]);
    // the tint (the Image card's rule): the original photo's own colours — this browser's preview while it has one,
    // else storage — read once for the whole carousel, on every card
    void imagePalette(input.photoPreview || input.photoUrl).then((palette) => {
      if (palette) patchCards(mine, (j) => ({ ...j, palette }));
    });
    postJson("/api/carousel", buildCarouselBody(ids, input))
      .then((data) => {
        const got = new Map(answerJobs(data.jobs).map((j) => [(j.dbId ?? j.id).toLowerCase(), j]));
        setJobs((prev) =>
          dedupeJobs(
            prev.map((j) => {
              if (!mine.has(j.id)) return j;
              const card = j as StudioJob;
              const settled = card.status === "done" || card.status === "error";
              const a = got.get(j.id.toLowerCase());
              if (settled) return { ...card, stage: undefined } as StudioJob;
              const next = a ? ({ ...card, ...a, id: card.id, carouselKey: card.carouselKey, params: a.params ?? card.params } as StudioJob) : card;
              return { ...next, stage: undefined, status: next.status === "submitting" ? "queued" : next.status } as StudioJob;
            }),
          ),
        );
        creditsChanged();
      })
      .catch((e) => {
        const err = e instanceof CarouselApiError ? e : new CarouselApiError(errText(e), 0);
        const written = new Set(err.generationIds.map((x) => x.toLowerCase()));
        // No rows written (400 / 404 / 409 / 428 / 500, no answer): every card fails with the reason, `unsent`
        // (✕ drops the group). 422 / 502 name the rows the server failed: those cards ARE the rows' (failed, no
        // `unsent`). A card the row already settled keeps what the row said; a 500 after the rows were heard
        // (the route died mid-way — the rows carry on or the orphan rule fails them) only drops the stage.
        patchCards(mine, (j) => {
          const settled = j.status === "done" || j.status === "error";
          const heard = j.status !== "submitting";
          const rowFailed = written.has(j.id.toLowerCase());
          const fails = !settled && (rowFailed || !heard || err.status === 502 || err.status === 422 || (err.status >= 400 && err.status < 500));
          if (!fails) return { ...j, stage: undefined };
          return {
            ...j,
            stage: undefined,
            status: "error",
            error: err.message,
            ...(!rowFailed && (!heard || err.status === 409) ? { unsent: true } : {}),
          };
        });
        if (err.status === 428) {
          opts.markKeyMissing();
          opts.openKeyPanel();
          toast({ title: "Add your Atlas key in Settings to run carousels", detail: "open the Account menu · Atlas key" });
        } else if (err.status === 409) {
          toast({ title: "This carousel is already running", detail: err.message });
        } else if (err.status === 422) {
          toast({ title: "Couldn't read the photo · nothing sent", detail: err.message });
        } else if (err.status === 400) {
          toast({ title: "This carousel can't be made as it stands", detail: err.message });
        } else {
          toast({ title: "The carousel could not be started", detail: err.message });
        }
      });
  }

  /** The bar's Generate. → the reasons it is blocked ([] = the cards were added and sent). */
  function generate(): string[] {
    if (blocked.length) return [...blocked];
    if (!photo || !character || !face) return ["Add a photo"];
    if (firstClick()) {
      launch({
        photoUrl: photo.url,
        ...(photo.preview ? { photoPreview: photo.preview } : {}),
        characterId: character.id,
        characterName: character.name,
        faceAssetId: face.id,
        plan: copyPlan(form.plan),
      });
    }
    return [];
  }

  /** The inputs a slide's carousel ran with (Make again, a whole re-send). */
  const launchOf = (j: Pick<Job, "params" | "characterId"> & { character_id?: string | null }): CarouselLaunch | null => {
    const c = carouselOf(j);
    const cid = toId(j.characterId ?? j.character_id ?? null);
    if (!c || !cid || !isOwn(c.photoUrl)) return null;
    const saved = characters.find((x) => x.id === cid);
    return { photoUrl: c.photoUrl, characterId: cid, characterName: saved?.name || c.characterName, faceAssetId: c.faceAssetId, plan: toPlan(c.plan) };
  };

  /** ↺ Retry on a slide (the tile, the lightbox): a failed / declined slide row goes back to work (POST
   *  /api/carousel/retry — no reading again). A slide that never got its prompt (the reading failed — "Couldn't
   *  read the photo", or too few poses; the server answers 400 for those) → Make again (the bar, not a paid call).
   *  A carousel that never reached the server is sent again whole (`slides` = its cards, replaced). → false when
   *  nothing went out. */
  function retrySlide(j: Job, slides: readonly Job[] = [j]): boolean {
    if (!firstClick()) return false;
    // a slide that never got its prompt (the reading failed, too few poses): the server can't resend it — Make again
    if (!isUnsent(j) && j.status === "error" && !carouselOf(j)?.sentence) {
      makeAgain(j);
      return false;
    }
    if (isUnsent(j)) {
      const input = launchOf(j);
      if (!input) {
        toast({ title: "Can't send this carousel again", detail: j.characterId ? "its photo is not in our storage" : "its character was deleted" });
        return false;
      }
      if (keyMissing) {
        opts.openKeyPanel();
        return false;
      }
      const gone = new Set(slides.filter(isUnsent).map((x) => x.id));
      if (gone.size) setJobs((prev) => prev.filter((x) => !gone.has(x.id)));
      launch(input);
      return true;
    }
    const id = j.dbId;
    if (!id || j.status !== "error") return false;
    const before = j as StudioJob;
    const one = new Set([j.id]);
    // back to work now (its row follows): no completedAt — so the row's next events land on it
    patchCards(one, (x) => ({ ...x, status: "queued", error: undefined, completedAt: undefined, jobRef: undefined, images: undefined }));
    postJson("/api/carousel/retry", { generationId: id })
      .then((data) => {
        const a = answerJobs([data.job ?? data.row])[0];
        if (a) patchCards(one, (x) => (x.status === "done" ? x : ({ ...x, ...a, id: x.id, carouselKey: x.carouselKey, params: a.params ?? x.params } as StudioJob)));
        creditsChanged();
      })
      .catch((e) => {
        const err = e instanceof CarouselApiError ? e : new CarouselApiError(errText(e), 0);
        // nothing changed on the row: the tile goes back to what it said
        patchCards(one, (x) => (x.status === "queued" ? { ...x, status: "error", error: before.error, completedAt: before.completedAt, jobRef: before.jobRef } : x));
        if (err.status === 428) {
          opts.markKeyMissing();
          opts.openKeyPanel();
          toast({ title: "Add your Atlas key in Settings to run carousels", detail: "open the Account menu · Atlas key" });
        } else if (err.status === 409) {
          toast({ title: "This slide is still running", detail: err.message });
        } else {
          toast({ title: "The slide could not be retried", detail: err.message });
        }
      });
    return true;
  }

  /** Make again (and Reuse of a slide row): its photo, character, face and plan back in the bar, which opens. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function makeAgain(row: any): boolean {
    const r = obj(row);
    const input = launchOf({ params: (r.params as Job["params"]) ?? null, characterId: (r.characterId as string | null) ?? null, character_id: (r.character_id as string | null) ?? null });
    const c = carouselOf({ params: r.params });
    if (!c) {
      toast({ title: "Nothing to make again", detail: "this is not a carousel slide" });
      return false;
    }
    revoke(form.photo?.preview);
    loadedRef.current = true;
    const uid = ++uidRef.current;
    const photoOk = isOwn(c.photoUrl);
    const cid = input?.characterId ?? null;
    setForm((f) => {
      const facePicks = { ...f.facePicks };
      const fid = toId(c.faceAssetId);
      if (cid && fid) facePicks[cid] = fid;
      return { characterId: cid ?? f.characterId, facePicks, photo: photoOk ? { url: c.photoUrl, name: basename(c.photoUrl), uid } : null, plan: toPlan(c.plan) };
    });
    if (photoOk) {
      void probeImage(c.photoUrl).then((dims) => {
        if (dims) setForm((f) => (f.photo?.uid === uid ? { ...f, photo: { ...f.photo!, ...dims } } : f));
      });
    }
    opts.showBar();
    toast({ kind: "ok", title: "Carousel inputs restored", detail: `${slideCount(toPlan(c.plan))} slides · Generate sends it again` });
    return true;
  }

  return {
    // the character and its face reference
    characterId,
    character,
    pickCharacter: (id: string | null) => setForm((f) => ({ ...f, characterId: toId(id) })),
    face,
    pickFace,
    // the photo
    photo,
    setPhotoFile,
    setPhotoUrl,
    // the plan
    plan: form.plan,
    setPlan: (plan: CarouselPlan) => setForm((f) => ({ ...f, plan: toPlan(plan) })),
    // derived
    slides,
    blocked,
    // runs
    generate,
    retrySlide,
    makeAgain,
  };
}
